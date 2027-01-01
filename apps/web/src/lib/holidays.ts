// Holiday traffic: long weekends, school holidays on either side, and the evenings people leave and come back.
// Factors are on top of the usual week (which already has ordinary Friday and Sunday peaks). Calibration guesses.
import data from '../data/holidays.json';
import type { Direction } from './types';

const DAY = 86_400_000;
const sgDay = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekend = (d: string) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w === 0 || w === 6; };

type Block = [string, string];
/** Each public holiday grown over the weekend days around it: [first day off, last day off]. */
function phBlocks(days: string[]): Block[] {
  const ph = new Set(days), off = (d: string) => ph.has(d) || weekend(d), out: Block[] = [];
  for (const d of days) {
    let a = d, b = d;
    while (off(shift(a, -1))) a = shift(a, -1);
    while (off(shift(b, 1))) b = shift(b, 1);
    if (!out.some(([x, y]) => x === a && y === b)) out.push([a, b]);
  }
  return out;
}
const BLOCKS: Block[] = [...phBlocks(data.sg_ph), ...phBlocks(data.my_ph)];
const SCHOOL = [...data.sg_school, ...data.my_school] as Block[];
/** Every break with the day before it, worked out once: the factor is asked for each hour of a week (v1.7.0). */
const BREAKS = [...BLOCKS, ...SCHOOL].map(([a, b]) => ({ a, b, eve: shift(a, -1) }));

const PH = new Set([...data.sg_ph, ...data.my_ph]);
const SG_PH = new Set(data.sg_ph);
/** A public holiday in Singapore: its trains may run as on a Sunday (lib/onward.ts). */
export const sgHoliday = (t: number): boolean => SG_PH.has(sgDay(t));
/** The weekday whose usual pattern the Singapore day at `t` follows (0 = Sunday), the server's effective_dow(): a
 *  public holiday in Singapore or Johor runs like a Sunday, and Monday to Thursday before one like a Friday. On
 *  Christmas 2026 (a Friday) the plain weekday read the Friday-morning rush into Singapore. */
export function effectiveDow(t: number): number {
  const d = sgDay(t), dow = new Date(`${d}T00:00:00Z`).getUTCDay();
  if (PH.has(d)) return 0;
  if (PH.has(shift(d, 1)) && dow >= 1 && dow <= 4) return 5;
  return dow;
}

/** Holiday factor for a trip starting at epoch ms `t` (1 = ordinary day). */
export function holidayFactor(t: number, direction: Direction): number {
  const d = sgDay(t), hr = new Date(t + 8 * 3600_000).getUTCHours();
  let f = 1;
  for (const { a, b, eve } of BREAKS) {
    if (d >= a && d <= b) f = Math.max(f, 1.1);
    if (direction === 'sg_to_jb' && d === eve && hr >= 16) f = Math.max(f, 1.3);
    if (direction === 'sg_to_jb' && d === a && hr >= 6 && hr <= 12) f = Math.max(f, 1.25);
    if (direction === 'jb_to_sg' && d === b && hr >= 14) f = Math.max(f, 1.3);
  }
  return f;
}

/** The two rush windows holidayFactor lifts most: the evening before a break (leaving Singapore, from 4 pm SGT)
 *  and the break's last afternoon (coming back, from 2 pm SGT). */
export function holidayRush(t: number, direction: Direction): 'eve' | 'return' | null {
  const d = sgDay(t), hr = new Date(t + 8 * 3600_000).getUTCHours();
  for (const { b, eve } of BREAKS) {
    if (direction === 'sg_to_jb' && d === eve && hr >= 16) return 'eve';
    if (direction === 'jb_to_sg' && d === b && hr >= 14) return 'return';
  }
  return null;
}

/** holidayFactor for each hour of the Singapore day `offset` days after `now`. */
export function dayHoliday(now: number, offset: number, direction: Direction): (hr: number) => number {
  const start = Date.parse(`${sgDay(now + offset * DAY)}T00:00:00+08:00`);
  return (hr) => holidayFactor(start + hr * 3600_000, direction);
}

/** The next public-holiday break of 3 days or more (weekend included), starting after today and within 6 weeks. */
export function nextLongWeekend(now: number): { from: string; to: string; days: number } | null {
  const today = sgDay(now), limit = shift(today, 42);
  const next = BLOCKS.map(([a, b]) => ({ from: a, to: b, days: Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY) + 1 }))
    .filter((x) => x.days >= 3 && x.from > today && x.from <= limit)
    .sort((x, y) => x.from.localeCompare(y.from));
  return next[0] ?? null;
}
