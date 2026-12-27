import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHere } from '../lib/here';
import { Sharing, shareFailed, type ShareState } from './sharing';

type Geo = { ok?: (p: unknown) => void; err?: (e: unknown) => void };

function browser() {
  const store = new Map<string, string>([['bp.session.v1', JSON.stringify({ token: 't', expires_at: new Date(Date.now() + 86_400_000).toISOString() })]]);
  const geo: Geo = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal('navigator', { geolocation: { watchPosition: (ok: Geo['ok'], err: Geo['err']) => { geo.ok = ok; geo.err = err; return 1; }, clearWatch: () => {} } });
  vi.stubGlobal('fetch', async () => new Response('{}'));
  return geo;
}
const fix = { coords: { latitude: 1.3, longitude: 103.8, accuracy: 10, speed: null }, timestamp: Date.now() };

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Sharing.onGranted', () => {
  it('fires once, on the first location fix after start', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing([], 'sg_to_jb');
    const granted = vi.fn();
    s.onGranted = granted;
    await s.start();
    expect(granted).not.toHaveBeenCalled();
    geo.ok!(fix);
    geo.ok!(fix);
    expect(granted).toHaveBeenCalledTimes(1);
    s.pause();
  });
  it('does not fire when the phone blocks location', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing([], 'sg_to_jb');
    const granted = vi.fn();
    s.onGranted = granted;
    await s.start();
    geo.err!({ code: 1, PERMISSION_DENIED: 1 });
    expect(granted).not.toHaveBeenCalled();
    expect(s.status.state).toBe('denied');
  });
});

describe('the geofence loads only when sharing starts (v1.1.1)', () => {
  const zone = { id: 'z', dir: 'sg_to_jb' as const, geom: { type: 'Polygon' as const, coordinates: [[[103.79, 1.29], [103.81, 1.29], [103.81, 1.31], [103.79, 1.31], [103.79, 1.29]]] } };
  const at = (i: number) => ({ ...fix, timestamp: Date.now() + i * 20_000 });
  it('uses the zones and direction given before start', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing([], 'jb_to_sg');
    s.setZones([zone]);
    s.setDirection('sg_to_jb');
    await s.start();
    for (let i = 0; i < 5; i++) geo.ok!(at(i));
    expect(s.status.zone).toBe('z');
    s.pause();
  });
  it('a direction the zone does not serve, set before start, is kept', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing([zone], 'sg_to_jb');
    s.setDirection('jb_to_sg');
    await s.start();
    for (let i = 0; i < 5; i++) geo.ok!(at(i));
    expect(s.status.zone).toBeNull();
    s.pause();
  });
  it('pausing or renewing the ID before it ever started is fine', async () => {
    browser();
    const s = new Sharing([zone], 'sg_to_jb');
    s.pause();
    expect(s.status).toMatchObject({ state: 'paused', zone: null });
    await expect(s.renewId()).resolves.toBe(true);
  });
});

describe('starting and stopping around the geofence load (v1.1.1 review)', () => {
  it('pausing while it is still starting does not start watching, and stays paused', async () => {
    browser();
    const watch = vi.spyOn(navigator.geolocation, 'watchPosition');
    const s = new Sharing([], 'sg_to_jb');
    const p = s.start();
    s.pause();
    await p;
    expect(watch).not.toHaveBeenCalled();
    expect(s.status.state).toBe('paused');
  });
  it('a session that fails while paused does not show an error the user did not cause', async () => {
    browser();
    localStorage.removeItem('bp.session.v1'); // no saved session, and no Turnstile here: the check fails
    const s = new Sharing([], 'sg_to_jb');
    const p = s.start();
    s.pause();
    await p;
    expect(s.status.state).toBe('paused');
  });
  it('coming back on screen while a restart is checking the session, then the check failing, stops watching', async () => {
    const geo = browser();
    let onVis: (() => void) | null = null;
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: (_: string, f: () => void) => { onVis = f; }, removeEventListener: () => {} });
    const s = new Sharing([], 'sg_to_jb');
    await s.start(); // geofence loaded, watching
    geo.ok!(fix);
    s.pause();
    const watch = vi.spyOn(navigator.geolocation, 'watchPosition');
    const clear = vi.spyOn(navigator.geolocation, 'clearWatch');
    localStorage.removeItem('bp.session.v1');
    // no saved session: the new check fails (no Turnstile here)
    const p = s.start();
    onVis!(); // the app comes back to the screen mid-check: it starts watching again
    await p;
    expect(s.status.state).toBe('error');
    expect(watch).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});

