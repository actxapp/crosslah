import { describe, expect, it } from 'vitest';
import { compare, factsOf, limitOf, readGuides, type Hours } from './figures';
import { MOTO_OFF_JB, MOTO_OFF_SG, MOTO_WORK_JB, MOTO_WORK_SG, OFF_JB, OFF_SG, SAMPLE, WORK_JB, WORK_SG } from './sample';

const all = (n: number): Hours => Array.from({ length: 24 }, () => n);
const slowAt = (...hours: number[]): Hours => Array.from({ length: 24 }, (_, h) => (hours.includes(h) ? 70 : 25));

describe('factsOf: what the hours of a chart say', () => {
  it('the car hours of the approved drawings', () => {
    expect(factsOf(WORK_JB, 60)).toEqual({ slow: [{ from: 9, to: 13 }, { from: 17, to: 23 }], around: null, peak: 19, peakMin: 92, namePeak: false, quick: { from: 0, to: 7 }, quickMin: 21, quickMax: 25 });
    expect(factsOf(OFF_JB, 60)).toMatchObject({ slow: [{ from: 8, to: 12 }], peak: 9, namePeak: true, quick: { from: 0, to: 7 } });
    // noon and 4 pm stand alone beside a longer run: not named
    expect(factsOf(WORK_SG, 60)).toMatchObject({ slow: [{ from: 5, to: 9 }], peak: 6, namePeak: true, quick: { from: 21, to: 4 } });
    expect(factsOf(OFF_SG, 60)).toMatchObject({ slow: [{ from: 16, to: 23 }], peak: 20, namePeak: true, quick: { from: 1, to: 5 } });
  });
  it('the motorbike hours, with their own limit', () => {
    expect(factsOf(MOTO_WORK_JB, 50)).toMatchObject({ slow: [{ from: 9, to: 13 }, { from: 19, to: 23 }], quick: { from: 0, to: 8 } });
    expect(factsOf(MOTO_OFF_JB, 50)).toMatchObject({ slow: [], around: 9, quick: { from: 0, to: 7 } });
    expect(factsOf(MOTO_WORK_SG, 50)).toMatchObject({ slow: [{ from: 6, to: 9 }], peak: 6, namePeak: true });
    expect(factsOf(MOTO_OFF_SG, 50)).toMatchObject({ slow: [{ from: 20, to: 22 }], namePeak: false });
  });
  it('every hour slow, and no hour slow', () => {
    expect(factsOf(all(70), 60)).toMatchObject({ slow: [{ from: 0, to: 0 }], around: null, quick: { from: 0, to: 0 } });
    expect(factsOf(all(20).map((v, h) => (h === 18 ? 30 : v)), 60)).toMatchObject({ slow: [], around: 18, namePeak: false });
  });
  it('a run past midnight is one run', () => {
    expect(factsOf(slowAt(22, 23, 0, 1), 60)!.slow).toEqual([{ from: 22, to: 2 }]);
  });
  it('the two longest of three runs, in the order of the clock', () => {
    expect(factsOf(slowAt(6, 7, 8, 11, 12, 17, 18, 19, 20), 60)!.slow).toEqual([{ from: 6, to: 9 }, { from: 17, to: 21 }]);
  });
  it('several single hours: only the slowest is named', () => {
    const h = slowAt(8, 18); h[18] = 80;
    expect(factsOf(h, 60)).toMatchObject({ slow: [], around: 18 });
  });
  it('an hour without a figure ends a run, and is never the quickest or slowest', () => {
    const h = [...WORK_JB]; h[11] = null; h[1] = null;
    expect(factsOf(h, 60)).toMatchObject({ slow: [{ from: 9, to: 11 }, { from: 17, to: 23 }], quickMin: 23, quick: { from: 2, to: 8 } });
  });
  it('says nothing from fewer than 12 hours', () => {
    expect(factsOf(WORK_JB.map((v, h) => (h < 11 ? v : null)), 60)).toBeNull();
    expect(factsOf(WORK_JB.map((v, h) => (h < 12 ? v : null)), 60)).not.toBeNull();
  });
  it('no hour is both quick and slow, whatever the hours', () => {
    const inside = (r: { from: number; to: number }, h: number) => (r.from === r.to ? true : r.from < r.to ? h >= r.from && h < r.to : h >= r.from || h < r.to);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 3000; n++) {
      const base = 15 + rnd() * 60, width = rnd() * 90, h: Hours = Array.from({ length: 24 }, (_, i) => Math.round(base + width * Math.max(0, Math.sin((i + n) / 3)) * rnd()));
      const f = factsOf(h, 60)!;
      const low = Math.min(...(h as number[])), top = Math.max(...(h as number[]));
      expect([h, f.around !== null ? h[f.around] === top : f.slow.some((x) => x.from === x.to || inside(x, f.peak)), h[f.peak] === top]).toEqual([h, true, true]);
      expect([h, h.some((v, i) => (f.quick.from === f.quick.to || inside(f.quick, i)) && v! <= low + 3)]).toEqual([h, true]);
      if (f.slow.some((x) => x.from === x.to) || f.quick.from === f.quick.to) continue;
      for (let i = 0; i < 24; i++) if (inside(f.quick, i)) { expect([h, i, f.slow.some((x) => inside(x, i))]).toEqual([h, i, false]); expect(h[i]!).toBeLessThan(Math.max(60, Math.min(...(h as number[])) * 1.4 + 1)); }
    }
  });
  const day = (base: number, at: Record<number, number | null>): Hours => all(base).map((v, h) => (h in at ? at[h] : v));
  it('the peak is never outside the hours it is named with', () => {
    // the longest slow run is not where the worst hour is: the worst hour is said, not the run
    expect(factsOf(day(25, { 8: 62, 9: 66, 10: 63, 11: 61, 18: 95 }), 60)).toMatchObject({ slow: [], around: 18, peak: 18, namePeak: false });
    expect(factsOf(day(25, { 7: 61, 8: 62, 9: 63, 13: 120, 17: 61, 18: 62, 19: 61 }), 60)).toMatchObject({ slow: [], around: 13 });
    // the run with the worst hour is the shortest of three: it is named, with the longest other one
    expect(factsOf(day(25, { 2: 61, 3: 62, 4: 61, 5: 61, 9: 61, 10: 61, 11: 61, 18: 70, 19: 90 }), 60)).toMatchObject({ slow: [{ from: 2, to: 6 }, { from: 18, to: 20 }], around: null, peak: 19 });
    // the same worst minutes twice, once alone: the one in the run counts
    expect(factsOf(day(25, { 6: 80, 17: 70, 18: 80, 19: 65 }), 60)).toMatchObject({ slow: [{ from: 17, to: 20 }], peak: 18, namePeak: true });
  });
  it('every known hour slow is slow all day, also with hours missing', () => {
    expect(factsOf(day(70, { 2: null, 3: null }), 60)).toMatchObject({ slow: [{ from: 0, to: 0 }], around: null, quick: { from: 0, to: 0 } });
    expect(factsOf(day(70, { 2: null, 3: null, 18: 110 }), 60)).toMatchObject({ slow: [{ from: 0, to: 0 }], peak: 18 });
  });
  it('the quick hours hold an hour about as quick as the quickest', () => {
    const walk: Hours = [null, 39, 40, 41, null, 40, 42, 58, null, 86, 82, 81, 74, null, 63, 55, 50, null, 44, 44, 48, 50, 53, 48]; // the first real figures, 1 January 2027
    expect(factsOf(walk, 60)).toMatchObject({ quick: { from: 1, to: 4 }, quickMin: 39, quickMax: 41 });
  });
  it('walking, where the hours are close together: quick is the lowest part, not everything under the limit', () => {
    const walk = WORK_SG.map((v) => Math.round(v! * 0.5 + 34));
    expect(factsOf(walk, 60)).toMatchObject({ slow: [{ from: 5, to: 15 }, { from: 16, to: 18 }], quick: { from: 20, to: 5 } });
  });
  it('less than 10 minutes between the quickest and the slowest hour: nothing stands out', () => {
    expect(factsOf(all(55).map((v, h) => (h > 16 && h < 20 ? 64 : v)), 60)).toMatchObject({ slow: [], quick: { from: 0, to: 0 } });
  });
  it('50 minutes by motorbike, 60 by anything else', () => {
    expect([limitOf('moto'), limitOf('car'), limitOf('bus'), limitOf('walk')]).toEqual([50, 60, 60, 60]);
  });
});

