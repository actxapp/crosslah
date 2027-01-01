import { useEffect, useRef, useState } from 'react';
import { fmtTime } from '../lib/i18n';
import { useApp } from '../lib/store';
import { Pills, Updated, useClosing, PageTitle } from '../ui';
import { camerasFor, facing, savedFrame } from '../lib/cameras';
import { FRAME_SIZE } from '../lib/near';
import { LiveFrame } from './LiveFrame';
import type { CamerasDoc } from '../lib/types';

export { camerasFor };

/** Frames to step through: the last hour (permanent links), ending with the latest frame. */
function framesOf(cameras: CamerasDoc | null, id: string) {
  const hist = cameras?.history?.[id] ?? [];
  const latest = cameras?.frames.find((f) => f.id === id);
  const out = hist.map(([image, at]) => ({ image, at }));
  if (latest?.image && !out.some((f) => f.image === latest.image)) out.push({ image: latest.image, at: latest.captured_at ?? '' });
  return out;
}

export function CamViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, n, lang, network, cameras, direction } = useApp();
  // every camera for this direction; swipe or ←/→ moves between them
  const { list } = camerasFor(network?.cameras, direction);
  const ids = list.some((c) => c.id === id) ? list.map((c) => c.id) : [id];
  const [cur, setCur] = useState(id);
  const k = Math.max(0, ids.indexOf(cur));
  const cam = network?.cameras.find((c) => c.id === cur);
  const latest = cameras?.frames.find((f) => f.id === cur);
  const frames = framesOf(cameras, cur);
  const [mode, setMode] = useState<'live' | 'replay'>('live');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, close] = useClosing(() => ref.current?.close()); // closing the dialog tells the page (onClose)
  const touch = useRef<number | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal(); // removed from the page on unmount, which also ends the modal state
  }, []);
  const go = (step: number) => {
    setCur(ids[(k + step + ids.length) % ids.length]);
    setMode('live'); setPlaying(false); setZoom(null);
  };
  const last = frames.length - 1;
  useEffect(() => {
    if (!playing) return;
    frames.forEach((f) => { new Image().src = f.image; }); // warm the cache so playback is smooth
    const timer = setInterval(() => setI((x) => {
      if (x >= frames.length - 1) { setPlaying(false); return x; }
      return x + 1;
    }), 700);
    return () => clearInterval(timer);
  }, [playing, cur]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Last hour" plays the timelapse once from the start, then the slider scrubs
  const replay = () => { setMode('replay'); setI(0); setPlaying(frames.length > 1); };

  const f = frames[Math.max(0, Math.min(i, last))];
  const zoomStyle = zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined;
  return (
    <dialog ref={ref} className={`cam-viewer${closing ? ' closing' : ''}`} onClose={onClose} onCancel={(e) => { e.preventDefault(); close(); }} aria-labelledby="cv-h"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return; // the slider uses the arrow keys itself
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }}>
      <header>
        <h2 id="cv-h">{cam ? `${t[cam.crossing]} · ${n(cam.name)}` : ''}</h2>
        <button type="button" className="btn ghost" onClick={close}>{t.closeCam}</button>
      </header>
      <div className={`cv-stage${zoom ? ' zoomed' : ''}`}
        onTouchStart={(e) => { touch.current = e.touches.length === 1 ? e.touches[0].clientX : null; }}
        onTouchEnd={(e) => {
          const x0 = touch.current; touch.current = null;
          const dx = x0 == null ? 0 : e.changedTouches[0].clientX - x0;
          if (!zoom && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        }}
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom(zoom ? null : { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}>
        {mode === 'live'
          ? <LiveFrame key={cur} eager src={latest?.image} at={latest?.captured_at} fallback={savedFrame(cameras, cur)} alt={n(cam?.name)} style={zoomStyle} />
          : f ? <img {...FRAME_SIZE} src={f.image} alt={n(cam?.name)} referrerPolicy="no-referrer" style={zoomStyle} /> : <div className="cam-ph">{t.noData}</div>}
        {ids.length > 1 ? (
          <>
            <button type="button" className="cv-nav prev" onClick={() => go(-1)} aria-label={t.camPrev}>‹</button>
            <button type="button" className="cv-nav next" onClick={() => go(1)} aria-label={t.camNext}>›</button>
          </>
        ) : null}
      </div>
      {ids.length > 1 ? (
        <div className="cv-dots" aria-label={t.camCount(k + 1, ids.length)}>
          {ids.map((x) => <span key={x} className={x === cur ? 'on' : ''} />)}
        </div>
      ) : null}
      <div className="cv-bar">
        <Pills<'live' | 'replay'> label={t.camLive} value={mode}
          onChange={(v) => { if (v === 'live') { setMode('live'); setPlaying(false); } else replay(); }}
          options={[{ v: 'live', label: t.camLive }, { v: 'replay', label: t.replay, disabled: frames.length < 2 }]} />
        {mode === 'replay' ? (
          <>
            <input type="range" min={0} max={Math.max(0, last)} value={Math.min(i, last)}
              onChange={(e) => { setPlaying(false); setI(Number(e.target.value)); }} aria-label={t.replay} />
            <output className="cv-time">{f?.at ? fmtTime(f.at, lang) : '–'}</output>
          </>
        ) : null}
      </div>
      <p className="muted small">{frames.length < 2 ? t.replayNone : t.replayNote} {ids.length > 1 ? t.camSwipe : ''} Source: LTA</p>
    </dialog>
  );
}

