import { describe, expect, it } from 'vitest';
import { mergeAlerts, type Alert } from './alerts';

const t0 = Date.parse('2026-12-18T00:00:00Z');
const inc = (message: string, type = 'Heavy Traffic') => ({ crossing: 'causeway', type, message });

describe('mergeAlerts', () => {
  it('adds new incidents as open, first seen now', () => {
    const a = mergeAlerts([], [inc('Heavy Traffic on BKE (towards Woodlands).')], t0);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ crossing: 'causeway', type: 'Heavy Traffic', first: '2026-12-18T00:00:00.000Z', closed: null });
  });
  it('keeps the first time seen while it stays open', () => {
    const one = mergeAlerts([], [inc('X on BKE.')], t0);
    const two = mergeAlerts(one, [inc('X on BKE.')], t0 + 120_000);
    expect(two).toHaveLength(1);
    expect(two[0].first).toBe(one[0].first);
    expect(two[0].closed).toBeNull();
  });
  it('closes an incident LTA no longer lists, and drops it 24 hours later', () => {
    const open = mergeAlerts([], [inc('X on BKE.')], t0);
    const closed = mergeAlerts(open, [], t0 + 60_000);
    expect(closed[0].closed).toBe(new Date(t0 + 60_000).toISOString());
    expect(mergeAlerts(closed, [], t0 + 60_000 + 24 * 3600_000 + 1)).toEqual([]);
  });
  it('lists open alerts first, newest first, and keeps at most 40', () => {
    let a: Alert[] = [];
    for (let i = 0; i < 45; i++) a = mergeAlerts(a, [inc(`Incident ${i}.`)], t0 + i * 1000);
    expect(a).toHaveLength(40);
    expect(a[0].message).toBe('Incident 44.');
    expect(a[0].closed).toBeNull();
    expect(a[1].closed).not.toBeNull();
  });
});
