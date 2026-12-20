import { useApp } from '../lib/store';
import { LegalLinks } from './Legal';
import { HOW_PATH } from '../lib/pages';

/** Plain-language method page: how each number on the screen is made. */
export default function How() {
  const { t } = useApp();
  return (
    <article className="view legal">
      <h1 className="view-h">{t.how.title}</h1>
      {t.how.sections.map((s) => (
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
