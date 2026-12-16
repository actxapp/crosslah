import { describe, expect, it } from 'vitest';
import { wxAt, wxKind } from './weather';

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
