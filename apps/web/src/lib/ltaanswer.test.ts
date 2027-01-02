import { describe, expect, it } from 'vitest';
import { driveInputs, driveNow, ltaMinutes, withoutFlow, type LtaDocs } from './ltaanswer';
import { BACK } from './behind';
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

describe('queue length in the snapshot (v1.6.14)', () => {
  const iso = (min: number) => new Date(now - min * 60_000).toISOString();
  const trips = { causeway_jb_to_sg: { at: iso(4), before: 6, bridge: 12.4 }, second_link_sg_to_jb: { at: iso(4), before: null, bridge: 24 } };
  const on: LtaDocs = { ...docs, snapshot: { ...snapshot, queue: { rate: 12, trips } } };
  const cam = (n: number, min = 3) => ({ generated_at: '', source: '', attribution: '', frames: [], counts: { '2701': { sg: [n, iso(min)], jb: [40, iso(min)] } } }) as unknown as NonNullable<LtaDocs['cameras']>;
  it('reads the minutes of its own trip only', () => {
    const i = driveInputs(on, 'causeway', 'jb_to_sg', 'car', now);
    expect(i.queue).toEqual({ before: 6, bridge: 12.4 });
    expect(i.ages?.queue).toBeCloseTo(4);
    expect(driveInputs(on, 'second_link', 'sg_to_jb', 'car', now).queue).toEqual({ before: null, bridge: 24 });
    expect(driveInputs(on, 'causeway', 'sg_to_jb', 'car', now).queue).toBeNull();
  });
  it('the bridge camera: 4 vehicles is no queue, 26 the full 1.66 km, only coming back over the Causeway', () => {
    const q = (n: number) => driveInputs({ ...on, cameras: cam(n) }, 'causeway', 'jb_to_sg', 'car', now).camQueue;
    expect(q(2)).toBe(0);
    expect(q(4)).toBe(0);
    expect(q(15)).toBeCloseTo(1.66 * 12 / 2, 5);
    expect(q(26)).toBeCloseTo(1.66 * 12, 5);
    expect(q(40)).toBeCloseTo(1.66 * 12, 5);
    expect(driveInputs({ ...on, cameras: cam(26, 7) }, 'causeway', 'jb_to_sg', 'car', now).ages?.camQueue).toBeCloseTo(7);
    expect(driveInputs({ ...on, cameras: cam(26) }, 'causeway', 'sg_to_jb', 'car', now).camQueue).toBeNull();
    expect(driveInputs({ ...on, cameras: cam(26) }, 'second_link', 'jb_to_sg', 'car', now).camQueue).toBeNull();
  });
  it('switched off, the camera length is not used either', () => {
    const i = driveInputs({ ...docs, cameras: cam(26) }, 'causeway', 'jb_to_sg', 'car', now);
    expect(i.camQueue).toBeNull();
    expect(i.queue).toBeNull();
  });
  it('a queue with no reading time never counts', () => {
    const s = { ...snapshot, queue: { rate: 12, trips: { causeway_jb_to_sg: { at: '', before: 12, bridge: 12 } } } };
    expect(ltaMinutes({ ...docs, snapshot: s }, 'causeway', 'jb_to_sg', 'car', now)).toBe(ltaMinutes(docs, 'causeway', 'jb_to_sg', 'car', now));
  });
  it('withoutFlow drops the maps but keeps the switch, so the camera (LTA) still counts', () => {
    const s = withoutFlow(on.snapshot)!;
    expect(s.queue).toEqual({ rate: 12, trips: {} });
    expect(withoutFlow(snapshot)!.queue ?? null).toBeNull();
    const i = driveInputs({ ...on, snapshot: s, cameras: cam(26) }, 'causeway', 'jb_to_sg', 'car', now);
    expect(i.queue).toBeNull();
    expect(i.camQueue).toBeCloseTo(1.66 * 12, 5);
  });
});

