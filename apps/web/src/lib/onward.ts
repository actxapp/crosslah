// After the checkpoint (v1.9.0): the next bus or train, both ways. Timetables come from onward.json, made twice a day by
// tools/timetables.mjs from the official files; the Worker uses the same code to check its live guesses (workers/edge/src/onward.ts).
// A run's times are minutes of its service day, so 24:15 is a quarter past midnight of the day after.
import type { BusStages } from './bus';
import { sgHoliday } from './holidays';
import type { JourneyOption, NextBus } from './types';

export type FeedId = 'jb' | 'ktm' | 'mrt' | 'sgbus';
export type Run = { from: string; until: string; /** bit 0 = Sunday */ days: number; skip?: string[]; add?: string[]; /** leave, arrive */ t: [number, number][] };
export type Way = { /** 'J30-kulai'; from Larkin 'J16-tebrau@larkin' */ id: string; feed: 'jb' | 'ktm'; svc: string; hub: 'jbs' | 'larkin'; place: string; out: Run[]; back: Run[] };
export type Feed = { from: string; until: string | null; changed: string | null; checked: string; etag: string | null; /** why the newest file was not taken */ problem?: string };
/** station: [its codes 'NS9/TE2', name]; to each station: [usual minutes with the wait, last start on a workday, Saturday, Sunday or holiday (-1 none), lines] */
export type Mrt = { stations: [string, string][]; from: Record<string, ([number, number, number, number, string] | null)[]> };
export type OnwardDoc = {
  v: 1; off?: true; built?: string; feeds: Partial<Record<FeedId, Feed>>; alerts_feed?: boolean; ways: Way[]; mrt?: Mrt;
  /** bus service from the bay after Woodlands immigration -> [MRT station, minutes] */
  sgbus?: Record<string, [string, number][]>;
  /** LTA's first and last bus of each service at that bay: workday, Saturday, Sunday (minutes of the service day, -1 none) */
  bay?: Record<string, [number, number][]>;
  /** `hub:svc` whose live guess has been right often enough */
  live_ok?: string[];
  /** set by the app (inDate): the MRT timetable or the Woodlands buses are too old to use */
  sgOld?: true;
};
/** The owner's note on trouble, with its own end time. `svc`: SS, ETS, J30 or '*' */
export type Notice = { id: string; text: string; url: string | null; kind: 'off' | 'slow'; svc: string[]; place: string | null; at: string; until: string };
/** onward-live.json (workers/edge/src/onward.ts) */
export type OnwardLive = {
  at: string;
  /** newest bus position, and since when the feed has answered without a gap over 10 minutes (s; 0 never) */
  jb: { at: number; up: number };
  /** route -> last seen (s) */
  seen: Record<string, number>;
  /** `hub:svc` -> since when each bus there stands (s) */
  hub: Record<string, number[]>;
  /** way id -> minutes, the middle of the measured rides */
  ride: Record<string, number>;
  notice: Notice | null;
};
export type Trouble = { kind: 'off' | 'slow' | 'unseen' | 'old'; by: 'owner' | 'lta' | 'met' | 'bus' | 'file'; text?: string; text_ms?: string; url?: string | null; until?: number; /** an MRT line */ line?: string; /** whose timetable is old */ feed?: Way['feed'] };
export type Ride = { leave: number; arrive: number; /** service day */ day: string };

const MIN = 60_000, DAY = 86_400_000, SGT = 8 * 3600_000, /** the night belongs to the day before until 4 am */ NEW_DAY = 4 * 3600_000;
/** the service day `n` days after the one that holds `t`, as YYYYMMDD, and the moment it starts */
const day = (t: number, n = 0) => {
  const start = Math.floor((t + SGT) / DAY) * DAY + n * DAY;
  return { id: new Date(start).toISOString().slice(0, 10).replace(/-/g, ''), dow: new Date(start).getUTCDay(), start: start - SGT };
};
const runsOn = (r: Run, d: { id: string; dow: number }) => !r.skip?.includes(d.id) && (!!r.add?.includes(d.id) || (r.from <= d.id && d.id <= r.until && (r.days >> d.dow & 1) === 1));
const ridesOn = (runs: Run[], d: ReturnType<typeof day>): Ride[] =>
  runs.filter((r) => runsOn(r, d)).flatMap((r) => r.t.map(([a, b]) => ({ leave: d.start + a * MIN, arrive: d.start + b * MIN, day: d.id })));

