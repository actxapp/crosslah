import { describe, expect, it } from 'vitest';
import { bestHour, busCkptHourly, busHourly, driveHourly, modeHourly, walkHourly, whenEases } from './forecast';
import { WALK_MIN } from './bus';

const day = (vals: Record<number, number>) => Array.from({ length: 24 }, (_, h) => vals[h] ?? 30);

describe('whenEases', () => {
  it('finds the first later hour at or below three quarters of now', () => {
    const s = day({ 18: 80, 19: 90, 20: 70, 21: 58, 22: 40 });
    expect(whenEases(s, 18, 80)).toEqual({ hr: 21, m: 58 });
  });
  it('looks at most 8 hours ahead and ignores gaps', () => {
    const s: (number | null)[] = Array(24).fill(90);
    s[13] = null; s[20] = 20;
    expect(whenEases(s, 10, 90)).toBeNull();
    expect(whenEases(s, 12, 90)).toEqual({ hr: 20, m: 20 });
  });
  it('says nothing when now is unknown', () => {
    expect(whenEases(day({}), 10, null)).toBeNull();
  });
});

describe('bestHour', () => {
  it('picks the quickest hour from now on, earliest on a tie', () => {
    const s = day({ 3: 5, 10: 50, 14: 20, 22: 20 });
    expect(bestHour(s, 10)).toEqual({ hr: 14, m: 20 });
  });
  it('uses the whole day when fromHr is 0 (another day)', () => {
    expect(bestHour(day({ 3: 5 }), 0)).toEqual({ hr: 3, m: 5 });
  });
  it('returns null when there is no data', () => {
    expect(bestHour(Array(24).fill(null), 0)).toBeNull();
  });
});

describe('hourly series', () => {
  // two checkpoint zones, quietest 2 + 3 = 5 at night, 10 + 10 = 20 at 18:00 on Friday (dow 5)
  const cells = {
    a: Array.from({ length: 24 }, (_, h) => [5, h, h === 18 ? 10 : 2, 0] as [number, number, number, number]),
    b: Array.from({ length: 24 }, (_, h) => [5, h, h === 18 ? 10 : 3, 0] as [number, number, number, number]),
  };
  it('drive: quiet hours read the quiet estimate, the peak reads higher, every hour is a number', () => {
    const s = driveHourly(cells, 5, 'causeway', 'sg_to_jb', 'car');
    expect(s).toHaveLength(24);
    expect(s[3]).toBeCloseTo(20, 5); // road 10 + checkpoints 10 at F = 1
    expect(s[18]!).toBeGreaterThan(s[3]! * 2);
  });
  it('drive: a holiday factor per hour raises only those hours', () => {
    const plain = driveHourly(cells, 5, 'causeway', 'sg_to_jb', 'car');
    const hol = driveHourly(cells, 5, 'causeway', 'sg_to_jb', 'car', (hr) => ({ holiday: hr >= 16 ? 1.3 : 1 }));
    expect(hol[3]).toBeCloseTo(plain[3]!, 5);
    expect(hol[18]!).toBeGreaterThan(plain[18]! * 1.15);
  });
  it('drive: expected rain in an hour raises only that hour', () => {
    const plain = driveHourly(cells, 5, 'causeway', 'sg_to_jb', 'car');
    const wet = driveHourly(cells, 5, 'causeway', 'sg_to_jb', 'car', (hr) => ({ rainMm: hr === 18 ? 3 : 0 }));
    expect(wet[17]).toBeCloseTo(plain[17]!, 5);
    expect(wet[18]!).toBeGreaterThan(plain[18]!);
  });
  it('drive: no typical week gives nulls, not NaN', () => {
    expect(driveHourly(undefined, 5, 'causeway', 'sg_to_jb', 'car').every((x) => x === null)).toBe(true);
  });
  it('bus: reads the typical week for that weekday', () => {
    const typical: [number, number, number][] = [[5, 8, 70], [5, 9, 50], [4, 8, 10]];
    const s = busHourly(typical, 5);
    expect([s[8], s[9], s[10]]).toEqual([70, 50, null]);
  });
});

