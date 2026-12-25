import { describe, expect, it } from 'vitest';
import { festiveFor, FEST_LIST } from './festive';
import holidays from '../data/holidays.json';

// a Singapore wall-clock time as epoch ms
const sg = (s: string) => Date.parse(`${s}+08:00`);

describe('festiveFor', () => {
  it('Christmas runs 22 to 26 Dec, off either side', () => {
    expect(festiveFor(sg('2026-12-21T23:59:00'))).toBeNull();
    expect(festiveFor(sg('2026-12-22T00:00:00'))).toBe('christmas');
    expect(festiveFor(sg('2026-12-26T23:59:00'))).toBe('christmas');
    expect(festiveFor(sg('2026-12-27T00:00:00'))).toBeNull();
  });
  it('New Year is 31 Dec and 1 Jan only', () => {
    expect(festiveFor(sg('2026-12-30T12:00:00'))).toBeNull();
    expect(festiveFor(sg('2026-12-31T09:00:00'))).toBe('newyear');
    expect(festiveFor(sg('2027-01-01T22:00:00'))).toBe('newyear');
    expect(festiveFor(sg('2027-01-02T00:00:00'))).toBeNull();
  });
  it('Chinese New Year is 7 days before to 3 after the first day', () => {
    expect(festiveFor(sg('2027-01-29T23:00:00'))).toBeNull();
    expect(festiveFor(sg('2027-01-30T00:00:00'))).toBe('cny');
    expect(festiveFor(sg('2027-02-09T23:59:00'))).toBe('cny');
    expect(festiveFor(sg('2027-02-10T00:00:00'))).toBeNull();
  });
  it('Hari Raya Puasa is a week ahead; Hari Raya Haji only 3 days', () => {
    expect(festiveFor(sg('2027-03-03T08:00:00'))).toBe('raya');
    expect(festiveFor(sg('2027-03-13T08:00:00'))).toBe('raya');
    expect(festiveFor(sg('2027-05-13T08:00:00'))).toBeNull();
    expect(festiveFor(sg('2027-05-14T08:00:00'))).toBe('raya');
    expect(festiveFor(sg('2027-05-18T08:00:00'))).toBe('raya');
    expect(festiveFor(sg('2027-05-19T08:00:00'))).toBeNull();
  });
  it('both national days and Deepavali', () => {
    expect(festiveFor(sg('2027-08-05T08:00:00'))).toBeNull();
    expect(festiveFor(sg('2027-08-06T08:00:00'))).toBe('sg_national');
    expect(festiveFor(sg('2027-08-10T08:00:00'))).toBe('sg_national');
    expect(festiveFor(sg('2027-08-28T08:00:00'))).toBe('merdeka');
    expect(festiveFor(sg('2027-09-01T08:00:00'))).toBe('merdeka');
    expect(festiveFor(sg('2027-10-25T08:00:00'))).toBe('deepavali');
    expect(festiveFor(sg('2027-10-29T08:00:00'))).toBe('deepavali');
    expect(festiveFor(sg('2027-10-30T08:00:00'))).toBeNull();
  });
  it('an ordinary day, and after the list ends, has no festive look', () => {
    expect(festiveFor(sg('2027-04-15T08:00:00'))).toBeNull();
    expect(festiveFor(sg('2028-03-01T08:00:00'))).toBeNull();
  });
  it('every date is a public holiday in the holiday list (bar New Year 2028, past it)', () => {
    const ph = new Set([...holidays.sg_ph, ...holidays.my_ph]);
    for (const f of FEST_LIST) if (f.date < '2028-01-01') expect(ph.has(f.date), f.date).toBe(true);
  });
});
