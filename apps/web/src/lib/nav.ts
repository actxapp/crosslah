// Where each hash sits in the app: its tab, its page, and the screen it reports in feedback.
import type { Screen } from '../views/Feedback';

/** Pages reached from Settings: they keep the Settings tab lit and show a back link. */
export const SETTINGS_SUB = ['#/feedback', '#/how', '#/alerts', '#/privacy', '#/terms', '#/credits'];

/** Which tab a hash belongs to (0-4), or 5 for a page below a tab; page transitions slide by this order. */
export function tabIndex(h: string): number {
  if (h === '#/' || h === '') return 0;
  if (h.startsWith('#/plan') || h === '#/trends') return 1;
  if (h === '#/map' || h === '#/routes') return 2;
  if (h === '#/cameras') return 3;
  if (h === '#/settings') return 4;
  return 5;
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
