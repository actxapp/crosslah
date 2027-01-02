// Driving estimate = road to the checkpoint + checkpoints & bridge. Pure; inputs come from LTA / data.gov.my data.
// Constants are calibration guesses (see docs/superpowers/specs/2026-12-16-driving-routes-cameras-design.md).
import type { AdvisoriesDoc, Crossing, Direction, ZoneLive } from './types';
import { driveLevel, type Lv } from './levels';

export type DriveInputs = {
  crossing: Crossing;
  direction: Direction;
  mode: 'car' | 'moto';
  /** counter factor now: usual checkpoint queue this hour ÷ quietest hour of the week (1 = quietest) */
  F: number | null;
  /** LTA expressway minutes into the SG checkpoint (SG → JB only) */
  roadNow: number | null;
  /** LTA's own usual for that expressway this hour (SG → JB only): what the road votes against (v1.6.4) */
  roadUsualLta?: number | null;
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
  /** motorbikes: the cameras see almost none going this way (bikesFew), so a car jam is not theirs */
  bikesFew?: boolean;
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
  /** v1.6.6: how much slower (over 1) or quicker than usual each part is on the road readings (0.6–2.5, from
   *  snapshot.flow; only while the server's switch is on) */
  flow?: Partial<Record<keyof Stages, number>> | null;
  /** v1.6.14: minutes of queue on the traffic maps, before the first checkpoint and from there to the second (0: clear,
   *  null: not read; from snapshot.queue, only while the server's switch is on) */
  queue?: { before?: number | null; bridge?: number | null } | null;
  /** v1.6.14: the same on the Causeway into Singapore, from LTA's bridge camera. It says nothing about the Johor side:
   *  the bridge can be empty while the queue stands before the JB checkpoint. */
  camQueue?: number | null;
  /** v2.2.0, the new way for long queues (snapshot.queue `v` 2): no ceiling, the usual at half where the queue is measured, and a
   *  range that shows how far the sources are apart. Without it every number is as before. */
  long?: boolean;
  /** v2.2.0: the road before the first checkpoint is full to the end of what anyone reads, so the queue may be longer */
  open?: boolean;
  /** minutes since each live reading was taken; missing: fresh */
  ages?: Partial<Record<'road' | 'jb' | 'bridge' | 'crowd' | 'cams' | 'flow' | 'queue' | 'camQueue', number | null>> | null;
};
/** checkpoint part split by place: Singapore checkpoint, the bridge between them, Johor checkpoint (minutes) */
export type Stages = { sg: number; bridge: number; jb: number };
/** minutes a live condition adds (or saves, when negative) */
export type Reason = { k: string; add: number };
export type DriveEstimate = {
  lo: number; hi: number; road: number; checkpoints: number; level: Lv; live: string[]; stages: Stages; reasons: Reason[];
  /** total ÷ the same trip at the quietest hour with no live slow-downs; level comes from it */
  ratio: number;
  /** the part running furthest over its quiet time (5 min or more), else null */
  slowest: 'road' | keyof Stages | null;
  /** each part at the quietest hour with nothing going on, in minutes */
  quiet: { road: number } & Stages;
  /** how much live data is behind the number: 0 (only the usual for this hour) to near 1 */
  conf: number;
  /** v2.2.0: how far the sources lie below and above the number, in minutes; null before it */
  apart: Apart | null;
  /** v2.2.0: "or more": the queue goes on past the road anyone reads */
  open: boolean;
};
export type Apart = [below: number, above: number];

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

/** Minutes since LTA posted an incident, from the "(dd/mm)HH:MM" it starts with (Singapore time), or null when it
 *  has no time we can trust (then it counts as new, as before). A time up to an hour ahead of our clock is new (0). */
