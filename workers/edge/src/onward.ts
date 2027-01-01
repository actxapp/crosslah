// After the checkpoint (v1.9.0): what the live BAS.MY feed tells about the buses from JB Sentral and Larkin, and the
// timetable file the daily GitHub job makes. Positions of buses only, no personal data. Every two minutes:
//  - which routes were seen, and since when the feed has answered (so "not seen" is never said while the feed is down);
//  - since when a bus stands at the hub: the app matches it with the next departure and says Live;
//  - measured rides from the hub to each place, shown from the 8th on (the timetable's ride times are rough);
//  - when each bus came and left, to check that guess: a route says Live only when it has been right often enough.
// `m` holds the tracker's own notes; visitors get the file without them (shown).
import { nextRuns, type Notice, type OnwardDoc, type OnwardLive, type Way } from '../../../apps/web/src/lib/onward';
import places from '../../../data/onward/places.json';
import type { Vehicle } from './gtfsrt';

type At = [number, number];
type BusNote = { svc: string; lat: number; lng: number; ts: number; /** the hub it stands at, since when */ hub?: [string, number]; /** the hub it left, when, and the places it has reached since */ trip?: [string, number, string[]] };
/** the live file with the tracker's own notes */
export type LiveDoc = OnwardLive & {
  m: { bus: Record<string, BusNote>; /** way id -> [when, minutes] */ rides: Record<string, [number, number][]>; /** `hub:svc` -> [came, left] */ left: Record<string, [number, number][]> };
};

const HUB_M = 150, PLACE_M = 250, GAP = 600, FORGET = 1800, KEEP_S = 21 * 86400, KEEP_N = 24, MIN_RIDES = 8;
const hubs = Object.entries(places.hubs).map(([id, h]) => [id, h.at as At] as const);
const stops = new Map<string, [string, At][]>(); // route -> its places
for (const p of places.places) for (const [svc, at] of Object.entries(('at' in p ? p.at : undefined) ?? {})) stops.set(svc, [...(stops.get(svc) ?? []), [p.id, at as At]]);
export const wayId = (svc: string, place: string, hub: string) => `${svc}-${place}${hub === 'jbs' ? '' : `@${hub}`}`;
const svcOf = (route = '') => route.replace(/CWLMYJB$/, '');
const xy = ([lat, lng]: At, o: At): At => [(lng - o[1]) * 111_280, (lat - o[0]) * 110_574];
const metres = (a: At, b: At) => Math.hypot(...xy(a, b));
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** how near the straight way from a to b comes to `to`, and how far along (0–1) */
function pass(a: At, b: At, to: At): [number, number] {
  const [ax, ay] = xy(a, to), [bx, by] = xy(b, to), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const u = l ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l)) : 1;
  return [Math.hypot(ax + u * dx, ay + u * dy), u];
}

/** The live file after one more read of the feed; `now` in seconds. A read with no fresh position leaves it as it is. */
export function track(prev: LiveDoc | null, vehicles: Vehicle[], now: number): LiveDoc {
  const d: LiveDoc = structuredClone(prev) ?? { at: '', jb: { at: 0, up: 0 }, seen: {}, hub: {}, ride: {}, notice: null, m: { bus: {}, rides: {}, left: {} } };
  d.at = new Date(now * 1000).toISOString();
  const fresh = vehicles.filter((v) => v.ts && now - v.ts <= GAP && v.ts - now < GAP);
  if (!fresh.length) return d;
  const newest = Math.max(...fresh.map((v) => v.ts!));
  d.jb = { at: Math.max(newest, d.jb.at), up: d.jb.up && newest - d.jb.at <= GAP ? d.jb.up : newest };
  const { bus, rides, left } = d.m;
  for (const [id, b] of Object.entries(bus)) if (now - b.ts > FORGET) delete bus[id];
  const add = <T>(o: Record<string, [number, T][]>, k: string, row: [number, T]) => { o[k] = [...(o[k] ?? []), row].filter((r) => row[0] - r[0] < KEEP_S).slice(-KEEP_N); };
  for (const v of fresh) {
    const svc = svcOf(v.route), ts = v.ts!;
    if (!v.id || !stops.has(svc)) continue;
    d.seen[svc] = Math.max(ts, d.seen[svc] ?? 0);
    const was = bus[v.id]?.svc === svc ? bus[v.id] : undefined;
    if (was && ts <= was.ts) continue; // the same position again
    const at: At = [v.lat, v.lng], b: BusNote = { svc, lat: v.lat, lng: v.lng, ts, trip: was?.trip };
    const here = hubs.find(([, h]) => metres(at, h) <= HUB_M)?.[0];
    if (here) { b.hub = was?.hub?.[0] === here ? was.hub : [here, ts]; delete b.trip; }
    else if (was?.hub) {
      const gone = Math.round((was.ts + ts) / 2); // somewhere between the two reads
      add(left, `${was.hub[0]}:${svc}`, [was.hub[1], gone]);
      b.trip = [was.hub[0], gone, []];
    }
    if (b.trip) for (const [place, stop] of stops.get(svc)!) {
      if (b.trip[2].includes(place)) continue;
      const [near, u] = was && ts - was.ts <= 300 ? pass([was.lat, was.lng], at, stop) : [metres(at, stop), 1];
      if (near > PLACE_M) continue;
      const min = ((was ? was.ts + u * (ts - was.ts) : ts) - b.trip[1]) / 60;
      b.trip = [b.trip[0], b.trip[1], [...b.trip[2], place]];
      if (min >= 3 && min <= 240) add(rides, wayId(svc, place, b.trip[0]), [ts, Math.round(min * 10) / 10]);
    }
    bus[v.id] = b;
  }
  d.hub = {};
  for (const b of Object.values(bus)) if (b.hub && now - b.ts <= GAP) (d.hub[`${b.hub[0]}:${b.svc}`] ??= []).push(b.hub[1]);
  for (const s of Object.values(d.hub)) s.sort((a, b) => a - b);
  d.ride = Object.fromEntries(Object.entries(rides).filter(([, r]) => r.length >= MIN_RIDES).map(([k, r]) => [k, Math.round(middle(r.map((x) => x[1])))]));
  return d;
}

