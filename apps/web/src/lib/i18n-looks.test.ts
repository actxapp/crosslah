import { describe, expect, it } from 'vitest';
import { LOOK_WORDS, type LookWords } from './i18n-looks';
import { LOOK_IDS, TAB_PREFS } from './looks';

const flat = (w: LookWords): Record<string, string> => Object.fromEntries(Object.entries(w).flatMap(([k, v]): [string, string][] =>
  typeof v === 'string' ? [[k, v]] : typeof v === 'function' ? [[k, (v as (a: string, b: number) => string)('X', 9)]] : Object.entries(v).map(([a, b]) => [`${k}.${a}`, b as string])));

describe('words for the looks', () => {
  const langs = Object.keys(LOOK_WORDS) as (keyof typeof LOOK_WORDS)[];
  it('the same words in four languages, none empty', () => {
    expect(langs).toEqual(['en', 'ms', 'zh', 'ta']);
    const keys = Object.keys(flat(LOOK_WORDS.en)).sort();
    for (const l of langs) {
      const f = flat(LOOK_WORDS[l]);
      expect(Object.keys(f).sort(), l).toEqual(keys);
      for (const [k, v] of Object.entries(f)) expect(v.trim(), `${l} ${k}`).not.toBe('');
    }
  });
  it('every look and tab style has a name', () => {
    for (const l of langs) {
      expect(Object.keys(LOOK_WORDS[l].looks).sort()).toEqual([...LOOK_IDS].sort());
      expect(Object.keys(LOOK_WORDS[l].tabs).sort()).toEqual([...TAB_PREFS].sort());
    }
  });
  it('the line on top of Now says which crossing and how many minutes', () => { for (const l of langs) { const s = LOOK_WORDS[l].saves('X', 9); expect(s).toContain('X'); expect(s).toContain('9'); } });
  it('the name is crosslah!', () => { for (const l of langs) expect(LOOK_WORDS[l].noteSay).toContain('crosslah!'); });
});
