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
  /** the same delay split by where TomTom sees it (road, checkpoints, bridge); when there, used instead of ttDelay */
  ttParts?: Partial<Record<'road' | keyof Stages, number>> | null;
  /** people sharing their location in the zones behind `crowd` (more people, more trust); unknown: full trust */
  crowdN?: number | null;
  /** LTA camera counts ÷ the usual count this hour, per stage they show (from cameras.json queues) */
  cams?: Partial<Record<keyof Stages, number>> | null;
  /** at least this many minutes per part: a queue seen on a camera that far before the checkpoint (crawl time) */
  camFloors?: Partial<Record<keyof Stages, number>> | null;
  /** minutes since each live reading was taken; missing: fresh */
  ages?: Partial<Record<'road' | 'jb' | 'bridge' | 'crowd' | 'cams', number | null>> | null;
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
  /** how much live data is behind the number: 0 (only the usual for this hour) to near 1 */
  conf: number;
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

// ---------- the blend ----------
// Each part of the trip (road, SG checkpoint, bridge, JB checkpoint) is a weighted mix of the usual for this hour (the
// prior, weight 1) and every live source that sees that part, each giving its own full estimate in minutes. A source
// weighs its trust times how fresh it is. Official LTA readings weigh most. See
// docs/superpowers/specs/2026-12-18-source-weighting-design.md; the numbers are to be re-tuned on measured crossings.
export const TRUST = { road: 4, jamReported: 4, jamLikely: 2, busJb: 2, bridge: 2, crowd: 3, cams: 1, tomtom: 2 } as const;
const W0 = 1;
/** a reading counts fully up to 10 minutes old, then less, and not at all from 20 minutes; no age: fresh */
export function fresh(age?: number | null): number {
  if (age == null || !Number.isFinite(age) || age <= 10) return 1;
  return age >= 20 ? 0 : (20 - age) / 10;
}
/** the "at least" minutes per stage from a snapshot's camera queues; entries from older snapshots have none */
export function floorsOf(q: Partial<Record<keyof Stages, [number, string] | [number, string, number]>> | null | undefined): Partial<Record<keyof Stages, number>> | null {
  return q ? Object.fromEntries(Object.entries(q).flatMap(([k, v]) => (v && v[2] != null ? [[k, v[2]]] : []))) : null;
}
/** minutes since the oldest camera reading; a missing or unreadable time counts as long stale (fresh() gives 0) */
export function camsAge(ats: string[], now: number): number {
  const t = ats.map((a) => Date.parse(a));
  return t.length > 0 && t.every(Number.isFinite) ? (now - Math.min(...t)) / 60_000 : 1e9;
}
/** the range around the estimate, a little narrower when more live data is behind it */
export function rangeOf(total: number, conf: number): [number, number] {
  const lo = Math.max(3, Math.round(total * (0.8 + 0.1 * conf)));
  return [lo, Math.max(lo + 2, Math.round(total * (1.35 - 0.15 * conf)))];
}
export const levelOf = (ratio: number): 1 | 2 | 3 => (ratio < 1.6 ? 1 : ratio < 2.6 ? 2 : 3);

