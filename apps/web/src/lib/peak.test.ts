import { describe, expect, it } from 'vitest';
import { worstWindow } from './peak';
import { nextLongWeekend } from './holidays';

describe('worstWindow', () => {
  it('finds the worst hour of the week and the hours around it that are nearly as bad', () => {
    const week: (number | null)[][] = Array.from({ length: 7 }, () => Array(24).fill(20));
    week[5][18] = 100; week[5][19] = 95; week[5][20] = 88; week[5][21] = 40; week[5][17] = 70;
    expect(worstWindow(week)).toEqual({ dow: 5, from: 18, to: 21 });
  });
  it('is null without data or when every hour is the same', () => {
    expect(worstWindow(Array.from({ length: 7 }, () => Array(24).fill(null)))).toBeNull();
    expect(worstWindow(Array.from({ length: 7 }, () => Array(24).fill(15)))).toBeNull();
  });
});

describe('nextLongWeekend', () => {
  it('gives the next public-holiday break of 3 days or more within 6 weeks, today included', () => {
    const r = nextLongWeekend(Date.parse('2026-12-18T02:00:00Z'));
    expect(r).not.toBeNull();
    expect(r!.from >= '2026-12-18').toBe(true);
    expect(r!.days).toBeGreaterThanOrEqual(3);
  });
});
