import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOG_AT, answerRows, forecastRows, trialRows } from './answers';

const now = Date.parse('2027-04-14T10:07:30+08:00');
const flat = (q: number) => Array.from({ length: 168 }, (_, i) => [Math.floor(i / 24), i % 24, q, 0] as [number, number, number, number]);
const hist = (j: string) => ({ journey: j, generated_at: '', total: [], typical: [], ciq: {}, ciq_typical: { sg_x: flat(4), my_x: flat(6) } });
const trips = ['causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg'];
const history = Object.fromEntries(trips.map((t) => [t, hist(t)]));
const snapshot = { generated_at: new Date(now).toISOString(), computed_at: null, zones: {}, journeys: {}, best_time: {}, road: { bke_woodlands: [9, 8, now / 1000], aye_tuas: [11, 10, now / 1000] } };
const docs = { snapshot, advisories: null, cameras: null, network: null, stops: null } as never;

describe('answerRows', () => {
  it('car and motorbike for every trip, logged under the hour', () => {
    const rows = answerRows(docs, history as never, now);
    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => r.hour))).toEqual(new Set(['2027-04-14T02:00:00.000Z']));
    expect(rows.every((r) => r.minutes >= 1 && Number.isInteger(r.minutes))).toBe(true);
  });
  it('never more than 19 rows (15 + bus door to door), and no walking over the Second Link', () => {
    const rows = answerRows(docs, history as never, now);
    expect(rows.length).toBeLessThanOrEqual(19);
    expect(rows.some((r) => r.trip.startsWith('second_link') && r.mode === 'walk')).toBe(false);
  });
  it('a trip without its history doc logs nothing for driving', () => {
    expect(answerRows(docs, {}, now)).toEqual([]);
  });
});

describe('road readings: past weeks stay without them, the trial puts both side by side (v1.6.6)', () => {
  const flow = { at: new Date(now - 60_000).toISOString(), trips: { second_link_sg_to_jb: { jb: 2 } } };
  const withFlow = { ...(docs as object), snapshot: { ...snapshot, flow } } as never;
  it('answer_hourly never carries the factors, even with the switch on', () => {
    expect(answerRows(withFlow, history as never, now)).toEqual(answerRows(docs, history as never, now));
  });
  it('trial rows: car and motorbike for each trip with a factor, both answers', () => {
    const rows = trialRows(docs, history as never, flow, null, now);
    expect(rows.map((r) => `${r.trip}/${r.mode}`)).toEqual(['second_link_sg_to_jb/car', 'second_link_sg_to_jb/moto']);
    for (const r of rows) {
      expect(r.hour).toBe('2027-04-14T02:00:00.000Z');
      expect(r.with_flow).toBeGreaterThan(r.without);
      expect(r.with_queue).toBeNull();
    }
  });
  it('no factors, no trial rows', () => {
    expect(trialRows(docs, history as never, null, null, now)).toEqual([]);
    expect(trialRows(docs, history as never, { at: flow.at, trips: {} }, { rate: 12, trips: {} }, now)).toEqual([]);
  });
});

