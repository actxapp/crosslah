import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtTime } from './lib/i18n';
import { confText } from './lib/live';
import { useApp } from './lib/store';
import type { JourneyLive, JourneyOption, Reason } from './lib/types';

export function Level({ level, typical }: { level: number | null | undefined; typical?: number | null }) {
  const { t } = useApp();
  if (!level) {
    return (
      <span className="lvl lvl-0" title={t.noData}>
        {t.noData}
        {typical ? <em> · {t.typically.toLowerCase()} {t.level[typical].toLowerCase()}</em> : null}
      </span>
    );
  }
  return (
    <span className={`lvl lvl-${level}`}>
      <i aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <b key={i} className={i <= level ? 'on' : ''} />)}</i>
      {t.level[level]}
    </span>
  );
}

/** Seconds until the next poll, ticking each second. Hidden when the page is not polling. */
export function Countdown() {
  const { t, nextPoll } = useApp();
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  if (!nextPoll) return null;
  const s = Math.max(0, Math.ceil((nextPoll - Date.now()) / 1000));
  return (
    <span className="countdown" title={t.refreshIn(s)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" /><circle className="arc" cx="10" cy="10" r="8" style={{ strokeDashoffset: `${(s / 60) * 50.3}` }} /></svg>
      <span aria-hidden="true">{s}s</span>
    </span>
  );
}

export function Updated({ at, loading, countdown }: { at: string | null | undefined; loading?: boolean; countdown?: boolean }) {
  const { t, lang, now } = useApp();
  const [fresh, setFresh] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!at) return;
    setFresh(true);
    const id = setTimeout(() => setFresh(false), 2400);
    return () => clearTimeout(id);
  }, [at]);
  if (!at) return loading ? <p className="updated"><i className="sk sk-inline" aria-hidden="true" /><span className="sr">{t.loading}</span></p> : <p className="updated stale">{t.noData}</p>;
  const age = Math.round((now - new Date(at).getTime()) / 60_000);
  const stale = age > 3;
  return (
    <p className={`updated ${stale ? 'stale' : ''}`} role={stale ? 'status' : undefined}>
      <i className={`live-dot${fresh ? ' fresh' : ''}`} aria-hidden="true" />
      {t.updated} {fmtTime(at, lang)}
      {age >= 1 ? ` · ${t.minAgo(age)}` : ''}
      {countdown ? <Countdown /> : null}
      {stale ? <span className="stale-note"> {navigator.onLine ? t.stale : t.offline}</span> : null}
    </p>
  );
}

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from the previous value to the new one and flags the change, so a refresh reads as news. */
function useCountUp(target: number | null): [number | null, boolean] {
  const [shown, setShown] = useState(target);
  const [bumped, setBumped] = useState(false);
  const prev = useRef(target);
  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (target == null || from == null || from === target || reduceMotion()) { setShown(target); return; }
    setBumped(true);
    const t0 = performance.now(), dur = 700;
    let raf = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setShown(from + (target - from) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    });
    const off = setTimeout(() => setBumped(false), 1600);
    return () => { cancelAnimationFrame(raf); clearTimeout(off); };
  }, [target]);
  return [shown, bumped];
}

/** How long sheets and folds take to leave or open; at once for people who ask for less motion. */
export const motionMs = (ms: number) => (reduceMotion() ? 0 : ms);

/** A sheet that leaves the way it came: `close()` plays the exit, then `done` takes it off the page. */
export function useClosing(done: () => void, ms = 200): [boolean, () => void] {
  const [closing, setClosing] = useState(false);
  const last = useRef(done);
  last.current = done;
  const id = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (id.current) clearTimeout(id.current); }, []);
  const close = useCallback(() => {
    if (id.current) return; // already leaving
    setClosing(true);
    id.current = setTimeout(() => last.current(), motionMs(ms));
  }, [ms]);
  return [closing, close];
}

/** Content that opens and shuts by its height (v1.6.9), so what is under it glides instead of jumping. Its children
 *  are there only while open, or stay once opened with `keep` (a typed amount survives a close). */
export function Reveal({ id, open, keep, className = '', children }: { id: string; open: boolean; keep?: boolean; className?: string; children: ReactNode }) {
  const [here, setHere] = useState(open), [wide, setWide] = useState(open), [still, setStill] = useState(open);
  useEffect(() => {
    setStill(false);
    if (open) {
      setHere(true);
      let b = 0;
      const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setWide(true)); }); // one painted frame shut, then open
      const done = setTimeout(() => setStill(true), motionMs(300)); // focus rings may spill out once it rests
      return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); clearTimeout(done); };
    }
    setWide(false);
    if (keep) return;
    const gone = setTimeout(() => setHere(false), motionMs(260));
    return () => clearTimeout(gone);
  }, [open, keep]);
  return (
    <div id={id} className={`reveal${wide ? ' open' : ''}${still && open ? ' still' : ''}`} inert={!open || undefined}>
      <div className={`reveal-in ${className}`}>{here ? children : null}</div>
    </div>
  );
}

