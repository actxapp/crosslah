import { describe, expect, it } from 'vitest';
import { pastRange, pastWeeks } from './pastweeks';

const day = Date.parse('2027-01-14T00:00:00+08:00'); // a Thursday, SGT midnight
const at = (daysBack: number, hr: number) => (day - daysBack * 86_400_000 + hr * 3600_000) / 1000;

describe('pastWeeks', () => {
  it('the same hour 7, 14 and 21 days before, null where missing', () => {
    const cols = pastWeeks([[at(7, 21), 40], [at(14, 21), 35], [at(7, 9), 20.4]], day);
    expect(cols).toHaveLength(24);
    expect(cols[21]).toEqual([40, 35, null]);
    expect(cols[9]).toEqual([20, null, null]);
    expect(cols[3]).toEqual([null, null, null]);
  });
  it('no past at all → every hour empty', () => {
    expect(pastWeeks(undefined, day).every((c) => c.every((x) => x === null))).toBe(true);
  });
  it('an hour from another weekday is not counted', () => {
    expect(pastWeeks([[at(6, 21), 50]], day)[21]).toEqual([null, null, null]);
  });
});

describe('pastRange', () => {
  it('lowest to highest of the weeks there are', () => {
    expect(pastRange([40, 35, null])).toEqual({ lo: 35, hi: 40, n: 2 });
  });
  it('none → null', () => {
    expect(pastRange([null, null, null])).toBeNull();
  });
});
