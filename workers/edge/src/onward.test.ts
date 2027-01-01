import { describe, expect, it } from 'vitest';
import type { Way } from '../../../apps/web/src/lib/onward';
import type { Vehicle } from './gtfsrt';
import { liveOk, noticeNow, nextDoc, shown, track, type LiveDoc } from './onward';

const T0 = Date.parse('2027-01-01T14:00:00+08:00') / 1000;
const JBS: [number, number] = [1.46352, 103.76496], KULAI: [number, number] = [1.66247, 103.59879], KSL: [number, number] = [1.48571, 103.76297], FAR: [number, number] = [1.60, 103.65];
const bus = (id: string, [lat, lng]: [number, number], ts: number, route = 'J30CWLMYJB'): Vehicle => ({ id, route, lat, lng, ts });
/** runs the tracker over reads: [seconds after T0, buses] */
const run = (reads: [number, Vehicle[]][], prev: LiveDoc | null = null) => reads.reduce<LiveDoc | null>((d, [s, v]) => track(d, v, T0 + s), prev)!;

describe('what the live feed tells', () => {
  it('notes when each route was last seen, and since when the feed has answered', () => {
    const d = run([[0, [bus('a', FAR, T0 - 30)]], [60, [bus('b', KSL, T0 + 40, 'J100CWLMYJB')]]]);
    expect(d.seen).toEqual({ J30: T0 - 30, J100: T0 + 40 });
    expect(d.jb).toEqual({ at: T0 + 40, up: T0 - 30 });
  });
  it('a gap of more than 10 minutes starts the count again', () => {
    const d = run([[0, [bus('a', FAR, T0)]], [660, [bus('a', FAR, T0 + 660)]]]);
    expect(d.jb).toEqual({ at: T0 + 660, up: T0 + 660 });
  });
  it('no buses, or only positions over 10 minutes old, change nothing: the feed counts as down', () => {
    const a = run([[0, [bus('a', FAR, T0)]]]);
    expect(track(a, [], T0 + 700).jb).toEqual(a.jb);
    expect(track(a, [bus('a', FAR, T0 + 30)], T0 + 700).jb).toEqual(a.jb);
    expect(track(null, [], T0).jb).toEqual({ at: 0, up: 0 });
  });
  it('leaves out routes that serve none of our places', () => {
    expect(run([[0, [bus('a', FAR, T0, 'J205CWLMYJB')]]]).seen).toEqual({});
  });
  it('says since when a bus stands at JB Sentral', () => {
    const d = run([[0, [bus('a', JBS, T0)]], [60, [bus('a', JBS, T0 + 60)]], [120, [bus('a', JBS, T0 + 120), bus('b', JBS, T0 + 120)]]]);
    expect(d.hub).toEqual({ 'jbs:J30': [T0, T0 + 120] });
    expect(run([[180, [bus('b', JBS, T0 + 180), bus('a', FAR, T0 + 180)]]], d).hub).toEqual({ 'jbs:J30': [T0 + 120] });
  });
});

describe('measured rides', () => {
  const trip = (start: number, mins: number, id = 'a'): [number, Vehicle[]][] => [
    [start, [bus(id, JBS, T0 + start)]],
    ...[60, 600, 1200, 1800, 2400, 3000, 3500].map((s): [number, Vehicle[]] => [start + s, [bus(id, FAR, T0 + start + s)]]),
    [start + mins * 60 + 30, [bus(id, KULAI, T0 + start + mins * 60 + 30)]]];
  it('from leaving JB Sentral to reaching the place', () => {
    const d = run(trip(0, 70));
    expect(d.m.rides['J30-kulai'].map(([, m]) => m)).toEqual([70]);
  });
  it('a place the bus drives past between two reads still counts', () => {
    // J100: 200 m before the stop, then 400 m after it, a minute apart
    const before: [number, number] = [1.48391, 103.76297], after: [number, number] = [1.48931, 103.76297];
    const d = run([[0, [bus('k', JBS, T0, 'J100CWLMYJB')]], [60, [bus('k', [1.47, 103.764], T0 + 60, 'J100CWLMYJB')]], [600, [bus('k', before, T0 + 600, 'J100CWLMYJB')]], [660, [bus('k', after, T0 + 660, 'J100CWLMYJB')]]]);
    expect(d.m.rides['J100-ksl']).toHaveLength(1);
    expect(d.m.rides['J100-ksl'][0][1]).toBeCloseTo(9.8, 0);
  });
  it('shows the middle one, and only from the eighth on', () => {
    let d: LiveDoc | null = null;
    for (let i = 0; i < 7; i++) d = run(trip(i * 7200, 60 + i), d);
    expect(d!.ride).toEqual({});
    d = run(trip(7 * 7200, 67), d);
    expect(d.ride['J30-kulai']).toBe(64);
  });
  it('a bus not seen for half an hour is forgotten, so its next sighting is no ride', () => {
    const d = run([[0, [bus('a', JBS, T0)]], [60, [bus('a', FAR, T0 + 60)]], [1900, [bus('z', FAR, T0 + 1900)]], [3600, [bus('a', KULAI, T0 + 3600)]]]);
    expect(d.m.rides['J30-kulai']).toBeUndefined();
  });
});

