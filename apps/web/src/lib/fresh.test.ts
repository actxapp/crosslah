import { describe, expect, it } from 'vitest';
import { freshItems } from './fresh';

const now = Date.parse('2026-12-24T12:00:00Z');
describe('freshItems', () => {
  it('says how many whole minutes ago each source was read', () => {
    expect(freshItems([{ k: 'lta', at: now - 150_000 }], now)).toEqual([{ k: 'lta', min: 2, stale: false }]);
  });
  it('marks a source older than 15 minutes as stale', () => {
    expect(freshItems([{ k: 'cams', at: now - 16 * 60_000 }], now)).toEqual([{ k: 'cams', min: 16, stale: true }]);
  });
  it('keeps 15 minutes itself fresh', () => {
    expect(freshItems([{ k: 'lta', at: now - 15 * 60_000 }], now)[0]!.stale).toBe(false);
  });
  it('drops sources with no time, a bad time or a time from the future', () => {
    expect(freshItems([{ k: 'lta', at: null }, { k: 'cams', at: NaN }, { k: 'crowd', at: now + 120_000 }], now)).toEqual([]);
  });
});
