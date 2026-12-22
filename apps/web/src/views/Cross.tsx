import { CROSS, srcUrl } from '../lib/cross';
import { useApp } from '../lib/store';
import type { Direction } from '../lib/types';
import { Pills } from '../ui';

/** Before you cross: the rules each way, short, each with its official page. Follows (and sets) the app's one direction. */
export default function Cross() {
  const { t, lang, direction: d, setDirection } = useApp();
  const doc = CROSS[lang];
  const groups = d === 'sg_to_jb' ? doc.toJb : doc.toSg;
  return (
    <div className="view cross">
      <h2 className="sr-only">{t.planCross}</h2>
      <Pills<Direction> label={t.planCross} value={d} onChange={(v) => setDirection(v, 'manual')} options={[{ v: 'sg_to_jb', label: doc.tabJb }, { v: 'jb_to_sg', label: doc.tabSg }]} />
      {groups.map((g) => (
        <section key={g.h} className="set-card cross-group">
          <h3>{g.h}</h3>
          <ul>
            {g.rules.map((r) => (
              <li key={r.text} className={r.note ? 'note' : undefined}>
                {r.text}
                {r.src ? <> <a href={srcUrl(r.src)} target="_blank" rel="noopener noreferrer" className="src">{doc.source}</a></> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="muted small">{doc.foot}</p>
    </div>
  );
}
