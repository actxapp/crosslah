import { shownCrossing } from '../lib/nav';
import Cross from './Cross';
import { worstWindow } from '../lib/peak';
import { effectiveDow, nextLongWeekend } from '../lib/holidays';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { lazyPage } from './PageBoundary';
// Trends loads on demand (v1.3.0: keeps the first file under its budget); warmed with the other pages
const Trends = lazyPage(() => import('./Trends'));
import distance from '@turf/distance';
import { lsGet, lsSet, useApp } from '../lib/store';
import { wxAt } from '../lib/weather';
import { ModeSwitch, OptionCard, WxIcon, useAnswer, useHourAdj, useQuickest } from './Home';
import { driveHourly, modeHourly, pullSeries } from '../lib/forecast';
import { hourLabel } from '../lib/i18n';
import { barLevel } from '../lib/levels';
import { HourChart } from './HourChart';
import { PlanRoadLine } from './RoadParts';
import { pastWeeks } from '../lib/pastweeks';
import { usualTotal } from '../lib/journey';
import { useHistory } from '../lib/store';
import type { Crossing } from '../lib/types';
import { confText } from '../lib/live';
import { PageSkeleton, Pills, StripLegend, Updated } from '../ui';

/** The Plan tab: plan a trip, or look at the usual week (trends). Each has its own address so Back works. */
export default function Plan({ sub }: { sub: 'trip' | 'trends' | 'cross' }) {
  const { t } = useApp();
  return (
    <>
      <div className="plan-switch">
        <h1 className="sr-only">{t.plan}</h1>
        <Pills<'trip' | 'trends' | 'cross'> label={t.plan} value={sub} onChange={(v) => { location.hash = v === 'trip' ? '#/plan' : `#/plan/${v}`; }}
          options={[{ v: 'trip', label: t.planTrip }, { v: 'trends', label: t.trends }, { v: 'cross', label: t.planCross }]} />
      </div>
      {sub === 'trip' ? <PlanTrip /> : sub === 'trends' ? <Suspense fallback={<PageSkeleton />}><Trends /></Suspense> : <Cross />}
    </>
  );
}

