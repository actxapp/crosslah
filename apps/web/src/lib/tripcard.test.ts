import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
import { drawTrip, tripModel } from './tripcard';
import { STORY_WORDS } from './storycard';
import type { Trip } from '../tracker/trip';

const en = DICTS.en;
const DEC20: Trip = {
  id: 'a', dir: 'jb_to_sg', crossing: 'causeway', start: Date.parse('2026-12-20T06:41:02Z'), end: Date.parse('2026-12-20T07:38:11Z'), total: 57, counted: false,
  stages: [{ kind: 'dep', zone: 'my_bsi_dep', min: 24 }, { kind: 'between', zone: null, min: 12 }, { kind: 'bridge', zone: 'causeway_jb_sg', min: 7 }, { kind: 'arr', zone: 'sg_woodlands_arr', min: 14 }],
};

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
const texts = (calls: Call[]) => calls.filter((c) => c[0] === 'fillText');

describe('tripModel', () => {
  it('a crossing from the bridge says so, exact or estimated', () => {
    const b: Trip = { ...DEC20, from: 'bridge', total: 21, stages: [{ kind: 'bridge', zone: 'causeway_jb_sg', min: 7 }, { kind: 'arr', zone: 'sg_woodlands_arr', min: 14 }] };
    expect(tripModel(b, 'en', en).title).toBe('I crossed the Causeway in 21 min');
    expect(tripModel({ ...b, estimated: true }, 'en', en).title).toBe('I crossed the Causeway in about 21 min');
    expect(tripModel(b, 'en', en).rows.map((r) => r.kind)).toEqual(['bridge', 'arr']);
  });
  it('an estimated crossing says "about", and so does the row worked out', () => {
    const est: Trip = { ...DEC20, estimated: true, total: 55, stages: [{ kind: 'dep', zone: 'my_bsi_dep', min: 24 }, { kind: 'arr', zone: null, min: 11, est: true }] };
    const m = tripModel(est, 'en', en);
    expect(m.title).toBe('I crossed JB → Singapore in about 55 min');
    const { ctx, calls } = fakeCtx();
    drawTrip(ctx, m, 'light');
    const said = texts(calls).map((c) => String(c[1][0]));
    expect(said).toContain('about 11 min');
    expect(said).toContain('24 min');
  });
  it('says the trip in the person\'s own words and Singapore time', () => {
    const m = tripModel(DEC20, 'en', en);
    expect(m.title).toBe('I crossed JB → Singapore in 57 min');
    expect(m.when).toBe('Sun 20 Dec, 2:41 pm');
    expect(m.rows).toHaveLength(4);
    expect(m.file).toMatch(/^crosslah-2026-12-20-1538\.png$/);
    expect(m.ask).toBe(STORY_WORDS.en.storyAsk);
  });
});

describe('drawTrip', () => {
  it('paints the wordmark, the title, each stage and the address', () => {
    const { ctx, calls } = fakeCtx();
    drawTrip(ctx, tripModel(DEC20, 'en', en), 'dark');
    const painted = texts(calls).map((c) => c[1][0]);
    for (const w of ['cr', 'sslah!', 'Sun 20 Dec, 2:41 pm', 'JB checkpoint (BSI)', 'Woodlands Checkpoint', '24 min', '14 min', 'crosslah.app']) expect(painted).toContain(w);
    expect(painted.join(' ')).toContain('57 min');
  });
  it('keeps every line inside the card, however long', () => {
    const { ctx, calls } = fakeCtx();
    const m = tripModel(DEC20, 'ta', DICTS.ta);
    drawTrip(ctx, { ...m, title: m.title.repeat(4) }, 'light');
    const px = (f: string) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 10);
    for (const [, [text, x], st] of texts(calls)) {
      const w = String(text).length * px(st.font) * 0.5;
      const left = st.align === 'center' ? Number(x) - w / 2 : st.align === 'right' ? Number(x) - w : Number(x);
      expect(left, String(text)).toBeGreaterThanOrEqual(64 - 0.5);
      expect(left + w, String(text)).toBeLessThanOrEqual(1080 - 64 + 0.5);
    }
  });
});
