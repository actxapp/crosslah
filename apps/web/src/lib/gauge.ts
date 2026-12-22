// The header logo's needle: where the overall traffic sits on the gauge.
import { driveLevel, type Lv } from './levels';

/** Ratio (live ÷ quiet time) → needle turn in degrees, clockwise from its rest on the start of the green arc.
 *  The level lines (1.6 and 2.6, the same as the crossing cards) fall on the gaps between the arcs; 4× is the end. */
// The needle rests at 190° (into the first arc) and turns clockwise. The five arcs span 200° to -20° with 8° gaps,
// so the gap centres sit 30°, 74°, 118° and 162° from rest; each level line (DRIVE_CUTS) lands on one.
export const GAPS = [30, 74, 118, 162] as const;
export const GAUGE_END = 205;
const STOPS: [number, number][] = [[1, 0], [1.3, GAPS[0]], [1.6, GAPS[1]], [2.6, GAPS[2]], [3.5, GAPS[3]], [4.5, GAUGE_END]];

export function gaugeAngle(ratio: number): number {
  if (!(ratio > STOPS[0][0])) return 0;
  for (let i = 1; i < STOPS.length; i++) {
    const [r1, a1] = STOPS[i], [r0, a0] = STOPS[i - 1];
    if (ratio <= r1) return Math.round(a0 + ((ratio - r0) / (r1 - r0)) * (a1 - a0));
  }
  return STOPS[STOPS.length - 1][1];
}

/** Average of the directions that have a ratio, with the crossing cards' level for it; null when none has data. */
export function overall(ratios: (number | null | undefined)[]): { ratio: number; level: Lv } | null {
  const ok = ratios.filter((r): r is number => r != null && Number.isFinite(r) && r > 0);
  if (!ok.length) return null;
  const ratio = ok.reduce((a, b) => a + b, 0) / ok.length;
  return { ratio, level: driveLevel(ratio) };
}

/** The needle may say "now" only on live data: a snapshot made in the last 10 minutes, and live data not down. */
export function liveNow(generatedAt: string | null | undefined, now: number, dataDown: boolean): boolean {
  if (dataDown || !generatedAt) return false;
  const t = Date.parse(generatedAt);
  return Number.isFinite(t) && now - t < 10 * 60_000;
}
