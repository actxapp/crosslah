import { describe, expect, it } from 'vitest';
import { CROSS, srcUrl } from './cross';

const shape = (l: keyof typeof CROSS) => [CROSS[l].toJb, CROSS[l].toSg].map((gs) => gs.map((g) => g.rules.map((r) => `${r.src ?? '-'}${r.note ? '*' : ''}`)));

describe('Before you cross', () => {
  it('every language has the same rules, each with the same official page', () => {
    for (const l of ['ms', 'zh', 'ta'] as const) expect(shape(l)).toEqual(shape('en'));
  });
  it('links only to official sites', () => {
    for (const gs of [CROSS.en.toJb, CROSS.en.toSg]) for (const g of gs) for (const r of g.rules) {
      if (r.src) expect(new URL(srcUrl(r.src)).hostname).toMatch(/(\.gov\.sg|\.gov\.my)$/);
    }
  });
  it('states rules, not amounts', () => {
    for (const l of ['en', 'ms', 'zh', 'ta'] as const) for (const gs of [CROSS[l].toJb, CROSS[l].toSg]) for (const g of gs) for (const r of g.rules) {
      expect(r.text).not.toMatch(/(S\$|RM)\s?\d/);
    }
  });
});
