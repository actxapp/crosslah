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
