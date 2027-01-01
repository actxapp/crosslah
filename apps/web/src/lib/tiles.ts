// The extra tiles of the Shophouse look (v2.0.1): which one goes where, and what each may say. All of it comes from times
// the app already shows (Plan's hours, the week in Trends, the weather line, the buses on the map); nothing is worked out anew.
import { SAVES_MIN } from './nav';
import { runsAt } from './onward';
import { FIRST_HR } from './planday';
import type { Series } from './forecast';
import type { Crossing, Route } from './types';

export type TileId = 'later' | 'rain' | 'week' | 'buses' | 'back';
export const TILES: TileId[] = ['later', 'rain', 'week', 'buses', 'back'];

/** The order kept on this phone ("later,rain,…"). A name this version does not know goes, one it misses comes last. */
export function readTiles(raw: string | null): TileId[] {
  const kept = [...new Set((raw ?? '').split(','))].filter((x): x is TileId => (TILES as string[]).includes(x));
  return [...kept, ...TILES.filter((x) => !kept.includes(x))];
}
/** One place earlier (-1) or later (1) among the tiles on screen. */
export function moveTile(order: TileId[], id: TileId, step: -1 | 1, shown: TileId[]): TileId[] {
  const seen = order.filter((x) => shown.includes(x)), next = seen[seen.indexOf(id) + step];
  if (!next) return order;
  const rest = order.filter((x) => x !== id), at = rest.indexOf(next);
  return [...rest.slice(0, step < 0 ? at : at + 1), id, ...rest.slice(step < 0 ? at : at + 1)];
}
/** The tiles that take a whole row: the week, and a small one with no small one left to sit beside. */
export function wideTiles(shown: TileId[]): Set<TileId> {
  const wide = new Set<TileId>();
  for (let i = 0; i < shown.length; i++) {
    if (shown[i] !== 'week' && shown[i + 1] && shown[i + 1] !== 'week') i++;
    else wide.add(shown[i]!);
  }
  return wide;
}

export type Later = { hr: number; m: number; c: Crossing } | 'now' | 'none' | null;
/** s, now: Plan's hours and its time now. board: the time the page shows now, which may hold the visitor's own live road
 *  check; the wait is judged by the longer of the two. runs: whether that hour has a bus */
type Way = { s: Series; now: number | null; board?: number | null; runs?: (hr: number) => boolean };
/** "Go later?": the quickest hour still to come today by either crossing. 'now': none is worth the wait. 'none': the day is
 *  over. null: no times. */
export function laterBest(hour: number, cw: Way, sl: Way | null): Later {
  const ways: [Crossing, Way][] = sl ? [['causeway', cw], ['second_link', sl]] : [['causeway', cw]];
  if (hour >= 23) return 'none';
  let best: Exclude<Later, string | null> | null = null;
  for (let hr = Math.max(hour + 1, FIRST_HR); hr < 24; hr++) for (const [c, w] of ways) {
    const m = w.s[hr];
    if (m != null && (!best || m < best.m) && (!w.runs || w.runs(hr))) best = { hr, m, c };
  }
  const now = Math.min(...ways.map(([, w]) => (w.now == null ? Infinity : Math.max(w.now, w.board ?? 0))));
  return best && now - best.m < SAVES_MIN ? 'now' : best;
}

/** Does any bus of this crossing run when the hour starts? Before the list of routes is here: from 6 am. */
export const busRuns = (routes: Route[] | null | undefined, c: Crossing) => (hr: number) =>
  (routes ? routes.some((r) => r.crossing === c && runsAt(r.hours, (hr - 8) * 3600_000)) : hr >= 6);

/** The hour that is busiest over these days together. flat: it is hardly slower than the quickest one. */
export function busyHour(days: Series[]): { hr: number; flat: boolean } | null {
  let top: { hr: number; m: number } | null = null, low = Infinity;
  for (let hr = FIRST_HR; days.length && hr < 24; hr++) {
    if (days.some((s) => s[hr] == null)) continue;
    const m = days.reduce((a, s) => a + s[hr]!, 0) / days.length;
    if (!top || m > top.m) top = { hr, m };
    low = Math.min(low, m);
  }
  return top && { hr: top.hr, flat: top.m < low * 1.2 };
}

export type RainState = 'now' | 'soon' | 'later' | 'none' | 'unknown';
/** The heading of the rain tile, from wxNow: rain within 3 hours is "soon". */
export function rainState(w: { fc: string | null; raining: boolean | null; likely: unknown; later: { from: string } | null }, now: number): RainState {
  if (w.raining) return 'now';
  if (w.likely) return 'soon';
  if (w.later) return Date.parse(w.later.from) - now <= 3 * 3600_000 ? 'soon' : 'later';
  return w.fc ? 'none' : 'unknown';
}
