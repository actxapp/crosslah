import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
import { CKPT_NAMES, withPlainName } from './places';
import { CROSSING_WORDS } from './i18n-crossing';
import { REASON_KEYS } from './drive';

describe('every live source has its words in every language (review, 18 Dec 2026)', () => {
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: reason chips and the live tooltip name each source`, () => {
      for (const k of REASON_KEYS) {
        expect(t.why[k], `why.${k}`).toBeTruthy();
        expect(t.liveSig[k], `liveSig.${k}`).toBeTruthy();
      }
      expect(t.liveSig.road).toBeTruthy();
    });
  }
});

describe('How page TomTom wording (v1.1.4 places the delay on road, checkpoints or bridge)', () => {
  const old = ['never a checkpoint queue already counted', 'hanya boleh memanjangkan bahagian jalan', '其延误只会延长道路部分', 'சாலைப் பகுதியை மட்டுமே நீட்டிக்கும்'];
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: no longer says TomTom only lengthens the road`, () => {
      const all = JSON.stringify(t.how);
      for (const o of old) expect(all).not.toContain(o);
      expect(all).toContain('TomTom');
    });
  }
});

describe('checkpoint names', () => {
  it('names every checkpoint plainly, never a bare "CIQ"', () => {
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
      const d = DICTS[lang];
      for (const k of ['placeWdl', 'placeTuas', 'placeJbCiq', 'placeKsab'] as const) expect(d[k]).not.toMatch(/CIQ/);
      for (const name of Object.values(CKPT_NAMES)) expect(name[lang]).not.toMatch(/CIQ/);
      for (const k of ['ckBsi', 'ckKsab', 'ckWoodlands', 'ckTuas'] as const) expect(CROSSING_WORDS[lang][k]).not.toMatch(/CIQ/);
    }
    expect(DICTS.en.placeJbCiq).toBe('JB checkpoint (BSI)');
    expect(DICTS.en.placeKsab).toBe('JB checkpoint (KSAB)');
  });
  it('gives the JB checkpoints a plain name on top of the place data', () => {
    expect(withPlainName({ id: 'my_bsi_arr', name: { en: 'BSI / JB CIQ (arrival)' } } as never).name.en).toBe('JB checkpoint (BSI) · arrival');
    // one name per checkpoint: the zone names start with the same words as the place names, in every language
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
      expect(CKPT_NAMES.my_bsi_dep![lang].startsWith(DICTS[lang].placeJbCiq)).toBe(true);
      expect(CKPT_NAMES.my_ksab_arr![lang].startsWith(DICTS[lang].placeKsab)).toBe(true);
      expect(CROSSING_WORDS[lang].ckKsab.replace(/[（）]/g, (b) => (b === '（' ? ' (' : ')'))).toBe(DICTS[lang].placeKsab);
    }
    const other = { id: 'sg_woodlands_arr', name: { en: 'Woodlands Checkpoint (arrival)' } } as never;
    expect(withPlainName(other)).toBe(other);
  });
});

describe('the road readings are named as a source (v1.6.6)', async () => {
  const { terms } = await import('../legal/terms');
  const { credits } = await import('../legal/credits');
  const LINE = 'crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is';
  const flat = (d: { sections: { p: string[] }[] }) => d.sections.flatMap((s) => s.p).join(' ');
  it('in every language, in "How we estimate" under driving times', () => {
    expect(DICTS.en.how.sections[1]!.p.some((p) => p.includes(LINE))).toBe(true);
    for (const [lang, t] of Object.entries(DICTS)) {
      expect(t.how.sections[1]!.p.some((p) => p.includes('crosslah!') && /5/.test(p) && p.length < 220), lang).toBe(true);
    }
  });
  it('in the Terms (English and Malay) and the credits', () => {
    expect(flat(terms('en'))).toContain(LINE);
    expect(flat(terms('ms'))).toContain('crosslah! juga membaca peta trafik awam');
    expect(flat(credits())).toContain(LINE);
  });
});

describe('the road part by part (v1.6.7)', async () => {
  const { credits } = await import('../legal/credits');
  it('ta: the two-crossings line compares, and the Plan line names the slowest part', () => {
    const ta = DICTS.ta!;
    expect(ta.bothClearer('X')).toContain('மற்றதை விட'); // "than the other"
    expect(ta.planRoad('6 pm', 'Fri', 'a', 'b')).toContain('மிகவும் மெதுவான பகுதி'); // "the slowest part"
    expect(ta.planRoad('6 pm', 'Fri', 'a', 'b')).not.toContain('மிக மெதுவாக'); // not "very slowly"
  });
  const flat = (d: { sections: { p: string[] }[] }) => d.sections.flatMap((s) => s.p).join(' ');
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: has every road word`, () => {
      expect(t.roadLvl).toHaveLength(4);
      expect(t.roadLvlIn).toHaveLength(4);
      for (const w of [...t.roadLvl, ...t.roadLvlIn, t.busierUsual, t.quieterUsual, t.bridgeSubj, t.bridgeWhere, t.worseH, t.easingH,
        t.boardRoadClear, t.bothH, t.bothSame, t.srcMaps, ...Object.values(t.ckShort), t.roadIn('x'), t.boothsLvl('x'),
        t.roadToSubj('x'), t.roadToWhere('x'), t.roadToShort('x'), t.changeBody('a', 'b', 'c', 5), t.boardRoad('a', 'b'), t.bothClearer('x'),
        t.planRoad('6 pm', 'Friday', 'a', 'b'), t.planRoadClear('6 pm', 'Friday')]) {
        expect(w.trim().length, lang).toBeGreaterThan(0);
        expect(w).not.toMatch(/Crosslah/);
      }
    });
    it(`${lang}: the words under the stage numbers stay short enough for a 360 px phone`, () => {
      for (const w of [t.busierUsual, t.quieterUsual, t.roadIn(t.roadLvl[3]!), t.boothsLvl(t.roadLvlIn[3]!)]) {
        expect([...w].length, `${lang}: ${w}`).toBeLessThanOrEqual(lang === 'ta' ? 34 : 24);
      }
    });
  }
  it('en wording', () => {
    const t = DICTS.en;
    expect(t.boardRoad('slow', t.bridgeWhere)).toBe('Road: slow on the bridge');
    expect(t.boardRoad('slowing', t.roadToShort('KSAB'))).toBe('Road: slowing to KSAB');
    expect(t.changeBody(t.bridgeSubj, 'slowing', 'slow', 10)).toBe('the bridge went from slowing to slow 10 min ago');
    expect(t.planRoad('6 pm', 'Friday', 'jammed', t.roadToWhere('BSI'))).toBe('Road at 6 pm on Fridays: usually jammed, slowest on the road to BSI');
    expect(t.roadIn('Clear')).toBe('Road in: Clear');
    expect(t.boothsLvl('jammed')).toBe('Booths jammed');
  });
  it('How says the trip card shows the road part by part', () => {
    expect(DICTS.en.how.sections[1]!.p).toContain('crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is, and shows the road part by part in the trip card.');
  });
  it('Credits no longer says the maps are not shown, and says only crosslah!\'s own words are', () => {
    expect(flat(credits())).toContain("crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is. The maps themselves are never shown: the app shows crosslah!'s own word for each part of a trip (clear, slowing, slow or jammed), and the driving times use how much slower or quicker than usual each part is.");
    expect(flat(credits())).not.toContain('The maps are not shown in the app');
  });
});
