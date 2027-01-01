import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { busWays, checkWays, csv, feedDates, mrtTable, sgBuses, trainWays, unzip } from './timetables-lib.mjs';
import { refresh } from './timetables.mjs';

/** a small zip by hand: [name, text, deflate?] */
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text, squash] of files) {
    const raw = Buffer.from(text), data = squash ? deflateRawSync(raw) : raw, n = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(squash ? 8 : 0, 8); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(squash ? 8 : 0, 10);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const files = (o) => new Map(Object.entries(o).map(([k, v]) => [`${k}.txt`, v.trim().replace(/^ +/gm, '')]));

const PLACES = {
  hubs: { jbs: { at: [1.46352, 103.76496], ktm: '37500' }, larkin: { at: [1.49487, 103.74263] } },
  places: [
    { id: 'kulai', at: { J30: [1.66247, 103.59879] }, ktm: '36000' },
    { id: 'skudai', at: { J30: [1.52808, 103.67058] } },
    { id: 'ksl', at: { J100: [1.48571, 103.76297] } },
    { id: 'kempas', ktm: '36900' },
  ],
};
const CAL = `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date
  ALLDAY,1,1,1,1,1,1,1,20261202,20270401`;
const BUS = files({
  calendar: CAL,
  routes: `route_id,route_short_name
    J30X,J30
    J100X,J100`,
  stops: `stop_id,stop_name,stop_lat,stop_lon
    jb,JB Sentral,1.46352,103.76496
    jb2,Jb Sentral 2,1.46297,103.76529
    tuta,OPP Petron TUTA,1.52808,103.67058
    tutb,Petron TUTA,1.52811,103.67087
    kul,Terminal Kulai,1.66247,103.59879
    ksl,KSL City,1.48571,103.76297`,
  trips: `route_id,service_id,trip_id,direction_id
    J30X,ALLDAY,out1,1
    J30X,ALLDAY,out2,1
    J30X,ALLDAY,back1,0
    J100X,ALLDAY,loop1,1`,
  stop_times: `trip_id,arrival_time,departure_time,stop_id,stop_sequence
    out2,24:15:00,24:15:00,jb,1
    out2,24:43:00,24:43:00,tuta,22
    out2,25:24:00,25:24:00,kul,51
    out1,13:45:00,13:45:00,jb,1
    out1,14:54:00,14:54:00,kul,51
    out1,14:13:00,14:13:00,tuta,22
    back1,09:00:00,09:00:00,kul,1
    back1,09:30:00,09:30:00,tutb,30
    back1,09:55:00,09:55:00,jb,51
    loop1,07:00:00,07:00:00,jb,1
    loop1,07:10:00,07:10:00,ksl,11
    loop1,07:21:00,07:21:00,jb2,22`,
});

describe('reading the files', () => {
  it('unzips stored and squeezed files', () => {
    const m = unzip(zip([['a.txt', 'hello'], ['b.txt', 'x,y\n'.repeat(500), true]]));
    expect(m.get('a.txt')).toBe('hello');
    expect(m.get('b.txt')).toBe('x,y\n'.repeat(500));
    expect(() => unzip(Buffer.from('<html>busy</html>'))).toThrow('not a zip');
  });
  it('reads quoted columns, a byte-order mark and Windows line ends', () => {
    expect(csv('\uFEFFa,b\r\n"one, two",3\r\n"say ""hi""",4\r\n')).toEqual([{ a: 'one, two', b: '3' }, { a: 'say "hi"', b: '4' }]);
  });
  it('says from when to when a timetable runs: first start, last end', () => {
    expect(feedDates(files({ calendar: `service_id,start_date,end_date
      a,20260818,20261231
      b,20270101,20270105` }))).toEqual({ from: '20260818', until: '20270105' });
  });
});

describe('bus ways', () => {
  const ways = busWays(BUS, PLACES);
  const way = (id) => ways.find((w) => w.id === id);
  it('gives when a bus leaves the hub and reaches the place, in order, past midnight kept as 24:15', () => {
    expect(way('J30-kulai')).toEqual({
      id: 'J30-kulai', feed: 'jb', svc: 'J30', hub: 'jbs', place: 'kulai',
      out: [{ from: '20261202', until: '20270401', days: 127, t: [[825, 894], [1455, 1524]] }],
      back: [{ from: '20261202', until: '20270401', days: 127, t: [[540, 595]] }],
    });
  });
  it('serves a place part of the way along the route, from either side of the road', () => {
    expect(way('J30-skudai').out[0].t).toEqual([[825, 853], [1455, 1483]]);
    expect(way('J30-skudai').back[0].t).toEqual([[570, 595]]);
  });
  it('a loop goes out and comes back on the same bus', () => {
    expect(way('J100-ksl').out[0].t).toEqual([[420, 430]]);
    expect(way('J100-ksl').back[0].t).toEqual([[430, 441]]);
  });
  it('leaves out a route that no longer stops within 400 m of the place', () => {
    const moved = new Map(BUS); moved.set('stops.txt', BUS.get('stops.txt').replace('ksl,KSL City,1.48571', 'ksl,KSL City,1.49571'));
    expect(busWays(moved, PLACES).some((w) => w.id === 'J100-ksl')).toBe(false);
  });
});

const KTM = files({
  calendar: `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date
    ss,1,1,1,1,1,1,1,20270101,20270105
    ets_fss,0,0,0,0,1,1,1,20270101,20270105
    old,1,1,1,1,1,1,1,20260818,20261231`,
  calendar_dates: `service_id,date,exception_type
    ets_fss,20270104,1
    ets_fss,20270101,2`,
  routes: `route_id,route_short_name
    SS,Shuttle Selatan
    ETS,ETS
    ST,ST`,
  trips: `route_id,service_id,trip_id
    SS,ss,8032
    SS,ss,8039
    SS,ss,8101
    SS,old,7000
    ETS,ets_fss,9574
    ETS,ets_fss,9537
    ST,ss,61`,
  stop_times: `trip_id,arrival_time,departure_time,stop_id,stop_sequence
    8032,14:00:00,14:00:00,37500,1
    8032,14:16:00,14:17:00,36900,2
    8032,14:43:00,14:44:00,36000,3
    8039,18:01:00,18:02:00,36000,1
    8039,18:27:00,18:28:00,36900,2
    8039,18:42:00,18:42:00,37500,3
    8101,05:20:00,05:20:00,36900,1
    8101,06:00:00,06:00:00,37100,2
    7000,10:00:00,10:00:00,37500,1
    7000,10:43:00,10:43:00,36000,2
    9574,13:10:00,13:10:00,37500,1
    9574,13:33:00,13:34:00,36000,2
    9537,23:53:00,23:54:00,36000,1
    9537,24:15:00,24:15:00,37500,2
    61,05:00:00,05:00:00,37500,1
    61,05:05:00,05:05:00,37600,2`,
});

describe('train ways', () => {
  const ways = trainWays(KTM, PLACES, '20270101');
  const way = (id) => ways.find((w) => w.id === id);
  it('keeps shuttles and ETS apart, each with its days and its exceptions, and drops timetables that ended', () => {
    expect(way('SS-kulai').out).toEqual([{ from: '20270101', until: '20270105', days: 127, t: [[840, 883]] }]);
    expect(way('SS-kulai').back).toEqual([{ from: '20270101', until: '20270105', days: 127, t: [[1082, 1122]] }]);
    expect(way('ETS-kulai').out).toEqual([{ from: '20270101', until: '20270105', days: 0b1100001, add: ['20270104'], skip: ['20270101'], t: [[790, 813]] }]);
  });
  it('an arrival after midnight stays on the day it left', () => {
    expect(way('ETS-kulai').back[0].t).toEqual([[1434, 1455]]);
  });
  it('the Pasir Gudang shuttle never shows, as it does not reach JB Sentral, nor the Woodlands one', () => {
    expect(way('SS-kempas').out[0].t).toEqual([[840, 856]]);
    expect(ways.every((w) => w.svc === 'SS' || w.svc === 'ETS')).toBe(true);
  });
});

describe('checks before a new file goes live', () => {
  const w = (id, place, n) => ({ id, feed: 'jb', svc: id.split('-')[0], hub: 'jbs', place, out: [{ from: '20261202', until: '20270401', days: 127, t: Array.from({ length: n }, (_, i) => [i, i + 9]) }], back: [] });
  const prev = [w('J30-kulai', 'kulai', 70), w('J100-ksl', 'ksl', 65)], dates = { from: '20261202', until: '20270401' };
  it('passes a file like the one before', () => expect(checkWays(prev, prev, dates, '20270101')).toBeNull());
  it('the first file ever needs at least one way', () => {
    expect(checkWays(prev, null, dates, '20270101')).toBeNull();
    expect(checkWays([], null, dates, '20270101')).toMatch(/no trips/);
  });
  it('refuses one that does not cover today', () => {
    expect(checkWays(prev, prev, { from: '20270201', until: '20270401' }, '20270101')).toMatch(/does not cover today/);
    expect(checkWays(prev, prev, dates, '20270402')).toMatch(/does not cover today/);
  });
  it('refuses one where a place lost every way, or a route lost over 40% of its trips', () => {
    expect(checkWays([prev[0]], prev, dates, '20270101')).toMatch(/ksl/);
    expect(checkWays([w('J30-kulai', 'kulai', 41), prev[1]], prev, dates, '20270101')).toMatch(/J30-kulai/);
    expect(checkWays([w('J30-kulai', 'kulai', 42), prev[1]], prev, dates, '20270101')).toBeNull();
  });
});

describe('MRT table', () => {
  // NS7 Kranji - NS9 Woodlands (also TE2) - TE3; the NS line runs every 10 min, the last at 23:30
  const trips = [], times = [];
  const add = (route, svc, id, calls) => { trips.push(`${route},${svc},${id}`); calls.forEach(([s, t], i) => times.push(`${id},${t},${t},${s},${i + 1}`)); };
  for (const h of ['11', '12', '13']) for (const m of ['00', '10', '20', '30', '40', '50']) {
    add('NSL', 'SERVICE_WD_NSL', `n${h}${m}`, [['NS7_A', `${h}:${m}:00`], ['NS9_A', `${h}:${m.replace('0', '8').slice(0, 1) === '8' ? '05' : String(+m + 5)}:00`]]);
    add('TEL', 'SERVICE_WD_TEL', `t${h}${m}`, [['TE2_A', `${h}:${m}:00`], ['TE3_A', `${h}:${String(+m + 3).padStart(2, '0')}:00`]]);
  }
  add('NSL', 'SERVICE_WD_NSL', 'nlast', [['NS7_A', '23:30:00'], ['NS9_A', '23:35:00']]);
  add('TEL', 'SERVICE_WD_TEL', 'tl1', [['TE2_A', '23:38:00'], ['TE3_A', '23:41:00']]); // 3 min after: too tight to change
  add('NSL', 'SERVICE_WD_NSL_NYE', 'nye', [['NS7_A', '26:30:00'], ['NS9_A', '26:35:00']]);
  add('NSL', 'SERVICE_PH_NSL', 'ph', [['NS7_A', '12:00:00'], ['NS9_A', '12:05:00']]);
  add('NSL', 'SERVICE_WE_NSL', 'we', [['NS7_A', '24:10:00'], ['NS9_A', '24:15:00']]);
  const mrt = mrtTable(files({
    routes: 'route_id,route_short_name\nNSL,NS\nTEL,TE',
    stops: `stop_id,stop_code,stop_name,location_type,parent_station
      NS7,NS7,Kranji,1,
      NS7_A,NS7,Kranji,0,NS7
      NS7_EA,NS7,A,2,NS7
      NS9,NS9,Woodlands,1,
      NS9_A,NS9,Woodlands,0,NS9
      TE2_A,TE2,Woodlands,0,NS9
      TE3_A,TE3,Woodlands South,0,`,
    trips: `route_id,service_id,trip_id\n${trips.join('\n')}`,
    stop_times: `trip_id,arrival_time,departure_time,stop_id,stop_sequence\n${times.join('\n')}`,
  }), ['NS7']);
  const to = (code) => mrt.from.NS7[mrt.stations.findIndex((s) => s[0].split('/').includes(code))];
  it('lists each station once, with all its codes', () => {
    expect(mrt.stations).toEqual([['NS7', 'Kranji'], ['NS9/TE2', 'Woodlands'], ['TE3', 'Woodlands South']]);
  });
  it('gives the last train per kind of day, New Year’s Eve left out', () => {
    expect(to('NS9').slice(1, 4)).toEqual([1410, 1450, 720]);
    expect(to('NS9')[4]).toBe('NS');
  });
  it('a change costs 4 minutes, so the last train that still connects is an earlier one', () => {
    expect(to('TE3')[1]).toBeLessThan(1410);
    expect(to('TE3')[4]).toBe('NS,TE');
    expect(to('TE3')[2]).toBe(-1); // no way there that day
  });
  it('the minutes count a normal wait', () => {
    expect(to('NS9')[0]).toBeGreaterThanOrEqual(5);
    expect(to('NS9')[0]).toBeLessThanOrEqual(15);
    expect(to('NS7')).toBeNull();
  });
});

describe('buses from the Woodlands bay', () => {
  const row = (ServiceNo, BusStopCode, StopSequence, WD_LastBus, o = {}) => ({ ServiceNo, Direction: 1, BusStopCode, StopSequence, WD_LastBus, ...o });
  it('minutes to each MRT station after the bay, from LTA’s own last-bus times, past midnight too', () => {
    expect(sgBuses([row('170X', '46101', 1, '2300'), row('170X', '46109', 3, '2355'), row('170X', '45139', 8, '0004'),
      row('950', '47009', 1, '2300'), row('950', '46109', 17, '0026'), row('950', '46521', 22, '0034'), row('950', '47009', 25, '0040')]).sgbus)
      .toEqual({ '170X': [['NS7', 9]], 950: [['NS8', 8], ['NS9', 14]] });
  });
  it('the first and the last bus at the bay, per kind of day; after midnight still belongs to the day before', () => {
    const hours = { WD_FirstBus: '0516', SAT_FirstBus: '0556', SAT_LastBus: '2355', SUN_FirstBus: '-', SUN_LastBus: '-' };
    expect(sgBuses([row('950', '46109', 17, '0026', hours), row('950', '46521', 22, '0034')]).bay).toEqual({ 950: [[316, 1466], [356, 1435], [-1, -1]] });
  });
});

describe('the daily job', () => {
  const zipOf = (m) => zip([...m].map(([n, t]) => [n, t, true]));
  const NOW = new Date('2027-01-01T05:00:00+08:00'), LATER = new Date('2027-01-02T05:00:00+08:00');
  /** a stand-in for the net: url part -> answer */
  const net = (map) => { const seen = []; const f = async (url, o = {}) => {
    seen.push([url, o.headers ?? {}]);
    const k = Object.keys(map).find((x) => url.includes(x)), v = k && map[k];
    if (v === undefined) return new Response('no', { status: 404 });
    if (typeof v === 'number') return new Response(v === 304 ? null : 'x', { status: v });
    return new Response(v.body, { status: 200, headers: { etag: v.etag ?? '"a"' } });
  }; return Object.assign(f, { seen }); };
  const both = { 'mybas-johor': { body: zipOf(BUS), etag: '"jb1"' }, 'gtfs-static/ktmb': { body: zipOf(KTM), etag: '"k1"' } };
  const go = (prev, map, now, extra = {}) => refresh({ prev, fetch: net(map), now, places: PLACES, ...extra });

  it('first run: reads both Malaysian files, and says from when to when each one runs', async () => {
    const { doc, failed } = await go(null, both, NOW);
    expect(failed).toEqual([]);
    expect(doc.v).toBe(1);
    expect(doc.ways.map((w) => w.id)).toEqual(['J30-kulai', 'J30-skudai', 'J100-ksl', 'SS-kulai', 'ETS-kulai', 'SS-kempas']);
    expect(doc.feeds.ktm).toEqual({ from: '20260818', until: '20270105', changed: NOW.toISOString(), checked: NOW.toISOString(), etag: '"k1"' });
    expect(doc.alerts_feed).toBe(false);
    expect(doc.mrt).toBeUndefined();
  });
  it('asks only whether a file changed; an unchanged one is kept and counts as checked', async () => {
    const { doc: a } = await go(null, both, NOW), f = net({ 'mybas-johor': 304, 'gtfs-static/ktmb': 304 });
    const { doc: b } = await refresh({ prev: a, fetch: f, now: LATER, places: PLACES });
    expect(f.seen.find(([u]) => u.includes('mybas-johor'))[1]['if-none-match']).toBe('"jb1"');
    expect(b.ways).toEqual(a.ways);
    expect(b.feeds.jb).toEqual({ ...a.feeds.jb, checked: LATER.toISOString() });
  });
  it('reads the files again when our own list of places changed', async () => {
    const { doc: a } = await go(null, both, NOW), f = net(both);
    await refresh({ prev: a, fetch: f, now: LATER, places: { ...PLACES, places: PLACES.places.slice(1) } });
    expect(f.seen.every(([, h]) => !h['if-none-match'])).toBe(true);
  });
  it('a file that fails a check leaves the last good one, says why, and does not count as checked', async () => {
    const { doc: a } = await go(null, both, NOW), bad = new Map(BUS); bad.set('trips.txt', BUS.get('trips.txt').replace(/^J100.*$/m, ''));
    const next = { ...both, 'mybas-johor': { body: zipOf(bad), etag: '"jb2"' } };
    const { doc: b, failed } = await go(a, next, LATER);
    expect(failed).toEqual(['jb']);
    expect(b.ways).toEqual(a.ways);
    expect(b.feeds.jb).toEqual({ ...a.feeds.jb, problem: 'J100-ksl went from 2 to 0 trips a day' });
    expect(b.feeds.ktm.checked).toBe(LATER.toISOString());
    const { doc: c, failed: none } = await go(b, next, LATER, { accept: ['jb'] }); // the owner looked and said it is right
    expect(none).toEqual([]);
    expect(c.ways.some((w) => w.id === 'J100-ksl')).toBe(false);
    expect(c.feeds.jb.problem).toBeUndefined();
  });
  it('one source down does not touch the others, and is no alarm by itself', async () => {
    const { doc: a } = await go(null, both, NOW);
    const { doc: b, failed } = await go(a, { ...both, 'mybas-johor': 503 }, LATER);
    expect(failed).toEqual([]);
    expect(b.feeds.jb).toEqual({ ...a.feeds.jb, problem: 'could not be read (503)' });
    expect(b.feeds.ktm.checked).toBe(LATER.toISOString());
  });
  it('a connection that breaks is no alarm; a file our code cannot read is one', async () => {
    const { doc: a } = await go(null, both, NOW);
    const cut = net(both), broken = async (url, o) => { const r = await cut(url, o); if (url.includes('ktmb')) r.arrayBuffer = async () => { throw new TypeError('terminated'); }; return r; };
    const b = await refresh({ prev: a, fetch: broken, now: LATER, places: PLACES });
    expect([b.failed, b.doc.feeds.ktm.problem]).toEqual([[], 'could not be reached']);
    const odd = new Map(KTM); odd.set('stop_times.txt', KTM.get('stop_times.txt').replace('departure_time', 'departs')); // reading it throws a TypeError
    const c = await go(a, { ...both, 'gtfs-static/ktmb': { body: zipOf(odd) } }, LATER);
    expect(c.failed).toEqual(['ktm']);
    expect(c.doc.ways).toEqual(a.ways);
  });
  it('the LTA part comes with the hours at the bay, and stays as a whole', async () => {
    const sg = { sgbus: { 950: [['NS9', 14]] }, bay: { 950: [[316, 1466], [356, 1472], [360, 1469]] } }, feed = { from: '20260101', until: null, changed: 'x', checked: 'x', etag: null };
    const { doc } = await go({ v: 1, feeds: { sgbus: feed }, ways: [], ...sg }, both, NOW);
    expect(doc).toMatchObject(sg);
  });
  it('a page that is not a timetable file is a failed check', async () => {
    const { doc: a } = await go(null, both, NOW);
    const { doc: b, failed } = await go(a, { ...both, 'gtfs-static/ktmb': { body: '<html>' } }, LATER);
    expect(failed).toEqual(['ktm']);
    expect(b.ways).toEqual(a.ways);
  });
  it('leaves out what our own correction list says', async () => {
    const { doc } = await go(null, both, NOW, { places: { ...PLACES, drop: ['J100', 'SS-kempas'] } });
    expect(doc.ways.map((w) => w.id)).toEqual(['J30-kulai', 'J30-skudai', 'SS-kulai', 'ETS-kulai']);
  });
  it('notices when KTMB’s own alerts start', async () => {
    expect((await go(null, { ...both, 'service-alerts/ktmb': { body: 'x' } }, NOW)).doc.alerts_feed).toBe(true);
  });
  it('keeps the MRT part as it was without an LTA key, and never asks LTA', async () => {
    const f = net(both), mrt = { stations: [['NS7', 'Kranji']], from: {} }, feed = { from: '20260101', until: '20271231', changed: 'x', checked: 'x', etag: 't1' };
    const { doc } = await refresh({ prev: { v: 1, feeds: { mrt: feed }, ways: [], mrt }, fetch: f, now: NOW, places: PLACES });
    expect(doc.mrt).toEqual(mrt); expect(doc.feeds.mrt).toEqual(feed);
    expect(f.seen.some(([u]) => u.includes('mytransport'))).toBe(false);
  });
});