describe('the geofence file failing to load (offline at the checkpoint)', () => {
  afterEach(() => { vi.doUnmock('./geofence'); vi.resetModules(); });
  it('shows the error state and watches nothing', async () => {
    browser();
    vi.resetModules();
    vi.doMock('./geofence', () => { throw new Error('Failed to fetch dynamically imported module'); });
    const { Sharing: S } = await import('./sharing');
    const watch = vi.spyOn(navigator.geolocation, 'watchPosition');
    const s = new S([], 'sg_to_jb');
    await s.start();
    expect(s.status.state).toBe('error');
    expect(watch).not.toHaveBeenCalled();
  });
});

describe('direction from your side and your crossing (v1.3.0)', () => {
  // ~100 m squares around the real places
  const sq = (lat: number, lng: number) => ({ type: 'Polygon' as const, coordinates: [[[lng - 0.001, lat - 0.001], [lng + 0.001, lat - 0.001], [lng + 0.001, lat + 0.001], [lng - 0.001, lat + 0.001], [lng - 0.001, lat - 0.001]]] });
  const P = { dep: [1.46466, 103.76617], bridge: [1.4535, 103.7685], arr: [1.44521, 103.76825], kranji: [1.42517, 103.76197], sentral: [1.4614, 103.7615] } as const;
  const zones = [
    { id: 'my_bsi_dep', dir: 'jb_to_sg' as const, geom: sq(...P.dep) },
    { id: 'causeway_jb_sg', dir: 'jb_to_sg' as const, geom: sq(...P.bridge) },
    { id: 'sg_woodlands_arr', dir: 'jb_to_sg' as const, geom: sq(...P.arr) },
  ];
  const props = new Map([
    ['my_bsi_dep', { id: 'my_bsi_dep', kind: 'ciq_departure', dir: 'jb_to_sg', crossing: 'causeway', lat: P.dep[0], lng: P.dep[1] }],
    ['causeway_jb_sg', { id: 'causeway_jb_sg', kind: 'bridge', dir: 'jb_to_sg', crossing: 'causeway' }],
    ['sg_woodlands_arr', { id: 'sg_woodlands_arr', kind: 'ciq_arrival', dir: 'jb_to_sg', crossing: 'causeway', lat: P.arr[0], lng: P.arr[1] }],
  ]) as unknown as Map<string, import('../lib/types').ZoneProps>;
  const T0 = Date.parse('2026-12-20T06:41:00Z');
  const at = (p: readonly [number, number], min: number) => {
    vi.setSystemTime(T0 + min * 60_000);
    return { coords: { latitude: p[0], longitude: p[1], accuracy: 10, speed: null }, timestamp: T0 + min * 60_000 };
  };

  it('tells the app which side the phone is on, outside the areas', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing(zones, 'sg_to_jb');
    s.setProps(props);
    const side = vi.fn();
    s.onSide = side;
    await s.start();
    geo.ok!(at(P.sentral, 0));
    expect(side).toHaveBeenLastCalledWith('my', false, false);
    s.pause();
  });

  it('a whole crossing ends in one trip, kept on the phone and counted', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    const path: [readonly [number, number], number][] = [
      [P.dep, 0], [P.dep, 1], [P.dep, 20], [P.dep, 24], [P.bridge, 36], [P.bridge, 37], [P.bridge, 43],
      [P.arr, 44], [P.arr, 45], [P.arr, 57], [P.kranji, 58], [P.kranji, 59], [P.kranji, 66],
    ];
    for (const [p, m] of path) geo.ok!(at(p, m));
    expect(got).toHaveBeenCalledTimes(1);
    const [trip, count] = got.mock.calls[0];
    expect(count).toBe(1);
    expect(trip).toMatchObject({ dir: 'jb_to_sg', crossing: 'causeway' });
    expect(trip.total).toBeGreaterThanOrEqual(55);
    expect(JSON.parse(localStorage.getItem('bp.trips.v1')!)).toHaveLength(1);
    expect(s.tripOpen).toBe(false);
    s.pause();
  });

  it('fixes too rough for the geofence do not stretch the arrival time', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    const path: [readonly [number, number], number][] = [[P.dep, 0], [P.dep, 1], [P.dep, 24], [P.bridge, 36], [P.bridge, 37], [P.bridge, 43], [P.arr, 44], [P.arr, 45], [P.arr, 57]];
    for (const [p, m] of path) geo.ok!(at(p, m));
    for (let m = 58; m <= 70; m++) geo.ok!({ ...at(P.arr, m), coords: { latitude: P.arr[0], longitude: P.arr[1], accuracy: 200, speed: null } });
    for (const m of [71, 72, 80]) geo.ok!(at(P.kranji, m));
    expect(got).toHaveBeenCalledTimes(1);
    expect(got.mock.calls[0][0].end).toBe(T0 + 57 * 60_000);
    s.pause();
  });
  it('locked through Woodlands, opened again in Singapore: an estimated crossing', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    for (const [p, m] of [[P.dep, 0], [P.dep, 1], [P.dep, 24]] as const) geo.ok!(at(p, m));
    expect(s.status.trip).toMatchObject({ kind: 'dep', zone: 'my_bsi_dep', start: T0 });
    geo.ok!(at(P.kranji, 50)); geo.ok!(at(P.kranji, 50)); // 26 min after BSI (2 fixes to confirm leaving it): the arrival hall was missed
    expect(got).toHaveBeenCalledTimes(1);
    expect(got.mock.calls[0][0]).toMatchObject({ estimated: true, end: T0 + 37 * 60_000, total: 37 });
    expect(s.status.trip).toBeNull();
    s.pause();
  });
  it('rough fixes on the far side are not the first sighting there', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    for (const [p, m] of [[P.dep, 0], [P.dep, 1], [P.dep, 24], [P.sentral, 25], [P.sentral, 25]] as const) geo.ok!(at(p, m)); // out of BSI, JB side
    for (let i = 0; i < 3; i++) geo.ok!({ ...at(P.kranji, 45), coords: { latitude: P.kranji[0], longitude: P.kranji[1], accuracy: 200, speed: null } });
    expect(got).not.toHaveBeenCalled();
    geo.ok!(at(P.kranji, 50)); geo.ok!(at(P.kranji, 50));
    expect(got.mock.calls[0]?.[0]).toMatchObject({ estimated: true, end: T0 + 37 * 60_000 });
    s.pause();
  });
  it('stuck on the road into Woodlands with the screen on: no guess, the arrival hall still counts', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    const road = [1.449, 103.7684] as const; // between the bridge and the arrival hall, Singapore side
    for (const [p, m] of [[P.dep, 0], [P.dep, 1], [P.dep, 24], [P.bridge, 30], [P.bridge, 31]] as const) geo.ok!(at(p, m));
    for (let m = 32; m <= 55; m++) geo.ok!(at(road, m));
    expect(got).not.toHaveBeenCalled();
    for (const [p, m] of [[P.arr, 56], [P.arr, 57], [P.arr, 66], [P.kranji, 67], [P.kranji, 68], [P.kranji, 75]] as const) geo.ok!(at(p, m));
    expect(got).toHaveBeenCalledTimes(1);
    expect(got.mock.calls[0][0].estimated).toBeUndefined();
    s.pause();
  });
  it('gave up in the BSI queue and went home to Larkin: the strip goes, no card', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    const got = vi.fn();
    s.onTrip = got;
    await s.start();
    for (const [p, m] of [[P.dep, 0], [P.dep, 1], [P.dep, 10]] as const) geo.ok!(at(p, m));
    const larkin = [1.4952, 103.7413] as const;
    for (const m of [25, 25, 32]) geo.ok!(at(larkin, m));
    expect(s.status.trip).toBeNull();
    expect(got).not.toHaveBeenCalled();
    s.pause();
  });
  it('location turned off mid-crossing: the strip goes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    await s.start();
    for (const [p, m] of [[P.dep, 0], [P.dep, 1]] as const) geo.ok!(at(p, m));
    expect(s.status.trip).not.toBeNull();
    geo.err!({ code: 1, PERMISSION_DENIED: 1 });
    expect(s.status.trip).toBeNull();
  });
  it('the crossing under way shows in the status, and goes when sharing pauses', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const geo = browser();
    const s = new Sharing(zones, 'jb_to_sg');
    s.setProps(props);
    await s.start();
    expect(s.status.trip).toBeNull();
    for (const [p, m] of [[P.dep, 0], [P.dep, 1], [P.bridge, 30], [P.bridge, 31]] as const) geo.ok!(at(p, m));
    expect(s.status.trip).toMatchObject({ kind: 'bridge', at: T0 + 30 * 60_000 });
    s.pause();
    expect(s.status.trip).toBeNull();
  });
  it('a new anonymous ID wipes the crossings but keeps the count', async () => {
    browser();
    localStorage.setItem('bp.trips.v1', '[{"end":1,"total":5,"stages":[]}]');
    localStorage.setItem('bp.shareCount', '3');
    const s = new Sharing(zones, 'jb_to_sg');
    await expect(s.renewId()).resolves.toBe(true);
    expect(localStorage.getItem('bp.trips.v1')).toBeNull();
    expect(localStorage.getItem('bp.shareCount')).toBe('3');
  });
});

