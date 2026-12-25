// v1.6.8: the share sheet's choices, kept pure so they are tested.
import type { LiveTrip, Trip } from '../tracker/trip';

export type SheetMode = 'times' | 'trip';
/** What the sheet was opened for: today's times, or a crossing (the one under way, the last one, or one from the list). */
export interface SharePick { mode: SheetMode; trip?: Trip }

const RECENT_MS = 6 * 3600_000;

/** "My crossing" is offered while a crossing is timed, for 6 hours after the last one ended, or for a crossing picked. */
export function sheetModes(live: LiveTrip | null, last: Trip | null, now: number, picked?: Trip): SheetMode[] {
  return live || picked || (last && now - last.end < RECENT_MS) ? ['times', 'trip'] : ['times'];
}

/** A picture made ahead is shared only when it was made for exactly what the sheet shows now. */
export function madeFor(made: { key: string } | null, key: string): boolean {
  return !!made && made.key === key;
}

export type SheetStatus = 'making' | 'ready' | 'none';
/** What the Share button can do: wait while the painters load or the picture is made; share the picture made for
 *  what is on screen (`key`); or say no picture can be made: nothing to picture (no live times), or making it failed. */
export function sheetStatus(libReady: boolean, key: string | null, made: { key: string } | null, failed: string | null): SheetStatus {
  if (!libReady) return 'making';
  if (key == null || failed === key) return 'none';
  return madeFor(made, key) ? 'ready' : 'making';
}
