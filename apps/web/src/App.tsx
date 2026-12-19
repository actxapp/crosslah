import { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { lsGet, lsSet, useApp } from './lib/store';
import type { Direction } from './lib/types';
import { Sharing, type ShareStatus } from './tracker/sharing';
import type { GeoZone } from './tracker/geofence';
import Home from './views/Home';
import Plan from './views/Plan';
import { RouteDetail } from './views/Routes';
import Cameras from './views/Cameras';
import Settings from './views/Settings';
import Brand from './Brand';
import TabBar from './views/TabBar';
import { PageBoundary, lazyPage } from './views/PageBoundary';
import type { Screen } from './views/Feedback';
import { sendHello, sendShareEvent } from './lib/hello';
import { SETTINGS_SUB, feedbackFrom, pageKey, tabIndex } from './lib/nav';
import { shouldInvite } from './lib/install';
import { InstallSheet, useInstallWay, type InstallResult } from './views/InstallSheet';

const DAY_MS = 86400_000;
const MapView = lazyPage(() => import('./views/MapView'));
const Check = lazyPage(() => import('./views/Check'));
// pages opened now and then load on first visit, keeping them out of everyone's first download
const Legal = lazyPage(() => import('./views/Legal'));
const How = lazyPage(() => import('./views/How'));
const Alerts = lazyPage(() => import('./views/Alerts'));
const Feedback = lazyPage(() => import('./views/Feedback'));
/** after the first load settles, fetch the on-demand pages quietly, so they open at once and still open offline later */
const warmPages = () => { if (!navigator.onLine) return; for (const f of [() => import('./views/Legal'), () => import('./views/How'), () => import('./views/Alerts'), () => import('./views/Feedback')]) f().catch(() => {}); };

function useHash() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => setH(location.hash || '#/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
}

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
  // the first-load show plays once per visit: once the times are in and it has run, pages and data changes only slide and morph
  useEffect(() => {
    if (!snapshot) return;
    const id = setTimeout(() => { document.documentElement.classList.add('settled'); (window.requestIdleCallback ?? setTimeout)(warmPages); }, 1600);
    return () => clearTimeout(id);
  }, [!!snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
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
  else if (hash === '#/privacy' || hash === '#/terms' || hash === '#/credits') view = <Suspense fallback={<div className="view" />}><Legal page={hash.slice(2) as 'privacy' | 'terms' | 'credits'} /></Suspense>;
  else if (hash === '#/how') view = <Suspense fallback={<div className="view" />}><How /></Suspense>;
  else if (hash === '#/alerts') view = <Suspense fallback={<div className="view" />}><Alerts /></Suspense>;
  else if (hash === '#/feedback') view = <Suspense fallback={<div className="view" />}><Feedback from={fromScreen.current ?? 'settings'} /></Suspense>;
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
          <PageBoundary loadText={t.pageFail} errorText={t.pageError} retry={t.retry}>{view}</PageBoundary>
        </div>
      </main>
      <TabBar hash={hash} />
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
