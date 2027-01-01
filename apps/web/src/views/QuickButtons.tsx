// Language and light or dark, next to the direction button on every page (v2.0.0). Each opens a small panel under the header;
// a pick, Escape, a tap outside, moving on with Tab, or another page closes it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANG_CODE, LOOK_WORDS } from '../lib/i18n-looks';
import { useApp, type ThemePref } from '../lib/store';
import { LANG_OPTIONS } from './DirHint';

const ICON = {
  globe: <><circle cx="12" cy="12" r="8.2" /><path d="M3.8 12h16.4M12 3.8c4.6 5 4.6 11.4 0 16.4M12 3.8c-4.6 5-4.6 11.4 0 16.4" /></>,
  light: <><circle cx="12" cy="12" r="3.9" /><path d="M12 3.4v2.2M12 18.4v2.2M3.4 12h2.2M18.4 12h2.2M5.9 5.9l1.6 1.6M16.5 16.5l1.6 1.6M18.1 5.9l-1.6 1.6M7.5 16.5l-1.6 1.6" /></>,
  dark: <path d="M19.6 14.2A8 8 0 0 1 9.8 4.4a8 8 0 1 0 9.8 9.8Z" />,
  system: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" /></>,
  check: <path d="m5 12.6 4.6 4.6L19.4 7.4" />,
  chev: <path d="m9.4 6 6 6-6 6" />,
};
export const Ico = ({ k }: { k: keyof typeof ICON }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">{ICON[k]}</svg>;
type Panel = 'lang' | 'mode';

export function QuickButtons() {
  const { t, lang, setLang, theme, themePref, setThemePref } = useApp();
  const w = LOOK_WORDS[lang];
  const [open, setOpen] = useState<Panel | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = (p: Panel) => box.current?.querySelector<HTMLElement>(`[data-opens=${p}]`);
  const close = () => { if (open) button(open)?.focus(); setOpen(null); };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('.quick-panel [aria-pressed=true]')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); } };
    const gone = () => setOpen(null);
    document.addEventListener('keydown', key);
    addEventListener('hashchange', gone);
    return () => { document.removeEventListener('keydown', key); removeEventListener('hashchange', gone); };
  }, [open]);
  const modes: [ThemePref, string][] = [['system', t.themeSystem], ['light', t.themeLight], ['dark', t.themeDark]];
  const names = { lang: w.langNow(LANG_OPTIONS.find((o) => o.v === lang)!.label), mode: w.modeNow(modes.find(([v]) => v === themePref)![1]) };
  const opener = (p: Panel, children: ReactNode) => (
    <button type="button" className={`quick-btn quick-${p}`} data-opens={p} aria-haspopup="dialog" aria-expanded={open === p} aria-label={names[p]} title={names[p]} onClick={() => (open === p ? close() : setOpen(p))}>{children}</button>
  );
  return (
    <div ref={box} className="quick" onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(null); }}>
      {opener('lang', <><Ico k="globe" /><span aria-hidden="true">{LANG_CODE[lang]}</span></>)}
      {opener('mode', <Ico k={theme} />)}
      {open ? (
        <>
          <div className="quick-scrim" onClick={close} />
          <div className="quick-panel" role="dialog" aria-label={open === 'lang' ? t.language : w.modeH}>
            <p className="quick-h" aria-hidden="true">{open === 'lang' ? t.language : w.modeH}</p>
            {open === 'lang' ? (
              <div className="quick-opts two">
                {LANG_OPTIONS.map((o) => <button key={o.v} type="button" lang={o.lang} aria-pressed={o.v === lang} onClick={() => { setLang(o.v); close(); }}>{o.label}{o.v === lang ? <Ico k="check" /> : null}</button>)}
              </div>
            ) : (
              <>
                <div className="quick-opts three">
                  {modes.map(([v, name]) => <button key={v} type="button" aria-pressed={v === themePref} onClick={() => { setThemePref(v); close(); }}><Ico k={v} />{name}</button>)}
                </div>
                <a className="quick-more" href="#/settings">{w.more}<Ico k="chev" /></a>
              </>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
