import { describe, expect, it } from 'vitest';
import type { Lang } from '../lib/i18n';
import { GUIDE_LANGS, GUIDES, guideAt, guidePath } from './pages';
import { WORDS } from './words';

const LANGS: Lang[] = ['en', 'ms', 'zh', 'ta'];
/** letters as a reader sees them: a Tamil letter with its signs is one */
const letters = (s: string, l: Lang) => [...new Intl.Segmenter(l).segment(s)].length;
const texts = (x: unknown): string[] => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(texts) : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);

describe('the addresses', () => {
  it('seven pages in four languages, English without a prefix', () => {
    expect(guidePath('drive', 'en')).toBe('/drive/');
    expect(guidePath('second-link', 'zh')).toBe('/zh/second-link/');
    for (const l of LANGS) for (const id of GUIDES) expect(guideAt(guidePath(id, l))).toEqual({ id, lang: l });
  });
  it('anything else is not a guide', () => {
    for (const p of ['/', '/drive', '/en/drive/', '/ms/', '/ms/nothing/', '/drive/x/', '/DRIVE/', '/zh/zh/drive/', '/constructor/']) expect(guideAt(p)).toBeNull();
  });
  it('only English is switched on', () => expect(GUIDE_LANGS).toEqual(['en']));
});

describe('the words', () => {
  it('the English titles of the design note', () => {
    expect(GUIDES.map((id) => WORDS.en.pages[id].title)).toEqual([
      'Woodlands Checkpoint jam now: Causeway times both ways', 'Tuas Second Link now: crossing times both ways', 'Driving to JB: how long at Woodlands and Tuas',
      'Motorbike to JB: how long at Woodlands and Tuas', 'Walking to JB: how long it takes over the Causeway', 'Bus to JB: queue and crossing time at both checkpoints',
      'Best time to go to JB: every hour, weekday and weekend']);
  });
  for (const l of LANGS) {
    it(`${l}: titles and descriptions fit a search result, and no two pages say the same`, () => {
      const p = GUIDES.map((id) => WORDS[l].pages[id]);
      for (const k of ['title', 'desc', 'h1'] as const) expect(new Set(p.map((x) => x[k])).size).toBe(7);
      for (const x of p) {
        expect([x.title, letters(x.title, l) <= 60]).toEqual([x.title, true]);
        const n = letters(x.desc, l), [lo, hi] = l === 'zh' ? [40, 100] : [70, 160];
        expect([x.desc, n, n >= lo && n <= hi]).toEqual([x.desc, n, true]);
        expect(x.qs.length).toBeGreaterThanOrEqual(3);
      }
    });
    it(`${l}: the name is written crosslah! everywhere, and nothing is empty`, () => {
      const out = [...texts(WORDS[l].common), ...GUIDES.flatMap((id) => texts(WORDS[l].pages[id]))];
      for (const s of out) { expect(s.trim()).not.toBe(''); expect(s).not.toMatch(/crosslah(?!!)|Crosslah|CROSSLAH/); expect(s).not.toContain('undefined'); }
    });
    it(`${l}: motorbike, bus and walking pages say their times are not measured`, () => {
      const no = { en: /^No[,.]/, ms: /^Tidak[,.]/, zh: /^不是[，。]/, ta: /^இல்லை[,.]/ }[l];
      for (const id of ['drive', 'motorbike', 'bus', 'walk'] as const) expect([id, WORDS[l].pages[id].qs.some((q) => no.test(q.a))]).toEqual([id, true]);
    });
  }
});
