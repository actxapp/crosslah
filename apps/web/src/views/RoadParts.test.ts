import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DICTS, type Lang } from '../lib/i18n';
import type { Direction, Mode, RoadRead } from '../lib/types';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const app = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock('../lib/store', () => ({ useApp: () => app.now, useHistory: () => null }));
import { BothCrossings } from './RoadParts';

const at = new Date(NOW - 120_000).toISOString();
// [minutes, before Woodlands, its booths, bridge, before BSI, its booths]
const causeway: RoadRead = [0, 2, 3, 0, 3, 3], second: RoadRead = [0, 1, 3, 0, 0, 3];
const draw = (mode: Mode, direction: Direction = 'sg_to_jb', lang: Lang = 'en', first: RoadRead = causeway) => {
  app.now = { t: DICTS[lang], lang, direction, now: NOW, mode,
    snapshot: { roads: { trips: { [`causeway_${direction}`]: { at, r: [first] }, [`second_link_${direction}`]: { at, r: [second] } } } } };
  return renderToStaticMarkup(createElement(BothCrossings));
};
const lines = (html: string) => [...html.matchAll(/<div class="thin-road"[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/div>/g)].map((m) => ({ label: m[1]!, pieces: m[2]!.match(/<i /g)!.length }));
const texts = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]);

describe('Both crossings now', () => {
  beforeEach(() => { app.now = {}; });
  it('draws the three parts of the road in driving order, without the booths (v1.6.16)', () => {
    const html = draw('car');
    expect(lines(html)).toEqual([
      { label: 'Causeway: the road to Woodlands slow, the bridge clear, the road to BSI jammed', pieces: 3 },
      { label: 'Second Link: the road to Tuas slowing, the bridge clear, the road to KSAB clear', pieces: 3 },
    ]);
    expect(html).not.toMatch(/gradient|booth/i);
    expect(html).toContain('road is clearer right now');
  });
  it('names each part above its bars, in the order it is driven (v1.6.17)', () => {
    expect(texts(draw('car'), 'em')).toEqual(['Before SG checkpoint', 'Bridge', 'Before JB checkpoint']);
    expect(texts(draw('moto', 'jb_to_sg'), 'em')).toEqual(['Before JB checkpoint', 'Bridge', 'Before SG checkpoint']);
    for (const lang of ['ms', 'zh', 'ta'] as const) expect(new Set(texts(draw('car', 'sg_to_jb', lang), 'em')).size).toBe(3);
  });
  it('lets a screen reader hear the crossing once, in the line’s own sentence', () => {
    expect(draw('car')).toContain('<span aria-hidden="true">Causeway</span>');
  });
  it('gives each bar its word, and a dash where the map was not read', () => {
    expect(texts(draw('car'), 'b')).toEqual(['Slow', 'Clear', 'Jammed', 'Slowing', 'Clear', 'Clear']);
    expect(texts(draw('car', 'sg_to_jb', 'en', [0, 2, 3, null, 3, 3]), 'b').slice(0, 3)).toEqual(['Slow', '–', 'Jammed']);
  });
  it('draws the bridge only for a bus, without column names', () => {
    expect(texts(draw('bus'), 'em')).toEqual([]);
    expect(texts(draw('bus'), 'b')).toEqual(['Clear', 'Clear']);
    expect(lines(draw('bus'))).toEqual([{ label: 'Causeway: the bridge clear', pieces: 1 }, { label: 'Second Link: the bridge clear', pieces: 1 }]);
  });
  it('draws nothing for walking', () => {
    expect(draw('walk')).toBe('');
  });
});

