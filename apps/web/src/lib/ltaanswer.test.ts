import { describe, expect, it } from 'vitest';
import { driveInputs, ltaMinutes, withoutFlow, type LtaDocs } from './ltaanswer';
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
    expect(i.roadUsualLta).toBe(8); // LTA's own usual for this hour, for whether the expressway disagrees
    expect(i.bridge).toEqual([30, 35]);
    expect(i.ages?.road).toBeCloseTo(2);
    expect(i.ttDelay).toBeNull();
    expect(i.ttParts).toBeNull();
  });
  it('a public holiday reads the usual Sunday, not its own weekday (Christmas 2026 is a Friday)', () => {
    // Friday 8 am is the morning rush into Singapore (8× the quietest hour); Sunday 8 am is 2×
    const week = Array.from({ length: 168 }, (_, i) => {
      const d = Math.floor(i / 24), hr = i % 24;
      return [d, hr, d === 5 && hr === 8 ? 8 : d === 0 && hr === 8 ? 2 : 1, 0] as [number, number, number, number];
    });
    const h: HistoryDoc = { ...history, ciq_typical: { sg_woodlands: week, my_bsi: week } };
    const xmas = Date.parse('2026-12-25T08:30:00+08:00'), friday = Date.parse('2027-01-08T08:30:00+08:00');
    expect(driveInputs({ ...docs, history: h }, 'causeway', 'jb_to_sg', 'car', xmas).F).toBe(2);
    expect(driveInputs({ ...docs, history: h }, 'causeway', 'jb_to_sg', 'car', friday).F).toBe(8);
  });
  it('people sharing on a holiday are read against the usual Sunday too', () => {
    const week = Array.from({ length: 168 }, (_, i) => [Math.floor(i / 24), i % 24, Math.floor(i / 24) === 0 ? 10 : 40, 0] as [number, number, number, number]);
    const h: HistoryDoc = { ...history, ciq_typical: { sg_woodlands: week } };
    const xmas = Date.parse('2026-12-25T08:30:00+08:00');
    const snap: Snapshot = { ...snapshot, zones: { sg_woodlands: [6, 0, 20, 0, 0] } as unknown as Snapshot['zones'] };
    expect(driveInputs({ ...docs, snapshot: snap, history: h }, 'causeway', 'jb_to_sg', 'car', xmas).crowd).toBe(2);
  });
  it('coming back there is no SG expressway reading', () => {
    expect(driveInputs(docs, 'causeway', 'jb_to_sg', 'car', now).roadNow).toBeNull();
    expect(driveInputs(docs, 'causeway', 'jb_to_sg', 'car', now).roadUsualLta).toBeNull();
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

describe('road readings in the snapshot (v1.6.6)', () => {
  const flowSnap: Snapshot = { ...snapshot, flow: { at: new Date(now - 5 * 60_000).toISOString(), trips: { causeway_jb_to_sg: { sg: 1.5 } } } };
  const fd: LtaDocs = { ...docs, snapshot: flowSnap };
  it("reads this trip's factors and how old they are, and nothing for another trip", () => {
    const i = driveInputs(fd, 'causeway', 'jb_to_sg', 'car', now);
    expect(i.flow).toEqual({ sg: 1.5 });
    expect(i.ages?.flow).toBeCloseTo(5);
    expect(driveInputs(fd, 'causeway', 'sg_to_jb', 'car', now).flow).toBeNull();
  });
  it('withoutFlow drops them, giving the same minutes as a snapshot that never had them', () => {
    const jb: LtaDocs = { ...fd, history: { ...history, journey: 'causeway_jb_to_sg' } };
    expect(ltaMinutes({ ...jb, snapshot: withoutFlow(flowSnap) }, 'causeway', 'jb_to_sg', 'car', now))
      .toBe(ltaMinutes({ ...jb, snapshot }, 'causeway', 'jb_to_sg', 'car', now));
    expect(withoutFlow(null)).toBeNull();
  });
});
