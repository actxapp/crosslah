// Lane areas on each LTA checkpoint camera, and which way their traffic goes (checked with a regular Causeway and
// Second Link driver, 18 Dec 2026). Polygons are in the camera's 1920 x 1080 frame pixels; vehicle points are on a
// 0-1000 scale of the frame (vision.ts). If LTA moves a camera, redraw its areas.
import type { Pt } from './vision';

type Dir = 'jb' | 'sg';
/** main: cars, buses and lorries; moto: the motorbike road; heavy: lorries and buses only;
 *  lent: at 4703, the lane by the cones that is lent to the Singapore-bound queue when it is long.
 *  road: an expressway or bridge where nobody walks, so a person seen there is a motorbike rider */
type Area = { dir: Dir; kind: 'main' | 'moto' | 'heavy' | 'lent'; poly: [number, number][]; cones?: true; road?: true };

export const LANES: Record<string, Area[]> = {
  // Causeway, looking towards Johor: upper carriageway by the water to JB, lower one by the pipes to Woodlands
  '2701': [
    { road: true, dir: 'jb', kind: 'main', poly: [[120, 1080], [520, 1080], [1245, 715], [1900, 330], [1900, 250], [1800, 280], [1350, 480], [800, 800], [420, 1000]] },
    { road: true, dir: 'sg', kind: 'main', poly: [[520, 1080], [810, 1080], [1460, 650], [1920, 390], [1920, 340], [1245, 715]] },
  ],
  // Woodlands Checkpoint: two roads out to the BKE (left: motorbikes, middle-left: cars, buses, lorries)
  // and two in towards the Causeway (middle-right: cars, buses, lorries; right flyover: motorbikes, cars when queued)
  '2702': [
    { dir: 'sg', kind: 'moto', poly: [[330, 300], [410, 300], [560, 1080], [330, 1080]] },
    { dir: 'sg', kind: 'main', poly: [[680, 620], [860, 620], [1100, 1080], [780, 1080]] },
    { dir: 'jb', kind: 'main', poly: [[920, 640], [1080, 640], [1480, 1080], [1140, 1080]] },
    { dir: 'jb', kind: 'moto', poly: [[1150, 440], [1300, 440], [1830, 1000], [1650, 1000]] },
    { dir: 'jb', kind: 'moto', poly: [[470, 290], [560, 290], [1150, 420], [1180, 470], [1100, 470], [560, 340]] },
  ],
  // BKE near Woodlands Ave 3: the centre carriageway and the left road go to the checkpoint, the right one comes out
  '2704': [
    { road: true, dir: 'jb', kind: 'main', poly: [[780, 300], [930, 300], [1820, 1080], [830, 1080]] },
    { road: true, dir: 'jb', kind: 'main', poly: [[190, 500], [420, 500], [210, 1080], [0, 1080], [0, 800]] },
    { road: true, dir: 'sg', kind: 'main', poly: [[1080, 330], [1170, 330], [1920, 520], [1920, 740]] },
  ],
  // Second Link at Tuas: the left road goes to JB; the right lanes queue into the Tuas booths
  '4703': [
    { dir: 'jb', kind: 'main', cones: true, poly: [[0, 45], [230, 70], [720, 300], [1060, 440], [870, 460], [560, 300], [300, 175], [0, 65]] },
    { dir: 'jb', kind: 'main', poly: [[870, 460], [1060, 450], [940, 600], [700, 760], [300, 890], [0, 960], [0, 900], [300, 810], [600, 690], [830, 560]] },
    { dir: 'jb', kind: 'lent', poly: [[250, 40], [740, 255], [1100, 400], [1060, 440], [720, 300], [230, 70]] },
    { dir: 'sg', kind: 'main', poly: [[250, 40], [270, 0], [620, 0], [1000, 160], [1500, 330], [1920, 380], [1920, 700], [1650, 650], [1450, 560], [1300, 480], [1100, 400], [740, 255]] },
  ],
  // AYE after Tuas West Road: the left lanes queue lorries for the checkpoint, the rest cars and motorbikes; right side to the city
  '4712': [
    { road: true, dir: 'jb', kind: 'heavy', poly: [[330, 90], [470, 110], [1450, 1080], [270, 1080]] },
    { road: true, dir: 'jb', kind: 'main', poly: [[470, 110], [600, 150], [1920, 920], [1920, 1080], [1450, 1080]] },
    { road: true, dir: 'sg', kind: 'main', poly: [[980, 180], [1060, 180], [1920, 470], [1920, 700]] },
  ],
  // Tuas Checkpoint: the right road queues to the booths (far right: lorries and buses); the left road leaves for the AYE
  '4713': [
    { dir: 'jb', kind: 'main', poly: [[1690, 120], [1750, 130], [1560, 360], [1780, 560], [1800, 700], [1600, 700], [1270, 480], [1300, 380], [1540, 180]] },
    { dir: 'jb', kind: 'heavy', poly: [[1790, 90], [1860, 90], [1870, 250], [1820, 470], [1680, 470], [1740, 300]] },
    { dir: 'sg', kind: 'main', poly: [[0, 640], [850, 380], [880, 420], [900, 560], [560, 700], [0, 840]] },
  ],
};

