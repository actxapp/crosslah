import { useApp } from '../lib/store';
import { credits } from '../legal/credits';
import { privacy, type LegalDoc } from '../legal/privacy';
import { terms } from '../legal/terms';

// URLs and paths in the text become links.
function linkify(s: string) {
  return s.split(/(https?:\/\/[^\s),]+|\/third-party-licenses\.txt)/g).map((part, i) =>
    i % 2 ? <a key={i} href={part} target={part.startsWith('/') ? undefined : '_blank'} rel="noreferrer">{part.replace(/^https?:\/\//, '')}</a> : part);
}

export default function Legal({ page }: { page: 'privacy' | 'terms' | 'credits' }) {
  const { t, lang } = useApp();
  const l = lang === 'ms' ? 'ms' : 'en';
  const doc: LegalDoc = page === 'privacy' ? privacy(l) : page === 'terms' ? terms(l) : credits();
  return (
    <article className="view legal">
      <h1 className="view-h">{doc.title}</h1>
      {(lang === 'zh' || lang === 'ta') && page !== 'credits' ? <p className="muted small">{t.legalZhNote}</p> : null}
      {doc.sections.map((s) => (
        <section key={s.h}>
          <h2 className="section-h">{s.h}</h2>
          {s.p.map((p) => <p key={p}>{linkify(p)}</p>)}
        </section>
      ))}
      <LegalLinks />
    </article>
  );
}

export function LegalLinks() {
  const { t } = useApp();
  return (
    <nav className="legal-links" aria-label={t.legalH}>
      <a href="#/privacy">{t.privacyLink}</a>
      <a href="#/terms">{t.termsLink}</a>
      <a href="#/credits">{t.creditsLink}</a>
      <a href="#/how">{t.howLink}</a>
    </nav>
  );
}
