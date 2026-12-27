import { driveLevel } from './levels';
import { beforeEach, describe, expect, it } from 'vitest';
import { estimateDrive, rangeOf, type DriveEstimate, type DriveInputs } from './drive';
import { resetSmoothing, smoothEstimate, driveKeys, easable } from './smooth';

const base: DriveInputs = { crossing: 'causeway', direction: 'sg_to_jb', mode: 'car', F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null };
const T = Date.parse('2026-12-18T10:00:00Z');
const MIN = 60_000;
/** a target with a given road, everything else quiet */
const withRoad = (road: number, live: string[] = []): DriveEstimate => ({ ...estimateDrive(base), road, live });

describe('smoothEstimate', () => {
  beforeEach(() => resetSmoothing());
  it('shows the first value as it is', () => {
    expect(smoothEstimate('k', withRoad(10), T).road).toBe(10);
  });
  it('closes half the gap every 2 minutes', () => {
    smoothEstimate('k', withRoad(10), T);
    expect(smoothEstimate('k', withRoad(30), T + 2 * MIN).road).toBeCloseTo(20, 5);
  });
  it('closes half the gap every minute when a trust-4 LTA source just arrived and the number rises', () => {
    smoothEstimate('k', withRoad(10), T);
    expect(smoothEstimate('k', withRoad(30, ['jam']), T + MIN).road).toBeCloseTo(20, 5);
  });
  it('shows the target after 15 minutes without a value, and snaps a gap under a minute', () => {
    smoothEstimate('k', withRoad(10), T);
    expect(smoothEstimate('k', withRoad(30), T + 16 * MIN).road).toBe(30);
    expect(smoothEstimate('k', withRoad(30.6), T + 17 * MIN).road).toBe(30.6);
  });
  it('keeps trips apart (the header gauge without TomTom, the card with it)', () => {
    smoothEstimate('a|lta', withRoad(10), T);
    smoothEstimate('a|tt', withRoad(40), T);
    expect(smoothEstimate('a|lta', withRoad(10), T + MIN).road).toBe(10);
  });
  it('the range, ratio and level follow the shown total', () => {
    const quiet = estimateDrive(base);
    smoothEstimate('k', quiet, T);
    const target = { ...quiet, road: quiet.road + 60, ratio: (quiet.road + 60 + quiet.checkpoints) / (quiet.road + quiet.checkpoints), level: 5 as const };
    const e = smoothEstimate('k', target, T + 2 * MIN);
    const total = e.road + e.checkpoints;
    expect(e.road).toBeCloseTo(quiet.road + 30, 5);
    expect(e.ratio).toBeCloseTo(total / (quiet.road + quiet.checkpoints), 5);
    expect(e.level).toBe(driveLevel(e.ratio)); // halfway there: the level follows the shown total, not the target
    expect(e.level).toBeLessThan(5);
    expect(e.lo).toBeLessThan(rangeOf(target.road + target.checkpoints, target.conf)[0]);
    expect(e.lo).toBe(rangeOf(total, target.conf)[0]);
  });
});

describe('smoothEstimate over many renders', () => {
  beforeEach(() => resetSmoothing());
  it('moves the same over 2 minutes whether rendered once or every 10 seconds', () => {
    smoothEstimate('k', withRoad(10), T);
    let e = withRoad(10);
    for (let s = 10; s <= 120; s += 10) e = smoothEstimate('k', withRoad(30), T + s * 1000);
    expect(e.road).toBeCloseTo(20, 5);
  });
  it('stays fast while catching up after a fresh LTA jam, not just for one render', () => {
    smoothEstimate('k', withRoad(10), T);
    smoothEstimate('k', withRoad(50, ['jam']), T + MIN);
    expect(smoothEstimate('k', withRoad(50, ['jam']), T + 2 * MIN).road).toBeCloseTo(50 - 40 / 4, 5);
  });
  it('a source there from the start does not make later rises fast', () => {
    smoothEstimate('k', withRoad(10, ['road']), T);
    expect(smoothEstimate('k', withRoad(30, ['road']), T + 2 * MIN).road).toBeCloseTo(20, 5);
  });
});

describe('smoothEstimate for the picked card (18 Dec 2026)', () => {
  beforeEach(() => resetSmoothing());
  const pick = (tag: string, from = 'board') => ({ from, tag });
  it('starts from the board number when TomTom arrives, then eases to it', () => {
    smoothEstimate('board', withRoad(10), T);
    expect(smoothEstimate('sel', withRoad(16, ['tomtom']), T, pick('causeway')).road).toBe(10);
    expect(smoothEstimate('sel', withRoad(16, ['tomtom']), T + 2 * MIN, pick('causeway')).road).toBeCloseTo(13, 5);
  });
  it('eases back down when the TomTom reading expires', () => {
    smoothEstimate('board', withRoad(10), T);
    smoothEstimate('sel', withRoad(16, ['tomtom']), T, pick('causeway'));
    smoothEstimate('sel', withRoad(16, ['tomtom']), T + 2 * MIN, pick('causeway'));
    expect(smoothEstimate('sel', withRoad(10), T + 4 * MIN, pick('causeway')).road).toBeCloseTo(11.5, 5);
  });
  it('starts again from the board number when another crossing is picked', () => {
    smoothEstimate('board', withRoad(10), T);
    smoothEstimate('sel', withRoad(16, ['tomtom']), T, pick('causeway'));
    smoothEstimate('board2', withRoad(20), T + 2 * MIN);
    expect(smoothEstimate('sel', withRoad(25, ['tomtom']), T + 2 * MIN, pick('second_link', 'board2')).road).toBe(20);
  });
  it('shows the target as it is when the board has no number yet', () => {
    expect(smoothEstimate('sel', withRoad(16, ['tomtom']), T, pick('causeway')).road).toBe(16);
  });
});

describe('driveKeys: which eased number a drive estimate uses (19 Dec 2026)', () => {
  it('the shared LTA number (logo gauge, plan, other way) has its own key and no TomTom', () => {
    expect(driveKeys('causeway', 'jb_to_sg', 'car', false)).toEqual({ key: 'causeway|jb_to_sg|car|lta' });
  });
  it("this visitor's board cells ease from the LTA number into their own key, TomTom or not", () => {
    expect(driveKeys('second_link', 'sg_to_jb', 'moto', true)).toEqual({ key: 'second_link|sg_to_jb|moto|mine', pick: { from: 'second_link|sg_to_jb|moto|lta', tag: 'mine' } });
  });
});

describe('easable: a saved copy from an earlier visit never holds the number (v1.7.0)', () => {
  const now = Date.parse('2026-12-27T18:30:00+08:00');
  it('only live data is eased from', () => {
    expect(easable({ generated_at: new Date(now - 60_000).toISOString() }, now)).toBe(true);
    // opened again five hours later: the old copy is shown for a moment, then the live number at once
    expect(easable({ generated_at: new Date(now - 5 * 3600_000).toISOString() }, now)).toBe(false);
    expect(easable({ generated_at: 'x' }, now)).toBe(false);
    expect(easable(null, now)).toBe(false);
  });
});
