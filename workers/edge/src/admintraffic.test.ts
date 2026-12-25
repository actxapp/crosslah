import { describe, expect, it } from 'vitest';
import { compareTrips, type CompareDeps } from './admintraffic';

const now = Date.parse('2027-04-14T10:00:00+08:00'); // an ordinary Wednesday
const flat = Array.from({ length: 168 }, (_, i) => [Math.floor(i / 24), i % 24, 4, 0] as [number, number, number, number]);
const history = (j: string) => ({ journey: j, generated_at: '', total: [], typical: [], ciq: {}, ciq_typical: { sg_woodlands: flat } });
const snapshot = { generated_at: new Date(now).toISOString(), computed_at: null, zones: {}, journeys: {}, best_time: {}, road: { bke_woodlands: [9, 9, now / 1000 - 60] } };
const HEAD = ['causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg'];
const tt = { routes: [{ summary: { travelTimeInSeconds: 1800, trafficDelayInSeconds: 600 } }] };

function deps(over: Partial<CompareDeps> = {}, calls: string[] = []): CompareDeps {
  return {
    docs: async () => ({ docs: { snapshot, advisories: null, cameras: null, network: null, stops: null } as never, history: Object.fromEntries(HEAD.map((j) => [j, history(j)])) as never }),
    hasKey: true,
    take: async () => true,
    route: async (trip) => { calls.push(trip); return tt; },
    now,
    ...over,
  };
}

describe('compareTrips (admin live check)', () => {
  it('gives every headline trip crosslah\'s car time and TomTom\'s live time side by side', async () => {
    const calls: string[] = [];
    const r = await compareTrips(deps({}, calls));
    expect(r.trips.map((t) => t.trip)).toEqual(HEAD);
    expect(calls.sort()).toEqual([...HEAD].sort());
    for (const t of r.trips) {
      expect(t.crosslah!.minutes).toBeGreaterThan(0);
      expect(t.crosslah!.parts.road + t.crosslah!.parts.sg + t.crosslah!.parts.bridge + t.crosslah!.parts.jb).toBeCloseTo(t.crosslah!.minutes, 0);
      expect(t.tomtom).toMatchObject({ minutes: 30, delay: 10 });
    }
    expect(r.at).toBe(new Date(now).toISOString());
  });
  it('spends one call of the daily cap per trip, and stops calling TomTom once it is used up', async () => {
    let left = 2;
    const calls: string[] = [];
    const r = await compareTrips(deps({ take: async () => left-- > 0 }, calls));
    expect(calls).toHaveLength(2);
    expect(r.trips.filter((t) => 'error' in t.tomtom && t.tomtom.error === 'cap')).toHaveLength(2);
    expect(r.trips.every((t) => t.crosslah)).toBe(true); // crosslah's side never needs TomTom
  });
  it('without a TomTom key: crosslah only, and no call is spent', async () => {
    let taken = 0;
    const r = await compareTrips(deps({ hasKey: false, take: async () => { taken++; return true; } }));
    expect(taken).toBe(0);
    expect(r.trips.every((t) => 'error' in t.tomtom && t.tomtom.error === 'no_key')).toBe(true);
  });
  it('a failed or odd TomTom answer is "unavailable", not an error for the whole check', async () => {
    const r = await compareTrips(deps({ route: async (trip) => (trip.startsWith('causeway') ? null : { nope: 1 }) }));
    expect(r.trips.every((t) => 'error' in t.tomtom && t.tomtom.error === 'unavailable')).toBe(true);
    const thrown = await compareTrips(deps({ route: async () => { throw new Error('down'); } }));
    expect(thrown.trips.every((t) => 'error' in t.tomtom)).toBe(true);
  });
  it('a failed call to the daily counter is "unavailable" for that trip, not a failure of the whole check', async () => {
    let n = 0;
    const calls: string[] = [];
    const r = await compareTrips(deps({ take: async () => { if (n++ === 0) throw new Error('rpc 503'); return true; } }, calls));
    expect(r.trips).toHaveLength(4);
    expect(r.trips.filter((t) => 'error' in t.tomtom && t.tomtom.error === 'unavailable')).toHaveLength(1);
    expect(calls).toHaveLength(3);
  });
  it('no history for a trip yet: no crosslah time for it, rather than a guess', async () => {
    const r = await compareTrips(deps({ docs: async () => ({ docs: { snapshot, advisories: null, cameras: null, network: null, stops: null } as never, history: {} }) }));
    expect(r.trips.every((t) => t.crosslah === null)).toBe(true);
  });
});
