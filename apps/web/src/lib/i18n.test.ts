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
  const LINE = 'crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is.';
  const flat = (d: { sections: { p: string[] }[] }) => d.sections.flatMap((s) => s.p).join(' ');
  it('in every language, in "How we estimate" under driving times', () => {
    expect(DICTS.en.how.sections[1]!.p).toContain(LINE);
    for (const [lang, t] of Object.entries(DICTS)) {
      expect(t.how.sections[1]!.p.some((p) => p.includes('crosslah!') && /5/.test(p) && p.length < 160), lang).toBe(true);
    }
  });
  it('in the Terms (English and Malay) and the credits', () => {
    expect(flat(terms('en'))).toContain(LINE);
    expect(flat(terms('ms'))).toContain('crosslah! juga membaca peta trafik awam');
    expect(flat(credits())).toContain(LINE);
  });
});
