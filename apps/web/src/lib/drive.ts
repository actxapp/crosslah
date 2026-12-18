// Driving estimate = road to the checkpoint + checkpoints & bridge. Pure; inputs come from LTA / data.gov.my data.
// Constants are calibration guesses (see docs/superpowers/specs/2026-12-16-driving-routes-cameras-design.md).
import type { Crossing, Direction } from './types';

export type DriveInputs = {
  crossing: Crossing;
  direction: Direction;
  mode: 'car' | 'moto';
  /** counter factor now: usual checkpoint queue this hour ÷ quietest hour of the week (1 = quietest) */
  F: number | null;
  /** LTA expressway minutes into the SG checkpoint (SG → JB only) */
  roadNow: number | null;
  /** km of slow (< 20 km/h) non-expressway road into the SG checkpoint */
  slowKmLocal: number | null;
  /** BAS.MY bus speed near JB CIQ [now, usual] (Causeway JB → SG) */
  jbKmh: [number, number | null] | null;
  /** minutes for buses on the Causeway to reach the far bay [now, usual] */
  bridge: [number, number | null] | null;
  /** LTA traffic incidents near this checkpoint (type + LTA's message) */
  incidents?: { type: string; message: string }[] | null;
  /** most rain in the last 5 minutes at the NEA stations near the checkpoint, mm */
  rainMm?: number | null;
  /** holiday traffic factor from lib/holidays.ts (1 = an ordinary day) */
  holiday?: number | null;
  /** measured checkpoint time from people sharing their location ÷ the usual for this hour */
  crowd?: number | null;
  /** share of the usual checkpoint queue now that is on the Singapore side (0–1); default half */
  sgShare?: number | null;
  /** checkpoint jams LTA reports for this trip, 0 none, 1 likely, 2 reported (see checkpointJams) */
  jams?: { sg: 0 | 1 | 2; jb: 0 | 1 | 2 } | null;
  /** TomTom's traffic delay for this visitor's trip, minutes (fetched per visitor, never stored) */
  ttDelay?: number | null;
};
/** checkpoint part split by place: Singapore checkpoint, the bridge between them, Johor checkpoint (minutes) */
export type Stages = { sg: number; bridge: number; jb: number };
/** minutes a live condition adds (or saves, when negative) */
export type Reason = { k: string; add: number };
export type DriveEstimate = {
  lo: number; hi: number; road: number; checkpoints: number; level: 1 | 2 | 3; live: string[]; stages: Stages; reasons: Reason[];
  /** total ÷ the same trip at the quietest hour with no live slow-downs; level comes from it */
  ratio: number;
  /** the part running furthest over its quiet time (5 min or more), else null */
  slowest: 'road' | keyof Stages | null;
};

// a slow stretch (< 20 km/h) costs ~6 min/km over driving it at normal speed
const SLOW_MIN_PER_KM = 6;
/** Slow km that is normal even on an empty night (traffic lights, turns): not a queue. Seen 17 Dec 2026, 1 am. */
const SLOW_ALLOWANCE_KM = 0.6;
const EXPRESSWAY = /EXPRESSWAY|\b(BKE|AYE|PIE|KJE|SLE|CTE)\b/i;
/** the low-speed lane into the booths is always slow; the checkpoint stage already covers it */
const BOOTH_ROAD = /CHECKPOINT SERVICE ROAD/i;

/** Km of real queue on local roads into the SG checkpoint, from LTA speed bands per road ([km, km under 20 km/h]).
 *  Expressways are left out (their slow-downs are inside LTA's expressway time), as is the booth lane, and the first
 *  SLOW_ALLOWANCE_KM is treated as normal. */
export function queueKm(roads: Record<string, [number, number]>): number {
  let slow = 0;
  for (const [road, [, s]] of Object.entries(roads)) if (!EXPRESSWAY.test(road) && !BOOTH_ROAD.test(road)) slow += s;
  return Math.max(0, Math.round((slow - SLOW_ALLOWANCE_KM) * 100) / 100);
}
const A0: Record<Crossing, number> = { causeway: 10, second_link: 12 };
/** LTA's expressway total to each checkpoint when it is empty (BKE to Woodlands, AYE to Tuas: the AYE total covers the
 *  whole expressway, so it is long even when clear). Lowest seen over the first day of samples, 16 Dec 2026. */
