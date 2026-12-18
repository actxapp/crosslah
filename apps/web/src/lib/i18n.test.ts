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
