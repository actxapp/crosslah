// LTA Traffic Speed Bands on the Singapore half of each bridge, per direction (link IDs found by scanning v4 on 18 Dec 2026).
// A crawl on the bridge heading into a checkpoint means that checkpoint's queue has backed onto the bridge:
// jb_to_sg links run into Woodlands/Tuas Checkpoint, sg_to_jb links run out towards the Johor checkpoint.
export const BRIDGE_LINKS: Record<string, number[]> = {
  causeway_jb_to_sg: [214552, 215163, 214612, 214578, 214616, 214625],
  causeway_sg_to_jb: [214458, 214404, 215161],
  second_link_jb_to_sg: [212076, 212331, 211495, 215164, 212170, 212168, 214397],
  second_link_sg_to_jb: [214360, 214361, 214363, 215162, 212074],
};
/** v4 TrafficSpeedBands pages (500 links each) that held these links; a neighbour is read if LTA shifts them */
export const BRIDGE_PAGES = [279, 280, 283, 284];

export type BandLink = { LinkID: string; SpeedBand: number | string; StartLat: string; StartLon: string; EndLat: string; EndLon: string };

const WANT = new Map(Object.entries(BRIDGE_LINKS).flatMap(([k, ids]) => ids.map((id) => [id, k] as [number, string])));
const len = (l: BandLink) => Math.hypot((+l.EndLat - +l.StartLat) * 111, (+l.EndLon - +l.StartLon) * 111);
const MIN_KM = 0.15;

/** Per bridge direction: [measured km, km moving under 20 km/h (bands 1–2)]; band 0 = no reading. */
function crawlSums(links: BandLink[]): Record<string, [number, number]> {
  const sum: Record<string, [number, number]> = {};
  const seen = new Set<number>();
  for (const l of links) {
    const id = Number(l.LinkID), k = WANT.get(id), band = Number(l.SpeedBand);
    if (!k || seen.has(id) || !(band >= 1)) continue;
    seen.add(id);
    const s = (sum[k] ??= [0, 0]);
    s[0] += len(l);
    if (band <= 2) s[1] += len(l);
  }
  return sum;
}

/** Share (0–1) of each bridge direction's measured length moving under 20 km/h (bands 1–2); band 0 = no reading. */
export function bridgeCrawl(links: BandLink[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, [km, crawl]] of Object.entries(crawlSums(links))) if (km >= MIN_KM) out[k] = Math.round((crawl / km) * 100) / 100;
  return out;
}

/** The same crawl in km (v1.6.0, "Queue about 0.8 km on the bridge"), keyed `<bridge direction>_km`. */
export function bridgeCrawlKm(links: BandLink[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, [km, crawl]] of Object.entries(crawlSums(links))) if (km >= MIN_KM) out[`${k}_km`] = Math.round(crawl * 100) / 100;
  return out;
}

/** Bridge directions with under half their links in `have`: LTA has shifted them, so read the neighbouring pages. */
export function bridgeMissing(have: Set<number>): string[] {
  return Object.entries(BRIDGE_LINKS).filter(([, ids]) => ids.filter((id) => have.has(id)).length < ids.length / 2).map(([k]) => k);
}
