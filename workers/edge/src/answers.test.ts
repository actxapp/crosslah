import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOG_AT, answerRows, trialRows } from './answers';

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
  it('the camera alone is enough for a Causeway row', () => {
    const rows = trialRows({ ...(docs as object), cameras } as never, history as never, null, { rate: 12, trips: {} }, now);
    expect(rows.map((r) => r.trip)).toEqual(['causeway_jb_to_sg', 'causeway_jb_to_sg']);
  });
});

describe('when the hourly logs run', () => {
  // the minutes of runCron's other jobs that read or write a lot; the advisories run in every odd minute, so they can't be avoided
  const busy = (m: number) => [m % 5 === 0, m % 5 === 2, m % 10 === 3, m % 2 === 0, m % 3 === 0, m === 11].some(Boolean);
  it('each in its own minute, away from the jobs that can be avoided, and inside the minutes the dashboard compares', () => {
    expect(LOG_AT.answers).not.toBe(LOG_AT.trial);
    for (const m of Object.values(LOG_AT)) { expect(busy(m), `minute ${m}`).toBe(false); expect(m).toBeGreaterThan(25); expect(m).toBeLessThan(50); }
  });
  it('the Worker uses these minutes, and asks for the queue without settings', () => {
    const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    expect(src).toContain('if (m === LOG_AT.answers) jobs.push(logAnswers(env)');
    expect(src).toContain('if (m === LOG_AT.trial) jobs.push(logTrial(env)');
    expect(src).toContain("read('road_queue')");
    expect(src).not.toMatch(/p_close/);
  });
});
