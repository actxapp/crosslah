import { describe, expect, it } from 'vitest';
import { usualTotal } from './journey';
import { busCrossing } from './bus';
import type { JourneyLive, Leg } from './types';

describe('usualTotal', () => {
  it('a route not running now still gets its usual minutes from the parts the server worked out', () => {
    const j: JourneyLive = [null, 'l', 0, [26, 50, 15, 15, 8, 2, 19], 'btetete', { t: 'not_running' }];
    expect(usualTotal(j)).toBe(135);
  });
  it('null when the route is running (the live total is shown instead) or there are no parts', () => {
    expect(usualTotal([80, 'm', 3, [40, 40], 'tt', null])).toBeNull();
    expect(usualTotal([null, 'l', 0, [], '', { t: 'not_running' }])).toBeNull();
    expect(usualTotal(undefined)).toBeNull();
  });
});

describe('checkpoint minutes (busCrossing)', () => {
  // board at the stop, first checkpoint, wait at its bus bay, ride over, second checkpoint, ride on
  const legs = [
    { t: 'wait', z: 'st', route: '170', q: null, hw: { peak: 10, off: 15, peak_only: false } },
    { t: 'ciq', z: 'sg_woodlands_dep' },
    { t: 'wait', z: 'bay', route: '170', q: null, hw: { peak: 10, off: 15, peak_only: false } },
    { t: 'bridge', z: 'causeway_sg_jb', min: 6 },
    { t: 'ciq', z: 'my_bsi_arr' },
    { t: 'ride', min: 12 },
  ] as Leg[];
  const mins = [6, 15, 4, 6, 8, 12];
  it('gives the same checkpoint minutes as the stage strip, bay wait included', () => {
    // the strip and the checkpoint cards both read these: the first checkpoint carries its bus-bay wait
    const p = busCrossing(legs, mins);
    expect([p.first, p.bridge, p.second]).toEqual([19, 6, 8]);
  });
});
