import { describe, expect, it } from 'vitest';
import { checkpoints, clearer, freshTrip, queueNow, roadChange, roadPartsFor, shorter, worstRoad } from './roads';
import type { Mode, RoadRead, Snapshot } from './types';

const NOW = Date.parse('2026-12-25T10:00:00Z');
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const snap = (trips: Record<string, { at: string; r: RoadRead[] }> | null): Snapshot =>
  ({ roads: trips ? { trips } : null } as unknown as Snapshot);
const read = (age: number, ...l: (0 | 1 | 2 | 3 | null)[]): RoadRead => [age, l[0]!, l[1]!, l[2]!, l[3]!, l[4]!] as RoadRead;

describe('queueNow: the queue in km (v1.8.0)', () => {
  const r = [read(0, 3, 3, 1, 2, 3)];
  const of = (q: unknown, was: unknown = null, age = 2, mode: Mode = 'car') => queueNow(snap({ causeway_sg_to_jb: { at: iso(age), r, q, was } as never }), 'causeway', 'sg_to_jb', NOW, mode);
  // the road at 18:30 on 29 Dec 2026: 1.12 full, 0.59 of 1.07, 0.56 of 0.61
  const evening = [[0, 1.12, 1.8], [0.1, 0.49, 1.07], [0.11, 0.45, 0.61]];
  it('adds up the stretches as they are shown', () => {
    const x = of(evening)!;
    expect(x.parts.map((p) => p.km)).toEqual([1.1, 0.6, 0.6]);
    expect(x.km).toBe(2.3);
  });
  it('calls it growing or shrinking only from 0.3 km in half an hour', () => {
    expect(of(evening, [1, 0.5, 0.5])).toMatchObject({ was: 2, trend: 1 });
    expect(of(evening, [1, 0.5, 0.6])!.trend).toBe(0);
    expect(of(evening, [1.4, 0.6, 0.6])!.trend).toBe(-1);
    expect(of(evening, null)).toMatchObject({ was: null, trend: 0 });
  });
  it('a change made only by rounding is no change', () => {
    expect(of([[0, 0.35, 1.8], [0, 0.35, 1.07], [0, 0.35, 0.61]], [0.34, 0.34, 0.34])).toMatchObject({ km: 1.2, was: 0.9, trend: 0 });
  });
  it('open: the road is full to the end of what the maps show, so the queue may be longer', () => {
    expect(of([[0.1, 1.65, 1.8], evening[1], evening[2]])!.open).toBe(true);
    expect(of(evening)!.open).toBe(false);
    expect(of([[0, 1.8, 1.8], evening[1], evening[2]], null, 2, 'bus')!.open).toBe(false); // the bridge has a road before it
  });
  it('0.1 km in all is no queue, and then nothing is drawn or compared with before', () => {
    const x = of([[0.05, 0, 1.8], [0, 0.03, 1.07], [0, 0, 0.61]], [1.2, 0, 0])!;
    expect(x.km).toBe(0);
    expect(x.trend).toBe(0);
    expect(x.parts.map((p) => [p.slow, p.jam, p.km])).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });
  it('null while the switch is off, when a stretch was not read, when it is old, and for broken numbers', () => {
    expect(of(undefined)).toBeNull();
    expect(of([evening[0], null, evening[2]])).toBeNull();
    expect(of(evening, null, 21)).toBeNull();
    for (const bad of [[], evening.slice(0, 2), [[0, 'x', 1], evening[1], evening[2]], [[0, 1, 0], evening[1], evening[2]], [[-1, 1, 1], evening[1], evening[2]], 'x', 5]) expect(of(bad), JSON.stringify(bad)).toBeNull();
    for (const was of ['x', 2, [1, null, 1], [1, 1]]) expect(of(evening, was), JSON.stringify(was)).toMatchObject({ was: null, trend: 0 });
  });
  it('a bus is given the bridge alone, also when the roads were not read; walking nothing', () => {
    expect(of(evening, [3, 0.2, 3], 2, 'bus')).toMatchObject({ km: 0.6, was: 0.2, trend: 1, parts: [{ part: 3, km: 0.6 }] });
    expect(of([null, evening[1], null], null, 2, 'bus')!.km).toBe(0.6);
    expect(of([evening[0], null, evening[2]], null, 2, 'bus')).toBeNull();
    expect(of(evening, null, 2, 'walk')).toBeNull();
  });
  it('the shorter queue counts from 0.3 km of difference; none on both is its own word', () => {
    const q = (km: number, open = false, exact = km) => ({ km, exact, open }) as never;
    expect(shorter(q(2.3), q(3.6))).toBe('a');
    expect(shorter(q(1.3), q(1))).toBe('b');
    expect(shorter(q(1.2), q(1))).toBe('same');
    expect(shorter(q(0), q(0.2))).toBe('same');
    expect(shorter(q(0), q(0))).toBe('none');
    expect(shorter(q(1.2, false, 1.05), q(0.9, false, 1.02))).toBe('same'); // apart only by rounding
    // a queue that may go on past the map is never called the shorter one, nor about the same; the longer one it may be
    expect(shorter(q(1.5, true), q(1.8))).toBeNull();
    expect(shorter(q(1.8), q(1.7, true))).toBeNull();
    expect(shorter(q(3.4, true), q(1.8))).toBe('b');
  });
});

