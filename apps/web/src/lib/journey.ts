import type { JourneyLive } from './types';

/** For a route that is not running now (or peak-only off peak) the server leaves the total blank but still works out
 *  each part from the timetable and the usual week: their sum is the usual time when the route runs. */
export function usualTotal(j: JourneyLive | undefined): number | null {
  if (!j || j[0] != null || !j[3]?.length) return null;
  const sum = j[3].reduce((a, x) => a + (x ?? 0), 0);
  return sum > 0 ? Math.round(sum) : null;
}
