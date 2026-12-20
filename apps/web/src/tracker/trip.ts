// "Your crossing": the zone events the geofence already makes, turned into one trip on the phone.
// A trip starts at the departure checkpoint (its bus bay included) and ends once the arrival checkpoint is left.
// Nothing here is sent anywhere; trips are kept on the phone for 48 hours, like visits on the server.
import type { Direction, ZoneEvent } from './geofence';
import type { KV } from './visits';
import type { ZoneProps } from '../lib/types';

export type StageKind = 'dep' | 'between' | 'bridge' | 'arr';
export interface Stage { kind: StageKind; zone: string | null; min: number }
export type TripCrossing = 'causeway' | 'second_link';
export interface Trip { id: string; dir: Direction; crossing: TripCrossing; start: number; end: number; total: number; stages: Stage[]; counted: boolean }

export const TRIPS_KEY = 'bp.trips.v1', COUNT_KEY = 'bp.shareCount';
const KEEP_MS = 48 * 3600_000;
const LONGEST_MS = 6 * 3600_000;
const LEFT_MS = 5 * 60_000; // out of the arrival hall this long: really left (GPS bounces back in for a minute or two)
const LOST_MS = 30 * 60_000; // arrival seen, then nothing: end at the last time we saw it
const MISSED_MS = 20 * 60_000; // on the far side with no arrival and nothing seen this long: the crossing was missed

type Span = { zone: string; first: number; last: number };
type Open = { dir: Direction; crossing: TripCrossing; dep: Span; bridge: Span | null; arr: (Span & { leftAt: number | null }) | null; counted: boolean };

const mins = (ms: number) => Math.round(ms / 60_000);

export class TripTracker {
  private cur: Open | null = null;
  constructor(private zones: Map<string, ZoneProps>, private dir: Direction) {}

  setZones(z: Map<string, ZoneProps>) { this.zones = z; }
  setDirection(d: Direction) { if (d !== this.dir) { this.dir = d; this.cur = null; } }
  get open() { return this.cur !== null; }
  /**
   * A fix on one side of the border, outside every area. On the far side with no arrival seen, the crossing was
   * missed (phone locked through the checkpoint): forget it so the direction can follow again. On the far side
   * after the arrival hall: it is over now.
   */
  onSide(side: 'sg' | 'my' | null, now: number): Trip | null {
    const c = this.cur;
    if (!c || !side || side !== (c.dir === 'jb_to_sg' ? 'sg' : 'my')) return null;
    if (c.arr) return c.arr.leftAt != null ? this.finish() : this.tick(now);
    // just off the bridge the bus is already on the far side: only a long silence means the arrival was missed
    if (now - Math.max(c.dep.last, c.bridge?.last ?? 0) > MISSED_MS) this.cur = null;
    return null;
  }
  /** sharing paused or the ID renewed: forget the crossing under way */
  drop() { this.cur = null; }

  private role(id: string): 'dep' | 'bridge' | 'arr' | null {
    const p = this.zones.get(id);
    if (!p || (p.dir !== 'both' && p.dir !== this.dir)) return null;
    if (p.kind === 'ciq_departure') return 'dep';
    if (p.role === 'ciq_bay' && p.place && this.zones.get(p.place)?.kind === 'ciq_departure') return 'dep';
    if (p.kind === 'bridge') return 'bridge';
    if (p.kind === 'ciq_arrival') return 'arr';
    return null;
  }
  private crossingOf(id: string): TripCrossing | null {
    const p = this.zones.get(id);
    const c = p?.crossing ?? (p?.place ? this.zones.get(p.place)?.crossing : undefined);
    return c === 'causeway' || c === 'second_link' ? c : null;
  }