export function Minutes({ m, big }: { m: number | null | undefined; big?: boolean }) {
  const { t } = useApp();
  const target = m == null ? null : Math.round(m);
  const [shown, bumped] = useCountUp(target);
  if (target == null || shown == null) return <span className={big ? 'mins big none' : 'mins none'}>–</span>;
  return (
    <span className={`mins${big ? ' big' : ''}${bumped ? ' bump' : ''}`} aria-label={`${target} ${t.min}`}>
      <span aria-hidden="true">{Math.round(shown)}</span>
      <small aria-hidden="true">{t.min}</small>
    </span>
  );
}

const Sk = ({ w, h, className = '' }: { w: string; h: number; className?: string }) => <i className={`sk ${className}`} style={{ width: w, height: h }} />;

/** Now while the times load: the board and the card under it in their own shapes, so the real ones simply take over. */
export function BoardSkeleton() {
  return (
    <>
      <div className="board sk-board" aria-hidden="true">
        {[0, 1].map((i) => <div key={i} className="sk-line-row"><Sk w="32%" h={34} />{[0, 1, 2, 3].map((k) => <Sk key={k} w="12%" h={28} />)}</div>)}
        <div className="sk-line-row"><Sk w="70%" h={14} /></div>
        <div className="sk-line-row"><Sk w="56%" h={30} /><Sk w="20%" h={36} /></div>
      </div>
      <NowCardSkeleton />
    </>
  );
}
/** The card under the board, as tall as the real one (a bus card is shorter): what is under it starts where it will stay. */
function NowCardSkeleton() {
  const { mode } = useApp();
  return (
    <div className={`hero sk-card sk-now${mode === 'bus' ? ' bus' : ''}`} aria-hidden="true">
      <div className="sk-line-row"><Sk w="46%" h={22} /><Sk w="24%" h={26} /></div>
      <Sk w="58%" h={20} /><Sk w="100%" h={14} />
      <div className="sk-line-row">{[0, 1, 2].map((k) => <Sk key={k} w="28%" h={44} />)}</div>
      <Sk w="44%" h={22} /><Sk w="76%" h={16} /><Sk w="100%" h={34} />
    </div>
  );
}
export function CardSkeleton() {
  return (
    <div className="hero sk-card" aria-hidden="true">
      <div className="sk-line-row"><Sk w="46%" h={22} /><Sk w="24%" h={26} /></div>
      <Sk w="58%" h={16} /><Sk w="100%" h={14} /><Sk w="82%" h={34} />
    </div>
  );
}
/** A page still being fetched: shows only after a short wait, so a quick one never flashes grey. */
export function PageSkeleton() {
  const { t } = useApp();
  return <div className="view page-sk" role="status"><span className="sr-only">{t.loading}</span><Sk w="100%" h={50} className="sk-tab" /><CardSkeleton /><CardSkeleton /></div>;
}

const LEG_CLASS: Record<string, string> = { wait: 'wait', ride: 'ride', ciq: 'ciq', bridge: 'bridge', walk: 'walk' };
/** The signature element: the trip as a strip, each leg sized by its minutes. */
export function Strip({ option, live }: { option: JourneyOption; live: JourneyLive | undefined }) {
  const { t, n, zone } = useApp();
  const mins = live?.[3] ?? [];
  const total = mins.reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="strip" role="img" aria-label={option.legs.map((l, i) => `${t[l.t as 'wait']} ${Math.round(mins[i] ?? 0)} ${t.min}`).join(', ')}>
      {option.legs.map((l, i) => {
        const w = ((mins[i] ?? 0) / total) * 100;
        const label = 'z' in l ? n(zone(l.z)?.name) : t[l.t as 'ride'];
        return (
          <span key={i} className={`leg ${LEG_CLASS[l.t]} ${live?.[4]?.[i] === 'l' ? 'live' : ''}`} style={{ flexGrow: Math.max(w, 2) }} title={`${label}: ${Math.round(mins[i] ?? 0)} ${t.min}`}>
            {w > 14 ? <small>{Math.round(mins[i] ?? 0)}</small> : null}
          </span>
        );
      })}
    </div>
  );
}

