// What Plan works out (v1.7.0): the usual pattern per kind of day, the next 3 hours, and the sentences on the cards.
// The Worker runs the same forecast once an hour and keeps it, so it can be checked against what came (answers.ts).
import { busCrossing } from './bus';
import { SAVES_MIN } from './nav';
import { dayHoliday, effectiveDow } from './holidays';
import { KINDS, dayKind, type DayKind } from './daykind';
import { modeHourly, whenEases, type Series } from './forecast';
import { wxAt, wxRainMm } from './weather';
import { modeLevel, type Level } from './levels';
import { easable } from './smooth';
import type { AdvisoriesDoc, Crossing, Direction, HistoryDoc, KindCell, Leg, Mode, RoadLevel, UsualCell } from './types';
import type { RoadPart } from './roads';

const HOUR = 3600_000, DAY = 24 * HOUR;
/** Plan's charts run from 5 am to midnight */
export const FIRST_HR = 5;
export const AHEAD = 3;

/** Epoch ms of the Singapore midnight that starts the day `offset` days after `now`. */
export const sgMidnight = (now: number, offset = 0) => Math.floor((now + 8 * HOUR) / DAY) * DAY - 8 * HOUR + offset * DAY;

/** What is known ahead for each hour of the day `offset` days from now: holidays, and showers forecast by NEA for the
 *  next 2 hours (live rain already counts for the current hour). */
export function hourAdj(c: Crossing, offset: number, direction: Direction, now: number, weather: AdvisoriesDoc['weather']) {
  const hol = dayHoliday(now, offset, direction), sgNow = new Date(now + 8 * HOUR).getUTCHours(), day0 = sgMidnight(now, offset);
  return (hr: number) => {
    const w = offset === 0 && hr > sgNow ? wxAt(weather, c, day0 + hr * HOUR + HOUR / 2) : null;
    return { holiday: hol(hr), rainMm: w?.src === 'sg' ? wxRainMm(w.kind) : 0 };
  };
}

/** The usual week with crosslah's own hourly times for that kind of day, once it has 3 days of the hour: n days count
 *  as much as n in n + 3. The usual week rests on bus passengers' queues; the log is this way of travelling itself. */
export function blendUsual(s: Series, own: UsualCell[] | undefined, kind: DayKind): Series {
  const k = KINDS.indexOf(kind);
  const by = new Map((own ?? []).filter((x) => x[0] === k && x[3] >= 3).map((x) => [x[1], x] as const));
  if (!by.size) return s;
  return s.map((m, hr) => {
    const o = by.get(hr);
    if (!o) return m;
    const w = m == null ? 1 : o[3] / (o[3] + 3);
    return (m ?? 0) * (1 - w) + o[2] * w;
  });
}

type Src = { h: HistoryDoc | null | undefined; c: Crossing; direction: Direction; mode: Mode; now: number; weather: AdvisoriesDoc['weather'];
  /** the bus minutes outside the queues (Answer.bus); needed for the bus only */
  bus: { between: number; outside: number } | null | undefined };

/** The usual minutes for each hour of the day `offset` days from now; `only` as in driveHourly. */
export function usualDay(x: Src, offset: number, only?: (hr: number) => boolean): Series {
  const t = x.now + offset * DAY;
  const base = modeHourly(x.mode, x.h, effectiveDow(t), x.c, x.direction, x.bus, hourAdj(x.c, offset, x.direction, x.now, x.weather), only);
  // the bus and walk have nothing to blend into where the trip does not exist (walking over the Second Link)
  return blendUsual(base, x.mode === 'walk' && x.c !== 'causeway' ? undefined : x.h?.usual_kinds?.[x.mode], dayKind(t));
}

/** The share of the gap between now and the usual that is left k hours on. Car and motorbike: checked on 3 days of road
 *  readings (25-27 Dec 2026), a 6-hour fade was 15 to 20% closer than 2 hours for the next 3 hours; past 4 hours nothing
 *  beat the usual, so it goes quickly. Bus and walk keep the 2 hours they had: nothing was measured for them. */
export function fade(mode: Mode, k: number): number {
  if (mode === 'bus' || mode === 'walk') return Math.exp(-k / 2);
  return k <= AHEAD ? Math.exp(-k / 6) : k === 4 ? 0.4 : k === 5 ? 0.2 : 0;
}

