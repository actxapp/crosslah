import { describe, expect, it } from 'vitest';
import { goOn, type Feed, type Notice, type OnwardDoc, type OnwardLive, type Way } from './onward';
import { boxFor, mrtTrouble, slowLines, troubleFinder } from './trouble';

const at = (s: string) => Date.parse(`${s}:00+08:00`);
const NOW = at('2027-01-01T13:20'), S = NOW / 1000;
const feed: Feed = { from: '20261202', until: '20270401', changed: null, checked: '2027-01-01T04:45:00+08:00', etag: null };
const way = (svc: string, place: string, step: number, ride: number, f: 'jb' | 'ktm' = 'jb'): Way => {
  const t = Array.from({ length: Math.floor(1440 / step) }, (_, i): [number, number] => [i * step, i * step + ride]);
  const run = [{ from: '20261202', until: '20270401', days: 127, t }];
  return { id: `${svc}-${place}`, feed: f, svc, hub: 'jbs', place, out: run, back: run };
};
const SS = way('SS', 'kulai', 30, 43, 'ktm'), J30 = way('J30', 'kulai', 15, 69), J11 = way('J11', 'austin', 30, 48);
const doc: OnwardDoc = { v: 1, feeds: { jb: feed, ktm: feed }, ways: [SS, J30, J11] };
const live = (o: Partial<OnwardLive> = {}): OnwardLive => ({ at: '', jb: { at: S - 30, up: S - 7200 }, seen: { J30: S - 30, J11: S - 600 }, hub: {}, ride: {}, notice: null, ...o });
const note = (o: Partial<Notice> = {}): Notice => ({ id: 'n', text: 'No trains between Kempas and Kulai', url: 'https://www.ktmb.com.my/', kind: 'off', svc: ['SS'], place: null, at: '2027-01-01T05:20:00Z', until: '2027-01-01T10:00:00Z', ...o });
const kinds = (w: Way, l: OnwardLive | null, o: { now?: number; leave?: number; d?: OnwardDoc; warn?: unknown } = {}) => {
  const now = o.now ?? NOW, leave = o.leave ?? now + 600e3;
  return troubleFinder(o.d ?? doc, l, { warn: o.warn } as never, now)(w, { leave, arrive: leave + 40 * 60e3, day: '20270101' }).map((t) => `${t.kind}:${t.by}`);
};

describe('the owner’s notice', () => {
  it('touches its own services, or all of them, until its end', () => {
    expect(kinds(SS, live({ notice: note() }))).toEqual(['off:owner']);
    expect(kinds(J30, live({ notice: note() }))).toEqual([]);
    expect(kinds(J30, live({ notice: note({ svc: ['*'], kind: 'slow' }) }))).toEqual(['slow:owner']);
    expect(kinds(SS, live({ notice: note() }), { now: at('2027-01-01T18:00') })).toEqual([]);
  });
  it('only its place, when it names one', () => {
    expect(kinds(SS, live({ notice: note({ place: 'kempas' }) }))).toEqual([]);
    expect(kinds(SS, live({ notice: note({ place: 'kulai' }) }))).toEqual(['off:owner']);
  });
  it('a ride after its end is not touched', () => expect(kinds(SS, live({ notice: note() }), { leave: at('2027-01-01T18:10') })).toEqual([]));
});

describe('a bus nobody has seen', () => {
  const gone = { seen: { J30: S - 30 } };
  it('when 3 or more were due in the last hour and the feed showed none', () => {
    expect(kinds(J11, live(gone))).toEqual(['unseen:bus']);
    expect(kinds(J11, live({ seen: { J11: S - 3500 } }))).toEqual([]);
    expect(kinds(J11, live({ seen: { J11: S - 3700 } }))).toEqual(['unseen:bus']);
  });
  it('never while the feed is down, old, or has not answered for a whole hour yet', () => {
    expect(kinds(J11, null)).toEqual([]);
    expect(kinds(J11, live({ ...gone, jb: { at: S - 700, up: S - 7200 } }))).toEqual([]);
    expect(kinds(J11, live({ ...gone, jb: { at: S - 30, up: S - 3000 } }))).toEqual([]);
    expect(kinds(J11, live({ ...gone, jb: { at: 0, up: 0 } }))).toEqual([]);
  });
  it('not for a route with fewer due, a train, or a trip much later', () => {
    expect(kinds(way('J33', 'bukitindah', 120, 35), live(gone))).toEqual([]);
    expect(kinds(SS, live({ seen: {} }))).toEqual([]);
    expect(kinds(J11, live(gone), { leave: NOW + 3 * 3600e3 })).toEqual([]);
  });
});

