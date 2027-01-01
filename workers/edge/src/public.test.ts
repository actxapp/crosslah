// What anyone on the internet can ask for (v1.9.0): the timetable file on GitHub may be attacked or gone without visitors noticing,
// and the addresses that only take a POST answer a plain 404 to everything else.
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class { } }));
import worker, { type Env } from './index';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the timetable file on GitHub', () => {
  const way = { id: 'x', svc: 'J30', hub: 'jbs', out: [], back: [] }, kept = { v: 1, built: 'kept', feeds: { jb: { until: null } }, ways: [way] };
  /** the file the Worker saves for visitors at the hourly look, with GitHub answering like this */
  const savedWhen = async (github: () => Response | Promise<Response>) => {
    vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2027, 0, 1, 8, 1)); // minute 1: the hourly look
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let saved: unknown = null;
    vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('releases/download')) return github();
      if (url.includes('app_config')) return Response.json([{ value: 'on' }]);
      if (url.endsWith('/onward.json')) { if (init?.method && init.method !== 'GET') saved = JSON.parse(String(init.body)); return Response.json(kept); }
      if (url.endsWith('/onward-live.json')) return new Response('', { status: 404 });
      return url.includes('vehicle-position') ? new Response(new Uint8Array()) : Response.json({});
    });
    const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', CAMERA_IDS: '' } as unknown as Env;
    let done: Promise<unknown> = Promise.resolve();
    await worker.scheduled({ scheduledTime: Date.now() } as never, env, { waitUntil: (p: Promise<unknown>) => { done = p; } } as never);
    const end = done.then(() => true, () => true);
    for (let i = 0, over = false; i < 200 && !over; i++) { await vi.advanceTimersByTimeAsync(500); over = await Promise.race([end, Promise.resolve(false)]); }
    return saved as { built?: string } | null;
  };
  it('a new good one is taken', async () => expect((await savedWhen(() => Response.json({ ...kept, built: 'new' })))?.built).toBe('new'));
  for (const [what, answer] of [
    ['busy', () => new Response('slow down', { status: 429 })], ['gone', () => new Response('not found', { status: 404 })],
    ['out of reach', () => Promise.reject(new TypeError('connection lost'))], ['an error page', () => new Response('<html>')], ['something else', () => Response.json({ v: 1, ways: [] })],
  ] as [string, () => Response | Promise<Response>][]) it(`${what}: visitors keep the last good one`, async () => expect((await savedWhen(answer))?.built).toBe('kept'));
});

describe('addresses that only take a POST', () => {
  it('say 404 to anything else, and never reach the page files', async () => {
    const files = vi.fn(async () => { throw new Error('no such file'); }), env = { ASSETS: { fetch: files } } as unknown as Env;
    for (const path of ['/hello', '/feedback', '/session', '/__publish', '/__vision', '/__scheduled', '/traffic/pass'])
      expect([path, (await worker.fetch(new Request(`https://crosslah.test${path}`, { headers: { 'user-agent': 'Mozilla/5.0' } }), env, {} as never)).status]).toEqual([path, 404]);
    expect((await worker.fetch(new Request('https://crosslah.test/data/live.json', { method: 'POST' }), env, {} as never)).status).toBe(404);
    expect(files).not.toHaveBeenCalled();
  });
});
