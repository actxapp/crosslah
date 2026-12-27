// Browser glue: watchPosition (foreground only, after opt-in) -> Geofence -> VisitQueue -> Supabase RPC.
// the geofence (and turf.js under it) is loaded only when sharing starts, so people who never share don't download it
import type { Direction, GeoZone, Geofence, ZoneEvent } from './geofence';
import { setHere } from '../lib/here';
import type { FixAt, LiveTrip, Trip, TripTracker } from './trip';
import type { Side } from '../lib/side';
import type { ZoneProps } from '../lib/types';
import { VisitQueue, liveAnon, peekAnon, rpcSender } from './visits';
import { withTimeout } from '../lib/once';

export type ShareState = 'off' | 'verifying' | 'on' | 'paused' | 'denied' | 'unsupported' | 'error';
/** Sharing did not start: the switch goes back to off, with why. */
export const shareFailed = (s: ShareState) => s === 'error' || s === 'denied' || s === 'unsupported';
/** trip: the crossing under way (where the phone last saw you), for the strip on the board */
export interface ShareStatus { state: ShareState; zone: string | null; pending: number; trip: LiveTrip | null }

const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const TURNSTILE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string) || '1x00000000000000000000AA';
const SKEY = 'bp.session.v1';
const RECHECK_MS = 5 * 60_000; // after a bot check that failed while sharing; doubles each time, up to an hour
const TRIPS_KEY = 'bp.trips.v1';
const GOOD_M = 75; // geofence.ts MAX_ACCURACY_M: fixes rougher than this say nothing about where you are
const NEAR_ARR_M = 1000; // this close to the arrival checkpoint, you may still be on its approach road or in it
// further than this from the departure checkpoint, on its side, with no bridge: you turned back. The Second Link's
// checkpoints sit up to 2 km from its bridge, so it gets more room.
const FAR_DEP_M = { causeway: 2000, second_link: 3000 } as const; // trip.ts TRIPS_KEY; written out here so this file doesn't load trip.ts up front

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

/** `action`: what the check is for; the Worker refuses it for anything else (workers/edge/src/turnstile.ts).
 *  `ask`: true when Cloudflare shows a box to tick, false once that is done. */
export async function turnstileToken(action: 'share' | 'feedback' | 'traffic', ask?: (needed: boolean) => void): Promise<string> {
  await loadTurnstile();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:60';
  document.body.appendChild(host);
  try {
    // a challenge that expires, times out or is never answered must not leave the caller waiting for ever
    return await withTimeout(new Promise<string>((res, rej) => {
      window.turnstile!.render(host, {
        sitekey: TURNSTILE_KEY,
        action,
        callback: (t: string) => res(t),
        'error-callback': () => rej(new Error('turnstile')),
        'expired-callback': () => rej(new Error('turnstile expired')),
        'timeout-callback': () => rej(new Error('turnstile timeout')),
        'before-interactive-callback': () => ask?.(true),
        'after-interactive-callback': () => ask?.(false),
        appearance: 'interaction-only',
      });
    }), 60_000);
  } finally {
    setTimeout(() => host.remove(), 500);
  }
}

/** anon: the one anonymous ID this session sends (the server accepts no other), unset until its first visit */
interface Session { token: string; expires_at: string; anon?: string }
const keepSession = (s: Session) => { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* ignore */ } };

/** `want`: the ID it will be used for (null: none yet). Left out, any session will do. */
async function getSession(want?: string | null): Promise<Session | null> {
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) ?? 'null') as Session | null;
    if (s && new Date(s.expires_at).getTime() - Date.now() > 5 * 60_000 && (want === undefined || !s.anon || s.anon === want)) return s;
  } catch { /* ignore */ }
  const turnstile = await turnstileToken('share');
  const res = await fetch('/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ turnstile }) });
  if (!res.ok) return null;
  const s = (await res.json()) as Session;
  keepSession(s);
  return s;
}

export class Sharing {
  private geo: Geofence | null = null;
  // your own crossing and the side of the border: loaded with the geofence, worked out on the phone only
  private trips: TripTracker | null = null;
  private tripLib: typeof import('./trip') | null = null;
  private sideOf: typeof import('../lib/side').sideOf | null = null;
  private nearAny: typeof import('../lib/side').nearAny | null = null;
  private props = new Map<string, ZoneProps>();
  /** a finished crossing, with how many this phone has shared */
  onTrip: (t: Trip, count: number) => void = () => {};
  /** each fix: the side of the border, whether the phone is in an area, whether a crossing is under way */
  onSide: (s: Side | null, inZone: boolean, tripOpen: boolean) => void = () => {};
  /** is this area on the live board right now (5 or more sharing) */
  published: (zone: string) => boolean = () => false;
  private zones: GeoZone[];
  private dir: Direction;
  private queue: VisitQueue;
  private watchId: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private wanted = false;
  private session: Session | null = null;
  /** a new session is being fetched while sharing; after a failed check, or a new session the server refused, not again before `recheck` */
  private renewing = false;
  private recheck = 0;
  private wait = RECHECK_MS;
  private unproven = false; // a session fetched while sharing that has not sent anything yet
  status: ShareStatus = { state: 'off', zone: null, pending: 0, trip: null };
  onChange: (s: ShareStatus) => void = () => {};
  /** the first location fix after start(): the phone has really let us share */
  onGranted: () => void = () => {};
  private fixed = false;
  /** each start or pause is a new turn; an older start that finishes late changes nothing */
  private turn = 0;

