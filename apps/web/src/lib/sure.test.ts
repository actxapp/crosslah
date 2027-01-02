import { describe, expect, it } from 'vitest';
import { rangeOf } from './drive';
import { bayWait, CONF_OF, crowdOf, leadsWithRange, modeRange, queueRange, spreadOf, SURE_CONF } from './sure';
import type { Leg, ZoneLive } from './types';

const A: ZoneLive = [8, 2, 10, 16, 0, 6, 8, 20, 4, 9];
const B: ZoneLive = [null, 2, 5, 9, 0, 3, 4, 11, 2, 6];

describe('spreadOf', () => {
  it('gives nothing for an older server that sends only five entries per zone', () => {
    expect(spreadOf({ a: [8, 2, 10, 16, 0] }, ['a'])).toBeNull();
  });
  it('gives nothing while a zone has under 5 people (the server nulls its spread)', () => {
    expect(spreadOf({ a: [8, 2, null, null, 0, null, null, null, null, null] }, ['a'])).toBeNull();
  });
  it('gives nothing when one of the trip zones is missing', () => {
    expect(spreadOf({ a: A }, ['a', 'b'])).toBeNull();
    expect(spreadOf(undefined, ['a'])).toBeNull();
    expect(spreadOf({ a: A }, [])).toBeNull();
  });
  it('adds the trip zones up, taking the fewest windows and crossers (not the people there now)', () => {
    expect(spreadOf({ a: A, b: B }, ['a', 'b'])).toEqual({ lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 2, n: 6 });
  });
});

describe('queueRange', () => {
  const s = { lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 2, n: 6 };
  it('is wider when people mostly left together', () => {
    expect(queueRange(s)).toEqual({ lo: 9, hi: 31, together: true });
  });
  it('is the middle three fifths when they left at different times', () => {
    expect(queueRange({ ...s, windows: 3 })).toEqual({ lo: 12, hi: 25, together: false });
  });
});

describe('modeRange', () => {
  it('ranges the checkpoint part and the rest on confidence when nobody shared', () => {
    const r = rangeOf(19, 1), q = rangeOf(22, 1);
    expect(modeRange(41, { conf: 1, ckpt: 22, spread: null, waitMax: null })).toEqual([r[0] + q[0], r[1] + q[1]]);
  });
  it('uses the shared spread for the checkpoint part', () => {
    const r = rangeOf(19, 0.5);
    const s = { lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 3, n: 6 };
    expect(modeRange(41, { conf: 0.5, ckpt: 22, spread: s, waitMax: null })).toEqual([r[0] + 12, r[1] + 25]);
  });
  it('adds the wait for a bus, from none to the gap between buses', () => {
    const base = modeRange(41, { conf: 1, ckpt: 22, spread: null, waitMax: null });
    expect(modeRange(41, { conf: 1, ckpt: 22, spread: null, waitMax: 10 })).toEqual([base[0], base[1] + 10]);
  });
  it('ranges the whole time when there is no checkpoint part', () => {
    expect(modeRange(30, { conf: 0.6, ckpt: null, spread: null, waitMax: null })).toEqual(rangeOf(30, 0.6));
  });
});

describe('leadsWithRange', () => {
  const s = { lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 2, n: 6 };
  it('leads with the range when unsure', () => expect(leadsWithRange({ conf: 0.44, spread: null })).toBe(true));
  it('leads with one number when sure', () => expect(leadsWithRange({ conf: 0.9, spread: null })).toBe(false));
  it('leads with the range when the sharers left together', () => expect(leadsWithRange({ conf: 0.9, spread: s })).toBe(true));
  it('leads with one number when the sharers left at different times', () => expect(leadsWithRange({ conf: 0.2, spread: { ...s, windows: 3 } })).toBe(false));
  it('treats SURE_CONF itself as sure', () => expect(leadsWithRange({ conf: SURE_CONF, spread: null })).toBe(false));
});

describe('CONF_OF', () => {
  it('maps the journey confidence letters', () => expect(CONF_OF).toEqual({ h: 0.9, m: 0.6, l: 0.3 }));
});

