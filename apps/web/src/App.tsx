import { DirHint } from './views/DirHint';
import { DirNote, type AutoNote } from './views/DirNote';
import { LookNote } from './views/LookNote';
import { QuickButtons } from './views/QuickButtons';
import { LOOK_WORDS } from './lib/i18n-looks';
import { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { lsGet, lsSet, useApp } from './lib/store';
import type { Direction } from './lib/types';
import { Sharing, shareFailed, type ShareStatus } from './tracker/sharing';
import type { GeoZone } from './tracker/geofence';
import Home from './views/Home';
import Brand from './Brand';
import TabBar from './views/TabBar';
import { PageBoundary, lazyPage } from './views/PageBoundary';
import { PageSkeleton } from './ui';
import { useScrollKeep } from './lib/useScrollKeep';
import type { Screen } from './views/Feedback';
import { useFeedback } from './lib/feedback';
import { ShareChoice } from './lib/sharechoice';
import { sendHello, sendShareEvent } from './lib/hello';
import { SETTINGS_SUB, feedbackFrom, pageKey, tabIndex } from './lib/nav';
import { shouldInvite } from './lib/install';
import { askDue, shouldAsk } from './lib/ask';
import { InstallSheet, useInstallWay, type InstallResult } from './views/InstallSheet';
import { autoDirection, autoKnown, sideFromPermission } from './lib/autodir';
import type { Side } from './lib/side';

// out of the first download since v2.0.0: the look's own pieces took their room
const Cameras = lazyPage(() => import('./views/Cameras'));
const RouteDetail = lazyPage(() => import('./views/Routes'));
const MapView = lazyPage(() => import('./views/MapView'));
const Plan = lazyPage(() => import('./views/Plan'));
const Check = lazyPage(() => import('./views/Check'));
// pages opened now and then load on first visit, keeping them out of everyone's first download
const Legal = lazyPage(() => import('./views/Legal'));
const How = lazyPage(() => import('./views/How'));
const Alerts = lazyPage(() => import('./views/Alerts'));
const Feedback = lazyPage(() => import('./views/Feedback'));
// Settings loads on demand (v1.3.0: keeps the first file under its budget); warmed with the others below
const Settings = lazyPage(() => import('./views/Settings'));
/** after the first load settles, fetch the on-demand pages quietly, so they open at once and still open offline later */
const warmPages = () => { if (!navigator.onLine) return; for (const f of [() => import('./views/Cameras'), () => import('./views/Routes'), () => import('./views/Legal'), () => import('./views/How'), () => import('./views/Alerts'), () => import('./views/Feedback'), () => import('./views/Settings'), () => import('./views/Trends')]) f().catch(() => {}); };

function useHash() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => setH(location.hash || '#/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
}

/** `newLook`: tell this visitor about the new look (main.tsx asked before anything was written to the phone) */
export default function App({ newLook }: { newLook: boolean }) {
  const { t, direction, setDirection, network, lang, themePref, look, snapshot, autoDir, dirKnown, netFailed } = useApp();
  // checkpoints and bridges, [lat, lng]: near one, opening the app says nothing about the direction
  const checkpoints = useMemo(() => (network?.zones.features ?? []).map((f) => f.properties)
    .filter((p) => p.kind === 'ciq_arrival' || p.kind === 'ciq_departure' || p.kind === 'bridge').map((p): [number, number] => [p.lat, p.lng]), [network]);
  const ckRef = useRef(checkpoints);
  ckRef.current = checkpoints;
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
  useScrollKeep(hash, key);
  // usage count: once per open, no ID (lib/hello.ts)
  useEffect(() => {
    sendHello({ lang, theme: themePref, sharing: lsGet('bp.consent', false) && !lsGet('bp.paused', false), look });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const other: Direction = direction === 'sg_to_jb' ? 'jb_to_sg' : 'sg_to_jb';
  const toWhere = direction === 'sg_to_jb' ? LOOK_WORDS[lang].toJb : LOOK_WORDS[lang].toSg;
  const unsent = useFeedback();
  const [share, setShare] = useState<ShareStatus>({ state: 'off', zone: null, pending: 0, trip: null });
  // First-visit prompt: shown until answered; after "Not now" it may ask again after a week.
  // It waits for the visitor's first move (a tap on the board, another tab, or a scroll past the board), not first paint.
  const [due] = useState(() => askDue({ consent: lsGet('bp.consent', false), askedAt: lsGet<number>('bp.askedAt', 0), now: Date.now() }));
  const [consentOpen, setConsentOpen] = useState(false);
  useEffect(() => {
    if (!due) return;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      setConsentOpen(shouldAsk({ consent: lsGet('bp.consent', false), askedAt: lsGet<number>('bp.askedAt', 0), interacted: true, now: Date.now() }));
      stop();
    };
    const onDown = (e: PointerEvent) => { if ((e.target as Element | null)?.closest?.('.board')) go(); };
    const onScroll = () => { const b = document.querySelector('.board'); if (b && b.getBoundingClientRect().bottom < 0) go(); };
    const stop = () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('hashchange', go); window.removeEventListener('scroll', onScroll); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('hashchange', go);
    window.addEventListener('scroll', onScroll, { passive: true });
    return stop;
  }, [due]);
  // Add to home screen: invited once per device, never in a visit where the location popup is due (one popup per visit)
  const way = useInstallWay();
  const otherPopup = useRef(due);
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

  // the pill follows the side of the border the phone is on (lib/autodir.ts); a short line says why
  const [dirNote, setDirNote] = useState<AutoNote | null>(null);
  const [dirTapped, setDirTapped] = useState(false);
  const undoTo = useRef<Direction | null>(null);
  const [autoDone, setAutoDone] = useState(false);
  const applyAuto = (side: Side | null, inZone: boolean, tripOpen: boolean) => {
    const i = { side, current: direction, manualAt: lsGet<number>('bp.dirManualAt', 0), now: Date.now(), tripOpen, inZone, enabled: autoDir };
    const d = autoDirection(i);
    if (!d) {
      if (!dirKnown && autoKnown(i)) setDirection(direction, 'auto'); // already the right way: no need to ask
      return;
    }
    undoTo.current = direction;
    setDirection(d, 'auto');
    setDirNote({ id: Date.now(), text: t.autoSwitched(t[d], side === 'sg' ? t.inSingapore : t.inJohor) });
  };
  const autoRef = useRef(applyAuto);
  autoRef.current = applyAuto;
  const ckReady = checkpoints.length > 0;
  useEffect(() => {
    // on open (once the checkpoints are known, to stay quiet near them), and back on screen after 30 min or more:
    // one position, only if location is already allowed
    if (!ckReady) return;
    let hiddenAt = 0;
    const check = () => void sideFromPermission(ckRef.current)
      .then((s) => autoRef.current(s, false, sharing.current?.tripOpen ?? false))
      .finally(() => setAutoDone(true));
    check();
    const vis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= 30 * 60_000) check();
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [ckReady]);
  // Undo: back to the way it was, as your own choice (so it holds for 3 hours)
  const undoAuto = () => {
    if (undoTo.current) setDirection(undoTo.current);
    undoTo.current = null;
    setDirNote(null);
    document.querySelector<HTMLElement>('.dir-pill')?.focus(); // the button is going: keep focus on the direction
  };
  // a finished crossing: Home and Now read the trips from the phone again
  const [tripsVersion, setTripsVersion] = useState(0);
  const snapRef = useRef(snapshot);
  snapRef.current = snapshot;
  const zoneProps = useMemo(() => new Map(network?.zones.features.map((f) => [f.properties.id, f.properties]) ?? []), [network]);

  const geoZones: GeoZone[] = useMemo(
    () => network?.zones.features.map((f) => ({ id: f.properties.id, dir: f.properties.dir, geom: f.geometry })) ?? [],
    [network],
  );
  const [choice] = useState(() => new ShareChoice((paused) => lsSet('bp.paused', paused), sendShareEvent));
  useEffect(() => {
    if (!geoZones.length) return;
    if (!sharing.current) {
      sharing.current = new Sharing(geoZones, direction);
      sharing.current.onChange = (x) => { choice.state(x.state); setShare(x); };
      sharing.current.onTrip = () => setTripsVersion((v) => v + 1);
      sharing.current.onSide = (s, inZone, open) => autoRef.current(s, inZone, open);
      sharing.current.published = (z) => !!snapRef.current?.zones?.[z];
      // counted only when the user turned sharing on and the phone then gave a location
      sharing.current.onGranted = () => choice.started();
      if (lsGet('bp.consent', false) && !lsGet('bp.paused', false)) void sharing.current.start();
    } else sharing.current.setZones(geoZones);
    sharing.current.setProps(zoneProps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoZones, zoneProps]);
  useEffect(() => { sharing.current?.setDirection(direction); }, [direction]);

  const startShare = () => {
    lsSet('bp.consent', true);
    choice.on();
    if (sharing.current) void sharing.current.start();
    else setShare((x) => ({ ...x, state: 'verifying' })); // the area list is still loading: it starts when that is in
  };
  const accept = () => { setConsentOpen(false); startShare(); };
  // the area list did not load, so sharing cannot start
  const stuck = share.state === 'verifying' && !network && netFailed;
  useEffect(() => { if (stuck) { choice.state('error'); setShare((x) => ({ ...x, state: 'error' })); } }, [stuck, choice]);
  const later = () => { lsSet('bp.askedAt', Date.now()); setConsentOpen(false); };
  const pause = () => {
    choice.off();
    if (sharing.current) sharing.current.pause();
    else setShare((x) => ({ ...x, state: 'paused' }));
  };
  // "Help by sharing my wait" on Now: straight on for someone who agreed before, else the consent sheet
  const askShare = () => (lsGet('bp.consent', false) ? startShare() : setConsentOpen(true));
  const denied = share.state === 'denied';
  useEffect(() => { if (denied) sendShareEvent('share_denied'); }, [denied]);
  const renewId = async () => {
    const ok = await (sharing.current?.renewId() ?? Promise.resolve(false));
    if (ok) setTripsVersion((v) => v + 1);
    return ok;
  };

  // something shown as done did not work (or Cloudflare needs a tick): the lines saying so stay under the header for
  // 8 seconds however far down the page is, then go back to their place at the top
  const fbLine = hash === '#/feedback' ? null : unsent.asking ? t.fbTick : unsent.step === 'failed' && !unsent.seen ? (unsent.why === 'busy' ? t.fbTooMany : t.fbErr) : null;
  const shareLine = hash === '#/settings' || !shareFailed(share.state) ? null : share.state === 'denied' ? t.denied : t.sessionFailed;
  // pinned by what has just happened, not by which page is open or by an older line that is still there
  const shareNews = shareFailed(share.state) ? share.state : '';
  const fbNews = unsent.asking ? 'ask' : unsent.step === 'failed' ? `${unsent.n}` : '';
  const last = useRef({ shareNews: '', fbNews: '' });
  const [pinned, setPinned] = useState(0);
  useEffect(() => {
    const was = last.current;
    last.current = { shareNews, fbNews };
    if ((shareNews && shareNews !== was.shareNews) || (fbNews && fbNews !== was.fbNews)) setPinned((n) => n + 1);
  }, [shareNews, fbNews]);
  useEffect(() => {
    if (!pinned) return;
    const id = setTimeout(() => setPinned(0), 8000);
    return () => clearTimeout(id);
  }, [pinned]);

  let view;
  if (hash.startsWith('#/routes/')) view = <Suspense fallback={<PageSkeleton />}><RouteDetail id={decodeURIComponent(hash.slice(9))} /></Suspense>;
  else if (hash === '#/plan') view = <Suspense fallback={<PageSkeleton />}><Plan sub="trip" /></Suspense>;
  else if (hash === '#/plan/trends' || hash === '#/trends') view = <Suspense fallback={<PageSkeleton />}><Plan sub="trends" /></Suspense>;
  else if (hash === '#/plan/after') view = <Suspense fallback={<PageSkeleton />}><Plan sub="after" /></Suspense>;
  else if (hash === '#/plan/cross') view = <Suspense fallback={<PageSkeleton />}><Plan sub="cross" /></Suspense>;
  else if (hash === '#/map' || hash === '#/routes') view = <Suspense fallback={<PageSkeleton />}><MapView /></Suspense>;
  else if (hash === '#/cameras') view = <Suspense fallback={<PageSkeleton />}><Cameras /></Suspense>;
  else if (hash === '#/privacy' || hash === '#/terms' || hash === '#/credits') view = <Suspense fallback={<PageSkeleton />}><Legal page={hash.slice(2) as 'privacy' | 'terms' | 'credits'} /></Suspense>;
  else if (hash === '#/how') view = <Suspense fallback={<PageSkeleton />}><How /></Suspense>;
  else if (hash === '#/alerts') view = <Suspense fallback={<PageSkeleton />}><Alerts /></Suspense>;
  else if (hash === '#/feedback') view = <Suspense fallback={<PageSkeleton />}><Feedback from={fromScreen.current ?? 'settings'} /></Suspense>;
  else if (hash === '#/check') view = <Suspense fallback={<PageSkeleton />}><Check /></Suspense>;
  else if (hash === '#/settings') view = <Suspense fallback={<PageSkeleton />}><Settings share={share} onShare={askShare} onPause={pause} onRenewId={renewId} onInstall={way === 'installed' ? null : () => setInstall('settings')} /></Suspense>;
  else view = <Home sharing={share.state === 'on' || share.state === 'verifying'} onShare={askShare} tripsVersion={tripsVersion} live={share.trip} />;

  return (
    <div className="app">
      <header className="top">
        <Brand home={hash === '#/' || hash === ''} />
        <QuickButtons />
        <button type="button" className="dir-pill" onClick={() => { setDirection(other); setDirNote(null); undoTo.current = null; setDirTapped(true); }} aria-label={`${toWhere}: ${t[direction]}. ${t.swapDir}`}>
          <span key={direction} className="dir-label">{toWhere}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        </button>
      </header>
      <DirNote note={dirNote} onUndo={undoAuto} onDone={() => setDirNote(null)} />
      <DirHint hide={dirTapped} />
      <LookNote due={newLook} />
      {/* Settings and Feedback show their own, next to the switch and Send */}
      <div className={`notes${pinned ? ' pinned' : ''}`}>
        {shareLine ? <p className="banner" role="alert">{shareLine}</p> : null}
        {fbLine ? <p className="banner" role="alert"><a href="#/feedback">{t.feedbackLink}</a>: {fbLine}</p> : null}
      </div>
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
