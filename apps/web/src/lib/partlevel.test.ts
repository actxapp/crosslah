import { describe, expect, it } from 'vitest';
import { estimateDrive } from './drive';
import { driveParts, partLevel, roadToLevel } from './partlevel';

const quietTrip = { crossing: 'causeway', direction: 'sg_to_jb', mode: 'car', F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null } as const;

describe('the level of one part of the trip', () => {
  it('compares the part with its own quiet time, by the same five steps as the whole trip', () => {
    expect([10, 14, 20, 30, 40].map((m) => partLevel('car', m, 10, 5))).toEqual([1, 2, 3, 4, 5]);
    expect([10, 13, 16, 25, 30].map((m) => partLevel('bus', m, 10, 5))).toEqual([1, 2, 3, 4, 5]);
  });
  it('a part hardly longer than its quiet time is never called busy', () => {
    expect(partLevel('car', 3.5, 2, 5)).toBe(2); // 1.75 times, but 90 seconds
    expect(partLevel('car', 4, 2, 5)).toBe(3);
  });
  it('is unknown, not quiet, when a time is missing', () => {
    for (const [m, q] of [[null, 10], [10, null], [NaN, 10], [10, 0], [10, undefined]] as [number | null, number | null | undefined][]) expect(partLevel('car', m, q, 5)).toBe(0);
  });
  it('is never called worse than the whole trip', () => {
    expect(partLevel('bus', 18, 9, 1)).toBe(1); // "Quiet" over two "Busy" checkpoints told two stories
    expect(partLevel('bus', 40, 9, 4)).toBe(4);
    expect(partLevel('bus', 9, 9, 4)).toBe(1);
    expect(partLevel('walk', 20, 10, 0)).toBe(0); // the trip's own level not in yet
  });
  it('reads a map level as the word beside it: clear, slowing, slow, jammed', () => {
    expect([0, 1, 2, 3].map((l) => roadToLevel(l as 0 | 1 | 2 | 3))).toEqual([1, 3, 4, 5]);
    expect([null, undefined].map((l) => roadToLevel(l))).toEqual([0, 0]);
  });
});

describe('the quiet time of each part, from the estimate itself', () => {
  it('a quiet trip is quiet in every part', () => {
    const e = estimateDrive(quietTrip);
    expect(e.quiet).toEqual({ road: e.road, ...e.stages });
  });
  it('a busier hour lifts the checkpoints above their quiet time and leaves the quiet time alone', () => {
    const q = estimateDrive(quietTrip), e = estimateDrive({ ...quietTrip, F: 4 });
    expect(e.quiet).toEqual(q.quiet);
    expect(partLevel('car', e.stages.jb, e.quiet.jb, e.level)).toBeGreaterThanOrEqual(3);
  });
  it('by car and motorbike no part is worse than the trip, both ways, at both crossings, however busy', () => {
    for (const mode of ['car', 'moto'] as const) for (const crossing of ['causeway', 'second_link'] as const) for (const direction of ['sg_to_jb', 'jb_to_sg'] as const) for (let F = 1; F <= 8; F += 0.25) {
      const e = estimateDrive({ ...quietTrip, mode, crossing, direction, F }), p = driveParts(mode, e, direction);
      for (const l of [p.to, p.first, p.bridge, p.second]) expect(l, `${mode} ${crossing} ${direction} ${F}`).toBeLessThanOrEqual(e.level);
    }
  });
  it('the first checkpoint is the one on the side you leave', () => {
    const e = { ...estimateDrive(quietTrip), level: 5 as const, stages: { sg: 30, bridge: 4, jb: 5 }, quiet: { road: 10, sg: 5, bridge: 4, jb: 5 } };
    expect(driveParts('car', e, 'sg_to_jb')).toMatchObject({ first: 5, second: 1 });
    expect(driveParts('car', e, 'jb_to_sg')).toMatchObject({ first: 1, second: 5 });
  });
});