describe('long queues (v2.2.0)', () => {
  const at = new Date(now - 4 * 60_000).toISOString();
  const line = { at, before: 40, bridge: 30, rate: 20, open: true };
  const trips = { causeway_sg_to_jb: line, causeway_jb_to_sg: line };
  const long: LtaDocs = { ...docs, snapshot: { ...snapshot, queue: { rate: 12, v: 2, trips } } };
  const back = (bands: string, rest: string) => ({ notices: [], queue: { 5: { at, roads: {}, back: { causeway: bands.padEnd(BACK.causeway.length, rest) } } } }) as unknown as LtaDocs['advisories'];
  const first = BACK.causeway.slice(0, 5).reduce((a, [, km]) => a + km, 0);

  it('reads the new kind of queue, open or not, and the old kind as before', () => {
    expect(driveInputs(long, 'causeway', 'sg_to_jb', 'car', now)).toMatchObject({ long: true, open: true, queue: { before: 40, bridge: 30 } });
    expect(driveInputs(long, 'second_link', 'sg_to_jb', 'car', now)).toMatchObject({ long: true, open: false, queue: null });
    const old = { ...long, snapshot: { ...snapshot, queue: { rate: 12, trips } } };
    expect(driveInputs(old, 'causeway', 'sg_to_jb', 'car', now)).toMatchObject({ long: false, open: false, queue: { before: 40, bridge: 30 } });
  });
  it("adds LTA's queue behind the maps at the trip's own rate, and is no longer open once LTA saw its end", () => {
    const i = driveInputs({ ...long, advisories: back('11111', '8') }, 'causeway', 'sg_to_jb', 'car', now);
    expect(i.queue!.before).toBeCloseTo(40 + 20 * first); expect(i.open).toBe(false);
    const slow = driveInputs({ ...long, advisories: back('22222', '8') }, 'causeway', 'sg_to_jb', 'car', now);
    expect(slow.queue!.before).toBeCloseTo(40 + 20 * 0.35 * first);
  });
  it('stays open when LTA sees no end, or nothing slow at all right behind a full road', () => {
    expect(driveInputs({ ...long, advisories: back('', '1') }, 'causeway', 'sg_to_jb', 'car', now).open).toBe(true);
    expect(driveInputs({ ...long, advisories: back('', '8') }, 'causeway', 'sg_to_jb', 'car', now)).toMatchObject({ open: true, queue: { before: 40 } });
  });
  it('the road behind counts only for a queue that reaches it, and never on the Johor side', () => {
    const shut = { ...long, advisories: back('11111', '8'), snapshot: { ...snapshot, queue: { rate: 12, v: 2 as const, trips: { causeway_sg_to_jb: { ...line, open: false } } } } };
    expect(driveInputs(shut, 'causeway', 'sg_to_jb', 'car', now).queue!.before).toBe(40);
    expect(driveInputs({ ...long, advisories: back('11111', '8') }, 'causeway', 'jb_to_sg', 'car', now)).toMatchObject({ open: true, queue: { before: 40 } });
  });
  it('driveNow: the minutes, their range and whether there may be more', () => {
    const d = driveNow(long, 'causeway', 'sg_to_jb', 'car', now)!, e = estimateDrive(driveInputs(long, 'causeway', 'sg_to_jb', 'car', now));
    expect(d).toEqual({ m: Math.round(e.road + e.checkpoints), lo: e.lo, hi: e.hi, open: true });
    expect(d.m).toBe(ltaMinutes(long, 'causeway', 'sg_to_jb', 'car', now));
    expect(driveNow({ ...long, history: null }, 'causeway', 'sg_to_jb', 'car', now)).toBeNull();
  });
  it('past weeks, without the maps, are the same whichever kind is on', () => {
    const q = (v?: 2) => ({ ...docs, snapshot: withoutFlow({ ...snapshot, queue: { rate: 12, v, trips } }) });
    for (const dir of ['sg_to_jb', 'jb_to_sg'] as const) expect(driveInputs(q(2), 'causeway', dir, 'car', now)).toEqual(driveInputs(q(), 'causeway', dir, 'car', now));
  });
});
