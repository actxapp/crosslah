import { describe, expect, it } from 'vitest';
import { PASS_TTL_MS, TRIPS, handleTomTom, parseSummary, sameOrigin, signPass, tripUrl, verifyPass, type TomTomDeps } from './tomtom';

describe('tomtom pass-through', () => {
  it('knows exactly the four crossing trips', () => {
    expect(Object.keys(TRIPS).sort()).toEqual(['causeway_jb_to_sg', 'causeway_sg_to_jb', 'second_link_jb_to_sg', 'second_link_sg_to_jb']);
  });

  it('builds a live-traffic routing URL only for a known trip', () => {
    const u = tripUrl('causeway_sg_to_jb', 'KEY');
    expect(u).toMatch(/^https:\/\/api\.tomtom\.com\/routing\/1\/calculateRoute\/[\d.]+,[\d.]+:[\d.]+,[\d.]+\/json\?/);
    expect(u).toContain('traffic=true');
    expect(tripUrl('../etc', 'KEY')).toBeNull();
  });

  it('reads travel time and delay in minutes', () => {
    const j = { routes: [{ summary: { travelTimeInSeconds: 2203, trafficDelayInSeconds: 693 } }] };
    expect(parseSummary(j)).toEqual({ minutes: 37, delay: 12 });
    expect(parseSummary({})).toBeNull();
  });

  it('serves only pages from the same site', () => {
    const req = (h: Record<string, string>) => new Request('https://crosslah.example/traffic/tomtom', { headers: h });
    expect(sameOrigin(req({ 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(sameOrigin(req({ origin: 'https://crosslah.example' }))).toBe(true);
    expect(sameOrigin(req({ 'sec-fetch-site': 'cross-site' }))).toBe(false);
    expect(sameOrigin(req({ origin: 'https://evil.example' }))).toBe(false);
    expect(sameOrigin(req({}))).toBe(false);
  });
});

describe('handleTomTom', () => {
  const ok = { routes: [{ summary: { travelTimeInSeconds: 600, trafficDelayInSeconds: 60 } }] };
  const req = (ip = '1.2.3.4') => new Request('https://x.example/traffic/tomtom?trip=causeway_sg_to_jb', { headers: { 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': ip, 'x-traffic-pass': 'good' } });
  const deps = (o: Partial<TomTomDeps> = {}) => {
    const calls = { take: [] as number[], fetch: 0 };
    const d: TomTomDeps = {
      key: 'K', cap: undefined,
      limit: async () => true,
      take: async (cap) => { calls.take.push(cap); return true; },
      fetch: async () => { calls.fetch++; return Response.json(ok); },
      pass: async (p) => (p === 'good' ? 'n1' : null),
      ...o,
    };
    return { d, calls };
  };

  it('passes the result through, never cacheable', async () => {
    const { d } = deps();
    const r = await handleTomTom(req(), d);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    expect(await r.json()).toMatchObject({ minutes: 10, delay: 1 });
  });

  it('refuses a visitor over the per-IP limit without spending the daily allowance', async () => {
    const { d, calls } = deps({ limit: async () => false });
    expect((await handleTomTom(req(), d)).status).toBe(429);
    expect(calls.take).toEqual([]);
    expect(calls.fetch).toBe(0);
  });

  it('stops at the daily cap without calling TomTom', async () => {
    const { d, calls } = deps({ take: async () => false });
    expect((await handleTomTom(req(), d)).status).toBe(429);
    expect(calls.fetch).toBe(0);
  });

  it('answers 503 instead of crashing when the counter or TomTom is unreachable', async () => {
    expect((await handleTomTom(req(), deps({ take: async () => { throw new Error('db down'); } }).d)).status).toBe(503);
    expect((await handleTomTom(req(), deps({ fetch: async () => { throw new Error('net'); } }).d)).status).toBe(503);
  });

  it('uses 600 a day (inside TomTom\'s 20,000 free Routing requests a month) when the cap is empty or not a number', async () => {
    for (const cap of ['', 'abc', undefined]) {
      const { d, calls } = deps({ cap });
      await handleTomTom(req(), d);
      expect(calls.take).toEqual([600]);
    }
  });
});

describe('traffic pass (issued after the Turnstile check)', () => {
  const now = Date.UTC(2026, 11, 17, 4);
  it('accepts its own pass until it expires', async () => {
    const p = await signPass('s3cret', now);
    expect(await verifyPass('s3cret', p, now + PASS_TTL_MS - 1000)).toBeTruthy();
    expect(await verifyPass('s3cret', p, now + PASS_TTL_MS + 1000)).toBeNull();
  });
  it('rejects a forged, altered or foreign pass', async () => {
    const p = await signPass('s3cret', now);
    const [exp, nonce, sig] = p.split('.');
    expect(await verifyPass('other', p, now)).toBeNull();
    expect(await verifyPass('s3cret', `${Number(exp) + 3600_000}.${nonce}.${sig}`, now)).toBeNull();
    expect(await verifyPass('s3cret', 'junk', now)).toBeNull();
    expect(await verifyPass('s3cret', null, now)).toBeNull();
  });
});

describe('handleTomTom with a traffic pass', () => {
  const deps = (over: Partial<TomTomDeps> = {}): TomTomDeps => ({
    key: 'K', cap: '600', limit: async () => true, take: async () => true,
    fetch: async () => Response.json({ routes: [{ summary: { travelTimeInSeconds: 1200, trafficDelayInSeconds: 60 } }] }),
    pass: async (p) => (p === 'good' ? 'nonce1' : null), ...over,
  });
  const req = (pass?: string) => new Request('https://x.example/traffic/tomtom?trip=causeway_sg_to_jb', {
    headers: { 'sec-fetch-site': 'same-origin', ...(pass ? { 'x-traffic-pass': pass } : {}) },
  });
  it('refuses a request without a valid pass, even from our own pages', async () => {
    expect((await handleTomTom(req(), deps())).status).toBe(401);
    expect((await handleTomTom(req('bad'), deps())).status).toBe(401);
  });
  it('limits per pass, not only per IP', async () => {
    const keys: string[] = [];
    await handleTomTom(req('good'), deps({ limit: async (k) => { keys.push(k); return true; } }));
    expect(keys).toContain('pass:nonce1');
  });
  it('answers with minutes for a valid pass', async () => {
    const r = await handleTomTom(req('good'), deps());
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ minutes: 20, delay: 1 });
  });
});
