// Where each hash sits in the app: its tab, its page, and the screen it reports in feedback.
import type { Screen } from '../views/Feedback';
import type { Crossing } from './types';

/** Pages reached from Settings: they keep the Settings tab lit and show a back link. */
export const SETTINGS_SUB = ['#/feedback', '#/how', '#/alerts', '#/privacy', '#/terms', '#/credits'];

/** The tabs left to right on the glass bar: Now sits in the middle. */
export const TAB_ORDER = ['#/plan', '#/map', '#/', '#/cameras', '#/settings'] as const;
export type Tab = (typeof TAB_ORDER)[number];

/** The tab a page sits under (its tab stays lit), or null for a page under none. */
export function litTab(h: string): Tab | null {
  if (h === '#/' || h === '') return '#/';
  if (h.startsWith('#/plan') || h === '#/trends') return '#/plan';
  if (h === '#/map' || h.startsWith('#/routes')) return '#/map';
  if (h === '#/cameras') return '#/cameras';
  if (h === '#/settings' || SETTINGS_SUB.includes(h)) return '#/settings';
  return null;
}

/** A hash's place left to right (0-4), or 5 for a page below a tab; page transitions slide by this order. */
export function tabIndex(h: string): number {
  if (h === '#/settings') return 4;
  const t = litTab(h);
  return t && !SETTINGS_SUB.includes(h) && !h.startsWith('#/routes/') ? TAB_ORDER.indexOf(t) : 5;
}

/** One key per page: switching Trip/Trends inside Plan is not a page change. */
export const pageKey = (h: string) => (h.startsWith('#/plan') || h === '#/trends' ? '#/plan' : h === '#/routes' ? '#/map' : h || '#/');

const MAIN: Screen[] = ['now', 'plan', 'map', 'cameras'];

/** "The screen I was on" for feedback: the last main tab seen. Settings and its pages never replace it, since
 *  Feedback is opened from there; null until a main tab is seen (then Feedback reports Settings). */
export function feedbackFrom(prev: Screen | null, h: string): Screen | null {
  const s: Screen = h === '#/' || h === '' ? 'now' : h.startsWith('#/plan') || h === '#/trends' ? 'plan'
    : h.startsWith('#/map') || h.startsWith('#/routes') ? 'map' : h === '#/cameras' ? 'cameras' : 'other';
  return MAIN.includes(s) ? s : prev;
}

/** One crossing across the app (v1.5): the one the visitor picked this visit, else Now's quickest for the mode. */
export function shownCrossing(picked: Crossing | null, quickest: Crossing): Crossing {
  return picked ?? quickest;
}

/** the crossing with fewer minutes; Causeway on a tie or with no data */
export const quickestCrossing = (causeway: number | null | undefined, secondLink: number | null | undefined): Crossing =>
  (secondLink ?? 1e9) < (causeway ?? 1e9) ? 'second_link' : 'causeway';

/** shown only from this many minutes saved */
export const SAVES_MIN = 5;
/** "Saves 9 min" (v1.6.0): the quicker crossing and by how much, from LTA-only times; null when either is missing or
 *  the gap is under SAVES_MIN minutes, or when the quicker time itself may be more (`open`, v2.2.0). */
export function savesMin(causeway: number | null | undefined, secondLink: number | null | undefined, open?: Partial<Record<Crossing, boolean>>): { c: Crossing; min: number } | null {
  if (causeway == null || secondLink == null) return null;
  const gap = Math.round(Math.abs(causeway - secondLink)), c = causeway < secondLink ? 'causeway' : 'second_link';
  return gap < SAVES_MIN || open?.[c] ? null : { c, min: gap };
}

/** savesMin as shown under the board: only while the board's own gap (which may include this visitor's TomTom) is
 *  within 2 min of it, so "Saves 9 min" never sits under cells 3 min apart. The number stays LTA-only. */
export function savesShown(lta: { c: Crossing; min: number } | null, boardGap: number | null): { c: Crossing; min: number } | null {
  return lta && boardGap != null && Math.abs(boardGap - lta.min) <= 2 ? lta : null;
}
