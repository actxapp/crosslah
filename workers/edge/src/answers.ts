// Hourly log behind "past weeks" on the hour chart (v1.6.0): the minutes crosslah showed for each trip and mode, on
// LTA-side data only (apps/web/src/lib/ltaanswer.ts, the very code the app runs). TomTom is never read or stored.
import { hasQueue } from '../../../apps/web/src/lib/drive';
import { busCore, driveInputs, driveNow, ltaMinutes, withoutFlow, type LtaDocs } from '../../../apps/web/src/lib/ltaanswer';
import { acrossMidnight, forecastAhead, usualDay } from '../../../apps/web/src/lib/planday';
import type { Crossing, Direction, Mode, Snapshot } from '../../../apps/web/src/lib/types';

/** mode 'bus_door': the bus trip door to door, as Trends charts it (the board's bus time is checkpoint to checkpoint) */
export type AnswerRow = { trip: string; mode: Mode | 'bus_door'; hour: string; minutes: number };
export const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];
const MODES: Mode[] = ['car', 'moto', 'bus', 'walk'];

/** One row per trip × mode (and the bus door to door) that has a time now; `history` is each trip's own history doc. */
export function answerRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, now: number): AnswerRow[] {
  // past weeks stay on LTA-side data: never the road readings (v1.6.6), so the dashboard's score is honest. LTA's bridge
  // camera counts as a queue while the queue switch is on (v1.6.14).
  docs = { ...docs, snapshot: withoutFlow(docs.snapshot) };
  const hour = new Date(Math.floor(now / 3600_000) * 3600_000).toISOString();
  const out: AnswerRow[] = [];
  for (const [c, d] of TRIPS) {
    const trip = `${c}_${d}`;
    for (const mode of MODES) {
      const m = ltaMinutes({ ...docs, history: history[trip] ?? null }, c, d, mode, now);
      if (m != null && Number.isFinite(m) && m > 0) out.push({ trip, mode, hour, minutes: m });
    }
    const door = busCore({ ...docs, history: history[trip] ?? null }, c, d, now)?.door;
    if (door != null && Number.isFinite(door) && door > 0) out.push({ trip, mode: 'bus_door', hour, minutes: Math.round(door) });
  }
  return out;
}

/** The minutes of the hour for the three hourly logs, one each and never beside the jam checks: a run that does too much is
 *  cut off half way, which lost 3 of 23 hours when both ran in minute 37 with those checks (26 and 27 Dec 2026). LTA's
 *  advisories still run in these minutes, as in every odd one; the even ones have the buses. Both stay within minutes 25
 *  to 50, which the dashboard compares with the maps. */
export const LOG_AT = { forecast: 31, answers: 41, trial: 49 } as const;
/** The guide pages' figures (guides.ts), from the answers kept two minutes earlier. */
export const GUIDES_AT = 43;

/** The car and motorbike time as before, and beside it with the road readings' factors (v1.6.6) and with the measured
 *  queue (v1.6.14), for the owner to compare before a switch is turned on. `flow` and `queue` come straight from
 *  road_flow() and road_queue(), whatever the switches say; `all` is road_queue() with every trip and the road further
 *  back (v1.8.0); `long` is road_queue_long(), the new way for long queues, with its range and whether it may be more
 *  (v2.2.0). null: nothing fresh was read for that trip. */
export type TrialRow = {
  trip: string; mode: 'car' | 'moto'; hour: string; without: number; with_flow: number | null; with_queue: number | null; with_all: number | null;
  with_long: number | null; long_lo: number | null; long_hi: number | null; long_open: boolean | null;
};

export function trialRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, flow: Snapshot['flow'], queue: Snapshot['queue'], now: number, all: Snapshot['queue'] = null, long: Snapshot['queue'] = null): TrialRow[] {
  const hour = new Date(Math.floor(now / 3600_000) * 3600_000).toISOString();
  if (!docs.snapshot) return [];
  const base: Snapshot = { ...docs.snapshot, flow: null, queue: null };
  const out: TrialRow[] = [];
  for (const [c, d] of TRIPS) {
    const trip = `${c}_${d}`;
    const at = (extra: Partial<Snapshot>): LtaDocs => ({ ...docs, snapshot: { ...base, ...extra }, history: history[trip] ?? null });
    const hasFlow = Object.keys(flow?.trips?.[trip] ?? {}).length > 0;
    const measured = (q: Snapshot['queue']) => !!q && hasQueue(driveInputs(at({ queue: q }), c, d, 'car', now));
    const hasBase = measured(queue), hasAll = measured(all), hasLong = measured(long);
    if (!hasFlow && !hasBase && !hasAll && !hasLong) continue;
    for (const mode of ['car', 'moto'] as const) {
      const without = ltaMinutes(at({}), c, d, mode, now);
      const with_flow = hasFlow ? ltaMinutes(at({ flow }), c, d, mode, now) : null;
      const with_queue = hasBase ? ltaMinutes(at({ queue }), c, d, mode, now) : null;
      const with_all = hasAll ? ltaMinutes(at({ queue: all }), c, d, mode, now) : null;
      const l = hasLong ? driveNow(at({ queue: long }), c, d, mode, now) : null;
      if (without != null && (with_flow != null || with_queue != null || with_all != null || l)) {
        out.push({ trip, mode, hour, without, with_flow, with_queue, with_all, with_long: l?.m ?? null, long_lo: l?.lo ?? null, long_hi: l?.hi ?? null, long_open: l?.open ?? null });
      }
    }
  }
  return out;
}

/** v1.7.0: the time the app shows (the maps' queue counted, TomTom never), the usual for this kind of day, and Plan's
 *  forecast 1, 2 and 3 hours ahead, from the very code Plan runs. The next hours' own rows then say how far out it was. */
export type ForecastRow = { trip: string; mode: Mode; hour: string; minutes: number; usual: number | null; f1: number | null; f2: number | null; f3: number | null };

const real = (x: number | null | undefined) => (x != null && Number.isFinite(x) ? Math.min(600, Math.max(1, Math.round(x * 10) / 10)) : null);

export function forecastRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, now: number): ForecastRow[] {
  const hour = new Date(Math.floor(now / 3600_000) * 3600_000).toISOString(), hr = new Date(now + 8 * 3600_000).getUTCHours();
  const out: ForecastRow[] = [];
  for (const [c, direction] of TRIPS) {
    const trip = `${c}_${direction}`, d: LtaDocs = { ...docs, history: history[trip] ?? null };
    for (const mode of MODES) {
      const m = real(ltaMinutes(d, c, direction, mode, now));
      if (m == null) continue;
      const b = mode === 'bus' ? busCore(d, c, direction, now) : null;
      const src = { h: d.history, c, direction, mode, now, weather: docs.advisories?.weather, bus: b ? { between: b.m - b.ciq, outside: b.door - b.m } : null };
      const usual = acrossMidnight(usualDay(src, 0, (h) => h >= hr && h <= hr + 3), hr + 3 < 24 ? [] : usualDay(src, 1, (h) => h <= hr - 21), hr);
      const [f1, f2, f3] = forecastAhead(usual, m, mode).map((x) => real(x.m));
      out.push({ trip, mode, hour, minutes: m, usual: real(usual(0)), f1: f1!, f2: f2!, f3: f3! });
    }
  }
  return out;
}