describe('crowdOf', () => {
  it('says how many crossed and whether together', () => {
    expect(crowdOf({ lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 2, n: 6 })).toEqual({ n: 6, together: true });
    expect(crowdOf(null)).toBeNull();
  });
});

describe('bayWait', () => {
  const wait = (peak: number, off: number) => ({ t: 'wait', z: 'w', route: 'CW1', q: null, hw: { peak, off, peak_only: false } }) as Leg;
  const ciq = { t: 'ciq', z: 'sg_bwc' } as unknown as Leg;
  const ride = { t: 'ride' } as unknown as Leg;
  const legs = [wait(5, 10), ciq, wait(8, 15), ride, ciq];
  // Thu 24 Dec 2026, 18:00 and 13:00 SGT
  const peak = Date.parse('2026-12-24T18:00:00+08:00'), off = Date.parse('2026-12-24T13:00:00+08:00');
  it('takes the wait at the bay after the first checkpoint, with the peak gap at peak', () => {
    expect(bayWait(legs, [3, 10, 4, 6, 9], peak)).toEqual({ expected: 4, gap: 8 });
  });
  it('takes the off-peak gap outside the peaks and at weekends', () => {
    expect(bayWait(legs, [3, 10, 4, 6, 9], off)).toEqual({ expected: 4, gap: 15 });
    expect(bayWait(legs, [3, 10, 4, 6, 9], Date.parse('2026-12-26T18:00:00+08:00'))).toEqual({ expected: 4, gap: 15 });
  });
  it('a public holiday on a weekday runs like a Sunday: the off-peak gap (Christmas 2026 is a Friday)', () => {
    expect(bayWait(legs, [3, 10, 4, 6, 9], Date.parse('2026-12-25T18:00:00+08:00'))).toEqual({ expected: 4, gap: 15 });
  });
  it('gives nothing when there is no bay wait after a checkpoint', () => {
    expect(bayWait([wait(5, 10), ciq, ride], [3, 10, 6], peak)).toBeNull();
  });
});

describe('modeRange always holds the number it ranges (review fix)', () => {
  it('a crowd spread far below the model still brackets m', () => {
    const s = { lo10: 10, lo20: 12, p50: 18, hi80: 25, hi90: 30, windows: 5, n: 6 };
    const [lo, hi] = modeRange(58, { conf: 0.5, ckpt: 38, spread: s, waitMax: null });
    expect(lo).toBeLessThanOrEqual(58);
    expect(hi).toBeGreaterThanOrEqual(58);
  });
  it('a bus wait over one gap still brackets m', () => {
    const [lo, hi] = modeRange(50 - 30, { conf: 0.9, ckpt: 15, spread: null, waitMax: 15 }, 50);
    expect(lo).toBeLessThanOrEqual(50);
    expect(hi).toBeGreaterThanOrEqual(50);
  });
});

describe('how far the sources are apart (v2.2.0)', () => {
  const s = { lo10: 9, lo20: 12, p50: 15, hi80: 25, hi90: 31, windows: 3, n: 6 };
  it('goes into the range of the whole trip, once', () => {
    expect(modeRange(50, { conf: 0.9, ckpt: 30, spread: null, waitMax: null, apart: [10, 20] })).toEqual(rangeOf(50, 0.9, [10, 20]));
  });
  it('shared times say it better than the sources do', () => {
    const o = { conf: 0.9, ckpt: 22, spread: s, waitMax: null };
    expect(modeRange(41, { ...o, apart: [30, 30] })).toEqual(modeRange(41, o));
  });
  it('a range of 60% of the time or more leads the card, unless people were timed', () => {
    expect(leadsWithRange({ conf: 0.9, spread: null, width: 0.6 })).toBe(true);
    expect(leadsWithRange({ conf: 0.9, spread: null, width: 0.59 })).toBe(false);
    expect(leadsWithRange({ conf: 0.9, spread: s, width: 0.9 })).toBe(false);
  });
});
