import { describe, expect, it } from 'vitest';
import { johorWarnings, mrtTrouble } from './warnings';

const now = Date.parse('2027-01-01T14:00:00+08:00');
const w = (title_en: string, text_en: string, valid_from: string | null = '2027-01-01T13:00:00', valid_to: string | null = '2027-01-01T16:00:00') =>
  ({ warning_issue: { issued: '2027-01-01T13:15:00', title_bm: 'Amaran', title_en }, valid_from, valid_to, text_en });

describe('johorWarnings', () => {
  it('keeps a land warning that names a district on the way, with its own end time', () => {
    const rain = w('Continuous Rain Warning', 'Continuous rain is expected to occur over the states of Pahang (Rompin) • Johor (Kota Tinggi, Mersing, Kulai and Johor Bahru) • Sarawak: Kuching until Saturday', '2027-01-01T00:00:00', '2027-01-02T23:59:59');
    expect(johorWarnings([rain], now)).toEqual([{ title_en: 'Continuous Rain Warning', title_bm: 'Amaran', from: '2026-12-31T16:00:00.000Z', until: '2027-01-02T15:59:59.000Z', at: ['jb', 'kulai'] }]);
  });
  it('all of Johor means every place', () => {
    expect(johorWarnings([w('Thunderstorms Warning', 'Thunderstorms are expected over the states of Melaka • Johor until 4:00 PM')], now)[0].at).toEqual(['jb', 'kulai', 'kluang']);
  });
  it('leaves out other states, far districts, the sea, and "No Advisory"', () => {
    expect(johorWarnings([
      w('Thunderstorms Warning', 'expected over the states of Perak (Kinta) • Pahang (Pekan) until 4:00 PM'),
      w('Thunderstorms Warning', 'expected over the states of Johor (Mersing) until 4:00 PM'),
      w('Strong Winds and Rough Seas Warning', 'expected over the waters of Selangor • East Johor • Johor until 2:00 PM'),
      w('Thunderstorms Warning', 'expected over the waters of Johor until 2:00 PM'),
      w('No Advisory', 'No Tropical Cyclone system is observed', null, null),
    ], now)).toEqual([]);
  });
  it('leaves out one that is over, and one more than a day ahead', () => {
    const t = 'expected over the states of Johor until 4:00 PM';
    expect(johorWarnings([w('Thunderstorms Warning', t, '2027-01-01T09:00:00', '2027-01-01T13:59:00'), w('Heavy Rain Warning', t, '2027-01-03T00:00:00', '2027-01-04T00:00:00')], now)).toEqual([]);
  });
  it('keeps one of each kind: the one that ends last', () => {
    const t = 'expected over the states of Johor until 4:00 PM';
    const r = johorWarnings([w('Thunderstorms Warning', t), w('Thunderstorms Warning', t, '2027-01-01T13:00:00', '2027-01-01T17:00:00')], now);
    expect(r).toHaveLength(1);
    expect(r[0].until).toBe('2027-01-01T09:00:00.000Z');
  });
  it('an answer that is not a list is no warning', () => expect(johorWarnings({ error: 'x' }, now)).toEqual([]));
});

describe('mrtTrouble', () => {
  const train = { value: { Status: 2, AffectedSegments: [
    { Line: 'NSL', Direction: 'Jurong East', Stations: 'NS7,NS8', FreePublicBus: 'NS7,NS8', FreeMRTShuttle: '' },
    { Line: 'NSL', Direction: 'Marina South Pier', Stations: 'NS9' }, { Line: 'DTL', Direction: 'Both', Stations: 'DT1,DT2' }] } };
  it('every line with trouble, by the code the timetable uses, with the stations', () => {
    expect(mrtTrouble(train)).toEqual({ NS: 'NS7,NS8,NS9', DT: 'DT1,DT2' });
  });
  it('the branch lines and LRTs too', () => {
    const l = (Line: string) => ({ value: { AffectedSegments: [{ Line, Stations: 'X' }] } });
    expect(Object.keys(Object.assign({}, ...['EWL', 'CGL', 'NEL', 'CCL', 'CEL', 'TEL', 'BPL', 'SLRT', 'PLRT'].map((x) => mrtTrouble(l(x)))))).toEqual(['EW', 'CG', 'NE', 'CC', 'TE', 'BP', 'SK', 'PG']);
  });
  it('nothing when all runs or LTA does not answer', () => { expect(mrtTrouble(null)).toEqual({}); expect(mrtTrouble({ value: { Status: 1, AffectedSegments: [] } })).toEqual({}); });
});
