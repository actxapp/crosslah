import { describe, expect, it } from 'vitest';
import { boardRows, busBase, dueLastHour, feedState, goOn, inDate, lastBack, lastMrt, nextRuns, noChange, planBack, planHome, planOut, runsAt, startsLater, tripRuns, walkBase, type Feed, type Mrt, type OnwardDoc, type OnwardLive, type Run, type Way } from './onward';
import type { JourneyOption, Leg } from './types';
import { troubleFinder } from './trouble';

const at = (s: string) => Date.parse(`${s}:00+08:00`);
const hm = (ms: number) => new Date(ms + 8 * 3600e3).toISOString().slice(5, 16);
const daily = (t: [number, number][], o: Partial<Run> = {}): Run => ({ from: '20261202', until: '20270401', days: 127, t, ...o });
const way = (out: Run[], back: Run[] = []): Way => ({ id: 'J30-kulai', feed: 'jb', svc: 'J30', hub: 'jbs', place: 'kulai', out, back });

describe('nextRuns', () => {
  it('gives the next ones in order, with when they arrive', () => {
    const r = nextRuns(way([daily([[825, 894], [840, 909], [855, 924]])]).out, at('2027-01-01T13:46'), 2);
    expect(r.map((x) => [hm(x.leave), hm(x.arrive)])).toEqual([['01-01T14:00', '01-01T15:09'], ['01-01T14:15', '01-01T15:24']]);
  });
  it('a 24:15 bus of yesterday is the next one at 12.05 am', () => {
    const r = nextRuns([daily([[360, 400], [1455, 1524]])], at('2027-01-02T00:05'), 2);
    expect(r.map((x) => hm(x.leave))).toEqual(['01-02T00:15', '01-02T06:00']);
    expect(r[0].day).toBe('20270101');
  });
  it('with nothing left today it gives tomorrow’s first', () => {
    expect(hm(nextRuns([daily([[380, 423], [1235, 1278]])], at('2027-01-01T21:00'), 1)[0].leave)).toBe('01-02T06:20');
  });
  it('keeps to the days of the week, the days taken out and the days added', () => {
    const fss = [daily([[790, 813]], { days: 0b1100001, add: ['20270104'], skip: ['20270102'] })]; // Fri, Sat, Sun
    expect(nextRuns(fss, at('2027-01-01T00:00'), 4).map((x) => x.day)).toEqual(['20270101', '20270103', '20270104', '20270108']);
  });
  it('two timetables with their own days make one list', () => {
    const r = nextRuns([daily([[700, 723], [825, 848]]), daily([[790, 813]], { days: 0b1100001 })], at('2027-01-01T11:00'), 3);
    expect(r.map((x) => hm(x.leave).slice(6))).toEqual(['11:40', '13:10', '13:45']);
  });
  it('is empty outside the timetable’s dates', () => {
    expect(nextRuns([daily([[700, 723]], { until: '20270105' })], at('2027-01-06T00:00'), 3)).toEqual([]);
  });
});

describe('feedState', () => {
  const f = (o: Partial<Feed>): Feed => ({ from: '20261202', until: '20270401', changed: null, checked: '2027-01-01T04:45:00+08:00', etag: null, ...o });
  const now = at('2027-01-03T10:00');
  it('is fine while checked within 3 days and not past its end', () => {
    expect(feedState('jb', f({}), now)).toBe('ok');
    expect(feedState('jb', f({}), at('2027-01-04T05:00'))).toBe('old');
    expect(feedState('ktm', f({ until: '20270105', checked: '2027-01-05T12:45:00+08:00' }), at('2027-01-05T23:00'))).toBe('ok');
    expect(feedState('ktm', f({ until: '20270105', checked: '2027-01-05T12:45:00+08:00' }), at('2027-01-06T04:00'))).toBe('old');
  });
  it('a refused newer file is not by itself old: the last good one still runs', () => expect(feedState('jb', f({ problem: 'x' }), now)).toBe('ok'));
  it('the MRT and LTA bus parts have 45 days; a missing one is old', () => {
    expect(feedState('mrt', f({ until: '20271231' }), at('2027-02-10T00:00'))).toBe('ok');
    expect(feedState('mrt', f({ until: '20271231' }), at('2027-02-20T00:00'))).toBe('old');
    expect(feedState('sgbus', f({ until: null }), now)).toBe('ok');
    expect(feedState('mrt', undefined, now)).toBe('old');
  });
});

