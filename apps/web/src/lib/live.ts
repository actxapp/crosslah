import type { Dict } from './i18n';
import type { JourneyLive } from './types';
/** How old a camera frame is; "live" while under 10 minutes (LTA refreshes every 1–5 min). */
export function liveAge(at: string | null | undefined, now: number): { live: boolean; s: number; m: number } | null {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, Math.round((now - t) / 1000));
  return { live: s <= 600, s, m: Math.floor(s / 60) };
}

/** Signals that only describe the day, not a reading of the road or queue right now. */
const NOT_A_READING = new Set(['holiday', 'rain']);
/** True when at least one live reading (road, queue, cameras, reports…) shaped the time: holiday or rain alone is not "Live". */
export const isLive = (live: readonly string[]): boolean => live.some((k) => !NOT_A_READING.has(k));
/** Sources that shape the time but are not named on screen (v1.6.6: the road readings; visitors see minutes only). */
const UNNAMED = new Set(['flow']);
/** The live sources to list for visitors, by name. */
export const shownLive = (live: readonly string[]): string[] => live.filter((k) => !UNNAMED.has(k));

const SRC: Record<string, string> = { l: 'live', h: 'history', t: 'timetable', d: 'default', e: 'estimate', r: 'road', b: 'benchmark' };
const CONF: Record<string, string> = { h: 'high', m: 'medium', l: 'low' };
/** A journey card's source line: confidence, then how many reports or "Estimate" when there are none, then the sources. */
export function confText(live: JourneyLive, t: Dict): string {
  const srcs = [...new Set(live[4])].map((s) => t.src[SRC[s]] ?? s).join(', ');
  return `${t.conf[CONF[live[1]]]} · ${live[2] > 0 ? `${live[2]} ${t.reports}` : t.estimate} · ${srcs}`;
}