/** The next `n` rides leaving at or after `from`, within a week; yesterday's service day counts for the ones past midnight. */
export function nextRuns(runs: Run[], from: number, n: number): Ride[] {
  const out: Ride[] = [];
  for (let d = -1; d <= 7; d++) {
    const today = day(from, d);
    if (out.length >= n && out[n - 1].leave < today.start) break;
    out.push(...ridesOn(runs, today).filter((r) => r.leave >= from));
    out.sort((a, b) => a.leave - b.leave);
  }
  return out.slice(0, n);
}

/** the last ride of the service day `d` days after the one that holds `now` */
const lastOn = (runs: Run[], now: number, d: number): Ride | undefined => ridesOn(runs, day(now, d)).sort((a, b) => b.leave - a.leave)[0];
/** Past its end, or not checked for 3 days (MRT and LTA's buses: 45 days). Exact times are not shown then. */
export function feedState(id: FeedId, f: Feed | undefined, now: number): 'ok' | 'old' {
  if (!f || (f.until && day(now).id > f.until)) return 'old';
  return now - Date.parse(f.checked) > (id === 'mrt' || id === 'sgbus' ? 45 : 3) * DAY ? 'old' : 'ok';
}

/** Without Singapore's parts that are too old: no last train and no bus is planned from them. The station names stay. */
export function inDate(doc: OnwardDoc, now: number): OnwardDoc {
  const old = (id: FeedId) => feedState(id, doc.feeds[id], now) === 'old', mrt = old('mrt'), bus = old('sgbus');
  return mrt || bus ? { ...doc, ...(mrt && doc.mrt ? { mrt: { ...doc.mrt, from: {} } } : {}), ...(bus ? { sgbus: {} } : {}), sgOld: true } : doc;
}
/** Is a bus of a route on the road then, by its first and last bus ('05:20', '00:30')? Not known: not ruled out. */
export function runsAt(hours: [string, string] | undefined, t: number): boolean {
  if (!hours) return true;
  const [first, last] = hours, tod = new Date(t + SGT).toISOString().slice(11, 16);
  return first <= last ? first <= tod && tod <= last : tod >= first || tod <= last;
}
/** The minutes of each part when the checkpoints take `extra` longer (or shorter) than now: it goes to them and the wait
 *  between them, which never shrink below 40%. */
function legMins(option: JourneyOption, mins: (number | null)[], extra: number): number[] {
  const first = option.legs.findIndex((l) => l.t === 'ciq'), last = option.legs.map((l) => l.t).lastIndexOf('ciq');
  const queue = option.legs.map((l, i) => l.t === 'ciq' || (l.t === 'wait' && i > first && i < last));
  const sum = mins.reduce<number>((a, m, i) => a + (queue[i] ? m ?? 0 : 0), 0), by = sum > 0 ? Math.max(0.4, (sum + extra) / sum) : 1;
  return option.legs.map((_, i) => (mins[i] ?? 0) * (queue[i] ? by : 1));
}
/** Does every bus of a trip still run when you first get on it, after the wait? Two routes are two buses in a row, not a
 *  choice. At the very first stop it is enough to be there before the last one. `extra` as for busBase. */
export function tripRuns(option: JourneyOption, mins: (number | null)[], hours: (route: string) => [string, string] | undefined, start: number, extra = 0): boolean {
  let at = start;
  const met = new Set<string>(), took = legMins(option, mins, extra);
  return option.legs.every((l, i) => {
    const there = at;
    at += took[i]! * MIN;
    if (l.t !== 'wait' || met.has(l.route)) return true;
    met.add(l.route);
    return runsAt(hours(l.route), at) || (i === 0 && runsAt(hours(l.route), there));
  });
}

