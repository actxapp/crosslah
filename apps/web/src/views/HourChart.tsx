// The one hour-by-hour chart (Plan's usual day, Trends' day and checkpoint queues): same bars, colours, axis and reading.
// The whole plot is one tap target: a tap or drag picks the nearest hour, arrow keys step through them.
import { useEffect, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { hourLabel } from '../lib/i18n';
import type { Level } from '../lib/levels';
import { useApp } from '../lib/store';
import { pastRange } from '../lib/pastweeks';

export type HourBar = { h: number; m: number | null; level: Level; est?: boolean; past?: boolean };

export function HourChart({ bars, now, label, above, onPick, past, pastDay, what }: {
  bars: HourBar[];
  /** the current hour, marked "Now"; null on another day */
  now: number | null;
  /** what the chart shows, for screen readers */
  label: string;
  /** shown between the reading and the plot (Plan's rain row) */
  above?: ReactNode;
  onPick?: (h: number | null) => void;
  /** v1.6.0: by hour of the day, the minutes at that hour on the same weekday 1, 2 and 3 weeks ago (pastWeeks) */
  past?: (number | null)[][];
  /** that weekday's name, for "Last 3 Thursdays: 35–42 min" */
  pastDay?: string;
  /** what is charted: when it changes the picked hour is let go, and the bars glide to the new day (never a `key`,
   *  which would draw them afresh) */
  what: string;
}) {
  const { t, lang } = useApp();
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => setSel(null), [what]);
  const vals = bars.flatMap((b) => (b.m == null ? [] : [b.m]));
  const marks = bars.map((b) => (past?.[b.h] ?? []).filter((x): x is number => x != null));
  const top = Math.max(10, Math.ceil(Math.max(...vals, ...marks.flat(), 0) / 10) * 10);
  const pick = (i: number | null) => { setSel(i); onPick?.(i == null ? null : bars[i]!.h); };
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * bars.length)));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Escape') { pick(null); return; }
    if (!step) return;
    e.preventDefault();
    const nowIdx = now == null ? -1 : bars.findIndex((b) => b.h === now);
    pick(sel == null ? (nowIdx >= 0 ? nowIdx : 0) : Math.min(bars.length - 1, Math.max(0, sel + step)));
  };
  const peak = vals.length ? bars.reduce((a, b) => ((b.m ?? -1) > (a.m ?? -1) ? b : a)) : null;
  const quick = vals.length ? bars.reduce((a, b) => (b.m != null && (a.m == null || b.m < a.m) ? b : a)) : null;
  const picked = sel == null ? null : bars[sel]!;
  const nowIdx = now == null ? -1 : bars.findIndex((b) => b.h === now);
  const ticks = bars.filter((b) => b.h % 6 === 0 || b.h === 23).map((b) => b.h);
  return (
    <div className="hour-chart">
      <p className="hour-read" aria-live="polite">
        {picked ? (
          <><strong>{hourLabel(picked.h, lang)}</strong> {picked.m == null ? t.noData : <><b>{Math.round(picked.m)}</b> {t.min}{picked.level ? <> · {t.level[picked.level]}</> : null}</>}{picked.est && picked.m != null ? <span className="muted"> · {t.estBar}</span> : null}{(() => { const r = past && pastDay ? pastRange(past[picked.h] ?? []) : null; return r ? <span className="hour-past"> · {t.pastRange(r.n, pastDay!, r.lo, r.hi)}</span> : null; })()}</>
        ) : peak && quick ? (
          <>{t.peakAt} <strong>{hourLabel(peak.h, lang)}</strong> <span className="muted">~{Math.round(peak.m!)} {t.min}</span> &nbsp; {t.quickAt} <strong>{hourLabel(quick.h, lang)}</strong> <span className="muted">~{Math.round(quick.m!)} {t.min}</span></>
        ) : <span className="muted">{t.noDayData}</span>}
      </p>
      {above}
      <div className="hour-bars" role="slider" tabIndex={0} aria-label={label}
        aria-valuemin={bars[0]?.h ?? 0} aria-valuemax={bars[bars.length - 1]?.h ?? 23} aria-valuenow={picked?.h ?? now ?? bars[0]?.h ?? 0}
        aria-valuetext={picked ? `${hourLabel(picked.h, lang)}: ${picked.m == null ? t.noData : `${Math.round(picked.m)} ${t.min}`}` : t.tapBar}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); pick(at(e)); }}
        onPointerMove={(e) => { if (e.buttons) pick(at(e)); }}
        onKeyDown={key}>
        <span className="hour-top" aria-hidden="true">{top} {t.min}</span>
        {bars.map((b, i) => (
          <span key={b.h} aria-hidden="true"
            className={`hb ${b.m == null ? 'none' : b.past ? 'past' : `s${b.level}`}${b.est ? ' est' : ''}${sel === i ? ' sel' : ''}`}
            style={{ height: `${b.m == null ? 4 : Math.max(6, (b.m / top) * 100)}%`, animationDelay: `${i * 20}ms` }} />
        ))}
        {marks.map((ms, i) => ms.map((m, w) => (
          <span key={`p${i}.${w}`} className="hb-past" aria-hidden="true" style={{ left: `calc(${(i / bars.length) * 100}% + 1px)`, width: `calc(${100 / bars.length}% - 4px)`, bottom: `${(m / top) * 100}%` }} />
        )))}
        {nowIdx >= 0 ? <span className="seek now" aria-hidden="true" style={{ left: `calc(${(nowIdx / bars.length) * 100}% - 3px)`, width: `calc(${100 / bars.length}% + 6px)` }}><b>{t.nowTag}</b></span> : null}
      </div>
      <div className="hour-axis" aria-hidden="true">
        {ticks.map((h) => <span key={h} style={{ left: `${((bars.findIndex((b) => b.h === h) + 0.5) / bars.length) * 100}%` }}>{hourLabel(h, lang)}</span>)}
      </div>
    </div>
  );
}
