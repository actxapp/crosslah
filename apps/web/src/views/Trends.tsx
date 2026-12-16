import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, useHistory } from '../lib/store';
import type { Lang } from '../lib/i18n';
import type { Crossing } from '../lib/types';
import { Minutes } from '../ui';

const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' };
const ROWS = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun (Postgres dow: 0 = Sunday)
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Singapore weekday/hour without depending on the device's time zone (SGT is fixed UTC+8). */
function sgNow(ms: number) {
  const d = new Date(ms + 8 * 3600_000);
  return { dow: d.getUTCDay(), hour: d.getUTCHours() };
}
function dayName(dow: number, lang: Lang, style: 'short' | 'long' = 'short') {
  // 2023-01-01 was a Sunday (dow 0).
  return new Date(Date.UTC(2023, 0, 1 + dow)).toLocaleDateString(LOCALE[lang], { weekday: style, timeZone: 'UTC' });
}
/** Smooth / Busy / Jammed against the quickest usual hour: the same three colours and steps as Now and Plan. */
function levelOf(m: number | null | undefined, quiet: number): 0 | 1 | 2 | 3 {
  if (m == null || !(quiet > 0) || !Number.isFinite(quiet)) return 0;
  const r = m / quiet;
  return r < 1.4 ? 1 : r < 2 ? 2 : 3;
}
const DAY = 86400_000;
/** Epoch ms of Singapore midnight for the day `offset` days from today. */
function sgMidnight(ms: number, offset: number) {
  return Math.floor((ms + 8 * 3600_000) / DAY) * DAY - 8 * 3600_000 + offset * DAY;
}
function dateLabel(ms: number, lang: Lang) {
  return new Date(ms).toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
}
/** fc = forecast; est = no reports for this hour, so the usual-week estimate is shown instead */
type Bar = { hr: number; m: number | null; fc: boolean; est?: boolean };

/** 24 hourly bars for one day: tap (or focus) a bar to read its exact minutes. */
function DayBars({ bars, quiet, nowHr, label, t }: { bars: Bar[]; quiet: number; nowHr: number | null; label: string; t: ReturnType<typeof useApp>['t'] }) {
  const [sel, setSel] = useState<number | null>(null);
  const vals = bars.flatMap((b) => (b.m == null ? [] : [b.m]));
  const top = Math.max(10, Math.ceil(Math.max(...vals, 0) / 10) * 10);
  const peak = vals.length ? bars.reduce((a, b) => ((b.m ?? -1) > (a.m ?? -1) ? b : a)) : null;
  const quick = vals.length ? bars.reduce((a, b) => (b.m != null && (a.m == null || b.m < a.m) ? b : a)) : null;
  const picked = sel == null ? null : bars[sel];
  return (
    <div className="daybars">
      <p className="daybars-read" aria-live="polite">
        {picked ? (
          <><strong>{hh(picked.hr)}</strong> {picked.m == null ? t.noData : <><b>{Math.round(picked.m)}</b> {t.min}</>} <span className="muted">{picked.m == null ? '' : picked.est ? t.estBar : picked.fc ? t.forecast : t.recorded}</span></>
        ) : peak && quick ? (
          <>{t.peakAt} <strong>{hh(peak.hr)}</strong> <span className="muted">~{Math.round(peak.m!)} {t.min}</span> &nbsp; {t.quickAt} <strong>{hh(quick.hr)}</strong> <span className="muted">~{Math.round(quick.m!)} {t.min}</span></>
        ) : <span className="muted">{t.noDayData}</span>}
      </p>
      <div className="daybars-plot" role="group" aria-label={label}>
        <span className="daybars-top" aria-hidden="true">{top} {t.min}</span>
        {bars.map((b, i) => {
          const lvl = levelOf(b.m, quiet);
          const text = `${hh(b.hr)}: ${b.m == null ? t.noData : `${Math.round(b.m)} ${t.min}, ${b.est ? t.estBar : b.fc ? t.forecast : t.recorded}`}`;
          return (
            <button key={b.hr} type="button" className={`dbar s${lvl}${b.fc || b.est ? ' fc' : ''}${b.hr === nowHr ? ' now' : ''}${sel === i ? ' sel' : ''}`}
              aria-label={text} aria-pressed={sel === i} title={text} onClick={() => setSel(sel === i ? null : i)}>
              <i style={{ height: b.m == null ? 0 : `${Math.max(3, (b.m / top) * 100)}%`, animationDelay: `${i * 12}ms` }} />
            </button>
          );
        })}
      </div>
      <div className="daybars-axis" aria-hidden="true">
        {bars.map((b) => <span key={b.hr}>{b.hr % 3 === 0 ? String(b.hr).padStart(2, '0') : ''}</span>)}
      </div>
    </div>
  );
}

