import { describe, expect, it } from 'vitest';
import { DICTS, type Lang } from '../i18n';
import type { LiveTrip } from '../../tracker/trip';
import { aheadMin, drawLive, liveModel } from './live';
import { fakeCtx, texts } from './fake-ctx';
import { MIN_PX, SAFE_BOTTOM, SAFE_TOP } from './paint';
import { tripLookList } from './trip-skin';

// JB to Singapore over the Causeway, first seen at BSI at 1:06 pm, last seen on the bridge at 1:31 pm (Singapore time)
const start = Date.parse('2026-12-25T05:06:00Z'), at = Date.parse('2026-12-25T05:31:00Z');
const live: LiveTrip = { dir: 'jb_to_sg', crossing: 'causeway', start, kind: 'bridge', zone: 'causeway_jb_sg', at };
const now = at;

describe('aheadMin', () => {
  it('the parts still ahead of where you were last seen', () => {
    expect(aheadMin('dep', { bridge: 6.4, second: 14 })).toBe(20);
    expect(aheadMin('bridge', { bridge: 6.4, second: 14 })).toBe(14);
    expect(aheadMin('arr', { bridge: 6.4, second: 14 })).toBeNull();
    expect(aheadMin('dep', null)).toBeNull();
  });
});

describe('liveModel', () => {
  const en = DICTS.en;
  it('says the trip, the minutes so far and the three stops', () => {
    const m = liveModel(live, en, 'en', now, 14);
    expect(m.title).toBe('My crossing, live');
    expect(m.trip).toBe('Causeway into Singapore');
    expect(m.mins).toBe(25);
    expect(m.stops.map((s) => s.state)).toEqual(['done', 'here', 'next']);
    expect(m.stops[0]!.note).toContain('1:06');
    expect(m.stops[1]!.note).toContain('1:31');
    expect(m.stops[2]!.note).toBe("About 14 min more, by crosslah!'s estimate");
  });
  it('no estimate: no "more" line', () => {
    expect(liveModel(live, en, 'en', now, null).stops[2]!.note).toBe('');
  });
  it('opened on the bridge: the first checkpoint was not seen', () => {
    const m = liveModel({ ...live, from: 'bridge' }, en, 'en', now, 14);
    expect(m.stops[0]!.state).toBe('skip');
    expect(m.stops[0]!.note).toBe(en.notSeen);
  });
});

describe('drawLive', () => {
  it('paints the title, the minutes, the stops and the address', () => {
    const { ctx, calls } = fakeCtx();
    const m = liveModel(live, DICTS.en, 'en', now, 14);
    drawLive(ctx, m, 'classic', null);
    const said = texts(calls).map((p) => p.text).join(' ');
    for (const w of ['My crossing, live', 'Causeway into Singapore', '25', 'crosslah.app', 'About 14 min more']) expect(said).toContain(w);
  });
  for (const look of tripLookList('merdeka')) {
    for (const lang of ['en', 'ms', 'zh', 'ta'] as Lang[]) {
      it(`${look} (${lang}, long words): inside the safe area, none under 36 px`, () => {
        const { ctx, calls } = fakeCtx();
        const m = liveModel(live, DICTS[lang], lang, now, 14);
        drawLive(ctx, { ...m, trip: m.trip.repeat(5), foot: m.foot.repeat(3), stops: m.stops.map((s) => ({ ...s, name: s.name.repeat(4), note: s.note.repeat(3) })) }, look, 'merdeka');
        for (const p of texts(calls)) {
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
