// How jammed one part of the trip is (v2.0.0): the looks colour the road, each checkpoint and the bridge on their own.
// The same five steps as the whole trip (lib/levels.ts), against that part's own quiet time. Nothing here changes a time.
import type { DriveEstimate } from './drive';
import { modeLevel, type Level } from './levels';
import type { Direction, Mode, RoadLevel } from './types';

/** under this many minutes over its quiet time a part is at most Normal: twice a 2-minute bridge is not a jam */
const LEAST_OVER_MIN = 2;

/** `most`: the whole trip's level. A few minutes at a checkpoint can be three times its quiet time on a trip that hardly feels it, and by bus and
 *  on foot the long ride or walk counts too; a part is never called worse than its trip, or one screen says "Normal" and "Very jammed" of the same trip. */
export function partLevel(mode: Mode, m: number | null | undefined, quiet: number | null | undefined, most: Level): Level {
  if (m == null || !quiet || !Number.isFinite(m)) return 0;
  return Math.min(modeLevel(mode, m / quiet), most, m - quiet < LEAST_OVER_MIN ? 2 : 5) as Level;
}

/** the parts of a car or motorbike trip, in the order they are passed: the first checkpoint is on the side you leave */
export function driveParts(mode: Mode, e: Pick<DriveEstimate, 'road' | 'stages' | 'quiet' | 'level'>, dir: Direction) {
  const at = (k: 'sg' | 'bridge' | 'jb') => partLevel(mode, e.stages[k], e.quiet[k], e.level), out = dir === 'sg_to_jb';
  return { to: partLevel(mode, e.road, e.quiet.road, e.level), first: at(out ? 'sg' : 'jb'), bridge: at('bridge'), second: at(out ? 'jb' : 'sg') };
}

/** a road reading (clear, slowing, slow, jammed) in the five steps, so its colour is the one beside its word */
export const roadToLevel = (l: RoadLevel | null | undefined): Level => (l == null ? 0 : ([1, 3, 4, 5] as const)[l]);

/** the quietest hour of a checkpoint's usual week, in minutes; null before the history is in */
export const quietCell = (cells: [number, number, number, ...unknown[]][] | undefined): number | null => {
  const m = (cells ?? []).reduce((q, x) => Math.min(q, x[2]), Infinity);
  return Number.isFinite(m) ? m : null;
};