describe('compare: the two roads', () => {
  it('less than 5 minutes apart is about the same', () => {
    expect(compare(38, 39)).toEqual({ quicker: null, by: 1 });
    expect(compare(82, 69)).toEqual({ quicker: 'causeway', by: 13 });
    expect(compare(60, 65)).toEqual({ quicker: 'second_link', by: 5 });
    expect(compare(60, 64)).toEqual({ quicker: null, by: 4 });
  });
});

describe('readGuides: the hourly file, or nothing', () => {
  it('takes a good one as it is', () => expect(readGuides(JSON.parse(JSON.stringify(SAMPLE)))).toEqual(SAMPLE));
  it('refuses anything else', () => {
    for (const bad of [null, undefined, 'x', 7, [], {}, { ...SAMPLE, at: 'now' }, { ...SAMPLE, from: '24 Dec' }, { ...SAMPLE, usual: null }]) expect(readGuides(bad)).toBeNull();
  });
  it('a list of the wrong length is left out, the rest stays', () => {
    const g = readGuides({ ...SAMPLE, usual: { ...SAMPLE.usual, causeway_sg_to_jb: { car: { work: WORK_JB.slice(1), off: OFF_JB }, moto: SAMPLE.usual.causeway_sg_to_jb!.moto } } })!;
    expect(g.usual.causeway_sg_to_jb).toEqual({ moto: SAMPLE.usual.causeway_sg_to_jb!.moto });
  });
  it('odd minutes are left out one by one', () => {
    const work: unknown[] = [...WORK_JB]; work[0] = 0; work[1] = -3; work[2] = 601; work[3] = '40'; work[4] = 22.4;
    const g = readGuides({ ...SAMPLE, now: { causeway_sg_to_jb: { car: 0, moto: 27.6, bus: null }, elsewhere: { car: 9 } }, usual: { causeway_sg_to_jb: { car: { work, off: OFF_JB } } } })!;
    expect(g.now).toEqual({ causeway_sg_to_jb: { moto: 28 } });
    expect(g.usual.causeway_sg_to_jb!.car!.work.slice(0, 6)).toEqual([null, null, null, null, 22, 23]);
  });
});