// ---------- planning ----------
const ok = (until: string): Feed => ({ from: '20261202', until, changed: null, checked: '2027-01-01T04:45:00+08:00', etag: null });
const W = (id: string, out: [number, number][], o: Partial<Way> = {}, back: [number, number][] = []): Way => {
  const [svc, place] = id.split('@')[0]!.split('-') as [string, string];
  return { id, feed: 'jb', svc, hub: 'jbs', place, out: [daily(out)], back: [daily(back)], ...o };
};
const every = (step: number, ride: number, from = 0): [number, number][] => Array.from({ length: Math.ceil((1440 - from) / step) }, (_, i) => [from + i * step, from + i * step + ride]);
const SS = W('SS-kulai', [[710, 753], [840, 883], [1085, 1128]], { feed: 'ktm' }, [[1081, 1122], [1141, 1182]]);
const ETS = W('ETS-kulai', [[700, 723], [825, 848]], { feed: 'ktm' });
const J30 = W('J30-kulai', every(15, 69, 5));
const DOC: OnwardDoc = { v: 1, feeds: { jb: ok('20270401'), ktm: ok('20270105') }, ways: [SS, ETS, J30], live_ok: ['jbs:J30'] };
const NOW = at('2027-01-01T12:10'), S = NOW / 1000;
const LIVE: OnwardLive = { at: '', jb: { at: S - 30, up: S - 7200 }, seen: { J30: S - 30 }, hub: {}, ride: {}, notice: null };

const hw = { peak: 8, off: 12, peak_only: false };
const LEGS: Leg[] = [{ t: 'wait', z: 'st_kranji_mrt', route: '170X', q: null, hw }, { t: 'ride', min: 18 }, { t: 'ciq', z: 'sg_woodlands_dep' }, { t: 'wait', z: 'st_wdl_bay_jb', route: '170X', q: null, hw },
  { t: 'bridge', z: 'causeway_sg_jb', min: 6 }, { t: 'ride', min: 2 }, { t: 'ciq', z: 'my_bsi_arr' }];
const opt = (o: Partial<JourneyOption> = {}): JourneyOption => ({ id: 'a|170X', dir: 'sg_to_jb', from: 'sg_north', to: 'my_jb_city', crossing: 'causeway', routes: ['170X'], board: 'st_kranji_mrt', alight: 'st_bsi_bay_jb', legs: LEGS, headline: null, ...o });
const base = busBase(opt(), [6, 18, 21, 4, 6, 2, 27])!;

