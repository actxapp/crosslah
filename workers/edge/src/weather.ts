// Weather forecasts for the crossings.
//  - NEA 2-hour forecast (data.gov.sg, Singapore Open Data Licence): Woodlands for the Causeway, Tuas for the Second Link.
//  - NEA 24-hour forecast in 6-12 hour periods (north region for the Causeway, west for the Second Link), and the
//    measured air temperature at Woodlands Ave 9 (S104) and Tuas South Ave 3 (S115).
//  - MET Malaysia 7-day forecast for Johor Bahru (data.gov.my, CC BY 4.0): morning / afternoon / night, in Malay.
export const SG_2H_URL = 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast';
export const SG_24H_URL = 'https://api-open.data.gov.sg/v2/real-time/api/twenty-four-hr-forecast';
export const TEMP_URL = 'https://api-open.data.gov.sg/v2/real-time/api/air-temperature';
export const MY_URL = 'https://api.data.gov.my/weather/forecast/?contains=Johor%20Bahru@location__location_name';
const AREA = { causeway: 'Woodlands', second_link: 'Tuas' } as const;

export type SgForecast = { start: string; end: string; causeway: string | null; second_link: string | null };
export type JbDay = { date: string; am: string; pm: string; night: string };

type NeaDoc = { data?: { items?: { valid_period?: { start: string; end: string }; forecasts?: { area: string; forecast: string }[] }[] } } | null;
export function sgForecast(doc: NeaDoc): SgForecast | null {
  const it = doc?.data?.items?.[0];
  const s = Date.parse(it?.valid_period?.start ?? ''), e = Date.parse(it?.valid_period?.end ?? '');
  if (!it || !Number.isFinite(s) || !Number.isFinite(e)) return null;
  const f = (a: string) => it.forecasts?.find((x) => x.area === a)?.forecast ?? null;
  return { start: new Date(s).toISOString(), end: new Date(e).toISOString(), causeway: f(AREA.causeway), second_link: f(AREA.second_link) };
}

type MetRec = { location?: { location_id?: string; location_name?: string }; date?: string; morning_forecast?: string; afternoon_forecast?: string; night_forecast?: string };
/** Johor Bahru days from `today` (YYYY-MM-DD, local) on: the town forecast (Tn, by the checkpoint), else the district (Ds). */
export function jbForecast(recs: MetRec[] | null, today: string): JbDay[] {
  const byDate = new Map<string, MetRec>();
  for (const r of Array.isArray(recs) ? recs : []) {
    if (r.location?.location_name !== 'Johor Bahru' || !r.date || r.date < today) continue;
    const had = byDate.get(r.date);
    if (!had || (r.location.location_id?.startsWith('Tn') && !had.location?.location_id?.startsWith('Tn'))) byDate.set(r.date, r);
  }
  return [...byDate.values()]
    .sort((a, b) => a.date!.localeCompare(b.date!))
    .slice(0, 7)
    .map((r) => ({ date: r.date!, am: r.morning_forecast ?? '', pm: r.afternoon_forecast ?? '', night: r.night_forecast ?? '' }));
}

export type SgPeriod = { start: string; end: string; causeway: string | null; second_link: string | null };
type Nea24 = { data?: { records?: { periods?: { regions?: Record<string, { text?: string }>; timePeriod?: { start?: string; end?: string } }[] }[] } } | null;
const REGION = { causeway: 'north', second_link: 'west' } as const;
export function sg24Periods(doc: Nea24): SgPeriod[] {
  const out: SgPeriod[] = [];
  for (const p of doc?.data?.records?.[0]?.periods ?? []) {
    const s = Date.parse(p.timePeriod?.start ?? ''), e = Date.parse(p.timePeriod?.end ?? '');
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    out.push({ start: new Date(s).toISOString(), end: new Date(e).toISOString(),
      causeway: p.regions?.[REGION.causeway]?.text ?? null, second_link: p.regions?.[REGION.second_link]?.text ?? null });
  }
  return out;
}

export type Temp = { at: string; causeway: number | null; second_link: number | null };
type TempDoc = { data?: { readings?: { timestamp: string; data: { stationId: string; value: number }[] }[] } } | null;
const TEMP_STATION = { causeway: 'S104', second_link: 'S115' } as const;
export function tempNear(doc: TempDoc): Temp | null {
  const r = doc?.data?.readings?.[0];
  const at = r ? Date.parse(r.timestamp) : NaN;
  if (!r || !Number.isFinite(at)) return null;
  const v = (id: string) => { const x = r.data.find((d) => d.stationId === id)?.value; return typeof x === 'number' && Number.isFinite(x) ? x : null; };
  return { at: new Date(at).toISOString(), causeway: v(TEMP_STATION.causeway), second_link: v(TEMP_STATION.second_link) };
}
