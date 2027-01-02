// The time for one trip and mode from the published docs alone (no live TomTom reading, no easing), shared by the app
// (useDriveEstimate, useAnswer) and the Worker's hourly log behind "past weeks" on the hour chart (v1.6.0).
import type { AdvisoriesDoc, CamerasDoc, Crossing, Direction, HistoryDoc, Mode, Network, Snapshot, StopsDoc } from './types';
import { bikesFew, bridgeCrawlNow, camsAge, checkpointJams, crowdNow, estimateDrive, floorsOf, jamSigns, slowLocalKm, type DriveInputs } from './drive';
import { adjustBus, busCrossing, walkParts } from './bus';
import { effectiveDow, holidayFactor } from './holidays';
import { behindMaps } from './behind';

export type LtaDocs = {
  snapshot: Snapshot | null; advisories: AdvisoriesDoc | null; cameras: CamerasDoc | null;
  network: Network | null; stops: StopsDoc | null; history: HistoryDoc | null;
};

/** LTA expressway link into each SG checkpoint, and the LTA bus-speed link over the Causeway each way */
export const ROAD: Record<Crossing, [string, string]> = { causeway: ['bke_woodlands', 'BKE → Woodlands'], second_link: ['aye_tuas', 'AYE → Tuas'] };
export const BRIDGE: Record<Direction, string> = { sg_to_jb: 'cw_bus_sg_jb', jb_to_sg: 'cw_bus_jb_sg' };

/** The snapshot without the road readings: for what must stay on LTA-side data alone ("past weeks"). An empty `queue`
 *  stays while its switch is on, because the bridge camera's queue is LTA's (v1.6.14); never the new way for long queues
 *  (v2.2.0), so past weeks stay comparable. */
export const withoutFlow = (s: Snapshot | null): Snapshot | null => (s ? { ...s, flow: null, queue: s.queue ? { rate: s.queue.rate, trips: {} } : null } : null);

/** v1.6.14: LTA's bridge camera (2701) sees the whole Causeway. Cars, lorries and buses towards Singapore in one frame:
 *  1 to 4 with no queue, about 26 with all lanes full (frames looked at 23-27 Dec 2026). */
const BRIDGE_CAM = { id: '2701', empty: 4, full: 26, km: 1.66 } as const;

/** v2.2.0: km of queue LTA must see behind the maps before its end there counts; with less, the two simply differ */
const SEEN_KM = 0.2;
/** slow road counts this much of jammed road, as in road_queue_long() */
const SLOW_SHARE = 0.35;

/** Everything estimateDrive needs for this trip now, from the docs. The live TomTom reading is not in here (ttDelay/ttParts null):
 *  the app adds this visitor's own reading afterwards. */