/** Are there buses at `start` that do not run now? Nobody knows their minutes yet. `now`: minutes of each trip, null = not running. */
export const startsLater = (options: JourneyOption[], now: Record<string, number | null | undefined>, hours: (route: string) => [string, string] | undefined, start: number): boolean =>
  options.some((o) => now[o.id] == null && o.routes.every((r) => runsAt(hours(r), start)));

// ---------- what to take next ----------
/** the walk from the JB checkpoint to JB Sentral's buses and trains, and the time to get on board */
export const WALK_HUB = 6, BOARD = 2;
/** buses are late and early: the app says "about" for everything but a train's own times */
export const isTrain = (svc: string) => svc === 'SS' || svc === 'ETS';
/** the live bus feed answered in the last 10 minutes */
export const feedUp = (live: OnwardLive | null | undefined, now: number) => !!live && now / 1000 - live.jb.at <= 600;

export type Go = {
  way: Way; state: 'ok' | 'old';
  /** null when the timetable is too old to show times */
  ride: Ride | null; next: Ride | null; arrive: number | null; min: number | null;
  live: boolean; ticket: boolean;
  /** nothing more goes tonight: it leaves hours from then, on the next day's timetable */
  later: boolean; trouble: Trouble | null;
};
type TroubleOf = (way: Way, ride: Ride | null) => Trouble | null;

function goOf(doc: OnwardDoc, live: OnwardLive | null | undefined, way: Way, ready: number, now: number, troubleOf?: TroubleOf): Go | null {
  const ticket = way.svc === 'ETS', none = { ride: null, next: null, arrive: null, min: null, live: false, later: false };
  const feed = doc.feeds[way.feed], old = (): Go => ({ way, state: 'old', ticket, ...none, trouble: troubleOf?.(way, null) ?? null });
  if (feedState(way.feed, feed, now) === 'old') return old();
  const [ride, next = null] = nextRuns(way.out, ready + BOARD * MIN, 2);
  if (!ride) return feed?.until && feed.until <= day(ready, 7).id ? old() : null; // the file ends first: nobody knows the next one yet
  const min = live?.ride[way.id] ?? Math.round((ride.arrive - ride.leave) / MIN), key = `${way.hub}:${way.svc}`;
  // a bus that stands there leaves with the first departure after it came (2 minutes late still counts); one parked for the
  // night says nothing about a departure hours later
  const there = feedUp(live, now) && ride.leave - now <= 30 * MIN && doc.live_ok?.includes(key) ? live!.hub[key] ?? [] : [];
  return { way, state: 'ok', ride, next, arrive: ride.leave + min * MIN, min, ticket, later: ride.leave - ready >= 3 * 3600_000 && day(ride.leave - NEW_DAY).id !== day(ready - NEW_DAY).id,
    live: there.some((came) => nextRuns(way.out, (came - BOARD * 60) * 1000, 1)[0]?.leave === ride.leave), trouble: troubleOf?.(way, ride) ?? null };
}
/** not running, not seen or without times: below the others */
export const low = (g: Go) => (g.trouble?.kind === 'off' ? 3 : g.state === 'old' ? 2 : g.trouble?.kind === 'unseen' ? 1 : 0);
/** Soonest there first. A train that needs a ticket is never first while something else goes. */
function rank(list: Go[]): Go[] {
  const s = [...list].sort((a, b) => low(a) - low(b) || (a.arrive ?? 0) - (b.arrive ?? 0));
  const i = s.findIndex((g) => !g.ticket && low(g) === 0);
  return s[0]?.ticket && i > 0 ? [s[i]!, ...s.filter((_, j) => j !== i)] : s;
}

/** The last way back from a place without a ticket, for someone who gets there at `arrive` (it may have left before); never
 *  one that is not running then. */
