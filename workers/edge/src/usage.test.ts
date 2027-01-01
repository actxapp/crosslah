import { describe, expect, it } from 'vitest';
import { feedbackInput, handleFeedback, handleHello, helloItems, type FeedbackDeps, type HelloDeps } from './usage';

describe('helloItems', () => {
  it('counts every open, and the details only on the first open of the day', () => {
    expect(helloItems({ first: false, lang: 'en' })).toEqual([['opens', '']]);
    expect(helloItems({ first: true, lang: 'zh', theme: 'dark', platform: 'ios', installed: true, ref: 'whatsapp', sharing: false })).toEqual([
      ['opens', ''], ['people', ''], ['lang', 'zh'], ['theme', 'dark'], ['platform', 'ios'], ['installed', 'yes'], ['ref', 'whatsapp'], ['sharing', 'off'],
    ]);
  });
  it('never stores a value outside the list', () => {
    const items = helloItems({ first: true, lang: 'xx', theme: '<script>', platform: 'tv', installed: 'maybe', ref: 'evil.com', sharing: 1 })!;
    expect(items).toContainEqual(['lang', 'other']);
    expect(items).toContainEqual(['theme', 'other']);
    expect(items).toContainEqual(['platform', 'other']);
    expect(items).toContainEqual(['installed', 'no']);
    expect(items).toContainEqual(['ref', 'other']);
    expect(items).toContainEqual(['sharing', 'off']);
  });
  it('counts the look in use, from a fixed list; a page from before the looks sends none and adds none', () => {
    const first = { first: true, lang: 'en', theme: 'dark', platform: 'ios', installed: false, ref: 'direct', sharing: false };
    expect(helloItems({ ...first, look: 'dial' })).toContainEqual(['set_look', 'dial']);
    expect(helloItems({ ...first, look: 'neon' })).toContainEqual(['set_look', 'other']);
    expect(helloItems(first)!.some(([m]) => m === 'set_look')).toBe(false);
    expect(helloItems({ first: false, look: 'dial' })).toEqual([['opens', '']]);
  });
  it('counts visits from the story card', () => {
    expect(helloItems({ first: true, lang: 'en', theme: 'dark', platform: 'ios', installed: false, ref: 'story', sharing: false })).toContainEqual(['ref', 'story']);
    for (const ref of ['ai', 'guide']) expect(helloItems({ first: true, lang: 'en', theme: 'dark', platform: 'ios', installed: false, ref, sharing: false })).toContainEqual(['ref', ref]);
  });
  it('counts sharing turned on, off or blocked as events', () => {
    expect(helloItems({ event: 'share_on' })).toEqual([['share_on', '']]);
    expect(helloItems({ event: 'share_denied' })).toEqual([['share_denied', '']]);
    expect(helloItems({ event: 'drop_tables' })).toBeNull();
  });
  it('ignores what is not an object', () => {
    expect(helloItems(null)).toBeNull();
    expect(helloItems('hi')).toBeNull();
  });
});

describe('feedbackInput', () => {
  const ok = { topic: 'times', body: '  Took 50 min  ', rating: 2, version: '1.0.6+abc1234', lang: 'ms', screen: 'now' };
  it('keeps a valid message, trimmed', () => {
    expect(feedbackInput(ok)).toEqual({ p_topic: 'times', p_body: 'Took 50 min', p_rating: 2, p_version: '1.0.6+abc1234', p_lang: 'ms', p_screen: 'now' });
  });
  it('takes a rating alone, or a message alone', () => {
    expect(feedbackInput({ ...ok, body: '' })?.p_rating).toBe(2);
    expect(feedbackInput({ ...ok, rating: null })?.p_rating).toBeNull();
  });
  it('refuses an empty one, an unknown topic, a bad rating or a long message', () => {
    expect(feedbackInput({ ...ok, body: ' ', rating: null })).toBeNull();
    expect(feedbackInput({ ...ok, topic: 'spam' })).toBeNull();
    expect(feedbackInput({ ...ok, rating: 7 })).toBeNull();
    expect(feedbackInput({ ...ok, body: 'x'.repeat(1001) })).toBeNull();
  });
  it('drops details that are not in the list instead of storing them', () => {
    expect(feedbackInput({ ...ok, version: 'DROP TABLE', lang: 'fr', screen: 'admin' })).toMatchObject({ p_version: null, p_lang: null, p_screen: null });
  });
});

describe('handleHello', () => {
  const req = (body: unknown) => new Request('https://crosslah.app/hello', { method: 'POST', body: JSON.stringify(body) });
  const deps = (o: Partial<HelloDeps> = {}): HelloDeps => ({ sameOrigin: () => true, limit: async () => true, count: async () => {}, ...o });
  it('answers 204 once the open is counted', async () => {
    const seen: unknown[] = [];
    const r = await handleHello(req({ first: false }), deps({ count: async (i) => { seen.push(i); } }));
    expect(r.status).toBe(204);
    expect(seen).toEqual([[['opens', '']]]);
  });
  it('answers 429 when rate-limited, so the phone keeps the day unsent and tries again', async () => {
    const r = await handleHello(req({ first: true }), deps({ limit: async () => false }));
    expect(r.status).toBe(429);
  });
  it('answers 503 when the count could not be saved', async () => {
    const r = await handleHello(req({ first: true }), deps({ count: async () => { throw new Error('db down'); } }));
    expect(r.status).toBe(503);
  });
  it('quietly ignores a body it does not know (a retry would not help)', async () => {
    let called = false;
    const r = await handleHello(req({ event: 'drop_tables' }), deps({ count: async () => { called = true; } }));
    expect(r.status).toBe(204);
    expect(called).toBe(false);
  });
});

describe('handleFeedback', () => {
  const req = (body: string) => new Request('https://crosslah.app/feedback', { method: 'POST', body });
  const good = JSON.stringify({ turnstile: 'tok', topic: 'idea', body: 'more cameras' });
  const deps = (o: Partial<FeedbackDeps> = {}): FeedbackDeps => ({ sameOrigin: () => true, limit: async () => true, verify: async () => null, submit: async () => {}, ...o });
  it('answers 400, not 503, to a JSON null body', async () => {
    const r = await handleFeedback(req('null'), deps());
    expect(r.status).toBe(400);
  });
  it('turns away a request without a token before it can use up the rate limit', async () => {
    let limited = false;
    const r = await handleFeedback(req(JSON.stringify({ topic: 'idea', body: 'x' })), deps({ limit: async () => { limited = true; return true; } }));
    expect(r.status).toBe(400);
    expect(limited).toBe(false);
  });
  it('rate-limits before asking Turnstile', async () => {
    let verified = false;
    const r = await handleFeedback(req(good), deps({ limit: async () => false, verify: async () => { verified = true; return null; } }));
    expect(r.status).toBe(429);
    expect(verified).toBe(false);
  });
  it('saves a valid feedback after Turnstile passes', async () => {
    const rows: unknown[] = [];
    const r = await handleFeedback(req(good), deps({ submit: async (row) => { rows.push(row); } }));
    expect(r.status).toBe(200);
    expect(rows).toHaveLength(1);
  });
  it('is not found from another site', async () => {
    const r = await handleFeedback(req(good), deps({ sameOrigin: () => false }));
    expect(r.status).toBe(404);
  });
});
