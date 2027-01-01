import { GUIDE_LANGS, GUIDES, guidePath } from '../guides/pages';
import { DICTS, type Lang } from '../lib/i18n';

/** The last line of the Now tab (v2.1.0): the guide pages, in the app's language once that one is switched on (guides/pages.ts). */
export function GuideLinks({ lang, on = GUIDE_LANGS }: { lang: Lang; on?: Lang[] }) {
  const t = DICTS[lang], ready = on.includes(lang);
  return (
    <nav className="guide-links small" aria-label={t.guidesH}>
      <span className="muted">{t.guidesH}</span>
      {GUIDES.map((g) => <a key={g} href={guidePath(g, ready ? lang : 'en')}>{t.guides[g]}</a>)}
      {ready ? null : <span className="muted">{t.inEnglish}</span>}
    </nav>
  );
}