describe('the whole trip out', () => {
  it('adds up step by step: 12.10 at Kranji, 1.40 at JB Sentral, the 2.00 train, Kulai at 2.43', () => {
    const [p] = planOut({ doc: DOC, live: LIVE, bases: [base], place: 'kulai', start: NOW, now: NOW });
    expect(p!.steps.map((x) => [x.k, hm(x.at).slice(6), x.min])).toEqual([
      ['bus', '12:10', 24], ['ciq', '12:34', 21], ['bridge', '12:55', 12], ['ciq', '13:07', 27], ['walk', '13:34', 6], ['go', '14:00', 43], ['end', '14:43', 0]]);
    expect(p!.go!.way.id).toBe('SS-kulai');
    expect(p!.steps[4]!.spare).toBe(20);
    expect(p!.total).toBe(153);
  });
  it('the other ways follow by when they arrive; the ticket train is never first', () => {
    const ps = planOut({ doc: DOC, live: LIVE, bases: [base], place: 'kulai', start: NOW, now: NOW });
    expect(ps.map((p) => p.go!.way.svc)).toEqual(['SS', 'ETS', 'J30']); // ETS 1.45 pm gets there first
    expect(ps.map((p) => p.go!.ticket)).toEqual([false, true, false]);
  });
  it('leaves 2 minutes to board', () => {
    const tight = { ...DOC, ways: [W('J100-ksl', [[821, 831], [836, 846]])] }; // JB Sentral at 13:40, a bus at 13:41
    expect(hm(planOut({ doc: tight, live: LIVE, bases: [base], place: 'ksl', start: NOW, now: NOW })[0]!.go!.ride!.leave).slice(6)).toBe('13:56');
  });
  it('takes the quickest way over', () => {
    const slow = busBase(opt({ id: 'b', routes: ['CW1'] }), [12, 18, 21, 9, 6, 2, 27])!;
    expect(planOut({ doc: DOC, live: LIVE, bases: [slow, base], place: 'kulai', start: NOW, now: NOW })[0]!.base.routes).toEqual(['170X']);
  });
  it('a measured ride replaces the timetable’s', () => {
    const p = planOut({ doc: { ...DOC, ways: [J30] }, live: { ...LIVE, ride: { 'J30-kulai': 80 } }, bases: [base], place: 'kulai', start: NOW, now: NOW })[0]!;
    expect(p.steps.at(-2)!.min).toBe(80);
  });
  it('leaving later stretches the checkpoints, not the rides', () => {
    const b = busBase(opt(), [6, 18, 21, 4, 6, 2, 27], 20)!;
    expect(b.steps.map((x) => x.min)).toEqual([24, 29, 14, 37]);
    expect(b.min).toBe(base.min + 20);
    expect(busBase(opt(), [6, 18, 21, 4, 6, 2, 27], -200)!.min).toBeGreaterThan(40); // never to nothing
  });
  it('nothing left today gives tomorrow’s first', () => {
    const late = at('2027-01-01T19:00'), p = planOut({ doc: { ...DOC, ways: [SS] }, live: LIVE, bases: [base], place: 'kulai', start: late, now: late })[0]!;
    expect(hm(p.go!.ride!.leave)).toBe('01-02T11:50');
    expect(p.go!.later).toBe(true);
  });
  it('an old timetable gives no times, and comes after the others', () => {
    const now = at('2027-01-06T12:10'), doc = { ...DOC, feeds: { ...DOC.feeds, jb: { ...ok('20270401'), checked: '2027-01-06T04:45:00+08:00' } } };
    const ps = planOut({ doc, live: LIVE, bases: [base], place: 'kulai', start: now, now });
    expect(ps.map((p) => [p.go!.way.svc, p.go!.state, p.go!.ride, p.arrive])).toEqual([['J30', 'ok', expect.anything(), expect.any(Number)], ['SS', 'old', null, null], ['ETS', 'old', null, null]]);
  });
  it('a train that does not run gets no time, no steps and no way', () => {
    const off = (w: Way) => (w.svc === 'SS' ? { kind: 'off', by: 'owner' } as const : null);
    const only = planOut({ doc: { ...DOC, ways: [SS] }, live: LIVE, bases: [base], place: 'kulai', start: NOW, now: NOW, troubleOf: off })[0]!;
    expect(only).toMatchObject({ arrive: null, total: null, steps: [] });
    const all = planOut({ doc: DOC, live: LIVE, bases: [base], place: 'kulai', start: NOW, now: NOW, troubleOf: off });
    expect(all.map((p) => [p.go!.way.svc, p.total])).toEqual([['J30', expect.any(Number)], ['ETS', expect.any(Number)], ['SS', null]]);
  });
  it('on the last evening of a timetable the next train is not known, so it says to check', () => {
    const late = at('2027-01-05T22:00'), feeds = { ...DOC.feeds, ktm: { ...ok('20270105'), checked: '2027-01-05T12:45:00+08:00' } };
    const doc = { ...DOC, feeds, ways: [{ ...SS, out: [daily([[710, 753], [1085, 1128]], { until: '20270105' })] }] };
    expect(goOn(doc, LIVE, 'kulai', late, late).map((g) => [g.state, g.ride])).toEqual([['old', null]]);
    expect(boardRows(doc, LIVE, 'jbs', late)).toHaveLength(1);
    const gone = { ...DOC, ways: [W('J30-kulai', [])] }; // its file runs on for months: it simply has no trips
    expect(goOn(gone, LIVE, 'kulai', NOW, NOW)).toEqual([]);
  });
  it('the way over that is not running, or a place with no bus from JB Sentral, gives no plan', () => {
    expect(busBase(opt(), undefined)).toBeNull();
    expect(planOut({ doc: DOC, live: LIVE, bases: [], place: 'kulai', start: NOW, now: NOW })).toEqual([]);
    expect(planOut({ doc: DOC, live: LIVE, bases: [base], place: 'forestcity', start: NOW, now: NOW })).toEqual([]);
  });
  it('on foot it starts at the checkpoint', () => {
    expect(walkBase({ to: 0, first: 15, bridge: 20, second: 25, onward: 0 }).steps.map((x) => [x.k, x.min])).toEqual([['ciq', 15], ['over', 20], ['ciq', 25]]);
  });
  it('on foot later in the day: the checkpoints take the change, the walk does not', () => {
    const p = { to: 0, first: 15, bridge: 20, second: 25, onward: 0 };
    expect(walkBase(p, 'sg_to_jb', 20).steps.map((x) => x.min)).toEqual([23, 20, 37]);
    expect(walkBase(p, 'sg_to_jb', -999).min).toBe(36); // never under 40% of now
  });
});