  constructor(zones: GeoZone[], dir: Direction) {
    this.zones = zones;
    this.dir = dir;
    const send = rpcSender(SUPA_URL, SUPA_KEY, async (anon) => this.tokenFor(anon), (anon) => {
      this.session = null;
      try { localStorage.removeItem(SKEY); } catch { /* ignore */ }
      if (this.unproven) this.backOff();
      void this.renewSession(anon);
    });
    this.queue = new VisitQueue(localStorage, async (batch) => {
      const r = await send(batch);
      if (r === 'ok') { this.unproven = false; this.wait = RECHECK_MS; }
      return r;
    });
    document.addEventListener('visibilitychange', this.onVis);
  }
  setZones(z: GeoZone[]) { this.zones = z; this.geo?.setZones(z); }
  setProps(m: Map<string, ZoneProps>) { this.props = m; this.trips?.setZones(m); }
  setDirection(d: Direction) { this.dir = d; this.geo?.setDirection(d); this.trips?.setDirection(d); this.queue.abandon(); if (this.trips) this.emit({}); }
  /** checkpoint points of one kind this way (optionally one crossing's only) */
  private points(kind: 'ciq_arrival' | 'ciq_departure', crossing?: string) {
    const pts: [number, number][] = [];
    for (const p of this.props.values()) {
      if (p.kind === kind && (p.dir === 'both' || p.dir === this.dir) && (!crossing || p.crossing === crossing) && Number.isFinite(p.lat) && Number.isFinite(p.lng)) pts.push([p.lat, p.lng]);
    }
    return pts;
  }
  /** where a fix is relative to the checkpoints this way (for the crossing's estimate and "turned back") */
  private fixAt(lat: number, lng: number): FixAt {
    const near = this.nearAny;
    if (!near) return {};
    const known = this.points('ciq_departure').length > 0;
    const nearDep = (Object.keys(FAR_DEP_M) as (keyof typeof FAR_DEP_M)[]).some((x) => near(lat, lng, this.points('ciq_departure', x), FAR_DEP_M[x]));
    return { nearArr: near(lat, lng, this.points('ciq_arrival'), NEAR_ARR_M), farFromDep: known && !nearDep };
  }
  /** a crossing is under way (ends one that is already over first) */
  get tripOpen() { this.tickTrip(Date.now()); return this.trips?.open ?? false; }
  private keep(t: Trip | null, now: number) {
    if (!t || !this.tripLib) return;
    this.onTrip(t, this.tripLib.saveTrip(localStorage, t, now));
  }
  private tickTrip(now: number) { this.keep(this.trips?.tick(now) ?? null, now); }
  private track(evs: ZoneEvent[], ts: number, now: number) {
    if (!this.trips) return;
    const here = this.geo?.current, lastIn = this.geo?.lastIn;
    // the last time a good fix was really inside, not this fix's time (it may be rough, or already outside)
    const seen: ZoneEvent[] = here && lastIn != null ? [{ op: 'seen', zone: here, ts: Math.min(ts, lastIn), acc: 0 }] : [];
    this.keep(this.trips.onEvents([...evs, ...seen], now, this.published), now);
  }
  private async loadGeo() {
    if (this.geo) return true;
    try {
      const [{ Geofence }, lib, { sideOf, nearAny }] = await Promise.all([import('./geofence'), import('./trip'), import('../lib/side')]);
      this.geo ??= new Geofence(this.zones, this.dir);
      this.tripLib = lib;
      this.trips ??= new lib.TripTracker(this.props, this.dir);
      this.sideOf = sideOf;
      this.nearAny = nearAny;
      return true;
    } catch {
      return false; // offline or a new deploy replaced the file: report an error, the user can try again
    }
  }

