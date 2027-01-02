import { describe, expect, it } from 'vitest';
import { gapHolds, sizeOf, spanText, timeText } from './timetext';

describe('a time as shown (v2.2.0)', () => {
  it('has a plus when it may be more', () => {
    expect(timeText({ m: 114, open: true })).toBe('114+'); expect(timeText({ m: 114 })).toBe('114'); expect(timeText({ m: 114, open: false })).toBe('114');
    expect(timeText({ m: null, open: true })).toBe('–');
  });
  it('so has its range, at the far end', () => {
    expect(spanText({ lo: 98, hi: 132, open: true })).toBe('98–132+'); expect(spanText({ lo: 98, hi: 132 })).toBe('98–132');
  });
  it('is drawn smaller from three signs on, and smaller still with four, the plus counted', () => {
    expect([{ m: 99 }, { m: 100 }, { m: 57, open: true }, { m: 9, open: true }, { m: null }, { m: 114, open: true }].map(sizeOf)).toEqual(['', 'long', 'long', '', '', 'long x4']);
  });
  it('a gap is said only when the quicker time is whole, and "about the same" only when both are', () => {
    const a = { m: 60 }, a1 = { m: 60, open: true }, b = { m: 90 }, b1 = { m: 90, open: true }, near = { m: 62 }, near1 = { m: 62, open: true };
    expect(gapHolds(a, b, 3)).toBe(true); expect(gapHolds(a, b1, 3)).toBe(true); expect(gapHolds(b1, a, 3)).toBe(true);
    expect(gapHolds(a1, b, 3)).toBe(false); expect(gapHolds(b, a1, 3)).toBe(false); expect(gapHolds(a1, b1, 3)).toBe(false);
    expect(gapHolds(a, near, 3)).toBe(true); expect(gapHolds(a, near1, 3)).toBe(false); expect(gapHolds(a1, near, 3)).toBe(false);
  });
});
