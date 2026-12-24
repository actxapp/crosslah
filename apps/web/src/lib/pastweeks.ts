// "Past weeks" on the hour chart (v1.6.0): what crosslah itself showed at the same hour on the same weekday 1, 2 and
// 3 weeks ago, from the hourly log the Worker keeps (history doc `past`: [epoch seconds of the hour, minutes]).
const HOUR = 3600_000, WEEK = 7 * 86_400_000;

/** For each of the 24 hours of the day starting at `dayStart` (epoch ms, SGT midnight): the minutes at that hour
 *  7, 14 … days before (whole minutes), null where the log has none. */
export function pastWeeks(past: [number, number][] | undefined, dayStart: number, weeks = 3): (number | null)[][] {
  const by = new Map((past ?? []).map(([s, m]) => [s * 1000, m]));
  return Array.from({ length: 24 }, (_, hr) => Array.from({ length: weeks }, (_, w) => {
    const m = by.get(dayStart - (w + 1) * WEEK + hr * HOUR);
    return m == null || !Number.isFinite(m) ? null : Math.round(m);
  }));
}

/** Lowest and highest of the weeks that have a time, and how many do; null when none. */
export function pastRange(cols: (number | null)[]): { lo: number; hi: number; n: number } | null {
  const v = cols.filter((x): x is number => x != null);
  return v.length ? { lo: Math.min(...v), hi: Math.max(...v), n: v.length } : null;
}