export function driveInputs(d: LtaDocs, c: Crossing, direction: Direction, mode: 'car' | 'moto', now: number): DriveInputs {
  const { snapshot, advisories, cameras, history: h } = d;
  const sg = new Date(now + 8 * 3600_000);
  // the usual week as this day runs it: a public holiday like a Sunday, the weekday before one like a Friday
  const dow = effectiveDow(now);
  // F: usual queue now ÷ quietest hour of the week, summed over this trip's checkpoint zones
  let usualNow = 0, quietest = 0, usualSg = 0;
  for (const [z, cells] of Object.entries(h?.ciq_typical ?? {})) {
    const cell = cells.find((x) => x[0] === dow && x[1] === sg.getUTCHours());
    const min = cells.reduce((m, x) => Math.min(m, x[2]), Infinity);
    if (cell && Number.isFinite(min)) { usualNow += cell[2]; quietest += min; if (z.startsWith('sg_')) usualSg += cell[2]; }
  }
  const road = snapshot?.road;
  const pair = (k: string): [number, number | null] | null => (road?.[k] ? [road[k][0], road[k][1]] : null);
  // minutes since each reading was taken, so an older one counts less
  const minsSince = (ms: number | null | undefined) => (ms != null && Number.isFinite(ms) ? (now - ms) / 60_000 : null);
  const roadAge = (k: string) => minsSince(road?.[k] ? road[k][2] * 1000 : null);
  const crowd = crowdNow(snapshot?.zones, h?.ciq_typical, dow, sg.getUTCHours());
  const q = cameras?.queues?.[`${c}_${direction}`];
  const slowKm = direction === 'sg_to_jb' ? slowLocalKm(advisories, c, now) : null;
  const crawl = bridgeCrawlNow(advisories, c, direction, now);
  const flow = snapshot?.flow?.trips?.[`${c}_${direction}`] ?? null;
  const line = snapshot?.queue?.trips?.[`${c}_${direction}`] ?? null, rate = snapshot?.queue?.rate ?? 0;
  const cam = c === 'causeway' && direction === 'jb_to_sg' && rate > 0 ? cameras?.counts?.[BRIDGE_CAM.id]?.sg ?? null : null;
  // v2.2.0: a queue that fills the road to the end of the maps goes on with LTA's own speeds, where LTA has them
  const long = snapshot?.queue?.v === 2, full = long && !!line?.open;
  const back = full && direction === 'sg_to_jb' ? behindMaps(advisories, c, now) : null;
  const more = back && line?.before != null ? (line.rate ?? rate) * (back.jam + SLOW_SHARE * back.slow) : 0;
  return {
    crossing: c, direction, mode, long,
    open: full && !(back?.end && back.jam + back.slow >= SEEN_KM),
    F: quietest > 0 ? usualNow / quietest : null,
    roadNow: direction === 'sg_to_jb' ? road?.[ROAD[c][0]]?.[0] ?? null : null,
    roadUsualLta: direction === 'sg_to_jb' ? road?.[ROAD[c][0]]?.[1] ?? null : null,
    slowKmLocal: slowKm,
    jbKmh: direction === 'jb_to_sg' && c === 'causeway' ? pair('jb_ciq_bus_kmh') : null,
    bridge: c === 'causeway' ? pair(BRIDGE[direction]) : null,
    incidents: snapshot?.incidents?.filter((i) => i.crossing === c) ?? null,
    rainMm: advisories?.rain && now - Date.parse(advisories.rain.at) < 20 * 60_000 ? advisories.rain[c] : null,
    holiday: holidayFactor(now, direction),
    crowd: crowd?.r ?? null,
    crowdN: crowd?.n ?? null,
    cams: q ? Object.fromEntries(Object.entries(q).map(([k, [r]]) => [k, r])) : null,
    camFloors: floorsOf(q),
    ages: {
      road: roadAge(ROAD[c][0]), jb: roadAge('jb_ciq_bus_kmh'), bridge: roadAge(BRIDGE[direction]),
      crowd: minsSince(Date.parse(snapshot?.computed_at ?? snapshot?.generated_at ?? '')), cams: q ? camsAge(Object.values(q).map(([, at]) => at), now) : null,
      // no time: stale (fresh() gives 0), so factors without a reading time never count
      flow: flow ? minsSince(Date.parse(snapshot?.flow?.at ?? '')) ?? 1e9 : null,
      queue: line ? minsSince(Date.parse(line.at)) ?? 1e9 : null,
      camQueue: cam ? minsSince(Date.parse(cam[1])) ?? 1e9 : null,
    },
    sgShare: usualNow > 0 ? usualSg / usualNow : null,
    jams: checkpointJams(snapshot?.incidents?.filter((i) => i.crossing === c), advisories?.notices?.filter((n) => n.crossing === c), c, direction, now, crawl,
      jamSigns(c, direction, { now, slowKm, crawl, queue: q, roadNow: direction === 'sg_to_jb' ? road?.[ROAD[c][0]]?.[0] ?? null : null })),
    bikesFew: mode === 'moto' && bikesFew(cameras?.bikes, c, direction, now),
    ttDelay: null,
    ttParts: null,
    flow,
    queue: line ? { before: line.before != null ? line.before + more : null, bridge: line.bridge } : null,
    camQueue: cam ? rate * BRIDGE_CAM.km * Math.min(1, Math.max(0, (cam[0] - BRIDGE_CAM.empty) / (BRIDGE_CAM.full - BRIDGE_CAM.empty))) : null,
  };
}

