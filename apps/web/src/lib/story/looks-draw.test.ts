import { describe, expect, it } from 'vitest';
import { DICTS, type Lang } from '../i18n';
import type { Level } from '../levels';
import { storyModel, STORY_WORDS, type StoryCell, type StoryInput } from '../storycard';
import type { FestId } from '../festive';
import { drawLook } from './looks-draw';
import { LOOKS, type LookId } from './looks';
import { fakeCtx, texts } from './fake-ctx';
import { MIN_PX, SAFE_BOTTOM, SAFE_TOP, W } from './paint';

const c = (m: number, level: Level, lo: number | null = null, hi: number | null = null): StoryCell => ({ m, lo, hi, level });
export const busy: StoryInput = {
  now: Date.parse('2026-12-19T10:40:00Z'), lang: 'en', gauge: { ratio: 2.9, level: 4 },
  cells: {
    sg_to_jb: { causeway: { car: c(95, 4, 85, 120), moto: c(70, 4), bus: c(80, 3) }, second_link: { car: c(45, 3, 40, 56), moto: c(35, 3), bus: c(60, 3) } },
    jb_to_sg: { causeway: { car: c(30, 3, 26, 38), moto: c(22, 1), bus: c(35, 3) }, second_link: { car: c(20, 1, 18, 24), moto: c(16, 1), bus: c(30, 1) } },
  },
};
const FESTS: FestId[] = ['cny', 'raya', 'deepavali', 'christmas', 'newyear', 'sg_national', 'merdeka'];
const cases: [LookId, FestId | null][] = [...LOOKS.map((l) => [l, null] as [LookId, null]), ...FESTS.map((f) => ['festive', f] as [LookId, FestId])];

function paint(look: LookId, fest: FestId | null, lang: Lang = 'en', long = false) {
  const t = DICTS[lang];
  let s = storyModel({ ...busy, lang }, t)!;
  if (long) {
    const L = (x: string) => `${x} `.repeat(10).trim();
    const w = STORY_WORDS[lang];
    s = { ...s, head: L(s.head), line: L(s.line), day: L(s.day), dayShort: L(s.dayShort),
      words: { ...w, tag: L(w.tag), tagShort: L(w.tagShort), flapHead: L(w.flapHead), fastJb: L(w.fastJb), fastSg: L(w.fastSg), carJb: L(w.carJb), carSg: L(w.carSg), stampNote: L(w.stampNote), stampHead: L(w.stampHead), intoJb: L(w.intoJb), intoSg: L(w.intoSg), motoAny: L(w.motoAny), busAny: L(w.busAny), greet: Object.fromEntries(Object.entries(w.greet).map(([k, v]) => [k, L(v)])) as typeof w.greet },
      dirs: s.dirs.map((d) => ({ ...d, name: L(d.name), rows: d.rows.map((r) => ({ ...r, name: L(r.name), word: L(r.word) })) })),
      cars: s.cars.map((x) => ({ ...x, name: L(x.name), word: L(x.word) })) };
  }
  const { ctx, calls } = fakeCtx();
  drawLook(ctx, s, look, t, fest);
  return { s, painted: texts(calls) };
}

describe('drawLook', () => {
  for (const [look, fest] of cases) {
    const name = fest ? `festive ${fest}` : look;
    it(`${name}: the clock, the address and every car time`, () => {
      const { s, painted } = paint(look, fest);
      const all = painted.map((p) => p.text).join(' ');
      expect(all, name).toContain('crosslah.app');
      expect(all.replace(/\s/g, ''), name).toContain((look === 'flap' ? s.clock24 : s.clock).replace(/\s/g, ''));
      for (const car of s.cars) expect(all.replace(/\s/g, ''), name).toContain(String(car.m));
    });
    for (const lang of ['en', 'ms', 'zh', 'ta'] as Lang[]) {
      it(`${name} (${lang}, long words): every word inside the safe area, none under 36 px`, () => {
        for (const p of paint(look, fest, lang, true).painted) {
          expect(p.px, p.text).toBeGreaterThanOrEqual(MIN_PX);
          expect(p.left, p.text).toBeGreaterThanOrEqual(64 - 0.5);
          expect(p.right, p.text).toBeLessThanOrEqual(W - 64 + 0.5);
          expect(p.top, p.text).toBeGreaterThanOrEqual(SAFE_TOP - 0.5);
          expect(p.bottom, p.text).toBeLessThanOrEqual(SAFE_BOTTOM + 0.5);
        }
      });
    }
  }
  it('Passport says it is not an official record', () => {
    expect(paint('stamp', null).painted.map((p) => p.text).join(' ')).toContain('not an official record');
  });
  it('festive says the greeting of its festival', () => {
    expect(paint('festive', 'christmas').painted.map((p) => p.text)).toContain('Merry Christmas!');
    expect(paint('festive', 'merdeka', 'ms').painted.map((p) => p.text)).toContain('Selamat Hari Merdeka!');
  });
  it('Departures shows the car minutes as one tile per digit', () => {
    const ps = paint('flap', null).painted.map((p) => p.text);
    expect(ps).toContain('9'); expect(ps).toContain('5');
    expect(ps).not.toContain('95');
  });
});

