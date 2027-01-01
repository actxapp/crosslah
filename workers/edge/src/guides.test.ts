// The guide pages (v2.1.0): the hourly copy of their figures, and the answer to a guide address. Whatever goes wrong with the
// figures, a person gets the page.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class { } }));
import { GUIDES } from '../../../apps/web/src/guides/pages';
import { SAMPLE, SAMPLE_AT } from '../../../apps/web/src/guides/sample';
import worker, { type Env } from './index';

const SECRETS = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the hourly copy', () => {
  const run = async (minute: number, build: () => Response = () => Response.json(SAMPLE)) => {
    vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2027, 0, 1, 8, minute));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const built: string[] = [], saved: Record<string, string> = {};
    vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.url;
      const fn = url.match(/\/rpc\/(\w+)$/)?.[1];
      if (fn) { built.push(fn); return fn === 'build_guides' ? build() : Response.json({}); }
      const key = url.match(/\/object\/data\/(.+)$/)?.[1];
      if (key && init?.method === 'POST') saved[key] = String(init.body);
      return Response.json({});
    });
    let done: Promise<unknown> = Promise.resolve();
    await worker.scheduled({ scheduledTime: Date.now() } as never, { ...SECRETS, CAMERA_IDS: '' } as unknown as Env, { waitUntil: (p: Promise<unknown>) => { done = p; } } as never);
    const end = done.then(() => true, () => true);
    for (let i = 0, over = false; i < 200 && !over; i++) { await vi.advanceTimersByTimeAsync(500); over = await Promise.race([end, Promise.resolve(false)]); }
    return { times: built.filter((f) => f === 'build_guides').length, saved, errors: error.mock.calls.map(String) };
  };

  it('once an hour, two minutes after the hour\'s estimates are kept', async () => {
    const r = await run(43);
    expect(r.times).toBe(1);
    expect(JSON.parse(r.saved['guides.json'])).toEqual(SAMPLE);
    for (const m of [0, 31, 41, 42, 44, 49]) expect([m, (await run(m)).times]).toEqual([m, 0]);
  });
  it('a failed one is noted, the last good file stays, and the rest of that minute goes on', async () => {
    const r = await run(43, () => new Response('no such function', { status: 404 }));
    expect(r.errors.join()).toContain('build_guides');
    expect(r.saved['guides.json']).toBeUndefined();
    expect(r.saved['snapshot.json']).toBeDefined();
  });
});

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
describe('a guide address', () => {
  const kept = new Map<string, Response>(), files = vi.fn(async (r: Request) => new Response(`file ${new URL(r.url).pathname}`, { status: 404 }));
  let reads = 0;
  const env = { ...SECRETS, ASSETS: { fetch: files } } as unknown as Env;
  /** the figures file answers like this */
  const figures = (answer: (signal?: AbortSignal | null) => Response | Promise<Response>) => vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => { reads++; return answer(init?.signal); });
  const ask = async (path: string, init: RequestInit = {}) => {
    const waits: Promise<unknown>[] = [];
    const r = await worker.fetch(new Request(`https://crosslah.app${path}`, { redirect: 'manual', ...init, headers: { 'user-agent': PHONE, ...init.headers } }), env, { waitUntil: (p: Promise<unknown>) => { waits.push(p); } } as never);
    await Promise.all(waits);
    return r;
  };
  beforeEach(() => {
    kept.clear(); files.mockClear(); reads = 0;
    vi.useFakeTimers({ now: SAMPLE_AT * 1000 + 600_000, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.stubGlobal('caches', { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, res: Response) => { kept.set(r.url, res); } } });
    figures(() => Response.json(SAMPLE));
  });

  it('answers with the page, its figures, and the safety headers Cloudflare does not add to what a Worker makes', async () => {
    const r = await ask('/drive/'), html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('<h1>');
    expect(html).toContain('39'); // the sample's minutes by car to JB
    expect(Object.fromEntries(r.headers)).toEqual({
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; script-src https://static.cloudflareinsights.com; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    expect(html).toContain('<link rel="canonical" href="https://crosslah.app/drive/"');
  });
  it('HEAD: the same without the page; anything but a read: 404', async () => {
    const r = await ask('/zh/walk/', { method: 'HEAD' });
    expect([r.status, await r.text(), r.headers.get('content-type')]).toEqual([200, '', 'text/html; charset=utf-8']);
    expect((await ask('/drive/', { method: 'POST' })).status).toBe(404);
    expect(files).not.toHaveBeenCalled();
  });
  it('without its last slash it is sent on, with whatever came behind it', async () => {
    const r = await ask('/drive?utm_source=chatgpt.com'), ms = await ask('/ms/best-time');
    expect([r.status, r.headers.get('location')]).toEqual([301, 'https://crosslah.app/drive/?utm_source=chatgpt.com']);
    expect(ms.headers.get('location')).toBe('https://crosslah.app/ms/best-time/');
  });
  it('a search engine and an AI assistant get the page a phone gets', async () => {
    const phone = await (await ask('/causeway/')).text();
    for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)', 'python-requests/2.31', ''])
      expect(await (await ask('/causeway/', { headers: { 'user-agent': ua } })).text()).toBe(phone);
  });
  it('any other address goes to the page files', async () => {
    for (const p of ['/ms/nothing/', '/en/drive/', '/drive/x/', '/nothing', '/ms/', '/Drive/']) expect([p, await (await ask(p)).text()]).toEqual([p, `file ${p}`]);
    expect(reads).toBe(0);
  });

  it('two visits within ten minutes read the figures once', async () => {
    await ask('/drive/'); await ask('/ms/bus/');
    expect(reads).toBe(1);
    expect([...kept.values()].map((r) => r.headers.get('cache-control'))).toEqual(['public, max-age=600']);
  });
  for (const [what, answer] of [
    ['not there yet', () => new Response('{"error":"not_found"}', { status: 400 })], ['a server error', () => new Response('oops', { status: 500 })], ['out of reach', () => Promise.reject(new TypeError('connection lost'))],
    ['not JSON', () => new Response('<html>')], ['something else', () => Response.json({ at: 'now' })], ['empty', () => new Response('')],
  ] as [string, () => Response | Promise<Response>][]) it(`figures ${what}: the page comes without them, and is asked for again soon`, async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    figures(answer);
    const r = await ask('/causeway/'), html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('Open the app for the time right now');
    expect(html).not.toMatch(/null|undefined|NaN/);
    expect(r.headers.get('cache-control')).toBe('public, max-age=60');
    await ask('/causeway/');
    expect(reads).toBe(1); // a broken file is not read again for every visitor
    expect([...kept.values()][0].headers.get('cache-control')).toBe('public, max-age=60');
  });
  it('figures that never come: the page is sent after 3 seconds', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    figures((signal) => new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('stopped')))));
    let r: Response | null = null;
    const asked = ask('/drive/').then((x) => { r = x; });
    await vi.advanceTimersByTimeAsync(2900); expect(r).toBeNull();
    await vi.advanceTimersByTimeAsync(200); await asked;
    expect(r!.status).toBe(200);
  });
  it('the store of kept answers being out does not stop the page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('caches', { default: { match: async () => { throw new Error('no store'); }, put: async () => { throw new Error('no store'); } } });
    expect((await ask('/drive/')).status).toBe(200);
  });
  it('the figures file itself is not one a visitor can ask for', async () => {
    const r = await ask('/data/guides.json', { headers: { 'sec-fetch-site': 'same-origin' } });
    expect([r.status, reads]).toEqual([404, 0]);
  });
});

describe('wrangler.jsonc', () => {
  const { assets } = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/(^|\s)\/\/.*$/gm, '')) as { assets: { binding?: string; not_found_handling: string; run_worker_first: string[] } };
  it('sends the guide addresses to the Worker, and lets it hand the others on to the page files', () => {
    for (const g of GUIDES) expect(assets.run_worker_first).toEqual(expect.arrayContaining([`/${g}`, `/${g}/`]));
    expect(assets.run_worker_first).toEqual(expect.arrayContaining(['/ms/*', '/zh/*', '/ta/*']));
    expect(assets.binding).toBe('ASSETS');
  });
  it('a wrong address is a 404, not the app', () => expect(assets.not_found_handling).toBe('404-page'));
});
