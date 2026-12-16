// NEA rainfall (data.gov.sg real-time API, Singapore Open Data Licence): 5-minute totals per station.
// Only the heaviest total near each checkpoint is kept; it slows the road part of the driving estimate.
export const RAIN_URL = 'https://api-open.data.gov.sg/v2/real-time/api/rainfall';
// NEA stations within ~6 km of each SG checkpoint
const STATIONS: Record<'causeway' | 'second_link', string[]> = {
  causeway: ['S104', 'S211'], // Woodlands Ave 9, Kranji Rd
  second_link: ['S302', 'S303', 'S115'], // Tengeh Reservoir, Ponyan, Tuas South Ave 3
};
export type Rain = { at: string; causeway: number | null; second_link: number | null };

type RainDoc = { data?: { readings?: { timestamp: string; data: { stationId: string; value: number }[] }[] } } | null;

export function rainNear(doc: RainDoc): Rain | null {
  const r = doc?.data?.readings?.[0];
  const at = r ? Date.parse(r.timestamp) : NaN;
  if (!r || !Number.isFinite(at)) return null;
  const v = new Map(r.data.filter((x) => Number.isFinite(x.value)).map((x) => [x.stationId, x.value]));
  const max = (ids: string[]) => { const s = ids.filter((i) => v.has(i)).map((i) => v.get(i)!); return s.length ? Math.max(...s) : null; };
  return { at: new Date(at).toISOString(), causeway: max(STATIONS.causeway), second_link: max(STATIONS.second_link) };
}