describe('a queue that goes on past the road we can see (v2.2.0)', () => {
  const open = (m: number): StoryCell => ({ ...c(m, 5, m - 20, m + 14)!, open: true });
  const full: StoryInput = { ...busy, gauge: { ratio: 5, level: 5 }, cells: {
    sg_to_jb: { causeway: { car: open(118), moto: open(92), bus: c(86, 4) }, second_link: { car: open(127), moto: open(88), bus: c(60, 3) } },
    jb_to_sg: { causeway: { car: open(97), moto: open(70), bus: c(70, 4) }, second_link: { car: c(49, 3), moto: c(35, 3), bus: c(36, 3) } },
  } };
  const draw = (look: LookId, fest: FestId | null, lang: Lang) => {
    const { ctx, calls } = fakeCtx(), t = DICTS[lang], s = storyModel({ ...full, lang }, t)!;
    drawLook(ctx, s, look, t, fest);
    return { s, t, painted: texts(calls).map((p) => p.text) };
  };
  for (const [look, fest] of cases) {
    const name = fest ? `festive ${fest}` : look;
    it(`${name}: every open car time has its plus, the other none`, () => {
      const all = draw(look, fest, 'en').painted.join('').replace(/\s/g, '');
      for (const m of ['118+', '127+', '97+']) expect(all, name).toContain(m);
      expect(all, name).not.toContain('49+');
    });
  }
  for (const lang of ['en', 'ms', 'zh', 'ta'] as Lang[]) {
    it(`Big (${lang}): "118+" keeps its minute word beside it`, () => {
      const { t, painted } = draw('big', null, lang);
      const i = painted.indexOf('118+');
      expect(i).toBeGreaterThanOrEqual(0);
      expect(painted[i + 1]).toBe(t.min);
    });
    it(`Big (${lang}): a time that may be more is not called the fastest, a known one is`, () => {
      const { s, painted } = draw('big', null, lang), w = s.words;
      expect(painted).toContain(w.carJb); expect(painted).not.toContain(w.fastJb); // 118+ or 127+: who knows
      expect(painted.some((p) => p.startsWith(w.fastSg.slice(0, 20)))).toBe(true); // 49, and the other is 97 or more (the crossing behind it may be cut)
    });
    it(`Strait (${lang}): the words at the top are not cut`, () => {
      const { s, painted } = draw('strait', null, lang);
      expect(painted).toContain(s.head);
    });
  }
});

describe('storyModel for the looks', () => {
  const s = storyModel(busy, DICTS.en)!;
  it('the fastest car trip each way', () => {
    expect(s.fast.sg_to_jb).toMatchObject({ crossing: 'Second Link', m: 45, word: 'Busy' });
    expect(s.fast.jb_to_sg).toMatchObject({ crossing: 'Second Link', m: 20 });
  });
  it('motorbike and bus from lowest to highest of the four trips', () => {
    expect(s.ranges).toEqual({ moto: [16, 70], bus: [30, 80] });
  });
  it('the four car times, Causeway first, into JB first', () => {
    expect(s.cars.map((x) => [x.c, x.d, x.m])).toEqual([['causeway', 'sg_to_jb', 95], ['causeway', 'jb_to_sg', 30], ['second_link', 'sg_to_jb', 45], ['second_link', 'jb_to_sg', 20]]);
  });
  it('a 24-hour clock and a short day for the small headers', () => {
    expect(s.clock24).toBe('18:40');
    expect(s.dayShort).toContain('19 Dec');
  });
});

describe('the minute word follows the language (review v1.6.8)', () => {
  for (const lang of ['zh', 'ta'] as Lang[]) {
    for (const look of LOOKS) {
      it(`${lang} ${look}: no English "min" on the card`, () => {
        const { painted } = paint(look, null, lang);
        expect(painted.filter((p) => /(^|\s)min$/.test(p.text.trim())).map((p) => p.text)).toEqual([]);
      });
    }
  }
});
