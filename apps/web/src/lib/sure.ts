// How sure a crossing time is (v1.6.0): one number when the queue part is live and spread out, a range otherwise.
// The shared checkpoint times still need at least 5 people (the server sends no spread below that); above it, the
// range is the spread of their times, wider when they mostly left within the same few minutes (one bus).
import { effectiveDow } from './holidays';
import { rangeOf, type Apart } from './drive';
import type { Leg, ZoneLive } from './types';

/** Summed over a trip's checkpoint zones: minutes at the 10th/20th/50th/80th/90th percentile, the fewest separate
 *  3-minute exit windows and the fewest people who crossed. */
export type Spread = { lo10: number; lo20: number; p50: number; hi80: number; hi90: number; windows: number; n: number };

/** Confidence (0–1) at or above which a time with no shared queue leads with one number. */
export const SURE_CONF = 0.6;
/** "spread out" = exits in at least this many separate 3-minute windows */
export const SPREAD_WINDOWS = 3;
/** the server's journey confidence letters as 0–1 */
export const CONF_OF = { h: 0.9, m: 0.6, l: 0.3 } as const;

/** The spread of the shared times over these zones, or null unless every one of them has it. */
export function spreadOf(zones: Record<string, ZoneLive> | undefined, zoneIds: string[]): Spread | null {
  if (!zones || !zoneIds.length) return null;
  const s: Spread = { lo10: 0, lo20: 0, p50: 0, hi80: 0, hi90: 0, windows: Infinity, n: Infinity };
  for (const id of zoneIds) {
    const z = zones[id];
    const p50 = z?.[2], p80 = z?.[3], p10 = z?.[5], p20 = z?.[6], p90 = z?.[7], w = z?.[8], n = z?.[9];
    if (p50 == null || p80 == null || p10 == null || p20 == null || p90 == null || w == null || n == null) return null;
    s.lo10 += p10; s.lo20 += p20; s.p50 += p50; s.hi80 += p80; s.hi90 += p90;
    s.windows = Math.min(s.windows, w); s.n = Math.min(s.n, n);
  }
  return s;
}

/** The checkpoint range from a spread: the middle three fifths, or 10th–90th when people mostly left together. */
export function queueRange(s: Spread): { lo: number; hi: number; together: boolean } {
  const together = s.windows < SPREAD_WINDOWS;
  return together ? { lo: s.lo10, hi: s.hi90, together } : { lo: s.lo20, hi: s.hi80, together };
}

/** The range for a trip of m minutes: its checkpoint part from the spread (else confidence), the rest from
 *  confidence, plus up to waitMax minutes waiting for a bus. It always holds `shown` (the number on the board,
 *  m unless the caller took a bus wait out of m first), so the card never shows a range that leaves its number out.
 *  apart (v2.2.0): how far the sources lie apart, for the whole trip at once; people who were timed say it better. */
export function modeRange(m: number, o: { conf: number; ckpt: number | null; spread: Spread | null; waitMax: number | null; apart?: Apart | null }, shown = m): [number, number] {
  const ckpt = o.ckpt ?? 0, rest = m - ckpt;
  let lo: number, hi: number;
  if (!(ckpt > 0) || (o.apart && !o.spread)) {
    [lo, hi] = rangeOf(m, o.conf, o.apart);
    hi += o.waitMax ?? 0;
  } else {
    const [rLo, rHi] = rangeOf(rest, o.conf);
    const q = o.spread ? queueRange(o.spread) : null;
    const [cLo, cHi] = q ? [q.lo, q.hi] : rangeOf(ckpt, o.conf);
    [lo, hi] = [rLo + cLo, rHi + cHi + (o.waitMax ?? 0)];
  }
  const n = Math.round(shown);
  return [Math.min(Math.round(lo), n), Math.max(Math.round(hi), n)];
}

/** v2.2.0: a range this wide (its width ÷ the time) leads the card: the sources do not agree on one number. */
export const WIDE = 0.6;
/** Whether the card leads with the range (unsure) rather than one number. */
export function leadsWithRange(o: { conf: number; spread: Spread | null; width?: number }): boolean {
  return !(o.spread ? o.spread.windows >= SPREAD_WINDOWS : o.conf >= SURE_CONF && !((o.width ?? 0) >= WIDE));
}

/** Who the shared times come from, for the card: how many crossed, and whether they mostly left together. */
export function crowdOf(s: Spread | null): { n: number; together: boolean } | null {
  return s ? { n: s.n, together: queueRange(s).together } : null;
}

/** Weekday rush hours in Singapore time, when buses run at their peak gap. */
const PEAK_HOURS = new Set([7, 8, 9, 17, 18, 19, 20]);

/** The wait for the bus at the bay after the first checkpoint: the minutes the trip already counts for it, and the
 *  gap between buses at this hour (peak on weekday rush hours, else off-peak). Null when the trip has no such wait. */
export function bayWait(legs: Leg[], mins: number[], now: number): { expected: number; gap: number } | null {
  const first = legs.findIndex((l) => l.t === 'ciq');
  if (first < 0) return null;
  const i = legs.findIndex((l, k) => k > first && l.t === 'wait');
  const w = legs[i];
  if (i < 0 || !w || w.t !== 'wait') return null;
  // a public holiday runs the Sunday timetable
  const sg = new Date(now + 8 * 3600_000), dow = effectiveDow(now);
  const peak = dow >= 1 && dow <= 5 && PEAK_HOURS.has(sg.getUTCHours());
  return { expected: mins[i] ?? 0, gap: peak ? w.hw.peak : w.hw.off };
}
