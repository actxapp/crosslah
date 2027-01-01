import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DICTS, type Lang } from '../lib/i18n';
import type { Direction, Mode, RoadRead } from '../lib/types';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const app = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock('../lib/store', () => ({ useApp: () => app.now, useHistory: () => null }));
import { StageLine } from './Home';

const at = new Date(NOW - 120_000).toISOString();
// [minutes, before BSI, its booths, bridge, before Woodlands, its booths]: every part a different level but the booths
const JB_SG: RoadRead = [0, 1, 3, 2, 3, 3];
const draw = (mode: Mode, read: RoadRead | null = JB_SG, direction: Direction = 'jb_to_sg', lang: Lang = 'en', look = 'classic') => {
  app.now = { t: DICTS[lang], lang, direction, now: NOW, mode, look, stops: null,
    snapshot: { roads: read ? { trips: { [`causeway_${direction}`]: { at, r: [read] } } } : null } };
  const a = { c: 'causeway', level: 4, parts: { to: 4, first: 27, bridge: 22, second: 20, onward: 0 } } as unknown as Parameters<typeof StageLine>[0]['a'];
  return renderToStaticMarkup(createElement(StageLine, { a, mode }));
};
/** Each piece of the bar: does it have a road line, and in which colours. */
const pieces = (html: string) => [...html.matchAll(/<span class="seg ([^"]*)" style="([^"]*)"/g)].map((m) => ({ rl: /\brl/.test(m[1]!), style: m[2]!.split(';').filter((x) => x.startsWith('--rl')) }));
/** Each number under the bar: its name, minutes and road words. */
const nums = (html: string) => [...html.matchAll(/<div class="n-[^"]*"><dt>(.*?)<\/dt>(.*?)<\/div>/g)].map((m) => [m[1], ...[...m[2]!.matchAll(/<dd[^>]*>(.*?)<\/dd>/g)].map((d) => d[1])]);

describe('the road on the trip card’s bar', () => {
  for (const mode of ['car', 'moto'] as const) {
    it(`${mode}: the three road parts only, no booths at either checkpoint (v1.6.17)`, () => {
      const html = draw(mode);
      expect(nums(html)).toEqual([['Road', '4', 'Slowing'], ['JB checkpoint', '27'], ['Bridge', '22', 'Slow'], ['SG checkpoint', '20', 'Road in: Jammed']]);
      expect(pieces(html)).toEqual([
        { rl: true, style: ['--rl-a:var(--l3)'] }, { rl: false, style: [] }, { rl: true, style: ['--rl-a:var(--l4)'] }, { rl: true, style: ['--rl-a:var(--l5)'] },
      ]);
      expect(html).not.toMatch(/gradient|booth|rl2/i);
    });
  }
  it('keeps the parts in place the other way', () => {
    expect(nums(draw('car', [0, 0, 3, 1, 2, 3], 'sg_to_jb'))).toEqual([['Road', '4', 'Clear'], ['SG checkpoint', '27'], ['Bridge', '22', 'Slowing'], ['JB checkpoint', '20', 'Road in: Slow']]);
  });
  it('says nothing for a part the map did not read', () => {
    expect(nums(draw('car', [0, null, 3, 2, null, 3])).map((x) => x.length)).toEqual([2, 2, 3, 2]);
  });
  it('bus: the bridge only', () => {
    const html = draw('bus');
    expect(nums(html).map((x) => x.slice(2))).toEqual([[], [], ['Slow'], []]);
    expect(pieces(html).map((x) => x.rl)).toEqual([false, false, true, false]);
  });
  it('the other looks: each part wears its own level, in words too', () => {
    const html = draw('car', JB_SG, 'jb_to_sg', 'en', 'strait');
    expect(nums(html)).toEqual([['Road', '4', 'Slowing'], ['JB checkpoint', '27'], ['Bridge', '22', 'Slow'], ['SG checkpoint', '20', 'Road in: Jammed']]);
    expect([...html.matchAll(/class="seg [^"]*v(\d)"/g)].map((m) => +m[1]!)).toEqual([3, 0, 4, 0]); // no quiet time known for the checkpoints: no colour
  });
  it('draws no road at all without a fresh reading, or for walking', () => {
    for (const html of [draw('car', null), draw('walk')]) {
      expect(html).not.toContain('has-road');
      expect(nums(html).every((x) => x.length === 2)).toBe(true);
    }
  });
});
