import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class {} }));
import worker from './index';

// Local runs use Cloudflare's test secret, which skips the site and action checks, so only this notices a route that
// asks for the wrong one.
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', TURNSTILE_SECRET: '0x4AAAAAAAreal', TOM_TOM_KEY: 'k', SESSION_TTL_HOURS: '24' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
async function post(path: string, action: string, hostname = 'crosslah.app', headers: Record<string, string> = {}, more: object = {}) {
  vi.useFakeTimers({ now: Date.parse('2027-02-01T00:00:00Z'), toFake: ['Date'] });
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url));
    return /siteverify/.test(String(url)) ? Response.json({ success: true, hostname, action }) : Response.json('2027-02-02T00:00:00Z');
  });
  const req = new Request(`https://crosslah.app${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'user-agent': PHONE, ...headers },
    body: JSON.stringify({ turnstile: 'tok', topic: 'idea', body: 'more cameras' }),
  });
  const status = (await worker.fetch(req, { ...env, ...more } as unknown as Parameters<typeof worker.fetch>[1], {} as Parameters<typeof worker.fetch>[2])).status;
  return { status, db: asked.filter((u) => u.startsWith('https://db.test')).length, checks: asked.filter((u) => /siteverify/.test(u)).length };
}

describe('each route takes only a bot check made for it, on this site', () => {
  const uses = { '/session': 'share', '/feedback': 'feedback', '/traffic/pass': 'traffic' };
  for (const [path, action] of Object.entries(uses)) {
    it(path, async () => {
      expect((await post(path, action)).status).toBe(200);
      for (const other of Object.values(uses).filter((a) => a !== action)) expect(await post(path, other)).toMatchObject({ status: 403, db: 0 });
      expect(await post(path, action, 'example.com')).toMatchObject({ status: 403, db: 0 });
    });
  }
});

describe('scripts and floods are turned away before anything is counted or stored', () => {
  for (const [path, action] of [['/session', 'share'], ['/feedback', 'feedback'], ['/traffic/pass', 'traffic'], ['/hello', '']]) {
    it(`${path}: a script tool is refused, even with the right headers`, async () => {
      expect(await post(path, action, 'crosslah.app', { 'user-agent': 'python-requests/2.31' })).toEqual({ status: 403, db: 0, checks: 0 });
    });
  }
  it('/session: only from our own pages', async () => {
    expect(await post('/session', 'share', 'crosslah.app', { 'sec-fetch-site': 'cross-site' })).toEqual({ status: 403, db: 0, checks: 0 });
  });
  it('/session: past the limit for one address → 429', async () => {
    const keys: string[] = [];
    const lim = (success: boolean) => ({ SESSION_LIMIT: { limit: async (o: { key: string }) => { keys.push(o.key); return { success }; } } });
    expect(await post('/session', 'share', 'crosslah.app', { 'cf-connecting-ip': '203.0.113.9' }, lim(false))).toEqual({ status: 429, db: 0, checks: 0 });
    expect((await post('/session', 'share', 'crosslah.app', { 'cf-connecting-ip': '203.0.113.9' }, lim(true))).status).toBe(200);
    expect(keys).toEqual(['203.0.113.9', '203.0.113.9']);
  });
});
