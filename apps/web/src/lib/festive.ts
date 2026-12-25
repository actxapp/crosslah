// v1.6.8: the festive share picture, by the calendar. Each festival shows from some days before its main day to some
// days after (people share as the day comes near, and on the days after); on other days there is no festive look.
import data from '../data/festivals.json';

export type FestId = 'cny' | 'raya' | 'deepavali' | 'christmas' | 'newyear' | 'sg_national' | 'merdeka';
export interface Festival { id: FestId; date: string; short?: boolean }

/** [days before, days after] the main day. Hari Raya Haji (short) is quieter: 3 before, 1 after. */
export const FEST_WINDOWS: Record<FestId, [number, number]> = {
  cny: [7, 3], raya: [7, 3], deepavali: [3, 1], christmas: [3, 1], newyear: [1, 0], sg_national: [3, 1], merdeka: [3, 1],
};
const SHORT: [number, number] = [3, 1];
export const FEST_LIST = data.list as Festival[];

const DAY = 86_400_000;
const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY;

/** The festival whose window holds this Singapore day; when two overlap, the nearer main day wins. */
export function festiveFor(now: number, list: Festival[] = FEST_LIST): FestId | null {
  const today = Math.floor((now + 8 * 3600_000) / DAY);
  let best: { id: FestId; gap: number } | null = null;
  for (const f of list) {
    const [before, after] = f.short ? SHORT : FEST_WINDOWS[f.id];
    const gap = today - dayNo(f.date);
    if (gap < -before || gap > after) continue;
    if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { id: f.id, gap };
  }
  return best?.id ?? null;
}