describe('queue length: logged beside the old time (v1.6.14)', () => {
  const at = new Date(now - 60_000).toISOString();
  const queue = { rate: 12, trips: { causeway_jb_to_sg: { at, before: 12, bridge: 18 } } };
  const cameras = { frames: [], counts: { '2701': { sg: [30, at] } } };
  it('answer_hourly never carries the maps, even with the switch on', () => {
    const on = { ...(docs as object), snapshot: { ...snapshot, queue } } as never;
    expect(answerRows(on, history as never, now)).toEqual(answerRows(docs, history as never, now));
  });
  it('with the switch on, answer_hourly has the camera (LTA)', () => {
    const car = (d: never) => answerRows(d, history as never, now).find((r) => r.trip === 'causeway_jb_to_sg' && r.mode === 'car')!.minutes;
    expect(car({ ...(docs as object), cameras, snapshot: { ...snapshot, queue } } as never)).toBeGreaterThan(car({ ...(docs as object), cameras } as never));
  });
  it('trial rows: the old time and the one with the queue, whatever the switch says', () => {
    for (const s of [snapshot, { ...snapshot, queue }]) {
      const rows = trialRows({ ...(docs as object), snapshot: s } as never, history as never, null, queue, now);
      expect(rows.map((r) => `${r.trip}/${r.mode}`)).toEqual(['causeway_jb_to_sg/car', 'causeway_jb_to_sg/moto']);
      for (const r of rows) {
        expect(r.with_flow).toBeNull();
        expect(r.with_queue).toBeGreaterThan(r.without);
      }
      expect(rows[0]!.without).toBe(answerRows(docs, history as never, now).find((r) => r.trip === 'causeway_jb_to_sg' && r.mode === 'car')!.minutes);
    }
  });
  it('nothing usable read, no row: an old camera count, an old map reading, or a stretch that was not read', () => {
    const old = new Date(now - 3 * 3600_000).toISOString();
    const stale = { frames: [], counts: { '2701': { sg: [30, old] } } };
    expect(trialRows({ ...(docs as object), cameras: stale } as never, history as never, null, { rate: 12, trips: {} }, now)).toEqual([]);
    const trips = { causeway_jb_to_sg: { at: old, before: 12, bridge: 12 }, second_link_sg_to_jb: { at, before: null, bridge: null } };
    expect(trialRows(docs, history as never, null, { rate: 12, trips }, now)).toEqual([]);
  });
  it('v1.8.0: the time with the queue on every trip sits beside the other, also on a trip road_queue() leaves out', () => {
    const all = { rate: 12, trips: { ...queue.trips, causeway_sg_to_jb: { at, before: 20, bridge: 10 } } };
    const rows = trialRows(docs, history as never, null, queue, now, all);
    expect(rows.map((r) => `${r.trip}/${r.mode}`)).toEqual(['causeway_sg_to_jb/car', 'causeway_sg_to_jb/moto', 'causeway_jb_to_sg/car', 'causeway_jb_to_sg/moto']);
    for (const r of rows) {
      expect(r.with_all).toBeGreaterThan(r.without);
      expect(r.with_queue).toBe(r.trip === 'causeway_sg_to_jb' ? null : r.with_all);
    }
    // an old reading, or none: no third time, and no row for it alone
    const old = new Date(now - 3 * 3600_000).toISOString();
    expect(trialRows(docs, history as never, null, null, now, { rate: 12, trips: { causeway_sg_to_jb: { at: old, before: 20, bridge: 10 } } })).toEqual([]);
    expect(trialRows(docs, history as never, null, queue, now, null).every((r) => r.with_all === null)).toBe(true);
  });
  it('v2.2.0: the new way for long queues beside the others, with its range and whether there may be more', () => {
    const line = { at, before: 60, bridge: 30, rate: 20, open: true }, long = { rate: 12, v: 2 as const, trips: { causeway_sg_to_jb: line } };
    const rows = trialRows(docs, history as never, null, queue, now, null, long);
    expect(rows.map((r) => `${r.trip}/${r.mode}`)).toEqual(['causeway_sg_to_jb/car', 'causeway_sg_to_jb/moto', 'causeway_jb_to_sg/car', 'causeway_jb_to_sg/moto']);
    for (const r of rows.slice(0, 2)) {
      expect(r).toMatchObject({ with_queue: null, long_open: true });
      expect(r.with_long!).toBeGreaterThan(r.without); expect(r.long_lo!).toBeLessThan(r.with_long!); expect(r.long_hi!).toBeGreaterThan(r.with_long!);
    }
    for (const r of rows.slice(2)) expect(r).toMatchObject({ with_long: null, long_lo: null, long_hi: null, long_open: null });
    // it is logged with the switch off and on, and the other columns do not move with it
    const on = { ...(docs as object), snapshot: { ...snapshot, queue: long } } as never;
    expect(trialRows(on, history as never, null, queue, now, null, long)).toEqual(rows);
  });
  it('the camera alone is enough for a Causeway row', () => {
    const rows = trialRows({ ...(docs as object), cameras } as never, history as never, null, { rate: 12, trips: {} }, now);
    expect(rows.map((r) => r.trip)).toEqual(['causeway_jb_to_sg', 'causeway_jb_to_sg']);
  });
});