describe('what now, at JB Sentral', () => {
  const at2 = (live: Partial<OnwardLive>, doc = DOC) => goOn(doc, { ...LIVE, ...live }, 'kulai', NOW, NOW).find((g) => g.way.svc === 'J30')!;
  it('says Live only for the departure a standing bus is there for', () => {
    expect(hm(at2({}).ride!.leave).slice(6)).toBe('12:20');
    expect(at2({}).live).toBe(false);
    expect(at2({ hub: { 'jbs:J30': [S - 120] } }).live).toBe(true); // came at 12.08, leaves at 12.20
    expect(at2({ hub: { 'jbs:J30': [S - 1200] } }).live).toBe(false); // came at 11.50: the 11.50 bus, late
  });
  it('a bus parked for the night is not Live for the first departure hours later', () => {
    const t = Date.parse('2027-01-02T02:00:00+08:00'), s = t / 1000;
    const doc = { ...DOC, ways: [way([daily([[345, 414], [360, 429]])])] };
    const g = goOn(doc, { ...LIVE, jb: { at: s - 30, up: s - 90000 }, hub: { 'jbs:J30': [s - 3600] } }, 'kulai', t, t).find((x) => x.way.svc === 'J30')!;
    expect(g.ride!.leave - t).toBeGreaterThan(30 * 60e3); expect(g.live).toBe(false);
  });
  it('not Live when the route’s guess has not been right often enough, or the feed is down', () => {
    expect(at2({ hub: { 'jbs:J30': [S - 120] } }, { ...DOC, live_ok: [] }).live).toBe(false);
    expect(at2({ hub: { 'jbs:J30': [S - 120] }, jb: { at: S - 700, up: S - 7200 } }).live).toBe(false);
  });
  it('the next one after it', () => expect(hm(at2({}).next!.leave).slice(6)).toBe('12:35'));
});

describe('boardRows', () => {
  const doc = { ...DOC, ways: [SS, ETS, J30, W('J30-skudai', every(15, 28, 5)), W('J16-tebrau@larkin', [[744, 770]], { hub: 'larkin' })] };
  it('one row per bus or train from that hub, soonest first, with every place it serves', () => {
    const r = boardRows(doc, LIVE, 'jbs', NOW);
    expect(r.map((x) => [x.svc, x.places, hm(x.go.ride!.leave).slice(6)])).toEqual([['J30', ['skudai', 'kulai'], '12:20'], ['ETS', ['kulai'], '13:45'], ['SS', ['kulai'], '14:00']]);
    expect(boardRows(doc, LIVE, 'larkin', NOW).map((x) => x.svc)).toEqual(['J16']);
  });
});

describe('dueLastHour', () => {
  it('counts the buses of both directions that were on the road', () => {
    expect(dueLastHour([W('J11-austin', every(30, 48, 20), {}, every(30, 43, 26))], NOW)).toBeGreaterThanOrEqual(3);
    expect(dueLastHour([SS], NOW)).toBe(1); // the 11.50 train, still on its way at 12.10
    expect(dueLastHour([J30], at('2027-01-01T00:02'))).toBeGreaterThan(0); // yesterday’s late ones
  });
});

