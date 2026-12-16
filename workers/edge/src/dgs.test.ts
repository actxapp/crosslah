import { describe, expect, it } from 'vitest';
import { backfillSlots, dgsFetch } from './dgs';

const fake = (codes: number[]) => {
  const calls: (string | undefined)[] = [];
  const f = async (_u: string, init?: RequestInit) => {
    calls.push((init?.headers as Record<string, string> | undefined)?.['x-api-key']);
    return new Response('{}', { status: codes[calls.length - 1] ?? 200 });
  };
  return { f: f as typeof fetch, calls };
};

describe('dgsFetch', () => {
  it('sends the key in x-api-key when one is set', async () => {
    const { f, calls } = fake([200]);
    expect((await dgsFetch('https://x', 'k1', f)).status).toBe(200);
    expect(calls).toEqual(['k1']);
  });
  it('retries once without the key when data.gov.sg rejects it (expired or wrong)', async () => {
    for (const code of [401, 403]) {
      const { f, calls } = fake([code, 200]);
      expect((await dgsFetch('https://x', 'old', f)).status).toBe(200);
      expect(calls).toEqual(['old', undefined]);
    }
  });
  it('does not retry on a rate limit or without a key', async () => {
    const a = fake([429]);
    expect((await dgsFetch('https://x', 'k1', a.f)).status).toBe(429);
    expect(a.calls).toHaveLength(1);
    const b = fake([200]);
    await dgsFetch('https://x', undefined, b.f);
    expect(b.calls).toEqual([undefined]);
  });
});

describe('backfillSlots', () => {
  it('spreads the 11 past frames over 3 runs, at most 4 requests per run', () => {
    const runs = [0, 1, 2].map((m) => backfillSlots(m));
    for (const r of runs) expect(r.length).toBeLessThanOrEqual(4);
    expect(runs.flat().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(backfillSlots(3)).toEqual(backfillSlots(0));
  });
});