describe('is the live guess right often enough', () => {
  const way: Way = { id: 'J30-kulai', feed: 'jb', svc: 'J30', hub: 'jbs', place: 'kulai', back: [],
    out: [{ from: '20261202', until: '20270401', days: 127, t: Array.from({ length: 96 }, (_, i) => [i * 15, i * 15 + 69]) }] };
  /** n buses that come 5 min before a departure and leave `late` minutes after it */
  const left = (n: number, late: (i: number) => number) => ({ 'jbs:J30': Array.from({ length: n }, (_, i): [number, number] => [T0 + i * 900 - 300, T0 + i * 900 + late(i) * 60]) });
  it('needs 10 guesses, 8 in 10 of them within 3 minutes', () => {
    expect(liveOk([way], left(9, () => 1))).toEqual([]);
    expect(liveOk([way], left(10, () => 1))).toEqual(['jbs:J30']);
    expect(liveOk([way], left(10, (i) => (i < 2 ? 6 : 1)))).toEqual(['jbs:J30']);
    expect(liveOk([way], left(10, (i) => (i < 3 ? 6 : 1)))).toEqual([]);
  });
  it('the tracker keeps when each bus came and left', () => {
    const d = run([[0, [bus('a', JBS, T0)]], [300, [bus('a', JBS, T0 + 300)]], [360, [bus('a', FAR, T0 + 360)]]]);
    expect(d.m.left).toEqual({ 'jbs:J30': [[T0, T0 + 330]] });
  });
});

describe('the owner’s notice', () => {
  const n = { id: 'n1', text: 'No shuttle trains until 6 pm', url: 'https://www.ktmb.com.my/', kind: 'off', svc: ['SS'], place: null, at: '2027-01-01T05:00:00Z', until: '2027-01-01T10:00:00Z' };
  it('shows until its end time, then goes by itself', () => {
    expect(noticeNow(n, Date.parse('2027-01-01T09:59:00Z'))).toEqual(n);
    expect(noticeNow(n, Date.parse('2027-01-01T10:00:00Z'))).toBeNull();
  });
  it('anything that does not look like a notice is none', () => {
    for (const x of [null, {}, { ...n, until: 'x' }, { ...n, text: 5 }, { ...n, svc: 'SS' }, { ...n, kind: 'boom' }, { ...n, url: 'javascript:alert(1)' }]) expect(noticeNow(x, Date.parse('2027-01-01T06:00:00Z'))).toBeNull();
  });
});

describe('what visitors get', () => {
  it('the live file without the tracker’s own notes', () => {
    const d = run([[0, [bus('a', JBS, T0)]]]);
    expect(JSON.parse(shown(JSON.stringify(d)))).not.toHaveProperty('m');
    expect(JSON.parse(shown(JSON.stringify(d))).seen).toEqual(d.seen);
  });
  it('the timetable: off while the switch is off; else the newest good one with the live routes', () => {
    const doc = { v: 1, feeds: {}, ways: [{ id: 'x', out: [], back: [] }] };
    expect(nextDoc(false, doc, null, [])).toEqual({ v: 1, off: true, feeds: {}, ways: [] });
    expect(nextDoc(true, doc, null, ['jbs:J30'])).toEqual({ ...doc, live_ok: ['jbs:J30'] });
    const old = { ...doc, built: 'old' };
    expect(nextDoc(true, null, old, [])).toEqual({ ...old, live_ok: [] }); // GitHub did not answer
    expect(nextDoc(true, { v: 2 }, old, [])).toEqual({ ...old, live_ok: [] });
    expect(nextDoc(true, null, { v: 1, off: true, feeds: {}, ways: [] }, [])).toBeNull(); // nothing to show yet: try again next time
  });
  it('a file the app could not read is not taken', () => {
    const w = { id: 'x', out: [], back: [] }, old = { v: 1, built: 'old', feeds: {}, ways: [w] } as never;
    for (const bad of [{ v: 1, ways: [w] }, { v: 1, feeds: {}, ways: [{ id: 'x', out: [] }] }, { v: 1, feeds: {}, ways: [null] }, 'x'])
      expect(nextDoc(true, bad, old, [])).toMatchObject({ built: 'old' });
  });
  it('keeps Singapore’s part when a new file comes without it', () => {
    const w = { id: 'x', out: [], back: [] }, sg = { mrt: { stations: [], from: {} }, sgbus: { 950: [] }, bay: { 950: [] } };
    const old = { v: 1, feeds: { jb: 1, mrt: 2, sgbus: 3 }, ways: [w], ...sg } as never, got = { v: 1, built: 'new', feeds: { jb: 9 }, ways: [w] };
    expect(nextDoc(true, got, old, [])).toEqual({ ...got, feeds: { jb: 9, mrt: 2, sgbus: 3 }, ...sg, live_ok: [] });
    const fresh = { ...got, feeds: { jb: 9, mrt: 8, sgbus: 8 }, mrt: { stations: [['NS7', 'Kranji']], from: {} }, sgbus: { 160: [] }, bay: { 160: [] } };
    expect(nextDoc(true, fresh, old, [])).toEqual({ ...fresh, live_ok: [] });
  });
});
