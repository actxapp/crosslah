import { describe, expect, it } from 'vitest';
import { getHere, onHere, ring, setHere } from './here';

describe('here: this phone\'s own position while sharing is on (v1.7.0)', () => {
  it('tells listeners, and is gone when sharing stops', () => {
    const seen: unknown[] = [];
    const off = onHere(() => seen.push(getHere()));
    setHere({ lat: 1.44, lng: 103.77, acc: 12 });
    setHere(null);
    off();
    setHere({ lat: 1, lng: 103, acc: 5 });
    expect(seen).toEqual([{ lat: 1.44, lng: 103.77, acc: 12 }, null]);
    setHere(null);
  });
  it('the accuracy circle is that many metres wide each way', () => {
    const r = ring({ lat: 1.44, lng: 103.77, acc: 111.32 });
    expect(r[0]).toEqual(r[r.length - 1]);
    expect(Math.max(...r.map((p) => p[1])) - 1.44).toBeCloseTo(0.001, 5);
  });
});
