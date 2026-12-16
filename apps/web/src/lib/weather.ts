// Forecast wording -> one of four kinds, and the forecast for a crossing at a given time.
// NEA's 2-hour forecast (English) covers now; MET Malaysia's Johor Bahru forecast (Malay) covers later.
import type { Crossing } from './types';

export type WxKind = 'thunder' | 'rain' | 'cloud' | 'fair';
export type Weather = {
  sg?: { start: string; end: string; causeway: string | null; second_link: string | null } | null;
  jb?: { date: string; am: string; pm: string; night: string }[];
};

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
export function wxAt(w: Weather | null | undefined, c: Crossing, t: number): { kind: WxKind; src: 'sg' | 'jb' } | null {
  const sg = w?.sg;
  if (sg && t >= Date.parse(sg.start) && t < Date.parse(sg.end)) {
    const k = wxKind(sg[c]);
    if (k) return { kind: k, src: 'sg' };
  }
  const local = new Date(t + 8 * 3600_000), date = local.toISOString().slice(0, 10), hr = local.getUTCHours();
  if (hr < 6) return null; // MET Malaysia gives no overnight forecast
  const day = w?.jb?.find((d) => d.date === date);
  const k = day ? wxKind(hr < 12 ? day.am : hr < 18 ? day.pm : day.night) : null;
  return k ? { kind: k, src: 'jb' } : null;
}

/** Rain-equivalent (mm in 5 min) for an expected kind: a gentle nudge, below what live rain gives. */
export const wxRainMm = (k: WxKind | null | undefined) => (k === 'thunder' ? 3 : k === 'rain' ? 0.5 : 0);
