import { describe, expect, it } from 'vitest';
import { confText, isLive, liveAge } from './live';
import { DICTS } from './i18n';

const NOW = Date.parse('2026-12-16T08:00:00Z');
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

describe('liveAge', () => {
  it('is live with seconds under a minute', () => {
    expect(liveAge(ago(40), NOW)).toEqual({ live: true, s: 40, m: 0 });
  });
  it('is live with minutes up to 10 minutes', () => {
    expect(liveAge(ago(4 * 60 + 10), NOW)).toEqual({ live: true, s: 250, m: 4 });
  });
  it('is no longer live after 10 minutes', () => {
    expect(liveAge(ago(11 * 60), NOW)).toEqual({ live: false, s: 660, m: 11 });
  });
  it('treats a missing or future time safely', () => {
    expect(liveAge(null, NOW)).toBeNull();
    expect(liveAge('not a date', NOW)).toBeNull();
    expect(liveAge(ago(-30), NOW)).toEqual({ live: true, s: 0, m: 0 });
  });
});

describe('isLive', () => {
  it('needs a live reading: holiday and rain alone are not one', () => {
    expect(isLive([])).toBe(false);
    expect(isLive(['holiday'])).toBe(false);
    expect(isLive(['rain', 'holiday'])).toBe(false);
    expect(isLive(['road'])).toBe(true);
    expect(isLive(['holiday', 'crowd'])).toBe(true);
  });
});

describe('confText', () => {
  const en = DICTS.en;
  it('says Estimate instead of "0 reports" when nobody has reported', () => {
    expect(confText([30, 'l', 0, [10, 20], 'he', { t: 'none' } as never], en)).toBe('Low confidence · Estimate · usual for this hour, typical-week estimate');
  });
  it('counts reports when there are some', () => {
    expect(confText([30, 'h', 4, [10, 20], 'll', { t: 'none' } as never], en)).toBe('High confidence · 4 reports · live reports');
  });
});
