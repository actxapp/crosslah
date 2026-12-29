import { describe, expect, it } from 'vitest';
import { advice, besideNow, blendUsual, busOutside, dayLevel, easing, runs, dayExtremes, fade, forecastAhead, forecastRange, fullDays, kindRoad, liveTime, usualKm, longestKm, pullDay, queueSpan, dayAdvice } from './planday';
import type { KindCell } from './types';

const flat = (m: number) => Array(24).fill(m) as number[];

describe('fade: how much of the gap between now and the usual is still there', () => {
  it('car and motorbike hold for the first 3 hours, then go quickly', () => {
    expect(fade('car', 0)).toBe(1);
    expect(fade('car', 1)).toBeCloseTo(Math.exp(-1 / 6), 6);
    expect(fade('moto', 3)).toBeCloseTo(Math.exp(-0.5), 6);
    expect(fade('car', 4)).toBeLessThan(fade('car', 3));
    expect(fade('car', 6)).toBe(0);
  });
  it('bus and walk keep the 2 hours they had', () => {
    expect(fade('bus', 2)).toBeCloseTo(Math.exp(-1), 6);
    expect(fade('walk', 1)).toBeCloseTo(Math.exp(-0.5), 6);
  });
});

describe('forecastAhead', () => {
  it('starts from the time now and moves towards the usual', () => {
    const f = forecastAhead(() => 40, 80, 'car');
    expect(f.map((x) => x.k)).toEqual([1, 2, 3]);
    expect(f[0]!.m).toBeCloseTo(40 + 40 * Math.exp(-1 / 6), 5);
    expect(f[0]!.m!).toBeGreaterThan(f[2]!.m!);
  });
  it('never leaves the span between now and the usual for that hour', () => {
    // usually 80 now and 40 in three hours; today it is 30: the old sum said 10
    const usual = [80, 60, 50, 40];
    const f = forecastAhead((k) => usual[k]!, 30, 'car');
    for (const [i, x] of f.entries()) { expect(x.m!).toBeGreaterThanOrEqual(30); expect(x.m!).toBeLessThanOrEqual(usual[i + 1]!); }
  });
  it('without a time now it is the usual; without a usual it is nothing', () => {
    expect(forecastAhead(() => 40, null, 'car').map((x) => x.m)).toEqual([40, 40, 40]);
    expect(forecastAhead(() => null, 50, 'car').map((x) => x.m)).toEqual([null, null, null]);
  });
});

describe('forecastRange widens with the hours', () => {
  it('17, 21 and 26 per cent, and at least 2 minutes each side', () => {
    expect(forecastRange(100, 1)).toEqual([83, 117]);
    expect(forecastRange(100, 2)).toEqual([79, 121]);
    expect(forecastRange(100, 3)).toEqual([74, 126]);
    expect(forecastRange(5, 1)).toEqual([3, 7]);
  });
});

describe('pullDay: the chart for today', () => {
  it('leaves the hours before now, starts at now, ends on the usual', () => {
    const s = pullDay(flat(40), 10, 80, 'car');
    expect(s[9]).toBe(40); expect(s[10]).toBe(80); expect(s[17]).toBe(40);
  });
  it('agrees with the table', () => {
    const usual = flat(40).map((x, i) => x + i);
    const s = pullDay(usual, 10, 80, 'car'), f = forecastAhead((k) => usual[10 + k]!, 80, 'car');
    expect([s[11], s[12], s[13]]).toEqual(f.map((x) => x.m));
  });
});

describe('blendUsual: the usual week with what crosslah showed on days of that kind', () => {
  const own: [number, number, number, number][] = [[3, 18, 90, 3], [3, 19, 90, 9], [0, 18, 20, 9], [3, 20, 90, 2]];
  it('weighs n days against 3, from 3 days on, for that kind only', () => {
    const s = blendUsual(flat(50), own, 'last');
    expect(s[18]).toBeCloseTo(70, 6); expect(s[19]).toBeCloseTo(80, 6); expect(s[20]).toBe(50); expect(s[17]).toBe(50);
  });
  it('without a usual week the log stands alone', () => {
    const s = blendUsual(Array(24).fill(null), own, 'last');
    expect(s[18]).toBe(90); expect(s[17]).toBeNull();
  });
  it('no log yet: unchanged', () => expect(blendUsual(flat(50), undefined, 'last')).toEqual(flat(50)));
});

