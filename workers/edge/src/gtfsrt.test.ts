import { describe, expect, it } from 'vitest';
import { jbBusKmh, readVehicles, type Vehicle } from './gtfsrt';

// minimal protobuf writer for the fields the reader uses
const varint = (n: number) => { const o: number[] = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
const tag = (f: number, wt: number) => varint(f * 8 + wt);
const bytes = (f: number, b: number[]) => [...tag(f, 2), ...varint(b.length), ...b];
const f32 = (f: number, x: number) => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, x, true); return [...tag(f, 5), ...new Uint8Array(d.buffer)]; };
const str = (f: number, s: string) => bytes(f, [...new TextEncoder().encode(s)]);
function feed(vs: { id: string; lat: number; lng: number; ts: number; route?: string }[]) {
  const ents = vs.flatMap((v) => bytes(2, [
    ...str(1, `e-${v.id}`),
    ...bytes(4, [
      ...(v.route ? bytes(1, str(5, v.route)) : []),
      ...bytes(2, [...f32(1, v.lat), ...f32(2, v.lng)]),
      ...tag(5, 0), ...varint(v.ts),
      ...bytes(8, str(1, v.id)),
    ]),
  ]));
  return new Uint8Array(ents).buffer;
}

describe('readVehicles', () => {
  it('reads the vehicle id and the position time', () => {
    const [v] = readVehicles(feed([{ id: 'JQ1234', lat: 1.4647, lng: 103.7662, ts: 1797570000, route: 'CW1' }]));
    expect(v.id).toBe('JQ1234');
    expect(v.ts).toBe(1797570000);
    expect(v.route).toBe('CW1');
    expect(v.lat).toBeCloseTo(1.4647, 4);
  });
});

describe('jbBusKmh', () => {
  const at = (id: string, lat: number, ts: number): Vehicle => ({ id, lat, lng: 103.7662, ts });
  it('gives the median speed of buses near JB CIQ seen twice, from how far they moved', () => {
    // 100 m in 30 s = 12 km/h; 0 m = queueing; 50 m in 30 s = 6 km/h
    const a = [at('a', 1.4640, 1000), at('b', 1.4650, 1000), at('c', 1.4660, 1000)];
    const b = [at('a', 1.4640 + 0.1 / 111, 1030), at('b', 1.4650, 1030), at('c', 1.4660 + 0.05 / 111, 1030)];
    const r = jbBusKmh(a, b, [1.4647, 103.7662], 2);
    expect(r?.n).toBe(3);
    expect(r?.kmh).toBeCloseTo(6, 0);
  });
  it('needs at least 3 buses with a new position 10 s to 3 min apart', () => {
    const a = [at('a', 1.464, 1000), at('b', 1.465, 1000), at('c', 1.466, 1000)];
    const b = [at('a', 1.4641, 1000), at('b', 1.4651, 1030), at('c', 1.4661, 1300)];
    expect(jbBusKmh(a, b, [1.4647, 103.7662], 2)).toBeNull();
  });
  it('leaves out buses far from the checkpoint', () => {
    const a = [at('a', 1.464, 1000), at('b', 1.465, 1000), at('far', 1.52, 1000)];
    const b = [at('a', 1.464, 1030), at('b', 1.465, 1030), at('far', 1.53, 1030)];
    expect(jbBusKmh(a, b, [1.4647, 103.7662], 2)).toBeNull();
  });
});
