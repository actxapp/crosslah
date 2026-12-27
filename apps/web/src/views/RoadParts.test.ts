import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DICTS } from '../lib/i18n';
import type { Mode, RoadRead } from '../lib/types';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const app = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock('../lib/store', () => ({ useApp: () => app.now, useHistory: () => null }));
import { BothCrossings } from './RoadParts';

const at = new Date(NOW - 120_000).toISOString();
// [minutes, before Woodlands, its booths, bridge, before BSI, its booths]
const causeway: RoadRead = [0, 2, 3, 0, 3, 3], second: RoadRead = [0, 1, 3, 0, 0, 3];
const draw = (mode: Mode) => {
  app.now = { t: DICTS.en, lang: 'en', direction: 'sg_to_jb', now: NOW, mode,
    snapshot: { roads: { trips: { causeway_sg_to_jb: { at, r: [causeway] }, second_link_sg_to_jb: { at, r: [second] } } } } };
  return renderToStaticMarkup(createElement(BothCrossings));
};
const lines = (html: string) => [...html.matchAll(/<span class="thin-road"[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/span>/g)].map((m) => ({ label: m[1]!, pieces: m[2]!.match(/<i /g)!.length }));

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
  it('draws the bridge only for a bus', () => {
    expect(lines(draw('bus'))).toEqual([{ label: 'Causeway: the bridge clear', pieces: 1 }, { label: 'Second Link: the bridge clear', pieces: 1 }]);
  });
  it('draws nothing for walking', () => {
    expect(draw('walk')).toBe('');
  });
});
