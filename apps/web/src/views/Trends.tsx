import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuickest } from './Home';
import { useApp, useHistory } from '../lib/store';
import { hourLabel, type Lang } from '../lib/i18n';
import { HourChart } from './HourChart';
import type { Crossing } from '../lib/types';
import { Minutes, Pills } from '../ui';
import { modeLevel, type Level } from '../lib/levels';
import { shownCrossing } from '../lib/nav';
import { pastWeeks } from '../lib/pastweeks';

const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' };
const ROWS = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun (Postgres dow: 0 = Sunday)

/** Singapore weekday/hour without depending on the device's time zone (SGT is fixed UTC+8). */
function sgNow(ms: number) {
  const d = new Date(ms + 8 * 3600_000);
  return { dow: d.getUTCDay(), hour: d.getUTCHours() };
}
function dayName(dow: number, lang: Lang, style: 'short' | 'long' = 'short') {
  // 2023-01-01 was a Sunday (dow 0).
  return new Date(Date.UTC(2023, 0, 1 + dow)).toLocaleDateString(LOCALE[lang], { weekday: style, timeZone: 'UTC' });
}
/** Quiet to Very jammed against the quickest usual hour, on the bus split (BUS_CUTS): the same five colours as Now and Plan. */
/** Trends charts the bus trip and checkpoint queues, so it uses the bus split (same basis as before: 1.4 / 2.0 Busy). */
function levelOf(m: number | null | undefined, quiet: number): Level {
  if (m == null || !(quiet > 0) || !Number.isFinite(quiet)) return 0;
  return modeLevel('bus', m / quiet);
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

/** One day's 24 hours in the shared chart: forecast and estimated hours are striped. */
function DayBars({ bars, quiet, nowHr, label, past, pastDay }: { bars: Bar[]; quiet: number; nowHr: number | null; label: string; past?: (number | null)[][]; pastDay?: string }) {
  return <HourChart bars={bars.map((b) => ({ h: b.hr, m: b.m, level: levelOf(b.m, quiet), est: b.fc || b.est }))} now={nowHr} label={label} past={past} pastDay={pastDay} />;
}

/** The five level colours, as on Now and Plan. */
function Legend({ t }: { t: ReturnType<typeof useApp>['t'] }) {
  return (
    <p className="status-legend" aria-hidden="true">
      {([1, 2, 3, 4, 5] as const).map((l) => <span key={l}><i className={`heat-cell s${l}`} />{t.level[l]}</span>)}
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
  const { t, lang, direction, snapshot, network, n, zone, now, crossing: picked, pickCrossing: setC } = useApp();
  // nothing picked: the quicker crossing by bus (this page is the bus trip) on LTA data
  const quick = useQuickest('bus');
  const c = shownCrossing(picked, quick);
  const [offset, setOffset] = useState(0);
  const journey = `${c}_${direction}`;
  const h = useHistory(journey);
  const head = network?.options.find((o) => o.headline === journey);
  const liveTotal = head ? snapshot?.journeys[head.id]?.[0] ?? null : null;
  const { dow, hour } = sgNow(now);

  const typical = new Map((h?.typical ?? []).map(([d, hr, m]) => [`${d}:${hr}`, m]));
  const usualNow = typical.get(`${dow}:${hour}`);
  const when = `${dayName(dow, lang, 'long')} ${hourLabel(hour, lang)}`;

  const week = h?.total ?? [];
  const slowest = week.length ? week.reduce((a, x) => (x[1] > a[1] ? x : a)) : null;
  const quietest = h?.typical.length ? h.typical.reduce((a, x) => (x[2] < a[2] ? x : a)) : null;
  const atSg = (epoch: number) => sgNow(epoch * 1000);

  const vals = [...typical.values()].sort((a, b) => a - b);
  const quiet = vals[0] ?? 0;

  // Selected day: past days are recorded, today is recorded so far + forecast, later days are forecast.
  const start = sgMidnight(now, offset);
  const dDow = (dow + offset + 70) % 7;
  // v1.6.0: the bus trip door to door at each hour on this weekday 1, 2 and 3 weeks back, as crosslah showed it
  const past = pastWeeks(h?.past?.bus_door, start);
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
      <Pills<Crossing> label={t.trends} value={c} onChange={setC} options={[{ v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />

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
            <div><dt>{t.worstWeek}</dt><dd>{dayName(atSg(slowest[0]).dow, lang)} {hourLabel(atSg(slowest[0]).hour, lang)} <span className="muted">{Math.round(slowest[1])} {t.min}</span></dd></div>
          ) : null}
          {quietest ? <div><dt>{t.quietest}</dt><dd>{dayName(quietest[0], lang)} {hourLabel(quietest[1], lang)} <span className="muted">~{quietest[2]} {t.min}</span></dd></div> : null}
        </dl>
      </section>

      <section className="trend-card" aria-labelledby="h-grid">
        <h2 id="h-grid" className="section-h">{t.whenToCross}</h2>
        {vals.length < 24 ? <p className="muted">{t.noHistory}</p> : (
          <>
            <div className="heat" role="table" aria-label={t.whenToCross}>
              <div className="heat-row heat-axis" role="row" aria-hidden="true">
                <span />
                {Array.from({ length: 24 }, (_, hr) => <span key={hr}>{hr % 6 === 0 ? hourLabel(hr, lang) : ''}</span>)}
              </div>
              {ROWS.map((d) => (
                <div key={d} className={`heat-row${d === dow ? ' today' : ''}`} role="row">
                  <span className="heat-day" role="rowheader">{dayName(d, lang)}</span>
                  {Array.from({ length: 24 }, (_, hr) => {
                    const m = typical.get(`${d}:${hr}`);
                    const lvl = levelOf(m, quiet);
                    const label = `${dayName(d, lang)} ${hourLabel(hr, lang)}: ${m == null ? t.noData : `${m} ${t.min}`}`;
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
          label={`${t.byHour}, ${dateLabel(start, lang)}`} past={past} pastDay={dayName(dDow, lang, 'long')} />
        <p className="heat-legend" aria-hidden="true">
          <i className="dbar-key" /> {t.recorded} <i className="dbar-key fc" /> {t.forecast} / {t.estBar}
          {past.some((c) => c.some((x) => x != null)) ? <> <span className="hour-legend-past">{t.pastLegend}</span></> : null}
        </p>
        <Legend t={t} />
        <p className="muted small">{t.dayNote} {t.tapBar}{anyEstimate ? ` ${t.estNote}` : ''}</p>

        {ciqZones.map((z) => (
          <div key={z}>
            <h3 className="chart-h">{n(zone(z)?.name)}</h3>
            <DayBars key={`${z}:${offset}`} bars={ciqBars(z)} quiet={Math.min(...(h?.ciq_typical?.[z] ?? []).map((x) => x[2]))} nowHr={offset === 0 ? hour : null}
              label={`${n(zone(z)?.name)} ${t.ciqQueue}, ${dateLabel(start, lang)}`} />
          </div>
        ))}
        {ciqZones.length ? <p className="muted small">{t.ciqEstNote}</p> : null}
      </section>
    </div>
  );
}
