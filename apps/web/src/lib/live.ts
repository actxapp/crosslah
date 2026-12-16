/** How old a camera frame is; "live" while under 10 minutes (LTA refreshes every 1–5 min). */
export function liveAge(at: string | null | undefined, now: number): { live: boolean; s: number; m: number } | null {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, Math.round((now - t) / 1000));
  return { live: s <= 600, s, m: Math.floor(s / 60) };
}
