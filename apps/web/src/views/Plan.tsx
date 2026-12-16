import { useMemo, useState } from 'react';
import distance from '@turf/distance';
import { lsGet, lsSet, useApp } from '../lib/store';
import { wxAt } from '../lib/weather';
import { ModeSwitch, OptionCard, WxIcon, useAnswer, useHourAdj } from './Home';
import { busCkptHourly, driveHourly, pullSeries, walkHourly } from '../lib/forecast';
import { hourLabel } from '../lib/i18n';
import { usualTotal } from '../lib/journey';
import { useHistory } from '../lib/store';
import type { Crossing } from '../lib/types';
import { Seg, Updated } from '../ui';
import Trends from './Trends';

/** The Plan tab: plan a trip, or look at the usual week (trends). Each has its own address so Back works. */
export default function Plan({ sub }: { sub: 'trip' | 'trends' }) {
  const { t } = useApp();
  return (
    <>
      <div className="plan-switch">
        <h1 className="sr-only">{t.plan}</h1>
        <Seg<'trip' | 'trends'> label={t.plan} value={sub} onChange={(v) => { location.hash = v === 'trip' ? '#/plan' : '#/plan/trends'; }}
          options={[{ v: 'trip', label: t.planTrip }, { v: 'trends', label: t.trends }]} />
      </div>
      {sub === 'trip' ? <PlanTrip /> : <Trends />}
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
      <ol className="ranked">
        {ranked.map(({ o }) => (
          <li key={o.id}>
            <OptionCard o={o} />
          </li>
        ))}
      </ol>
    </div>
  );
}

const FIRST_HR = 5; // bars from 5 am to midnight

/** D: the usual day, hour by hour, with the current hour marked. It does not recommend a time to go: until enough
 *  people share their location these are reference figures, not a forecast to rely on. On Now (compact) the crossing and mode come from the board, so their switches are left out. */
export function BestTime({ crossing, compact }: { crossing?: Crossing; compact?: boolean } = {}) {
  const { t, lang, mode, direction, now, advisories } = useApp();
  const [own, setC] = useState<Crossing>('causeway');
  const c = crossing ?? own;
  const Heading = compact ? 'h2' : 'h1';
  const [offset, setOffset] = useState(0);
  const a = useAnswer(c, mode);
  const h = useHistory(`${c}_${direction}`);
  const sg = new Date(now + 8 * 3600_000);
  const dow = (sg.getUTCDay() + offset) % 7, hour = sg.getUTCHours();
  const adj = useHourAdj(c, offset);
  const base = mode === 'bus' ? (a.bus ? busCkptHourly(h?.ciq_typical, h?.typical, dow, a.bus.between, a.bus.outside) : Array(24).fill(null)) : mode === 'walk' ? (c === 'causeway' ? walkHourly(h?.ciq_typical, dow) : Array(24).fill(null)) : driveHourly(h?.ciq_typical, dow, c, direction, mode, adj);
  // forecast rain per hour (NEA for the next 2 hours, then MET Malaysia for JB), shown above the bars
  const day0 = Date.parse(`${new Date(now + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10)}T00:00:00+08:00`);
  const wxHr = (hr: number) => { const k = wxAt(advisories?.weather, c, day0 + hr * 3600_000 + 1800_000)?.kind; return k === 'rain' || k === 'thunder' ? k : null; };
  const series = offset === 0 ? pullSeries(base, hour, a.m) : base;
  const vals = series.slice(FIRST_HR).filter((x): x is number => x != null);
  const max = Math.max(...vals, 1), quiet = Math.min(...vals, Infinity);
  const peak = vals.length ? series.indexOf(Math.max(...vals)) : -1;
  const days = [0, 1, 2, 3].map((o) => o === 0 ? t.planToday
    : new Date(now + o * 86400_000).toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang === 'ms' ? 'ms-MY' : lang === 'ta' ? 'ta-SG' : 'en-SG', { weekday: 'short', timeZone: 'Asia/Singapore' }));
  const bars = series.slice(FIRST_HR).map((m, i) => ({ hr: FIRST_HR + i, m }));
  const nowIdx = offset === 0 && hour >= FIRST_HR ? hour - FIRST_HR : -1;
  return (
    <section className={`best${compact ? ' compact' : ''}`} aria-labelledby="best-h">
      {compact ? null : <div className="chips" role="group" aria-label={t.plan}>
        {(['causeway', 'second_link'] as const).map((x) => (
          <button key={x} type="button" aria-pressed={x === c} onClick={() => setC(x)}>{t[x]}</button>
        ))}
      </div>}
      <Heading id="best-h">{vals.length ? t.usualH : t.noData}</Heading>
      {compact ? null : <ModeSwitch />}
      <div className="chips days" role="group" aria-label={t.pickDay}>
        {days.map((d, o) => <button key={o} type="button" aria-pressed={o === offset} onClick={() => setOffset(o)}>{d}</button>)}
      </div>
      {bars.some((b) => wxHr(b.hr)) ? (
        <div className="hour-wx" aria-label={`${t.wxRain}: ${bars.filter((b) => wxHr(b.hr)).map((b) => hourLabel(b.hr, lang)).join(', ')}`} role="img">
          {bars.map((b, i) => {
            // one icon where a rainy stretch starts, a thin line under the rest of it
            const k = wxHr(b.hr), start = k && (i === 0 || wxHr(bars[i - 1]!.hr) !== k);
            return <span key={b.hr} className={k ? `on ${k}` : ''}>{start ? <WxIcon kind={k!} /> : null}</span>;
          })}
        </div>
      ) : null}
      <div className="hour-bars" role="img"
        aria-label={vals.length ? `${t.usualH}.${nowIdx >= 0 && series[hour] != null ? ` ${t.nowTag} ${hourLabel(hour, lang)}, ${Math.round(series[hour]!)} ${t.min}.` : ''}${peak >= 0 ? ` Peak ${hourLabel(peak, lang)}, ${Math.round(series[peak]!)} ${t.min}.` : ''}` : t.noData}>
        {bars.map((b, i) => {
          const r = b.m == null ? 0 : b.m / quiet;
          const past = offset === 0 && b.hr < hour;
          const cls = b.m == null ? 'none' : past ? 'past' : r < 1.4 ? 's1' : r < 2 ? 's2' : 's3';
          return <span key={`${c}${offset}${mode}${b.hr}`} className={`hb ${cls}`} style={{ height: `${b.m == null ? 4 : Math.max(6, (b.m / max) * 100)}%`, animationDelay: `${i * 25}ms` }} />;
        })}
        {nowIdx >= 0 ? <span className="seek now" aria-hidden="true" style={{ left: `calc(${(nowIdx / bars.length) * 100}% - 3px)`, width: `calc(${100 / bars.length}% + 6px)` }}><b>{t.nowTag}</b></span> : null}
      </div>
      <div className="hour-axis" aria-hidden="true">
        {[6, 12, 18, 23].map((hr) => <span key={hr} style={{ left: `${((hr - FIRST_HR + 0.5) / bars.length) * 100}%` }}>{hourLabel(hr, lang)}</span>)}
      </div>
      <p className="muted small">{t.planNote}</p>
    </section>
  );
}
