// First visit only: a line under the header pointing at the direction pill (the one place to change direction),
// with the language choice next to it. Shown once on this phone; it goes on a pill tap or "Got it".
import { useEffect, useState } from 'react';
import { useApp } from '../lib/store';
import type { Lang } from '../lib/i18n';
import { Pills } from '../ui';

export const LANG_OPTIONS: { v: Lang; label: string; lang: string }[] = [
  { v: 'en', label: 'English', lang: 'en' }, { v: 'ms', label: 'Melayu', lang: 'ms' }, { v: 'zh', label: '中文', lang: 'zh' }, { v: 'ta', label: 'தமிழ்', lang: 'ta' },
];

const KEY = 'bp.dirHint';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };

export function DirHint({ hide }: { hide: boolean }) {
  const { t, lang, setLang } = useApp();
  const [open, setOpen] = useState(() => !seen());
  useEffect(() => {
    if (!open) return;
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode: it shows again next time */ }
  }, [open]);
  useEffect(() => { if (hide) setOpen(false); }, [hide]);
  if (!open) return null;
  return (
    <div className="dir-line open dir-hint">
      <div className="dir-line-in">
        <div className="dir-hint-in">
          <p>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
            <span>{t.dirHint}</span>
            <button type="button" className="dir-undo" onClick={() => setOpen(false)}>{t.gotIt}</button>
          </p>
          <Pills<Lang> label={t.language} value={lang} onChange={setLang} options={LANG_OPTIONS} />
        </div>
      </div>
    </div>
  );
}
