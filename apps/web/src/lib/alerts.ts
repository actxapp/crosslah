// LTA traffic incidents near each checkpoint over the last day (published by the Worker in advisories.json).
import type { Crossing } from './types';

export type Alert = { crossing: string; type: string; message: string; first: string; last: string; closed: string | null };
export type AlertCat = 'accident' | 'heavy' | 'breakdown' | 'works' | 'other';

export function alertCategory(type: string): AlertCat {
  if (/accident/i.test(type)) return 'accident';
  if (/heavy traffic/i.test(type)) return 'heavy';
  if (/breakdown/i.test(type)) return 'breakdown';
  if (/road ?work/i.test(type)) return 'works';
  return 'other';
}

/** One checkpoint's alerts: open now, and closed within the last 24 hours. When the list itself is over 30 minutes old
 *  (by alerts_at) nothing is shown as open, since LTA may have cleared it since. */
export function alertsFor(doc: { generated_at?: string; alerts_at?: string; alerts?: Alert[] } | null | undefined, c: Crossing, now: number) {
  // alerts_at: when LTA last answered (the file is rewritten every run even when LTA does not)
  const at = doc?.alerts_at ?? doc?.generated_at;
  const stale = !!at && now - Date.parse(at) > 30 * 60_000;
  const mine = (doc?.alerts ?? []).filter((a) => a.crossing === c);
  return {
    stale,
    open: stale ? [] : mine.filter((a) => !a.closed),
    earlier: mine.filter((a) => a.closed && now - Date.parse(a.closed) <= 24 * 3600_000),
  };
}

/** LTA starts each message with its own "(22/12)20:14" stamp; the row shows the time in words instead. */
export const stripStamp = (msg: string): string => msg.replace(/^\(\d{1,2}\/\d{1,2}\)\s*\d{1,2}:\d{2}\s*/, '');

const LOC = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' } as const;
/** "22 Dec, 8:14 pm" in Singapore time, in the reader's language. */
export function alertWhen(iso: string, lang: keyof typeof LOC): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(LOC[lang], { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
  const time = d.toLocaleTimeString(LOC[lang], { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });
  return `${day}, ${time}`;
}