export function lastBack(doc: OnwardDoc, place: string, arrive: number, now: number, troubleOf?: TroubleOf): { way: Way; ride: Ride } | null {
  const ways = doc.ways.filter((w) => w.hub === 'jbs' && w.place === place && w.svc !== 'ETS' && feedState(w.feed, doc.feeds[w.feed], now) === 'ok');
  // all of them on the same night: after midnight, last night's as long as one of those still goes
  for (const d of [-1, 0]) {
    const last = ways.flatMap((way) => { const ride = lastOn(way.back, arrive, d); return ride && troubleOf?.(way, ride)?.kind !== 'off' ? [{ way, ride }] : []; })
      .sort((a, b) => b.ride.leave - a.ride.leave)[0];
    if (last && (d === 0 || last.ride.leave >= arrive)) return last;
  }
  return null;
}

/** The ways on from JB Sentral to a place for someone who can be there at `ready`, best first. */
export const goOn = (doc: OnwardDoc, live: OnwardLive | null | undefined, place: string, ready: number, now: number, troubleOf?: TroubleOf): Go[] =>
  rank(doc.ways.filter((w) => w.hub === 'jbs' && w.place === place).flatMap((w) => goOf(doc, live, w, ready, now, troubleOf) ?? []));

/** Everything leaving a hub, a row per bus or train, soonest first, with the places it serves in order. */
export function boardRows(doc: OnwardDoc, live: OnwardLive | null | undefined, hub: Way['hub'], now: number, troubleOf?: TroubleOf): { svc: string; places: string[]; go: Go }[] {
  const by = new Map<string, Go[]>();
  for (const w of doc.ways) if (w.hub === hub) { const g = goOf(doc, live, w, now, now, troubleOf); if (g) by.set(w.svc, [...(by.get(w.svc) ?? []), g]); }
  const ride = (w: Way) => { const t = w.out[0]?.t[0]; return t ? t[1] - t[0] : 0; };
  return [...by].map(([svc, gs]) => {
    gs.sort((a, b) => ride(a.way) - ride(b.way));
    return { svc, places: gs.map((g) => g.way.place), go: gs.find((g) => low(g) === 0) ?? gs[0]! };
  }).sort((a, b) => low(a.go) - low(b.go) || (a.go.ride?.leave ?? 0) - (b.go.ride?.leave ?? 0));
}

/** How many buses of a route the timetable had on the road in the last hour, both directions. */
export function dueLastHour(ways: Way[], now: number): number {
  const w = [...ways].sort((a, b) => Math.max(...b.out.flatMap((r) => r.t.map(([x, y]) => y - x)), 0) - Math.max(...a.out.flatMap((r) => r.t.map(([x, y]) => y - x)), 0))[0];
  if (!w) return 0;
  // from half a day back, so yesterday's late ones count after midnight; a bus that has just left may not be on the feed yet
  const on = (runs: Run[]) => nextRuns(runs, now - 5 * 3600_000, 400).filter((r) => r.leave <= now - 5 * MIN && r.arrive >= now - 60 * MIN).length;
  return on(w.out) + on(w.back);
}

// ---------- the whole trip ----------
/** bus: to the checkpoint; over: on foot; ride: the bus after the last checkpoint; go: the bus or train from JB Sentral */
export type Step = { k: 'bus' | 'ciq' | 'bridge' | 'over' | 'ride' | 'walk' | 'go' | 'mrt' | 'end'; at: number; min: number; wait?: number; z?: string; spare?: number; svc?: string; entry?: string; lines?: string };
type Part = Omit<Step, 'at'>;
export type Base = { id: string; routes: string[]; option?: JourneyOption; steps: Part[]; min: number };
export type Plan = { id: string; routes: string[]; base: Base; go: Go | null; home: HomeGo | null; steps: Step[]; arrive: number | null; total: number | null };
/** one bus (or the walk) all the way */
export const noChange = (p: Plan) => !p.go && !p.home?.mrt && p.base.routes.length < 2 && (!p.home || p.base.routes.includes(p.home.svc));