describe('turning sharing on', () => {
  it('goes back when the server or the phone says no, so the switch can too', async () => {
    vi.useFakeTimers();
    const geo = browser();
    const s = new Sharing([], 'sg_to_jb'), seen: ShareState[] = [];
    s.onChange = (x) => { if (seen[seen.length - 1] !== x.state) seen.push(x.state); };
    await s.start();
    geo.err!({ code: 1, PERMISSION_DENIED: 1 });
    expect(seen).toEqual(['verifying', 'on', 'denied']);
    expect(seen.map(shareFailed)).toEqual([false, false, true]);
    expect(shareFailed('error')).toBe(true);
    expect(shareFailed('unsupported')).toBe(true);
    expect(shareFailed('paused')).toBe(false);
  });
});

describe('off and on again during the check', () => {
  it('an older check that is refused late does not undo the newer one', async () => {
    browser();
    localStorage.removeItem('bp.session.v1');
    const answers: ((r: Response) => void)[] = [];
    vi.stubGlobal('fetch', () => new Promise<Response>((r) => answers.push(r)));
    vi.stubGlobal('window', { turnstile: { render: (_: unknown, o: { callback: (t: string) => void }) => { o.callback('t'); return '1'; }, remove: () => {} } });
    Object.assign(document, { createElement: () => ({ style: {}, remove: () => {} }), body: { appendChild: () => {} } });
    const s = new Sharing([], 'sg_to_jb');
    const first = s.start();
    await vi.waitFor(() => expect(answers.length).toBe(1));
    s.pause();
    const second = s.start();
    await vi.waitFor(() => expect(answers.length).toBe(2));
    answers[1](new Response(JSON.stringify({ token: 'new', expires_at: new Date(Date.now() + 864e5).toISOString() })));
    await second;
    answers[0](new Response('{}', { status: 403 }));
    await first;
    expect(s.status.state).toBe('on');
    expect((s as unknown as { session: { token: string } | null }).session?.token).toBe('new');
    s.pause();
  });
});