describe('the way home in Singapore', () => {
  const mrt: Mrt = { stations: [['NS7', 'Kranji'], ['NS8', 'Marsiling'], ['NS9/TE2', 'Woodlands'], ['NS16', 'Ang Mo Kio']],
    from: { NS7: [null, [5, 1470, 1470, 1470, 'NS'], [7, 1474, 1474, 1474, 'NS'], [29, 1404, 1400, 1390, 'NS']], NS9: [[7, 1440, 1440, 1440, 'NS'], null, null, [26, 1410, 1405, 1400, 'NS']] } };
  it('the last train by the kind of day; on a holiday the earlier of the two', () => {
    const last = (s: string) => hm(lastMrt(mrt, 'NS7', 'NS16', at(s))!.last!);
    expect(last('2027-01-05T20:00')).toBe('01-05T23:24'); // Tuesday
    expect(last('2027-01-02T20:00')).toBe('01-02T23:20'); // Saturday
    expect(last('2027-01-03T20:00')).toBe('01-03T23:10'); // Sunday
    expect(last('2027-01-01T20:00')).toBe('01-01T23:10'); // New Year’s Day, a Friday
    const early: Mrt = { ...mrt, from: { NS7: [null, null, null, [29, 1390, 1400, 1404, 'NS']] } };
    expect(hm(lastMrt(early, 'NS7', 'NS16', at('2027-01-01T20:00'))!.last!)).toBe('01-01T23:10');
  });
  it('after midnight it is still last night’s service, and before 5.30 am there is none', () => {
    const r = (s: string) => lastMrt(mrt, 'NS7', 'NS9', at(s))!;
    expect(r('2027-01-06T00:20').gone).toBe(false); // last one 00:34
    expect(r('2027-01-06T00:40').gone).toBe(true);
    expect(r('2027-01-06T04:50').gone).toBe(true);
    expect(r('2027-01-06T05:40').gone).toBe(false);
  });
  it('knows a station by any of its codes, and nothing of one it does not know', () => {
    expect(lastMrt(mrt, 'NS7', 'TE2', NOW)!.min).toBe(7);
    expect(lastMrt(mrt, 'NS7', 'XX1', NOW)).toBeNull();
    expect(lastMrt(undefined, 'NS7', 'NS9', NOW)).toBeNull();
  });

  const home = { ...DOC, mrt, feeds: { ...DOC.feeds, mrt: ok('20271231'), sgbus: { ...ok('20271231'), until: null } }, sgbus: { '170X': [['NS7', 9]], '950': [['NS8', 8], ['NS9', 14]] },
    bay: { '170X': [[319, 1476], [347, 1474], [348, 1469]], '950': [[316, 1466], [356, 1472], [360, 1469]] } } as OnwardDoc; // LTA’s first and last bus there: workday, Saturday, Sunday
  const t = at('2027-01-05T19:30'), s = t / 1000;
  const bays = { '170X': [[s + 480, 'SDA', 1], [s + 1200, 'SEA', 1]], '950': [[s + 60, 'SEA', 1], [s + 180, 'SEA', 1]] } as never;
  it('from the bay: each bus with its live time and how full it is, then the train, soonest home first', () => {
    const r = planHome({ doc: home, station: 'NS16', bays, ready: t, now: t, waits: {} });
    expect(r.map((x) => [x.svc, x.entry, Math.round((x.leave - t) / 60e3), x.load, hm(x.arrive).slice(6)])).toEqual([
      ['950', 'NS9', 3, 'SEA', '20:16'], ['170X', 'NS7', 8, 'SDA', '20:19']]); // 3 min to the platform; the 950 in 1 min is too soon
  });
  it('further ahead than the live times it uses the usual wait, and does not say Live', () => {
    const r = planHome({ doc: home, station: 'NS16', bays, ready: t + 90 * 60e3, now: t, waits: { '170X': 6, 950: 8 } });
    expect(r.map((x) => [x.svc, x.live, (x.leave - t) / 60e3])).toEqual([['170X', false, 96], ['950', false, 98]]);
  });
  it('never plans a ride after the last train', () => {
    const late = at('2027-01-05T23:45'), r = planHome({ doc: home, station: 'NS16', bays: null, ready: late, now: late, waits: { '170X': 6, 950: 8 } });
    expect(r).toEqual([]);
  });
  it('a bus that no longer runs tonight is not planned with its usual wait', () => {
    const r = planHome({ doc: home, station: 'NS16', bays: { '950': bays['950'] } as never, ready: t, now: t, waits: { '170X': 6 } });
    expect(r.map((x) => x.svc)).toEqual(['950']);
  });
  it('at night no bus is made up: the usual wait counts only between the first and the last bus at that stop', () => {
    const go = (s: string, o: object = {}) => planHome({ doc: home, station: 'NS7', bays: null, ready: at(s), now: at(s), waits: { '170X': 6, 950: 8 }, ...o }).map((x) => x.svc);
    expect(go('2027-01-06T01:30')).toEqual([]); // the last 170X was at 12.36 am
    expect(go('2027-01-06T00:25')).toEqual(['170X']); // 12.31 am; home is next to the stop, so no train is needed
    expect(go('2027-01-09T05:35')).toEqual([]); // a Saturday starts later, at 5.47
    expect(go('2027-01-05T05:35')).toEqual(['170X', '950']);
    expect(go('2027-01-05T19:30', { doc: { ...home, bay: undefined } })).toEqual([]); // hours not known: only what LTA lists
  });
  it('on a public holiday the buses keep Sunday’s hours', () => {
    const doc = { ...home, bay: { '170X': [[300, 1476], [300, 1476], [400, 1469]] } } as OnwardDoc, t = at('2027-01-01T05:40');
    expect(planHome({ doc, station: 'NS7', bays: null, ready: t, now: t, waits: { '170X': 6 } })).toEqual([]);
  });
  it('when every listed bus leaves before you are there, the next one comes after the usual wait', () => {
    const r = planHome({ doc: home, station: 'NS7', bays: { '170X': [[s + 60, 'SEA', 1], [s + 720, 'SEA', 1]] } as never, ready: t + 20 * 60e3, now: t, waits: { '170X': 6, 950: 8 } });
    expect(r.map((x) => [x.svc, x.live, (x.leave - t) / 60e3])).toEqual([['170X', false, 26]]); // and LTA lists no 950 at all
  });
  it('the whole way back: the crossing, the bus from the bay, the train', () => {
    const legs: Leg[] = [{ t: 'wait', z: 'st_jb_sentral', route: '170X', q: null, hw }, { t: 'ride', min: 5 }, { t: 'ciq', z: 'my_bsi_dep' }, { t: 'wait', z: 'st_bsi_bay_sg', route: '170X', q: null, hw },
      { t: 'bridge', z: 'causeway_jb_sg', min: 6 }, { t: 'ride', min: 2 }, { t: 'ciq', z: 'sg_woodlands_arr' }, { t: 'wait', z: 'st_wdl_bay_sg', route: '170X', q: null, hw }, { t: 'ride', min: 18 }];
    const b = busBase(opt({ dir: 'jb_to_sg', from: 'my_jb_city', to: 'sg_north', board: 'st_jb_sentral', alight: 'st_kranji_mrt', legs }), [6, 5, 21, 6, 9, 2, 21, 6, 18])!;
    const cw2 = busBase(opt({ id: 'c', routes: ['CW2'], dir: 'jb_to_sg', from: 'my_jb_city', to: 'sg_city', board: 'st_jb_sentral', alight: 'st_yishun_int', legs }), [6, 5, 21, 6, 9, 2, 21, 6, 40])!;
    const doc = { ...home, mrt: { ...mrt, from: { ...mrt.from, NS13: [null, null, null, [12, 1400, 1400, 1400, 'NS']] } } } as OnwardDoc;
    const ps = planBack({ doc, station: 'NS16', bases: [b, cw2], bays: null, waits: { '170X': 6, 950: 8 }, start: t, now: t });
    expect(ps[0]!.steps.map((x) => [x.k, hm(x.at).slice(6), x.min])).toEqual([['bus', '19:30', 11], ['ciq', '19:41', 21], ['bridge', '20:02', 17], ['ciq', '20:19', 21], ['ride', '20:40', 15], ['mrt', '20:55', 32], ['end', '21:27', 0]]);
    expect(ps.map((p) => p.routes.join('+'))).toEqual(['170X', '950', 'CW2']);
  });
  it('home next to where the bus stops needs no train', () => {
    const r = planHome({ doc: home, station: 'NS7', bays, ready: t, now: t, waits: {} });
    expect(r[0]).toMatchObject({ svc: '170X', entry: 'NS7', lines: '' });
  });
});

