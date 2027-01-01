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
  it('since 1 Jan 2027: Singapore citizens need the MDAC too, and the new VEP rules have started', () => {
    const date = { en: 'since 1 January 2027', ms: 'sejak 1 Januari 2027', zh: '自 2027 年 1 月 1 日起', ta: '2027 ஜனவரி 1 முதல்' } as const;
    // who must submit it: PRs and work-pass holders of Singapore stay named, citizens are now included
    const needs = {
      en: ['must submit', 'Singapore PRs and work-pass holders', 'Singapore citizens visiting Malaysia need it too'],
      ms: ['perlu menghantar', 'PR dan pemegang pas kerja Singapura', 'warganegara Singapura yang melawat Malaysia juga'],
      zh: ['须在', '新加坡永久居民和工作准证持有人', '新加坡公民也'],
      ta: ['சமர்ப்பிக்க வேண்டும்', 'சிங்கப்பூர் PR, வேலை அனுமதி', 'சிங்கப்பூர் குடிமக்களுக்கும்'],
    } as const;
    for (const l of ['en', 'ms', 'zh', 'ta'] as const) {
      const all = [...CROSS[l].toJb, ...CROSS[l].toSg].flatMap((g) => g.rules);
      const mdac = all.find((r) => r.src === 'mdac')?.text;
      expect(mdac?.toLowerCase()).toContain(date[l].toLowerCase());
      for (const who of needs[l]) expect(mdac).toContain(who);
      expect(all.find((r) => r.src === 'vepSg' && r.note)?.text).toContain(`${l === 'zh' ? '：' : ': '}${date[l]}`);
      expect(all.find((r) => r.src === 'vepSg' && r.note)?.text).toContain('OBU');
    }
  });
  it('states rules, not amounts', () => {
    for (const l of ['en', 'ms', 'zh', 'ta'] as const) for (const gs of [CROSS[l].toJb, CROSS[l].toSg]) for (const g of gs) for (const r of g.rules) {
      expect(r.text).not.toMatch(/(S\$|RM)\s?\d/);
    }
  });
});
