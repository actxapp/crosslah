import { describe, expect, it } from 'vitest';
import { barLevel, busLevel, driveLevel, isSlow, modeLevel, type Level } from './levels';
import { DICTS } from './i18n';

describe('five traffic levels', () => {
  it('drive thresholds: a boundary belongs to the higher level', () => {
    expect([1, 1.29, 1.3, 1.59, 1.6, 2.59, 2.6, 3.49, 3.5, 9].map(driveLevel)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  it('bus thresholds: Busy kept at 1.4–2.0', () => {
    expect([1, 1.19, 1.2, 1.4, 1.99, 2, 2.69, 2.7].map(busLevel)).toEqual([1, 1, 2, 3, 3, 4, 4, 5]);
  });
  it('no ratio is level 0; bus uses the bus split', () => {
    expect(modeLevel('car', null)).toBe(0);
    expect(modeLevel('bus', 1.5)).toBe(3);
    expect(modeLevel('walk', 1.5)).toBe(2);
  });
  it('every language names the five levels, index 0 empty', () => {
    const want = {
      en: ['', 'Quiet', 'Normal', 'Busy', 'Jammed', 'Very jammed'],
      ms: ['', 'Lengang', 'Biasa', 'Sibuk', 'Sesak', 'Sangat sesak'],
      zh: ['', '畅通', '正常', '繁忙', '拥堵', '严重拥堵'],
      ta: ['', 'அமைதி', 'இயல்பு', 'பரபரப்பு', 'நெரிசல்', 'கடும் நெரிசல்'],
    };
    for (const [lang, words] of Object.entries(want)) expect(DICTS[lang as keyof typeof DICTS].level).toEqual(words);
  });
});

describe('isSlow (stage strip checkpoint marker)', () => {
  it('marks a part slow from Busy up, never at Quiet or Normal or with no data', () => {
    expect([0, 1, 2, 3, 4, 5].map((l) => isSlow(l as Level))).toEqual([false, false, false, true, true, true]);
  });
});

describe('barLevel (Plan hour chart)', () => {
  it("gives the current hour Now's own level, so the two screens agree", () => {
    // today's quickest hour makes 2.0 look Busy, but Now's estimate says Jammed
    expect(barLevel('car', 60, 30, 4)).toBe(4);
  });
  it('rates the other hours against the day', () => {
    expect(barLevel('car', 60, 30, null)).toBe(3);
    expect(barLevel('bus', 60, 30, null)).toBe(4);
    expect(barLevel('car', null, 30, null)).toBe(0);
  });
});
