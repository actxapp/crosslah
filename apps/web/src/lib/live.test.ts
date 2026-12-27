import { describe, expect, it } from 'vitest';
import { confText, isLive, liveAge } from './live';
import { DICTS } from './i18n';
import { HOW } from './i18n-how';

const NOW = Date.parse('2026-12-16T08:00:00Z');
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

describe('liveAge', () => {
  it('is live with seconds under a minute', () => {
    expect(liveAge(ago(40), NOW)).toEqual({ live: true, s: 40, m: 0 });
  });
  it('is live with minutes up to 10 minutes', () => {
    expect(liveAge(ago(4 * 60 + 10), NOW)).toEqual({ live: true, s: 250, m: 4 });
  });
  it('is no longer live after 10 minutes', () => {
    expect(liveAge(ago(11 * 60), NOW)).toEqual({ live: false, s: 660, m: 11 });
  });
  it('treats a missing or future time safely', () => {
    expect(liveAge(null, NOW)).toBeNull();
    expect(liveAge('not a date', NOW)).toBeNull();
    expect(liveAge(ago(-30), NOW)).toEqual({ live: true, s: 0, m: 0 });
  });
});

describe('isLive', () => {
  it('needs a live reading: holiday and rain alone are not one', () => {
    expect(isLive([])).toBe(false);
    expect(isLive(['holiday'])).toBe(false);
    expect(isLive(['rain', 'holiday'])).toBe(false);
    expect(isLive(['road'])).toBe(true);
    expect(isLive(['holiday', 'crowd'])).toBe(true);
  });
});

describe('confText', () => {
  const en = DICTS.en;
  it('says Estimate instead of "0 reports" when nobody has reported', () => {
    expect(confText([30, 'l', 0, [10, 20], 'he', { t: 'none' } as never], en)).toBe('Low confidence · Estimate · usual for this hour, typical-week estimate');
  });
  it('counts reports when there are some', () => {
    expect(confText([30, 'h', 4, [10, 20], 'll', { t: 'none' } as never], en)).toBe('High confidence · 4 reports · live reports');
  });
});

describe('shownLive (v1.6.6): the road readings shape the time but are never listed by name', async () => {
  const { shownLive, isLive } = await import('./live');
  const { DICTS } = await import('./i18n');
  const { estimateDrive } = await import('./drive');
  it('drops "flow" and keeps the rest in order', () => {
    expect(shownLive(['road', 'flow', 'cams'])).toEqual(['road', 'cams']);
  });
  it('every source a drive estimate lists for visitors has its words in every language', () => {
    const e = estimateDrive({ crossing: 'second_link', direction: 'sg_to_jb', mode: 'car', F: 1, roadNow: 30, slowKmLocal: 1, jbKmh: null, bridge: null, flow: { jb: 2 }, cams: { sg: 2 }, crowd: 2, crowdN: 15 });
    expect(e.live).toContain('flow');
    expect(isLive(['flow'])).toBe(true); // still "Live": a reading of the road shaped the time
    for (const [lang, t] of Object.entries(DICTS)) for (const k of shownLive(e.live)) expect(t.liveSig[k], `${lang} ${k}`).toBeTruthy();
  });
  it('the How text no longer says shared numbers stay on LTA data alone', () => {
    for (const h of Object.values(HOW)) expect(h.sections[1]!.p.join(' ')).toContain('TomTom');
    expect(HOW.en.sections[1]!.p.join(' ')).toContain('the logo gauge and anything you share never use this reading');
  });
});