  /** a finished trip, once; `published(zone)` says whether that area is on the live board right now */
  onEvents(evs: ZoneEvent[], now: number, published: (zone: string) => boolean): Trip | null {
    let done = this.tick(now);
    for (const e of evs) {
      const r = this.role(e.zone);
      if (!r) {
        // somewhere else entirely, well after leaving the arrival hall: the crossing is over
        if (e.op === 'enter' && this.cur?.arr?.leftAt != null) done ??= this.finish();
        continue;
      }
      if (r === 'dep') {
        if (this.cur?.arr) done ??= this.finish(); // a new crossing begins
        if (!this.cur) {
          if (e.op !== 'enter') continue;
          const c = this.crossingOf(e.zone);
          if (!c) continue;
          this.cur = { dir: this.dir, crossing: c, dep: { zone: e.zone, first: e.ts, last: e.ts }, bridge: null, arr: null, counted: false };
        }
        const d = this.cur.dep;
        d.last = Math.max(d.last, e.ts);
        if (this.zones.get(e.zone)?.kind === 'ciq_departure') d.zone = e.zone;
      } else if (this.cur) {
        if (r === 'bridge') {
          const b = (this.cur.bridge ??= { zone: e.zone, first: e.ts, last: e.ts });
          b.last = Math.max(b.last, e.ts);
        } else {
          const a = (this.cur.arr ??= { zone: e.zone, first: e.ts, last: e.ts, leftAt: null });
          a.last = Math.max(a.last, e.ts);
          a.leftAt = e.op === 'exit' ? e.ts : null;
        }
      } else continue;
      if (e.op !== 'exit' && published(e.zone)) this.cur.counted = true;
    }
    return done;
  }

  /** ends a crossing that is over, drops one that never reached the other side */
  tick(now: number): Trip | null {
    const c = this.cur;
    if (!c) return null;
    if (c.arr) {
      if (c.arr.leftAt != null ? now - c.arr.leftAt >= LEFT_MS : now - c.arr.last >= LOST_MS) return this.finish();
    } else if (now - c.dep.first > LONGEST_MS) this.cur = null;
    return null;
  }

  private finish(): Trip | null {
    const c = this.cur;
    this.cur = null;
    if (!c?.arr) return null;
    const start = c.dep.first, end = c.arr.last;
    if (end - start > LONGEST_MS || end <= start) return null;
    const total = mins(end - start);
    const dep = mins(c.dep.last - start), bridge = c.bridge ? mins(c.bridge.last - c.bridge.first) : 0, arr = mins(c.arr.last - c.arr.first);
    const between = Math.max(0, total - dep - bridge - arr);
    const stages: Stage[] = [{ kind: 'dep', zone: c.dep.zone, min: dep }];
    if (between > 0) stages.push({ kind: 'between', zone: null, min: between });
    if (c.bridge) stages.push({ kind: 'bridge', zone: c.bridge.zone, min: bridge });
    stages.push({ kind: 'arr', zone: c.arr.zone, min: arr });
    return { id: crypto.randomUUID(), dir: c.dir, crossing: c.crossing, start, end, total, stages, counted: c.counted };
  }
}

const KINDS = ['dep', 'between', 'bridge', 'arr'];
const isTrip = (x: unknown): x is Trip => {
  const t = x as Trip;
  return !!t && typeof t === 'object' && typeof t.id === 'string' && Number.isFinite(t.start) && Number.isFinite(t.end) && Number.isFinite(t.total)
    && (t.dir === 'jb_to_sg' || t.dir === 'sg_to_jb') && (t.crossing === 'causeway' || t.crossing === 'second_link')
    && Array.isArray(t.stages) && t.stages.every((s) => !!s && KINDS.includes(s.kind) && Number.isFinite(s.min));
};

export function loadTrips(store: KV, now: number): Trip[] {
  try {
    const a: unknown = JSON.parse(store.getItem(TRIPS_KEY) ?? '[]');
    return Array.isArray(a) ? a.filter(isTrip).filter((t) => now - t.end < KEEP_MS) : [];
  } catch {
    return [];
  }
}
export function tripCount(store: KV): number {
  const n = Number(store.getItem(COUNT_KEY));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
/** keeps the trip (and drops ones past 48 h); returns how many crossings this phone has shared */
export function saveTrip(store: KV, t: Trip, now: number): number {
  const n = tripCount(store) + 1;
  try {
    store.setItem(TRIPS_KEY, JSON.stringify([...loadTrips(store, now), t].filter((x) => now - x.end < KEEP_MS)));
    store.setItem(COUNT_KEY, String(n));
  } catch { /* storage full or blocked: the card still shows this once */ }
  return n;
}
/** "Get a new anonymous ID": the crossings go; the count stays (it holds no place or time) */
export function clearTrips(store: KV) { store.removeItem(TRIPS_KEY); }

export function milestone(count: number): 1 | 5 | 10 | 25 | null {
  return count === 1 || count === 5 || count === 10 || count === 25 ? count : null;
}
