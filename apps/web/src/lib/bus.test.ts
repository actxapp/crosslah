import { describe, expect, it } from 'vitest';
import { WALK_MIN, adjustBus, busCrossing, busStages, walkParts } from './bus';
import type { Leg } from './types';

const legs: Leg[] = [
  { t: 'wait', z: 'st_kranji_mrt', route: '170X', q: null, hw: { peak: 8, off: 12, peak_only: false } },
  { t: 'ride', min: 18 },
  { t: 'ciq', z: 'sg_woodlands_dep' },
  { t: 'wait', z: 'st_wdl_bay_jb', route: '170X', q: 'sq', hw: { peak: 8, off: 12, peak_only: false } },
  { t: 'bridge', z: 'causeway_sg_jb', min: 6 },
  { t: 'ride', min: 2 },
  { t: 'ciq', z: 'my_bsi_arr' },
];
const mins = [5, 18, 19, 4, 9, 2, 17];
const base = { legs, mins, srcs: 'btrtrte', direction: 'sg_to_jb' as const };

describe('busStages', () => {
  it('groups legs into to-checkpoint, first checkpoint (incl. bay wait), bridge, second checkpoint, onward', () => {
    expect(busStages(legs, mins)).toEqual({ to: 23, first: 23, bridge: 11, second: 17, onward: 0 });
  });
});

describe('adjustBus', () => {
  it('with no live extras keeps the minutes, and marks live bus arrivals', () => {
    const r = adjustBus(base);
    expect(r.mins).toEqual(mins);
    expect(r.live).toContain('busArr');
    expect(r.reasons).toEqual([]);
  });
  it('scales the bridge leg by live ÷ usual time of buses on the bridge (they are part-way across)', () => {
    const r = adjustBus({ ...base, bridge: [6, 3] });
    expect(r.mins[4]).toBe(18);
    expect(r.reasons).toContainEqual({ k: 'bridge', add: 9 });
    expect(adjustBus({ ...base, bridge: [1, 10] }).mins[4]).toBeCloseTo(9 * 0.7, 5); // clamped
    expect(adjustBus({ ...base, bridge: [3, null] }).mins[4]).toBe(9); // no usual: unchanged
  });
  it('adds a same-direction incident to the ride to the checkpoint', () => {
    const r = adjustBus({ ...base, incidents: [{ type: 'Accident', message: 'Accident on BKE (towards Woodlands).' }] });
    expect(r.mins[1]).toBe(26);
    expect(r.reasons).toContainEqual({ k: 'incident', add: 8 });
  });
  it('rain slows the rides, a holiday the checkpoint queues, a full bus adds a headway', () => {
    const r = adjustBus({ ...base, rainMm: 8, holiday: 1.3, full: true });
    expect(r.mins[1]).toBeCloseTo(18 * 1.2, 5);
    expect(r.mins[2]).toBeCloseTo(19 * 1.3, 5);
    expect(r.mins[0]).toBe(5 + 8);
    expect(r.reasons.map((x) => x.k).sort()).toEqual(['full', 'holiday', 'rain']);
  });
  it('crossing only: leaves out what happens before the first checkpoint (incident, full bus at the stop, rain on that ride)', () => {
    const r = adjustBus({ ...base, crossing: true, rainMm: 8, full: true, incidents: [{ type: 'Accident', message: 'Accident on BKE (towards Woodlands).' }] });
    expect(r.mins[0]).toBe(5);
    expect(r.mins[1]).toBe(18);
    expect(r.mins[5]).toBeCloseTo(2 * 1.2, 5); // the ride after the bridge still counts
    expect(r.reasons.map((x) => x.k)).not.toContain('incident');
    expect(r.reasons.map((x) => x.k)).not.toContain('full');
  });
  it('does not raise a checkpoint queue that was measured live', () => {
    const r = adjustBus({ ...base, srcs: 'btltrte', holiday: 1.3 });
    expect(r.mins[2]).toBe(19);
    expect(r.live).toContain('crowd');
  });
});

describe('busCrossing', () => {
  it('checkpoint to checkpoint: drops getting to the first checkpoint and the ride on after the second', () => {
    expect(busCrossing(legs, mins)).toEqual({ to: 0, first: 23, bridge: 11, second: 17, onward: 0 });
  });
  it('when the bay wait and the ride over are shorter than the walk, the bus is quicker than walking', () => {
    const sum = (p: { first: number; bridge: number; second: number }) => p.first + p.bridge + p.second;
    expect(sum(busCrossing(legs, mins))).toBeLessThan(sum(walkParts(legs, mins)!));
  });
});

describe('walkParts', () => {
  it('walking over the Causeway: both checkpoint queues plus the walk between them, no bus waits', () => {
    expect(walkParts(legs, mins)).toEqual({ to: 0, first: 19, bridge: WALK_MIN, second: 17, onward: 0 });
  });
  it('null when the trip has fewer than two checkpoints', () => {
    expect(walkParts(legs.slice(0, 3), mins)).toBeNull();
  });
});
