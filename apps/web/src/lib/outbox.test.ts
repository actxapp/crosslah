import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMIT_MS, Outbox, type Draft } from './outbox';

const draft: Draft = { topic: 'idea', face: 3, body: 'More cameras please', withScreen: true, from: 'cameras', lang: 'en' };
/** a post that answers when told to */
function later() {
  let ok!: (status: number) => void, no!: (e: Error) => void;
  const post = vi.fn((_d: Draft, _s: AbortSignal, _ask: (needed: boolean) => void) => new Promise<number>((a, b) => { ok = a; no = b; }));
  return { post, ok: (s: number) => { ok(s); return tick(); }, no: () => { no(new Error('offline')); return tick(); } };
}
afterEach(() => { vi.useRealTimers(); });
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe('Outbox (feedback is shown as sent at once, and sent in the background)', () => {
  it('counts as sent on screen before the server answers', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    expect(o.get().step).toBe('sending');
    expect(o.thanks()).toBe(true);
    await l.ok(200);
    expect(o.get()).toMatchObject({ step: 'sent', draft: null });
    expect(o.thanks()).toBe(true);
  });
  it('a failure puts the form back just as it was, with why', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    await l.no();
    expect(o.thanks()).toBe(false);
    expect(o.get()).toEqual({ step: 'failed', draft, why: 'error', seen: false, asking: false, n: 1 });
  });
  it.each([[429, 'busy'], [400, 'error'], [500, 'error']])('an answer of %i is a failure (%s)', async (status, why) => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    await l.ok(status);
    expect(o.get()).toMatchObject({ step: 'failed', draft, why });
  });
  it('with no connection it says so at once, without a thank you first', () => {
    const l = later(), o = new Outbox(l.post, () => false), seen: string[] = [];
    o.subscribe(() => seen.push(o.get().step));
    void o.send(draft);
    expect(seen).toEqual(['failed']);
    expect(l.post).not.toHaveBeenCalled();
  });
  it('sends once however often it is tapped', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft); void o.send(draft);
    expect(l.post).toHaveBeenCalledTimes(1);
  });
  it('opening the page: an empty form after a sent one, the same thank you while sending, the draft after a failure', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    o.open();
    expect(o.get().step).toBe('sending');
    await l.ok(200);
    o.open();
    expect(o.get()).toMatchObject({ step: 'idle', draft: null });
    void o.send(draft);
    await l.no();
    o.open();
    expect(o.get()).toMatchObject({ step: 'failed', draft, seen: true }); // the note on other pages goes, the words stay
  });
  it('can be tried again, and then it is sent', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    await l.no();
    void o.send({ ...draft, body: 'again' });
    expect(o.thanks()).toBe(true);
    await l.ok(200);
    expect(o.get().step).toBe('sent');
    expect(l.post.mock.lastCall![0]).toEqual({ ...draft, body: 'again' });
  });
  it('the app may not reload itself while something is unsent', async () => {
    const l = later(), o = new Outbox(l.post);
    expect(o.unsent()).toBe(false);
    void o.send(draft);
    expect(o.unsent()).toBe(true);
    await l.no();
    expect(o.unsent()).toBe(true);
    void o.send(draft);
    await l.ok(200);
    expect(o.unsent()).toBe(false);
  });
  it('holds a reload back for half an hour after a failure, not for ever', async () => {
    vi.useFakeTimers();
    const o = new Outbox(async () => 500);
    await o.send(draft);
    vi.advanceTimersByTime(29 * 60_000);
    expect(o.unsent()).toBe(true);
    vi.advanceTimersByTime(2 * 60_000);
    expect(o.unsent()).toBe(false);
  });
  it('no thank you while Cloudflare waits for a tick in its box; it is back once ticked', async () => {
    const l = later(), o = new Outbox(l.post);
    void o.send(draft);
    const ask = l.post.mock.lastCall![2];
    ask(true);
    expect([o.thanks(), o.get().asking]).toEqual([false, true]);
    ask(false);
    expect([o.thanks(), o.get().asking]).toEqual([true, false]);
    await l.ok(200);
    ask(true); // a late word from an attempt that is over changes nothing
    expect(o.thanks()).toBe(true);
  });
  it('gives up after the limit and calls the attempt off, so it cannot arrive as well as the next one', async () => {
    vi.useFakeTimers();
    const l = later(), o = new Outbox(l.post);
    const done = o.send(draft);
    vi.advanceTimersByTime(LIMIT_MS);
    await done;
    expect(o.get()).toMatchObject({ step: 'failed', why: 'error' });
    expect(l.post.mock.lastCall![1].aborted).toBe(true);
  });
  it('each failure counts, so the same message is said again', async () => {
    const o = new Outbox(async () => 200, () => false);
    await o.send(draft); await o.send(draft);
    expect(o.get().n).toBe(2);
  });
  it('keeps what is changed after a failure (a phone number taken out does not come back)', async () => {
    const o = new Outbox(async () => 500);
    o.edit({ ...draft, body: 'typing before anything was sent' });
    expect(o.get().draft).toBeNull();
    await o.send(draft);
    o.edit({ ...draft, body: 'without the number' });
    expect(o.get()).toMatchObject({ step: 'failed', why: 'error', draft: { body: 'without the number' } });
    o.edit({ ...draft, body: ' ', face: null }); // emptied: nothing left to send
    expect(o.get()).toMatchObject({ step: 'idle', draft: null });
  });
});
