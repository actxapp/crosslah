// Words and times for "Your crossing" (the Home card, the Now list and the story card). Pure, so it is tested.
import type { Dict, Lang } from './i18n';
import type { CrossingWords } from './i18n-crossing';
import type { StageKind, Trip } from '../tracker/trip';

const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' };

/** the checkpoint you leave from and the one you arrive at, short names */
function checkpoints(trip: Pick<Trip, 'dir' | 'crossing'>, t: CrossingWords): { dep: string; arr: string } {
  const jb = trip.crossing === 'causeway' ? t.ckBsi : t.ckKsab;
  const sg = trip.crossing === 'causeway' ? t.ckWoodlands : t.ckTuas;
  return trip.dir === 'jb_to_sg' ? { dep: jb, arr: sg } : { dep: sg, arr: jb };
}

export interface CrossingRow { kind: StageKind; label: string; min: number }

export function crossingRows(trip: Trip, t: Dict, w: CrossingWords): CrossingRow[] {
  const ck = checkpoints(trip, w);
  const label: Record<StageKind, string> = { dep: ck.dep, between: w.stageBetween, bridge: t[trip.crossing], arr: ck.arr };
  return trip.stages.map((s) => ({ kind: s.kind, label: label[s.kind], min: s.min }));
}

/** day and clock times, in Singapore time (Malaysia shares it) */
export function tripWhen(trip: Pick<Trip, 'start' | 'end'>, lang: Lang): { day: string; from: string; to: string } {
  const loc = LOCALE[lang];
  const clock = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });
  const day = new Date(trip.start).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' }).replace(',', '');
  return { day, from: clock(trip.start), to: clock(trip.end) };
}