describe('advice: what the sentence may say', () => {
  const side = (now: number | null, a: [number, number, number]) => ({ now, ahead: a.map((m, i) => ({ k: i + 1, m, r: forecastRange(m, i + 1) })) });
  it('names the quicker crossing now, and only calls a later hour when the ranges are apart', () => {
    expect(advice(side(68, [66, 62, 58]), side(51, [54, 52, 49]))).toMatchObject({ now: 'second_link', later: { k: 'close' }, quick: [null, null, null] });
  });
  it('stays quicker for as long as it is clear', () => {
    expect(advice(side(90, [88, 85, 60]), side(30, [32, 33, 50]))).toMatchObject({ now: 'second_link', later: { k: 'stays', c: 'second_link', until: 2 }, quick: ['second_link', 'second_link', null] });
  });
  it('a crossing that becomes quicker later', () => {
    expect(advice(side(50, [90, 90, 90]), side(48, [30, 30, 30]))).toMatchObject({ now: 'same', later: { k: 'from', c: 'second_link', from: 1 } });
  });
  it('quicker now, unclear next hour, clear again later: never "quicker now, and quicker from 7 pm"', () => {
    expect(advice(side(45, [45, 45, 45]), side(52, [60, 95, 120]))).toMatchObject({ now: 'causeway', later: null, quick: [null, 'causeway', 'causeway'] });
  });
  it('quicker now, but the other one later', () => {
    expect(advice(side(45, [60, 95, 120]), side(52, [45, 45, 45]))).toMatchObject({ now: 'causeway', later: { k: 'from', c: 'second_link', from: 2 } });
  });
  it('about the same now and later says it once', () => {
    expect(advice(side(50, [50, 50, 50]), side(48, [50, 50, 50]))).toMatchObject({ now: 'same', later: null });
  });
  it('no time now: no winner now, later hours still compared', () => {
    expect(advice(side(null, [50, 50, 50]), side(null, [50, 50, 50]))).toMatchObject({ now: null, later: null });
  });
  it('walk: one crossing, no comparing', () => {
    expect(advice(side(50, [50, 50, 50]), null)).toEqual({ now: null, later: null, quick: [null, null, null] });
  });
});

describe('dayAdvice and dayExtremes: another day', () => {
  const s = flat(30).map((x, h) => (h === 9 ? 78 : h === 23 ? 27 : x));
  it('slowest and quickest hour from 5 am', () => {
    expect(dayExtremes(s)).toEqual({ slow: { hr: 9, m: 78 }, quick: { hr: 23, m: 27 } });
    expect(dayExtremes(flat(30).map((x, h) => (h < 5 ? 1 : x)))!.quick.m).toBe(30);
    expect(dayExtremes(Array(24).fill(null))).toBeNull();
  });
  it('both crossings together; a flat day has no worst hour', () => {
    expect(dayAdvice([s, s])).toEqual({ slow: 9, quick: 23 });
    expect(dayAdvice([flat(30), flat(33)])).toBe('flat');
    expect(dayAdvice([Array(24).fill(null)])).toBeNull();
  });
});

