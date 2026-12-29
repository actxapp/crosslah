// v1.6.7: the dashboard's road readings, part by part. Five parts in driving order: 1 before the first checkpoint,
// 2 at it (the booths), 3 the bridge, 4 before the second checkpoint, 5 at it. The booths are red on the maps in nearly
// every reading (cars stop for immigration), so they are never counted as road and, since v1.6.17, not shown.
import type { Crossing, Direction, Mode, RoadLevel, RoadRead, Snapshot } from './types';

/** A reading older than this is not shown (a phone can hold an old snapshot). */
export const FRESH_MIN = 20;
/** The road parts (not the booths). */
export const ROAD_PARTS = [1, 3, 4] as const;
export type RoadPart = (typeof ROAD_PARTS)[number];
const BRIDGE_ONLY: readonly RoadPart[] = [3];

/** The road parts shown for a way of travelling (v1.6.8). Buses share the bridge with cars but usually have their own
 *  lane near the checkpoints (owner, 25 Dec 2026), so a bus is shown the bridge only; walking, none. */
export function roadPartsFor(mode: Mode): readonly RoadPart[] {
  return mode === 'bus' ? BRIDGE_ONLY : mode === 'walk' ? [] : ROAD_PARTS;
}
export type Checkpoint = 'wdl' | 'tuas' | 'bsi' | 'ksab';

/** The trip's readings when its newest is at most 20 minutes old and not ahead of the phone's clock. */
export function freshTrip(s: Snapshot | null | undefined, c: Crossing, d: Direction, now: number): { at: number; r: RoadRead[] } | null {
  const trip = s?.roads?.trips?.[`${c}_${d}`];
  if (!trip || !Array.isArray(trip.r) || !trip.r.length) return null;
  const at = Date.parse(trip.at);
  if (!Number.isFinite(at) || at > now + 60_000 || now - at > FRESH_MIN * 60_000) return null;
  return { at, r: trip.r };
}

/** One stretch of the queue: km of slow and jammed road (as drawn), the stretch's length, and the km shown (one decimal). */
export interface Stretch { part: RoadPart; slow: number; jam: number; len: number; km: number }
/** `km`: the stretches shown, added up (0: no queue), and `exact` before rounding; `open`: the road before the first checkpoint is
 *  full to the end of what the maps show, so the queue may be longer; `was`: half an hour before, null when not known; `trend` against it. */
export interface QueueNow { parts: Stretch[]; km: number; exact: number; open: boolean; was: number | null; trend: -1 | 0 | 1 }
/** In tenths of a km. Under 0.2 in all is no queue. Over 25-30 Dec 2026 the length moved up to 0.2 km by itself between
 *  readings, so a smaller change or difference than 0.3 says nothing; nor does one made by the rounding (REAL_DIFF, km). */
const NO_QUEUE = 2, CLEAR_DIFF = 3, REAL_DIFF = 0.2, FULL = 0.95;
const tenths = (km: number) => Math.round(km * 10);
/** a against b, as shown (tenths) and exact (km): 1 clearly longer, -1 clearly shorter, 0 about the same */
const compare = (a: number, b: number, exactA: number, exactB: number) =>
  (Math.abs(a - b) < CLEAR_DIFF || Math.abs(exactA - exactB) < REAL_DIFF ? 0 : a > b ? 1 : -1);

/** The trip's queue in km from a fresh reading (server: queue_km()); null while its switch is off, or when a stretch was
 *  not read, because the sum would look shorter than it is. A bus: the bridge alone (roadPartsFor). */
