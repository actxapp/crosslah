import { describe, expect, it } from 'vitest';
import { PASS_TTL_MS, TRIPS, dailyCap, handleTomTom, parseSummary, partOf, sameOrigin, signPass, tripUrl, verifyPass, type TomTomDeps } from './tomtom';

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

  it('asks for the slow stretches along the route, and starts and ends the Second Link trips on the expressways', () => {
    expect(tripUrl('causeway_jb_to_sg', 'KEY')).toContain('sectionType=traffic');
    // checked live 20 Dec 2026: the old points sat on local roads, and TomTom drove a 34 km loop by Forest City
    expect(TRIPS.second_link_sg_to_jb).toEqual([[1.3220, 103.7026], [1.3882, 103.5921]]);
    expect(TRIPS.second_link_jb_to_sg).toEqual([[1.4250, 103.6022], [1.3441, 103.6413]]);
    // JB → SG start further back on the main way in, so a long queue to the Johor checkpoint shows (checked live 20 Dec)
    expect(TRIPS.causeway_jb_to_sg[0]).toEqual([1.4932, 103.7666]);
  });

  it('places a point of each trip on its road, checkpoints or bridge', () => {
    // Causeway by latitude: Johor road, BSI, the bridge, Woodlands, the Singapore road
    expect(partOf('causeway_jb_to_sg', 1.4720, 103.761)).toBe('road');
    expect(partOf('causeway_jb_to_sg', 1.4650, 103.768)).toBe('jb');
    expect(partOf('causeway_jb_to_sg', 1.4550, 103.768)).toBe('bridge');
    expect(partOf('causeway_jb_to_sg', 1.4440, 103.768)).toBe('sg');
    expect(partOf('causeway_jb_to_sg', 1.4300, 103.762)).toBe('sg');
    expect(partOf('causeway_sg_to_jb', 1.4300, 103.762)).toBe('road');
    expect(partOf('causeway_sg_to_jb', 1.4720, 103.761)).toBe('jb');
    // Second Link: the bridge, Tuas and the AYE by longitude; west of the bridge the E3 by latitude (KSAB south of 1.392)
    expect(partOf('second_link_jb_to_sg', 1.3957, 103.5877)).toBe('road');
    expect(partOf('second_link_jb_to_sg', 1.4100, 103.5950)).toBe('road'); // the E3 north of KSAB, east of 103.59
    expect(partOf('causeway_jb_to_sg', 1.4932, 103.7666)).toBe('road');
    expect(partOf('second_link_jb_to_sg', 1.3784, 103.5974)).toBe('jb');
    expect(partOf('second_link_jb_to_sg', 1.3539, 103.6290)).toBe('bridge');
    expect(partOf('second_link_jb_to_sg', 1.3484, 103.6370)).toBe('sg');
    expect(partOf('second_link_sg_to_jb', 1.3220, 103.7026)).toBe('road');
  });

  it('splits TomTom\'s delay into road, checkpoints and bridge by the distance of each slow stretch in each', () => {
    const pts = [[1.4720, 103.761], [1.4665, 103.768], [1.4645, 103.768], [1.4625, 103.768], [1.4605, 103.768], [1.4440, 103.768]].map(([latitude, longitude]) => ({ latitude, longitude }));
    const j = { routes: [{ summary: { travelTimeInSeconds: 1730, trafficDelayInSeconds: 600 }, legs: [{ points: pts }], sections: [
      { sectionType: 'TRAVEL_MODE', startPointIndex: 0, endPointIndex: 5 },
      // 240 s over three equal stretches: two at BSI (mid 1.4655, 1.4635), one on the bridge (mid 1.4615)
      { sectionType: 'TRAFFIC', startPointIndex: 1, endPointIndex: 4, delayInSeconds: 240 },
      // a stretch given as one point counts where that point is
      { sectionType: 'TRAFFIC', startPointIndex: 5, endPointIndex: 5, delayInSeconds: 360 },
    ] }] };
    expect(parseSummary(j, 'causeway_jb_to_sg')).toEqual({ minutes: 29, delay: 10, parts: { road: 0, jb: 2.7, bridge: 1.3, sg: 6 } });
  });
  it('a long straight stretch weighs more than many points bunched on a ramp', () => {
    // 3 points close together at BSI, then one long hop to mid-bridge: the bridge gets most of the delay
    const pts = [[1.4660, 103.768], [1.4659, 103.768], [1.4658, 103.768], [1.4500, 103.768]].map(([latitude, longitude]) => ({ latitude, longitude }));
    const j = { routes: [{ summary: { travelTimeInSeconds: 600, trafficDelayInSeconds: 300 }, legs: [{ points: pts }], sections: [{ sectionType: 'TRAFFIC', startPointIndex: 0, endPointIndex: 3, delayInSeconds: 300 }] }] };
    const parts = parseSummary(j, 'causeway_jb_to_sg')!.parts!;
    expect(parts.bridge).toBeGreaterThan(4);
    expect(parts.jb + parts.bridge).toBeCloseTo(5, 1);
  });
  it('gives no split when TomTom sends no route points', () => {
    expect(parseSummary({ routes: [{ summary: { travelTimeInSeconds: 600, trafficDelayInSeconds: 60 } }] }, 'causeway_jb_to_sg')).toEqual({ minutes: 10, delay: 1 });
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

describe('dailyCap', () => {
  it('is a whole number above 0, else 600, the same for visitors and the admin check', () => {
    expect(dailyCap(undefined)).toBe(600);
    expect(dailyCap('')).toBe(600);
    expect(dailyCap('-1')).toBe(600);
    expect(dailyCap('abc')).toBe(600);
    expect(dailyCap('600.5')).toBe(600);
    expect(dailyCap('300')).toBe(300);
  });
});