/** Walking (Causeway only): both checkpoint queues, live or usual, plus the walk; null when the docs lack it. */
export function walkCore(d: LtaDocs, c: Crossing, direction: Direction, now: number) {
  const head = d.network?.options.find((o) => o.headline === `${c}_${direction}`);
  const j = head ? d.snapshot?.journeys[head.id] : undefined;
  if (c !== 'causeway' || !head || !j?.[3]?.length) return null;
  const adj = adjustBus({ legs: head.legs, mins: j[3], srcs: j[4] ?? '', direction, holiday: holidayFactor(now, direction) });
  const parts = walkParts(head.legs, adj.mins);
  if (!parts) return null;
  return { head, j, adj, parts, m: Math.round(parts.first + parts.bridge + parts.second) };
}

/** Bus, checkpoint to checkpoint: the server's door-to-door legs plus live conditions it does not include. */
export function busCore(d: LtaDocs, c: Crossing, direction: Direction, now: number) {
  const { snapshot, advisories, stops } = d;
  const head = d.network?.options.find((o) => o.headline === `${c}_${direction}`);
  const j = head ? snapshot?.journeys[head.id] : undefined;
  if (!head || !j || j[0] == null || !j[3]?.length) return null;
  const route = head.legs[0]?.t === 'wait' ? head.legs[0].route : head.routes[0];
  const adj = adjustBus({
    legs: head.legs, mins: j[3], srcs: j[4] ?? '', direction,
    bridge: c === 'causeway' && snapshot?.road?.[BRIDGE[direction]] ? [snapshot.road[BRIDGE[direction]]![0], snapshot.road[BRIDGE[direction]]![1]] : null,
    incidents: snapshot?.incidents?.filter((i) => i.crossing === c) ?? null,
    rainMm: advisories?.rain && now - Date.parse(advisories.rain.at) < 20 * 60_000 ? advisories.rain[c] : null,
    holiday: holidayFactor(now, direction),
    full: !!route && stops?.load?.[head.board]?.[route]?.[0] === 'LSD',
    crossing: true,
  });
  const parts = busCrossing(head.legs, adj.mins);
  const m = Math.round(parts.first + parts.bridge + parts.second);
  const ciq = head.legs.reduce((a, l, k) => a + (l.t === 'ciq' ? adj.mins[k]! : 0), 0);
  return { head, j, adj, parts, m, ciq, door: adj.mins.reduce((a, x) => a + x, 0) };
}

/** The drive from the docs alone (before easing): the minutes, their range, and whether it may be more (v2.2.0); or null. */
export function driveNow(d: LtaDocs, c: Crossing, direction: Direction, mode: 'car' | 'moto', now: number): { m: number; lo: number; hi: number; open: boolean } | null {
  if (!d.history || !d.snapshot) return null;
  const e = estimateDrive(driveInputs(d, c, direction, mode, now));
  return { m: Math.max(1, Math.round(e.road + e.checkpoints)), lo: e.lo, hi: e.hi, open: e.open };
}

/** The minutes the app's board would show for this trip and mode on LTA data alone (before easing), or null. */
export function ltaMinutes(d: LtaDocs, c: Crossing, direction: Direction, mode: Mode, now: number): number | null {
  if (mode === 'car' || mode === 'moto') return driveNow(d, c, direction, mode, now)?.m ?? null;
  return (mode === 'walk' ? walkCore(d, c, direction, now) : busCore(d, c, direction, now))?.m ?? null;
}
