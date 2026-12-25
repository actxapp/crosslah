// v1.6.7: the dashboard's road readings, part by part. Five parts in driving order: 1 before the first checkpoint,
// 2 at it (the booths), 3 the bridge, 4 before the second checkpoint, 5 at it. The booths are red on the maps in nearly
// every reading (cars stop for immigration), so they are compared with their usual hour, never counted as road.
import type { Crossing, Direction, RoadCell, RoadLevel, RoadRead, Snapshot } from './types';

/** A reading older than this is not shown (a phone can hold an old snapshot). */
export const FRESH_MIN = 20;
/** The road parts (not the booths). */
export const ROAD_PARTS = [1, 3, 4] as const;
export type RoadPart = (typeof ROAD_PARTS)[number];
export type Checkpoint = 'wdl' | 'tuas' | 'bsi' | 'ksab';

/** The trip's readings when its newest is at most 20 minutes old and not ahead of the phone's clock. */
export function freshTrip(s: Snapshot | null | undefined, c: Crossing, d: Direction, now: number): { at: number; r: RoadRead[] } | null {
  const trip = s?.roads?.trips?.[`${c}_${d}`];
  if (!trip || !Array.isArray(trip.r) || !trip.r.length) return null;
  const at = Date.parse(trip.at);
  if (!Number.isFinite(at) || at > now + 60_000 || now - at > FRESH_MIN * 60_000) return null;
  return { at, r: trip.r };
}

/** The usual cell for a weekday and hour; the all-days cell (dow 7) only when allDays. */
export function usualCell(cells: RoadCell[] | null | undefined, dow: number, hour: number, allDays: boolean): RoadCell | null {
  const at = (d: number) => cells?.find((x) => x[0] === d && x[1] === hour) ?? null;
  return at(dow) ?? (allDays ? at(7) : null);
}

/** A booth now against its usual: a note only when the level differs. */
export function boothNote(now: RoadLevel | null, usual: RoadLevel | null): 'busier' | 'quieter' | null {
  if (now == null || usual == null || now === usual) return null;
  return now > usual ? 'busier' : 'quieter';
}

/** The slowest road part of a read (ties to the later part), 'clear' when all are clear, null when none was read. */
export function worstRoad(read: RoadRead): { part: RoadPart; level: RoadLevel } | 'clear' | null {
  let best: { part: RoadPart; level: RoadLevel } | null = null;
  for (const part of ROAD_PARTS) {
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
export function roadChange(r: RoadRead[]): { part: RoadPart; from: RoadLevel; to: RoadLevel; ago: number } | null {
  let best: { part: RoadPart; from: RoadLevel; to: RoadLevel; ago: number } | null = null;
  for (const part of ROAD_PARTS) {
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
export function clearer(a: RoadRead, b: RoadRead): 'a' | 'b' | 'same' | null {
  const sum = (x: RoadRead) => (ROAD_PARTS.some((p) => x[p] == null) ? null : ROAD_PARTS.reduce((t, p) => t + x[p]!, 0));
  const sa = sum(a), sb = sum(b);
  if (sa == null || sb == null) return null;
  return sa === sb ? 'same' : sa < sb ? 'a' : 'b';
}

/** Plan: the cell for a weekday at the picked hour; with no hour, its usually worst hour from 05:00 to 23:00 (ties to
 *  the earliest). No all-days fallback: the line is about that weekday. */
export function planCell(cells: RoadCell[] | null | undefined, dow: number, hour: number | null): RoadCell | null {
  if (hour != null) return usualCell(cells, dow, hour, false);
  let best: RoadCell | null = null;
  for (const x of cells ?? []) {
    if (x[0] !== dow || x[1] < 5) continue;
    if (!best || x[2] > best[2] || (x[2] === best[2] && x[1] < best[1])) best = x;
  }
  return best;
}

/** The first and second checkpoint in driving order. */
export function checkpoints(c: Crossing, d: Direction): [Checkpoint, Checkpoint] {
  const [sg, jb]: [Checkpoint, Checkpoint] = c === 'causeway' ? ['wdl', 'bsi'] : ['tuas', 'ksab'];
  return d === 'sg_to_jb' ? [sg, jb] : [jb, sg];
}
