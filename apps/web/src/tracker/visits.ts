// Turns zone events into visit rows and sends them in batches to the single Supabase RPC.
// One row per visit: enter -> last_seen updates every 2–3 min (batched) -> exit with walking/vehicle.
// Updates queue while offline. DOM-free so the simulator runs the same code.
import type { Speed, ZoneEvent } from './geofence';

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export interface Item { id: string; anon: string; zone: string; op: 'enter' | 'seen' | 'exit'; at: number; acc?: number; spd?: Speed }
export type Send = (batch: Item[]) => Promise<'ok' | 'retry' | 'drop' | 'reauth'>;

const QKEY = 'bp.queue.v1';
const IDKEY = 'bp.anon.v1';
const SEEN_EVERY_MS = 150_000; // 2.5 min
const MIN_FLUSH_GAP_MS = 25_000; // keeps us well under 30 calls / 10 min
const MAX_BATCH = 50;
const MAX_QUEUE = 500;
const MAX_AGE_MS = 6 * 3600_000; // the server refuses anything older

/** The anonymous ID while it is still in use (24 hours), else null. Never creates one. */
export function liveAnon(store: KV, now: number): string | null {
  let rec: { id: string; at: number } | null = null;
  try { rec = JSON.parse(store.getItem(IDKEY) ?? 'null'); } catch { rec = null; }
  return !rec || now - rec.at >= 24 * 3600_000 || now < rec.at ? null : rec.id;
}

export function anonId(store: KV, now: number, uuid: () => string): string {
  const live = liveAnon(store, now);
  if (live) return live;
  const rec = { id: uuid(), at: now };
  store.setItem(IDKEY, JSON.stringify(rec));
  return rec.id;
}

/** The current anonymous ID, if one exists (never creates one). */
export function peekAnon(store: KV): string | null {
  try { return (JSON.parse(store.getItem(IDKEY) ?? 'null') as { id: string } | null)?.id ?? null; } catch { return null; }
}

export class VisitQueue {
  private q: Item[];
  private open: { id: string; anon: string; zone: string; lastSeenSent: number } | null = null;
  private lastFlush = 0;
  private flushing = false;
  constructor(private store: KV, private send: Send, private uuid: () => string = () => crypto.randomUUID()) {
    try { this.q = JSON.parse(store.getItem(QKEY) ?? '[]'); } catch { this.q = []; }
  }
  get pending() { return this.q.length; }

  add(evs: ZoneEvent[], now: number) {
    for (const e of evs) {
      if (e.op === 'enter') {
        const anon = anonId(this.store, now, this.uuid);
        this.open = { id: this.uuid(), anon, zone: e.zone, lastSeenSent: e.ts };
        this.q.push({ id: this.open.id, anon, zone: e.zone, op: 'enter', at: e.ts, acc: e.acc });
      } else if (e.op === 'exit' && this.open && this.open.zone === e.zone) {
        this.q.push({ id: this.open.id, anon: this.open.anon, zone: e.zone, op: 'exit', at: e.ts, acc: e.acc, spd: e.spd });
        this.open = null;
      }
    }
    // last_seen heartbeat every 2.5 min while inside; only the latest one per visit is kept
    if (this.open && now - this.open.lastSeenSent >= SEEN_EVERY_MS) {
      this.q = this.q.filter((i) => !(i.op === 'seen' && i.id === this.open!.id));
      this.q.push({ id: this.open.id, anon: this.open.anon, zone: this.open.zone, op: 'seen', at: now });
      this.open.lastSeenSent = now;
    }
    if (this.q.length > MAX_QUEUE) this.q = this.q.slice(-MAX_QUEUE);
    this.save();
  }
  /** forget the open visit without an exit (paused / lost) */
  abandon() { this.open = null; }
  clear() { this.q = []; this.open = null; this.save(); this.store.removeItem(IDKEY); }

  async flush(now: number, force = false): Promise<void> {
    if (this.flushing) return;
    if (this.q.some((i) => now - i.at > MAX_AGE_MS)) { this.q = this.q.filter((i) => now - i.at <= MAX_AGE_MS); this.save(); }
    if (this.q.length === 0) return;
    const urgent = this.q.some((i) => i.op !== 'seen');
    if (!force && now - this.lastFlush < (urgent ? MIN_FLUSH_GAP_MS : SEEN_EVERY_MS)) return;
    this.flushing = true;
    this.lastFlush = now;
    // one anonymous ID at a time: a session accepts one only, and two IDs in one request would link them
    const other = this.q.findIndex((i) => i.anon !== this.q[0].anon);
    const batch = this.q.slice(0, other < 0 ? MAX_BATCH : Math.min(other, MAX_BATCH));
    try {
      const r = await this.send(batch);
      if (r === 'ok' || r === 'drop') {
        // remove exactly the sent items: add()/clear() may have reshaped the queue while the request was in flight
        const sent = new Set(batch);
        this.q = this.q.filter((i) => !sent.has(i));
        this.save();
      }
    } catch { /* offline: keep queued */ }
    finally { this.flushing = false; }
  }
  private save() { try { this.store.setItem(QKEY, JSON.stringify(this.q)); } catch { /* quota */ } }
}

/** Default sender: POST /rest/v1/rpc/ingest_visits with the session token of the batch's anonymous ID. */
export function rpcSender(supabaseUrl: string, anonKey: string, getToken: (anon: string) => Promise<string | null>, onReauth?: (anon: string) => void, fetchImpl: typeof fetch = fetch): Send {
  return async (batch) => {
    const token = await getToken(batch[0].anon);
    if (!token) return 'retry';
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/ingest_visits`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ session_token: token, batch }),
      keepalive: true,
    });
    if (res.ok) {
      const j = (await res.json()) as { ok: boolean; error?: string };
      if (j.ok) return 'ok';
      return j.error === 'rate_limited' ? 'retry' : 'drop';
    }
    const text = await res.text();
    if (text.includes('invalid session')) { onReauth?.(batch[0].anon); return 'reauth'; }
    return res.status >= 500 ? 'retry' : 'drop';
  };
}