describe('usualKm: the usual queue in km by hour (v1.8.0)', () => {
  const cell = (h: number, ...km: (number | null)[]): KindCell => [0, h, 3, 3, 3, 3, ...km] as KindCell;
  it('adds the stretches of the way of travelling, to one decimal', () => {
    const c = [cell(8, 1.12, 0.24, 0.31), cell(9, 0.04, 0.04, 0), cell(18, 1.8, 0.5, 0.61)];
    expect(usualKm(c, 'work', [1, 3, 4])).toEqual(expect.objectContaining({ 8: 1.7, 9: 0, 18: 2.9 }));
    expect(usualKm(c, 'work', [3])![8]).toBe(0.2);
    expect(usualKm(c, 'work', [1, 3, 4])![10]).toBeNull(); // no days kept for that hour
  });
  it('a stretch with too few days makes the hour unknown, never shorter', () => {
    expect(usualKm([cell(8, 1.12, null, 0.31), cell(9, 1, 1, 1)], 'work', [1, 3, 4])![8]).toBeNull();
    expect(usualKm([cell(8, 1.12, null, 0.31), cell(9, 1, 1, 1)], 'work', [3])![9]).toBe(1);
  });
  it('null without lengths (the switch is off), or for a kind of day not kept', () => {
    expect(usualKm([[0, 8, 3, 3, 3, 3]], 'work', [1, 3, 4])).toBeNull();
    expect(usualKm([cell(8, 1, 1, 1)], 'last', [1, 3, 4])).toBeNull();
    expect(usualKm(undefined, 'work', [1])).toBeNull();
  });
  it('the longest hour, from 5 am; none when it stays under 0.2 km', () => {
    const day = (f: (h: number) => number | null) => usualKm(Array.from({ length: 24 }, (_, h) => cell(h, f(h), 0, 0)), 'work', [1, 3, 4])!;
    expect(longestKm(day((h) => (h === 1 ? 3 : h === 18 ? 2 : 1)))).toEqual({ hr: 18, km: 2 });
    expect(longestKm(day(() => 0.1))).toBe('none');
    // an hour not known yet could be the longest: wait for it. Before 5 am it does not matter
    expect(longestKm(day((h) => (h === 8 ? null : 1)))).toBeNull();
    expect(longestKm(day((h) => (h === 3 ? null : 1)))).toEqual({ hr: 5, km: 1 });
  });
});

describe('queueSpan: which part, and from when to when', () => {
  const cells = (f: (h: number) => [number, number, number]): KindCell[] => Array.from({ length: 19 }, (_, i) => [3, i + 5, ...f(i + 5), 3] as KindCell);
  it('the part that is slow for longest, and its longest slow stretch', () => {
    const r = queueSpan(cells((h) => [h === 7 ? 3 : 0, 1, h >= 10 && h < 18 ? 3 : 0]), 'last', [1, 3, 4]);
    expect(r).toEqual({ part: 4, from: 10, to: 18 });
  });
  it('clear, slowing at most, and no data are told apart', () => {
    expect(queueSpan(cells(() => [0, 0, 0]), 'last', [1, 3, 4])).toBe('clear');
    expect(queueSpan(cells(() => [0, 1, 0]), 'last', [1, 3, 4])).toBe('light');
    expect(queueSpan(cells(() => [0, 1, 0]), 'work', [1, 3, 4])).toBeNull();
    expect(queueSpan(undefined, 'work', [1, 3, 4])).toBeNull();
  });
  it('bus: the bridge only', () => {
    expect(queueSpan(cells((h) => [3, h === 8 ? 2 : 0, 3]), 'last', [3])).toEqual({ part: 3, from: 8, to: 9 });
  });
  it('kindRoad: the slowest part at one hour', () => {
    const c = cells((h) => [0, h === 8 ? 2 : 0, 1]);
    expect(kindRoad(c, 'last', 8, [1, 3, 4])).toEqual({ part: 3, level: 2 });
    expect(kindRoad(c, 'last', 3, [1, 3, 4])).toBeNull();
  });
});

describe('fullDays: the last 7 days', () => {
  const day0 = Date.parse('2027-01-18T00:00:00+08:00');
  const pts = (days: number, hrs = 24): [number, number][] => Array.from({ length: days * 24 }, (_, i) => i).filter((i) => i % 24 < hrs).map((i) => [day0 / 1000 - (i + 1) * 3600, 40]);
  it('null until 3 days have 20 hours or more', () => {
    expect(fullDays(pts(2), day0)).toBeNull();
    expect(fullDays(pts(5, 19), day0)).toBeNull();
    expect(fullDays(undefined, day0)).toBeNull();
  });
  it('newest first, whole days only up to yesterday, empty hours as null', () => {
    const r = fullDays(pts(9), day0)!;
    expect(r).toHaveLength(7);
    expect(new Date(r[0]!.start + 8 * 3600_000).toISOString().slice(0, 10)).toBe('2027-01-17');
    expect(r[0]!.s).toHaveLength(24);
    expect(fullDays(pts(3), day0)).toHaveLength(3);
  });
});

