// Bus trip: where the time goes, and the live conditions the server-side estimate does not include.
// The server's legs already use live bus arrivals (LTA), road times and the anonymous crowd reports.
import { incidentMinutes, rainFactor, type Reason } from './drive';
import type { Direction, Leg } from './types';

export type BusStages = { to: number; first: number; bridge: number; second: number; onward: number };

/** Minutes by place: getting to the first checkpoint, the first checkpoint (with the wait at its bus bay), the bridge,
 *  the second checkpoint, and the ride on after it. */
export function busStages(legs: Leg[], mins: number[]): BusStages {
  const out: BusStages = { to: 0, first: 0, bridge: 0, second: 0, onward: 0 };
  let seen = 0; // checkpoints passed
  legs.forEach((l, i) => {
    const m = mins[i] ?? 0;
    if (l.t === 'ciq') { out[seen === 0 ? 'first' : 'second'] += m; seen++; return; }
    if (l.t === 'bridge') { out.bridge += m; return; }
    if (seen === 0) out.to += m;
    else if (seen === 1) out[legs.slice(0, i).some((x) => x.t === 'bridge') ? 'bridge' : 'first'] += m;
    else out.onward += m;
  });
  return out;
}

/** The crossing alone, checkpoint to checkpoint (as on the board): the first checkpoint, the wait at its bus bay,
 *  the ride over the bridge and the second checkpoint. Getting to the first checkpoint and the ride on are left out. */
export function busCrossing(legs: Leg[], mins: number[]): BusStages {
  return { ...busStages(legs, mins), to: 0, onward: 0 };
}

export type BusInputs = {
  legs: Leg[]; mins: number[]; srcs: string; direction: Direction;
  /** buses on the bridge, minutes to the far bay [now, usual] (Causeway, LTA bus positions). They are part-way across,
   *  so only the ratio is used, as in the driving model. */
  bridge?: [number, number | null] | null;
  incidents?: { type: string; message: string }[] | null;
  rainMm?: number | null;
  holiday?: number | null;
  /** the next bus at the boarding stop is standing-room only (LTA load LSD) */
  full?: boolean;
  /** only the crossing counts (checkpoint to checkpoint): skip what happens before the first checkpoint */
  crossing?: boolean;
};

export function adjustBus(i: BusInputs): { mins: number[]; live: string[]; reasons: Reason[] } {
  const mins = i.legs.map((_, k) => i.mins[k] ?? 0);
  const live: string[] = [], reasons: Reason[] = [];
  const add = (k: string, n: number) => { if (Math.abs(n) >= 1) { reasons.push({ k, add: Math.round(n) }); live.push(k); } };
  if (i.srcs.includes('b')) live.push('busArr');
  if (i.srcs.includes('l')) live.push('crowd');
  const firstCiq = i.legs.findIndex((l) => l.t === 'ciq');
  const counts = (k: number) => !i.crossing || (firstCiq >= 0 && k >= firstCiq);
  // bridge: live time of buses on it
  const b = i.legs.findIndex((l) => l.t === 'bridge');
  if (b >= 0 && i.bridge && i.bridge[0] > 0 && i.bridge[1] != null && i.bridge[1] > 0) {
    const m = mins[b]! * Math.min(2.5, Math.max(0.7, i.bridge[0] / i.bridge[1]));
    add('bridge', m - mins[b]!); mins[b] = m;
  }
  // incidents: on the ride to the first checkpoint
  const ride = i.legs.findIndex((l, k) => l.t === 'ride' && (firstCiq < 0 || k < firstCiq));
  const inc = incidentMinutes(i.incidents, i.direction);
  if (ride >= 0 && inc > 0 && counts(ride)) { mins[ride]! += inc; add('incident', inc); }
  // rain: every ride is slower
  if (i.rainMm != null && rainFactor(i.rainMm) > 1) {
    let extra = 0;
    i.legs.forEach((l, k) => { if (l.t === 'ride' && counts(k)) { extra += mins[k]! * (rainFactor(i.rainMm!) - 1); mins[k]! *= rainFactor(i.rainMm!); } });
    add('rain', extra);
  }
  // holiday: checkpoint queues that were not measured live
  if (i.holiday != null && i.holiday > 1) {
    let extra = 0;
    i.legs.forEach((l, k) => { if (l.t === 'ciq' && i.srcs[k] !== 'l') { extra += mins[k]! * (i.holiday! - 1); mins[k]! *= i.holiday!; } });
    add('holiday', extra);
  }
  // next bus full: expect to wait for the one after
  const w = i.legs[0];
  if (i.full && w?.t === 'wait' && counts(0)) { mins[0]! += w.hw.peak; add('full', w.hw.peak); }
  return { mins, live, reasons };
}

/** Minutes to walk the Causeway between the two checkpoints (about 1.5 km on the footpath). A guess to check. */
export const WALK_MIN = 20;

/** Walking over the Causeway: the two checkpoint queues (the same halls bus riders use) and the walk between them. */
export function walkParts(legs: Leg[], mins: number[]): BusStages | null {
  const ciq = legs.flatMap((l, i) => (l.t === 'ciq' ? [mins[i] ?? 0] : []));
  if (ciq.length < 2) return null;
  return { to: 0, first: ciq[0]!, bridge: WALK_MIN, second: ciq[1]!, onward: 0 };
}