type Part = 'road' | keyof Stages;
function parts(i: DriveInputs, live: string[]) {
  const F = ok(i.F) ? i.F : 1;
  const H = ok(i.holiday) ? i.holiday : 1;
  const age = i.ages ?? {};
  const seen = (k: string) => { if (!live.includes(k)) live.push(k); };
  // motorbikes filter past the queues: shorter checkpoint and bridge times (a jam's minutes are not scaled)
  const m: Record<Part, number> = i.mode === 'moto' ? { road: 0.8, sg: 0.6, bridge: 0.8, jb: 0.6 } : { road: 1, sg: 1, bridge: 1, jb: 1 };

  // the prior: the usual for this hour, with the holiday and (on the road) the rain; exactly today's no-live numbers
  const ltaRoad = i.direction === 'sg_to_jb' && (ok(i.roadNow) || ok(i.slowKmLocal));
  const busJb = i.direction === 'jb_to_sg' && i.crossing === 'causeway' && !!i.jbKmh && ok(i.jbKmh[0]) && ok(i.jbKmh[1]);
  const roadUsual = A0[i.crossing] * Math.sqrt(F);
  const inc = incidentMinutes(i.incidents, i.direction, i.jams ? i.crossing : null);
  if (inc > 0) seen('incident');
  const rain = ok(i.rainMm) ? rainFactor(i.rainMm) : 1;
  if (rain > 1) seen('rain');
  if (H > 1) seen('holiday');
  const cp = C0[i.crossing][i.direction] * F ** 1.3 * H;
  const bridge0 = Math.min(B0[i.crossing] * H, cp * 0.6);
  const share = i.sgShare != null && Number.isFinite(i.sgShare) ? clamp(i.sgShare, 0, 1) : 0.5;
  // live readings already show a holiday's effect, so they are read against the usual without it
  const usual: Record<Part, number> = { road: roadUsual, sg: ((cp - bridge0) * share) / H, bridge: bridge0 / H, jb: ((cp - bridge0) * (1 - share)) / H };
  const prior: Record<Part, number> = {
    // incidents stay in the usual too, so a stale or fading LTA reading cannot drop them
    road: (roadUsual + inc) * rain * Math.sqrt(H), sg: usual.sg * H, bridge: bridge0, jb: usual.jb * H,
  };

  const src: Record<Part, [number, number][]> = { road: [], sg: [], bridge: [], jb: [] };
  let wAll = 0;
  /** a source's estimate for one part; `raw`: minutes not scaled for motorbikes (a jam) */
  const add = (p: Part, x: number, w: number, raw = false) => {
    if (!(w > 0) || !Number.isFinite(x)) return false;
    src[p].push([raw ? x : x * m[p], w]);
    wAll += w;
    return true;
  };

  // LTA expressway time and slow local roads (SG → JB), plus incident minutes LTA's time does not show yet
  if (ltaRoad) {
    const w = TRUST.road * fresh(age.road);
    let x = ok(i.roadNow) ? A0[i.crossing] * clamp(i.roadNow / FREE[i.crossing], 0.8, 4) : roadUsual;
    if (ok(i.slowKmLocal)) x += SLOW_MIN_PER_KM * i.slowKmLocal;
    x += Math.max(0, inc - (x - roadUsual));
    if (add('road', x, w)) { if (ok(i.roadNow)) seen('road'); if (ok(i.slowKmLocal)) seen('queue'); }
  }
  // BAS.MY buses near JB CIQ (Causeway JB → SG): slower than usual for this hour means a queue into the JB checkpoint.
  // Only against a usual built the same way (speed from positions), so parked buses are in both.
  if (busJb) {
    const r = clamp(i.jbKmh![1]! / i.jbKmh![0], 0.8, 4);
    const w = TRUST.busJb * fresh(age.jb);
    if (add('road', A0.causeway * Math.min(r, 1) + inc, w) && add('jb', usual.jb + A0.causeway * Math.max(0, r - 1), w)) seen('jb');
  }
  // slow buses on the Causeway: the far checkpoint's queue is backing onto the bridge
  if (i.crossing === 'causeway' && i.bridge && ok(i.bridge[0]) && ok(i.bridge[1])) {
    const L = clamp((i.bridge[0] / i.bridge[1]) ** 0.6, 0.7, 2.5);
    const w = TRUST.bridge * fresh(age.bridge);
    const far: Part = i.direction === 'sg_to_jb' ? 'jb' : 'sg';
    if (add('bridge', usual.bridge * L, w) && add(far, usual[far] * L, w)) seen('bridge');
  }
  // checkpoint time measured from people sharing their location, against the usual for this hour
  if (ok(i.crowd)) {
    const Q = clamp(i.crowd, 0.6, 2.5);
    const w = TRUST.crowd * (ok(i.crowdN) ? Math.min(1, i.crowdN / 15) : 1) * fresh(age.crowd);
    if (add('sg', usual.sg * Q, w) && add('jb', usual.jb * Q, w)) seen('crowd');
  }
  // LTA camera counts against the usual count for this hour
  for (const p of ['sg', 'bridge', 'jb'] as const) {
    const r = i.cams?.[p];
    if (ok(r) && add(p, usual[p] * clamp(r, 0.6, 3), TRUST.cams * fresh(age.cams))) seen('cams');
  }
  // a checkpoint LTA reports as jammed pulls strongly towards its jam time (motorbikes queue there too)
  for (const p of ['sg', 'jb'] as const) {
    const lvl = i.jams?.[p];
    if (lvl && add(p, JAM_FLOOR[i.crossing][lvl], lvl === 2 ? TRUST.jamReported : TRUST.jamLikely, true)) seen('jam');
  }

  const out = {} as Record<Part, number>;
  for (const p of ['road', 'sg', 'bridge', 'jb'] as const) {
    let n = W0 * prior[p] * m[p], d = W0;
    for (const [x, w] of src[p]) { n += w * x; d += w; }
    out[p] = n / d;
  }
  // TomTom's delay where it sees it: each part is pulled up (never down; TomTom has few phones inside the checkpoint
  // buildings) towards its quiet time + that delay. Where no other live reading covers the part, as on the Johor side
  // of the Second Link, it counts double. Before the camera floors, so a floor sees the bridge or road TomTom raised.
  if (i.ttParts) {
    const c0 = C0[i.crossing][i.direction], b0 = Math.min(B0[i.crossing], c0 * 0.6);
    const quiet: Record<Part, number> = { road: A0[i.crossing], sg: (c0 - b0) * share, bridge: b0, jb: (c0 - b0) * (1 - share) };
    for (const p of ['road', 'sg', 'bridge', 'jb'] as const) {
      const delay = i.ttParts[p];
      if (!ok(delay) || !(delay > 0)) continue;
      const x = Math.min(out[p], quiet[p] * m[p]) + (p === 'road' ? delay : delay * m[p]);
      if (!(x > out[p])) continue;
      const w = TRUST.tomtom * (src[p].length ? 1 : 2);
      const d = W0 + src[p].reduce((a, [, v]) => a + v, 0);
      out[p] = (d * out[p] + w * x) / (d + w);
      wAll += w;
      seen('tomtom');
    }
  }
  // a queue seen on a camera far back means at least the crawl time from there; it only ever raises a part.
  // That queue stands on the road before it (the approach road for the first checkpoint, the bridge for the second),
  // so what that road already runs over its usual is taken off the floor, not counted twice.
  const near: Part = i.direction === 'sg_to_jb' ? 'sg' : 'jb';
  for (const p of ['sg', 'bridge', 'jb'] as const) {
    const f = i.camFloors?.[p];
    if (!ok(f)) continue;
    const before: Part | null = p === 'bridge' ? null : p === near ? 'road' : 'bridge';
    const over = before ? Math.max(0, out[before] - prior[before] * m[before]) : 0;
    const floor = f * m[p] * fresh(age.cams) - over;
    if (floor > out[p]) { out[p] = floor; seen('cams'); }
  }
  // TomTom's whole-trip delay, or the part of it TomTom did not place on a slow stretch: its trip runs through both
  // checkpoints, so it covers any checkpoint slow-down we already count. It only pulls the road up: quiet road + the
  // delay, less what the checkpoints already run over their quiet time.
  const placed = i.ttParts ? Object.values(i.ttParts).reduce((a: number, v) => a + (ok(v) && v > 0 ? v : 0), 0) : 0;
  const left = ok(i.ttDelay) ? i.ttDelay - placed : null;
  if (ok(left) && left > 0.5) {
    const moto = i.mode === 'moto';
    const c0 = C0[i.crossing][i.direction], b0 = Math.min(B0[i.crossing], c0 * 0.6);
    const quietCp = moto ? (c0 - b0) * 0.6 + b0 * 0.8 : c0;
    const over = Math.max(0, out.sg + out.bridge + out.jb - quietCp);
    const x = Math.min(out.road, A0[i.crossing] * m.road) + left - over;
    if (x > out.road) {
      const d = W0 + src.road.reduce((a, [, w]) => a + w, 0);
      out.road = (d * out.road + TRUST.tomtom * x) / (d + TRUST.tomtom);
      wAll += TRUST.tomtom;
      seen('tomtom');
    }
  }
  const stages = { sg: out.sg, bridge: out.bridge, jb: out.jb };
  return { road: out.road, checkpoints: stages.sg + stages.bridge + stages.jb, stages, conf: wAll / (W0 + wAll) };
}