export type Counts = { car: number; lorry: number; bus: number; moto: number };
const zero = (): Counts => ({ car: 0, lorry: 0, bus: 0, moto: 0 });

/** Ray casting: is (x, y) inside the polygon? */
function inside(x: number, y: number, poly: [number, number][]) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

const areaOf = (areas: Area[], p: Pt) => areas.find((a) => inside((p.x * 1920) / 1000, (p.y * 1080) / 1000, a.poly)) ?? null;

/** The points worth keeping for one frame, with no people in them. People are only ever motorbike riders to us:
 *  a rider on a motorbike that was also found is dropped (the bike is kept), a passenger behind a rider is dropped,
 *  and a lone rider in a motorbike lane or on an expressway becomes a motorbike. Every other person (officers at the
 *  booths, people walking) is dropped. */
export function keepPoints(cam: string, pts: Pt[]): Pt[] {
  const areas = LANES[cam] ?? [];
  const motos = pts.filter((p) => p.k === 'moto' && areaOf(areas, p));
  const riders: Pt[] = [];
  const out: Pt[] = [];
  for (const p of pts) {
    if (p.k !== 'rider') { out.push(p); continue; }
    const a = areaOf(areas, p);
    if (a?.kind !== 'moto' && !a?.road) continue;
    // the rider sits up to ~60 above the bike's centre; a passenger is a second rider just behind
    if (motos.some((m) => Math.abs(m.x - p.x) < 20 && m.y - p.y > -15 && m.y - p.y < 60)) continue;
    if (riders.some((r) => Math.abs(r.x - p.x) < 20 && Math.abs(r.y - p.y) < 30)) continue;
    riders.push(p);
    out.push({ ...p, k: 'moto' });
  }
  return out;
}

/** Vehicles by direction and type for one camera frame, or null for a camera with no lanes drawn; vehicles off the
 *  lanes are ignored. `lent` says which way the 4703 lane by the cones is counted this frame. */
export function dirCounts(cam: string, pts: Pt[]): { jb: Counts; sg: Counts; lent: Dir | null } | null {
  const areas = LANES[cam];
  if (!areas) return null;
  const out = { jb: zero(), sg: zero() };
  const lentPts: Pt[] = [];
  let byCones = 0; // cars, lorries and buses in the Johor lane next to the cones
  const big = (p: Pt) => p.k === 'car' || p.k === 'lorry' || p.k === 'bus';
  for (const p of keepPoints(cam, pts)) {
    const a = areaOf(areas, p);
    if (!a || p.k === 'rider') continue;
    if (a.kind === 'lent') { lentPts.push(p); continue; }
    if (a.cones && big(p)) byCones++;
    out[a.dir][p.k]++;
  }
  // the lane by the cones is lent to the Singapore-bound queue when it holds a queue of cars, lorries or buses
  // and the Johor lane beside it has fewer
  const queued = lentPts.filter(big).length;
  const lent: Dir | null = areas.some((a) => a.kind === 'lent') ? (queued >= 2 && queued >= byCones ? 'sg' : 'jb') : null;
  for (const p of lentPts) if (p.k !== 'rider') out[lent!][p.k]++;
  return { ...out, lent };
}