/** Usual for that hour plus what is left of the gap, never outside the span from the time now to that usual. */
function ahead(live: number, usualNow: number, usual: number, w: number): number {
  return Math.min(Math.max(live, usual), Math.max(Math.min(live, usual), usual + (live - usualNow) * w));
}

/** The next 3 hours. `usual(k)` is the usual k hours from now (0 = now), past midnight too. */
export function forecastAhead(usual: (k: number) => number | null, live: number | null, mode: Mode): { k: number; m: number | null }[] {
  const u0 = usual(0);
  return Array.from({ length: AHEAD }, (_, i) => {
    const k = i + 1, u = usual(k);
    return { k, m: u == null || live == null || u0 == null ? u : ahead(live, u0, u, fade(mode, k)) };
  });
}

/** usual(k) for forecastAhead from today's and tomorrow's hours. */
export const acrossMidnight = (today: Series, tomorrow: Series, hour: number) => (k: number): number | null => (hour + k < 24 ? today : tomorrow)[(hour + k) % 24] ?? null;

/** Today's chart: the hours before now as usual, now live, then the same forecast as the table, ending on the usual. */
export function pullDay(usual: Series, hour: number, live: number | null, mode: Mode): Series {
  const u0 = usual[hour];
  if (live == null || u0 == null) return usual;
  return usual.map((u, h) => (u == null || h < hour ? u : h === hour ? live : ahead(live, u0, u, fade(mode, h - hour))));
}

/** How far a forecast may be out, each side, 1, 2 and 3 hours ahead: a first setting, to be corrected from the log. */
const OUT = [0.17, 0.21, 0.26];
export function forecastRange(m: number, k: number): [number, number] {
  const d = Math.max(2, m * OUT[Math.min(k, OUT.length) - 1]!);
  return [Math.max(1, Math.round(m - d)), Math.round(m + d)];
}

/** The time Plan may call "now": car and motorbike work out some number even from nothing, and the copy saved on an earlier
 *  visit is hours old. Null: the usual times, and the card says so. */
export const liveTime = (mode: Mode, m: number | null, usualWeek: boolean, snapshot: { generated_at?: string } | null | undefined, now: number) =>
  ((usualWeek || mode === 'bus' || mode === 'walk') && easable(snapshot, now) ? m : null);

export type Side = { now: number | null; ahead: { k: number; m: number | null; r: [number, number] | null }[] };
export type Advice = {
  /** the quicker crossing now, by the board's own rule; null without a time for both */
  now: Crossing | 'same' | null;
  /** `until` and `from`: hours from now */
  later: { k: 'close' } | { k: 'stays'; c: Crossing; until: number } | { k: 'from'; c: Crossing; from: number } | null;
  /** per hour ahead, the crossing to call quicker: only when the two ranges do not overlap */
  quick: (Crossing | null)[];
};
export function advice(cw: Side, sl: Side | null): Advice {
  const quick = cw.ahead.map((a, i): Crossing | null => {
    const b = sl?.ahead[i];
    if (!a.r || !b?.r) return null;
    return a.r[1] < b.r[0] ? 'causeway' : b.r[1] < a.r[0] ? 'second_link' : null;
  });
  if (!sl) return { now: null, later: null, quick };
  const now = cw.now == null || sl.now == null ? null : Math.abs(cw.now - sl.now) < SAVES_MIN ? 'same' : cw.now < sl.now ? 'causeway' : 'second_link';
  const first = quick.findIndex((x) => x != null);
  let later: Advice['later'] = null;
  if (first < 0) later = now === 'causeway' || now === 'second_link' ? { k: 'close' } : null;
  else if (first === 0 && quick[0] === now) {
    let until = 1;
    while (quick[until] === now) until++;
    later = { k: 'stays', c: now as Crossing, until };
  } else if (quick[first] !== now) later = { k: 'from', c: quick[first]!, from: first + 1 };
  // the one that is quicker now, clear again after an unclear hour: the sentence already names it, the table shows the hours
  return { now, later, quick };
}