// what each live condition adds: the estimate with it, minus the estimate without it
const WITHOUT: Record<string, Partial<DriveInputs>> = {
  incident: { incidents: null }, rain: { rainMm: null }, holiday: { holiday: null }, crowd: { crowd: null },
  bridge: { bridge: null }, queue: { slowKmLocal: null }, jb: { jbKmh: null }, jam: { jams: { sg: 0, jb: 0 } }, tomtom: { ttDelay: null, ttParts: null }, cams: { cams: null, camFloors: null },
};

/** every live condition that can show as a reason chip */
export const REASON_KEYS = Object.keys(WITHOUT);

export function estimateDrive(i: DriveInputs): DriveEstimate {
  const live: string[] = [];
  const { road, checkpoints, stages, conf } = parts(i, live);
  const quiet = parts({ crossing: i.crossing, direction: i.direction, mode: i.mode, F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null }, []);
  const total = road + checkpoints;
  const ratio = total / (quiet.road + quiet.checkpoints);
  // to the minute: live inputs move the answer by a few minutes, and rounding to 5 hid that
  const [lo, hi] = rangeOf(total, conf);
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
  return { lo, hi, road, checkpoints, level: levelOf(ratio), live, stages, reasons, ratio, slowest: top[1] >= 5 ? top[0] : null, conf };
}

type ZoneNow = [number | null, number | null, number | null, number | null, number];
/** Measured checkpoint minutes (people sharing their location) ÷ usual minutes this hour, over the trip's checkpoint
 *  zones that have at least 5 people sharing (the same floor as the published figures), with how many people that is;
 *  null when no zone qualifies. */
export function crowdNow(zones: Record<string, ZoneNow> | undefined, ciqTypical: Record<string, [number, number, number, number?][]> | undefined, dow: number, hr: number): { r: number; n: number } | null {
  let live = 0, usual = 0, n = 0;
  for (const [z, cells] of Object.entries(ciqTypical ?? {})) {
    const now = zones?.[z], cell = cells.find((x) => x[0] === dow && x[1] === hr);
    if (!now || !cell || !((now[0] ?? 0) >= 5) || now[2] == null || !(cell[2] > 0)) continue;
    live += now[2]; usual += cell[2]; n += now[0]!;
  }
  return usual > 0 ? { r: live / usual, n } : null;
}
export const crowdFactor = (...a: Parameters<typeof crowdNow>): number | null => crowdNow(...a)?.r ?? null;
