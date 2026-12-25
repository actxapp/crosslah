import { describe, expect, it } from 'vitest';
import { dayHoliday, effectiveDow, holidayFactor, holidayRush } from './holidays';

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

describe("effectiveDow (the weekday whose usual pattern a day follows; as the server's effective_dow)", () => {
  it('an ordinary day is its own weekday', () => {
    expect(effectiveDow(sg('2027-04-14T10:00'))).toBe(3); // Wednesday
    expect(effectiveDow(sg('2026-12-26T10:00'))).toBe(6); // Saturday
  });
  it('a public holiday on a weekday is a Sunday (Christmas 2026, a Friday)', () => {
    expect(effectiveDow(sg('2026-12-25T00:00'))).toBe(0);
    expect(effectiveDow(sg('2026-12-25T23:59'))).toBe(0);
  });
  it('a Johor-only holiday counts too (Thaipusam, Fri 22 Jan 2027)', () => {
    expect(effectiveDow(sg('2027-01-22T08:00'))).toBe(0);
  });
  it('Monday to Thursday before a holiday is a Friday', () => {
    expect(effectiveDow(sg('2026-12-24T08:00'))).toBe(5); // Thursday before Christmas
    expect(effectiveDow(sg('2027-01-21T08:00'))).toBe(5); // Thursday before Thaipusam
  });
  it('a Friday or weekend day before a holiday keeps its own weekday', () => {
    expect(effectiveDow(sg('2027-02-05T08:00'))).toBe(5); // Friday before Chinese New Year
    expect(effectiveDow(sg('2027-05-16T08:00'))).toBe(0); // Sunday before Hari Raya Haji (Mon 17 May)
  });
  it('uses the Singapore date, not the device time zone', () => {
    expect(effectiveDow(Date.parse('2026-12-24T16:30:00Z'))).toBe(0); // 00:30 on the 25th in Singapore
  });
});
