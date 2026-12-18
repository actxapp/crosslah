import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { lsGet, lsSet, useApp } from './lib/store';
import type { Direction } from './lib/types';
import { Sharing, type ShareStatus } from './tracker/sharing';
import type { GeoZone } from './tracker/geofence';
import Home from './views/Home';
import Plan from './views/Plan';
import { RouteDetail } from './views/Routes';
import Cameras from './views/Cameras';
import Settings from './views/Settings';
import Legal from './views/Legal';
import How from './views/How';
import Alerts from './views/Alerts';
import Brand from './Brand';
import Feedback, { type Screen } from './views/Feedback';
import { sendHello, sendShareEvent } from './lib/hello';
import { SETTINGS_SUB, feedbackFrom, pageKey, tabIndex } from './lib/nav';
import { shouldInvite } from './lib/install';
import { InstallSheet, useInstallWay, type InstallResult } from './views/InstallSheet';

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
  // sliders: settings, feedback and the about pages
  ['#/settings', 'settings', 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4'],
] as const;
export default function App() {
  const { t, direction, setDirection, network, lang, themePref, snapshot } = useApp();
  const hash = useHash();
  // the screen before Feedback was opened
  const fromScreen = useRef<Screen | null>(null);
  fromScreen.current = feedbackFrom(fromScreen.current, hash);
  // page transitions: slide in from the side of the tab we came from; deeper pages come from the right
  const key = pageKey(hash);
  const prev = useRef({ key, idx: tabIndex(hash) });
  const dir = useRef<'fwd' | 'back' | 'none'>('none');
  if (prev.current.key !== key) {
    const idx = tabIndex(hash);
    dir.current = idx >= prev.current.idx ? 'fwd' : 'back';
    prev.current = { key, idx };
  }
  useEffect(() => { if (dir.current !== 'none') window.scrollTo(0, 0); }, [key]);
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
  // Add to home screen: invited once per device, never in a visit where the location popup showed (one popup per visit)
  const way = useInstallWay();
  const otherPopup = useRef(consentOpen);
  if (consentOpen) otherPopup.current = true;
  const [install, setInstall] = useState<'invite' | 'settings' | null>(null);
  const [installNote, setInstallNote] = useState(false);
  const invite = shouldInvite({ asked: lsGet('bp.install', false), way, otherPopupThisVisit: otherPopup.current, home: hash === '#/' || hash === '', ready: !!snapshot });
  useEffect(() => {
    if (!invite) return;
    // a moment after the times are shown, and never over another popup such as the camera viewer
    const id = setTimeout(() => {
      if (document.querySelector('dialog[open]') || otherPopup.current) return;
      lsSet('bp.install', true);
      setInstall('invite');
    }, 2500);
    return () => clearTimeout(id);
  }, [invite]);
  useEffect(() => {
    if (!installNote) return;
    const id = setTimeout(() => setInstallNote(false), 5000);
    return () => clearTimeout(id);
  }, [installNote]);
  const closeInstall = (r: InstallResult) => {
    if (install === 'invite' && r === 'refused') setInstallNote(true);
    setInstall(null);
  };
  const sharing = useRef<Sharing | null>(null);

  const geoZones: GeoZone[] = useMemo(
    () => network?.zones.features.map((f) => ({ id: f.properties.id, dir: f.properties.dir, geom: f.geometry })) ?? [],
    [network],
  );
  // set when the user turns sharing on, so share_on counts that choice and not every reopen
  const asked = useRef(false);
  useEffect(() => {
    if (!geoZones.length) return;
    if (!sharing.current) {
      sharing.current = new Sharing(geoZones, direction);
      sharing.current.onChange = setShare;
      // counted only when the user turned sharing on and the phone then gave a location
      sharing.current.onGranted = () => { if (asked.current) { asked.current = false; sendShareEvent('share_on'); } };
      if (lsGet('bp.consent', false) && !lsGet('bp.paused', false)) void sharing.current.start();
    } else sharing.current.setZones(geoZones);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoZones]);
  useEffect(() => { sharing.current?.setDirection(direction); }, [direction]);

  const startShare = () => {
    asked.current = true;
    lsSet('bp.consent', true);
    lsSet('bp.paused', false);
    void sharing.current?.start();
  };
  const accept = () => {
    asked.current = true;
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
  else if (hash === '#/plan/cross') view = <Plan sub="cross" />;
  else if (hash === '#/map' || hash === '#/routes') view = <Suspense fallback={<div className="view" />}><MapView /></Suspense>;
  else if (hash === '#/cameras') view = <Cameras />;
  else if (hash === '#/privacy' || hash === '#/terms' || hash === '#/credits') view = <Legal page={hash.slice(2) as 'privacy' | 'terms' | 'credits'} />;
  else if (hash === '#/how') view = <How />;
  else if (hash === '#/alerts') view = <Alerts />;
  else if (hash === '#/feedback') view = <Feedback from={fromScreen.current ?? 'settings'} />;
  else if (hash === '#/check') view = <Suspense fallback={<div className="view" />}><Check /></Suspense>;
  else if (hash === '#/settings') view = <Settings share={share} onShare={askShare} onPause={pause} onRenewId={renewId} onInstall={way === 'installed' ? null : () => setInstall('settings')} />;
  else view = <Home sharing={share.state === 'on' || share.state === 'verifying'} onShare={askShare} />;

  return (
    <div className="app">
      <header className="top">
        <Brand home={hash === '#/' || hash === ''} />
        <button type="button" className="dir-pill" onClick={() => setDirection(other)} aria-label={`${t[direction]}. ${t.swapDir}`}>
          <span key={direction} className="dir-label">{t[direction]}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        </button>
      </header>
      {/* Settings shows its own, next to the switch */}
      {share.state === 'denied' && hash !== '#/settings' ? <p className="banner">{t.denied}</p> : null}
      {share.state === 'error' ? <p className="banner">{t.sessionFailed}</p> : null}
      <main>
        <div key={key} className={`page page-${dir.current}`}>
          {SETTINGS_SUB.includes(hash) ? (
            <div className="view back-bar"><a href="#/settings" className="back-link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>{t.settings}</a></div>
          ) : null}
          {view}
        </div>
      </main>
      <nav className="tabs" aria-label="Main">
        {TABS.map(([href, key, d]) => {
          const active = href === '#/' ? hash === '#/' || hash === ''
            : hash === href || hash.startsWith(`${href}/`) || (href === '#/map' && hash.startsWith('#/routes')) || (href === '#/plan' && hash === '#/trends')
              || (href === '#/settings' && SETTINGS_SUB.includes(hash));
          return (
            <a key={href} href={href} aria-current={active ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
              <span>{t[key]}</span>
            </a>
          );
        })}
      </nav>
      {install && !consentOpen ? <InstallSheet from={install} onClose={closeInstall} /> : null}
      {/* always there, so screen readers announce the note when it appears; the link inside keeps its meaning */}
      <div role="status" className="install-status">{installNote ? <a className="install-note" href="#/settings" onClick={() => setInstallNote(false)}>{t.installNote}</a> : null}</div>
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