describe('first and last bus of a route', () => {
  const on = (h: [string, string] | undefined, s: string) => runsAt(h, at(`2027-01-05T${s}`));
  it('runs between them, also when the last one is after midnight', () => {
    expect([on(['05:30', '23:30'], '05:29'), on(['05:30', '23:30'], '05:30'), on(['05:30', '23:30'], '23:30'), on(['05:30', '23:30'], '23:31')]).toEqual([false, true, true, false]);
    expect([on(['05:20', '00:30'], '00:20'), on(['05:20', '00:30'], '00:40'), on(['05:20', '00:30'], '23:50')]).toEqual([true, false, true]);
    expect([on(['05:20', '00:00'], '23:59'), on(['05:20', '00:00'], '00:30')]).toEqual([true, false]);
  });
  it('a route without hours is not ruled out', () => expect(on(undefined, '03:00')).toBe(true));
  it('only a trip on one bus all the way is without a change', () => {
    const go = (routes: string[]) => noChange(planOut({ doc: DOC, live: LIVE, bases: [], direct: [{ ...base, routes }], place: 'jb', start: NOW, now: NOW })[0]!);
    expect([go(['170X']), go(['CW7', 'CW7L'])]).toEqual([true, false]);
    expect(noChange(planOut({ doc: DOC, live: LIVE, bases: [base], place: 'kulai', start: NOW, now: NOW })[0]!)).toBe(false);
    const to = (svc: string) => noChange({ base, go: null, home: { svc, mrt: 0 } } as never); // home: the bus that took you over, or another one at the stop
    expect([to('170X'), to('160')]).toEqual([true, false]);
  });
  it('a trip with two buses in a row needs both: each at the time you get to it', () => {
    const two = opt({ routes: ['CW4', 'FC1'], legs: [{ t: 'wait', z: 'a', route: 'CW4', q: null, hw }, { t: 'ride', min: 20 }, { t: 'ciq', z: 'b' }, { t: 'wait', z: 'c', route: 'CW4', q: null, hw }, { t: 'ride', min: 10 }, { t: 'wait', z: 'd', route: 'FC1', q: null, hw }, { t: 'ride', min: 30 }] });
    const hours: Record<string, [string, string]> = { CW4: ['05:30', '23:00'], FC1: ['06:00', '22:00'] };
    const go = (s: string, x = two, h = hours, extra = 0) => tripRuns(x, [10, 20, 20, 5, 10, 15, 30], (r) => h[r], at(`2027-01-05T${s}`), extra); // on the FC1 after 80 min
    expect([go('20:40'), go('20:41'), go('21:30'), go('22:30')]).toEqual([true, false, false, false]); // the wait counts too
    expect([go('20:10', two, hours, 25), go('20:10', two, hours, 40)]).toEqual([true, false]); // and so does a slower checkpoint later on
    expect([go('05:00'), go('05:20')]).toEqual([false, true]); // the first one comes while you wait
    const one = { ...two, routes: ['CW4'], legs: two.legs.slice(0, 5) }, onFoot = { ...one, legs: [{ t: 'walk' as const, min: 6 }, { t: 'ciq' as const, z: 'a' }, ...two.legs.slice(0, 2)] };
    expect([go('22:55', one), go('23:01', one)]).toEqual([true, false]); // at the first stop before the last bus: it is still to come
    const walk = (s: string) => tripRuns(onFoot, [6, 20, 10, 20], (r) => hours[r], at(`2027-01-05T${s}`));
    expect([walk('22:24'), walk('22:30')]).toEqual([true, false]); // but never through the checkpoint to a bus that may be gone
    expect(go('22:50', { ...two, routes: ['CW4'], legs: two.legs.slice(0, 5) })).toBe(true); // the same bus picks you up again after its last start: still the last bus
  });
});

