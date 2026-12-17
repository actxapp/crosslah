// Browser glue: watchPosition (foreground only, after opt-in) -> Geofence -> VisitQueue -> Supabase RPC.
import { Geofence, type Direction, type GeoZone } from './geofence';
import { VisitQueue, peekAnon, rpcSender } from './visits';
import { withTimeout } from '../lib/once';

export type ShareState = 'off' | 'verifying' | 'on' | 'paused' | 'denied' | 'unsupported' | 'error';
export interface ShareStatus { state: ShareState; zone: string | null; pending: number }

const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const TURNSTILE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string) || '1x00000000000000000000AA';
const SKEY = 'bp.session.v1';

declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void } }
}

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error('turnstile'));
    document.head.appendChild(s);
  });
}

export async function turnstileToken(): Promise<string> {
  await loadTurnstile();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:60';
  document.body.appendChild(host);
  try {
    // a challenge that expires, times out or is never answered must not leave the caller waiting for ever
    return await withTimeout(new Promise<string>((res, rej) => {
      window.turnstile!.render(host, {
        sitekey: TURNSTILE_KEY,
        callback: (t: string) => res(t),
        'error-callback': () => rej(new Error('turnstile')),
        'expired-callback': () => rej(new Error('turnstile expired')),
        'timeout-callback': () => rej(new Error('turnstile timeout')),
        appearance: 'interaction-only',
      });
    }), 60_000);
  } finally {
    setTimeout(() => host.remove(), 500);
  }
}

async function getSession(force = false): Promise<string | null> {
  if (!force) {
    try {
      const s = JSON.parse(localStorage.getItem(SKEY) ?? 'null') as { token: string; expires_at: string } | null;
      if (s && new Date(s.expires_at).getTime() - Date.now() > 5 * 60_000) return s.token;
    } catch { /* ignore */ }
  }
  const turnstile = await turnstileToken();
  const res = await fetch('/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ turnstile }) });
  if (!res.ok) return null;
  const s = (await res.json()) as { token: string; expires_at: string };
  try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* ignore */ }
  return s.token;
}

export class Sharing {
  private geo: Geofence;
  private queue: VisitQueue;
  private watchId: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private wanted = false;
  private token: string | null = null;
  status: ShareStatus = { state: 'off', zone: null, pending: 0 };
  onChange: (s: ShareStatus) => void = () => {};
  /** the first location fix after start(): the phone has really let us share */
  onGranted: () => void = () => {};
  private fixed = false;

  constructor(zones: GeoZone[], dir: Direction) {
    this.geo = new Geofence(zones, dir);
    this.queue = new VisitQueue(localStorage, rpcSender(SUPA_URL, SUPA_KEY, async () => this.token, () => {
      this.token = null;
      try { localStorage.removeItem(SKEY); } catch { /* ignore */ }
      void this.ensureSession();
    }));
    document.addEventListener('visibilitychange', this.onVis);
  }
  setZones(z: GeoZone[]) { this.geo.setZones(z); }
  setDirection(d: Direction) { this.geo.setDirection(d); this.queue.abandon(); }

  private async ensureSession() {
    try {
      this.token = await getSession();
      return !!this.token;
    } catch {
      return false;
    }
  }

  async start() {
    if (!('geolocation' in navigator)) return this.emit({ state: 'unsupported' });
    this.wanted = true;
    this.fixed = false;
    this.emit({ state: 'verifying' });
    if (!(await this.ensureSession())) { this.wanted = false; return this.emit({ state: 'error' }); }
    this.emit({ state: 'on' });
    if (document.visibilityState === 'visible') this.watch();
  }
  pause() {
    this.wanted = false;
    this.unwatch();
    this.geo.abandon();
    this.queue.abandon();
    void this.queue.flush(Date.now(), true);
    this.emit({ state: 'paused', zone: null });
  }
  /**
   * Retire the current anonymous ID: the server deletes its visits and refuses it from now on,
   * and ends this session so the next ID can't be linked to the old one. A fresh ID is made on the next visit.
   */
  async renewId(): Promise<boolean> {
    const old = peekAnon(localStorage);
    const resume = this.wanted;
    if (old) {
      const token = await getSession();
      if (!token) return false;
      const res = await fetch(`${SUPA_URL}/rest/v1/rpc/retire_anon_id`, {
        method: 'POST',
        headers: { apikey: SUPA_KEY, authorization: `Bearer ${SUPA_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ session_token: token, p_anon: old }),
      });
      if (!res.ok) return false;
    }
    this.geo.abandon();
    this.queue.clear(); // drops queued items under the old ID and the ID itself
    try { localStorage.removeItem(SKEY); } catch { /* ignore */ }
    this.token = null;
    if (resume) {
      if (!(await this.ensureSession())) { this.wanted = false; this.unwatch(); this.emit({ state: 'error' }); return true; }
    }
    this.emit({});
    return true;
  }

  private watch() {
    if (this.watchId !== null) return;
    this.geo.resume(Date.now());
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!this.fixed) { this.fixed = true; this.onGranted(); }
        const evs = this.geo.onFix({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, ts: pos.timestamp || Date.now(), speed: pos.coords.speed });
        this.queue.add(evs, Date.now());
        void this.queue.flush(Date.now());
        this.emit({});
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) { this.wanted = false; this.unwatch(); this.emit({ state: 'denied' }); }
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 60_000 },
    );
    this.timer = setInterval(() => {
      const now = Date.now();
      this.geo.tick(now);
      if (!this.geo.current) this.queue.abandon();
      this.queue.add([], now);
      void this.queue.flush(now);
      this.emit({});
    }, 15_000);
  }
  private unwatch() {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    if (this.timer) clearInterval(this.timer);
    this.watchId = null;
    this.timer = null;
  }
  private onVis = () => {
    if (document.visibilityState === 'hidden') {
      this.unwatch(); // foreground only
      void this.queue.flush(Date.now(), true);
    } else if (this.wanted) this.watch();
  };
  private emit(p: Partial<ShareStatus>) {
    this.status = { ...this.status, ...p, zone: p.zone !== undefined ? p.zone : this.geo.current, pending: this.queue.pending };
    this.onChange(this.status);
  }
}
