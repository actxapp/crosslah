import { describe, expect, it, vi } from 'vitest';
import { VisitQueue, liveAnon, rpcSender, type Item, type KV } from './visits';

const mem = (): KV => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const H = 3600_000, T0 = Date.parse('2026-12-26T02:00:00Z');

describe('one anonymous ID per batch (v1.6.12: a session accepts one ID only)', () => {
  it('sends the old ID\'s visits first, then the new ID\'s, never together', async () => {
    const sent: Item[][] = [];
    let n = 0;
    const q = new VisitQueue(mem(), async (b) => { sent.push(b); return 'ok'; }, () => `u${n++}`);
    q.add([{ op: 'enter', zone: 'a', ts: T0 + 22 * H, acc: 1 }, { op: 'exit', zone: 'a', ts: T0 + 23 * H, acc: 1, spd: 'walking' }], T0);
    q.add([{ op: 'enter', zone: 'b', ts: T0 + 25 * H, acc: 1 }], T0 + 25 * H); // a day later: a new ID
    await q.flush(T0 + 25 * H, true);
    await q.flush(T0 + 25 * H, true);
    expect(sent.map((b) => b.map((i) => `${i.op} ${i.zone}`))).toEqual([['enter a', 'exit a'], ['enter b']]);
    expect(new Set(sent.map((b) => b[0].anon)).size).toBe(2);
    expect(q.pending).toBe(0);
  });
  it('drops what is over 6 hours old, which the server refuses, so an old ID does not use up a session', async () => {
    const store = mem(), sent: Item[][] = [];
    const old = (at: number): Item => ({ id: 'o', anon: 'OLD', zone: 'a', op: 'enter', at });
    store.setItem('bp.queue.v1', JSON.stringify([old(T0 - 6 * H - 1), old(T0 - 5 * H)]));
    const q = new VisitQueue(store, async (b) => { sent.push(b); return 'ok'; });
    await q.flush(T0, true);
    expect(sent.map((b) => b.map((i) => i.at))).toEqual([[T0 - 5 * H]]);
    store.setItem('bp.queue.v1', JSON.stringify([old(T0 - 7 * H)]));
    const q2 = new VisitQueue(store, async (b) => { sent.push(b); return 'ok'; });
    await q2.flush(T0, true);
    expect(sent.length).toBe(1);
    expect(q2.pending).toBe(0);
    expect(store.getItem('bp.queue.v1')).toBe('[]');
  });
  it('asks for the session of the ID it sends', async () => {
    const token = vi.fn(async () => 'tok');
    const send = rpcSender('https://x', 'k', token, undefined, (async () => new Response('{"ok":true}')) as typeof fetch);
    expect(await send([{ id: '1', anon: 'A', zone: 'z', op: 'enter', at: 1 }])).toBe('ok');
    expect(token).toHaveBeenCalledWith('A');
  });
});

describe('liveAnon', () => {
  it('is the current ID for its 24 hours, then none; it never makes one', () => {
    const s = mem();
    expect(liveAnon(s, T0)).toBeNull();
    s.setItem('bp.anon.v1', JSON.stringify({ id: 'A', at: T0 }));
    expect(liveAnon(s, T0 + 23 * H)).toBe('A');
    expect(liveAnon(s, T0 + 24 * H)).toBeNull();
  });
});
