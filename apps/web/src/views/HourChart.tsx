// The one hour-by-hour chart (Plan's day, Trends' checkpoint queues): same bars, colours, axis and reading.
// The whole plot is one tap target: a tap or drag picks the nearest hour, arrow keys step through them.
import { useEffect, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { hourLabel } from '../lib/i18n';
import type { Level } from '../lib/levels';
import { useApp } from '../lib/store';

/** est: striped (not measured, and not the short forecast). say: what the bar is when it is not a time that was shown or recorded
 *  ("usual", "forecast"): after its minutes, and a ~ before them */
export type HourBar = { h: number; m: number | null; level: Level; est?: boolean; past?: boolean; say?: string };

export function HourChart({ bars, now, label, above, onPick, what, rest, spans }: {
  bars: HourBar[];
  /** the current hour, marked "Now"; null on another day */
  now: number | null;
  /** what the chart shows, for screen readers */
  label: string;
  /** shown between the reading and the plot (Plan's rain row) */
  above?: ReactNode;
  onPick?: (h: number | null) => void;
  /** what is charted: when it changes the picked hour is let go, and the bars glide to the new day (never a `key`,
   *  which would draw them afresh) */
  what: string;
  /** the hour read out while none is picked; without it, the slowest and the quickest */
  rest?: number | null;
  /** names under the axis for stretches of bars, in order: [name, number of bars] */
  spans?: [string, number][];
}) {
  const { t, lang } = useApp();
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => setSel(null), [what]);
  const vals = bars.flatMap((b) => (b.m == null ? [] : [b.m]));
  const top = Math.max(10, Math.ceil(Math.max(...vals, 0) / 10) * 10);
  const pick = (i: number | null) => { setSel(i); onPick?.(i == null ? null : bars[i]!.h); };
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * bars.length)));
  };
  const nowIdx = now == null ? -1 : bars.findIndex((b) => b.h === now);
  const restIdx = rest == null ? -1 : bars.findIndex((b) => b.h === rest && b.m != null);
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Escape') { pick(null); return; }
    if (!step) return;
    e.preventDefault();
    pick(sel == null ? (nowIdx >= 0 ? nowIdx : Math.max(0, restIdx)) : Math.min(bars.length - 1, Math.max(0, sel + step)));
  };
  const peak = vals.length ? bars.reduce((a, b) => ((b.m ?? -1) > (a.m ?? -1) ? b : a)) : null;
  const quick = vals.length ? bars.reduce((a, b) => (b.m != null && (a.m == null || b.m < a.m) ? b : a)) : null;
  const read = sel != null ? bars[sel]! : restIdx >= 0 ? bars[restIdx]! : null;
  const ticks = bars.filter((b) => b.h % 6 === 0 || b.h === 23).map((b) => b.h);
  let from = 0;
  return (
    <div className="hour-chart">
      <p className="hour-read" aria-live="polite">
        {read ? (
          <><strong>{hourLabel(read.h, lang)}</strong> {read.m == null ? t.noData : <><b>{read.say ? '~' : ''}{Math.round(read.m)}</b> {t.min}{read.level && !read.past ? <> · {t.level[read.level]}</> : null}</>}{read.say && read.m != null ? <span className="muted"> · {read.say}</span> : null}</>
        ) : peak && quick ? (
          <>{t.peakAt} <strong>{hourLabel(peak.h, lang)}</strong> <span className="muted">~{Math.round(peak.m!)} {t.min}</span> &nbsp; {t.quickAt} <strong>{hourLabel(quick.h, lang)}</strong> <span className="muted">~{Math.round(quick.m!)} {t.min}</span></>
        ) : <span className="muted">{t.noDayData}</span>}
      </p>
      {above}
      <div className="hour-bars" role="slider" tabIndex={0} aria-label={label}
        aria-valuemin={bars[0]?.h ?? 0} aria-valuemax={bars[bars.length - 1]?.h ?? 23} aria-valuenow={read?.h ?? now ?? bars[0]?.h ?? 0}
        aria-valuetext={read ? `${hourLabel(read.h, lang)}: ${read.m == null ? t.noData : `${Math.round(read.m)} ${t.min}`}${read.say ? `, ${read.say}` : ''}` : t.tapBar}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); pick(at(e)); }}
        onPointerMove={(e) => { if (e.buttons) pick(at(e)); }}
        onKeyDown={key}>
        <span className="hour-top" aria-hidden="true">{top} {t.min}</span>
        {bars.map((b, i) => (
          <span key={b.h} aria-hidden="true"
            className={`hb ${b.m == null ? 'none' : b.past ? 'past' : `s${b.level}`}${b.est ? ' est' : ''}${sel === i ? ' sel' : ''}`}
            style={{ height: `${b.m == null ? 4 : Math.max(6, (b.m / top) * 100)}%`, animationDelay: `${i * 20}ms` }} />
        ))}
        {nowIdx >= 0 ? <span className="seek now" aria-hidden="true" style={{ left: `calc(${(nowIdx / bars.length) * 100}% - 3px)`, width: `calc(${100 / bars.length}% + 6px)` }}><b>{t.nowTag}</b></span> : null}
      </div>
      <div className="hour-axis" aria-hidden="true">
        {ticks.map((h) => <span key={h} className={h === 23 ? 'end' : ''} style={h === 23 ? undefined : { left: `${((bars.findIndex((b) => b.h === h) + 0.5) / bars.length) * 100}%` }}>{hourLabel(h, lang)}</span>)}
      </div>
      {spans ? (
        <div className="hour-spans" aria-hidden="true">
          {spans.map(([name, n]) => {
            if (n < 1) return null;
            const left = from; from += n;
            // a name longer than its stretch would run into the next one: the line alone marks it, a tap says it
            return <span key={name} style={{ left: `${(left / bars.length) * 100}%`, width: `calc(${(n / bars.length) * 100}% - 3px)` }}>{name.length <= n * 2.5 ? name : null}</span>;
          })}
        </div>
      ) : null}
    </div>
  );
}