export default function Cameras() {
  const { cameras, network, dataDown, t, n, direction, pieces: { Cam } } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const { list, first } = camerasFor(network?.cameras, direction);
  const frame = new Map(cameras?.frames.map((f) => [f.id, f]) ?? []);
  return (
    <div className="view">
      <PageTitle k="cams">{t.cameras}</PageTitle>
      <p className="muted">{t.camerasNote}</p>
      <Updated at={cameras?.generated_at} />
      {(['causeway', 'second_link'] as const).map((x) => {
        const group = list.filter((c) => c.crossing === x);
        const waiting = !network && !dataDown; // the cards' room is kept until the list comes, so nothing jumps
        if (!group.length && !waiting) return null;
        return (
          <section key={x} className="cam-group" aria-labelledby={`cg-${x}`}>
            <h2 id={`cg-${x}`} className="section-h">{t[x]}</h2>
            <div className="cams">
              {waiting ? [0, 1, 2].map((k) => (
                <div key={k} className={Cam && !k && x === 'causeway' ? 'cam-own' : 'cam'} aria-hidden="true">
                  <div className="cam-ph" />
                  <div className="cam-cap"><strong>&nbsp;</strong><span className="cam-facing">&nbsp;</span></div>
                </div>
              )) : null}
              {group.map((c) => {
                const f = frame.get(c.id);
                const way = facing(c), live = <LiveFrame src={f?.image} at={f?.captured_at} fallback={savedFrame(cameras, c.id)} />;
                const say = `${t.camOpen}: ${n(c.name)}, ${t.camFacing[way]}`;
                // the first one at the Causeway, drawn the look's own way (Dial: round, with the last hour on a ring)
                if (Cam && x === 'causeway' && c === group[0]) return <Cam key={c.id} name={n(c.name)} about={`${first.has(c.id) ? `${t.checkFirst} · ` : ''}${t.camFacing[way]}`} frames={framesOf(cameras, c.id)} live={live} open={say} onOpen={() => setOpen(c.id)} />;
                return (
                  <figure key={c.id} className={`cam${first.has(c.id) ? ' first' : ''}`}>
                    <button type="button" className="cam-open" onClick={() => setOpen(c.id)} aria-label={say}>
                      {live}
                      {first.has(c.id) ? <span className="cam-badge">{t.checkFirst}</span> : null}
                    </button>
                    <figcaption>
                      <strong>{n(c.name)}</strong>
                      <span className={`cam-facing${way === 'both' || way === direction ? ' yours' : ''}`}>{t.camFacing[way]}</span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </section>
        );
      })}
      <p className="muted small">{cameras?.attribution ?? 'Source: LTA'}{cameras?.mock ? ' (mock)' : ''}</p>
      {open ? <CamViewer id={open} onClose={() => setOpen(null)} /> : null}
      <section className="note">
        <h2 className="section-h">{t.myCams}</h2>
        <p className="cam-out">
          <a href="https://itrafik.mbjb.gov.my/itrafik/list_cctv" target="_blank" rel="noopener noreferrer">MBJB i-Trafik ↗</a>
          <a href="https://www.jalanow.com/" target="_blank" rel="noopener noreferrer">jalanow.com ↗</a>
        </p>
        <p className="muted small">{t.myCamsNote}</p>
      </section>
    </div>
  );
}