describe('one session, one anonymous ID (v1.6.12)', () => {
  const zone = { id: 'z', dir: 'sg_to_jb' as const, geom: { type: 'Polygon' as const, coordinates: [[[103.79, 1.29], [103.81, 1.29], [103.81, 1.31], [103.79, 1.31], [103.79, 1.29]]] } };
  const T0 = Date.parse('2026-12-26T02:00:00Z');
  const session = (x: object) => localStorage.setItem('bp.session.v1', JSON.stringify({ token: 'old', expires_at: new Date(T0 + 20 * 3600_000).toISOString(), ...x }));
  /** Turnstile that passes (or not) at once, and a server that hands out new sessions */
  function server(pass = true) {
    const rpc: { token: string; anons: string[] }[] = [];
    let checks = 0, made = 0;
    vi.stubGlobal('window', { turnstile: { render: (_: unknown, o: Record<string, (t?: string) => void>) => { checks++; if (pass) o.callback('ok'); else o['error-callback'](); return 'w'; }, remove: () => {} } });
    Object.assign(document, { createElement: () => ({ style: {}, remove: () => {} }), body: { appendChild: () => {} } });
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      if (url === '/session') return Response.json({ token: `new${++made}`, expires_at: new Date(Date.now() + 86_400_000).toISOString() });
      const b = JSON.parse(init.body);
      if (b.batch) rpc.push({ token: b.session_token, anons: b.batch.map((i: { anon: string }) => i.anon) });
      return Response.json({ ok: true });
    });
    return { rpc, get checks() { return checks; } };
  }
  const settle = () => vi.advanceTimersByTimeAsync(30_000);
  async function visit(geo: Geo, i0 = 0) {
    for (let i = i0; i < i0 + 4; i++) { vi.setSystemTime(Date.now() + 20_000); geo.ok!({ ...fix, timestamp: Date.now() }); }
    await settle(); await settle();
  }

  it('a session with no ID yet is used, and remembered as this ID\'s', async () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const geo = browser(); session({});
    const srv = server();
    const s = new Sharing([zone], 'sg_to_jb');
    await s.start();
    await visit(geo);
    const id = JSON.parse(localStorage.getItem('bp.anon.v1')!).id;
    expect(srv.rpc[0]).toMatchObject({ token: 'old' });
    expect(srv.rpc[0].anons.every((a) => a === id)).toBe(true);
    expect(JSON.parse(localStorage.getItem('bp.session.v1')!).anon).toBe(id);
    expect(srv.checks).toBe(0);
    s.pause();
  });
  it('starting with a session that belongs to an ID now over gets a new one, once', async () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const geo = browser(); session({ anon: 'gone' });
    const srv = server();
    const s = new Sharing([zone], 'sg_to_jb');
    await s.start();
    expect(srv.checks).toBe(1);
    await visit(geo);
    expect(srv.rpc.length).toBeGreaterThan(0);
    expect(srv.rpc.every((r) => r.token === 'new1')).toBe(true);
    expect(srv.checks).toBe(1);
    s.pause();
  });
  it('when the ID changes while sharing, the new ID is never sent with the old session', async () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const geo = browser(); session({ anon: 'A' });
    localStorage.setItem('bp.anon.v1', JSON.stringify({ id: 'A', at: T0 - 24 * 3600_000 + 60_000 })); // over in a minute
    const srv = server();
    const s = new Sharing([zone], 'sg_to_jb');
    await s.start();
    expect(srv.checks).toBe(0);
    vi.setSystemTime(T0 + 120_000);
    await visit(geo);
    expect(srv.checks).toBe(1);
    expect(srv.rpc.length).toBeGreaterThan(0);
    expect(srv.rpc.some((r) => r.token === 'old')).toBe(false);
    s.pause();
  });
  it('a check that fails is not asked again for 5 minutes, and the visits wait', async () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const geo = browser(); session({ anon: 'A' });
    localStorage.setItem('bp.anon.v1', JSON.stringify({ id: 'A', at: T0 - 24 * 3600_000 + 60_000 }));
    const srv = server(false);
    const s = new Sharing([zone], 'sg_to_jb');
    await s.start();
    vi.setSystemTime(T0 + 120_000);
    await visit(geo);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(srv.checks).toBe(1);
    expect(srv.rpc).toEqual([]);
    expect(s.status.pending).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(srv.checks).toBe(2);
    await vi.advanceTimersByTimeAsync(400_000); // each wait is twice the one before
    expect(srv.checks).toBe(2);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(srv.checks).toBe(3);
    s.pause();
  });
  it('a server that refuses every session does not start a check every half minute', async () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const geo = browser(); session({});
    const srv = server();
    const made = fetch;
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => (url === '/session' ? made(url, init as RequestInit) : new Response('invalid session', { status: 403 })));
    const s = new Sharing([zone], 'sg_to_jb');
    await s.start();
    await visit(geo);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(srv.checks).toBeGreaterThan(0);
    expect(srv.checks).toBeLessThanOrEqual(3);
    expect(s.status.pending).toBeGreaterThan(0);
    s.pause();
  });
});

