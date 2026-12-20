// Watch-only log: each time LTA (or a camera) sees a checkpoint jammed, what the other sources saw there. Used only to
// check, after 23 and 25 Dec 2026, whether the cameras may ever turn an LTA jam down; nothing reads it back into a
// crossing time. It reads LTA's jams exactly as the app does (apps/web/src/lib/drive.ts). LTA and camera data only.
import {
  bikeSum, bridgeCrawlNow, checkpointJams, jamSigns, reportAge, slowLocalKm,
} from '../../../apps/web/src/lib/drive';
import type { AdvisoriesDoc, CamerasDoc, Crossing, Direction } from '../../../apps/web/src/lib/types';

type Side = 'sg' | 'jb';
type Inc = { type: string; message: string; crossing?: string };
export type JamCheck = {
  at: string; trip: string; side: Side; lta_raw: 0 | 1 | 2; lta: 0 | 1 | 2; age_min: number | null;
  crawl: number | null; slow_km: number | null; road_min: number | null; cam_ratio: number | null; cam_min: number | null; bikes: number | null;
};

const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];
/** the camera stages that show each checkpoint side's queue (lanes.ts STAGES) */
const STAGES_OF: Record<Direction, Record<Side, ('sg' | 'bridge' | 'jb')[]>> = {
  sg_to_jb: { sg: ['sg'], jb: ['bridge'] },
  jb_to_sg: { sg: ['sg', 'bridge'], jb: [] },
};
const ALL = { sg: true, jb: true };
/** LTA's expressway time key for the road into each SG checkpoint (as in the app's Home.tsx) */
const ROAD: Record<Crossing, string> = { causeway: 'bke_woodlands', second_link: 'aye_tuas' };
/** the jam_checks age column holds up to a week; older reports are logged as a week old */
const AGE_CAP = 10080;
const round = (x: number | null, k = 100) => (x == null ? null : Math.round(x * k) / k);

export function jamChecks(
  snapshot: { incidents?: Inc[] | null; road?: Record<string, [number, number | null, number]> | null } | null,
  advisories: Pick<AdvisoriesDoc, 'notices' | 'bridges'> | Record<string, unknown> | null,
  cameras: Pick<CamerasDoc, 'queues' | 'bikes'> | null,
  now: number,
): JamCheck[] {
  const adv = advisories as AdvisoriesDoc | null;
  const out: JamCheck[] = [];
  for (const [c, d] of TRIPS) {
    const trip = `${c}_${d}`;
    const incs = (snapshot?.incidents ?? []).filter((i) => i.crossing === c);
    const notices = (adv?.notices ?? []).filter((n) => n.crossing === c);
    const crawl = bridgeCrawlNow(adv, c, d, now);
    const slowKm = d === 'sg_to_jb' ? slowLocalKm(adv, c, now) : null;
    const queue = cameras?.queues?.[trip] ?? null;
    const r = d === 'sg_to_jb' ? snapshot?.road?.[ROAD[c]] : undefined;
    const roadNow = r && Number.isFinite(r[0]) ? r[0] : null;
    // every report counted as new (as before 20 Dec 2026), and as the app reads it now
    const raw = checkpointJams(incs, notices, c, d, now, crawl, ALL);
    const used = checkpointJams(incs, notices, c, d, now, crawl, jamSigns(c, d, { now, slowKm, crawl, roadNow, queue }));
    for (const side of ['sg', 'jb'] as const) {
      const readings = STAGES_OF[d][side].map((st) => queue?.[st]).filter((r) => r != null);
      const camRatio = readings.length ? Math.max(...readings.map((r) => r[0])) : null;
      const camMin = readings.length ? Math.max(...readings.map((r) => (r.length === 3 ? r[2] : 0))) : null;
      if (!raw[side] && !camMin) continue;
      // the newest report LTA has up for this side
      let age: number | null = null;
      for (const inc of incs) {
        if (!checkpointJams([inc], [], c, d, now, null, ALL)[side]) continue;
        const a = reportAge(inc.message, now);
        if (a != null && (age == null || a < age)) age = a;
      }
      out.push({
        at: new Date(now).toISOString(), trip, side, lta_raw: raw[side], lta: used[side],
        age_min: age == null ? null : Math.min(AGE_CAP, Math.round(age)), crawl: round(crawl), slow_km: round(slowKm, 10),
        road_min: round(roadNow, 10),
        cam_ratio: round(camRatio), cam_min: camMin, bikes: bikeSum(cameras?.bikes, c, d, now),
      });
    }
  }
  return out;
}