/** When it eases today on the quicker of the crossings, or that waiting changes little in the next 3 hours. */
export function easing(days: Series[], hour: number): { hr: number } | 'flat' | null {
  const best = Array.from({ length: 24 }, (_, h) => { const v = days.flatMap((s) => (s[h] == null ? [] : [s[h]!])); return v.length ? Math.min(...v) : null; });
  const m = best[hour];
  if (m == null) return null;
  const e = whenEases(best, hour, m);
  if (e) return { hr: e.hr };
  const next = best.slice(hour + 1, hour + 1 + AHEAD);
  return next.length === AHEAD && next.every((x) => x != null && Math.abs(x - m) <= Math.max(5, m * 0.1)) ? 'flat' : null;
}

/** The slowest and quickest hour of a day, from 5 am. */
export function dayExtremes(s: Series): { slow: { hr: number; m: number }; quick: { hr: number; m: number } } | null {
  let slow: { hr: number; m: number } | null = null, quick: { hr: number; m: number } | null = null;
  for (let hr = FIRST_HR; hr < 24; hr++) {
    const m = s[hr];
    if (m == null) continue;
    if (!slow || m > slow.m) slow = { hr, m };
    if (!quick || m < quick.m) quick = { hr, m };
  }
  return slow && quick ? { slow, quick } : null;
}

/** The same for the crossings together; 'flat' when the slowest hour is under a fifth above the quickest. */
export function dayAdvice(days: Series[]): { slow: number; quick: number } | 'flat' | null {
  const have = days.filter((s) => s.some((x) => x != null));
  const e = have.length ? dayExtremes(Array.from({ length: 24 }, (_, h) => (have.some((s) => s[h] == null) ? null : have.reduce((a, s) => a + s[h]!, 0) / have.length))) : null;
  if (!e) return null;
  return e.slow.m < e.quick.m * 1.2 ? 'flat' : { slow: e.slow.hr, quick: e.quick.hr };
}

const COL: Record<RoadPart, 2 | 3 | 4> = { 1: 2, 3: 3, 4: 4 };
export const kindCells = (cells: KindCell[] | null | undefined, kind: DayKind) => (cells ?? []).filter((x) => KINDS[x[0]] === kind);
export const partLevel = (x: KindCell | undefined, p: RoadPart): RoadLevel | null => x?.[COL[p]] ?? null;

/** v1.8.0: the usual queue in km by hour of a kind of day, the stretches added up and rounded to 0.1 (under 0.2: none, as in
 *  roads.ts); an hour is null when one of them has too few days. Null: no lengths at all (the server's switch is off). */
export function usualKm(cells: KindCell[] | null | undefined, kind: DayKind, parts: readonly RoadPart[]): Series | null {
  const AT = { 1: 6, 3: 7, 4: 8 } as const, by = new Map(kindCells(cells, kind).map((x) => [x[1], x]));
  const s = Array.from({ length: 24 }, (_, h): number | null => {
    const km = parts.map((p) => by.get(h)?.[AT[p]] ?? null);
    if (!km.length || km.some((x) => x == null)) return null;
    const sum = Math.round(km.reduce<number>((a, b) => a + b!, 0) * 10) / 10;
    return sum < 0.2 ? 0 : sum;
  });
  return s.some((x) => x != null) ? s : null;
}
/** The hour with the longest usual queue, from 5 am; 'none': no queue at any hour; null: an hour is not known yet, and it
 *  could be the longest. */
export function longestKm(s: Series): { hr: number; km: number } | 'none' | null {
  let best: { hr: number; km: number } | null = null;
  for (let hr = FIRST_HR; hr < 24; hr++) { const km = s[hr]; if (km == null) return null; if (!best || km > best.km) best = { hr, km }; }
  return best && best.km === 0 ? 'none' : best;
}

/** One sentence for a kind of day: the part that is Slow or worse for most hours, and its longest such stretch (`to` is
 *  the hour it ends). 'light': slowing at most; 'clear': nothing at all; null: no hours kept. */