const FREE: Record<Crossing, number> = { causeway: 9, second_link: 27 };
/** quiet minutes on the bridge between the two checkpoints */
const B0: Record<Crossing, number> = { causeway: 3, second_link: 5 };
const C0: Record<Crossing, Record<Direction, number>> = {
  causeway: { sg_to_jb: 10, jb_to_sg: 12 },
  second_link: { sg_to_jb: 8, jb_to_sg: 10 },
};
// Minutes an LTA incident adds to the road (cap 20 in total). Guesses, to be checked against camera frames.
// Road works add nothing: LTA lists lane closures all night, and any real slow-down already shows in LTA's travel
// times and road speeds, which the estimate reads.
const INCIDENT_MIN: Record<string, number> = {
  Accident: 8, 'Road Block': 12, Fire: 8, 'Heavy Traffic': 6, 'Reverse Flow': 6, Diversion: 5,
  Roadwork: 0, 'Vehicle breakdown': 4, Obstacle: 3, Weather: 3, Misc: 3, 'Unattended Vehicle': 2, 'Plant Failure': 2,
};
/** roads a driver actually uses into either checkpoint; an incident elsewhere nearby does not hold up the crossing */
const APPROACH = /\b(BKE|AYE|Bukit Timah Expressway|Ayer Rajah Expressway|Woodlands Centre R(oa)?d|Woodlands Checkpoint|Woodlands Causeway|Causeway|Admiralty R(oa)?d West|Woodlands R(oa)?d|Tuas Checkpoint|Second Link|Tuas West (Drive|Dr|Road|Rd)|Jalan Ahmad Ibrahim|Tuas Link)\b/i;
/** The part of LTA's message naming the road ("Accident on BKE"), before "(towards …)" or the first full stop. */
const roadPart = (message: string) => message.split(/\(towards|\. /i)[0];
const INCIDENT_CAP = 20;
const TO_CHECKPOINT = /woodlands|w'lands|w'land|tuas|checkpoint|johor|malaysia|second link|kranji/i; // LTA writes "W'lands"

/** Which way an LTA incident lies, from its "(towards …)" text; null when LTA gives no direction. */
export function incidentDirection(message: string): Direction | null {
  const hit = /\(towards ([^)]+)\)/i.exec(message);
  const to = hit?.[1];
  if (!hit || !to) return null;
  if (/causeway|second link|tuas checkpoint link/i.test(message.slice(0, hit.index))) {
    return /johor|malaysia/i.test(to) ? 'sg_to_jb' : 'jb_to_sg';
  }
  return TO_CHECKPOINT.test(to) ? 'sg_to_jb' : 'jb_to_sg';
}

/** Minutes LTA incidents add for a trip in `direction` (no direction given: half), capped. */
export function incidentMinutes(incidents: { type: string; message: string }[] | null | undefined, direction: Direction, jamsAt: Crossing | null = null): number {
  let add = 0;
  for (const inc of incidents ?? []) {
    // a checkpoint jam is counted at the checkpoint (checkpointJams), not on the road
    if ((jamsAt && jamOf(inc, jamsAt, direction)) || !APPROACH.test(roadPart(inc.message))) continue;
    const d = incidentDirection(inc.message);
    if (d && d !== direction) continue;
    add += (INCIDENT_MIN[inc.type] ?? 3) * (d ? 1 : 0.5);
  }
  return Math.min(INCIDENT_CAP, add);
}

// ---------- which checkpoint is the bottleneck ----------
/** Minutes a jammed checkpoint takes at least: [none, likely (an LTA notice), reported (an LTA incident)].
 *  Calibration guesses from the LTA camera at Woodlands Checkpoint on 18 Dec 2026, 1 am (queue back onto BKE). */
