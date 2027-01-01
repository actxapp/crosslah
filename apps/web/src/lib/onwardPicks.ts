// What the phone remembers for "after you cross" (v1.9.0) and which places to offer. Nothing here is ever sent.
import doc from '../../../../data/onward/places.json';
import { stationIndex, type OnwardDoc } from './onward';
import type { Lang } from './i18n';
import type { Direction, JourneyOption, Route } from './types';
import type { Trip } from '../tracker/trip';

type Name = Record<Lang, string>;
export type Place = { id: string; name: Name; short?: Name; /** the area of a bus that goes there from Singapore itself */ area?: string };
export const PLACES = doc.places as unknown as Place[];
export const HUBS = doc.hubs as unknown as Record<'jbs' | 'larkin', { at: [number, number]; name: Name }>;
export const placeOf = (id: string) => PLACES.find((p) => p.id === id);

/** saved on the phone: the place in JB, the home station, a tap on "I'm through" and the crossing whose card was closed */
export const PICK = { place: 'bp.onward.place', home: 'bp.onward.home', tap: 'bp.onward.through', closed: 'bp.onward.closed' } as const;

/** The places with a bus or train from JB Sentral, or a bus from the area the trip starts in. */
export const jbPlaces = (d: OnwardDoc, options: JourneyOption[], from: string): string[] =>
  PLACES.filter((p) => d.ways.some((w) => w.hub === 'jbs' && w.place === p.id) || (p.area && options.some((o) => o.dir === 'sg_to_jb' && o.from === from && o.to === p.area))).map((p) => p.id);

const FIRST = 7;
/** The first few, always with the picked one; `more`: how many are left out. */
export function placeChips(ids: string[], picked: string | null): { chips: string[]; more: number } {
  if (ids.length <= FIRST + 1) return { chips: ids, more: 0 };
  const first = ids.slice(0, FIRST);
  return { chips: picked == null || first.includes(picked) || !ids.includes(picked) ? first : [...first.slice(0, -1), picked], more: ids.length - FIRST };
}
/** a saved place that still exists, else the first one */
export const pickIn = (saved: unknown, ids: string[]): string | null => ids.find((x) => x === saved) ?? ids[0] ?? null;
export const stationIn = (d: OnwardDoc, saved: unknown): string | null => (typeof saved === 'string' && stationIndex(d.mrt, saved) >= 0 ? saved : null);

// ---------- "You're through" on Now ----------
export const THROUGH_MS = 90 * 60_000;
export type Through = { dir: Direction; at: number; by: 'trip' | 'tap' };
const mark = (x: unknown, now: number): { dir: Direction; at: number } | null => {
  const m = x as { dir?: unknown; at?: unknown } | null;
  return m && typeof m === 'object' && (m.dir === 'sg_to_jb' || m.dir === 'jb_to_sg') && typeof m.at === 'number' && m.at <= now + 60_000 ? { dir: m.dir, at: m.at } : null;
};
/** The crossing just finished over the Causeway: a shared one that ended, or a tap on "I'm through"; the newer one, for 90
 *  minutes. Once closed it stays away for that crossing, until the person taps again. */
export function throughNow(i: { tap: unknown; trips: Trip[]; closed: unknown; now: number }): Through | null {
  const last = i.trips.at(-1), tap = mark(i.tap, i.now), closed = mark(i.closed, i.now);
  const trip = last && i.now - last.end <= THROUGH_MS ? last : null;
  const t: Through | null = tap && (!trip || tap.at > trip.end) ? { ...tap, by: 'tap' } : trip?.crossing === 'causeway' ? { dir: trip.dir, at: trip.end, by: 'trip' } : null;
  if (!t || i.now - t.at > THROUGH_MS) return null;
  if (closed?.dir === t.dir && (t.by === 'tap' ? t.at <= closed.at : t.at - closed.at < THROUGH_MS)) return null;
  return t;
}
export const closeThrough = (t: Through, now: number) => ({ dir: t.dir, at: now });

// ---------- times ----------
const sgDay = (t: number) => Math.floor((t + 8 * 3600_000) / 86_400_000);
/** "6:05 am" is enough within today and shortly past midnight; else say which day */
export const whenOf = (t: number, now: number): 'time' | 'tomorrow' | 'day' =>
  sgDay(t) === sgDay(now) || t - now < 3 * 3600_000 ? 'time' : sgDay(t) - sgDay(now) === 1 ? 'tomorrow' : 'day';
/** half the time between buses outside the peaks, for a bus too far ahead to be listed by LTA */
export const usualWaits = (routes: Route[], svcs: string[]): Record<string, number> =>
  Object.fromEntries(routes.filter((r) => svcs.includes(r.id)).map((r) => [r.id, Math.ceil(r.hw[1] / 2)]));
