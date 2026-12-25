// Hour-by-hour "usual" minutes for a day, and the answers built on them: when it eases, and the best hour to go.
import { estimateDrive } from './drive';
import { WALK_MIN } from './bus';
import type { Crossing, Direction, HistoryDoc, Mode } from './types';

type Cell = [number, number, number, number?];
export type Series = (number | null)[]; // index = hour of the day (SG time)

/** Usual driving minutes per hour for weekday `dow`, from the LTA-calibrated typical week of the checkpoint zones;
 *  `adj(hr)` adds what is known ahead for that hour: the holiday factor (lib/holidays.ts) and expected rain (lib/weather.ts). */
export function driveHourly(ciqTypical: Record<string, Cell[]> | undefined, dow: number, crossing: Crossing, direction: Direction, mode: 'car' | 'moto', adj?: (hr: number) => { holiday?: number; rainMm?: number }): Series {
  const zones = Object.values(ciqTypical ?? {});
  const quietest = zones.reduce((s, cells) => s + cells.reduce((m, x) => Math.min(m, x[2]), Infinity), 0);
  return Array.from({ length: 24 }, (_, hr) => {
    if (!zones.length || !(quietest > 0) || !Number.isFinite(quietest)) return null;
    let usual = 0;
    for (const cells of zones) {
      const c = cells.find((x) => x[0] === dow && x[1] === hr);
      if (!c) return null;
      usual += c[2];
    }
    const e = estimateDrive({ crossing, direction, mode, F: usual / quietest, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null, ...adj?.(hr) });
    return e.road + e.checkpoints;
  });
}

/** Usual door-to-door bus minutes per hour for weekday `dow` (history typical week). */
export function busHourly(typical: Cell[] | undefined, dow: number): Series {
  const m = new Map((typical ?? []).filter((x) => x[0] === dow).map((x) => [x[1], x[2]]));
  return Array.from({ length: 24 }, (_, hr) => m.get(hr) ?? null);
}

/** First hour within the next 8 where it is at most three quarters of now. */
export function whenEases(s: Series, fromHr: number, nowM: number | null): { hr: number; m: number } | null {
  if (nowM == null || !(nowM > 0)) return null;
  for (let hr = fromHr + 1; hr <= Math.min(23, fromHr + 8); hr++) {
    const m = s[hr];
    if (m != null && m <= nowM * 0.75) return { hr, m };
  }
  return null;
}

/** Quickest hour from `fromHr` to midnight; earliest on a tie. */
export function bestHour(s: Series, fromHr: number): { hr: number; m: number } | null {
  let best: { hr: number; m: number } | null = null;
  for (let hr = fromHr; hr < 24; hr++) {
    const m = s[hr];
    if (m != null && (!best || m < best.m)) best = { hr, m };
  }
  return best;
}

/** The usual pattern from `hr` on, pulled towards what is happening now; the pull halves about every 1.4 hours. */
export function pullSeries(s: Series, hr: number, liveNow: number | null): Series {
  const usualNow = s[hr];
  if (liveNow == null || usualNow == null) return s;
  const d = liveNow - usualNow;
  return s.map((m, h) => (m == null || h < hr ? m : m + d * Math.exp(-(h - hr) / 2)));
}

/** Usual minutes per hour by bus, checkpoint to checkpoint: both checkpoint queues plus `between` (the bay wait and the
 *  ride over, taken from now). Without checkpoint history, the door-to-door usual less `outside` (to the first
 *  checkpoint and on from the second). */
export function busCkptHourly(ciqTypical: Record<string, Cell[]> | undefined, typical: Cell[] | undefined, dow: number, between: number, outside: number): Series {
  const s = walkHourly(ciqTypical, dow, between);
  if (s.some((x) => x != null)) return s;
  return busHourly(typical, dow).map((x) => (x == null ? null : Math.max(1, x - outside)));
}

/** Usual minutes per hour to walk over the Causeway: both checkpoint queues plus the walk (or `between`). */
export function walkHourly(ciqTypical: Record<string, Cell[]> | undefined, dow: number, between = WALK_MIN): Series {
  const zones = Object.values(ciqTypical ?? {});
  return Array.from({ length: 24 }, (_, hr) => {
    if (zones.length < 2) return null;
    let sum = 0;
    for (const cells of zones) {
      const c = cells.find((x) => x[0] === dow && x[1] === hr);
      if (!c) return null;
      sum += c[2];
    }
    return sum + between;
  });
}

/** One usual day, checkpoint to checkpoint, for any way of travelling: what Plan's chart and Trends draw. `bus`: the
 *  bus minutes outside the queues now (Answer.bus), needed for the bus only. */
export function modeHourly(mode: Mode, h: Pick<HistoryDoc, 'typical' | 'ciq_typical'> | null | undefined, dow: number, crossing: Crossing, direction: Direction,
  bus: { between: number; outside: number } | null | undefined, adj?: (hr: number) => { holiday?: number; rainMm?: number }): Series {
  const none: Series = Array(24).fill(null);
  if (mode === 'bus') return bus ? busCkptHourly(h?.ciq_typical, h?.typical, dow, bus.between, bus.outside) : none;
  if (mode === 'walk') return crossing === 'causeway' ? walkHourly(h?.ciq_typical, dow) : none;
  return driveHourly(h?.ciq_typical, dow, crossing, direction, mode, adj);
}
