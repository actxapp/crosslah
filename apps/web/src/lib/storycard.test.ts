import { GAPS } from './gauge';
import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
import type { Level } from './levels';
import { cardFits, drawStory, shareOrSave, STORY_WORDS, storyFileName, storyModel, storyPalette, type StoryCell, type StoryInput } from './storycard';

const en = DICTS.en;
const c = (m: number, level: Level, lo: number | null = null, hi: number | null = null): StoryCell => ({ m, lo, hi, level });
// the busy evening on the design canvas: Saturday 19 Dec 2026, 6:40 pm in Singapore
const busy: StoryInput = {
  now: Date.parse('2026-12-19T10:40:00Z'), lang: 'en', gauge: { ratio: 2.9, level: 4 },
  cells: {
    sg_to_jb: {
      causeway: { car: c(95, 4, 85, 120), moto: c(70, 4, 62, 90), bus: c(80, 3) },
      second_link: { car: c(45, 3, 40, 56), moto: c(35, 3, 31, 44), bus: c(60, 3) },
    },
    jb_to_sg: {
      causeway: { car: c(30, 3, 26, 38), moto: c(22, 1, 20, 27), bus: c(35, 3) },
      second_link: { car: c(20, 1, 18, 24), moto: c(16, 1, 14, 19), bus: c(30, 1) },
    },
  },
};
const all = (f: (x: StoryCell) => StoryCell): StoryInput['cells'] => {
  const out = JSON.parse(JSON.stringify(busy.cells)) as StoryInput['cells'];
  for (const d of Object.values(out)) for (const r of Object.values(d)) for (const k of ['car', 'moto', 'bus'] as const) r[k] = f(r[k]);
  return out;
};

describe('storyModel', () => {
  it('heads with the gauge level and names the slowest trip with its worst case', () => {
    const s = storyModel(busy, en)!;
    expect(s.level).toBe(4);
    expect(s.head).toBe('Jammed right now');
    expect(s.line).toBe('Causeway into JB by car: about 95 min, could be up to 120 if it gets worse');
    expect(s.day).toContain('19 Dec');
    expect(s.day).toContain('Sat'); // 19 Dec 2026 is a Saturday
    expect(s.clock).toContain('6:40');
    expect(s.deg).toBeGreaterThan(GAPS[2]); // on the fourth arc, Jammed
    expect(s.deg).toBeLessThan(GAPS[3]);
  });
  it('rows take their busiest cell, and bus has no range', () => {
    const s = storyModel(busy, en)!;
    expect(s.dirs.map((d) => d.name)).toEqual(['Singapore → JB', 'JB → Singapore']);
    const row = s.dirs[0].rows[0];
    expect(row.name).toBe('Causeway');
    expect(row.word).toBe('Jammed');
    expect(s.dirs[1].rows[1].word).toBe('Quiet');
    expect(row.cells[2]).toEqual({ m: 80, lo: null, hi: null, level: 3 });
  });
  it('very jammed heads the card, and a row takes its busiest of levels 2 and 4', () => {
    const s = storyModel({ ...busy, gauge: { ratio: 3.8, level: 5 } }, en)!;
    expect(s.head).toBe('Very jammed right now');
    const cells = all((x) => x);
    cells.sg_to_jb.second_link = { car: c(30, 2), moto: c(40, 4), bus: null };
    const row = storyModel({ ...busy, cells }, en)!.dirs[0].rows[1];
    expect([row.level, row.word]).toEqual([4, 'Jammed']);
    for (const th of ['light', 'dark'] as const) expect(storyPalette(th).L).toHaveLength(6);
  });
  it('quiet board says the slowest, with no worst case', () => {
    const s = storyModel({ ...busy, gauge: { ratio: 1.1, level: 1 }, cells: all((x) => x && { ...x, level: 1 }) }, en)!;
    expect(s.head).toBe('Quiet right now');
    expect(s.line).toBe('Slowest: Causeway into JB by car, about 95 min');
  });
  it('no gauge or no numbers: no card', () => {
    expect(storyModel({ ...busy, gauge: null }, en)).toBeNull();
    expect(storyModel({ ...busy, cells: all(() => null) }, en)).toBeNull();
  });
  it('missing cells stay empty, not zero', () => {
    const cells = all((x) => x);
    cells.jb_to_sg.second_link.bus = null;
    expect(storyModel({ ...busy, cells }, en)!.dirs[1].rows[1].cells[2]).toBeNull();
  });
  it('speaks the app language', () => {
    const s = storyModel({ ...busy, lang: 'ms' }, DICTS.ms)!;
    expect(s.head).toBe(STORY_WORDS.ms.storyNow[4]);
    expect(s.dirs[0].name).toBe(DICTS.ms.sg_to_jb);
  });
});