/** One bus over the border as steps, from its minutes now. `extra`: how much longer (or shorter) the checkpoints are
 *  expected to take later (legMins). */
export function busBase(option: JourneyOption, mins: (number | null)[] | undefined, extra = 0): Base | null {
  if (!mins?.length || mins.length !== option.legs.length) return null;
  const first = option.legs.findIndex((l) => l.t === 'ciq'), last = option.legs.map((l) => l.t).lastIndexOf('ciq');
  const took = legMins(option, mins, extra), steps: Part[] = [], walk = first === 1 && option.legs[0]!.t === 'walk'; // from JB city: on foot to the checkpoint
  option.legs.forEach((l, i) => {
    const m = took[i]!, k = l.t === 'ciq' ? 'ciq' : i < first ? (walk ? 'walk' : 'bus') : i < last ? 'bridge' : 'ride';
    let s = steps.at(-1);
    if (!s || k === 'ciq' || s.k !== k) steps.push(s = { k, min: 0, ...(l.t === 'ciq' ? { z: l.z } : {}), ...(k === 'bus' ? { z: option.board } : k === 'walk' ? { z: (option.legs[1] as { z: string }).z } : k === 'ride' ? { z: option.alight } : {}) });
    s.min += m;
    if (l.t === 'wait') s.wait = (s.wait ?? 0) + m;
  });
  return whole({ id: option.id, routes: option.routes, option, steps, min: 0 });
}
/** whole minutes for each step that still add up to the whole */
function whole(b: Base): Base {
  let sum = 0;
  const steps = b.steps.map((s) => { const a = Math.round(sum); sum += s.min; return { ...s, min: Math.round(sum) - a, ...(s.wait != null ? { wait: Math.round(s.wait) } : {}) }; });
  return { ...b, steps, min: Math.round(sum) };
}
/** Walking across, from one checkpoint to the other. `extra` as for a bus. */
export function walkBase(p: BusStages, dir: JourneyOption['dir'] = 'sg_to_jb', extra = 0): Base {
  const [a, b] = dir === 'sg_to_jb' ? ['sg_woodlands_dep', 'my_bsi_arr'] : ['my_bsi_dep', 'sg_woodlands_arr'];
  const sum = p.first + p.second, by = sum > 0 ? Math.max(0.4, (sum + extra) / sum) : 1;
  return whole({ id: 'walk', routes: [], steps: [{ k: 'ciq', z: a, min: p.first * by }, { k: 'over', min: p.bridge }, { k: 'ciq', z: b, min: p.second * by }], min: 0 });
}
const timed = (parts: Part[], start: number): { steps: Step[]; at: number } => {
  let at = start;
  return { steps: parts.map((s) => { const x = { ...s, at }; at += s.min * MIN; return x; }), at };
};
const quickest = (bases: Base[]) => [...bases].sort((a, b) => a.min - b.min)[0];

/** From here to a place in JB: the quickest way over, then each bus or train on from JB Sentral; `direct` are the buses that
 *  go there by themselves. Best first. */
