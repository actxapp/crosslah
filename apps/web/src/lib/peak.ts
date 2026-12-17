// The usual worst stretch of the week, for one line of plain words ("Usually worst: Fri 18:00–21:00").

/** week[dow][hour] = usual minutes. The worst hour, widened to the hours next to it within 85% of it; null when the
 *  week is flat or empty. `to` is the hour the stretch ends (exclusive). */
export function worstWindow(week: (number | null)[][]): { dow: number; from: number; to: number } | null {
  let best: { dow: number; hr: number; m: number } | null = null, low = Infinity;
  week.forEach((day, dow) => day.forEach((m, hr) => {
    if (m == null || !Number.isFinite(m)) return;
    low = Math.min(low, m);
    if (!best || m > best.m) best = { dow, hr, m };
  }));
  const b = best as { dow: number; hr: number; m: number } | null;
  if (!b || !(b.m > low * 1.2)) return null;
  const near = (hr: number) => (week[b.dow][hr] ?? -1) >= b.m * 0.85;
  let from = b.hr, to = b.hr + 1;
  while (from > 0 && near(from - 1)) from--;
  while (to < 24 && near(to)) to++;
  return { dow: b.dow, from, to };
}