describe('storyFileName', () => {
  it('is the Singapore date and time', () => {
    expect(storyFileName(Date.parse('2026-12-19T10:40:00Z'))).toBe('crosslah-2026-12-19-1840.png');
    expect(storyFileName(Date.parse('2026-12-19T16:05:00Z'))).toBe('crosslah-2026-12-20-0005.png');
  });
});

// a canvas stand-in that records what is painted; text is half its font size wide per character
type Call = [string, unknown[], { font: string; align: string }];
function fakeCtx() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { font: '10px x', textAlign: 'left' };
  const px = (f: string) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 10);
  const ctx = new Proxy(state, {
    get(tg, p: string) {
      if (p in tg) return tg[p];
      if (p === 'measureText') return (s: string) => ({ width: s.length * px(String(tg.font)) * 0.5 });
      return (...a: unknown[]) => { calls.push([p, a, { font: String(tg.font), align: String(tg.textAlign) }]); };
    },
    set(tg, p: string, v) { tg[p] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}
(globalThis as { Path2D?: unknown }).Path2D ??= class { constructor(public d?: string) {} };

describe('drawStory', () => {
  const s = storyModel(busy, en)!;
  const texts = (calls: Call[]) => calls.filter((c) => c[0] === 'fillText');
  it('paints the time, the headline, the wordmark and every minute value', () => {
    const { ctx, calls } = fakeCtx();
    drawStory(ctx, s, 'dark', en);
    const painted = texts(calls).map((c) => c[1][0]);
    for (const w of [s.clock, s.day, s.head, 'cr', 'sslah!', '95', '85–120', '30', 'crosslah.app', STORY_WORDS.en.storyAsk]) expect(painted).toContain(w);
  });
  it('keeps every line inside the card, however long', () => {
    const { ctx, calls } = fakeCtx();
    drawStory(ctx, { ...s, line: 'Causeway into JB by motorbike '.repeat(10), head: 'Sesak sekarang '.repeat(6) }, 'light', en);
    const px = (f: string) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 10);
    for (const [, [text, x], st] of texts(calls)) {
      const w = String(text).length * px(st.font) * 0.5;
      const left = st.align === 'center' ? Number(x) - w / 2 : st.align === 'right' ? Number(x) - w : Number(x);
      expect(left, String(text)).toBeGreaterThanOrEqual(64 - 0.5);
      expect(left + w, String(text)).toBeLessThanOrEqual(1080 - 64 + 0.5);
    }
  });
});

describe('shareOrSave', () => {
  const file = { name: 'crosslah.png' } as unknown as File;
  const saver = () => { const got: File[] = []; return { got, save: (f: File) => { got.push(f); } }; };

  it('shares the file when the phone can', async () => {
    const calls: ShareData[] = [];
    const nav = { canShare: () => true, share: async (d: ShareData) => { calls.push(d); } };
    const s = saver();
    expect(await shareOrSave(file, { nav, save: s.save })).toBe('shared');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ files: [file] });
    expect(s.got).toHaveLength(0);
  });
  it('asks the phone about exactly what it will share', async () => {
    const asked: ShareData[] = [], shared: ShareData[] = [];
    const nav = { canShare: (d: ShareData) => { asked.push(d); return true; }, share: async (d: ShareData) => { shared.push(d); } };
    await shareOrSave(file, { nav, save: () => {} });
    expect(asked).toEqual(shared);
  });
  it('saves when files cannot be shared', async () => {
    const s1 = saver(), s2 = saver(), s3 = saver();
    expect(await shareOrSave(file, { nav: { canShare: () => false, share: async () => {} }, save: s1.save })).toBe('saved');
    expect(await shareOrSave(file, { nav: { share: async () => {} } as unknown as Navigator, save: s2.save })).toBe('saved');
    expect(await shareOrSave(file, { nav: null, save: s3.save })).toBe('saved');
    expect([s1.got.length, s2.got.length, s3.got.length]).toEqual([1, 1, 1]);
  });
  it('does nothing when the share sheet is closed', async () => {
    const s = saver();
    const nav = { canShare: () => true, share: async () => { throw new DOMException('', 'AbortError'); } };
    expect(await shareOrSave(file, { nav, save: s.save })).toBe('cancelled');
    expect(s.got).toHaveLength(0);
  });
  it('saves when sharing fails for another reason', async () => {
    const s = saver();
    const nav = { canShare: () => true, share: async () => { throw new DOMException('', 'NotAllowedError'); } };
    expect(await shareOrSave(file, { nav, save: s.save })).toBe('saved');
    expect(s.got).toHaveLength(1);
  });
});

describe('cardFits', () => {
  it('uses a made card only in the language and theme it was made in', () => {
    const card = { file: {} as File, lang: 'ms' as const, theme: 'dark' as const };
    expect(cardFits(card, 'ms', 'dark')).toBe(true);
    expect(cardFits(card, 'en', 'dark')).toBe(false);
    expect(cardFits(card, 'ms', 'light')).toBe(false);
    expect(cardFits(null, 'ms', 'dark')).toBe(false);
  });
});
