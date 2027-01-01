// The figures of the guide pages (v2.1.0): guides.json, made once an hour by build_guides() from answer_hourly, and the rules that
// turn a day of hours into what a sentence may say. Our own LTA-side estimates only: no TomTom, nothing from another site's maps.

export const TRIPS = ['causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg'] as const;
export type Trip = (typeof TRIPS)[number];
export const WAYS = ['car', 'moto', 'bus', 'walk'] as const;
export type Way = (typeof WAYS)[number];
export type Kind = 'work' | 'off';
/** usual minutes for the 24 hours of a Singapore day; null: too few days */
export type Hours = (number | null)[];
export type Guides = {
  /** epoch seconds when the latest estimate was made */
  at: number;
  /** first and last day counted, and how many of each kind */
  from: string; to: string; days: { work: number; off: number };
  now: Partial<Record<Trip, Partial<Record<Way, number>>>>;
  usual: Partial<Record<Trip, Partial<Record<Way, { work: Hours; off: Hours }>>>>;
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const minutes = (x: unknown) => (typeof x === 'number' && x >= 1 && x <= 600 ? Math.round(x) : null);
const day = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
const hours = (x: unknown): Hours | null => (Array.isArray(x) && x.length === 24 ? x.map(minutes) : null);

/** The file as it should be, without anything odd in it; null when it is not that file. */
export function readGuides(raw: unknown): Guides | null {
  if (!obj(raw) || typeof raw.at !== 'number' || !day(raw.from) || !day(raw.to) || !obj(raw.days) || !obj(raw.now) || !obj(raw.usual)) return null;
  const { work, off } = raw.days;
  if (typeof work !== 'number' || typeof off !== 'number') return null;
  const g: Guides = { at: raw.at, from: raw.from, to: raw.to, days: { work, off }, now: {}, usual: {} };
  for (const t of TRIPS) for (const w of WAYS) {
    const n = obj(raw.now[t]) ? minutes((raw.now[t] as Obj)[w]) : null;
    if (n !== null) (g.now[t] ??= {})[w] = n;
    const u = obj(raw.usual[t]) ? (raw.usual[t] as Obj)[w] : null;
    const h = obj(u) ? { work: hours(u.work), off: hours(u.off) } : null;
    if (h?.work && h.off) (g.usual[t] ??= {})[w] = { work: h.work, off: h.off };
  }
  return g;
}

/** an hour that takes this long or longer is slow */
export const limitOf = (w: Way): number => (w === 'moto' ? 50 : 60);

/** hours in a row; `to` is the hour it ends. All day is { from: 0, to: 0 } */
export type Run = { from: number; to: number };
export type Facts = {
  /** the slow hours to name, at most two runs; none when `around` stands in for them */
  slow: Run[]; around: number | null;
  peak: number; peakMin: number; namePeak: boolean;
  quick: Run; quickMin: number; quickMax: number;
};

/** Quick: within 1.4 times the quickest hour, and in the lowest quarter between it and the slowest. NEAR: the hours named as quickest hold one this close to it.
 *  EVEN: closer than this, no hour stands out. */
const QUICK = 1.4, LOW = 0.25, NEAR = 3, EVEN = 10, MIN_HOURS = 12;
const length = (r: Run) => (r.to - r.from + 24) % 24 || 24;

function runs(ok: boolean[]): Run[] {
  const stop = ok.indexOf(false);
  if (stop < 0) return [{ from: 0, to: 0 }];
  const out: Run[] = [];
  // starts after an hour that is not in any run, so one past midnight is not cut in two
  for (let i = 1, from = -1; i <= 24; i++) {
    const h = (stop + i) % 24;
    if (ok[h]) { if (from < 0) from = h; } else if (from >= 0) { out.push({ from, to: h }); from = -1; }
  }
  return out.sort((a, b) => a.from - b.from);
}
const longest = (r: Run[]) => [...r].sort((a, b) => length(b) - length(a));
const hoursOf = (r: Run) => Array.from({ length: length(r) }, (_, i) => (r.from + i) % 24);
const ALL_DAY: Run = { from: 0, to: 0 };

/** What may be said about these hours; null when fewer than 12 are known. */
export function factsOf(h: Hours, limit: number): Facts | null {
  const known = h.filter((v): v is number => v !== null);
  if (known.length < MIN_HOURS) return null;
  const peakMin = Math.max(...known), quickMin = Math.min(...known), spread = peakMin - quickMin, even = spread < EVEN, allSlow = quickMin >= limit;
  // the hours with the worst one, and the longest others. The worst hour alone, away from any others: only that one is named
  const slowRuns = longest(runs(h.map((v) => v !== null && v >= limit)).filter((r) => length(r) > 1)), worst = (r: Run) => hoursOf(r).find((i) => h[i] === peakMin);
  const top = slowRuns.find((r) => worst(r) !== undefined);
  const slow = allSlow ? [ALL_DAY] : even || !top ? [] : [top, ...slowRuns.filter((r) => r !== top).slice(0, 1)].sort((a, b) => a.from - b.from);
  const peak = top && !allSlow ? worst(top)! : h.indexOf(peakMin);
  const quickRuns = longest(runs(h.map((v) => v !== null && v <= Math.min(quickMin * QUICK, quickMin + spread * LOW) && (allSlow || v < limit))));
  const quick = even ? ALL_DAY : quickRuns.find((r) => hoursOf(r).some((i) => h[i]! <= quickMin + NEAR))!;
  const inQuick = hoursOf(quick).map((i) => h[i]).filter((v): v is number => v !== null);
  return {
    slow, around: slow.length ? null : peak, peak, peakMin, namePeak: slow.length === 1 && length(slow[0]) > 2,
    quick, quickMin: Math.min(...inQuick), quickMax: Math.max(...inQuick),
  };
}

/** closer than this is "about the same" */
const SAME = 5;
export function compare(second: number, causeway: number): { quicker: 'causeway' | 'second_link' | null; by: number } {
  const by = Math.abs(second - causeway);
  return { quicker: by < SAME ? null : second < causeway ? 'second_link' : 'causeway', by };
}
