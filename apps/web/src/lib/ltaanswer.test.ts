import { describe, expect, it } from 'vitest';
import { driveInputs, ltaMinutes, type LtaDocs } from './ltaanswer';
import { estimateDrive } from './drive';
import type { HistoryDoc, Snapshot } from './types';

const now = Date.parse('2027-04-14T10:00:00+08:00'); // an ordinary term-time Wednesday
const flat = (q: number) => Array.from({ length: 168 }, (_, i) => [Math.floor(i / 24), i % 24, q, 0] as [number, number, number, number]);
const history: HistoryDoc = { journey: 'causeway_sg_to_jb', generated_at: '', total: [], typical: [], ciq: {}, ciq_typical: { sg_woodlands: flat(4), my_bsi: flat(6) } };
const snapshot: Snapshot = {
  generated_at: new Date(now).toISOString(), computed_at: null, zones: {}, journeys: {}, best_time: {},
  road: { bke_woodlands: [9, 8, now / 1000 - 120], cw_bus_sg_jb: [30, 35, now / 1000 - 60] },
};
const docs: LtaDocs = { snapshot, advisories: null, cameras: null, network: null, stops: null, history };

describe('driveInputs', () => {
  it('reads the LTA road and bridge for this trip, and never TomTom', () => {
    const i = driveInputs(docs, 'causeway', 'sg_to_jb', 'car', now);
    expect(i.F).toBe(1);
    expect(i.roadNow).toBe(9);
    expect(i.bridge).toEqual([30, 35]);
    expect(i.ages?.road).toBeCloseTo(2);
    expect(i.ttDelay).toBeNull();
    expect(i.ttParts).toBeNull();
  });
  it('coming back there is no SG expressway reading', () => {
    expect(driveInputs(docs, 'causeway', 'jb_to_sg', 'car', now).roadNow).toBeNull();
  });
});

describe('ltaMinutes', () => {
  it('car: the board minutes, road + checkpoints to the minute', () => {
    const e = estimateDrive(driveInputs(docs, 'causeway', 'sg_to_jb', 'car', now));
    expect(ltaMinutes(docs, 'causeway', 'sg_to_jb', 'car', now)).toBe(Math.max(1, Math.round(e.road + e.checkpoints)));
  });
  it('no history yet → none, rather than a first guess', () => {
    expect(ltaMinutes({ ...docs, history: null }, 'causeway', 'sg_to_jb', 'car', now)).toBeNull();
  });
  it('bus and walk need the network doc', () => {
    expect(ltaMinutes(docs, 'causeway', 'sg_to_jb', 'bus', now)).toBeNull();
    expect(ltaMinutes(docs, 'causeway', 'sg_to_jb', 'walk', now)).toBeNull();
  });
});
