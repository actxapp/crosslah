import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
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