export function reportAge(message: string, now: number): number | null {
  const m = /^\((\d{1,2})\/(\d{1,2})\)(\d{1,2}):(\d{2})/.exec(message.trim());
  if (!m) return null;
  const [, d, mo, h, mi] = m.map(Number);
  if (h > 23 || mi > 59) return null;
  const sg = new Date(now + 8 * 3600_000);
  // a report from December read in January is from the year before
  const year = sg.getUTCFullYear() - (mo === 12 && sg.getUTCMonth() === 0 ? 1 : 0);
  const t = Date.UTC(year, mo - 1, d, h - 8, mi);
  const back = new Date(t + 8 * 3600_000);
  if (back.getUTCDate() !== d || back.getUTCMonth() !== mo - 1) return null; // no such date (31/02)
  const age = (now - t) / 60_000;
  return age >= 0 ? age : age >= -60 ? 0 : null;
}
/** LTA leaves a heavy-traffic report up long after the queue has gone (20 Dec 2026: one from 14:53 still listed at
 *  1 am, cameras and TomTom clear). It counts fully for 2 hours, then as likely, and not from 4 hours, unless a live
 *  reading (jamSigns) still shows that checkpoint backed up. */
const REPORT_FULL_MIN = 120, REPORT_GONE_MIN = 240;

/** How jammed each checkpoint is for this trip, from LTA. Heavy traffic on the way into the SG checkpoint: the SG side.
 *  Heavy traffic on the bridge: the checkpoint at its far end is backing up. A notice of heavy traffic entering the
 *  checkpoint (under 4 hours old): likely. LTA only covers Singapore roads, so a JB jam shows only via the bridge. */
export function checkpointJams(
  incidents: { type: string; message: string }[] | null | undefined,
  notices: { text: string; at: string }[] | null | undefined,
  c: Crossing, direction: Direction, now: number,
  /** share (0–1) of the SG half of the bridge crawling under 20 km/h in this trip's direction (LTA speed bands) */
  crawl: number | null = null,
  /** live readings still showing each checkpoint backed up (jamSigns): an old report keeps counting fully */
  confirm: { sg: boolean; jb: boolean } | null = null,
): { sg: 0 | 1 | 2; jb: 0 | 1 | 2 } {
  const out = { sg: 0 as 0 | 1 | 2, jb: 0 as 0 | 1 | 2 };
  // the bridge runs into the arrival checkpoint: a crawl on it is that checkpoint's queue backing up
  if (crawl != null && crawl >= 0.3) out[direction === 'sg_to_jb' ? 'jb' : 'sg'] = crawl >= 0.6 ? 2 : 1;
  for (const inc of incidents ?? []) {
    const side = jamOf(inc, c, direction);
    if (!side) continue;
    const age = reportAge(inc.message, now);
    const lvl: 0 | 1 | 2 = confirm?.[side] || age == null || age <= REPORT_FULL_MIN ? 2 : age <= REPORT_GONE_MIN ? 1 : 0;
    if (lvl > out[side]) out[side] = lvl;
  }
  if (direction === 'sg_to_jb' && !out.sg) {
    for (const n of notices ?? []) {
      const age = now - Date.parse(n.at);
      if (age >= 0 && age < 4 * 3600_000 && /heavy traffic/i.test(n.text) && /entering/i.test(n.text) && CHECKPOINT[c].test(n.text)) out.sg = 1;
    }
  }
  return out;
}

/** a camera stage reading: [now ÷ usual, frame time] and, when it sees a queue, the minutes that queue stands for */
type StageReading = [number, string] | [number, string, number];
/** slow roads into the SG checkpoint (LTA speed bands) that confirm a jam there */
export const CONFIRM_SLOW_KM = 0.5;
/** LTA's expressway time to the checkpoint at this many times its free-flow time confirms a jam there: the queue LTA
 *  reports "at Woodlands Checkpoint Exit" stands on the BKE (the AYE for Tuas), which the slow-roads reading leaves out */
export const CONFIRM_ROAD_RATIO = 1.5;
const SIGN_FRESH_MS = 20 * 60_000;
/** Live readings that still show each checkpoint backed up: slow roads into the SG checkpoint, the expressway to it
 *  crawling, or a camera queue there (SG → JB); a crawl on the bridge or a camera queue on it for the checkpoint at its
 *  far end. Nothing live sees the JB checkpoint on the way into Singapore. They only keep an LTA report counting; they
 *  never lower anything. A camera reading over 20 minutes old counts for nothing. */
