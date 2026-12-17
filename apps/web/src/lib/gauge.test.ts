import { describe, expect, it } from 'vitest';
import { estimateDrive } from './drive';
import { gaugeAngle, liveNow, overall } from './gauge';

describe('gaugeAngle', () => {
  it('starts on green at a quiet ratio and never goes below it', () => {
    expect(gaugeAngle(1)).toBe(0);
    expect(gaugeAngle(0.7)).toBe(0);
  });
  it('puts the level lines on the gaps between the coloured arcs', () => {
    expect(gaugeAngle(1.6)).toBe(54); // green | amber
    expect(gaugeAngle(2.6)).toBe(146); // amber | red
  });
  it('stops at the end of the red arc', () => {
    expect(gaugeAngle(4)).toBe(205);
    expect(gaugeAngle(9)).toBe(205);
  });
  it('moves steadily in between', () => {
    expect(gaugeAngle(1.3)).toBe(27);
    expect(gaugeAngle(2.1)).toBe(100);
  });
});

describe('overall', () => {
  it('averages the directions that have data and uses the card thresholds', () => {
    const a = overall([1.1, 1.2, 1.3, 1.2])!, b = overall([2.6, 1.8, 2.1, 1.5])!, c = overall([4, 3.1, 3, 2.6])!;
    expect(a.ratio).toBeCloseTo(1.2, 5); expect(a.level).toBe(1);
    expect(b.ratio).toBeCloseTo(2, 5); expect(b.level).toBe(2);
    expect(c.ratio).toBeCloseTo(3.175, 5); expect(c.level).toBe(3);
  });
  it('skips directions with no data', () => {
    expect(overall([null, 2, undefined, NaN])).toEqual({ ratio: 2, level: 2 });
  });
  it('has nothing to say without data', () => {
    expect(overall([null, null])).toBeNull();
  });
});

describe('estimateDrive ratio', () => {
  it('reports the live ÷ quiet ratio behind its level', () => {
    const quiet = estimateDrive({ crossing: 'causeway', direction: 'sg_to_jb', mode: 'car', F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null });
    expect(quiet.ratio).toBeCloseTo(1, 5);
    const busy = estimateDrive({ crossing: 'causeway', direction: 'sg_to_jb', mode: 'car', F: 2.5, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null });
    expect(busy.ratio).toBeGreaterThan(1.6);
    expect(busy.level).toBe(busy.ratio < 2.6 ? 2 : 3);
  });
});

describe('liveNow', () => {
  const now = Date.parse('2026-12-18T02:00:00Z');
  it('is live when the snapshot is recent', () => {
    expect(liveNow('2026-12-18T01:57:00Z', now, false)).toBe(true);
  });
  it('is not live without a snapshot, when it is old, or when live data is down', () => {
    expect(liveNow(null, now, false)).toBe(false);
    expect(liveNow('2026-12-18T01:40:00Z', now, false)).toBe(false);
    expect(liveNow('2026-12-18T01:59:00Z', now, true)).toBe(false);
    expect(liveNow('not a date', now, false)).toBe(false);
  });
});