export function queueNow(s: Snapshot | null | undefined, c: Crossing, d: Direction, now: number, mode: Mode): QueueNow | null {
  const shown = roadPartsFor(mode);
  if (!shown.length || !freshTrip(s, c, d, now)) return null;
  const { q, was } = s!.roads!.trips[`${c}_${d}`]!;
  const good = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && x >= 0) && p[2] > 0;
  if (!Array.isArray(q) || q.length !== 3) return null;
  const mine = shown.map((p) => q[ROAD_PARTS.indexOf(p)]);
  if (!mine.every(good)) return null;
  const add = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const km = mine.map(([slow, jam]) => tenths(slow + jam)), sum = add(km), none = sum < NO_QUEUE;
  const old = Array.isArray(was) ? shown.map((p) => was[ROAD_PARTS.indexOf(p)]) : [null];
  const past = old.every((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0) ? old : null;
  const before = past && add(past.map(tenths)), exact = none ? 0 : add(mine.map(([slow, jam]) => slow + jam));
  return {
    parts: mine.map(([slow, jam, len], i) => ({ part: shown[i]!, len, ...(none ? { slow: 0, jam: 0, km: 0 } : { slow, jam, km: km[i]! / 10 }) })),
    km: none ? 0 : sum / 10, exact, open: shown[0] === 1 && mine[0]![0] + mine[0]![1] >= FULL * mine[0]![2], was: before == null ? null : before / 10,
    trend: none || !past ? 0 : compare(sum, before!, exact, add(past)),
  };
}

/** Which crossing has the shorter queue: 'same' under 0.3 km apart, 'none' when neither has one; null: the one that looks shorter
 *  (or as long) may go on past the maps. */
export function shorter(a: QueueNow, b: QueueNow): 'a' | 'b' | 'same' | 'none' | null {
  if (!a.km && !b.km) return 'none';
  const by = compare(tenths(a.km), tenths(b.km), a.exact, b.exact);
  if (by === 0) return a.open || b.open ? null : 'same';
  return by < 0 ? (a.open ? null : 'a') : b.open ? null : 'b';
}

/** The slowest road part of a read (ties to the later part), 'clear' when all are clear, null when none was read. */
export function worstRoad(read: RoadRead, parts: readonly RoadPart[] = ROAD_PARTS): { part: RoadPart; level: RoadLevel } | 'clear' | null {
  let best: { part: RoadPart; level: RoadLevel } | null = null;
  for (const part of parts) {
    const level = read[part];
    if (level == null) continue;
    if (!best || level >= best.level) best = { part, level };
  }
  if (!best) return null;
  return best.level === 0 ? 'clear' : best;
}

/** A road part whose new level has held for 2+ reads after a different one, within the reads given (newest first).
 *  ago = minutes from the trip's newest read back to the oldest read at the new level. One line: the biggest jump, ties
 *  to the most recent. */
export function roadChange(r: RoadRead[], parts: readonly RoadPart[] = ROAD_PARTS): { part: RoadPart; from: RoadLevel; to: RoadLevel; ago: number } | null {
  let best: { part: RoadPart; from: RoadLevel; to: RoadLevel; ago: number } | null = null;
  for (const part of parts) {
    const to = r[0]?.[part];
    if (to == null) continue;
    let n = 1;
    while (n < r.length && r[n]![part] === to) n++;
    const from = r[n]?.[part];
    if (n < 2 || from == null) continue;
    const c = { part, from, to, ago: r[n - 1]![0] };
    const jump = Math.abs(to - from), bestJump = best ? Math.abs(best.to - best.from) : -1;
    if (jump > bestJump || (jump === bestJump && c.ago < best!.ago)) best = c;
  }
  return best;
}

/** Which crossing's road is clearer now: the lower sum of road-part levels; null when either has an unread road part. */
export function clearer(a: RoadRead, b: RoadRead, parts: readonly RoadPart[] = ROAD_PARTS): 'a' | 'b' | 'same' | null {
  const sum = (x: RoadRead) => (parts.some((p) => x[p] == null) ? null : parts.reduce((t, p) => t + x[p]!, 0));
  const sa = sum(a), sb = sum(b);
  if (sa == null || sb == null) return null;
  return sa === sb ? 'same' : sa < sb ? 'a' : 'b';
}

/** The first and second checkpoint in driving order. */
export function checkpoints(c: Crossing, d: Direction): [Checkpoint, Checkpoint] {
  const [sg, jb]: [Checkpoint, Checkpoint] = c === 'causeway' ? ['wdl', 'bsi'] : ['tuas', 'ksab'];
  return d === 'sg_to_jb' ? [sg, jb] : [jb, sg];
}