export function jamSigns(
  c: Crossing, direction: Direction,
  o: { now: number; slowKm?: number | null; crawl?: number | null; roadNow?: number | null; queue?: Partial<Record<'sg' | 'bridge' | 'jb', StageReading>> | null },
): { sg: boolean; jb: boolean } {
  const queued = (r?: StageReading) => !!r && r.length === 3 && r[2] > 0 && o.now - Date.parse(r[1]) < SIGN_FRESH_MS;
  const bridge = (o.crawl != null && o.crawl >= 0.3) || queued(o.queue?.bridge);
  if (direction === 'jb_to_sg') return { sg: bridge || queued(o.queue?.sg), jb: false };
  const road = o.roadNow != null && Number.isFinite(o.roadNow) && o.roadNow >= CONFIRM_ROAD_RATIO * FREE[c];
  return { sg: (o.slowKm != null && o.slowKm >= CONFIRM_SLOW_KM) || road || queued(o.queue?.sg), jb: bridge };
}

/** the cameras on each crossing, all of which must have a fresh frame to judge the motorbikes */
const BIKE_CAMS: Record<Crossing, string[]> = { causeway: ['2701', '2702', '2704'], second_link: ['4703', '4712', '4713'] };
/** Motorbikes going this way across a crossing's cameras, at or under which the bike lanes are taken as empty. Seen
 *  18–20 Dec 2026: quiet late nights 0–3 a frame, busy hours 10–24 and up to 37. */
export const FEW_BIKES = 4;
const BIKE_FRESH_MS = 20 * 60_000;
/** True when every camera on the crossing has a fresh count and together they see FEW_BIKES or fewer motorbikes
 *  going this way. Anything less certain is false, so the motorbike time keeps the full jam. */
