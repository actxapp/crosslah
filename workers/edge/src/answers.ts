// Hourly log behind "past weeks" on the hour chart (v1.6.0): the minutes crosslah showed for each trip and mode, on
// LTA-side data only (apps/web/src/lib/ltaanswer.ts, the very code the app runs). TomTom is never read or stored.
import { busCore, ltaMinutes, type LtaDocs } from '../../../apps/web/src/lib/ltaanswer';
import type { Crossing, Direction, Mode } from '../../../apps/web/src/lib/types';

/** mode 'bus_door': the bus trip door to door, as Trends charts it (the board's bus time is checkpoint to checkpoint) */
export type AnswerRow = { trip: string; mode: Mode | 'bus_door'; hour: string; minutes: number };
export const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];
const MODES: Mode[] = ['car', 'moto', 'bus', 'walk'];

/** One row per trip × mode (and the bus door to door) that has a time now; `history` is each trip's own history doc. */
export function answerRows(docs: Omit<LtaDocs, 'history'>, history: Record<string, LtaDocs['history']>, now: number): AnswerRow[] {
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