describe('leaving later, before the buses start', () => {
  it('says the times are not known yet, not that there is no bus', () => {
    const hours = (r: string): [string, string] | undefined => ({ '170X': ['05:30', '23:45'] as [string, string] })[r];
    const go = (s: string, v: number | null) => startsLater([opt()], { 'a|170X': v }, hours, at(`2027-01-05T${s}`));
    expect([go('05:40', null), go('05:00', null), go('05:40', 50)]).toEqual([true, false, false]); // runs then but not now; not then either; runs now
    expect(startsLater([], {}, hours, NOW)).toBe(false);
  });
});

describe('over from JB city', () => {
  it('starts with the walk to the checkpoint: the bus comes after it', () => {
    const legs = [{ t: 'walk', min: 6 }, { t: 'ciq', z: 'my_bsi_dep' }, { t: 'wait', z: 'my_bsi_dep', route: '170', q: null, hw }, { t: 'bridge', z: 'causeway_jb_sg', min: 9 }, { t: 'ride', min: 2 }, { t: 'ciq', z: 'sg_woodlands_arr' }] as JourneyOption['legs'];
    const b = busBase(opt({ routes: ['170'], dir: 'jb_to_sg', from: 'my_jb_city', to: 'sg_city', board: 'st_bsi_bay_sg', alight: 'st_newton', legs }), [6, 21, 8, 9, 2, 21])!;
    expect(b.steps.map((x) => [x.k, x.z, x.min])).toEqual([['walk', 'my_bsi_dep', 6], ['ciq', 'my_bsi_dep', 21], ['bridge', undefined, 19], ['ciq', 'sg_woodlands_arr', 21]]);
  });
});

