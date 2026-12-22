import { describe, expect, it } from 'vitest';
import { hourLabel } from './i18n';

describe('hourLabel', () => {
  it('reads the 12-hour clock in English', () => {
    expect(hourLabel(0, 'en')).toBe('12 am');
    expect(hourLabel(13, 'en')).toBe('1 pm');
    expect(hourLabel(21, 'en')).toBe('9 pm');
  });
  it('gives every language a label for every hour', () => {
    for (const lang of ['ms', 'zh', 'ta'] as const) for (let h = 0; h < 24; h++) expect(hourLabel(h, lang)).toMatch(/\d/);
  });
});