export function queueSpan(cells: KindCell[] | null | undefined, kind: DayKind, parts: readonly RoadPart[]): { part: RoadPart; from: number; to: number } | 'clear' | 'light' | null {
  const mine = kindCells(cells, kind);
  const by = new Map(mine.map((x) => [x[1], x]));
  let any = false, top = 0, best: { part: RoadPart; from: number; to: number; n: number; sum: number } | null = null;
  for (const part of parts) {
    let n = 0, sum = 0, from = 0, to = 0, start: number | null = null;
    for (let h = FIRST_HR; h <= 24; h++) {
      const l = h < 24 ? partLevel(by.get(h), part) : null;
      if (l != null) { any = true; top = Math.max(top, l); }
      if (l != null && l >= 2) { n++; sum += l; start ??= h; }
      else if (start != null) { if (h - start > to - from) [from, to] = [start, h]; start = null; }
    }
    if (n && (!best || n > best.n || (n === best.n && sum > best.sum))) best = { part, from, to, n, sum };
  }
  if (best) return { part: best.part, from: best.from, to: best.to };
  return any ? (top > 0 ? 'light' : 'clear') : null;
}

/** The slowest part at one hour of a kind of day (ties to the later part); 'clear' when none is slowing. */
export function kindRoad(cells: KindCell[] | null | undefined, kind: DayKind, hour: number, parts: readonly RoadPart[]): { part: RoadPart; level: RoadLevel } | 'clear' | null {
  const x = kindCells(cells, kind).find((c) => c[1] === hour);
  let best: { part: RoadPart; level: RoadLevel } | null = null;
  for (const part of parts) { const level = partLevel(x, part); if (level != null && (!best || level >= best.level)) best = { part, level }; }
  return best ? (best.level === 0 ? 'clear' : best) : null;
}

/** The last 7 days of the hourly log, newest first, from the day before `today0` (Singapore midnight) back to the oldest
 *  one kept; null until 3 of them have 20 hours or more. */
export function fullDays(pts: [number, number][] | undefined, today0: number): { start: number; s: Series }[] | null {
  const by = new Map((pts ?? []).map(([e, m]) => [e * 1000, m]));
  const days = Array.from({ length: 7 }, (_, i) => { const start = today0 - (i + 1) * DAY; return { start, s: Array.from({ length: 24 }, (_, h): number | null => by.get(start + h * HOUR) ?? null) }; });
  const hours = (d: { s: Series }) => d.s.filter((x) => x != null).length;
  if (days.filter((d) => hours(d) >= 20).length < 3) return null;
  while (days.length && !hours(days[days.length - 1]!)) days.pop();
  return days;
}

/** The bus minutes outside the checkpoint queues, from a journey's own legs: known also while no bus runs, when the
 *  server still sends each part (journey.ts usualTotal). */
export function busOutside(legs: Leg[], mins: number[] | null | undefined): { between: number; outside: number } | null {
  if (!mins?.length) return null;
  const p = busCrossing(legs, mins), m = p.first + p.bridge + p.second, sum = (f: (l: Leg) => boolean) => legs.reduce((a, l, i) => a + (f(l) ? mins[i] ?? 0 : 0), 0);
  return m > 0 ? { between: m - sum((l) => l.t === 'ciq'), outside: sum(() => true) - m } : null;
}

/** The colour of `m` minutes against the quietest hour. The bus is rated on its whole trip, as on the board: `outside`, the
 *  bus minutes beyond the two checkpoints, is added back to both. */
export function dayLevel(mode: Mode, m: number | null | undefined, quiet: number, outside = 0): Level {
  const out = mode === 'bus' ? outside : 0;
  return m == null || !(quiet > 0) || !Number.isFinite(quiet) ? 0 : modeLevel(mode, (m + out) / (quiet + out));
}

/** Next to the live time, whose colour comes from the board: fewer minutes never look worse than now, more never better. */
export function besideNow(level: Level, m: number | null, now: number | null, nowLevel: Level): Level {
  if (!level || !nowLevel || m == null || now == null) return level;
  return m === now ? nowLevel : m < now ? (Math.min(level, nowLevel) as Level) : (Math.max(level, nowLevel) as Level);
}

/** A part's level through the day as stretches: [level, from, to (exclusive)], for a screen reader. */
export function runs(cells: KindCell[], part: RoadPart): [RoadLevel, number, number][] {
  const out: [RoadLevel, number, number][] = [];
  for (const x of cells) {
    const l = partLevel(x, part), last = out[out.length - 1];
    if (l == null || x[1] < FIRST_HR) continue;
    if (last && last[0] === l && last[2] === x[1]) last[2]++;
    else out.push([l, x[1], x[1] + 1]);
  }
  return out;
}
