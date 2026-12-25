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

import { fakeCtx, texts as boxes, type Call } from './story/fake-ctx';
import { MIN_PX, SAFE_BOTTOM, SAFE_TOP } from './story/paint';
import { tripLookList } from './story/trip-skin';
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
    drawTrip(ctx, m, 'classic', null);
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
  it('paints the title, each stage and the address', () => {
    const { ctx, calls } = fakeCtx();
    drawTrip(ctx, tripModel(DEC20, 'en', en), 'night', null);
    const painted = texts(calls).map((c) => c[1][0]);
    for (const w of ['Sun 20 Dec, 2:41 pm', 'JB checkpoint (BSI)', 'Woodlands Checkpoint', '24 min', '14 min', 'crosslah.app']) expect(painted).toContain(w);
    expect(painted.join(' ')).toContain('57 min');
  });
  it('the festive look says the greeting', () => {
    const { ctx, calls } = fakeCtx();
    drawTrip(ctx, tripModel(DEC20, 'en', en), 'festive', 'christmas');
    expect(texts(calls).map((c) => c[1][0])).toContain('Merry Christmas!');
  });
  for (const look of tripLookList('cny')) {
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
      it(`${look} (${lang}, long title): every word inside the safe area, none under 36 px`, () => {
        const { ctx, calls } = fakeCtx();
        const m = tripModel(DEC20, lang, DICTS[lang]);
        drawTrip(ctx, { ...m, title: m.title.repeat(4), crossing: m.crossing.repeat(4), rows: m.rows.map((r) => ({ ...r, label: r.label.repeat(4) })) }, look, 'cny');
        for (const p of boxes(calls)) {
          expect(p.px, p.text).toBeGreaterThanOrEqual(MIN_PX);
          expect(p.left, p.text).toBeGreaterThanOrEqual(64 - 0.5);
          expect(p.right, p.text).toBeLessThanOrEqual(1080 - 64 + 0.5);
          expect(p.top, p.text).toBeGreaterThanOrEqual(SAFE_TOP - 0.5);
          expect(p.bottom, p.text).toBeLessThanOrEqual(SAFE_BOTTOM + 0.5);
        }
      });
    }
  }
});