  private async ensureSession(want: string | null) {
    try {
      const got = await getSession(want);
      if (got) this.session = got; // an older check refused late leaves a newer one's session alone
      return !!got;
    } catch {
      return false;
    }
  }
  /** The session for this ID's visits. When the ID has changed (every 24 hours) the visits wait for a new one. */
  private tokenFor(anon: string): string | null {
    const s = this.session;
    if (s && (!s.anon || s.anon === anon)) {
      if (!s.anon) { s.anon = anon; keepSession(s); }
      return s.token;
    }
    void this.renewSession(anon);
    return null;
  }
  private async renewSession(anon: string) {
    if (this.renewing || !this.wanted || document.visibilityState !== 'visible' || Date.now() < this.recheck) return;
    this.renewing = true;
    const ok = await this.ensureSession(anon);
    this.renewing = false;
    if (ok) this.unproven = true;
    else this.backOff();
  }
  private backOff() {
    this.unproven = false;
    this.recheck = Date.now() + this.wait;
    this.wait = Math.min(this.wait * 2, 3600_000);
  }

  async start() {
    if (!('geolocation' in navigator)) return this.emit({ state: 'unsupported' });
    this.wanted = true;
    this.recheck = 0; // you turned it on: check now
    this.wait = RECHECK_MS;
    this.unproven = false;
    this.fixed = false;
    const turn = ++this.turn;
    this.emit({ state: 'verifying' });
    const ready = (await this.loadGeo()) && (await this.ensureSession(liveAnon(localStorage, Date.now())));
    if (turn !== this.turn) return; // paused or started again meanwhile: the latest action decides
    if (!ready) { this.wanted = false; this.unwatch(); return this.emit({ state: 'error' }); }
    this.emit({ state: 'on' });
    if (document.visibilityState === 'visible') this.watch();
  }
  pause() {
    this.turn++;
    this.wanted = false;
    this.unwatch();
    this.geo?.abandon();
    this.trips?.drop(); // a half-shared crossing is not a crossing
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
      const session = await getSession();
      if (!session) return false;
      const res = await fetch(`${SUPA_URL}/rest/v1/rpc/retire_anon_id`, {
        method: 'POST',
        headers: { apikey: SUPA_KEY, authorization: `Bearer ${SUPA_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ session_token: session.token, p_anon: old }),
      });
      if (!res.ok) return false;
    }
    this.geo?.abandon();
    this.trips?.drop();
    try { localStorage.removeItem(TRIPS_KEY); } catch { /* ignore */ } // your crossings go too; the count stays
    this.queue.clear(); // drops queued items under the old ID and the ID itself
    try { localStorage.removeItem(SKEY); } catch { /* ignore */ }
    this.session = null;
    if (resume) {
      if (!(await this.ensureSession(null))) { this.wanted = false; this.unwatch(); this.emit({ state: 'error' }); return true; }
    }
    this.emit({});
    return true;
  }

  private watch() {
    const geo = this.geo;
    if (this.watchId !== null || !geo) return;
    geo.resume(Date.now());
    this.tickTrip(Date.now()); // back after a while: a crossing may have ended meanwhile
    this.emit({});
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!this.wanted) return; // a reading already on its way when sharing paused
        if (!this.fixed) { this.fixed = true; this.onGranted(); }
        const now = Date.now(), ts = pos.timestamp || now;
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        if (this.watchId !== null) setHere({ lat, lng, acc: accuracy }); // not once the page is hidden; the pin on this phone's own Map, in memory only (lib/here.ts)
        const evs = geo.onFix({ lat, lng, accuracy, ts, speed: pos.coords.speed });
        this.queue.add(evs, now);
        void this.queue.flush(now);
        this.track(evs, ts, now);
        const side = this.sideOf?.(lat, lng, accuracy) ?? null;
        // outside every area on the far side: a crossing under way is over, or was missed (phone locked through it)
        // only good fixes, and not one that may already be in an area the geofence has yet to confirm
        if (!geo.current && this.trips && accuracy <= GOOD_M && !geo.pending) this.keep(this.trips.onSide(side, now, this.fixAt(lat, lng)), now);
        this.onSide(side, geo.current !== null, this.trips?.open ?? false);
        this.emit({});
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) { this.wanted = false; this.unwatch(); this.trips?.drop(); this.emit({ state: 'denied' }); }
        // position lost (tunnel, checkpoint hall): no pin rather than an old one. A timeout is only a phone that has not moved
        else if (err.code === err.POSITION_UNAVAILABLE) setHere(null);
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 60_000 },
    );
    this.timer = setInterval(() => {
      const now = Date.now();
      geo.tick(now);
      this.tickTrip(now);
      if (!geo.current) this.queue.abandon();
      this.queue.add([], now);
      void this.queue.flush(now);
      this.emit({});
    }, 15_000);
  }
  private unwatch() {
    setHere(null);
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
    this.status = { ...this.status, ...p, zone: p.zone !== undefined ? p.zone : this.geo?.current ?? null, pending: this.queue.pending, trip: this.trips?.live ?? null };
    this.onChange(this.status);
  }
}