const JAM_FLOOR: Record<Crossing, [number, number, number]> = { causeway: [0, 25, 45], second_link: [0, 15, 30] };
const ON_BRIDGE = /\b(Woodlands Causeway|Causeway|Second Link)\b/i;
const CHECKPOINT: Record<Crossing, RegExp> = { causeway: /\b(Woodlands|W'lands?) Checkpoint\b/i, second_link: /\bTuas Checkpoint\b/i };
const BRIDGE_NAME: Record<Crossing, RegExp> = { causeway: /causeway/i, second_link: /second link/i };

/** Where LTA's message says the incident is: without its "(towards …)" destination. */
const placePart = (message: string) => message.replace(/\(towards[^)]*\)/gi, '');

/** Which checkpoint a "Heavy Traffic" incident shows jammed for this trip, else null (then it is a slow road).
 *  On the bridge: the checkpoint at its far end is backing up. At the SG checkpoint on the way in: the SG side. */
function jamOf(inc: { type: string; message: string }, c: Crossing, direction: Direction): 'sg' | 'jb' | null {
  if (inc.type !== 'Heavy Traffic' || incidentDirection(inc.message) !== direction) return null;
  const road = roadPart(inc.message);
  if (ON_BRIDGE.test(road)) return BRIDGE_NAME[c].test(road) ? (direction === 'sg_to_jb' ? 'jb' : 'sg') : null;
  return direction === 'sg_to_jb' && CHECKPOINT[c].test(placePart(inc.message)) ? 'sg' : null;
}

/** How jammed each checkpoint is for this trip, from LTA. Heavy traffic on the way into the SG checkpoint: the SG side.
 *  Heavy traffic on the bridge: the checkpoint at its far end is backing up. A notice of heavy traffic entering the
 *  checkpoint (under 4 hours old): likely. LTA only covers Singapore roads, so a JB jam shows only via the bridge. */
export function checkpointJams(
  incidents: { type: string; message: string }[] | null | undefined,
  notices: { text: string; at: string }[] | null | undefined,
  c: Crossing, direction: Direction, now: number,
  /** share (0–1) of the SG half of the bridge crawling under 20 km/h in this trip's direction (LTA speed bands) */
  crawl: number | null = null,
): { sg: 0 | 1 | 2; jb: 0 | 1 | 2 } {
  const out = { sg: 0 as 0 | 1 | 2, jb: 0 as 0 | 1 | 2 };
  // the bridge runs into the arrival checkpoint: a crawl on it is that checkpoint's queue backing up
  if (crawl != null && crawl >= 0.3) out[direction === 'sg_to_jb' ? 'jb' : 'sg'] = crawl >= 0.6 ? 2 : 1;
  for (const inc of incidents ?? []) {
    const side = jamOf(inc, c, direction);
    if (side) out[side] = 2;
  }
  if (direction === 'sg_to_jb' && !out.sg) {
    for (const n of notices ?? []) {
      const age = now - Date.parse(n.at);
      if (age >= 0 && age < 4 * 3600_000 && /heavy traffic/i.test(n.text) && /entering/i.test(n.text) && CHECKPOINT[c].test(n.text)) out.sg = 1;
    }
  }
  return out;
}

/** Road factor for the heaviest 5-minute rainfall near the checkpoint. */
export const rainFactor = (mm: number) => (mm >= 5 ? 1.2 : mm >= 2 ? 1.12 : mm >= 0.2 ? 1.05 : 1);

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ok = (x: number | null | undefined): x is number => x != null && Number.isFinite(x) && x > 0;

function parts(i: DriveInputs, live: string[]) {
  const F = ok(i.F) ? i.F : 1;
  let road: number;
  let jbQueue = 0;
  if (i.direction === 'sg_to_jb') {
    if (ok(i.roadNow)) live.push('road');
    road = ok(i.roadNow) ? A0[i.crossing] * clamp(i.roadNow / FREE[i.crossing], 0.8, 4) : A0[i.crossing] * Math.sqrt(F);
    if (ok(i.slowKmLocal)) { road += SLOW_MIN_PER_KM * i.slowKmLocal; live.push('queue'); }
  } else if (i.crossing === 'causeway' && i.jbKmh && ok(i.jbKmh[0]) && ok(i.jbKmh[1])) {
    // BAS.MY buses near JB CIQ: slower than usual for this hour means a queue into the JB checkpoint (added there
    // below). Only against a usual built the same way (speed from positions), so parked buses are in both.
    const r = clamp(i.jbKmh[1] / i.jbKmh[0], 0.8, 4);
    road = A0.causeway * Math.min(r, 1);
    jbQueue = A0.causeway * (r - 1 > 0 ? r - 1 : 0);
    live.push('jb');
  } else {
    road = A0[i.crossing] * Math.sqrt(F);
  }
  const add = incidentMinutes(i.incidents, i.direction, i.jams ? i.crossing : null);
  if (add > 0) { road += add; live.push('incident'); }
  if (ok(i.rainMm) && rainFactor(i.rainMm) > 1) { road *= rainFactor(i.rainMm); live.push('rain'); }
  const H = ok(i.holiday) ? i.holiday : 1;
  if (H > 1) { road *= Math.sqrt(H); live.push('holiday'); }
  let Q = 1;
  if (ok(i.crowd)) { Q = clamp(i.crowd, 0.6, 2.5); live.push('crowd'); }
  const cp = C0[i.crossing][i.direction] * F ** 1.3 * H * Q;
  let bridge = Math.min(B0[i.crossing] * H, cp * 0.6);
  const share = i.sgShare != null && Number.isFinite(i.sgShare) ? clamp(i.sgShare, 0, 1) : 0.5;
  let sg = (cp - bridge) * share, jb = (cp - bridge) * (1 - share) + jbQueue;
  // slow buses on the bridge: the far checkpoint's queue is backing onto it
  if (i.crossing === 'causeway' && i.bridge && ok(i.bridge[0]) && ok(i.bridge[1])) {
    const L = clamp((i.bridge[0] / i.bridge[1]) ** 0.6, 0.7, 2.5);
    bridge *= L;
    if (i.direction === 'sg_to_jb') jb *= L; else sg *= L;
    live.push('bridge');
  }
  if (i.mode === 'moto') { road *= 0.8; sg *= 0.6; jb *= 0.6; bridge *= 0.8; }
  // a checkpoint LTA reports as jammed takes at least its jam time (motorbikes queue there too)
  const jams = i.jams;
  if (jams && (jams.sg || jams.jb)) {
    sg = Math.max(sg, JAM_FLOOR[i.crossing][jams.sg]);
    jb = Math.max(jb, JAM_FLOOR[i.crossing][jams.jb]);
    live.push('jam');
  }
  // TomTom's trip runs through both checkpoints, so its delay covers any checkpoint slow-down we already count:
  // the road takes at least quiet + that delay, less what the checkpoints already run over their quiet time
  if (ok(i.ttDelay)) {
    // quiet road and checkpoints for this vehicle, so a bike's shorter quiet times are not read as delay
    const moto = i.mode === 'moto';
    const c0 = C0[i.crossing][i.direction], b0 = Math.min(B0[i.crossing], c0 * 0.6);
    const quietCp = moto ? (c0 - b0) * 0.6 + b0 * 0.8 : c0;
    const over = Math.max(0, sg + bridge + jb - quietCp);
    const floor = Math.min(road, A0[i.crossing] * (moto ? 0.8 : 1)) + i.ttDelay - over;
    if (floor > road) { road = floor; live.push('tomtom'); }
  }
  return { road, checkpoints: sg + bridge + jb, stages: { sg, bridge, jb } };
}

// what each live condition adds: the estimate with it, minus the estimate without it
const WITHOUT: Record<string, Partial<DriveInputs>> = {
  incident: { incidents: null }, rain: { rainMm: null }, holiday: { holiday: null }, crowd: { crowd: null },
  bridge: { bridge: null }, queue: { slowKmLocal: null }, jb: { jbKmh: null }, jam: { jams: { sg: 0, jb: 0 } }, tomtom: { ttDelay: null },
};

export function estimateDrive(i: DriveInputs): DriveEstimate {
  const live: string[] = [];
  const { road, checkpoints, stages } = parts(i, live);
  const quiet = parts({ crossing: i.crossing, direction: i.direction, mode: i.mode, F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null }, []);
  const total = road + checkpoints;
  const ratio = total / (quiet.road + quiet.checkpoints);
  // to the minute: live inputs move the answer by a few minutes, and rounding to 5 hid that
  const lo = Math.max(3, Math.round(total * 0.8));
  const hi = Math.max(lo + 2, Math.round(total * 1.35));
  const reasons: Reason[] = [];
  for (const k of live) {
    const w = WITHOUT[k];
    if (!w) continue;
    const p = parts({ ...i, ...w }, []);
    const add = total - (p.road + p.checkpoints);
    if (Math.abs(add) >= 1) reasons.push({ k, add });
  }
  reasons.sort((a, b) => Math.abs(b.add) - Math.abs(a.add));
  const over: [DriveEstimate['slowest'], number][] = [
    ['road', road - quiet.road], ['sg', stages.sg - quiet.stages.sg], ['bridge', stages.bridge - quiet.stages.bridge], ['jb', stages.jb - quiet.stages.jb],
  ];
  const top = over.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { lo, hi, road, checkpoints, level: ratio < 1.6 ? 1 : ratio < 2.6 ? 2 : 3, live, stages, reasons, ratio, slowest: top[1] >= 5 ? top[0] : null };
}

type ZoneNow = [number | null, number | null, number | null, number | null, number];
/** Measured checkpoint minutes (people sharing their location) ÷ usual minutes this hour, over the trip's checkpoint
 *  zones that have at least 5 people sharing (the same floor as the published figures); null when no zone qualifies. */
export function crowdFactor(zones: Record<string, ZoneNow> | undefined, ciqTypical: Record<string, [number, number, number, number?][]> | undefined, dow: number, hr: number): number | null {
  let live = 0, usual = 0;
  for (const [z, cells] of Object.entries(ciqTypical ?? {})) {
    const now = zones?.[z], cell = cells.find((x) => x[0] === dow && x[1] === hr);
    if (!now || !cell || !((now[0] ?? 0) >= 5) || now[2] == null || !(cell[2] > 0)) continue;
    live += now[2]; usual += cell[2];
  }
  return usual > 0 ? live / usual : null;
}
