import { describe, expect, it } from 'vitest';
import { answerRows } from './answers';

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