describe('freshTrip', () => {
  const r = [read(0, 0, 3, 1, 0, 3)];
  it('returns the trip when its newest read is 19 minutes old', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(19), r } }), 'causeway', 'sg_to_jb', NOW)).toEqual({ at: NOW - 19 * 60_000, r });
  });
  it('drops a read over 20 minutes old (a phone holding an old snapshot)', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(21), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
  it('drops a read more than a minute in the future', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(-2), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
  it('is null with no roads, no trip, a bad time or no reads', () => {
    expect(freshTrip(snap(null), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(undefined, 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_jb_to_sg: { at: iso(1), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: 'nope', r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(1), r: [] } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
});

describe('worstRoad', () => {
  it('names the slowest road part, booths not counted', () => {
    expect(worstRoad(read(0, 0, 3, 2, 1, 3))).toEqual({ part: 3, level: 2 });
  });
  it('is clear when every road part is clear', () => {
    expect(worstRoad(read(0, 0, 3, 0, 0, 3))).toBe('clear');
  });
  it('is null when no road part was read', () => {
    expect(worstRoad(read(0, null, 3, null, null, 3))).toBeNull();
  });
  it('ties go to the later part in driving order', () => {
    expect(worstRoad(read(0, 2, 3, 2, 2, 3))).toEqual({ part: 4, level: 2 });
  });
});

describe('roadChange', () => {
  it('reports a level held for two reads, minutes from the oldest read at the new level', () => {
    const r = [read(0, 0, 3, 2, 0, 3), read(5, 0, 3, 2, 0, 3), read(10, 0, 3, 1, 0, 3), read(15, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 1, to: 2, ago: 5 });
  });
  it('ignores a one-read blip', () => {
    expect(roadChange([read(0, 0, 3, 3, 0, 3), read(5, 0, 3, 1, 0, 3), read(10, 0, 3, 1, 0, 3)])).toBeNull();
  });
  it('is null when nothing changed', () => {
    expect(roadChange([read(0, 1, 3, 1, 1, 3), read(5, 1, 3, 1, 1, 3)])).toBeNull();
  });
  it('picks the bigger jump of two changes', () => {
    const r = [read(0, 3, 3, 2, 0, 3), read(5, 3, 3, 2, 0, 3), read(10, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 1, from: 0, to: 3, ago: 5 });
  });
  it('picks the more recent change when the jumps are equal', () => {
    const r = [read(0, 1, 3, 2, 0, 3), read(5, 1, 3, 2, 0, 3), read(10, 1, 3, 1, 0, 3), read(15, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 1, to: 2, ago: 5 });
  });
  it('reports easing too', () => {
    const r = [read(0, 0, 3, 0, 0, 3), read(5, 0, 3, 0, 0, 3), read(10, 0, 3, 0, 0, 3), read(15, 0, 3, 2, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 2, to: 0, ago: 10 });
  });
  it('ignores the booths changing', () => {
    expect(roadChange([read(0, 0, 1, 0, 0, 1), read(5, 0, 1, 0, 0, 1), read(10, 0, 3, 0, 0, 3)])).toBeNull();
  });
  it('skips a part with an unread step in the run', () => {
    expect(roadChange([read(0, 0, 3, 2, 0, 3), read(5, 0, 3, null, 0, 3), read(10, 0, 3, 1, 0, 3)])).toBeNull();
  });
});

describe('clearer', () => {
  it('compares the road parts of both crossings', () => {
    expect(clearer(read(0, 2, 3, 2, 2, 3), read(0, 0, 3, 1, 0, 3))).toBe('b');
    expect(clearer(read(0, 0, 3, 0, 0, 3), read(0, 1, 3, 0, 0, 3))).toBe('a');
    expect(clearer(read(0, 1, 3, 0, 0, 3), read(0, 0, 3, 1, 0, 3))).toBe('same');
  });
  it('is null when a road part was not read', () => {
    expect(clearer(read(0, null, 3, 0, 0, 3), read(0, 0, 3, 1, 0, 3))).toBeNull();
  });
});

describe('checkpoints', () => {
  it('lists both checkpoints in driving order', () => {
    expect(checkpoints('causeway', 'sg_to_jb')).toEqual(['wdl', 'bsi']);
    expect(checkpoints('causeway', 'jb_to_sg')).toEqual(['bsi', 'wdl']);
    expect(checkpoints('second_link', 'sg_to_jb')).toEqual(['tuas', 'ksab']);
    expect(checkpoints('second_link', 'jb_to_sg')).toEqual(['ksab', 'tuas']);
  });
});

describe('v1.6.8: buses get the bridge only', () => {
  it('the parts each mode is shown', () => {
    expect(roadPartsFor('car')).toEqual([1, 3, 4]);
    expect(roadPartsFor('moto')).toEqual([1, 3, 4]);
    expect(roadPartsFor('bus')).toEqual([3]);
    expect(roadPartsFor('walk')).toEqual([]);
  });
  it('the worst part, among the bridge only', () => {
    expect(worstRoad([0, 3, 3, 1, 3, 3], [3])).toEqual({ part: 3, level: 1 });
    expect(worstRoad([0, 3, 3, 0, 3, 3], [3])).toBe('clear');
  });
  it('a change before the checkpoint is not a bus change', () => {
    const r: RoadRead[] = [[0, 3, 0, 1, 0, 0], [5, 3, 0, 1, 0, 0], [10, 0, 0, 1, 0, 0]];
    expect(roadChange(r, [3])).toBeNull();
    expect(roadChange(r)).toMatchObject({ part: 1 });
  });
  it('which bridge is clearer', () => {
    expect(clearer([0, 3, 0, 0, 3, 0], [0, 0, 0, 2, 0, 0], [3])).toBe('a');
    expect(clearer([0, 3, 0, 1, 3, 0], [0, 0, 0, 1, 0, 0], [3])).toBe('same');
  });
});
