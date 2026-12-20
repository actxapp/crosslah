// "Your crossing": the zone events the geofence already makes, turned into one trip on the phone.
// A trip starts at the departure checkpoint (its bus bay included) and ends once the arrival checkpoint is left.
// Nothing here is sent anywhere; trips are kept on the phone for 48 hours, like visits on the server.
import type { Direction, ZoneEvent } from './geofence';
import type { KV } from './visits';
import type { ZoneProps } from '../lib/types';

export type StageKind = 'dep' | 'between' | 'bridge' | 'arr';
/** `est`: worked out, not seen (the arrival hall when the phone was locked through it) */
export interface Stage { kind: StageKind; zone: string | null; min: number; est?: boolean }
export type TripCrossing = 'causeway' | 'second_link';
/** `estimated`: the arrival hall was not seen, so the end is a fair guess (shown as "about") */
/** `from: 'bridge'`: first seen on the bridge (the app was opened there), so there is no departure checkpoint time */
export interface Trip { id: string; dir: Direction; crossing: TripCrossing; start: number; end: number; total: number; stages: Stage[]; counted: boolean; estimated?: boolean; from?: 'bridge' }
/** a crossing under way: where the phone last saw you, for the "Timing your crossing" strip */
export interface LiveTrip { dir: Direction; crossing: TripCrossing; start: number; kind: 'dep' | 'bridge' | 'arr'; zone: string; at: number; from?: 'bridge' }

export const TRIPS_KEY = 'bp.trips.v1', COUNT_KEY = 'bp.shareCount';
const KEEP_MS = 48 * 3600_000;
const LONGEST_MS = 6 * 3600_000;
const LEFT_MS = 5 * 60_000; // out of the arrival hall this long: really left (GPS bounces back in for a minute or two)
const LOST_MS = 30 * 60_000; // arrival seen, then nothing: end at the last time we saw it
const MISSED_MS = 20 * 60_000; // on the far side with no arrival and nothing seen this long: the arrival hall was missed
const GUESS_MS = 60 * 60_000; // first seen on the far side later than this after the last checkpoint: can't tell when you arrived
const NEAR_MS = 2 * 60_000; // well past the checkpoint this soon after the bridge: a GPS jump, not a crossing; also the shortest guessed arrival
const EDGE_MS = 30_000; // a fix this close to an area's first sighting may be that same arrival (not yet confirmed)

type Span = { zone: string; first: number; last: number };
// dep: null when the crossing was first seen on the bridge (the app opened there)
// blindB / blindA: no fix outside every area in the gap before the bridge / arrival (the phone was locked there)
// outs: fixes outside every area since the last area was first seen; far: first fix on the far side, no arrival yet
type Open = {
  dir: Direction; crossing: TripCrossing; dep: Span | null; bridge: Span | null; arr: (Span & { leftAt: number | null }) | null; counted: boolean;
  blindB: boolean; blindA: boolean; outs: number[]; far: number | null;
};
/** where a fix outside every area is: near the arrival hall (its approach road), far from the departure checkpoint */
export interface FixAt { nearArr?: boolean; farFromDep?: boolean }

const mins = (ms: number) => Math.round(ms / 60_000);
/** no fix outside every area between the last sighting before and the first one after: we can't tell where the time went */
const blind = (outs: number[], before: number, after: number) => !outs.some((t) => t > before && t < after - EDGE_MS);
const startOf = (c: Open) => c.dep?.first ?? c.bridge!.first;
/** the last time we saw you on the way: at the departure checkpoint or on the bridge */
const lastOf = (c: Open) => Math.max(c.dep?.last ?? 0, c.bridge?.last ?? 0);

export class TripTracker {
  private cur: Open | null = null;
  constructor(private zones: Map<string, ZoneProps>, private dir: Direction) {}