export function planOut(i: { doc: OnwardDoc; live: OnwardLive | null | undefined; bases: Base[]; direct?: Base[]; place: string; start: number; now: number; troubleOf?: TroubleOf }): Plan[] {
  const out: Plan[] = (i.direct ?? []).map((base) => {
    const { steps, at } = timed(base.steps, i.start);
    return { id: base.id, routes: base.routes, base, go: null, home: null, steps: [...steps, { k: 'end', at, min: 0 }], arrive: at, total: base.min };
  });
  const base = quickest(i.bases);
  if (base) {
    const { steps, at } = timed(base.steps, i.start), ready = at + WALK_HUB * MIN;
    for (const go of goOn(i.doc, i.live, i.place, ready, i.now, i.troubleOf)) {
      if (low(go) === 3) { out.push({ id: `${base.id}+${go.way.id}`, routes: base.routes, base, go, home: null, arrive: null, total: null, steps: [] }); continue; }
      const walk: Step = { k: 'walk', at, min: WALK_HUB, ...(go.ride ? { spare: Math.round((go.ride.leave - ready) / MIN) } : {}) };
      out.push({ id: `${base.id}+${go.way.id}`, routes: base.routes, base, go, home: null, arrive: go.arrive, total: go.arrive == null ? null : Math.round((go.arrive - i.start) / MIN),
        steps: [...steps, walk, ...(go.ride ? [{ k: 'go', at: go.ride.leave, min: go.min!, svc: go.way.svc }, { k: 'end', at: go.arrive!, min: 0 }] as Step[] : [])] });
    }
  }
  const bad = (p: Plan) => (p.go ? low(p.go) : 0);
  out.sort((a, b) => bad(a) - bad(b) || (a.arrive ?? 0) - (b.arrive ?? 0));
  const f = out.findIndex((p) => !p.go?.ticket && !bad(p));
  return out[0]?.go?.ticket && f > 0 ? [out[f]!, ...out.filter((_, j) => j !== f)] : out;
}

// ---------- home in Singapore ----------
/** the station next to where a bus from JB ends */
export const ALIGHT: Record<string, string> = { st_kranji_mrt: 'NS7', st_marsiling: 'NS8', st_woodlands_int: 'NS9', st_yishun_int: 'NS13', st_newton: 'NS21', st_queen_st: 'EW12', st_jth_int: 'NS1' };
/** from the bus stop to the platform */
const PLATFORM = 3;
const FIRST_TRAIN = 5.5 * 60;
export const stationIndex = (mrt: Mrt | undefined, code: string) => mrt?.stations.findIndex((s) => s[0].split('/').includes(code)) ?? -1;

/** The MRT from an entry station at `t`: usual minutes with the wait, the last start that still gets there, and whether it has
 *  gone. On a public holiday the earlier of the holiday's and the weekday's last train, as nobody says which one runs. */
export function lastMrt(mrt: Mrt | undefined, entry: string, station: string, t: number): { min: number; last: number | null; gone: boolean; lines: string } | null {
  const row = mrt?.from[entry]?.[stationIndex(mrt, station)];
  if (!row) return null;
  const d = day(t - NEW_DAY), noon = d.start + 12 * 3600_000, dow = d.dow, [min, work, sat, sun, lines] = row;
  const had = (dow === 0 ? [sun] : sgHoliday(noon) ? [dow === 6 ? sat : work, sun] : dow === 6 ? [sat] : [work]).filter((x) => x >= 0);
  const last = had.length ? d.start + Math.min(...had) * MIN : null;
  return { min, last, lines, gone: last == null || t > last || t < d.start + FIRST_TRAIN * MIN };
}

export type HomeGo = { svc: string; entry: string; leave: number; load: NextBus[1] | null; live: boolean; ride: number; mrt: number; lines: string; last: number | null; arrive: number };
/** Is a bus due at the bay then, by LTA's first and last one there? Not known: no. */
function atBay(hours: [number, number][] | undefined, t: number): boolean {
  const d = day(t - NEW_DAY), min = (t - d.start) / MIN;
  const [first, last] = hours?.[d.dow === 0 || sgHoliday(d.start + 12 * 3600_000) ? 2 : d.dow === 6 ? 1 : 0] ?? [-1, -1];
  return first >= 0 && first <= min && min <= last;
}
/** From the bay after Woodlands immigration to the home station: each bus there, then the train. `bays`: LTA's live arrivals
 *  at the bay; further ahead the usual wait, between the first and the last bus there. Nothing after the last train. */
