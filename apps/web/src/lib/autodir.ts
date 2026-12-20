// The direction pill follows the side of the border the phone is on (lib/side.ts), but a hand-picked direction holds
// for 3 hours, and nothing changes halfway through a crossing or when the phone isn't sure.
import type { Side } from './side';
import type { Direction } from './types';

export const MANUAL_HOLD_MS = 3 * 3600_000;

type AutoIn = { side: Side | null; current: Direction; manualAt: number; now: number; tripOpen: boolean; inZone: boolean; enabled: boolean };

export function autoDirection(i: AutoIn): Direction | null {
  if (!i.enabled || !i.side || i.tripOpen || i.inZone) return null;
  if (i.now - i.manualAt < MANUAL_HOLD_MS) return null; // also holds when the clock went back
  const want: Direction = i.side === 'sg' ? 'sg_to_jb' : 'jb_to_sg';
  return want === i.current ? null : want;
}

/** the phone is sure of its side and the pill already shows that way: the direction counts as chosen */
export function autoKnown(i: AutoIn): boolean {
  return !!i.enabled && !!i.side && !i.tripOpen && !i.inZone && (i.side === 'sg' ? 'sg_to_jb' : 'jb_to_sg') === i.current;
}

/** Home shows the crossing card: the latest kept crossing ended in the last 6 hours and was not closed */
export function cardDue(raw: string | null, seen: string | null, now: number): boolean {
  try {
    const a = JSON.parse(raw ?? '[]') as { id?: string; end?: number }[];
    const last = Array.isArray(a) ? a[a.length - 1] : null;
    return !!last && Number.isFinite(last.end) && now - (last.end as number) < 6 * 3600_000 && JSON.stringify(last.id) !== seen;
  } catch {
    return false;
  }
}

/** a checkpoint's arrival and departure halls share one outline: this close to one, the side says nothing */
const NEAR_CHECKPOINT_M = 700;

/**
 * One position, only if crosslah may already use location: never prompts. Every failure is "not sure", and so is
 * a position within 700 m of a checkpoint or bridge (`avoid`, [lat, lng]): in the arrival queue the phone is
 * already on the far side, but the person is still crossing.
 */
export async function sideFromPermission(avoid: [number, number][] = []): Promise<Side | null> {
  try {
    const perms = navigator.permissions;
    if (!perms?.query || !navigator.geolocation) return null;
    const st = await perms.query({ name: 'geolocation' as PermissionName });
    if (st.state !== 'granted') return null;
    const pos = await new Promise<GeolocationPosition>((ok, no) =>
      navigator.geolocation.getCurrentPosition(ok, no, { maximumAge: 600_000, timeout: 10_000, enableHighAccuracy: false }));
    const { sideOf, nearAny } = await import('./side');
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;
    return nearAny(lat, lng, avoid, NEAR_CHECKPOINT_M + Math.min(accuracy, 300)) ? null : sideOf(lat, lng, accuracy);
  } catch {
    return null;
  }
}
