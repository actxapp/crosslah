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
