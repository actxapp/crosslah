import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadTrips, tripCount } from '../tracker/trip';
import { phoneStore } from './phone';

const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
const real = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
};
afterEach(() => vi.unstubAllGlobals());

describe('what the phone keeps', () => {
  it('uses the browser storage when it works', () => {
    const r = real({ a: '1' }), s = phoneStore(() => r);
    expect(s.getItem('a')).toBe('1');
    s.setItem('b', '2');
    s.removeItem('a');
    expect([...r.m]).toEqual([['b', '2']]);
    expect(s.getItem('a')).toBeNull();
  });
  it('keeps things for this visit only when the browser blocks storage, and never throws', () => {
    const s = phoneStore(blocked);
    expect(s.getItem('a')).toBeNull();
    s.setItem('a', '1');
    expect(s.getItem('a')).toBe('1');
    s.removeItem('a');
    expect(s.getItem('a')).toBeNull();
  });
  it('a full storage: the newest value counts, and goes when removed', () => {
    const r = real({ a: 'old' }), s = phoneStore(() => ({ ...r, setItem: blocked }));
    s.setItem('a', 'new');
    expect(s.getItem('a')).toBe('new');
    s.removeItem('a');
    expect(s.getItem('a')).toBeNull();
    expect(r.m.size).toBe(0);
  });
  it('once there is room again, the browser storage counts again', () => {
    let full = true;
    const r = real(), s = phoneStore(() => ({ ...r, setItem: (k: string, v: string) => (full ? blocked() : r.setItem(k, v)) }));
    s.setItem('a', '1');
    full = false;
    s.setItem('a', '2');
    r.m.set('a', '3'); // another tab
    expect(s.getItem('a')).toBe('3');
  });
  it('crossings can be read with storage blocked', () => {
    const s = phoneStore(blocked);
    expect(loadTrips(s, 0)).toEqual([]);
    expect(tripCount(s)).toBe(0);
  });
});