export function planHome(i: { doc: OnwardDoc; station: string; bays: Record<string, NextBus[]> | null | undefined; waits: Record<string, number>; ready: number; now: number }): HomeGo[] {
  const out: HomeGo[] = [], soon = i.ready - i.now < 30 * MIN;
  for (const [svc, stops] of Object.entries(i.doc.sgbus ?? {})) {
    const listed = i.bays?.[svc], bus = listed?.find((b) => b[0] * 1000 >= i.ready + BOARD * MIN);
    // LTA lists the next three buses: a service with none is not coming soon; with all of them gone by then, the usual wait
    if (!bus && ((soon && i.bays && !listed?.length) || i.waits[svc] == null)) continue;
    const leave = bus ? bus[0] * 1000 : i.ready + i.waits[svc]! * MIN;
    if (!bus && !atBay(i.doc.bay?.[svc], leave)) continue;
    const ways = stops.flatMap(([entry, ride]): HomeGo[] => {
      const off = leave + ride * MIN, x = { svc, entry, leave, load: bus?.[1] ?? null, live: bus?.[2] === 1, ride };
      if (stationIndex(i.doc.mrt, entry) === stationIndex(i.doc.mrt, i.station)) return [{ ...x, mrt: 0, lines: '', last: null, arrive: off }];
      const m = lastMrt(i.doc.mrt, entry, i.station, off + PLATFORM * MIN);
      return m && !m.gone ? [{ ...x, mrt: m.min + PLATFORM, lines: m.lines, last: m.last, arrive: off + (PLATFORM + m.min) * MIN }] : [];
    });
    const best = ways.sort((a, b) => a.arrive - b.arrive)[0];
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.arrive - b.arrive);
}

/** From JB to the home station: the quickest way over, then each bus from the bay; and the buses that end at another station.
 *  Best first. */
export function planBack(i: { doc: OnwardDoc; station: string; bases: Base[]; bays: Record<string, NextBus[]> | null | undefined; waits: Record<string, number>; start: number; now: number }): Plan[] {
  const over = (b: Base): Base => { const steps = b.steps.slice(0, b.steps.map((s) => s.k).lastIndexOf('ciq') + 1); return { ...b, steps, min: steps.reduce((a, s) => a + s.min, 0) }; };
  const out: Plan[] = [], base = quickest(i.bases.map(over)), done = (p: Omit<Plan, 'total'>): Plan => ({ ...p, total: Math.round((p.arrive! - i.start) / MIN) });
  const mrt = (at: number, h: { mrt: number; lines: string; entry: string }): Step[] => (h.mrt ? [{ k: 'mrt', at, min: h.mrt, lines: h.lines, entry: h.entry }] : []);
  if (base) {
    const { steps, at } = timed(base.steps, i.start);
    for (const h of planHome({ ...i, ready: at })) {
      const wait = Math.round((h.leave - at) / MIN), off = h.leave + h.ride * MIN;
      out.push(done({ id: `home+${h.svc}`, routes: [h.svc], base, go: null, home: h, arrive: h.arrive,
        steps: [...steps, { k: 'ride', at, min: wait + h.ride, wait, svc: h.svc, entry: h.entry }, ...mrt(off, h), { k: 'end', at: h.arrive, min: 0 }] }));
    }
  }
  for (const b of i.bases) {
    const entry = ALIGHT[b.option?.alight ?? ''];
    if (!entry || b.routes.some((r) => i.doc.sgbus?.[r]?.some(([e]) => e === entry))) continue;
    const { steps, at } = timed(b.steps, i.start), near = stationIndex(i.doc.mrt, entry) === stationIndex(i.doc.mrt, i.station);
    const m = near ? null : lastMrt(i.doc.mrt, entry, i.station, at + PLATFORM * MIN);
    if (!near && (!m || m.gone)) continue;
    const h: HomeGo = { svc: b.routes[0] ?? '', entry, leave: at, load: null, live: false, ride: 0, mrt: m ? m.min + PLATFORM : 0, lines: m?.lines ?? '', last: m?.last ?? null, arrive: at + (m ? m.min + PLATFORM : 0) * MIN };
    out.push(done({ id: b.id, routes: b.routes, base: b, go: null, home: h, arrive: h.arrive, steps: [...steps, ...mrt(at, h), { k: 'end', at: h.arrive, min: 0 }] }));
  }
  return out.sort((a, b) => a.arrive! - b.arrive!);
}
