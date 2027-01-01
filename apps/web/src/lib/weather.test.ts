import { describe, expect, it } from 'vitest';
import { wxAt, wxKind, wxNow, wxPicture } from './weather';

const sg = (iso: string) => Date.parse(`${iso}+08:00`);
const W = {
  sg: { start: '2026-12-16T09:30:00.000Z', end: '2026-12-16T11:30:00.000Z', causeway: 'Thundery Showers', second_link: 'Cloudy' },
  jb: [
    { date: '2026-12-16', am: 'Tiada Hujan', pm: 'Hujan', night: 'Ribut petir' },
    { date: '2026-12-17', am: 'Hujan di beberapa tempat', pm: 'Tiada Hujan', night: 'Tiada Hujan' },
  ],
};

describe('wxKind', () => {
  it('reads NEA (English) and MET Malaysia (Malay) wording', () => {
    expect(wxKind('Thundery Showers')).toBe('thunder');
    expect(wxKind('Heavy Thundery Showers with Gusty Winds')).toBe('thunder');
    expect(wxKind('Light Rain')).toBe('rain');
    expect(wxKind('Showers')).toBe('rain');
    expect(wxKind('Partly Cloudy (Day)')).toBe('cloud');
    expect(wxKind('Fair (Night)')).toBe('fair');
    expect(wxKind('Ribut petir menyeluruh')).toBe('thunder');
    expect(wxKind('Hujan di beberapa tempat')).toBe('rain');
    expect(wxKind('Tiada Hujan')).toBe('fair');
    expect(wxKind('')).toBeNull();
  });
});

describe('wxAt', () => {
  it('uses the NEA 2-hour forecast inside its window, for that crossing', () => {
    expect(wxAt(W, 'causeway', sg('2026-12-16T18:00'))).toEqual({ kind: 'thunder', src: 'sg' });
    expect(wxAt(W, 'second_link', sg('2026-12-16T18:00'))).toEqual({ kind: 'cloud', src: 'sg' });
  });
  it('outside it, the Johor Bahru morning / afternoon / night forecast', () => {
    expect(wxAt(W, 'causeway', sg('2026-12-16T20:00'))).toEqual({ kind: 'thunder', src: 'jb' });
    expect(wxAt(W, 'causeway', sg('2026-12-17T09:00'))).toEqual({ kind: 'rain', src: 'jb' });
    expect(wxAt(W, 'causeway', sg('2026-12-17T15:00'))).toEqual({ kind: 'fair', src: 'jb' });
    expect(wxAt(W, 'causeway', sg('2026-12-20T15:00'))).toBeNull();
    expect(wxAt(undefined, 'causeway', sg('2026-12-17T15:00'))).toBeNull();
  });
});

describe('wxAt with NEA 24-hour periods', () => {
  const w = {
    sg: { start: '2026-12-18T05:00:00Z', end: '2026-12-18T07:00:00Z', causeway: 'Cloudy', second_link: 'Cloudy' },
    sg24: [{ start: '2026-12-18T04:00:00Z', end: '2026-12-18T10:00:00Z', causeway: 'Thundery Showers', second_link: 'Partly Cloudy (Day)' }],
    jb: [{ date: '2026-12-18', am: 'Tiada hujan', pm: 'Hujan', night: 'Hujan' }],
  };
  it('uses the 2-hour forecast first, then the 24-hour period for that area (marked sg24: it marks the bars but does not raise them)', () => {
    expect(wxAt(w, 'causeway', Date.parse('2026-12-18T06:00:00Z'))).toEqual({ kind: 'cloud', src: 'sg' });
    expect(wxAt(w, 'causeway', Date.parse('2026-12-18T08:30:00Z'))).toEqual({ kind: 'thunder', src: 'sg24' });
    expect(wxAt(w, 'second_link', Date.parse('2026-12-18T08:30:00Z'))).toEqual({ kind: 'cloud', src: 'sg24' });
  });
  it('falls back to MET Malaysia past the NEA periods', () => {
    expect(wxAt(w, 'causeway', Date.parse('2026-12-18T10:30:00Z'))).toEqual({ kind: 'rain', src: 'jb' });
  });
});

