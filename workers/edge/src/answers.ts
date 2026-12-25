// Hourly log behind "past weeks" on the hour chart (v1.6.0): the minutes crosslah showed for each trip and mode, on
// LTA-side data only (apps/web/src/lib/ltaanswer.ts, the very code the app runs). TomTom is never read or stored.
import { busCore, ltaMinutes, withoutFlow, type LtaDocs } from '../../../apps/web/src/lib/ltaanswer';
import type { Crossing, Direction, Mode, Snapshot } from '../../../apps/web/src/lib/types';

/** mode 'bus_door': the bus trip door to door, as Trends charts it (the board's bus time is checkpoint to checkpoint) */
export type AnswerRow = { trip: string; mode: Mode | 'bus_door'; hour: string; minutes: number };
export const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];
const MODES: Mode[] = ['car', 'moto', 'bus', 'walk'];

/** One row per trip × mode (and the bus door to door) that has a time now; `history` is each trip's own history doc. */
export function answerRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, now: number): AnswerRow[] {
  // past weeks stay on LTA-side data: never the road readings' factors (v1.6.6), so the dashboard's score is honest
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

/** v1.6.6 trial: the car and motorbike time without and with the road readings' factors, side by side, for the owner
 *  to compare before the switch is turned on. `flow` comes straight from road_flow(), whatever the switch says. */
export type TrialRow = { trip: string; mode: 'car' | 'moto'; hour: string; without: number; with_flow: number };

export function trialRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, flow: Snapshot['flow'], now: number): TrialRow[] {
  const hour = new Date(Math.floor(now / 3600_000) * 3600_000).toISOString();
  const base = withoutFlow(docs.snapshot);
  if (!base || !flow?.trips) return [];
  const out: TrialRow[] = [];
  for (const [c, d] of TRIPS) {
    const trip = `${c}_${d}`;
    if (!Object.keys(flow.trips[trip] ?? {}).length) continue;
    for (const mode of ['car', 'moto'] as const) {
      const h = history[trip] ?? null;
      const without = ltaMinutes({ ...docs, snapshot: base, history: h }, c, d, mode, now);
      const with_flow = ltaMinutes({ ...docs, snapshot: { ...base, flow }, history: h }, c, d, mode, now);
      if (without != null && with_flow != null) out.push({ trip, mode, hour, without, with_flow });
    }
  }
  return out;
}
