import { describe, it, expect } from 'vitest';
import { shared, withTimeout } from './once';

describe('shared', () => {
  it('runs one fetch for many callers within the ttl', async () => {
    let calls = 0;
    const f = () => { calls++; return Promise.resolve(calls); };
    const [a, b] = await Promise.all([shared('k1', 1000, f, 0), shared('k1', 1000, f, 10)]);
    expect([a, b, calls]).toEqual([1, 1, 1]);
  });
  it('fetches again after the ttl or after a failure', async () => {
    let calls = 0;
    const ok = () => { calls++; return Promise.resolve(calls); };
    await shared('k2', 1000, ok, 0);
    expect(await shared('k2', 1000, ok, 2000)).toBe(2);
    const bad = () => Promise.reject(new Error('x'));
    await expect(shared('k3', 1000, bad, 0)).rejects.toThrow();
    expect(await shared('k3', 1000, ok, 1)).toBe(3);
  });
});

describe('withTimeout', () => {
  it('passes the value through when it comes in time', async () => {
    await expect(withTimeout(Promise.resolve('tok'), 50)).resolves.toBe('tok');
  });
  it('rejects when the promise never settles', async () => {
    await expect(withTimeout(new Promise(() => {}), 20)).rejects.toThrow('timeout');
  });
});