import { pullSeries } from './forecast';
describe('pullSeries', () => {
  it('starts from the live number now and fades back to the usual pattern', () => {
    const s = pullSeries(Array(24).fill(40), 10, 80);
    expect(s[10]).toBe(80);
    expect(s[11]!).toBeLessThan(80);
    expect(s[11]!).toBeGreaterThan(40);
    expect(s[20]!).toBeLessThan(41);
    expect(s[9]).toBe(40); // earlier hours untouched
  });
  it('leaves the series alone without a live number or a usual value now', () => {
    const base = Array(24).fill(40);
    expect(pullSeries(base, 10, null)).toEqual(base);
    const gap: (number | null)[] = Array(24).fill(40); gap[10] = null;
    expect(pullSeries(gap, 10, 80)).toEqual(gap);
  });
});

describe('busCkptHourly', () => {
  const z = { sg_a: [[5, 8, 10, 1], [5, 9, 30, 1]] as [number, number, number, number][], my_b: [[5, 8, 12, 1], [5, 9, 20, 1]] as [number, number, number, number][] };
  it('usual checkpoint queues for the hour plus the time between them (bay wait and ride over)', () => {
    const s = busCkptHourly(z, [], 5, 11, 0);
    expect([s[8], s[9], s[10]]).toEqual([33, 61, null]);
  });
  it('without checkpoint history, takes the door-to-door usual minus the parts outside the checkpoints', () => {
    const s = busCkptHourly({}, [[5, 8, 70, 1], [5, 9, 60, 1]], 5, 11, 25);
    expect([s[8], s[9], s[10]]).toEqual([45, 35, null]);
  });
});

describe('walkHourly', () => {
  it('sums the usual checkpoint queues for the hour and adds the walk', () => {
    const z = { sg_a: [[5, 8, 10, 1], [5, 9, 30, 1]] as [number, number, number, number][], my_b: [[5, 8, 12, 1], [5, 9, 20, 1]] as [number, number, number, number][] };
    const s = walkHourly(z, 5);
    expect([s[8], s[9], s[10]]).toEqual([22 + WALK_MIN, 50 + WALK_MIN, null]);
  });
});

describe('modeHourly: one usual day for every way of travelling (Plan and Trends)', () => {
  const week = (m: number) => Array.from({ length: 7 * 24 }, (_, i) => [Math.floor(i / 24), i % 24, m + (i % 24 === 8 ? 20 : 0), 1] as [number, number, number, number]);
  const h = { ciq_typical: { a: week(10), b: week(15) }, typical: week(90) };
  it('bus: both queues plus the ride between; nothing while the bus answer loads', () => {
    expect(modeHourly('bus', h, 1, 'causeway', 'sg_to_jb', { between: 12, outside: 50 })[3]).toBe(37);
    expect(modeHourly('bus', h, 1, 'causeway', 'sg_to_jb', null).every((x) => x == null)).toBe(true);
  });
  it('walk: only over the Causeway', () => {
    expect(modeHourly('walk', h, 1, 'causeway', 'sg_to_jb', null)[3]).toBeGreaterThan(25);
    expect(modeHourly('walk', h, 1, 'second_link', 'sg_to_jb', null).every((x) => x == null)).toBe(true);
  });
  it('car: the same series as driveHourly', () => {
    expect(modeHourly('car', h, 1, 'causeway', 'sg_to_jb', null)).toEqual(driveHourly(h.ciq_typical, 1, 'causeway', 'sg_to_jb', 'car'));
  });
  it('no history: 24 empty hours', () => {
    expect(modeHourly('car', null, 1, 'causeway', 'sg_to_jb', null)).toEqual(Array(24).fill(null));
  });
});