function PlanTrip() {
  const { network, snapshot, t, n, direction, setDirection, zone } = useApp();
  const fromSide = direction === 'sg_to_jb' ? 'SG' : 'MY';
  const areas = network?.areas ?? [];
  // only places with a bus route in this direction: From lists where routes start, To where they go from the chosen From
  const opts = (network?.options ?? []).filter((o) => o.dir === direction);
  const fromAreas = areas.filter((a) => a.side === fromSide && opts.some((o) => o.from === a.id));
  const [from, setFrom] = useState<string>(() => lsGet(`bp.plan.from.${direction}`, ''));
  const [to, setTo] = useState<string>(() => lsGet(`bp.plan.to.${direction}`, ''));
  const [locating, setLocating] = useState(false);
  const f = fromAreas.some((a) => a.id === from) ? from : fromAreas[0]?.id ?? '';
  const toAreas = areas.filter((a) => a.side !== fromSide && opts.some((o) => o.from === f && o.to === a.id));
  const tt = toAreas.some((a) => a.id === to) ? to : toAreas[0]?.id ?? '';

  // "Near me": computed on the device. The position is used once and never stored or sent.
  const nearMe = () => {
    if (!('geolocation' in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const here: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        let best: { area: string; side: string; d: number } | null = null;
        for (const a of areas) for (const s of a.stops) {
          const z = zone(s);
          if (!z) continue;
          const d = distance(here, [z.lng, z.lat]);
          if (!best || d < best.d) best = { area: a.id, side: a.side, d };
        }
        if (!best) return;
        const dir = best.side === 'SG' ? 'sg_to_jb' : 'jb_to_sg';
        setDirection(dir);
        setFrom(best.area);
        lsSet(`bp.plan.from.${dir}`, best.area);
      },
      () => setLocating(false),
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 15_000 },
    );
  };

  const ranked = useMemo(() => {
    const opts = (network?.options ?? []).filter((o) => o.dir === direction && o.from === f && o.to === tt);
    return opts
      // running now first (by time), then the rest by their usual time when running
      .map((o) => { const j = snapshot?.journeys[o.id]; return { o, total: j?.[0] ?? null, usual: usualTotal(j) }; })
      .sort((a, b) => (a.total == null ? 1 : 0) - (b.total == null ? 1 : 0) || (a.total ?? a.usual ?? 1e9) - (b.total ?? b.usual ?? 1e9));
  }, [network, snapshot, direction, f, tt]);

  // how sure the times are and what they come from: the same for most buses, so said once under the list
  const confs = ranked.flatMap(({ o }) => { const j = snapshot?.journeys[o.id]; return j ? [confText(j, t)] : []; });
  const shared = confs.find((x) => confs.filter((y) => y === x).length > 1) ?? null;

  return (
    <div className="view plan">
      <BestTime />
      <h2 className="section-h">{t.planBusH}</h2>
      <form className="plan-form" onSubmit={(e) => e.preventDefault()}>
        <label>
          <span>{t.from}</span>
          <select value={f} onChange={(e) => { setFrom(e.target.value); lsSet(`bp.plan.from.${direction}`, e.target.value); }}>
            {fromAreas.map((a) => <option key={a.id} value={a.id}>{n(a.name)}</option>)}
          </select>
        </label>
        <button type="button" className="btn ghost" onClick={nearMe} disabled={locating}>{locating ? '…' : t.nearMe}</button>
        <label>
          <span>{t.to}</span>
          <select value={tt} onChange={(e) => { setTo(e.target.value); lsSet(`bp.plan.to.${direction}`, e.target.value); }}>
            {toAreas.map((a) => <option key={a.id} value={a.id}>{n(a.name)}</option>)}
          </select>
        </label>
      </form>
      <p className="muted small">{t.nearMeNote}</p>
      <Updated at={snapshot?.generated_at} />
      {ranked.length === 0 ? <p className="empty">{t.noOptions}</p> : null}
      {ranked.length ? <StripLegend /> : null}
      <ol className="ranked">
        {ranked.map(({ o }) => (
          <li key={o.id}>
            <OptionCard o={o} shared={shared} />
          </li>
        ))}
      </ol>
      {shared ? <p className="conf">{shared}</p> : null}
    </div>
  );
}

const FIRST_HR = 5; // bars from 5 am to midnight

const LOC = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' } as const;
/** "25 Dec" for a Singapore date string */
const dm = (d: string, lang: keyof typeof LOC) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString(LOC[lang], { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });

/** D: the usual day, hour by hour, with the current hour marked. It does not recommend a time to go: until enough
 *  people share their location these are reference figures, not a forecast to rely on. */