describe('Queue to JB now (v1.8.0): the queue in km', () => {
  // 29 Dec 2026, 18:30, Singapore to JB
  const cw = { q: [[0, 1.12, 1.8], [0.1, 0.49, 1.07], [0.11, 0.45, 0.61]], was: [1.02, 0.5, 0.5] };
  const sl = { q: [[0.32, 0.83, 1.46], [0, 0, 1.47], [0.03, 2.34, 3.2]], was: [1.15, 0, 2.4] };
  const km = (mode: Mode = 'car', a: object = cw, b: object = sl, direction: Direction = 'sg_to_jb', lang: Lang = 'en') => {
    app.now = { t: DICTS[lang], lang, direction, now: NOW, mode,
      snapshot: { roads: { trips: { [`causeway_${direction}`]: { at, r: [causeway], ...a }, [`second_link_${direction}`]: { at, r: [second], ...b } } } } };
    return renderToStaticMarkup(createElement(BothCrossings));
  };
  const text = (html: string) => html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|');
  it('gives each crossing its length, its stretches in driving order and the shorter queue', () => {
    const s = text(km());
    expect(s).toContain('|Queue to JB now|');
    expect(s).toContain('|Causeway|about 2.3 km|Growing: 2.0 km half an hour ago|Before Woodlands 1.1 km|Bridge 0.6 km|Before JB 0.6 km|');
    expect(s).toContain('|Second Link|about 3.6 km|Before Tuas 1.2 km|Bridge clear|Before JB 2.4 km|');
    expect(s).toContain('|The Causeway has the shorter queue right now|');
    expect(s).not.toContain('Both crossings now');
  });
  it('going to Singapore the stretches turn round', () => {
    const s = text(km('moto', cw, sl, 'jb_to_sg'));
    expect(s).toContain('|Queue to Singapore now|');
    expect(s).toContain('|Before JB 1.1 km|Bridge 0.6 km|Before Woodlands 0.6 km|');
    expect(s).toContain('|Before Tuas 2.4 km|');
  });
  it('draws both crossings to one scale, filled from the checkpoint, jam nearest it', () => {
    const lanes = [...km().matchAll(/<div class="q-lane"[^>]*>(.*?)<\/div>/g)].map((m) => m[1]!);
    const width = (l: string) => [...l.matchAll(/flex-basis:([\d.]+)%/g)].reduce((a, m) => a + Number(m[1]), 0);
    expect(lanes).toHaveLength(2);
    expect(width(lanes[1]!)).toBeCloseTo(100, 0);
    expect(width(lanes[0]!)).toBeCloseTo(3.48 / 6.13 * 100, 0);
    expect(lanes[1]!.indexOf('q-slow')).toBeLessThan(lanes[1]!.indexOf('q-jam'));
  });
  it('the bars and colour key are only drawings: everything is also in words', () => {
    expect([...km().matchAll(/<div class="q-lane" aria-hidden="true">/g)]).toHaveLength(2);
    expect(km()).toContain('class="q-key" aria-hidden="true"');
  });
  it('no queue says so, and names no shorter one', () => {
    const none = { q: [[0, 0, 1.8], [0, 0, 1.07], [0, 0, 0.61]], was: [0, 0, 0] };
    const s = text(km('car', none, { ...none, was: [2, 0, 0] }));
    expect(s.match(/\|no queue\|/g)).toHaveLength(2);
    expect(s).toContain('|No queue on either road right now|');
    expect(s).not.toContain('Shrinking');
    expect(text(km('car', { ...cw, was: [0, 0, 0] }))).toContain('|Growing: no queue half an hour ago|');
  });
  it('falls back to the road parts when either crossing has no length', () => {
    expect(km('car', cw, {})).toContain('Both crossings now');
    expect(km('car', cw, { q: [sl.q[0], null, sl.q[2]], was: null })).toContain('Both crossings now');
    expect(km('bus', cw, {})).toContain('Both bridges now');
    expect(km('walk')).toBe('');
  });
  it('a road full to the end of the map is "at least", and not called the shorter queue', () => {
    const tuas = { q: [[0, 1.46, 1.46], [0, 0, 1.47], [0, 0, 3.2]], was: null }, t2 = text(km('car', cw, tuas));
    expect(t2).toContain('|Second Link|at least 1.5 km|Before Tuas 1.5 km|');
    expect(t2).not.toContain('shorter');
    expect(t2).not.toContain('about the same');
  });
  it('a bus sees the bridge alone', () => {
    const s = text(km('bus'));
    expect(s).toContain('|Queue on the bridge now|');
    expect(s).toContain('|Causeway|about 0.6 km|');
    expect(s).toContain('|Second Link|no queue|');
    expect(s).toContain('|The Second Link bridge has the shorter queue right now|');
    expect(s).not.toMatch(/Before|Bridge 0.6|half an hour/);
    expect(text(km('bus', { q: [null, [0, 0, 1.07], null], was: null }))).toContain('|No queue on either bridge right now|');
  });
  it('in every language', () => {
    const seen = new Set((['en', 'ms', 'zh', 'ta'] as const).map((l) => text(km('car', cw, sl, 'sg_to_jb', l))));
    expect(seen.size).toBe(4);
    for (const s of seen) { expect(s).toContain('2.3'); expect(s).not.toMatch(/undefined|NaN/); }
  });
});
