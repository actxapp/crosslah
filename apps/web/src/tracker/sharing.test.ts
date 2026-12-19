import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sharing } from './sharing';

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
