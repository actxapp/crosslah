// Demand profile: SG local hour x direction, weekends, public holidays (data/network/holidays.json).
import { readFileSync } from 'node:fs';

const hol = JSON.parse(readFileSync(new URL('../../../data/network/holidays.json', import.meta.url), 'utf8')) as { public: { date: string }[] };
const holidays = new Set(hol.public.map((h) => h.date));

export function sgParts(ms: number) {
  const d = new Date(ms + 8 * 3600_000);
  return { hour: d.getUTCHours() + d.getUTCMinutes() / 60, dow: d.getUTCDay(), date: d.toISOString().slice(0, 10) };
}
const bump = (h: number, c: number, w: number) => Math.exp(-((h - c) ** 2) / (2 * w * w));

/** relative demand 0.05..~2.5 */
export function demand(ms: number, dir: 'sg_to_jb' | 'jb_to_sg'): number {
  const { hour, dow, date } = sgParts(ms);
  const weekend = dow === 0 || dow === 6;
  const night = hour < 4.5 ? 0.05 : 1;
  let d: number;
  if (dir === 'jb_to_sg') d = weekend ? 0.5 + 0.6 * bump(hour, 19, 2.5) : 0.25 + 1.8 * bump(hour, 6.2, 1.1) + 0.3 * bump(hour, 13, 3);
  else d = weekend ? 0.5 + 0.9 * bump(hour, 10, 2.5) + 0.4 * bump(hour, 16, 2) : 0.2 + 1.6 * bump(hour, 18.5, 1.4) + 0.2 * bump(hour, 12, 3);
  if (holidays.has(date)) d *= 1.5;
  if (dow === 5 && dir === 'sg_to_jb') d *= 1.25; // Friday evening exodus
  return Math.max(0.05, d * night);
}