type BikeCounts = Record<string, Partial<Record<'jb' | 'sg', [number, string]>>>;
/** Motorbikes going this way across the crossing's cameras, or null unless every one of them has a fresh count. */
export function bikeSum(bikes: BikeCounts | null | undefined, c: Crossing, direction: Direction, now: number): number | null {
  if (!bikes) return null;
  const dir = direction === 'sg_to_jb' ? 'jb' : 'sg';
  let n = 0;
  for (const cam of BIKE_CAMS[c]) {
    const r = bikes[cam]?.[dir];
    if (!r || !(now - Date.parse(r[1]) < BIKE_FRESH_MS)) return null;
    n += r[0];
  }
  return n;
}
export function bikesFew(bikes: BikeCounts | null | undefined, c: Crossing, direction: Direction, now: number): boolean {
  const n = bikeSum(bikes, c, direction, now);
  return n != null && n <= FEW_BIKES;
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
export const TRUST = { road: 4, jamReported: 4, jamLikely: 2, busJb: 2, bridge: 2, crowd: 3, cams: 1, tomtom: 2, flow: 2, queue: 3 } as const;
/** v1.6.14, a measured queue: the checkpoint it leads to takes this much of its minutes on top, one stretch counts for at
 *  most QUEUE_MAX_MIN, and the buses count this share of their weight (over 181 hours they did not follow the car queue) */
const QUEUE_BOOTHS = 0.2, QUEUE_MAX_MIN = 30, BUS_WITH_QUEUE = 0.25;
/** v2.2.0: no ceiling any more, only a guard against a broken number */
const LONG_MAX_MIN = 240;
const W0 = 1;
/** v1.6.4: the usual's weight when two or more separate live readings clearly agree against it */
const W0_AGREE = 0.5;
/** v2.2.0: and where the queue itself is measured: the usual comes from bus passengers, who have lanes of their own */
const W0_MEASURED = 0.5;
/** how far from the usual a reading must be to count as clearly quieter or busier */
const AGREE_BY = 0.25;
/** how far below its usual a live reading may pull a part (v1.6.4; was 0.7 on the bridge and never for JB buses).
 *  25 Dec 2026 08:13: LTA's Causeway buses took 2 min against 7 usual, and the 0.7 floor kept the old time up. */
export const LIVE_FLOOR = { bridge: 0.4, busJb: 0.6 } as const;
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
/** the range around the estimate, a little narrower when more live data is behind it. `apart` (v2.2.0): narrower still where the
 *  sources agree, and half of how far they lie apart on each side; with nothing live it is the same range. */
export function rangeOf(total: number, conf: number, apart: Apart | null = null): [number, number] {
  const less = apart ? total * (0.2 - 0.15 * conf) + apart[0] / 2 : total * (0.2 - 0.1 * conf);
  const more = apart ? total * (0.35 - 0.25 * conf) + apart[1] / 2 : total * (0.35 - 0.15 * conf);
  const lo = Math.max(3, Math.round(total - less));
  return [lo, Math.max(lo + 2, Math.round(total + more))];
}
export const levelOf = (ratio: number): Lv => driveLevel(ratio);

type Part = 'road' | keyof Stages;
/** a measured queue: its minutes, and how fresh the reading is (0 to 1) */
type Line = [min: number, fresh: number];
/** the measured queues that count now: read, not a broken number, and under 20 minutes old */
function queueLines(i: DriveInputs) {
  const line = (x: number | null | undefined, a: number | null | undefined): Line | null =>
    (x != null && Number.isFinite(x) && x >= 0 && fresh(a) > 0 ? [Math.min(x, i.long ? LONG_MAX_MIN : QUEUE_MAX_MIN), fresh(a)] : null);
  return { before: line(i.queue?.before, i.ages?.queue), onBridge: line(i.queue?.bridge, i.ages?.queue), onCam: line(i.camQueue, i.ages?.camQueue) };
}
export const hasQueue = (i: DriveInputs): boolean => Object.values(queueLines(i)).some((x) => x != null);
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
  // the queue itself, measured in minutes (v1.6.14): it counts from the quiet time, not from the usual, because a queue
  // that is there every day is "as usual" and would add nothing
  const c0 = C0[i.crossing][i.direction], b0 = Math.min(B0[i.crossing], c0 * 0.6);
  const quiet: Record<Part, number> = { road: A0[i.crossing], sg: (c0 - b0) * share, bridge: b0, jb: (c0 - b0) * (1 - share) };
  const [first, second]: [keyof Stages, keyof Stages] = i.direction === 'sg_to_jb' ? ['sg', 'jb'] : ['jb', 'sg'];
  const { before, onBridge, onCam } = queueLines(i);
  // back to full weight as the last measured queue fades, so nothing jumps when it is gone
  const busW = 1 - (1 - BUS_WITH_QUEUE) * Math.max(0, ...[before, onBridge, onCam].map((l) => l?.[1] ?? 0));
  /** each separate live reading's now ÷ usual (over 1: busier), for whether they agree against the usual */
  const votes: number[] = [];
  const vote = (ratio: number, w: number) => { if (w > 0 && Number.isFinite(ratio) && ratio > 0) votes.push(ratio); };
  const camVote: number[] = [];
  /** JB buses and the Causeway's LTA buses: buses queue in their own lanes while passengers clear immigration, so
   *  however many bus readings there are, they are one kind of evidence (25 Dec 2026 08:37: both slow, cars clear) */
  const busVote: number[] = [];
  /** a source's estimate for one part; `raw`: minutes not scaled for motorbikes (a jam) */
  const add = (p: Part, x: number, w: number, raw = false) => {
    if (!(w > 0) || !Number.isFinite(x)) return false;
    src[p].push([raw ? x : x * m[p], w]);
    wAll += w;
    return true;
  };

  /** minutes LTA's road reading already runs over the quiet road: the start of the queue the maps measure there too */
  let ltaOver = 0;
  // LTA expressway time and slow local roads (SG → JB), plus incident minutes LTA's time does not show yet
  if (ltaRoad) {
    const w = TRUST.road * fresh(age.road);
    let x = ok(i.roadNow) ? A0[i.crossing] * clamp(i.roadNow / FREE[i.crossing], 0.8, 4) : roadUsual;
    if (ok(i.slowKmLocal)) x += SLOW_MIN_PER_KM * i.slowKmLocal;
    ltaOver = Math.max(0, x - A0[i.crossing]) * fresh(age.road);
    // incident minutes LTA's time does not show yet: what it runs over the usual already covers them (v1.6.4: a time
    // under the usual no longer adds the gap back, which kept a free-flowing expressway at its usual peak time)
    x += Math.max(0, inc - Math.max(0, x - roadUsual));
    if (add('road', x, w)) { if (ok(i.roadNow)) seen('road'); if (ok(i.slowKmLocal)) seen('queue'); if (ok(i.roadNow) && ok(i.roadUsualLta)) vote(i.roadNow / i.roadUsualLta, w); }
  }
  // BAS.MY buses near JB CIQ (Causeway JB → SG): slower than usual for this hour means a queue into the JB checkpoint.
  // Only against a usual built the same way (speed from positions), so parked buses are in both.
  if (busJb) {
    const raw = i.jbKmh![1]! / i.jbKmh![0];
    const r = clamp(raw, 0.8, 4);
    const w = TRUST.busJb * busW * fresh(age.jb);
    // faster than usual (v1.6.4): the JB checkpoint queue is shorter too, down to 0.6× its usual
    const jb = raw < 1 ? usual.jb * clamp(raw, LIVE_FLOOR.busJb, 1) : usual.jb + A0.causeway * (r - 1);
    if (add('road', A0.causeway * Math.min(r, 1) + inc, w) && add('jb', jb, w)) { seen('jb'); busVote.push(raw); }
  }
  // slow buses on the Causeway: the far checkpoint's queue is backing onto the bridge
  if (i.crossing === 'causeway' && i.bridge && ok(i.bridge[0]) && ok(i.bridge[1])) {
    const L = clamp((i.bridge[0] / i.bridge[1]) ** 0.6, LIVE_FLOOR.bridge, 2.5);
    const w = TRUST.bridge * busW * fresh(age.bridge);
    const far: Part = i.direction === 'sg_to_jb' ? 'jb' : 'sg';
    if (add('bridge', usual.bridge * L, w) && add(far, usual[far] * L, w)) { seen('bridge'); busVote.push(i.bridge[0] / i.bridge[1]); }
  }
  // checkpoint time measured from people sharing their location, against the usual for this hour
  if (ok(i.crowd)) {
    const Q = clamp(i.crowd, 0.6, 2.5);
    const w = TRUST.crowd * (ok(i.crowdN) ? Math.min(1, i.crowdN / 15) : 1) * fresh(age.crowd);
    if (add('sg', usual.sg * Q, w) && add('jb', usual.jb * Q, w)) { seen('crowd'); vote(i.crowd, w); }
  }
  // LTA camera counts against the usual count for this hour
  for (const p of ['sg', 'bridge', 'jb'] as const) {
    if (p === 'bridge' && onCam != null) continue; // the same camera, read below as a length
    const r = i.cams?.[p];
    if (ok(r) && add(p, usual[p] * clamp(r, 0.6, 3), TRUST.cams * fresh(age.cams))) { seen('cams'); camVote.push(r); }
  }
  // the cameras are one source, however many stages they see: their stages' average
  if (camVote.length) vote(camVote.reduce((a, b) => a + b, 0) / camVote.length, 1);
  // the road readings (v1.6.6): each part's usual scaled by how much slower or quicker the road is than usual for this
  // weekday and hour; like the cameras, one vote however many parts they cover
  const flowVote: number[] = [];
  for (const p of ['sg', 'bridge', 'jb'] as const) {
    if ((p === first ? before : onBridge) != null) continue; // the same maps, read below as a length
    const f = i.flow?.[p];
    if (ok(f) && add(p, usual[p] * clamp(f, 0.6, 2.5), TRUST.flow * fresh(age.flow))) { seen('flow'); flowVote.push(f); }
  }
  if (flowVote.length) vote(flowVote.reduce((a, b) => a + b, 0) / flowVote.length, 1);
  // the measured queue: on the road it stands on, and a little at the checkpoint it leads to; one vote. `counted`: of its
  // minutes, those another reading already gave the road before (v1.8.0): the longer of the two counts, not the sum. Never
  // more than that: LTA's road weighs a little more than the maps, so more delay there must not shorten the trip
  const queueVote: number[] = [];
  /** the queue's own minutes for a part, and how fresh: a jam LTA reports there is never shorter (v2.2.0) */
  const measured: Partial<Record<Part, Line>> = {};
  const keep = (p: Part, x: number, f: number) => { if (i.long && !(x <= (measured[p]?.[0] ?? 0))) measured[p] = [x, f]; };
  const addLine = (line: Line | null, at: Part, to: keyof Stages, k: string, counted = 0) => {
    if (!line) return;
    const min = line[0], w = TRUST.queue * line[1];
    const here = quiet[at] + (at === to ? min * (1 + QUEUE_BOOTHS) : min), next = quiet[to] + min * QUEUE_BOOTHS;
    add(at, here - Math.min(min, counted), w);
    keep(at, here - Math.min(min, counted), line[1]);
    if (at !== to) { add(to, next, w); keep(to, next, line[1]); }
    seen(k);
    queueVote.push(at === to ? here / usual[at] : (here + next) / (usual[at] + usual[to]));
  };
  addLine(before, first, first, 'flow', ltaOver);
  addLine(onBridge, 'bridge', second, 'flow');
  addLine(onCam, 'bridge', second, 'cams');
  if (queueVote.length) vote(queueVote.reduce((a, b) => a + b, 0) / queueVote.length, 1);
  // the buses likewise: one vote, and only when they point the same way (else none)
  if (busVote.length && (busVote.every((r) => r <= 1 - AGREE_BY) || busVote.every((r) => r >= 1 + AGREE_BY))) vote(busVote.reduce((a, b) => a + b, 0) / busVote.length, 1);
  // a checkpoint LTA reports as jammed pulls strongly towards its jam time. Motorbikes queue there too, unless the
  // cameras see almost no bikes going this way: then the jam is the cars', and bikes get it scaled like the rest.
  const bikesJammed = !(i.mode === 'moto' && i.bikesFew);
  for (const p of ['sg', 'jb'] as const) {
    // an LTA "reported" jam where the road readings show the approach clear counts only as likely (v1.6.6): LTA left
    // one up at the Second Link's JB checkpoint in all 288 checks of 24–25 Dec 2026 while the maps showed it clear
    const f = i.flow?.[p];
    const lines = (p === first ? [before] : [onBridge, onCam]).filter((l) => l != null);
    const lvl = i.jams?.[p] === 2 && !lines.length && ok(f) && f <= 1 && fresh(age.flow) > 0 ? 1 : i.jams?.[p];
    // where the queue itself is measured (v1.6.14), the longest one decides instead: up to a minute likely, from 3 as
    // reported; as the readings fade, the report stands again
    const seenLong = Math.max(0, ...lines.map(([min, w]) => w * clamp((min - 1) / 2, 0, 1)));
    const sure = lvl !== 2 ? 0 : 1 - Math.max(0, ...lines.map((l) => l[1])) + seenLong;
    const [, likely, reported] = JAM_FLOOR[i.crossing];
    const jam = likely + (reported - likely) * sure, [cars, f1] = measured[p] ?? [0, 0];
    const own = bikesJammed ? cars * m[p] : cars; // not scaled by add() then, and a motorbike's queue is shorter than the cars'
    if (lvl && add(p, jam + Math.max(0, own - jam) * f1, TRUST.jamLikely + (TRUST.jamReported - TRUST.jamLikely) * sure, bikesJammed)) seen('jam');
  }

  // two or more separate live readings that clearly agree against the usual (all 25%+ quieter, or all 25%+ busier),
  // and none the other way: the usual counts half, so live has about 80% of the say instead of two thirds
  const quieter = votes.filter((r) => r <= 1 - AGREE_BY).length, busier = votes.filter((r) => r >= 1 + AGREE_BY).length;
  const agree = (quieter >= 2 && !busier) || (busier >= 2 && !quieter);
  const mapped = i.long ? Math.max(0, ...[before, onBridge].map((l) => l?.[1] ?? 0)) : 0;
  const w0 = Math.min(agree ? W0_AGREE : W0, W0 - (W0 - W0_MEASURED) * mapped);
  const out = {} as Record<Part, number>;
  const apart: Apart = [0, 0];
  for (const p of ['road', 'sg', 'bridge', 'jb'] as const) {
    const all: [number, number][] = [[prior[p] * m[p], w0], ...src[p]];
    let n = 0, d = 0;
    for (const [x, w] of all) { n += w * x; d += w; }
    out[p] = n / d;
    // the spread of the sources on each side of the mix (root of the weighted mean square), part by part
    for (const k of [0, 1] as const) apart[k] += Math.sqrt(all.reduce((s, [x, w]) => s + w * Math.max(0, k ? x - out[p] : out[p] - x) ** 2, 0) / d);
  }
  // TomTom's delay where it sees it: each part is pulled up (never down; TomTom has few phones inside the checkpoint
  // buildings) towards its quiet time + that delay. Where no other live reading covers the part, as on the Johor side
  // of the Second Link, it counts double. Before the camera floors, so a floor sees the bridge or road TomTom raised.
  if (i.ttParts) {
    for (const p of ['road', 'sg', 'bridge', 'jb'] as const) {
      const delay = i.ttParts[p];
      if (!ok(delay) || !(delay > 0)) continue;
      const x = Math.min(out[p], quiet[p] * m[p]) + (p === 'road' ? delay : delay * m[p]);
      if (!(x > out[p])) continue;
      const w = TRUST.tomtom * (src[p].length ? 1 : 2);
      const d = w0 + src[p].reduce((a, [, v]) => a + v, 0);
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
    const quietCp = moto ? (c0 - b0) * 0.6 + b0 * 0.8 : c0;
    const over = Math.max(0, out.sg + out.bridge + out.jb - quietCp);
    const x = Math.min(out.road, A0[i.crossing] * m.road) + left - over;
    if (x > out.road) {
      const d = w0 + src.road.reduce((a, [, w]) => a + w, 0);
      out.road = (d * out.road + TRUST.tomtom * x) / (d + TRUST.tomtom);
      wAll += TRUST.tomtom;
      seen('tomtom');
    }
  }
  const stages = { sg: out.sg, bridge: out.bridge, jb: out.jb };
  return { road: out.road, checkpoints: stages.sg + stages.bridge + stages.jb, stages, conf: wAll / (w0 + wAll), apart };
}

/** The parts, and for an open queue (v2.2.0) never under what they are without the maps: a queue that runs off the end of the
 *  maps is at least what the maps show of it, so it may only raise a part. */
function whole(i: DriveInputs, live: string[]) {
  // motorbikes the cameras hardly see: the queue is the cars', not theirs
  const a = { ...parts(i, live), open: !!i.long && !!i.open && queueLines(i).before != null && !(i.mode === 'moto' && i.bikesFew) };
  if (!a.open) return a;
  const b = parts({ ...i, queue: null }, []);
  const road = Math.max(a.road, b.road);
  const stages = { sg: Math.max(a.stages.sg, b.stages.sg), bridge: Math.max(a.stages.bridge, b.stages.bridge), jb: Math.max(a.stages.jb, b.stages.jb) };
  const checkpoints = stages.sg + stages.bridge + stages.jb;
  // what it was raised by is how far the maps lie below it
  return { ...a, road, stages, checkpoints, apart: [a.apart[0] + road + checkpoints - a.road - a.checkpoints, a.apart[1]] as Apart };
}

// what each live condition adds: the estimate with it, minus the estimate without it
const WITHOUT: Record<string, Partial<DriveInputs>> = {
  incident: { incidents: null }, rain: { rainMm: null }, holiday: { holiday: null }, crowd: { crowd: null },
  bridge: { bridge: null }, queue: { slowKmLocal: null }, jb: { jbKmh: null }, jam: { jams: { sg: 0, jb: 0 } }, tomtom: { ttDelay: null, ttParts: null }, cams: { cams: null, camFloors: null, camQueue: null },
};

/** every live condition that can show as a reason chip */
export const REASON_KEYS = Object.keys(WITHOUT);

export function estimateDrive(i: DriveInputs): DriveEstimate {
  const live: string[] = [];
  const { road, checkpoints, stages, conf, open, ...x } = whole(i, live);
  const apart = i.long ? x.apart : null;
  const quiet = parts({ crossing: i.crossing, direction: i.direction, mode: i.mode, F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null }, []);
  const total = road + checkpoints;
  const ratio = total / (quiet.road + quiet.checkpoints);
  // to the minute: live inputs move the answer by a few minutes, and rounding to 5 hid that
  const [lo, hi] = rangeOf(total, conf, apart);
  const reasons: Reason[] = [];
  for (const k of live) {
    const w = WITHOUT[k];
    if (!w) continue;
    const p = whole({ ...i, ...w }, []);
    const add = total - (p.road + p.checkpoints);
    if (Math.abs(add) >= 1) reasons.push({ k, add });
  }
  reasons.sort((a, b) => Math.abs(b.add) - Math.abs(a.add));
  const over: [DriveEstimate['slowest'], number][] = [
    ['road', road - quiet.road], ['sg', stages.sg - quiet.stages.sg], ['bridge', stages.bridge - quiet.stages.bridge], ['jb', stages.jb - quiet.stages.jb],
  ];
  const top = over.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { lo, hi, road, checkpoints, level: levelOf(ratio), live, stages, reasons, ratio, slowest: top[1] >= 5 ? top[0] : null, quiet: { road: quiet.road, ...quiet.stages }, conf, apart, open };
}

/** Measured checkpoint minutes (people sharing their location) ÷ usual minutes this hour, over the trip's checkpoint
 *  zones that have at least 5 people sharing (the same floor as the published figures), with how many people that is;
 *  null when no zone qualifies. */
export function crowdNow(zones: Record<string, ZoneLive> | undefined, ciqTypical: Record<string, [number, number, number, number?][]> | undefined, dow: number, hr: number): { r: number; n: number } | null {
  let live = 0, usual = 0, n = 0;
  for (const [z, cells] of Object.entries(ciqTypical ?? {})) {
    const now = zones?.[z], cell = cells.find((x) => x[0] === dow && x[1] === hr);
    if (!now || !cell || !((now[0] ?? 0) >= 5) || now[2] == null || !(cell[2] > 0)) continue;
    live += now[2]; usual += cell[2]; n += now[0]!;
  }
  return usual > 0 ? { r: live / usual, n } : null;
}
export const crowdFactor = (...a: Parameters<typeof crowdNow>): number | null => crowdNow(...a)?.r ?? null;

/** Slow stretches on the roads into the SG checkpoint (LTA Traffic Speed Bands, refreshed in batches every ~16 min). */
/** Road-speed batches under 45 min old, summed per road into this checkpoint: road -> [km, km under 20 km/h]. */
export function queueRoads(advisories: AdvisoriesDoc | null | undefined, c: Crossing, now: number) {
  const fresh = Object.values(advisories?.queue ?? {}).filter((q) => now - Date.parse(q.at) < 45 * 60_000);
  const roads: Record<string, [number, number]> = {};
  for (const q of fresh) {
    for (const [key, [len, slow]] of Object.entries(q.roads)) {
      const [cr, road] = key.split('|');
      if (cr !== c) continue;
      const r = (roads[road] ??= [0, 0]);
      r[0] += len;
      r[1] += slow;
    }
  }
  return { fresh, roads };
}

/** Km of slow non-expressway road into the SG checkpoint (expressway slow-downs are inside LTA's expressway time). */
export function slowLocalKm(advisories: AdvisoriesDoc | null | undefined, c: Crossing, now: number): number | null {
  const { fresh, roads } = queueRoads(advisories, c, now);
  if (!fresh.length) return null;
  return queueKm(roads);
}

/** Share (0–1) of the SG half of the bridge crawling under 20 km/h this way (LTA speed bands), while under 10 min old. */
export function bridgeCrawlNow(adv: AdvisoriesDoc | null | undefined, c: Crossing, d: Direction, now: number): number | null {
  const b = adv?.bridges;
  if (!b || !(now - Date.parse(b.at) < 10 * 60_000)) return null;
  const v = b[`${c}_${d}`];
  return typeof v === 'number' ? v : null;
}

/** Km of the SG half of the bridge crawling under 20 km/h this way (LTA speed bands), while under 10 min old. */
export function bridgeKmNow(adv: AdvisoriesDoc | null | undefined, c: Crossing, d: Direction, now: number): number | null {
  const b = adv?.bridges;
  if (!b || !(now - Date.parse(b.at) < 10 * 60_000)) return null;
  const v = b[`${c}_${d}_km`];
  return typeof v === 'number' ? v : null;
}

/** shown only from this many km of queue */
export const QUEUE_LINE_KM = 0.3;
/** Where the queue stands and how long it is, for "Queue about 0.8 km on the bridge": the bridge first, else the road
 *  into the SG checkpoint (only read going out of Singapore); null under QUEUE_LINE_KM. */
export function queueLine(direction: Direction, roadKm: number | null, bridgeKm: number | null): { where: 'bridge' | 'road'; km: number } | null {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  if (bridgeKm != null && bridgeKm >= QUEUE_LINE_KM) return { where: 'bridge', km: r1(bridgeKm) };
  if (direction === 'sg_to_jb' && roadKm != null && roadKm >= QUEUE_LINE_KM) return { where: 'road', km: r1(roadKm) };
  return null;
}
