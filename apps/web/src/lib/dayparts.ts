// A day in four parts, for the looks that say a part of the day in a word (v2.0.0).
import type { Level } from './levels';

export type DayPart = [from: number, to: number];
export const DAY_PARTS: DayPart[] = [[6, 10], [10, 15], [15, 20], [20, 24]];
const hours = ([a, b]: DayPart) => Array.from({ length: b - a }, (_, i) => a + i);

/** how the part usually feels: the average of its hours' levels; 0 when none is known */
export function partLvl(levels: Level[], p: DayPart): Level {
  const l = hours(p).map((h) => levels[h] ?? 0).filter((x) => x > 0);
  return (l.length ? Math.round(l.reduce<number>((a, b) => a + b, 0) / l.length) : 0) as Level;
}
/** the hour a tap on the part reads out: its slowest hour among those with the level shown, so the two never disagree */
export function partHour(levels: Level[], mins: (number | null)[], p: DayPart): number {
  const l = partLvl(levels, p), all = hours(p), same = all.filter((h) => levels[h] === l && mins[h] != null);
  return (same.length ? same : all).reduce((a, h) => ((mins[h] ?? -1) > (mins[a] ?? -1) ? h : a));
}
/** for a tile of a few hours: the hour it stands for, its slowest. The tile's colour and what a tap reads out both come from it */
export function slowHour(levels: Level[], mins: (number | null)[], p: DayPart): number {
  return hours(p).reduce((a, h) => ((levels[h] ?? 0) - (levels[a] ?? 0) || (mins[h] ?? -1) - (mins[a] ?? -1)) > 0 ? h : a);
}
