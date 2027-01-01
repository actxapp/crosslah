import { useApp } from '../lib/store';
import { PageTitle } from '../ui';
import { LegalLinks } from './Legal';
import { HOW_PATH } from '../lib/pages';
import { HOW } from '../lib/i18n-how';

/** Plain-language method page: how each number on the screen is made. */
export default function How() {
  const { t, lang } = useApp();
  const how = HOW[lang];
  return (
    <article className="view legal">
      <PageTitle k="how">{how.title}</PageTitle>
      {how.sections.map((s) => (
        <section key={s.h}>
          <h2 className="section-h">{s.h}</h2>
          {s.p.map((p) => <p key={p}>{p}</p>)}
        </section>
      ))}
      <p className="muted small">{t.notAffiliated}</p>
      <p className="small"><a href={HOW_PATH}>{t.howPage}</a></p>
      <LegalLinks />
    </article>
  );
}
