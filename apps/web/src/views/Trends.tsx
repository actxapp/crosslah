import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ModeSwitch, modeLabels, useAnswer, useHourAdj, useQuickest } from './Home';
import { useApp, useHistory } from '../lib/store';
import { hourLabel, type Lang } from '../lib/i18n';
import { HourChart } from './HourChart';
import type { Crossing, Mode } from '../lib/types';
import { modeHourly, pullSeries } from '../lib/forecast';
import { effectiveDow } from '../lib/holidays';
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
/** Quiet to Very jammed against the quickest hour of the usual week, so the days compare with each other (Plan compares
 *  within one day, so an hour can differ by a level there). The bus trip and the checkpoint queues use the bus split. */
function levelOf(m: number | null | undefined, quiet: number, mode: Mode = 'bus'): Level {
  if (m == null || !(quiet > 0) || !Number.isFinite(quiet)) return 0;
  return modeLevel(mode, m / quiet);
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
function DayBars({ bars, quiet, nowHr, label, past, pastDay, what, mode, nowLevel }: { bars: Bar[]; quiet: number; nowHr: number | null; label: string; what: string; mode?: Mode; nowLevel?: Level; past?: (number | null)[][]; pastDay?: string }) {
  return <HourChart bars={bars.map((b) => ({ h: b.hr, m: b.m, level: (b.hr === nowHr && nowLevel) || levelOf(b.m, quiet, mode), est: b.fc || b.est }))} what={what} now={nowHr} label={label} past={past} pastDay={pastDay} />;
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
  // the row alone is scrolled: scrollIntoView would also pull the page down to it
  useEffect(() => {
    const row = ref.current, chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chip) row.scrollLeft += chip.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chip.offsetWidth) / 2;
  }, []);
  return <div ref={ref} className="chips days scroll" role="group" aria-label={label}>{children}</div>;
}