describe('weather and old timetables', () => {
  const w = (place: string, from: string, until: string) => [{ title_en: 'Continuous Rain Warning', title_bm: 'Amaran Hujan Berterusan', from, until, at: [place] }];
  it('a land warning that is on while you ride, for where the place is', () => {
    const on = w('kulai', '2027-01-01T05:00:00Z', '2027-01-01T08:00:00Z');
    expect(kinds(J30, live(), { warn: on })).toEqual(['slow:met']);
    expect(kinds(J11, live(), { warn: on })).toEqual([]); // Kulai is not on the way to Austin
    expect(kinds(J30, live(), { warn: w('jb', '2027-01-01T05:00:00Z', '2027-01-01T08:00:00Z') })).toEqual(['slow:met']); // every ride starts in JB
    expect(kinds(J30, live(), { warn: w('kulai', '2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z') })).toEqual([]);
  });
  it('a timetable past its end or not checked for 3 days', () => {
    const d = { ...doc, feeds: { ...doc.feeds, ktm: { ...feed, until: '20261231' } } };
    expect(kinds(SS, live(), { d })).toEqual(['old:file']);
  });
  it('the worst one first', () => {
    expect(kinds(SS, live({ notice: note() }), { warn: w('jb', '2027-01-01T05:00:00Z', '2027-01-01T08:00:00Z') })).toEqual(['off:owner', 'slow:met']);
  });
});

describe('what it does to the choices', () => {
  it('a train that is not running drops below, and the next one is the best way', () => {
    const go = (l: OnwardLive) => { const f = troubleFinder(doc, l, null, NOW); return goOn(doc, l, 'kulai', NOW, NOW, (w, r) => f(w, r)[0] ?? null).map((g) => g.way.svc); };
    expect(go(live())).toEqual(['SS', 'J30']);
    expect(go(live({ notice: note() }))).toEqual(['J30', 'SS']);
    expect(go(live({ notice: note({ kind: 'slow' }) }))).toEqual(['SS', 'J30']);
  });
});

describe('the yellow box', () => {
  const t = (kind: 'off' | 'slow' | 'unseen' | 'old', by = 'owner', text = kind) => ({ kind, by, text }) as never;
  it('only for what does not run or has no times: the worst first, then how many more', () => {
    expect(boxFor([t('slow'), t('old', 'file'), t('off')])).toEqual({ first: t('off'), more: 1 });
    expect(boxFor([t('unseen', 'bus')])).toBeNull();
    expect(boxFor([t('slow')])).toBeNull();
    expect(boxFor([t('off'), t('off')])).toEqual({ first: t('off'), more: 0 }); // the same one on two routes
  });
  it('buses and trains that are both out of date are two things', () => {
    const d = { ...doc, feeds: { jb: { ...feed, until: '20261231' }, ktm: { ...feed, until: '20261231' } } }, f = troubleFinder(d, live(), null, NOW);
    expect(boxFor([SS, J30, J11].flatMap((w) => f(w, null)))).toMatchObject({ first: { kind: 'old', feed: 'ktm' }, more: 1 });
  });
  it('slower ones are lines under the choices, each once', () => expect(slowLines([t('slow'), t('slow'), t('off'), t('slow', 'met')])).toHaveLength(2));
});

describe('MRT trouble on the way home', () => {
  const adv = { mrt: { NS: 'NS7,NS8', DT: 'DT1' }, generated_at: new Date(NOW - 60e3).toISOString() } as never;
  it('only for the lines of that way', () => {
    expect(mrtTrouble(adv, 'NS,CC', NOW)).toMatchObject([{ kind: 'slow', by: 'lta', line: 'NS', text: 'NS7,NS8' }]);
    expect(mrtTrouble(adv, 'EW', NOW)).toEqual([]);
  });
  it('unknown, not fine, when LTA did not answer or the file is old', () => {
    expect(mrtTrouble({ generated_at: new Date(NOW).toISOString() } as never, 'NS', NOW)).toBeNull();
    expect(mrtTrouble({ ...(adv as object), generated_at: new Date(NOW - 20 * 60e3).toISOString() } as never, 'NS', NOW)).toBeNull();
    expect(mrtTrouble(null, 'NS', NOW)).toBeNull();
  });
});
