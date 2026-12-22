// Plain names for the JB checkpoints. The shared place data calls them "BSI / JB CIQ" and "KSAB / CIQ Second Link";
// the app calls each one by its single plain name (i18n placeJbCiq / placeKsab), plus which way, so a checkpoint has
// one name on every screen.
import { DICTS, type Lang, type Named } from './i18n';
import type { ZoneProps } from './types';

type AllLangs = Named & { ta: string };
const LANGS: Lang[] = ['en', 'ms', 'zh', 'ta'];

const ARR: AllLangs = { en: 'arrival', ms: 'ketibaan', zh: '入境', ta: 'வருகை' };
const DEP: AllLangs = { en: 'departure', ms: 'berlepas', zh: '离境', ta: 'புறப்பாடு' };
const named = (key: 'placeJbCiq' | 'placeKsab', way: AllLangs) =>
  Object.fromEntries(LANGS.map((l) => [l, `${DICTS[l][key]} · ${way[l]}`])) as AllLangs;

export const CKPT_NAMES: Record<string, AllLangs> = {
  my_bsi_arr: named('placeJbCiq', ARR),
  my_bsi_dep: named('placeJbCiq', DEP),
  my_ksab_arr: named('placeKsab', ARR),
  my_ksab_dep: named('placeKsab', DEP),
};

/** The zone with its plain checkpoint name, or the same zone when it has none. */
export function withPlainName(z: ZoneProps): ZoneProps {
  const name = CKPT_NAMES[z.id];
  return name ? { ...z, name } : z;
}
