// v2.2.0: LTA's own speeds on the two expressways behind the end of the traffic maps, for a queue that runs past it. The maps end
// 1.8 km before Woodlands Checkpoint (at BKE Exit 10A) and 1.5 km before Tuas Checkpoint. Used by the app and by the Worker,
// which already reads nearly all of these pages for the roads into the checkpoints.
import type { AdvisoriesDoc, Crossing } from './types';

/** [LinkID, km], from the end of the maps outwards (LTA Traffic Speed Bands v4, walked link by link on 2 Jan 2027) */
export const BACK: Record<Crossing, [number, number][]> = {
  causeway: [
    [49346, 0.20], [49344, 0.20], [49343, 0.08], [49342, 0.10], [49340, 0.17], [49336, 0.04], [49334, 0.03], [49332, 0.12],
    [49381, 0.07], [49329, 0.20], [49323, 0.14], [49321, 0.10], [49320, 0.10], [49317, 0.20], [49313, 0.16], [49284, 0.09],
    [49282, 0.15], [49279, 0.15], [49151, 0.11], [49274, 0.09], [49275, 0.07], [49271, 0.20], [49270, 0.20], [49267, 0.19],
    [49266, 0.19], [49261, 0.14], [49258, 0.14], [49257, 0.18], [49255, 0.11], [49254, 0.07], [49253, 0.13], [49252, 0.13],
    [49242, 0.04], [49240, 0.16], [49230, 0.16], [49228, 0.16], [49220, 0.20], [49219, 0.20], [49218, 0.20], [49216, 0.20],
    [49214, 0.12], [49213, 0.08], [49210, 0.11], [49221, 0.06], [49195, 0.10],
  ],
  second_link: [
    [25065, 0.15], [27467, 0.16], [27632, 0.15], [26888, 0.07], [26827, 0.20], [27122, 0.18], [25202, 0.04], [27946, 0.19],
    [26572, 0.18], [26761, 0.17], [26515, 0.19], [25420, 0.19], [26635, 0.20], [49067, 0.15], [48414, 0.12], [48405, 0.18],
    [48790, 0.04], [49085, 0.04], [49097, 0.18], [48925, 0.18], [49024, 0.13], [49062, 0.08], [48376, 0.13], [48522, 0.19],
    [48822, 0.19], [48452, 0.11], [49086, 0.04], [49090, 0.07], [48524, 0.15],
  ],
};

/** a link this batch does not hold, or LTA has no speed for */
export const HIDE = '.';
const PLACE = new Map((Object.keys(BACK) as Crossing[]).flatMap((c) => BACK[c].map(([id], i) => [id, [c, i]] as [number, [Crossing, number]])));

/** One batch of LTA links as one sign for each link of BACK: its speed band. Only the crossings it holds a link of. */
export function backString(links: { LinkID: string | number; SpeedBand: string | number }[]): Partial<Record<Crossing, string>> {
  const got: Partial<Record<Crossing, string[]>> = {};
  for (const l of links) {
    const at = PLACE.get(Number(l.LinkID)), band = Number(l.SpeedBand);
    if (at) (got[at[0]] ??= Array<string>(BACK[at[0]].length).fill(HIDE))[at[1]] = band >= 1 && band <= 9 ? String(band) : HIDE;
  }
  return Object.fromEntries(Object.entries(got).map(([c, s]) => [c, s.join('')]));
}

/** LTA's bands 1 and 2 (under 10, and 10 to 19 km/h) are queue; this many km without is the end of it */
const GAP_KM = 0.3;
const FRESH_MS = 45 * 60_000; // the batches come round every 16 minutes; as queueRoads() in drive.ts

/** The queue behind the maps in km, jammed (under 10 km/h) and slow (10 to 19), and whether LTA saw where it ends. Only for a
 *  queue that reaches the end of the maps. null: nothing was read there. */
export function behindMaps(adv: AdvisoriesDoc | null | undefined, c: Crossing, now: number): { jam: number; slow: number; end: boolean } | null {
  const batches = Object.values(adv?.queue ?? {})
    .flatMap((q) => { const s = q.back?.[c], t = Date.parse(q.at); return typeof s === 'string' && now - t < FRESH_MS ? [[t, s] as const] : []; })
    .sort((a, b) => b[0] - a[0]);
  let read = false, jam = 0, slow = 0, gap = 0, blind = 0; // blind: km passed that LTA gave no speed for
  for (const [i, [, km]] of BACK[c].entries()) {
    const sign = batches.find(([, s]) => /[1-9]/.test(s[i] ?? ''))?.[1][i];
    if (sign) read = true;
    if (sign === '1' || sign === '2') {
      if (sign === '1') jam += km; else slow += km;
      gap = 0;
      continue;
    }
    gap += km;
    if (!sign) blind += km;
    if (read && gap > GAP_KM) return { jam, slow, end: blind <= GAP_KM };
  }
  return read ? { jam, slow, end: false } : null;
}
