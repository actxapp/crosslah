import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { lsGet, lsSet, useApp } from './lib/store';
import type { Direction } from './lib/types';
import { Sharing, type ShareStatus } from './tracker/sharing';
import type { GeoZone } from './tracker/geofence';
import Home from './views/Home';
import Plan from './views/Plan';
import { RouteDetail } from './views/Routes';
import { APP_COMMIT, APP_VERSION } from './lib/update';
import Cameras from './views/Cameras';
import Settings from './views/Settings';
import Legal from './views/Legal';
import How from './views/How';
import Brand from './Brand';
import Feedback, { type Screen } from './views/Feedback';
import { sendHello, sendShareEvent } from './lib/hello';

const DAY_MS = 86400_000;
const MapView = lazy(() => import('./views/MapView'));
const Check = lazy(() => import('./views/Check'));

function useHash() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => setH(location.hash || '#/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
}

const TABS = [
  ['#/', 'tabNow', 'M4 11l8-6 8 6v8h-5v-5H9v5H4z'],
  // calendar with a trend line crossing its open corner: planning and trends live together
  ['#/plan', 'plan', 'M10 20H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 10h16M7 3v4M15 3v4M12 20l3.5-3.5 2.5 2 4-5M19 13.5h3v3'],
  ['#/map', 'map', 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14'],
  ['#/cameras', 'cameras', 'M4 7h3l2-2h6l2 2h3v12H4z M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
] as const;
// Everything that is not a tab lives behind the gear: settings, how we estimate, legal pages.
const MENU = [['#/settings', 'settings'], ['#/feedback', 'feedbackLink'], ['#/how', 'howLink'], ['#/privacy', 'privacyLink'], ['#/terms', 'termsLink'], ['#/credits', 'creditsLink']] as const;

const LANGS = [['en', 'English'], ['ms', 'Melayu'], ['zh', '中文'], ['ta', 'தமிழ்']] as const;

/** The gear at the top right: a small panel of links, closed by Escape, a tap outside or navigating. */
function GearMenu() {
  const { t, themePref, setThemePref, lang, setLang } = useApp();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    addEventListener('keydown', onKey);
    addEventListener('pointerdown', onDown);
    addEventListener('hashchange', close);
    return () => { removeEventListener('keydown', onKey); removeEventListener('pointerdown', onDown); removeEventListener('hashchange', close); };
  }, [open]);
  return (
    <div className="gear" ref={box}>
      <button ref={btn} type="button" className="icon-btn gear-btn" aria-label={t.menuLabel} title={t.menuLabel} aria-expanded={open} aria-controls="gear-menu" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
      {open ? (
        <div id="gear-menu" className="gear-menu">
          <ul>
            {MENU.map(([href, key]) => (
              <li key={href}><a href={href}>{t[key]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></a></li>
            ))}
          </ul>
          <div className="gear-theme">
            <span id="gear-theme-l">{t.theme}</span>
            <div className="chips" role="radiogroup" aria-labelledby="gear-theme-l">
              {(['system', 'light', 'dark'] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={themePref === p} aria-pressed={themePref === p} onClick={() => setThemePref(p)}>
                  {p === 'system' ? t.themeSystem : p === 'light' ? t.themeLight : t.themeDark}
                </button>
              ))}
            </div>
          </div>
          <div className="gear-theme">
            <span id="gear-lang-l">{t.language}</span>
            <div className="chips" role="radiogroup" aria-labelledby="gear-lang-l">
              {LANGS.map(([v, label]) => (
                <button key={v} type="button" role="radio" lang={v} aria-checked={lang === v} aria-pressed={lang === v} onClick={() => setLang(v)}>{label}</button>
              ))}
            </div>
          </div>
          <p className="gear-version">crosslah v{APP_VERSION} · {APP_COMMIT}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Which screen a hash is, for feedback ("the screen I was on"). */
const screenOf = (h: string): Screen =>
  h === '#/' || h === '' ? 'now' : h.startsWith('#/plan') || h === '#/trends' ? 'plan' : h.startsWith('#/map') || h.startsWith('#/routes') ? 'map'
    : h === '#/cameras' ? 'cameras' : h === '#/settings' ? 'settings' : h === '#/how' ? 'how' : 'other';

export default function App() {
  const { t, direction, setDirection, network, lang, themePref } = useApp();
  const hash = useHash();
  // the screen before Feedback was opened
  const fromScreen = useRef<Screen>('now');
  if (hash !== '#/feedback') fromScreen.current = screenOf(hash);
  // usage count: once per open, no ID (lib/hello.ts)
  useEffect(() => {
    sendHello({ lang, theme: themePref, sharing: lsGet('bp.consent', false) && !lsGet('bp.paused', false) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const other: Direction = direction === 'sg_to_jb' ? 'jb_to_sg' : 'sg_to_jb';
  const [share, setShare] = useState<ShareStatus>({ state: 'off', zone: null, pending: 0 });
  // First-visit prompt: shown until answered; after "Not now" it may ask again after a week.
  const [consentOpen, setConsentOpen] = useState(
    () => !lsGet('bp.consent', false) && Date.now() - lsGet<number>('bp.askedAt', 0) > 7 * DAY_MS,
  );
  const sharing = useRef<Sharing | null>(null);

  const geoZones: GeoZone[] = useMemo(
    () => network?.zones.features.map((f) => ({ id: f.properties.id, dir: f.properties.dir, geom: f.geometry })) ?? [],
    [network],
  );
  useEffect(() => {
    if (!geoZones.length) return;
    if (!sharing.current) {
      sharing.current = new Sharing(geoZones, direction);
      sharing.current.onChange = setShare;
      if (lsGet('bp.consent', false) && !lsGet('bp.paused', false)) void sharing.current.start();
    } else sharing.current.setZones(geoZones);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoZones]);
  useEffect(() => { sharing.current?.setDirection(direction); }, [direction]);

  const startShare = () => {
    sendShareEvent('share_on');
    lsSet('bp.consent', true);
    lsSet('bp.paused', false);
    void sharing.current?.start();
  };
  const accept = () => {
    sendShareEvent('share_on');
    lsSet('bp.consent', true);
    lsSet('bp.paused', false);
    setConsentOpen(false);
    void sharing.current?.start();
  };
  const later = () => { lsSet('bp.askedAt', Date.now()); setConsentOpen(false); };
  const pause = () => { sendShareEvent('share_off'); lsSet('bp.paused', true); sharing.current?.pause(); };
  // "Help by sharing my wait" on Now: straight on for someone who agreed before, else the consent sheet
  const askShare = () => (lsGet('bp.consent', false) ? startShare() : setConsentOpen(true));
  const denied = share.state === 'denied';
  useEffect(() => { if (denied) sendShareEvent('share_denied'); }, [denied]);
  const renewId = () => sharing.current?.renewId() ?? Promise.resolve(false);

  let view;
  if (hash.startsWith('#/routes/')) view = <RouteDetail id={decodeURIComponent(hash.slice(9))} />;
  else if (hash === '#/plan') view = <Plan sub="trip" />;
  else if (hash === '#/plan/trends' || hash === '#/trends') view = <Plan sub="trends" />;
  else if (hash === '#/map' || hash === '#/routes') view = <Suspense fallback={<div className="view" />}><MapView /></Suspense>;
  else if (hash === '#/cameras') view = <Cameras />;
  else if (hash === '#/privacy' || hash === '#/terms' || hash === '#/credits') view = <Legal page={hash.slice(2) as 'privacy' | 'terms' | 'credits'} />;
  else if (hash === '#/how') view = <How />;
  else if (hash === '#/feedback') view = <Feedback from={fromScreen.current} />;
  else if (hash === '#/check') view = <Suspense fallback={<div className="view" />}><Check /></Suspense>;
  else if (hash === '#/settings') view = <Settings share={share} onShare={startShare} onPause={pause} onRenewId={renewId} />;
  else view = <Home sharing={share.state === 'on' || share.state === 'verifying'} onShare={askShare} />;

  return (
    <div className="app">
      <header className="top">
        <Brand home={hash === '#/' || hash === ''} />
        <button type="button" className="dir-pill" onClick={() => setDirection(other)} aria-label={`${t[direction]}. ${t.swapDir}`}>
          <span key={direction} className="dir-label">{t[direction]}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        </button>
        <GearMenu />
      </header>
      {share.state === 'denied' ? <p className="banner">{t.denied}</p> : null}
      {share.state === 'error' ? <p className="banner">{t.sessionFailed}</p> : null}
      <main>{view}</main>
      <nav className="tabs" aria-label="Main">
        {TABS.map(([href, key, d]) => {
          const active = href === '#/' ? hash === '#/' || hash === ''
            : hash === href || hash.startsWith(`${href}/`) || (href === '#/map' && hash.startsWith('#/routes')) || (href === '#/plan' && hash === '#/trends');
          return (
            <a key={href} href={href} aria-current={active ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
              <span>{t[key]}</span>
            </a>
          );
        })}
      </nav>
      {consentOpen ? (
        <section className="consent first" role="dialog" aria-modal="false" aria-labelledby="consent-h">
          <h2 id="consent-h">{t.firstTitle}</h2>
          <p>{t.firstBody}</p>
          <details className="consent-more">
            <summary>{t.firstMore}</summary>
            <ul>{t.consentBody.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="driver">{t.driverNote}</p>
            <p className="muted small">{t.consentLaw}</p>
          </details>
          <div className="row">
            <button className="btn primary" type="button" onClick={accept}>{t.shareLoc}</button>
            <button className="btn ghost" type="button" onClick={later}>{t.notNow}</button>
          </div>
          <p className="muted small">{t.changeLater} <a href="#/privacy">{t.privacyLink}</a></p>
        </section>
      ) : null}
    </div>
  );
}
