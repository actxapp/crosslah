// v1.6.8: "Share a picture". Today's times in seven looks (a festive one first near a holiday), or "My crossing" (the
// one under way, or the last one) in the looks that fit one crossing. The picture is made ahead of the tap: Safari only
// opens the share sheet straight from a tap. Made on the phone; nothing is sent unless the person shares it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { lsGet, lsSet, useApp } from '../lib/store';
import { platformOf } from '../lib/hello';
import { festiveFor } from '../lib/festive';
import { defaultLook, lookList, LOOK_KEY, type LookId } from '../lib/story/looks';
import { tripLookList } from '../lib/story/trip-skin';
import { loadTrips, type LiveTrip } from '../tracker/trip';
import { useAnswer } from './Home';
import { SHARE_WORDS } from '../lib/i18n-share';
import { useClosing } from '../ui';
import { saveFile, useStoryInput } from './useStoryInput';
import { phone } from '../lib/phone';
import { sheetModes, sheetStatus, type SharePick, type SheetMode } from './sheet';

type Lib = typeof import('../lib/story/index');
const RECENT_MS = 6 * 3600_000;

export default function ShareSheet({ pick, live, tripsVersion = 0, onClose }: { pick: SharePick; live: LiveTrip | null; tripsVersion?: number; onClose: () => void }) {
  const { t, lang, theme, now, mode: appMode } = useApp();
  const sw = SHARE_WORDS[lang];
  const story = useStoryInput();
  // "about N min more": the estimate for the app's current mode on that crossing and way (LTA only); none on Walk
  const m = appMode === 'walk' ? 'car' : appMode;
  const ans = useAnswer(live?.crossing ?? 'causeway', m, null, false, live?.dir);
  const parts = live && appMode !== 'walk' && ans.parts ? { bridge: ans.parts.bridge, second: ans.parts.second } : null;

  // read again each time a crossing is saved: one that ends with the sheet open becomes "My crossing"
  const last = useMemo(() => loadTrips(phone, Date.now()).at(-1) ?? null, [tripsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const modes = sheetModes(live, last, now, pick.trip);
  const [mode, setMode] = useState<SheetMode>(pick.mode);
  const shownMode: SheetMode = modes.includes(mode) ? mode : 'times';
  // the crossing pictured: the one under way; else the one picked; else the last one if it ended under 6 hours ago
  const trip = pick.trip ?? (last && now - last.end < RECENT_MS ? last : null);
  const fest = festiveFor(now);
  const list = shownMode === 'times' ? lookList(fest) : tripLookList(fest);
  const [chosen, setChosen] = useState<LookId>(() => defaultLook(fest, lsGet(LOOK_KEY, null), theme, list));
  const look = list.includes(chosen) ? chosen : defaultLook(fest, lsGet(LOOK_KEY, null), theme, list);

  const [lib, setLib] = useState<Lib | null>(null);
  useEffect(() => {
    let gone = false;
    import('../lib/story/index').then(async (l) => { await l.fontsReady(); if (!gone) setLib(l); }).catch(() => {});
    return () => { gone = true; };
  }, []);

  // what is pictured now, as a painter and a key
  const ahead = lib && live ? lib.aheadMin(live.kind, parts) : null;
  const paint = useMemo(() => {
    if (!lib) return null;
    if (shownMode === 'trip' && live && !pick.trip) {
      const lm = lib.liveModel(live, t, lang, now, ahead);
      return { key: `live|${live.start}|${live.at}|${lm.mins}|${ahead}|${look}|${lang}|${fest}`, file: lm.file, draw: (c: CanvasRenderingContext2D, l: LookId) => lib.drawLive(c, lm, l, fest), png: () => lib.livePng(lm, look, fest) };
    }
    if (shownMode === 'trip' && trip) {
      const tm = lib.tripModel(trip, lang, t);
      return { key: `trip|${trip.id}|${look}|${lang}|${fest}`, file: tm.file, draw: (c: CanvasRenderingContext2D, l: LookId) => lib.drawTrip(c, tm, l, fest), png: () => lib.tripPng(tm, look, fest) };
    }
    const sm = lib.storyModel({ ...story.input, lang }, t);
    if (!sm) return null;
    return { key: `times|${story.key}|${look}|${lang}|${fest}`, file: sm.file, draw: (c: CanvasRenderingContext2D, l: LookId) => lib.drawLook(c, sm, l, t, fest), png: () => lib.storyPng(sm, look, t, fest) };
    // story.key stands for story.input; live.at / start for the live trip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, shownMode, live?.start, live?.at, live?.kind, pick.trip, trip?.id, story.key, look, lang, t, fest, ahead, Math.floor(now / 60_000)]);

  // the PNG, made ahead of the tap; shared only when made for exactly what is on screen
  const [made, setMade] = useState<{ key: string; file: File } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!paint) return;
    let gone = false;
    paint.png().then((b) => { if (!gone) setMade({ key: paint.key, file: new File([b], paint.file, { type: 'image/png' }) }); })
      .catch(() => { if (!gone) setFailed(paint.key); });
    return () => { gone = true; };
  }, [paint]);
  const status = sheetStatus(!!lib, paint?.key ?? null, made, failed);
  const ready = status === 'ready';

  // the preview and the look chips, painted small straight from the painter
  const preview = useRef<HTMLCanvasElement>(null);
  const chips = useRef<(HTMLCanvasElement | null)[]>([]);
  useEffect(() => {
    if (!lib) return;
    if (!paint) {
      // nothing to picture: blank the preview and chips rather than leave another picture on them
      for (const cv of [preview.current, ...chips.current]) {
        const c = cv?.getContext('2d');
        if (cv && c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); }
      }
      return;
    }
    if (preview.current) lib.thumb(preview.current, (c) => paint.draw(c, look));
    list.forEach((l, i) => { const cv = chips.current[i]; if (cv) lib.thumb(cv, (c) => paint.draw(c, l)); });
  }, [lib, paint, look, list.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // a real modal dialog: the page behind can be neither scrolled, tapped nor tabbed to. Escape and a tap outside close it
  const title = useRef<HTMLHeadingElement>(null), box = useRef<HTMLDialogElement>(null);
  const [closing, close] = useClosing(() => box.current?.close()); // the dialog hands focus back to the button that opened it, then onClose
  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
    title.current?.focus();
  }, []);

  const [busy, setBusy] = useState(false);
  const share = async (how: 'share' | 'save') => {
    if (!lib || !made || !ready || busy) return;
    setBusy(true);
    try {
      if (how === 'save') saveFile(made.file);
      else await lib.shareOrSave(made.file, { nav: navigator, save: saveFile });
    } finally { setBusy(false); }
  };
  const choose = (l: LookId) => { setChosen(l); if (l !== 'festive') lsSet(LOOK_KEY, l); };
  const mobile = platformOf(navigator.userAgent) !== 'desktop';
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

  return (
    <dialog ref={box} className={`share-back${closing ? ' closing' : ''}`} aria-labelledby="h-share-sheet" onClick={close} onCancel={(e) => { e.preventDefault(); close(); }} onClose={onClose}>
      <div className="share-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="h-share-sheet" ref={title} tabIndex={-1}>{sw.sheetTitle}</h2>
          <button type="button" className="icon-btn" onClick={close} aria-label={t.installClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {modes.length > 1 ? (
          <div className="share-modes" role="group" aria-label={sw.sheetTitle}>
            {modes.map((x) => (
              <button key={x} type="button" aria-pressed={shownMode === x} onClick={() => setMode(x)}>{x === 'times' ? sw.sheetTimes : sw.sheetTrip}</button>
            ))}
          </div>
        ) : null}
        <div className="share-preview">
          <canvas ref={preview} width={Math.round(180 * dpr)} height={Math.round(320 * dpr)} role="img" aria-label={`${sw.lookLabel}: ${sw.lookNames[look]}`} />
        </div>
        <p className="share-look">{sw.lookLabel}: <b>{sw.lookNames[look]}</b></p>
        <div className="share-chips">
          {list.map((l, i) => (
            <button key={l} type="button" aria-pressed={l === look} onClick={() => choose(l)}>
              <canvas ref={(el) => { chips.current[i] = el; }} width={Math.round(27 * dpr)} height={Math.round(48 * dpr)} aria-hidden="true" />
              <span>{l === look ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg> : null}{sw.lookShort[l]}</span>
            </button>
          ))}
        </div>
        {mobile ? <p className="muted small comm-tip">{t.storyTip}</p> : null}
        {/* kept in view on short phones: the sheet scrolls under it. The location notice sits here, by the Share button,
            so it is always seen before a crossing is shared. */}
        <div className="share-actions">
          {shownMode === 'trip' ? <p className="small muted share-notice">{sw.tripNotice}</p> : null}
          {status === 'none' ? <p className="small share-none" role="status">{sw.noPicture}</p> : null}
          <button type="button" className="btn primary share-go" onClick={() => share('share')} disabled={!ready || busy}>{status === 'making' ? sw.making : t.shareShort}</button>
          <button type="button" className="link-btn share-save" onClick={() => share('save')} disabled={!ready || busy}>{sw.saveToPhone}</button>
        </div>
      </div>
    </dialog>
  );
}
