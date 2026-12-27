// The four kinds of day at the border (v1.7.0): is the day off, and is the next day off? The evening a break starts and
// the evening it ends jam in opposite directions, so "weekend" is not one pattern. The server's day_kinds() is the same
// rule (supabase/migrations/20270104090000_plan_tab.sql).
import data from '../data/holidays.json';

/** in the server's order: the history file names a kind by its place in this list */
export const KINDS = ['work', 'eve', 'off', 'last'] as const;
export type DayKind = (typeof KINDS)[number];

/** days of a kind needed before its pattern is shown */
export const KIND_DAYS = 3;

const DAY = 86_400_000;
export const sgDay = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const PH = new Set([...data.sg_ph, ...data.my_ph]);
const SCHOOL = [...data.sg_school, ...data.my_school] as [string, string][];
/** a weekend day, or a public holiday in Singapore or Johor */
const isOff = (d: string) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w === 0 || w === 6 || PH.has(d); };
const kindOf = (d: string): DayKind => (isOff(d) ? (isOff(shift(d, 1)) ? 'off' : 'last') : isOff(shift(d, 1)) ? 'eve' : 'work');

/** The kind of the Singapore day at epoch ms `t`. */
export const dayKind = (t: number): DayKind => kindOf(sgDay(t));

/** What to write under a date, only when it is not what its weekday says: a public holiday, the day before one, or the
 *  last day of a break that holds one. */
export function dayTag(t: number): 'holiday' | 'eve' | 'last' | null {
  const d = sgDay(t);
  if (PH.has(d)) return 'holiday';
  if (!isOff(d)) return PH.has(shift(d, 1)) ? 'eve' : null;
  if (kindOf(d) !== 'last') return null;
  for (let x = shift(d, -1); isOff(x); x = shift(x, -1)) if (PH.has(x)) return 'last';
  return null;
}

/** The date a kind's pattern first shows, with `have` days kept up to yesterday: the day after the last one it needs. */
export function readyOn(kind: DayKind, now: number, have: number): string | null {
  let need = KIND_DAYS - have;
  if (need <= 0) return null;
  for (let d = sgDay(now), i = 0; i < 120; i++, d = shift(d, 1)) if (kindOf(d) === kind && --need === 0) return shift(d, 1);
  return null;
}

/** Whether every day from `from` to `to` is in a Singapore or Johor school holiday. */
export function schoolOnly(from: string, to: string): boolean {
  for (let d = from; d <= to; d = shift(d, 1)) if (!SCHOOL.some(([a, b]) => d >= a && d <= b)) return false;
  return true;
}

/** The kind of day Trip was showing when its link to Trends was tapped; Trends takes it once and shows that kind. */
export const kindLink: { kind: DayKind | null } = { kind: null };