export default function Trends() {
  const { t, lang, direction, snapshot, network, n, zone, now, mode, crossing: picked, pickCrossing: setC } = useApp();
  // nothing picked: the quicker crossing for this way of travelling on LTA data
  const quick = useQuickest(mode);
  const c = shownCrossing(picked, quick);
  // the bus trip is recorded door to door, day by day; the other ways (v1.6.9) have the usual week, checkpoint to
  // checkpoint as on Now, so they start from today
  const bus = mode === 'bus';
  const ans = useAnswer(c, mode);
  const [day, setOffset] = useState(0);
  const offset = bus ? day : Math.max(0, day);
  const adj = useHourAdj(c, offset);
  const journey = `${c}_${direction}`;
  const h = useHistory(journey);
  const head = network?.options.find((o) => o.headline === journey);
  const liveTotal = !bus ? ans.m : head ? snapshot?.journeys[head.id]?.[0] ?? null : null;
  const { dow, hour } = sgNow(now);

  // the usual week, all 168 hours: [weekday, hour, minutes]
  const grid: [number, number, number][] = bus ? (h?.typical ?? []).map(([d, hr, m]) => [d, hr, m])
    : ROWS.flatMap((d) => modeHourly(mode, h, d, c, direction, null).flatMap((m, hr): [number, number, number][] => (m == null ? [] : [[d, hr, Math.round(m)]])));
  const typical = new Map(grid.map(([d, hr, m]) => [`${d}:${hr}`, m]));
  const usualNow = typical.get(`${dow}:${hour}`);
  const when = `${dayName(dow, lang, 'long')} ${hourLabel(hour, lang)}`;

  const week = bus ? h?.total ?? [] : [];
  const slowest = week.length ? week.reduce((a, x) => (x[1] > a[1] ? x : a)) : null;
  const quietest = grid.length ? grid.reduce((a, x) => (x[2] < a[2] ? x : a)) : null;
  const atSg = (epoch: number) => sgNow(epoch * 1000);

  const vals = [...typical.values()].sort((a, b) => a - b);
  const quiet = vals[0] ?? 0;

  // Selected day: past days are recorded, today is recorded so far + forecast, later days are forecast.
  const start = sgMidnight(now, offset);
  const dDow = (dow + offset + 70) % 7;
  // the usual pattern to follow: a public holiday runs like its own kind of day, for every way of travelling
  const uDow = effectiveDow(now + offset * DAY);
  const usualToday = typical.get(`${effectiveDow(now)}:${hour}`);
  // v1.6.0: the time (bus: door to door) at each hour on this weekday 1, 2 and 3 weeks back, as crosslah showed it
  const past = pastWeeks(h?.past?.[bus ? 'bus_door' : mode], start);
  const recorded = new Map(week.map(([e, m]) => [Math.floor(e / 3600), m]));
  const startHr = Math.floor(start / 3600_000);
  const usualDay = bus ? null : modeHourly(mode, h, uDow, c, direction, null, adj);
  const bars: Bar[] = usualDay ? (offset === 0 ? pullSeries(usualDay, hour, ans.m) : usualDay)
    .map((m, hr) => ({ hr, m: m == null ? null : Math.max(1, Math.round(m)), fc: !(offset === 0 && hr === hour) }))
  : Array.from({ length: 24 }, (_, hr) => {
    const isPast = offset < 0 || (offset === 0 && hr < hour);
    if (isPast) {
      const m = recorded.get(startHr + hr);
      if (m != null) return { hr, m, fc: false };
      const usual = typical.get(`${uDow}:${hr}`);
      return { hr, m: usual ?? null, fc: false, est: usual != null };
    }
    if (offset === 0 && hr === hour) {
      const m = liveTotal ?? recorded.get(startHr + hr) ?? null;
      if (m != null) return { hr, m, fc: false };
    }
    const usual = typical.get(`${uDow}:${hr}`);
    if (usual == null) return { hr, m: null, fc: true };
    // nearer hours lean on what is happening now, fading back to the usual pattern (half-life ~1.4 h)
    const lead = offset === 0 ? hr - hour : 99;
    const pull = liveTotal != null && usualToday != null && lead < 12 ? (liveTotal - usualToday) * Math.exp(-lead / 2) : 0;
    return { hr, m: Math.max(1, Math.round(usual + pull)), fc: true };
  });
  const anyEstimate = bus && h?.typical.some((x) => x[3] === 1);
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
      const u = usual.get(`${uDow}:${hr}`) ?? null;
      return { hr, m: u, fc: !past, est: past && u != null };
    });
  };
  // the queues inside the checkpoints: people on foot or off the bus stand in them; nobody measures the car lanes
  const ciqZones = bus || (mode === 'walk' && c === 'causeway') ? Object.keys(h?.ciq_typical ?? h?.ciq ?? {}) : [];

  return (
    <div className="view trends">
      <Pills<Crossing> label={t.trends} value={c} onChange={setC} options={[{ v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />
      <div className="trend-mode"><ModeSwitch /></div>

      <section className="verdict" aria-labelledby="h-now">
        <h2 id="h-now" className="verdict-label">{bus ? t.busDoorH : `${modeLabels(t)[mode]}, ${t.walkCkpt}`} · {t.rightNow}</h2>
        <div className="verdict-main">
          <Minutes m={liveTotal} big />
          {liveTotal != null && usualNow != null ? (
            <p className={`verdict-delta ${liveTotal - usualNow >= 3 ? 'worse' : liveTotal - usualNow <= -3 ? 'better' : ''}`}>
              {t.vsUsual(Math.round(liveTotal - usualNow), when)}
            </p>
          ) : null}
        </div>
        <dl className="facts-list">
          {/* the same trip as Now counts it, so the two pages do not seem to disagree */}
          {bus && ans.m != null ? <div><dt>{t.nowCkpt}</dt><dd>{ans.m} {t.min}</dd></div> : null}
          {slowest ? (
            <div><dt>{t.worstWeek}</dt><dd>{dayName(atSg(slowest[0]).dow, lang)} {hourLabel(atSg(slowest[0]).hour, lang)} <span className="muted">{Math.round(slowest[1])} {t.min}</span></dd></div>
          ) : null}
          {quietest ? <div><dt>{t.quietest}</dt><dd>{dayName(quietest[0], lang)} {hourLabel(quietest[1], lang)} <span className="muted">~{quietest[2]} {t.min}</span></dd></div> : null}
        </dl>
      </section>

      <section className="trend-card" aria-labelledby="h-grid">
        <h2 id="h-grid" className="section-h">{t.whenToCross}</h2>
        {vals.length < 24 ? <p className="muted">{mode === 'walk' && c !== 'causeway' ? t.walkCausewayOnly : t.noHistory}</p> : (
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
                    const lvl = levelOf(m, quiet, mode);
                    const label = `${dayName(d, lang)} ${hourLabel(hr, lang)}: ${m == null ? t.noData : `${m} ${t.min}`}`;
                    return <span key={hr} role="cell" className={`heat-cell s${lvl}${d === dow && hr === hour ? ' now' : ''}`} title={label} aria-label={label} />;
                  })}
                </div>
              ))}
            </div>
            <Legend t={t} />
            <p className="muted small">{bus ? t.gridNote : t.gridNoteCkpt}</p>
          </>
        )}
      </section>

      <section className="trend-card" aria-labelledby="h-day">
        <h2 id="h-day" className="section-h">{t.byHour}</h2>
        <DayChips key={bus ? 'bus' : 'usual'} label={t.pickDay}>
          {Array.from({ length: bus ? 15 : 8 }, (_, i) => i - (bus ? 7 : 0)).map(dayChip)}
        </DayChips>
        <DayBars what={`${journey}:${mode}:${offset}`} mode={mode} nowLevel={bus ? undefined : ans.level} bars={bars} quiet={quiet} nowHr={offset === 0 ? hour : null}
          label={`${t.byHour}, ${dateLabel(start, lang)}`} past={past} pastDay={dayName(dDow, lang, 'long')} />
        <p className="heat-legend" aria-hidden="true">
          {bus ? <><i className="dbar-key" /> {t.recorded} </> : null}<i className="dbar-key fc" /> {t.forecast} / {t.estBar}
          {past.some((c) => c.some((x) => x != null)) ? <> <span className="hour-legend-past">{t.pastLegend}</span></> : null}
        </p>
        <Legend t={t} />
        <p className="muted small">{bus ? t.dayNote : t.dayNoteCkpt} {t.tapBar}{anyEstimate ? ` ${t.estNote}` : ''}</p>

        {ciqZones.map((z) => (
          <div key={z}>
            <h3 className="chart-h">{n(zone(z)?.name)}</h3>
            <DayBars what={`${z}:${offset}`} bars={ciqBars(z)} quiet={Math.min(...(h?.ciq_typical?.[z] ?? []).map((x) => x[2]))} nowHr={offset === 0 ? hour : null}
              label={`${n(zone(z)?.name)} ${t.ciqQueue}, ${dateLabel(start, lang)}`} />
          </div>
        ))}
        {ciqZones.length ? <p className="muted small">{t.ciqEstNote}</p> : null}
      </section>
    </div>
  );
}