describe('when the hourly logs run', () => {
  // the minutes of runCron's other jobs that read or write a lot; the advisories run in every odd minute, so they can't be avoided
  const busy = (m: number) => [m % 5 === 0, m % 5 === 2, m % 10 === 3, m % 2 === 0, m % 3 === 0, m === 11].some(Boolean);
  it('each in its own minute, away from the jobs that can be avoided, and inside the minutes the dashboard compares', () => {
    expect(new Set(Object.values(LOG_AT)).size).toBe(3);
    for (const m of Object.values(LOG_AT)) { expect(busy(m), `minute ${m}`).toBe(false); expect(m).toBeGreaterThan(25); expect(m).toBeLessThan(50); }
  });
  it('the Worker uses these minutes, and asks for the queue as it was and on every trip', () => {
    const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    expect(src).toContain('if (m === LOG_AT.forecast) jobs.push(logForecasts(env)');
    expect(src).toContain('if (m === LOG_AT.answers) jobs.push(logAnswers(env)');
    expect(src).toContain('if (m === LOG_AT.trial) jobs.push(logTrial(env)');
    // each by name, so turning "all" on later never makes the two the same
    expect(src).toContain("read('road_queue', { p_all: false })");
    expect(src).toContain("read('road_queue', { p_all: true })");
    expect(src).toContain("read('road_queue_long')");
    expect(src).not.toMatch(/p_close/);
  });
});

describe('forecastRows: what the app shows, the usual and the next 3 hours (v1.7.0)', () => {
  // the usual queue doubles from 11:00
  const rising = (q: number) => Array.from({ length: 168 }, (_, i) => [Math.floor(i / 24), i % 24, i % 24 >= 11 ? q * 2 : q, 0] as [number, number, number, number]);
  const hist2 = Object.fromEntries(trips.map((t) => [t, { ...hist(t), ciq_typical: { sg_x: rising(4), my_x: rising(6) } }]));
  const queue = { rate: 12, trips: { causeway_jb_to_sg: { at: new Date(now - 60_000).toISOString(), before: 30, bridge: 18 } } };
  const on = { ...(docs as object), snapshot: { ...snapshot, queue } } as never;
  const car = (d: never, h: object = hist2) => forecastRows(d, h as never, now).find((r) => r.trip === 'causeway_jb_to_sg' && r.mode === 'car')!;
  it('carries the queue from the maps, unlike answer_hourly, and leaves the usual alone', () => {
    expect(car(on).minutes).toBeGreaterThan(car(docs).minutes);
    expect(car(on).usual).toBe(car(docs).usual);
  });
  it('the forecast moves from the time now towards the usual, which rises here', () => {
    const r = car(docs);
    expect(r.f1!).toBeGreaterThan(r.minutes);
    expect(r.hour).toBe('2027-04-14T02:00:00.000Z');
  });
  it('late in the evening the next hours are tomorrow\'s', () => {
    const late = Date.parse('2027-04-14T23:45:00+08:00');
    const r = forecastRows({ ...(docs as object), snapshot: { ...snapshot, road: {} } } as never, hist2 as never, late).find((x) => x.trip === 'causeway_jb_to_sg' && x.mode === 'car')!;
    expect(r.f1).not.toBeNull(); expect(r.f3!).toBeLessThan(r.usual!);
  });
  it('uses the average for this kind of day once there is one', () => {
    const own = { car: Array.from({ length: 24 }, (_, h) => [0, h, 200, 3]) };
    const h = Object.fromEntries(trips.map((t) => [t, { ...hist2[t], usual_kinds: own }]));
    expect(car(docs, h).usual!).toBeGreaterThan(car(docs).usual!);
  });
  it('every number is one the table takes, and a trip without history gives no row', () => {
    for (const r of forecastRows(on, hist2 as never, now)) for (const x of [r.minutes, r.usual, r.f1, r.f2, r.f3]) if (x != null) { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(600); }
    expect(forecastRows(docs, {}, now)).toEqual([]);
  });
});