/** Motorbikes each way in one frame (lone riders in a bike lane included), or null for a camera with no lanes drawn.
 *  The app uses them to tell an empty bike lane from a car jam (drive.ts bikesFew). */
export function bikeCounts(cam: string, pts: Pt[]): { jb: number; sg: number } | null {
  const d = dirCounts(cam, pts);
  return d ? { jb: d.jb.moto, sg: d.sg.moto } : null;
}

// ---------- camera queues for the driving estimate ----------
/** Cars, lorries and buses: the car queue. Motorbikes keep to their own lanes, so they are left out. */
export const vehicles = (c: Counts) => c.car + c.lorry + c.bus;

type Stage = 'sg' | 'bridge' | 'jb';
/** Which part of which trip each camera direction shows (by trip `<crossing>_<direction>`). The bridge views show the
 *  far checkpoint's queue backing onto the bridge; the checkpoint and expressway views show the queue into Singapore's
 *  checkpoint. At 4713 the far-right lorry and bus road is part of the queue towards Johor (owner, 18 Dec 2026). */
export const STAGES: Record<string, Partial<Record<Dir, [string, Stage]>>> = {
  '2701': { jb: ['causeway_sg_to_jb', 'bridge'], sg: ['causeway_jb_to_sg', 'bridge'] },
  '2702': { jb: ['causeway_sg_to_jb', 'sg'] },
  '2704': { jb: ['causeway_sg_to_jb', 'sg'] },
  '4703': { jb: ['second_link_sg_to_jb', 'bridge'], sg: ['second_link_jb_to_sg', 'sg'] },
  '4712': { jb: ['second_link_sg_to_jb', 'sg'] },
  '4713': { jb: ['second_link_sg_to_jb', 'sg'] },
};
/** The usual count for one camera direction at one Singapore hour of the day: median over the last 14 days. */
export type CamUsual = { cam: string; dir: Dir; hr: number; med: number; days: number };
/** latest count per camera direction: [vehicles, when the frame was taken] */
export type CamCounts = Record<string, Partial<Record<Dir, [number, string]>>>;

// counts are on the 0.3-score scale (vision.ts MIN_SCORE), about 1.5x the 0.5 one these were first set for
const FRESH_MS = 20 * 60_000, MIN_USUAL = 5, MIN_DAYS = 7;
/** How far before its checkpoint each camera looks, in km (straight line from the camera's position in LTA's feed,
 *  so a little under the road distance). A queue seen there stretches at least that far. */
export const REACH_KM: Record<string, number> = { '2702': 0.1, '2704': 1.8, '2701': 0.3, '4713': 0.1, '4712': 1.0, '4703': 0.3 };
/** a camera counting this many times its usual for the hour is looking at a queue */
export const QUEUED = 1.8;
/** and at least this many vehicles in the frame: a few moving cars in a quiet hour are many times a tiny usual */
export const QUEUE_MIN = 22;
/** a queue to a checkpoint moves at about walking pace */
export const CRAWL_KMH = 4;
/** Each trip stage's vehicles now ÷ its usual for the hour, summed over the cameras that show it, with the oldest
 *  frame time used. A camera counts only with a fresh frame, 7+ days of counts and a usual of 5+ vehicles.
 *  When a camera there is queued (QUEUED× its usual and QUEUE_MIN+ vehicles), a third value: at least this many minutes, from the furthest
 *  queued camera's distance at crawling pace. */
