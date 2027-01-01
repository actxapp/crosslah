// Words and times for "Your crossing" (the Home card, the Now list and the story card). Pure, so it is tested.
import type { Dict, Lang } from './i18n';
import type { CrossingWords } from './i18n-crossing';
import type { LiveTrip, StageKind, Trip } from '../tracker/trip';

const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' };

/** the checkpoint you leave from and the one you arrive at, short names */
function checkpoints(trip: Pick<Trip, 'dir' | 'crossing'>, t: CrossingWords): { dep: string; arr: string } {
  const jb = trip.crossing === 'causeway' ? t.ckBsi : t.ckKsab;
  const sg = trip.crossing === 'causeway' ? t.ckWoodlands : t.ckTuas;
  return trip.dir === 'jb_to_sg' ? { dep: jb, arr: sg } : { dep: sg, arr: jb };
}

/** est: worked out, not seen (shown as "about") */
export interface CrossingRow { kind: StageKind; label: string; min: number; est?: true }

export function crossingRows(trip: Trip, t: Dict, w: CrossingWords): CrossingRow[] {
  const ck = checkpoints(trip, w);
  const label: Record<StageKind, string> = { dep: ck.dep, between: w.stageBetween, bridge: t[trip.crossing], arr: ck.arr };
  return trip.stages.map((s) => (s.est ? { kind: s.kind, label: label[s.kind], min: s.min, est: true } : { kind: s.kind, label: label[s.kind], min: s.min }));
}

/** "2:43 pm", never split over two lines */
export const clockAt = (ms: number, lang: Lang) => new Date(ms).toLocaleTimeString(LOCALE[lang], { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });

/** the strip while a crossing is timed: where the phone last saw you, at what time, and the minutes so far */
export function liveLine(live: LiveTrip, t: Dict, lang: Lang, now: number): { place: string; time: string; min: number } {
  const jb = live.crossing === 'causeway' ? t.placeJbCiq : t.placeKsab;
  const sg = live.crossing === 'causeway' ? t.placeWdl : t.placeTuas;
  const place = live.kind === 'bridge' ? t[live.crossing] : (live.kind === 'dep') === (live.dir === 'jb_to_sg') ? jb : sg;
  return { place, time: clockAt(live.at, lang), min: Math.max(0, Math.round((now - live.start) / 60_000)) };
}

/** day and clock times, in Singapore time (Malaysia shares it) */
export function tripWhen(trip: Pick<Trip, 'start' | 'end'>, lang: Lang): { day: string; from: string; to: string } {
  const loc = LOCALE[lang];
  const clock = (ms: number) => clockAt(ms, lang);
  const day = new Date(trip.start).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' }).replace(',', '');
  return { day, from: clock(trip.start), to: clock(trip.end) };
}