function BestTime() {
  const { t, lang, mode, direction, now, advisories, crossing: picked, pickCrossing: setC } = useApp();
  // nothing picked: the quicker crossing on LTA data (Plan stays LTA-only)
  const quick = useQuickest(mode);
  const c = shownCrossing(picked, quick);
  const [offset, setOffset] = useState(0);
  // v1.6.7: the hour picked on the chart, for the road line; a new crossing, mode or day starts unpicked
  const [pickedHr, setPickedHr] = useState<number | null>(null);
  useEffect(() => setPickedHr(null), [c, mode, offset, direction]);
  const a = useAnswer(c, mode);
  const h = useHistory(`${c}_${direction}`);
  const sg = new Date(now + 8 * 3600_000);
  // the day's usual pattern: a public holiday like a Sunday, the weekday before one like a Friday
  const dow = effectiveDow(now + offset * 86400_000), hour = sg.getUTCHours();
  const adj = useHourAdj(c, offset);
  const base = modeHourly(mode, h, dow, c, direction, a.bus, adj);
  // forecast rain per hour (NEA for the next 2 hours, then MET Malaysia for JB), shown above the bars
  const day0 = Date.parse(`${new Date(now + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10)}T00:00:00+08:00`);
  const wxHr = (hr: number) => { const k = wxAt(advisories?.weather, c, day0 + hr * 3600_000 + 1800_000)?.kind; return k === 'rain' || k === 'thunder' ? k : null; };
  const series = offset === 0 ? pullSeries(base, hour, a.m) : base;
  // v1.6.0: what crosslah showed at each hour on this weekday 1, 2 and 3 weeks back (LTA data, this mode)
  const past = pastWeeks(h?.past?.[mode], day0);
  const pastDay = new Date(day0).toLocaleDateString(LOC[lang], { weekday: 'long', timeZone: 'Asia/Singapore' });
  const vals = series.slice(FIRST_HR).filter((x): x is number => x != null);
  const quiet = Math.min(...vals, Infinity);
  const days = [0, 1, 2, 3].map((o) => o === 0 ? t.planToday
    : new Date(now + o * 86400_000).toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang === 'ms' ? 'ms-MY' : lang === 'ta' ? 'ta-SG' : 'en-SG', { weekday: 'short', timeZone: 'Asia/Singapore' }));
  const bars = series.slice(FIRST_HR).map((m, i) => ({ hr: FIRST_HR + i, m }));
  // one line: the usual worst stretch of the week (an ordinary week, no holiday or rain) and the next long weekend
  const plain = () => ({ holiday: 1, rainMm: 0 });
  const week = mode === 'car' || mode === 'moto' ? [0, 1, 2, 3, 4, 5, 6].map((d) => driveHourly(h?.ciq_typical, d, c, direction, mode, plain)) : null;
  const worst = week ? worstWindow(week) : null;
  const longWk = nextLongWeekend(now);
  return (
    <section className="best" aria-labelledby="best-h">
      <Pills<Crossing> label={t.plan} value={c} onChange={setC} options={[{ v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />
      <h2 id="best-h">{vals.length ? t.usualH : t.noData}</h2>
      <ModeSwitch />
      <div className="chips days" role="group" aria-label={t.pickDay}>
        {days.map((d, o) => <button key={o} type="button" aria-pressed={o === offset} onClick={() => setOffset(o)}>{d}</button>)}
      </div>
      <HourChart what={`${c}:${mode}:${offset}:${direction}`} now={offset === 0 ? hour : null} onPick={setPickedHr}
        label={vals.length ? `${t.usualH}, ${days[offset]}` : t.noData}
        bars={bars.map((b) => ({ h: b.hr, m: b.m, level: barLevel(mode, b.m, quiet, offset === 0 && b.hr === hour ? a.level : null), past: offset === 0 && b.hr < hour }))}
        past={past} pastDay={pastDay}
        above={bars.some((b) => wxHr(b.hr)) ? (
          <div className="hour-wx" aria-label={`${t.wxRain}: ${bars.filter((b) => wxHr(b.hr)).map((b) => hourLabel(b.hr, lang)).join(', ')}`} role="img">
            {bars.map((b, i) => {
              // one icon where a rainy stretch starts, a thin line under the rest of it
              const k = wxHr(b.hr), start = k && (i === 0 || wxHr(bars[i - 1]!.hr) !== k);
              return <span key={b.hr} className={k ? `on ${k}` : ''}>{start ? <WxIcon kind={k!} /> : null}</span>;
            })}
          </div>
        ) : null} />
      <PlanRoadLine c={c} dow={dow} hour={pickedHr ?? (offset === 0 ? hour : null)}
        day={new Date(Date.UTC(2023, 0, 1 + dow)).toLocaleDateString(LOC[lang], { weekday: 'long', timeZone: 'UTC' })} />
      {past.some((c) => c.some((x) => x != null)) ? <p className="heat-legend small" aria-hidden="true"><span className="hour-legend-past">{t.pastLegend}</span></p> : null}
      {worst || longWk ? (
        <p className="peak-line small">
          {worst ? t.usuallyWorst(new Date(Date.UTC(2023, 0, 1 + worst.dow)).toLocaleDateString(LOC[lang], { weekday: 'short', timeZone: 'UTC' }), `${hourLabel(worst.from, lang)}–${hourLabel(worst.to % 24, lang)}`) : null}
          {worst && longWk ? ' · ' : null}
          {longWk ? t.nextLong(`${dm(longWk.from, lang)}–${dm(longWk.to, lang)}`) : null}
        </p>
      ) : null}
      <p className="muted small">{t.planNote}</p>
    </section>
  );
}