/** The three status colours, as on Now and Plan. */
function Legend({ t }: { t: ReturnType<typeof useApp>['t'] }) {
  return (
    <p className="status-legend" aria-hidden="true">
      {([1, 2, 3] as const).map((l) => <span key={l}><i className={`heat-cell s${l}`} />{t.traffic[l]}</span>)}
    </p>
  );
}

/** One row of day chips that scrolls sideways, opening on today. */
function DayChips({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, []);
  return <div ref={ref} className="chips days scroll" role="group" aria-label={label}>{children}</div>;
}

export default function Trends() {
  const { t, lang, direction, snapshot, network, n, zone, now } = useApp();
  const [c, setC] = useState<Crossing>('causeway');
  const [offset, setOffset] = useState(0);
  const journey = `${c}_${direction}`;
  const h = useHistory(journey);
  const head = network?.options.find((o) => o.headline === journey);
  const liveTotal = head ? snapshot?.journeys[head.id]?.[0] ?? null : null;
  const { dow, hour } = sgNow(now);

  const typical = new Map((h?.typical ?? []).map(([d, hr, m]) => [`${d}:${hr}`, m]));
  const usualNow = typical.get(`${dow}:${hour}`);
  const when = `${dayName(dow, lang, 'long')} ${hh(hour)}`;

  const week = h?.total ?? [];
  const slowest = week.length ? week.reduce((a, x) => (x[1] > a[1] ? x : a)) : null;
  const quietest = h?.typical.length ? h.typical.reduce((a, x) => (x[2] < a[2] ? x : a)) : null;
  const atSg = (epoch: number) => sgNow(epoch * 1000);

  const vals = [...typical.values()].sort((a, b) => a - b);
  const quiet = vals[0] ?? 0;

  // Selected day: past days are recorded, today is recorded so far + forecast, later days are forecast.
  const start = sgMidnight(now, offset);
  const dDow = (dow + offset + 70) % 7;
  const recorded = new Map(week.map(([e, m]) => [Math.floor(e / 3600), m]));
  const startHr = Math.floor(start / 3600_000);
  const bars: Bar[] = Array.from({ length: 24 }, (_, hr) => {
    const isPast = offset < 0 || (offset === 0 && hr < hour);
    if (isPast) {
      const m = recorded.get(startHr + hr);
      if (m != null) return { hr, m, fc: false };
      const usual = typical.get(`${dDow}:${hr}`);
      return { hr, m: usual ?? null, fc: false, est: usual != null };
    }
    if (offset === 0 && hr === hour) {
      const m = liveTotal ?? recorded.get(startHr + hr) ?? null;
      if (m != null) return { hr, m, fc: false };
    }
    const usual = typical.get(`${dDow}:${hr}`);
    if (usual == null) return { hr, m: null, fc: true };
    // nearer hours lean on what is happening now, fading back to the usual pattern (half-life ~1.4 h)
    const lead = offset === 0 ? hr - hour : 99;
    const pull = liveTotal != null && usualNow != null && lead < 12 ? (liveTotal - usualNow) * Math.exp(-lead / 2) : 0;
    return { hr, m: Math.max(1, Math.round(usual + pull)), fc: true };
  });
  const anyEstimate = h?.typical.some((x) => x[3] === 1) ?? false;
  const dayChip = (o: number) => (
    <button key={o} type="button" aria-pressed={o === offset} onClick={() => setOffset(o)}>
      {o === 0 ? t.planToday : dateLabel(sgMidnight(now, o), lang)}
    </button>
  );
  // Checkpoint queues: recorded where people reported, the live leg for this hour, the usual-week estimate elsewhere.
  const liveLegs = head ? snapshot?.journeys[head.id]?.[3] : undefined;
  const ciqBars = (z: string) => {
    const rec = new Map((h?.ciq[z] ?? []).map((p) => [Math.floor(p[0] / 3600), p[2]]));
    const usual = new Map((h?.ciq_typical?.[z] ?? []).map(([d, hr, m]) => [`${d}:${hr}`, m]));
    const legIdx = head?.legs.findIndex((l) => l.t === 'ciq' && l.z === z) ?? -1;
    return Array.from({ length: 24 }, (_, hr): Bar => {
      const past = offset < 0 || (offset === 0 && hr < hour);
      const r = past || (offset === 0 && hr === hour) ? rec.get(startHr + hr) : undefined;
      if (r != null) return { hr, m: r, fc: false };
      if (offset === 0 && hr === hour && legIdx >= 0 && liveLegs?.[legIdx] != null) return { hr, m: liveLegs[legIdx], fc: false };
      const u = usual.get(`${dDow}:${hr}`) ?? null;
      return { hr, m: u, fc: !past, est: past && u != null };
    });
  };
  const ciqZones = Object.keys(h?.ciq_typical ?? h?.ciq ?? {});

  return (
    <div className="view trends">
      <div className="chips" role="group" aria-label={t.trends}>
        {(['causeway', 'second_link'] as const).map((x) => (
          <button key={x} type="button" aria-pressed={x === c} onClick={() => setC(x)}>{t[x]}</button>
        ))}
      </div>

      <section className="verdict" aria-labelledby="h-now">
        <h2 id="h-now" className="verdict-label">{t.busDoorH} · {t.rightNow}</h2>
        <div className="verdict-main">
          <Minutes m={liveTotal} big />
          {liveTotal != null && usualNow != null ? (
            <p className={`verdict-delta ${liveTotal - usualNow >= 3 ? 'worse' : liveTotal - usualNow <= -3 ? 'better' : ''}`}>
              {t.vsUsual(Math.round(liveTotal - usualNow), when)}
            </p>
          ) : null}
        </div>
        <dl className="facts-list">
          {slowest ? (
            <div><dt>{t.worstWeek}</dt><dd>{dayName(atSg(slowest[0]).dow, lang)} {hh(atSg(slowest[0]).hour)} <span className="muted">{Math.round(slowest[1])} {t.min}</span></dd></div>
          ) : null}
          {quietest ? <div><dt>{t.quietest}</dt><dd>{dayName(quietest[0], lang)} {hh(quietest[1])} <span className="muted">~{quietest[2]} {t.min}</span></dd></div> : null}
        </dl>
      </section>

      <section className="trend-card" aria-labelledby="h-grid">
        <h2 id="h-grid" className="section-h">{t.whenToCross}</h2>
        {vals.length < 24 ? <p className="muted">{t.noHistory}</p> : (
          <>
            <div className="heat" role="table" aria-label={t.whenToCross}>
              <div className="heat-row heat-axis" role="row" aria-hidden="true">
                <span />
                {Array.from({ length: 24 }, (_, hr) => <span key={hr}>{hr % 3 === 0 ? String(hr).padStart(2, '0') : ''}</span>)}
              </div>
              {ROWS.map((d) => (
                <div key={d} className={`heat-row${d === dow ? ' today' : ''}`} role="row">
                  <span className="heat-day" role="rowheader">{dayName(d, lang)}</span>
                  {Array.from({ length: 24 }, (_, hr) => {
                    const m = typical.get(`${d}:${hr}`);
                    const lvl = levelOf(m, quiet);
                    const label = `${dayName(d, lang)} ${hh(hr)}: ${m == null ? t.noData : `${m} ${t.min}`}`;
                    return <span key={hr} role="cell" className={`heat-cell s${lvl}${d === dow && hr === hour ? ' now' : ''}`} title={label} aria-label={label} />;
                  })}
                </div>
              ))}
            </div>
            <Legend t={t} />
            <p className="muted small">{t.gridNote}</p>
          </>
        )}
      </section>

      <section className="trend-card" aria-labelledby="h-day">
        <h2 id="h-day" className="section-h">{t.byHour}</h2>
        <DayChips label={t.pickDay}>
          {[-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map(dayChip)}
        </DayChips>
        <DayBars key={`${journey}:${offset}`} bars={bars} quiet={quiet} nowHr={offset === 0 ? hour : null}
          label={`${t.byHour}, ${dateLabel(start, lang)}`} t={t} />
        <p className="heat-legend" aria-hidden="true">
          <i className="dbar-key" /> {t.recorded} <i className="dbar-key fc" /> {t.forecast} / {t.estBar}
        </p>
        <Legend t={t} />
        <p className="muted small">{t.dayNote} {t.tapBar}{anyEstimate ? ` ${t.estNote}` : ''}</p>

        {ciqZones.map((z) => (
          <div key={z}>
            <h3 className="chart-h">{n(zone(z)?.name)}</h3>
            <DayBars key={`${z}:${offset}`} bars={ciqBars(z)} quiet={Math.min(...(h?.ciq_typical?.[z] ?? []).map((x) => x[2]))} nowHr={offset === 0 ? hour : null}
              label={`${n(zone(z)?.name)} ${t.ciqQueue}, ${dateLabel(start, lang)}`} t={t} />
          </div>
        ))}
        {ciqZones.length ? <p className="muted small">{t.ciqEstNote}</p> : null}
      </section>
    </div>
  );
}
