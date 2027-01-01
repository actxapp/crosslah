// Cloudflare's free plan lets one run make 50 requests to other sites; the 51st throws. This plays a whole hour of the
// schedule against stand-in answers and counts, at the worst: new camera frames and every hourly forecast due in every run.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class { } }));
import worker, { type Env } from './index';
import { BRIDGE_LINKS } from './bands';

// every page holds the links we want, from the first to the last, so no neighbouring page is read
const LINKS = [0, ...Object.values(BRIDGE_LINKS).flat(), 999_999].map((id) => ({ LinkID: String(id), RoadName: 'X', SpeedBand: 5, StartLat: '1.44', StartLon: '103.76', EndLat: '1.45', EndLon: '103.77' }));
const page = (url: string, total: number, row: (i: number) => unknown) => {
  const skip = Number(new URL(url).searchParams.get('$skip') ?? 0);
  return { value: Array.from({ length: Math.max(0, Math.min(500, total - skip)) }, (_, i) => row(skip + i)) };
};
let frame = 0;
const answers: [RegExp, (url: string) => unknown][] = [
  [/rpc\/build_snapshot/, () => ({ net: 'v1', net_next: null })],
  [/rpc\/build_histories/, () => ['a', 'b', 'c', 'd', 'e'].map((journey) => ({ journey, doc: '{}' }))],
  [/rpc\/crowd_targets/, () => Array.from({ length: 15 }, (_, i) => ({ code: String(46100 + i), services: ['170'] }))],
  [/rpc\/cam_usual/, () => []],
  [/rpc\//, () => ({})],
  [/rest\/v1\/app_config/, () => [{ value: 'on' }]],
  [/object\/authenticated\/data\/cameras\.json/, () => ({ generated_at: new Date(Date.now() - 6e5).toISOString(), source: 'x', frames: [], history: { 2701: Array.from({ length: 12 }, (_, i) => [`u${i}`, new Date(Date.now() - i * 3e5).toISOString()]) } })],
  [/object\/authenticated\/data\/cam_usual\.json/, () => ({ at: new Date(Date.now() - 2 * 3600e3).toISOString(), rows: [] })], // the hourly re-read, every time
  [/object\/authenticated\/data\/onward\.json/, () => ({ v: 1, feeds: {}, ways: [{ id: 'x', svc: 'J30', hub: 'jbs', out: [], back: [] }] })],
  [/object\/authenticated\/data\//, () => ({})],
  [/releases\/download/, () => ({ v: 1, feeds: {}, ways: [{ id: 'x', svc: 'J30', hub: 'jbs', out: [], back: [] }] })],
  [/traffic-images/, () => ({ items: [{ cameras: ['2701', '2702', '2704', '4703', '4712', '4713'].map((camera_id) => ({ camera_id, image: `https://img.test/${camera_id}-${frame++}.jpg`, timestamp: new Date().toISOString(), location: { latitude: 1.4, longitude: 103.7 } })) }] })],
  [/taxi-availability/, () => ({ features: [{ properties: { timestamp: new Date().toISOString() }, geometry: { coordinates: [[103.7683, 1.4452], [103.8, 1.3]] } }] })],
  [/EstTravelTimes/, (u) => page(u, 600, () => ({ Name: 'BKE', FarEndPoint: 'WOODLANDS', EstTime: 3 }))],
  [/TrafficIncidents/, () => ({ value: [] })],
  [/TrafficSpeedBands/, () => ({ value: LINKS })],
  [/BusArrival/, () => ({ Services: [{ ServiceNo: '170', NextBus: { EstimatedArrival: new Date(Date.now() + 3e5).toISOString(), Load: 'SEA', Monitored: 1, Latitude: '1.44', Longitude: '103.76' } }] })],
  [/exchangerates/, () => [{ date: '2027-01-01', sgd: 3.1 }]],
  [/./, () => ({ value: [] })],
];

describe('requests in one run', () => {
  let n = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      n += url.includes('releases/download') ? 2 : 1; // GitHub sends the reader on to its file store
      if (url.includes('vehicle-position')) return new Response(new Uint8Array());
      if (url.includes('img.test')) return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 4, 56, 7, 128, 3, 1, 34, 0, 2, 17, 1, 3, 17, 1, 0xff, 0xd9]));
      return Response.json(answers.find(([re]) => re.test(url))![1](url));
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('stays under 50 in every minute of the hour', async () => {
    const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', LTA_DATAMALL_KEY: 'k', CAMERA_IDS: '2701,2702,2704,4703,4712,4713', AI: { run: async () => [] } } as unknown as Env;
    const counts: [number, number][] = [];
    for (let m = 0; m < 60; m++) {
      vi.setSystemTime(Date.UTC(2027, 0, 1, 16, m)); // the hour that also reads the daily MRT forecast
      n = 0;
      let done: Promise<unknown> = Promise.resolve();
      await worker.scheduled({ scheduledTime: Date.now() } as never, env, { waitUntil: (p: Promise<unknown>) => { done = p; } } as never);
      const end = done.then(() => true);
      for (let i = 0, over = false; i < 400 && !over; i++) { await vi.advanceTimersByTimeAsync(500); over = await Promise.race([end, Promise.resolve(false)]); }
      await end;
      counts.push([m, n]);
    }
    if (process.env.SHOW) console.log(counts.map(([m, c]) => `${m}:${c}`).join(' '));
    expect(counts.filter(([, c]) => c >= 50)).toEqual([]);
  }, 30_000);
});
