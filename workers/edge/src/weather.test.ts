import { describe, expect, it } from 'vitest';
import { jbForecast, sgForecast } from './weather';

describe('sgForecast', () => {
  it('keeps the 2-hour forecast for Woodlands (Causeway) and Tuas (Second Link)', () => {
    const doc = { code: 0, data: { items: [{ update_timestamp: '2026-12-16T17:36:27+08:00', valid_period: { start: '2026-12-16T17:30:00+08:00', end: '2026-12-16T19:30:00+08:00' },
      forecasts: [{ area: 'Woodlands', forecast: 'Showers' }, { area: 'Tuas', forecast: 'Cloudy' }, { area: 'Bedok', forecast: 'Fair' }] }] } };
    expect(sgForecast(doc)).toEqual({ start: '2026-12-16T09:30:00.000Z', end: '2026-12-16T11:30:00.000Z', causeway: 'Showers', second_link: 'Cloudy' });
  });
  it('returns null without items', () => {
    expect(sgForecast({ data: { items: [] } })).toBeNull();
    expect(sgForecast(null)).toBeNull();
  });
});

describe('jbForecast', () => {
  it('keeps Johor Bahru days from today on, in date order, at most 7', () => {
    const rec = (date: string) => ({ location: { location_id: 'Ds090', location_name: 'Johor Bahru' }, date, morning_forecast: 'Tiada Hujan', afternoon_forecast: 'Ribut petir di beberapa tempat', night_forecast: 'Hujan di beberapa tempat', summary_forecast: 'x' });
    const out = jbForecast([rec('2026-12-18'), rec('2026-12-15'), rec('2026-12-16'), { ...rec('2026-12-17'), location: { location_id: 'Ds001', location_name: 'Johor Bahru Lama' } }], '2026-12-16');
    expect(out).toEqual([
      { date: '2026-12-16', am: 'Tiada Hujan', pm: 'Ribut petir di beberapa tempat', night: 'Hujan di beberapa tempat' },
      { date: '2026-12-18', am: 'Tiada Hujan', pm: 'Ribut petir di beberapa tempat', night: 'Hujan di beberapa tempat' },
    ]);
  });
});

describe('jbForecast, two Johor Bahru locations', () => {
  it('prefers the town (Tn) next to the checkpoint over the district (Ds), one entry per day', () => {
    const r = (id: string, date: string, am: string) => ({ location: { location_id: id, location_name: 'Johor Bahru' }, date, morning_forecast: am, afternoon_forecast: '', night_forecast: '' });
    const out = jbForecast([r('Ds090', '2026-12-16', 'district'), r('Tn139', '2026-12-16', 'town'), r('Ds090', '2026-12-17', 'district only')], '2026-12-16');
    expect(out.map((d) => [d.date, d.am])).toEqual([['2026-12-16', 'town'], ['2026-12-17', 'district only']]);
  });
});
