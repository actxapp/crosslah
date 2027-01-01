// Forecast wording -> one of four kinds, and the forecast for a crossing at a given time.
// NEA's 2-hour forecast covers now, NEA's 24-hour periods the rest of the day, MET Malaysia's Johor Bahru forecast
// (Malay) after that. "Now" itself comes from measurements: NEA rain gauges and air temperature near each checkpoint.
import type { Crossing } from './types';

export type WxKind = 'thunder' | 'rain' | 'cloud' | 'fair';
export type Weather = {
  sg?: { start: string; end: string; causeway: string | null; second_link: string | null } | null;
  sg24?: { start: string; end: string; causeway: string | null; second_link: string | null }[];
  temp?: { at: string; causeway: number | null; second_link: number | null };
  jb?: { date: string; am: string; pm: string; night: string }[];
};
export type RainNow = { at: string; causeway: number | null; second_link: number | null };

export function wxKind(text: string | null | undefined): WxKind | null {
  const s = (text ?? '').toLowerCase();
  if (!s) return null;
  if (/thunder|ribut petir/.test(s)) return 'thunder';
  if (/tiada hujan/.test(s)) return 'fair';
  if (/rain|shower|drizzle|hujan/.test(s)) return 'rain';
  if (/cloud|overcast|haz|mist|fog|mendung|jerebu/.test(s)) return 'cloud';
  return 'fair';
}

/** Forecast for crossing `c` at epoch ms `t`, or null when no forecast covers that time. */
export function wxAt(w: Weather | null | undefined, c: Crossing, t: number): { kind: WxKind; src: 'sg' | 'sg24' | 'jb' } | null {
  const sg = w?.sg;
  if (sg && t >= Date.parse(sg.start) && t < Date.parse(sg.end)) {
    const k = wxKind(sg[c]);
    if (k) return { kind: k, src: 'sg' };
  }
  const p = w?.sg24?.find((x) => t >= Date.parse(x.start) && t < Date.parse(x.end));
  const pk = p ? wxKind(p[c]) : null;
  if (pk) return { kind: pk, src: 'sg24' };
  const local = new Date(t + 8 * 3600_000), date = local.toISOString().slice(0, 10), hr = local.getUTCHours();
  if (hr < 6) return null; // MET Malaysia gives no overnight forecast
  const day = w?.jb?.find((d) => d.date === date);
  const k = day ? wxKind(hr < 12 ? day.am : hr < 18 ? day.pm : day.night) : null;
  return k ? { kind: k, src: 'jb' } : null;
}

/** Rain-equivalent (mm in 5 min) for an expected kind: a gentle nudge, below what live rain gives. */
export const wxRainMm = (k: WxKind | null | undefined) => (k === 'thunder' ? 3 : k === 'rain' ? 0.5 : 0);

const wet = (k: WxKind | null): k is 'rain' | 'thunder' => k === 'rain' || k === 'thunder';

/** The weather at a checkpoint now: measured first (rain gauges in the last 20 min, temperature in the last 30),
 *  then NEA's words for what is coming: rain likely until the 2-hour forecast ends, or from a later period today. */
export function wxNow(w: Weather | null | undefined, rain: RainNow | null | undefined, c: Crossing, now: number) {
  const fresh = (at: string | undefined, ms: number) => !!at && now - Date.parse(at) <= ms;
  const inside = (x: { start: string; end: string }) => now >= Date.parse(x.start) && now < Date.parse(x.end);
  // the forecast for now: the 2-hour one, or else the 24-hour period under way
  const sg = (w?.sg && inside(w.sg) ? w.sg : null) ?? w?.sg24?.find(inside) ?? null;
  const k2 = sg ? wxKind(sg[c]) : null;
  const mm = fresh(rain?.at, 20 * 60_000) ? rain![c] : null;
  const raining = mm == null ? null : mm >= 0.2;
  const t = fresh(w?.temp?.at, 30 * 60_000) ? w!.temp![c] : null;
  const likely = !raining && sg && wet(k2) ? { kind: k2, until: new Date(Date.parse(sg.end)).toISOString() } : null;
  let later: { kind: 'rain' | 'thunder'; from: string } | null = null;
  if (!raining && !likely) {
    const after = sg ? Date.parse(sg.end) : now;
    // only periods starting today (SGT): the line shows a time with no day
    const midnight = Date.parse(`${new Date(now + 8 * 3600_000).toISOString().slice(0, 10)}T00:00:00+08:00`) + 86400_000;
    const p = w?.sg24?.find((x) => Date.parse(x.end) > after && Date.parse(x.start) < midnight && wet(wxKind(x[c])));
    if (p) later = { kind: wxKind(p[c]) as 'rain' | 'thunder', from: new Date(Math.max(after, Date.parse(p.start))).toISOString() };
  }
  return { sky: wet(k2) ? ('cloud' as WxKind) : k2, fc: k2, temp: t == null ? null : Math.round(t), raining, likely, later };
}

/** The picture beside it: rain now or on the way first, then the sky. */
export function wxPicture(w: { raining: boolean | null; fc: WxKind | null; sky: WxKind | null; likely: { kind: WxKind } | null; later: { kind: WxKind } | null }, day: boolean): WxKind | 'night' {
  if (w.raining) return w.fc === 'thunder' ? 'thunder' : 'rain';
  return w.likely?.kind ?? w.later?.kind ?? (w.sky === 'fair' ? (day ? 'fair' : 'night') : 'cloud');
}