describe('wxNow', () => {
  const now = Date.parse('2026-12-18T06:00:00Z'); // 2 pm SGT
  const base = {
    sg: { start: '2026-12-18T05:30:00Z', end: '2026-12-18T07:30:00Z', causeway: 'Thundery Showers', second_link: 'Partly Cloudy (Day)' },
    sg24: [{ start: '2026-12-18T04:00:00Z', end: '2026-12-18T10:00:00Z', causeway: 'Thundery Showers', second_link: 'Thundery Showers' }],
    temp: { at: '2026-12-18T05:58:00Z', causeway: 33.2, second_link: 31.9 },
  };
  const rain = (mm: number) => ({ at: '2026-12-18T05:55:00Z', causeway: mm, second_link: 0 });
  it('dry now, with the forecast shower as "likely until"', () => {
    expect(wxNow(base, rain(0), 'causeway', now)).toEqual({ sky: 'cloud', fc: 'thunder', temp: 33, raining: false, likely: { kind: 'thunder', until: '2026-12-18T07:30:00.000Z' }, later: null });
  });
  it('raining now when the nearby gauges measure rain, and no "likely" on top', () => {
    expect(wxNow(base, rain(0.6), 'causeway', now)).toMatchObject({ raining: true, likely: null });
  });
  it('fair now, with showers expected later from the 24-hour period', () => {
    expect(wxNow(base, rain(0), 'second_link', now)).toEqual({ sky: 'cloud', fc: 'cloud', temp: 32, raining: false, likely: null, later: { kind: 'thunder', from: '2026-12-18T07:30:00.000Z' } });
  });
  it('says nothing it does not know: old readings are left out', () => {
    const old = { ...base, temp: { at: '2026-12-18T04:00:00Z', causeway: 33, second_link: 31 } };
    const r = wxNow(old, { at: '2026-12-18T04:00:00Z', causeway: 0, second_link: 0 }, 'causeway', now);
    expect(r.temp).toBeNull();
    expect(r.raining).toBeNull();
  });
  it('raining under a thundery 2-hour forecast keeps the forecast kind (for the thunder icon)', () => {
    expect(wxNow(base, rain(0.6), 'causeway', now).fc).toBe('thunder');
  });
  it('a wet 24-hour period already under way, with no current 2-hour forecast, is "likely until" its end', () => {
    const noSg = { sg24: base.sg24, temp: base.temp };
    expect(wxNow(noSg, rain(0), 'causeway', now)).toMatchObject({ likely: { kind: 'thunder', until: '2026-12-18T10:00:00.000Z' }, later: null });
  });
  it('ignores 24-hour periods that start after midnight: the line only gives a time, so it must mean today', () => {
    const late = Date.parse('2026-12-18T14:00:00Z'); // 10 pm SGT
    const w = {
      sg: { start: '2026-12-18T13:30:00Z', end: '2026-12-18T15:30:00Z', causeway: 'Fair (Night)', second_link: 'Fair (Night)' },
      sg24: [{ start: '2026-12-18T22:00:00Z', end: '2026-12-19T04:00:00Z', causeway: 'Showers', second_link: 'Showers' }],
    };
    expect(wxNow(w, null, 'causeway', late).later).toBeNull();
  });
});

describe('the picture beside the weather line', () => {
  const dry = { raining: false, fc: 'cloud' as const, sky: 'cloud' as const, likely: null, later: null };
  it('rain now or on the way: the rain or thunder cloud', () => {
    expect(wxPicture({ ...dry, raining: true }, true)).toBe('rain');
    expect(wxPicture({ ...dry, raining: true, fc: 'thunder' }, true)).toBe('thunder');
    expect(wxPicture({ ...dry, likely: { kind: 'rain' } }, true)).toBe('rain');
    expect(wxPicture({ ...dry, later: { kind: 'thunder' } }, true)).toBe('thunder');
  });
  it('no rain in sight: never a rain cloud', () => {
    expect(wxPicture(dry, true)).toBe('cloud');
    expect(wxPicture({ ...dry, sky: 'fair' }, true)).toBe('fair');
    expect(wxPicture({ ...dry, sky: 'fair' }, false)).toBe('night');
    expect(wxPicture({ ...dry, sky: null }, true)).toBe('cloud');
  });
});
