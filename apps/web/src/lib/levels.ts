// Five traffic levels, one scale for the whole app: Quiet · Normal · Busy · Jammed · Very jammed.
// The ratio is the time now ÷ its usual quiet time. Busy keeps v1.4's range; the old Smooth and Jammed each split in two.
import type { Mode } from './types';

/** 0 = no data yet (shown as "…", never as Quiet) */
export type Level = 0 | 1 | 2 | 3 | 4 | 5;
export type Lv = Exclude<Level, 0>;

/** car, motorbike and walk: road + checkpoints against the quiet time */
export const DRIVE_CUTS = [1.3, 1.6, 2.6, 3.5] as const;
/** bus: the whole door-to-door trip against its quietest usual hour */
export const BUS_CUTS = [1.2, 1.4, 2.0, 2.7] as const;

const cut = (cuts: readonly number[], r: number): Lv => (1 + cuts.filter((c) => r >= c).length) as Lv;

export const driveLevel = (ratio: number): Lv => cut(DRIVE_CUTS, ratio);
export const busLevel = (ratio: number): Lv => cut(BUS_CUTS, ratio);

export function modeLevel(mode: Mode, ratio: number | null | undefined): Level {
  if (ratio == null || !Number.isFinite(ratio)) return 0;
  return mode === 'bus' ? busLevel(ratio) : driveLevel(ratio);
}
/** a part of the trip counts as slow from Busy up (the stage strip's dark fill) */
export const isSlow = (level: Level): boolean => level >= 3;
/** A bar on Plan's hour chart: the current hour takes Now's level (`nowLevel`) so the screens agree;
 *  other hours are rated against the day's quickest hour (`quiet`). */
export function barLevel(mode: Mode, m: number | null, quiet: number, nowLevel: Level | null): Level {
  if (nowLevel != null) return nowLevel;
  return modeLevel(mode, m == null ? null : m / quiet);
}