describe('easing', () => {
  it('goes by the quicker crossing at each hour', () => {
    const a = flat(80), b = flat(100); b[21] = 50;
    expect(easing([a, b], 18)).toEqual({ hr: 21 });
  });
  it('says when waiting changes little, and nothing when it gets worse or the time is unknown', () => {
    expect(easing([flat(40)], 10)).toBe('flat');
    expect(easing([flat(40).map((x, h) => (h > 11 ? 90 : x))], 10)).toBeNull();
    expect(easing([Array(24).fill(null)], 10)).toBeNull();
    expect(easing([flat(40)], 22)).toBeNull(); // too little of the day left to say
  });
});

describe('busOutside and runs', () => {
  const legs = [{ t: 'wait', z: 'a', route: '160', q: null, hw: { peak: 10, off: 20, peak_only: false } }, { t: 'ride', min: 9 }, { t: 'ciq', z: 'x' }, { t: 'bridge', z: 'b', min: 6 }, { t: 'ciq', z: 'y' }, { t: 'walk', min: 5 }] as never;
  it('splits a bus trip into its queues, what is between them and what is outside', () => {
    const r = busOutside(legs, [8, 9, 12, 6, 15, 5])!;
    expect(r.between + r.outside).toBe(8 + 9 + 6 + 5);
    expect(r.between).toBeGreaterThanOrEqual(6);
    expect(busOutside(legs, null)).toBeNull();
  });
  it('joins hours at the same level', () => {
    const c = [[0, 4, 3, 0, 0, 3], [0, 5, 0, 0, 0, 3], [0, 6, 0, 1, 0, 3], [0, 7, 2, 1, 0, 3], [0, 9, 2, 1, 0, 3]] as KindCell[];
    expect(runs(c, 1)).toEqual([[0, 5, 7], [2, 7, 8], [2, 9, 10]]);
  });
});

describe('liveTime: when there is a time to call "now"', () => {
  const T = Date.parse('2026-12-27T10:00:00Z'), snap = (min: number) => ({ generated_at: new Date(T - min * 60_000).toISOString() });
  it('only with the usual week loaded and data under 15 minutes old: car and motorbike always work out some number', () => {
    expect(liveTime('car', 48, true, snap(2), T)).toBe(48);
    expect(liveTime('moto', 21, false, snap(2), T)).toBeNull();
    expect(liveTime('car', 48, true, snap(300), T)).toBeNull();
    expect(liveTime('moto', 21, true, null, T)).toBeNull();
    expect(liveTime('bus', null, true, snap(2), T)).toBeNull();
  });
  it('bus and walk come with the live data itself, so they stand without the usual week', () => {
    expect(liveTime('bus', 42, false, snap(2), T)).toBe(42);
    expect(liveTime('walk', 42, false, snap(2), T)).toBe(42);
    expect(liveTime('bus', 42, false, snap(300), T)).toBeNull();
  });
});

describe('the colour of an hour (v1.7.0)', () => {
  it('bus: the whole trip is compared, as on the board, though the bars show checkpoint to checkpoint', () => {
    // 84 min between the checkpoints, 44 outside, quietest hour 40: (84+44)/(40+44) = 1.52 = Busy, not 84/40 = 2.1 = Jammed
    expect(dayLevel('bus', 84, 40, 44)).toBe(3);
    expect(dayLevel('car', 84, 40, 44)).toBe(3); // the car has nothing outside: 2.1 = Busy on its own scale
    expect(dayLevel('car', 40, 40, 0)).toBe(1);
  });
  it('nothing to compare with: no colour rather than Quiet', () => {
    expect(dayLevel('bus', null, 40, 44)).toBe(0);
    expect(dayLevel('bus', 84, Infinity, 44)).toBe(0);
    expect(dayLevel('car', 84, 0, 0)).toBe(0);
  });
  it('beside the time now, fewer minutes never look worse and more never look better', () => {
    expect(besideNow(4, 76, 84, 3)).toBe(3);
    expect(besideNow(2, 90, 84, 3)).toBe(3);
    expect(besideNow(2, 60, 84, 3)).toBe(2);
    expect(besideNow(4, 76, null, 0)).toBe(4); // no live time: the usual colours
    expect(besideNow(0, 76, 84, 3)).toBe(0);
  });
});
