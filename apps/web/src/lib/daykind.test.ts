import { describe, expect, it } from 'vitest';
import { KINDS, dayKind, dayTag, readyOn, schoolOnly } from './daykind';

const at = (d: string, hr = 12) => Date.parse(`${d}T${String(hr).padStart(2, '0')}:00:00+08:00`);

describe('dayKind: is today off, is tomorrow off (v1.7.0)', () => {
  it('an ordinary week', () => {
    // Mon 11 Jan 2027 to Sun 17 Jan
    expect([11, 12, 13, 14, 15, 16, 17].map((d) => dayKind(at(`2027-01-${d}`)))).toEqual(['work', 'work', 'work', 'work', 'eve', 'off', 'last']);
  });
  it('Christmas and New Year 2026/27: the eve, the days off and the last one', () => {
    const days = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
    expect(days.map((d) => dayKind(at(d)))).toEqual(['eve', 'off', 'off', 'last', 'work', 'eve', 'off', 'off', 'last', 'work']);
  });
  it('a Sunday before a Monday holiday is not the last day off; that Monday is', () => {
    expect([dayKind(at('2027-02-07')), dayKind(at('2027-02-08'))]).toEqual(['off', 'last']);
  });
  it('a single holiday in midweek is its own last day off', () => {
    // Wed 10 Mar 2027 is followed by a Johor holiday on Thu 11 Mar, which ends the break
    expect([dayKind(at('2027-03-09')), dayKind(at('2027-03-10')), dayKind(at('2027-03-11'))]).toEqual(['eve', 'off', 'last']);
    expect(dayKind(at('2027-03-23'))).toBe('last'); // Tue, Johor only
  });
  it('goes by the Singapore date, at both ends of the day', () => {
    expect([dayKind(at('2027-01-15', 0)), dayKind(at('2027-01-15', 23))]).toEqual(['eve', 'eve']);
  });
  it('the order is the one the server uses', () => expect(KINDS).toEqual(['work', 'eve', 'off', 'last']));
});

describe('dayTag: only when the date is not what its weekday says', () => {
  it('the week of New Year', () => {
    expect(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map((d) => dayTag(at(d)))).toEqual([null, 'eve', 'holiday', null, 'last']);
  });
  it('nothing for an ordinary Friday to Sunday', () => {
    expect(['2027-01-15', '2027-01-16', '2027-01-17'].map((d) => dayTag(at(d)))).toEqual([null, null, null]);
  });
});

describe('readyOn: the day the third day of a kind is in', () => {
  it('counts today and leaves the day after it to be published', () => {
    // one kept (27 Dec); the next last days off are 3 and 10 Jan, so the pattern shows on 11 Jan
    expect(readyOn('last', at('2026-12-28'), 1)).toBe('2027-01-11');
    expect(readyOn('work', at('2026-12-28'), 0)).toBe('2026-12-31');
  });
  it('null once there are enough', () => expect(readyOn('work', at('2026-12-28'), 3)).toBeNull());
});

describe('schoolOnly: every kept day fell in the school holidays', () => {
  it('28 to 30 Dec 2026 did, 4 to 6 Jan 2027 did not', () => {
    expect(schoolOnly('2026-12-28', '2026-12-30')).toBe(true);
    expect(schoolOnly('2026-12-28', '2027-01-05')).toBe(false);
  });
});
