import { describe, expect, it } from 'vitest';
import { dayHoliday, holidayFactor, holidayRush } from './holidays';

// Singapore time → epoch ms
const sg = (iso: string) => Date.parse(`${iso}+08:00`);

describe('holidayFactor', () => {
  it('an ordinary term-time weekday is 1', () => {
    expect(holidayFactor(sg('2027-04-14T18:00'), 'sg_to_jb')).toBe(1);
  });

  it('school holidays lift every hour a little', () => {
    expect(holidayFactor(sg('2026-12-16T10:00'), 'jb_to_sg')).toBeCloseTo(1.1, 5);
  });

  it('the evening before a long weekend is heavy leaving Singapore', () => {
    expect(holidayFactor(sg('2026-12-24T18:00'), 'sg_to_jb')).toBeCloseTo(1.3, 5);
  });

  it('the first morning of a long weekend is heavy leaving Singapore', () => {
    expect(holidayFactor(sg('2027-05-15T09:00'), 'sg_to_jb')).toBeCloseTo(1.25, 5); // Sat before Hari Raya Haji Mon 17 May
  });

  it('the last afternoon of a long weekend is heavy coming back', () => {
    expect(holidayFactor(sg('2026-12-27T18:00'), 'jb_to_sg')).toBeCloseTo(1.3, 5);
    expect(holidayFactor(sg('2026-12-27T18:00'), 'sg_to_jb')).toBeCloseTo(1.1, 5);
  });

  it('a Johor-only holiday counts too', () => {
    expect(holidayFactor(sg('2027-03-22T18:00'), 'sg_to_jb')).toBeCloseTo(1.3, 5); // eve of Sultan of Johor's birthday, Tue 23 Mar
  });

  it('dates outside the bundled years give 1', () => {
    expect(holidayFactor(sg('2031-12-24T18:00'), 'sg_to_jb')).toBe(1);
  });
});

describe('dayHoliday', () => {
  it('gives the factor for each hour of the chosen Singapore day', () => {
    const f = dayHoliday(sg('2026-12-23T09:00'), 1, 'sg_to_jb'); // tomorrow = Christmas Eve
    expect(f(10)).toBeCloseTo(1.1, 5);
    expect(f(19)).toBeCloseTo(1.3, 5);
  });
});

// Labour Day 2026 is a Friday: the break is Fri 1 – Sun 3 May
describe('holidayRush', () => {
  it('the evening before a break, leaving Singapore', () => {
    expect(holidayRush(sg('2026-04-30T17:00'), 'sg_to_jb')).toBe('eve');
  });
  it('not before 4 pm', () => {
    expect(holidayRush(sg('2026-04-30T15:00'), 'sg_to_jb')).toBeNull();
  });
  it('not coming back that evening', () => {
    expect(holidayRush(sg('2026-04-30T17:00'), 'jb_to_sg')).toBeNull();
  });
  it('the last afternoon, coming back', () => {
    expect(holidayRush(sg('2026-05-03T15:00'), 'jb_to_sg')).toBe('return');
  });
});
