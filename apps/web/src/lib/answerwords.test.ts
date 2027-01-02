import { describe, expect, it } from 'vitest';
import { ANSWER_WORDS, sentence } from './answerwords';
import type { Level } from './levels';

const names = { causeway: 'Causeway', second_link: 'Second Link' };
const say = (level: number, m: number | null, other: number | null, saves: 'causeway' | 'second_link' | null = null, lang: 'en' | 'ms' | 'zh' | 'ta' = 'en') => sentence(lang, names, { c: 'causeway', m, level: level as Level }, other, saves);

describe('the one sentence on top of Answer', () => {
  it('says how it is, then which way', () => {
    expect(say(3, 38, 53, 'causeway')).toBe('Jam a bit. Take the Causeway.');
    expect(say(4, 53, 38, 'second_link')).toBe('Jammed. Take the Second Link.');
    expect(say(1, 22, 30)).toBe('No jam.'); // a gap the published data does not back is not turned into advice
  });
  it('every level has its own words', () => {
    expect([1, 2, 3, 4, 5].map((l) => say(l, 40, 60))).toEqual(['No jam.', 'Normal traffic.', 'Jam a bit.', 'Jammed.', 'Very jammed.']);
  });
  it('within 3 minutes both are about the same', () => { expect(say(2, 36, 38)).toBe('Normal traffic. Both are about the same.'); });
  it('a time that may be more is never "about the same" (v2.2.0)', () => { expect(sentence('en', names, { c: 'causeway', m: 60, level: 4, open: true }, 62, null)).toBe('Jammed.'); });
  it('no time: says so, and gives no advice', () => { expect(say(0, null, 30, 'second_link')).toBe('No time yet.'); });
  it('a time with no level yet: no word about the jam', () => {
    expect(say(0, 36, 50, 'causeway')).toBe('Take the Causeway.');
    expect(say(0, 36, null)).toBe('Causeway.'); // one way only (walking), or the other time not in yet
  });
  it('in four languages, each with all its words', () => {
    for (const l of ['en', 'ms', 'zh', 'ta'] as const) {
      const w = ANSWER_WORDS[l];
      expect(new Set(w.lead).size).toBe(6);
      for (const x of [...w.lead, w.same, w.others, ...Object.values(w.take), ...Object.values(w.minBy), ...Object.values(w.titles), w.ask('5:02'), w.slower(9), w.quicker(9)]) expect(x.trim().length).toBeGreaterThan(1);
      expect(w.slower(9)).toContain('9'); expect(w.ask('5:02')).toContain('5:02');
      expect(say(3, 38, 53, 'causeway', l)).toContain(w.take.causeway);
    }
    expect(say(3, 38, 53, 'causeway', 'zh')).not.toContain(' ');
  });
});
