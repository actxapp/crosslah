import { describe, expect, it } from 'vitest';
import { rainNear } from './rain';

const doc = (data: { stationId: string; value: number }[], timestamp = '2026-12-16T17:05:00+08:00') => ({
  code: 0, data: { stations: [], readings: [{ timestamp, data }], readingType: 'TB1 Rainfall 5 Minute Total F', readingUnit: 'mm' },
});

describe('rainNear', () => {
  it('takes the heaviest 5-minute total among the stations near each checkpoint', () => {
    const r = rainNear(doc([{ stationId: 'S104', value: 0.2 }, { stationId: 'S211', value: 1.4 }, { stationId: 'S302', value: 0 }, { stationId: 'S115', value: 3.6 }, { stationId: 'S50', value: 20 }]));
    expect(r).toEqual({ at: '2026-12-16T09:05:00.000Z', causeway: 1.4, second_link: 3.6 });
  });
  it('returns null for a response without readings', () => {
    expect(rainNear({ code: 0, data: { readings: [] } })).toBeNull();
    expect(rainNear(null)).toBeNull();
  });
  it('gives null for a checkpoint whose stations did not report', () => {
    expect(rainNear(doc([{ stationId: 'S104', value: 0 }]))?.second_link).toBeNull();
  });
});