export type StageQueue = [number, string] | [number, string, number];
export function stageQueues(counts: CamCounts, usual: CamUsual[], now: number): Record<string, Partial<Record<Stage, StageQueue>>> {
  const sum: Record<string, { n: number; u: number; at: string; reach: number }> = {};
  for (const [cam, dirs] of Object.entries(counts)) {
    for (const [dir, c] of Object.entries(dirs) as [Dir, [number, string]][]) {
      const to = STAGES[cam]?.[dir], t = Date.parse(c[1]);
      if (!to || !(now - t < FRESH_MS)) continue;
      const hr = new Date(t + 8 * 3600_000).getUTCHours();
      const us = usual.find((x) => x.cam === cam && x.dir === dir && x.hr === hr);
      if (!us || us.med < MIN_USUAL || us.days < MIN_DAYS) continue;
      const k = `${to[0]}|${to[1]}`, s = (sum[k] ??= { n: 0, u: 0, at: c[1], reach: 0 });
      s.n += c[0]; s.u += us.med;
      if (c[0] >= QUEUED * us.med && c[0] >= QUEUE_MIN) s.reach = Math.max(s.reach, REACH_KM[cam] ?? 0);
      if (t < Date.parse(s.at)) s.at = c[1];
    }
  }
  const out: Record<string, Partial<Record<Stage, StageQueue>>> = {};
  for (const [k, s] of Object.entries(sum)) {
    const [trip, stage] = k.split('|') as [string, Stage];
    const ratio = Math.round((s.n / s.u) * 100) / 100;
    (out[trip] ??= {})[stage] = s.reach > 0 ? [ratio, s.at, Math.round((s.reach / CRAWL_KMH) * 60)] : [ratio, s.at];
  }
  return out;
}

/** the last few counts per camera direction, oldest first: [vehicles, frame time] */
export type RecentCounts = Record<string, Partial<Record<Dir, [number, string][]>>>;
const STEADY_FRAMES = 3;
/** Adds new frame counts to the last 3 per camera direction and gives, for each, the middle of those under 20 minutes
 *  old (the average of two, or the one) with the newest frame's time. LTA frames come about every 5 minutes, and one
 *  frame can read 3 and the next 38 with the queue barely changed; the middle value steadies that. */
export function steadyCounts(prev: RecentCounts | undefined, rows: { cam: string; jb: number | null; sg: number | null; at: string }[], now: number): { recent: RecentCounts; counts: CamCounts } {
  const recent: RecentCounts = {};
  for (const [cam, dirs] of Object.entries(prev ?? {})) recent[cam] = { jb: dirs.jb?.slice(), sg: dirs.sg?.slice() };
  for (const r of rows) {
    if (r.jb == null || r.sg == null) continue;
    const c = (recent[r.cam] ??= {});
    for (const dir of ['jb', 'sg'] as const) {
      const list = c[dir] ?? [];
      // a frame counted again (an older cameras.json read back) or older than the last one would vote twice
      if (list.length && Date.parse(r.at) <= Date.parse(list[list.length - 1][1])) continue;
      c[dir] = [...list, [r[dir]!, r.at] as [number, string]].slice(-STEADY_FRAMES);
    }
  }
  const counts: CamCounts = {};
  for (const [cam, dirs] of Object.entries(recent)) {
    for (const dir of ['jb', 'sg'] as const) {
      const list = dirs[dir];
      if (!list?.length) continue;
      const last = list[list.length - 1];
      const ns = list.filter(([, at]) => now - Date.parse(at) < FRESH_MS).map(([n]) => n).sort((a, b) => a - b);
      const mid = ns.length ? (ns.length % 2 ? ns[(ns.length - 1) / 2] : Math.round((ns[ns.length / 2 - 1] + ns[ns.length / 2]) / 2)) : last[0];
      (counts[cam] ??= {})[dir] = [mid, last[1]];
    }
  }
  return { recent, counts };
}
