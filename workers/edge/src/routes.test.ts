import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class {} }));
import worker from './index';

// Local runs use Cloudflare's test secret, which skips the site and action checks, so only this notices a route that
// asks for the wrong one.
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', TURNSTILE_SECRET: '0x4AAAAAAAreal', TOM_TOM_KEY: 'k', SESSION_TTL_HOURS: '24' };
async function post(path: string, action: string, hostname = 'crosslah.app') {
  vi.useFakeTimers({ now: Date.parse('2027-02-01T00:00:00Z'), toFake: ['Date'] });
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url));
    return /siteverify/.test(String(url)) ? Response.json({ success: true, hostname, action }) : Response.json('2027-02-02T00:00:00Z');
  });
  const req = new Request(`https://crosslah.app${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ turnstile: 'tok', topic: 'idea', body: 'more cameras' }),
  });
  const status = (await worker.fetch(req, env as unknown as Parameters<typeof worker.fetch>[1], {} as Parameters<typeof worker.fetch>[2])).status;
  return { status, db: asked.filter((u) => u.startsWith('https://db.test')).length };
}

describe('each route takes only a bot check made for it, on this site', () => {
  const uses = { '/session': 'share', '/feedback': 'feedback', '/traffic/pass': 'traffic' };
  for (const [path, action] of Object.entries(uses)) {
    it(path, async () => {
      expect((await post(path, action)).status).toBe(200);
      for (const other of Object.values(uses).filter((a) => a !== action)) expect(await post(path, other)).toEqual({ status: 403, db: 0 });
      expect(await post(path, action, 'example.com')).toEqual({ status: 403, db: 0 });
    });
  }
});