export function StripLegend() {
  const { t } = useApp();
  return (
    <p className="strip-legend">
      {(['wait', 'ride', 'ciq', 'bridge', 'walk'] as const).map((k) => (
        <span key={k}><i className={`leg ${k}`} />{k === 'ciq' ? t.ciqQueue : t[k]}</span>
      ))}
      <span className="legend-src"><i className="leg wait live" />{t.legendLive}</span>
      <span><i className="leg wait est" />{t.legendEstimate}</span>
    </p>
  );
}

export function ReasonLine({ reason, routes: ids }: { reason: Reason | undefined; routes?: string[] }) {
  const { t, n, zone, routes } = useApp();
  if (!reason) return null;
  if (!('z' in reason)) {
    // when it runs: each route's first and last bus
    const hours = (ids ?? []).flatMap((id) => { const r = routes?.routes.find((x) => x.id === id); return r?.hours ? [t.runsHours(id, r.hours[0], r.hours[1])] : []; });
    return <p className="reason">{reason.t === 'peak_only' ? t.reasonPeakOnly : t.reasonNotRunning}{hours.length ? ` · ${hours.join(' · ')}` : ''}</p>;
  }
  const name = n(zone(reason.z)?.name);
  return <p className="reason">{reason.t === 'ciq' ? t.reasonCiq(name, reason.m) : t.reasonWait(name, reason.m)}</p>;
}

export function Confidence({ live }: { live: JourneyLive | undefined }) {
  const { t } = useApp();
  if (!live) return null;
  return <p className={`conf conf-${({ h: 'high', m: 'medium', l: 'low' } as const)[live[1]]}`}>{confText(live, t)}</p>;
}

export function FavButton({ kind, id }: { kind: 'route' | 'option'; id: string }) {
  const { isFav, toggleFav, t } = useApp();
  const on = isFav({ kind, id });
  return (
    <button type="button" className={`fav ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? t.removeFav : t.addFav} onClick={() => toggleFav({ kind, id })}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z" /></svg>
    </button>
  );
}

/** Pill switch in the app's look: equal segments, a mark that slides to the chosen one. */
export function Pills<V extends string>({ value, options, onChange, label }: { value: V; options: { v: V; label: ReactNode; lang?: string; disabled?: boolean }[]; onChange: (v: V) => void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.v === value));
  return (
    <div className="pills" role="radiogroup" aria-label={label} style={{ ['--n' as string]: options.length, ['--i' as string]: i }}>
      <span className="pills-mark" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" lang={o.lang} aria-checked={value === o.v} disabled={o.disabled} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

/** On/off switch. It moves at once; whoever owns it puts it back, with a message, if the change fails. */
export function Switch({ on, onChange, label, describedBy }: { on: boolean; onChange: (on: boolean) => void; label: string; describedBy?: string }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} aria-describedby={describedBy}
      onClick={() => onChange(!on)}>
      <i aria-hidden="true" />
    </button>
  );
}

/** Small dependency-free line chart; colours come from CSS variables so it follows the theme. */
export function LineChart({ series, height = 140, unit, label }: { series: { pts: [number, number][]; cls: string; name: string }[]; height?: number; unit: string; label: string }) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return null;
  const W = 600, H = height, P = 28;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(10, ...ys) * 1.1;
  const X = (x: number) => P + ((x - x0) / Math.max(1, x1 - x0)) * (W - P - 6);
  const Y = (y: number) => H - 18 - (y / y1) * (H - 30);
  const ticks = [0, Math.round(y1 / 2), Math.round(y1)];
  const days: number[] = [];
  for (let d = Math.ceil(x0 / 86400) * 86400 - 8 * 3600; d < x1; d += 86400) if (d > x0) days.push(d);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="none">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={P} x2={W} y1={Y(v)} y2={Y(v)} className="grid" />
          <text x={2} y={Y(v) + 4} className="tick">{v}</text>
        </g>
      ))}
      {days.map((d) => (
        <g key={d}>
          <line x1={X(d)} x2={X(d)} y1={8} y2={H - 18} className="grid day" />
          <text x={X(d) + 3} y={H - 4} className="tick">{new Date(d * 1000).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'Asia/Singapore' })}</text>
        </g>
      ))}
      {series.map((s) => (
        <polyline key={s.name} className={`line ${s.cls}`} points={s.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')} />
      ))}
      <text x={W - 4} y={12} className="tick" textAnchor="end">{unit}</text>
    </svg>
  );
}

/** A page's heading. Answer makes a sentence of it ("See for yourself."); the page's own name is still read out first. */
export function PageTitle({ k, children }: { k: 'cams' | 'set' | 'alerts' | 'how'; children: string }) {
  const { lang, pieces: { titles } } = useApp();
  return <h1 className="view-h">{titles ? <><span className="sr-only">{children}: </span>{titles(lang)[k]}</> : children}</h1>;
}