/** Which routes may say Live: a standing bus leaves with the first departure after it came (2 minutes late still counts),
 *  and for at least 10 of them at least 8 in 10 left within 3 minutes of it. */
export function liveOk(ways: Way[], left: Record<string, [number, number][]>): string[] {
  return Object.entries(left).filter(([key, list]) => {
    const [hub, svc] = key.split(':');
    const way = ways.filter((w) => w.hub === hub && w.svc === svc).sort((a, b) => b.out.length - a.out.length)[0];
    if (!way || list.length < 10) return false;
    const right = list.filter(([came, gone]) => {
      const due = nextRuns(way.out, (came - 120) * 1000, 1)[0];
      return due && Math.abs(due.leave / 1000 - gone) <= 180;
    });
    return right.length >= list.length * 0.8;
  }).map(([key]) => key).sort();
}

/** The owner's notice while it runs (written by the admin dashboard as trip-notice.json), or null. */
export function noticeNow(raw: unknown, now: number): Notice | null {
  const n = raw as Notice | null, text = (x: unknown, max: number) => typeof x === 'string' && x.length > 0 && x.length <= max;
  if (!n || !text(n.id, 60) || !text(n.text, 200) || !['off', 'slow'].includes(n.kind) || !Array.isArray(n.svc) || !n.svc.every((s) => text(s, 8))) return null;
  if (n.url != null && !(text(n.url, 300) && n.url.startsWith('https://'))) return null;
  if (n.place != null && !text(n.place, 20)) return null;
  return Date.parse(n.until) > now && Date.parse(n.at) <= now + 60_000 ? { id: n.id, text: n.text, url: n.url ?? null, kind: n.kind, svc: n.svc, place: n.place ?? null, at: n.at, until: n.until } : null;
}

/** What visitors get of onward-live.json: everything but the tracker's notes. */
export function shown(body: string): string {
  const { m: _, ...d } = JSON.parse(body) as LiveDoc;
  return JSON.stringify(d);
}

/** onward.json after a look at GitHub's copy (null: not read): off, the newest good one, or null to leave things as they are.
 *  A new file without Singapore's part (the job lost its old copy, and has no LTA key) keeps the part we had. */
export function nextDoc(on: boolean, got: unknown, old: OnwardDoc | null, live: string[]): OnwardDoc | null {
  if (!on) return { v: 1, off: true, feeds: {}, ways: [] };
  const good = (d: unknown): d is OnwardDoc => { const x = d as OnwardDoc | null; return x?.v === 1 && !x.off && !!x.feeds && typeof x.feeds === 'object' && Array.isArray(x.ways) && x.ways.length > 0 && x.ways.every((w) => Array.isArray(w?.out) && Array.isArray(w.back)); };
  const was = good(old) ? old : null, doc = good(got) ? { ...got, feeds: { ...got.feeds } } : was;
  if (doc && was && doc !== was) {
    if (!doc.mrt && was.mrt) { doc.mrt = was.mrt; doc.feeds.mrt = was.feeds.mrt; }
    if (!doc.sgbus && was.sgbus) { doc.sgbus = was.sgbus; doc.bay = was.bay; doc.feeds.sgbus = was.feeds.sgbus; }
  }
  return doc && { ...doc, live_ok: live };
}