describe('the pin on the Map (v1.7.0)', () => {
  it('has each reading while sharing, and nothing once sharing pauses; the shared status never carries it', async () => {
    vi.useFakeTimers();
    const geo = browser(), s = new Sharing([], 'sg_to_jb'), seen: unknown[] = [];
    s.onChange = (x) => seen.push(x);
    await s.start();
    expect(getHere()).toBeNull();
    geo.ok!(fix);
    expect(getHere()).toEqual({ lat: 1.3, lng: 103.8, acc: 10 });
    expect(JSON.stringify(seen)).not.toContain('103.8');
    s.pause();
    expect(getHere()).toBeNull();
  });
  it('goes when the phone blocks location', async () => {
    vi.useFakeTimers();
    const geo = browser(), s = new Sharing([], 'sg_to_jb');
    await s.start();
    geo.ok!(fix);
    geo.err!({ code: 1, PERMISSION_DENIED: 1 });
    expect(getHere()).toBeNull();
  });
  it('goes while the phone cannot tell where it is, and is back with the next reading; a slow reading alone keeps it', async () => {
    vi.useFakeTimers();
    const geo = browser(), s = new Sharing([], 'sg_to_jb');
    await s.start();
    geo.ok!(fix);
    geo.err!({ code: 3, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); // standing still in the queue
    expect(getHere()).not.toBeNull();
    geo.err!({ code: 2, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    expect(getHere()).toBeNull();
    expect(s.status.state).toBe('on');
    geo.ok!(fix);
    expect(getHere()).not.toBeNull();
    s.pause();
  });
  it('a reading that arrives after the page is hidden does not bring it back: no old place on return', async () => {
    vi.useFakeTimers();
    const geo = browser(); let vis = () => {};
    const doc = { visibilityState: 'visible', addEventListener: (_: string, f: () => void) => { vis = f; }, removeEventListener: () => {} };
    vi.stubGlobal('document', doc);
    const s = new Sharing([], 'sg_to_jb');
    await s.start();
    geo.ok!(fix);
    doc.visibilityState = 'hidden'; vis();
    geo.ok!(fix);
    doc.visibilityState = 'visible'; vis();
    expect(getHere()).toBeNull();
    geo.ok!(fix);
    expect(getHere()).not.toBeNull();
    s.pause();
  });
  it('a reading that arrives after a pause does not bring it back', async () => {
    vi.useFakeTimers();
    const geo = browser(), s = new Sharing([], 'sg_to_jb');
    await s.start();
    s.pause();
    geo.ok!(fix);
    expect(getHere()).toBeNull();
  });
});
