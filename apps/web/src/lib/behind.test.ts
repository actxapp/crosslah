import { describe, expect, it } from 'vitest';
import { BACK, backString, behindMaps, HIDE } from './behind';
import type { AdvisoriesDoc } from './types';

const now = Date.parse('2026-12-31T10:00:00Z');
const at = (min: number) => new Date(now - min * 60_000).toISOString();
const n = BACK.causeway.length;
/** bands from the end of the maps outwards, then `rest` */
const line = (bands: string, rest = '8', c: 'causeway' | 'second_link' = 'causeway') => bands.padEnd(BACK[c].length, rest);
const doc = (...chunks: [number, Partial<Record<'causeway' | 'second_link', string>>][]) =>
  ({ queue: Object.fromEntries(chunks.map(([age, back], k) => [k, { at: at(age), roads: {}, back }])) }) as unknown as AdvisoriesDoc;
const km = (a: number, b: number) => BACK.causeway.slice(a, b).reduce((s, [, x]) => s + x, 0);

describe('the road behind the maps, from LTA speed bands (v2.2.0)', () => {
  it('has no link twice, and runs well past the maps on both expressways', () => {
    for (const c of ['causeway', 'second_link'] as const) {
      expect(new Set(BACK[c].map(([id]) => id)).size).toBe(BACK[c].length);
      const all = BACK[c].reduce((s, [, x]) => s + x, 0);
      expect(all).toBeGreaterThan(3.5); expect(all).toBeLessThan(6.5);
    }
  });
  it('writes one sign per link: its band, or a dot for a link this batch does not hold', () => {
    const [[a], [b], [c]] = BACK.causeway as [number, number][];
    const s = backString([{ LinkID: String(b), SpeedBand: 2 }, { LinkID: c, SpeedBand: '1' }, { LinkID: 1, SpeedBand: 3 }]);
    expect(s.causeway).toBe(HIDE + '21'.padEnd(n - 1, HIDE));
    expect(s.second_link).toBeUndefined();
    expect(backString([{ LinkID: a, SpeedBand: 0 }]).causeway![0]).toBe(HIDE); // band 0: LTA has no speed for it
  });
  it('adds up the queue from the end of the maps: under 10 km/h jammed, 10 to 19 slow', () => {
    const r = behindMaps(doc([5, { causeway: line('1122') }]), 'causeway', now)!;
    expect(r.jam).toBeCloseTo(km(0, 2)); expect(r.slow).toBeCloseTo(km(2, 4)); expect(r.end).toBe(true);
  });
  it('steps over a short gap, and stops at a long one', () => {
    expect(behindMaps(doc([5, { causeway: line('181') }]), 'causeway', now)!.jam).toBeCloseTo(km(0, 1) + km(2, 3));
    expect(behindMaps(doc([5, { causeway: line('1888811') }]), 'causeway', now)!.jam).toBeCloseTo(km(0, 1)); // 0.58 km free
  });
  it('sees no queue there, and says so', () => {
    expect(behindMaps(doc([5, { causeway: line('') }]), 'causeway', now)).toEqual({ jam: 0, slow: 0, end: true });
  });
  it('a queue to the last link, or into links not read, has no known end', () => {
    expect(behindMaps(doc([5, { causeway: line('', '1') }]), 'causeway', now)!.end).toBe(false);
    const r = behindMaps(doc([5, { causeway: line('11....') }]), 'causeway', now)!;
    expect(r.jam).toBeCloseTo(km(0, 2)); expect(r.end).toBe(false);
  });
  it('a stretch LTA gives no speed for hides the end, a link or two does not', () => {
    expect(behindMaps(doc([5, { causeway: line('1.1') }]), 'causeway', now)).toMatchObject({ end: true });
    expect(behindMaps(doc([5, { causeway: line('.....1') }]), 'causeway', now)).toMatchObject({ jam: BACK.causeway[5]![1], end: false });
  });
  it('puts the batches together, the newest reading of a link first, and drops one over 45 minutes old', () => {
    const half = '11'.padEnd(n, HIDE), rest = '..8888888'.padEnd(n, '8');
    expect(behindMaps(doc([20, { causeway: half }], [4, { causeway: rest }]), 'causeway', now)).toMatchObject({ slow: 0, end: true });
    expect(behindMaps(doc([20, { causeway: line('11') }], [4, { causeway: '88'.padEnd(n, HIDE) }]), 'causeway', now)!.jam).toBe(0);
    expect(behindMaps(doc([46, { causeway: line('11') }]), 'causeway', now)).toBeNull();
  });
  it('is null when nothing was read there', () => {
    for (const d of [null, undefined, {} as AdvisoriesDoc, doc([5, {}]), doc([5, { causeway: line('', HIDE) }]), doc([5, { causeway: 7 as never }])]) expect(behindMaps(d, 'causeway', now)).toBeNull();
  });
});
