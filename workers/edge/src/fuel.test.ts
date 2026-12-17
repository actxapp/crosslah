import { describe, expect, it } from 'vitest';
import { fuelRow } from './fuel';

describe('fuelRow', () => {
  it('takes the newest weekly price level', () => {
    expect(fuelRow([{ ron97: 3.7, diesel: 4.22, ron95: 3.37, series_type: 'level', date: '2026-12-17' }]))
      .toEqual({ date: '2026-12-17', ron95: 3.37, ron97: 3.7, diesel: 4.22 });
  });
  it('rejects rows that are not plausible prices', () => {
    expect(fuelRow([{ ron97: 0.05, diesel: 4.22, ron95: 3.37, series_type: 'level', date: '2026-12-17' }])).toBeNull();
    expect(fuelRow([{ ron97: 3.7, diesel: 4.22, ron95: 3.37, series_type: 'change_weekly', date: '2026-12-17' }])).toBeNull();
    expect(fuelRow([])).toBeNull();
    expect(fuelRow(null)).toBeNull();
  });
});