  setZones(z: Map<string, ZoneProps>) { this.zones = z; }
  setDirection(d: Direction) { if (d !== this.dir) { this.dir = d; this.cur = null; } }
  get open() { return this.cur !== null; }
  get live(): LiveTrip | null {
    const c = this.cur;
    if (!c) return null;
    const s = c.arr ?? (c.bridge && (!c.dep || c.bridge.last >= c.dep.last) ? c.bridge : c.dep!);
    const kind = s === c.arr ? 'arr' : s === c.bridge ? 'bridge' : 'dep';
    const l: LiveTrip = { dir: c.dir, crossing: c.crossing, start: startOf(c), kind, zone: s.zone, at: s.last };
    if (!c.dep) l.from = 'bridge';
    return l;
  }
  /**
   * A good fix outside every area (side: which side of the border, if sure; at: where it is relative to the
   * checkpoints). On the far side after the arrival hall: it is over now. On the far side, away from the arrival hall,
   * with no arrival seen: the phone was locked through it; once nothing new has been seen for 20 min, the crossing ends
   * as an estimate (see `guess`). Still on the near side, far from the checkpoint and no bridge seen for 20 min: you
   * turned back.
   */
  onSide(side: 'sg' | 'my' | null, now: number, at: FixAt = {}): Trip | null {
    const c = this.cur;
    if (!c) return null;
    c.outs.push(now);
    if (c.outs.length > 200) c.outs.shift(); // only the latest matter: the gap is always the most recent one
    const far = c.dir === 'jb_to_sg' ? 'sg' : 'my';
    if (side && side !== far) {
      if (!c.bridge && c.dep && at.farFromDep && now - c.dep.last > MISSED_MS) this.cur = null;
      // started on the bridge, then only ever seen back on the near side: a GPS blip from beside the bridge
      if (!c.dep && !c.arr && c.bridge && now - c.bridge.last > MISSED_MS) this.cur = null;
      return null;
    }
    if (!side) return null;
    if (c.arr) return c.arr.leftAt != null ? this.finish() : this.tick(now);
    if (!at.nearArr) c.far ??= now;
    const last = lastOf(c);
    if (c.far != null && now - last > MISSED_MS) return this.guess(last, c.far);
    return this.tick(now);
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
  private open1(crossing: TripCrossing, dep: Span | null, bridge: Span | null): Open {
    return { dir: this.dir, crossing, dep, bridge, arr: null, counted: false, blindB: false, blindA: false, outs: [], far: null };
  }

  /** a finished trip, once; `published(zone)` says whether that area is on the live board right now */
  onEvents(evs: ZoneEvent[], now: number, published: (zone: string) => boolean): Trip | null {
    let done = this.tick(now, false); // a guess must not beat an arrival hall in these very events
    for (const e of evs) {
      const r = this.role(e.zone);
      if (!r) {
        // somewhere else entirely, well after leaving the arrival hall: the crossing is over
        if (e.op === 'enter' && this.cur?.arr?.leftAt != null) done ??= this.finish();
        continue;
      }
      if (r === 'dep' && this.cur?.arr) done ??= this.finish(); // a new crossing begins
      const xing = this.crossingOf(e.zone);
      if (!this.cur) {
        // a crossing starts at the departure checkpoint, or on the bridge if that is where the app was opened
        if (e.op !== 'enter' || !xing || r === 'arr') continue;
        const span = { zone: e.zone, first: e.ts, last: e.ts };
        this.cur = r === 'dep' ? this.open1(xing, span, null) : this.open1(xing, null, span);
      }
      let c = this.cur;
      if (xing && xing !== c.crossing) {
        // the other crossing: a GPS slip, unless it is its departure checkpoint before any bridge (you went there instead)
        if (r === 'dep' && e.op === 'enter' && !c.bridge && !c.arr) this.cur = this.open1(xing, { zone: e.zone, first: e.ts, last: e.ts }, null);
        continue;
      }
      if (r === 'dep' && c.bridge && !c.arr && c.bridge.last - c.bridge.first < NEAR_MS) {
        // a moment on the bridge, then the checkpoint again: that was a GPS blip, not the crossing
        if (c.dep) { c.bridge = null; c.blindB = false; c.outs = []; }
        else this.cur = c = this.open1(c.crossing, { zone: e.zone, first: e.ts, last: e.ts }, null);
      }
      if (r === 'dep') {
        if (!c.dep || c.bridge) continue; // on the bridge for a while already: a jump back, not a new queue
        const d = c.dep;
        d.last = Math.max(d.last, e.ts);
        if (c.far != null && e.ts >= c.far) c.far = null; // back at the checkpoint: not over yet
        if (this.zones.get(e.zone)?.kind === 'ciq_departure') d.zone = e.zone;
      } else if (r === 'bridge') {
        if (!c.bridge) { c.blindB = !!c.dep && blind(c.outs, c.dep.last, e.ts); c.outs = []; }
        const b = (c.bridge ??= { zone: e.zone, first: e.ts, last: e.ts });
        b.last = Math.max(b.last, e.ts);
        if (c.far != null && e.ts >= c.far) c.far = null;
      } else {
        if (!c.arr) { c.blindA = blind(c.outs, lastOf(c), e.ts); c.outs = []; }
        const a = (c.arr ??= { zone: e.zone, first: e.ts, last: e.ts, leftAt: null });
        a.last = Math.max(a.last, e.ts);
        a.leftAt = e.op === 'exit' ? e.ts : null;
      }
      if (e.op !== 'exit' && published(e.zone)) c.counted = true;
    }
    return done;
  }

  /**
   * Ends a crossing that is over, drops one that never reached the other side. With no new fix (the timer, or back on
   * screen before the first fix), a guess waits an hour: the next fix may still show the arrival hall.
   */
  tick(now: number, guessOk = true): Trip | null {
    const c = this.cur;
    if (!c) return null;
    if (c.arr) {
      if (c.arr.leftAt != null ? now - c.arr.leftAt >= LEFT_MS : now - c.arr.last >= LOST_MS) return this.finish();
      return null;
    }
    const last = lastOf(c);
    if (guessOk && c.far != null && now - last > GUESS_MS) return this.guess(last, c.far);
    if (now - startOf(c) > LONGEST_MS) this.cur = null;
    return null;
  }

  /**
   * The arrival hall was missed: last seen at the checkpoint or on the bridge at `last`, first seen on the far side at
   * `far`. You arrived somewhere in between: call it halfway (at least 2 min on). Over an hour apart, we can't tell;
   * under 2 min, it was a GPS jump: no crossing either way.
   */
  private guess(last: number, far: number): Trip | null {
    if (far - last > GUESS_MS || far - last < NEAR_MS) { this.cur = null; return null; }
    return this.finish(Math.max(Math.round((last + far) / 2), last + NEAR_MS));
  }

  /** `guessEnd`: the arrival hall was not seen and this is the estimated end */
  private finish(guessEnd?: number): Trip | null {
    const c = this.cur;
    this.cur = null;
    if (!c || (!c.arr && guessEnd == null)) return null;
    const start = startOf(c);
    // a gap the phone was locked through is split halfway between the areas on either side
    let depEnd = c.dep?.last ?? start;
    let bStart = c.bridge?.first ?? 0, bEnd = c.bridge?.last ?? 0;
    if (c.dep && c.bridge && c.blindB) depEnd = bStart = (depEnd + bStart) / 2;
    let aStart: number, end: number;
    if (c.arr) {
      aStart = c.arr.first; end = c.arr.last;
      if (c.blindA) {
        const mid = ((c.bridge ? bEnd : depEnd) + aStart) / 2;
        if (c.bridge) bEnd = mid; else depEnd = mid;
        aStart = mid;
      }
    } else {
      aStart = c.bridge ? bEnd : depEnd; end = guessEnd!;
    }
    if (end - start > LONGEST_MS || end <= start) return null;
    const total = mins(end - start);
    const dep = c.dep ? mins(depEnd - start) : 0, bridge = c.bridge ? mins(bEnd - bStart) : 0, arr = mins(end - aStart);
    const between = Math.max(0, total - dep - bridge - arr);
    const stages: Stage[] = c.dep ? [{ kind: 'dep', zone: c.dep.zone, min: dep }] : [];
    if (between > 0) stages.push({ kind: 'between', zone: null, min: between });
    if (c.bridge) stages.push({ kind: 'bridge', zone: c.bridge.zone, min: bridge });
    stages.push(c.arr ? { kind: 'arr', zone: c.arr.zone, min: arr } : { kind: 'arr', zone: null, min: arr, est: true });
    const t: Trip = { id: crypto.randomUUID(), dir: c.dir, crossing: c.crossing, start, end, total, stages, counted: c.counted };
    if (!c.dep) t.from = 'bridge';
    if (!c.arr) t.estimated = true;
    return t;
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
