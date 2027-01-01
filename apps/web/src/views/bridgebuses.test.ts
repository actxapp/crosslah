import { expect, it } from 'vitest';
import { busesOnBridge } from './Advisories';
import type { StopsDoc } from '../lib/types';

const T = Date.parse('2027-01-01T17:00:00+08:00');
const doc = (made: number) => ({ generated_at: new Date(made).toISOString(), stops: {}, next: { st_bsi_bay_jb: { sg_to_jb: { 160: [[T / 1000 + 300, 'SEA', 1, 1.4535, 103.7685, 1]] } } } }) as unknown as StopsDoc;

it('a bus on the Causeway counts while the positions are fresh', () => {
  expect(busesOnBridge(doc(T - 60_000), 'sg_to_jb', T).map((b) => b[0])).toEqual(['160']);
});
it('positions older than 15 minutes (an offline copy) say nothing about now', () => {
  expect(busesOnBridge(doc(T - 16 * 60_000), 'sg_to_jb', T)).toEqual([]);
  expect(busesOnBridge(null, 'sg_to_jb', T)).toEqual([]);
});