describe('nothing more today', () => {
  const doc = { ...DOC, ways: [W('J30-kulai', [[360, 420], [1290, 1350], [1450, 1510]])] }; // 06:00, 21:30, 00:10
  const go = (ready: string, now: string) => goOn(doc, LIVE, 'kulai', at(ready), at(now))[0]!.later;
  it('also when you only get there after midnight', () => {
    expect(go('2027-01-03T00:20', '2027-01-02T23:30')).toBe(true); // the next one at 06:00
    expect(go('2027-01-02T22:30', '2027-01-02T22:00')).toBe(false); // the one at 00:10 is still tonight's
  });
});

describe('the last one back', () => {
  it('just after midnight: one from last night that still goes', () => {
    const J30 = W('J30-kulai', [], {}, [[1200, 1260], [1470, 1530]]), J31 = W('J31-kulai', [], {}, [[1380, 1440]]), two = { ...DOC, ways: [J30, J31] }; // 00:30 and 23:00
    const r = (t: string) => { const x = lastBack(two, 'kulai', at(t), at(t))!; return [x.way.svc, hm(x.ride.leave).slice(6)]; };
    expect(r('2027-01-03T00:10')).toEqual(['J30', '00:30']);
    expect(r('2027-01-03T00:40')).toEqual(['J30', '00:30']); // gone: the next night's
  });
  const J = W('J30-kulai', [], {}, [[1200, 1260], [1290, 1350]]), T = W('SS-kulai', [], { feed: 'ktm' }, [[1081, 1122], [1320, 1362]]), doc = { ...DOC, ways: [T, J, W('ETS-kulai', [], { feed: 'ktm' }, [[1380, 1400]])] };
  it('is the latest without a ticket', () => {
    const r = lastBack(doc, 'kulai', NOW, NOW)!;
    expect([r.way.svc, hm(r.ride.leave).slice(6)]).toEqual(['SS', '22:00']);
  });
  it('never a train that is not running then', () => {
    const notice = (until: string) => ({ ...LIVE, notice: { id: 'n', text: 'x', url: null, kind: 'off' as const, svc: ['SS'], place: null, at: '2027-01-01T04:00:00Z', until: new Date(at(until)).toISOString() } });
    const by = (until: string) => { const f = troubleFinder(doc, notice(until), null, NOW); return lastBack(doc, 'kulai', NOW, NOW, (w, r) => f(w, r)[0] ?? null)!.way.svc; };
    expect(by('2027-01-01T23:00')).toBe('J30');
    expect(by('2027-01-01T18:00')).toBe('SS'); // it runs again by then
  });
  it('none from a timetable that is too old, or from a place without one', () => {
    expect(lastBack({ ...doc, feeds: {} }, 'kulai', NOW, NOW)).toBeNull();
    expect(lastBack(doc, 'ksl', NOW, NOW)).toBeNull();
  });
});

describe('Singapore’s part when it is too old', () => {
  const now = at('2027-01-05T12:00'), f = (days: number): Feed => ({ from: '20261202', until: '20271231', changed: null, checked: new Date(now - days * 86400e3).toISOString(), etag: null });
  const mrt: Mrt = { stations: [['NS7', 'Kranji']], from: { NS7: [null] } }, sgbus = { '170X': [['NS7', 9]] as [string, number][] };
  const d = (m: number, b: number): OnwardDoc => ({ ...DOC, feeds: { ...DOC.feeds, mrt: f(m), sgbus: f(b) }, mrt, sgbus });
  it('keeps everything up to 45 days after the last check', () => { const x = d(44, 44); expect(inDate(x, now)).toBe(x); });
  it('then no train and no bus is planned from it; the station names stay', () => {
    expect(inDate(d(46, 1), now)).toMatchObject({ mrt: { stations: mrt.stations, from: {} }, sgbus, sgOld: true });
    expect(inDate(d(1, 46), now)).toMatchObject({ mrt, sgbus: {}, sgOld: true });
  });
});
