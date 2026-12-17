import { describe, expect, it } from 'vitest';
import { alertCategory, alertsFor } from './alerts';

describe('alertCategory', () => {
  it('sorts LTA incident types into five plain groups', () => {
    expect(alertCategory('Accident')).toBe('accident');
    expect(alertCategory('Heavy Traffic')).toBe('heavy');
    expect(alertCategory('Vehicle breakdown')).toBe('breakdown');
    expect(alertCategory('Roadwork')).toBe('works');
    expect(alertCategory('Road Block')).toBe('other');
    expect(alertCategory('Something new')).toBe('other');
  });
});

describe('alertsFor', () => {
  const now = Date.parse('2026-12-18T02:00:00Z');
  const a = (crossing: string, closed: string | null, first = '2026-12-18T01:00:00Z') => ({ crossing, type: 'Accident', message: 'x', first, last: first, closed });
  it('splits one checkpoint into open now and closed in the last 24 hours', () => {
    const r = alertsFor({ generated_at: '2026-12-18T01:59:00Z', alerts: [a('causeway', null), a('causeway', '2026-12-18T01:30:00Z'), a('second_link', null), a('causeway', '2026-12-17T01:00:00Z')] }, 'causeway', now);
    expect(r.open).toHaveLength(1);
    expect(r.earlier).toHaveLength(1);
  });
  it('shows nothing as open when the list is over 30 minutes old (LTA may have stopped answering)', () => {
    const r = alertsFor({ generated_at: '2026-12-18T01:20:00Z', alerts: [a('causeway', null)] }, 'causeway', now);
    expect(r.open).toHaveLength(0);
    expect(r.stale).toBe(true);
  });
  it('goes by when LTA last answered, not when the file was written', () => {
    const doc = { generated_at: '2026-12-18T01:59:00Z', alerts_at: '2026-12-18T01:00:00Z', alerts: [a('causeway', null)] };
    const r = alertsFor(doc, 'causeway', now);
    expect(r.stale).toBe(true);
    expect(r.open).toHaveLength(0);
  });
});
