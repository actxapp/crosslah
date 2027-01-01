import { describe, expect, it } from 'vitest';
import { DAY_PARTS, partHour, partLvl, slowHour } from './dayparts';
import type { Level } from './levels';

const day = (f: (h: number) => number) => Array.from({ length: 24 }, (_, h) => f(h) as Level);
describe('a day in four parts', () => {
  it('runs from 6 am to midnight without a gap', () => { expect(DAY_PARTS).toEqual([[6, 10], [10, 15], [15, 20], [20, 24]]); });
  it('a part takes the middle of its hours, and only the hours known', () => {
    expect(partLvl(day((h) => (h < 8 ? 2 : 4)), DAY_PARTS[0]!)).toBe(3);
    expect(partLvl(day((h) => (h === 21 ? 5 : 0)), DAY_PARTS[3]!)).toBe(5);
    expect(partLvl(day(() => 0), DAY_PARTS[1]!)).toBe(0);
  });
  it('a tap reads the slowest hour that matches the word shown', () => {
    const lv = day((h) => (h === 17 ? 5 : 4)), m = Array.from({ length: 24 }, (_, h) => (h === 17 ? 120 : h === 18 ? 90 : 60));
    expect(partHour(lv, m, DAY_PARTS[2]!)).toBe(18); // the part says Jammed: 5 pm alone is Very jammed
  });
  it('no hour matches, or none is known', () => {
    const lv = day((h) => (h < 8 ? 1 : 5)), m = Array.from({ length: 24 }, (_, h) => h);
    expect(partHour(lv, m, DAY_PARTS[0]!)).toBe(9);
    expect(partHour(day(() => 0), Array(24).fill(null), DAY_PARTS[1]!)).toBe(10);
  });
});

describe('a tile of two hours', () => {
  const day = (v: [number, number | null][]) => ({ l: Array.from({ length: 24 }, (_, h) => v[h]?.[0] ?? 0) as Level[], m: Array.from({ length: 24 }, (_, h) => v[h]?.[1] ?? null) });
  it('stands for its slower hour: the higher level, then the longer time', () => {
    const d = day([[1, 20], [3, 41], [2, 35], [2, 33], [4, 60], [0, null]]);
    expect([0, 2, 4].map((h) => slowHour(d.l, d.m, [h, h + 2]))).toEqual([1, 2, 4]);
  });
  it('nothing known: its first hour', () => {
    const d = day([]);
    expect(slowHour(d.l, d.m, [6, 8])).toBe(6);
  });
});
