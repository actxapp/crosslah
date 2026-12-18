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
