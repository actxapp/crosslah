import { describe, expect, it } from 'vitest';
import { checkTurnstile, OLD_TABS_UNTIL } from './turnstile';

const REAL = '0x4AAAAAAAreal';
const at = (o: object) => ({ secret: REAL, host: 'crosslah.app', action: 'feedback' as const, now: OLD_TABS_UNTIL, ...o });
/** siteverify's answer, and what it was sent */
function cloudflare(answer: object) {
  const sent: FormData[] = [];
  return { sent, fetch: async (_: string, init: { body: FormData }) => { sent.push(init.body); return Response.json(answer); } };
}
const good = { success: true, hostname: 'crosslah.app', action: 'feedback' };
const run = async (answer: object, o: object = {}, token: unknown = 'tok') => {
  const cf = cloudflare(answer);
  const r = await checkTurnstile(token, at({ fetch: cf.fetch, ...o }) as Parameters<typeof checkTurnstile>[1]);
  return { status: r?.status ?? 200, body: r ? await r.json() : null, sent: cf.sent };
};

describe('checkTurnstile', () => {
  it('passes a check made on this site for this action', async () => {
    const r = await run(good);
    expect(r.status).toBe(200);
    expect(r.sent[0].get('response')).toBe('tok');
    expect(r.sent[0].get('secret')).toBe(REAL);
    expect([...r.sent[0].keys()]).not.toContain('remoteip');
  });
  it('asks for a token before asking Cloudflare', async () => {
    for (const t of ['', null, 5]) {
      const r = await run(good, {}, t);
      expect(r.status).toBe(400);
      expect(r.sent).toHaveLength(0);
    }
  });
  it('refuses what Cloudflare refuses', async () => expect((await run({ ...good, success: false })).status).toBe(403));
  it('refuses a check made on another site', async () => {
    expect((await run({ ...good, hostname: 'example.com' })).status).toBe(403);
    expect((await run({ ...good, hostname: undefined })).status).toBe(403);
  });
  it('refuses a check made for something else', async () => {
    expect((await run({ ...good, action: 'traffic' })).status).toBe(403);
    expect((await run({ ...good, action: undefined })).status).toBe(403);
    expect((await run({ ...good, action: '' })).status).toBe(403);
  });
  it('until the end date, a tab still on v1.6.12 (it names no action) is let through, and only that', async () => {
    const now = OLD_TABS_UNTIL - 1;
    expect((await run({ ...good, action: undefined }, { now })).status).toBe(200);
    expect((await run({ ...good, action: '' }, { now })).status).toBe(200);
    expect((await run({ ...good, action: 'traffic' }, { now })).status).toBe(403);
    expect((await run({ ...good, action: undefined, hostname: 'example.com' }, { now })).status).toBe(403);
    expect((await run({ ...good, action: undefined, success: false }, { now })).status).toBe(403);
  });
  it('says the same whatever the reason', async () => {
    for (const a of [{ ...good, success: false }, { ...good, action: 'share' }]) expect((await run(a)).body).toEqual({ error: 'turnstile_failed' });
  });
  it('with Cloudflare\'s published test secrets (local runs) only success counts', async () => {
    const secret = '1x0000000000000000000000000000000AA';
    expect((await run({ success: true, hostname: 'example.com' }, { secret })).status).toBe(200);
    expect((await run({ success: false }, { secret })).status).toBe(403);
  });
});
