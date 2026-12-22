import { describe, expect, it } from 'vitest';
import { shouldAsk } from './ask';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 22, 12);

describe('shouldAsk (the location popup)', () => {
  it('waits for the visitor to do something first', () => {
    expect(shouldAsk({ consent: false, askedAt: 0, interacted: false, now })).toBe(false);
    expect(shouldAsk({ consent: false, askedAt: 0, interacted: true, now })).toBe(true);
  });
  it('asks at most once a week, and never once answered', () => {
    expect(shouldAsk({ consent: false, askedAt: now - 3 * DAY, interacted: true, now })).toBe(false);
    expect(shouldAsk({ consent: false, askedAt: now - 8 * DAY, interacted: true, now })).toBe(true);
    expect(shouldAsk({ consent: true, askedAt: 0, interacted: true, now })).toBe(false);
  });
});
