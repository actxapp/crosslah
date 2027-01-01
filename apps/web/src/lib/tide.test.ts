import { describe, expect, it } from 'vitest';
import { tideAt, tidePath } from './tide';

const day = [88, 92, 60, 44, 38, 40, 52, 70, 102, 96, 50, 30];
describe('the tide curve', () => {
  it('goes through every real value', () => day.forEach((v, i) => expect(tideAt(day, i)).toBeCloseTo(v, 6)));
  it('never goes under nothing, even after a cliff', () => {
    const cliff = [0, 0, 120, 0, 0, 90, 0];
    for (let x = 0; x <= 6; x += 0.05) expect(tideAt(cliff, x)).toBeGreaterThanOrEqual(0);
  });
  it('never rises more than a little over its highest hour, so the scale still holds it', () => {
    for (let x = 0; x <= 11; x += 0.05) expect(tideAt(day, x)).toBeLessThanOrEqual(102 * 1.06);
  });
  it('reads a missing hour as no water, without a broken number', () => {
    expect(tideAt([null, 40, null], 0)).toBe(0);
    expect(tideAt([null, null], 1)).toBe(0);
    expect(tideAt([], 0)).toBe(0);
    expect(tideAt([50], 0)).toBe(50);
  });
  it('draws the hour from half an hour before to half an hour after, in a box 20 wide per hour and 100 high', () => {
    const p = tidePath(day, 3, 110);
    expect(p).toMatch(/^M60 100L60 /);
    expect(p).toMatch(/L80 100Z$/);
    for (const q of [tidePath(day, 0, 110), tidePath(day, 11, 110), tidePath([null, 3], 0, 10), tidePath([5], 0, 10)]) expect(q).not.toMatch(/NaN|undefined/);
  });
});
