import { Suspense, useEffect, useMemo, useState } from 'react';
import distance from '@turf/distance';
import Cross from './Cross';
import { lazyPage } from './PageBoundary';
// Trends loads on demand (v1.3.0: keeps the first file under its budget); warmed with the other pages
const Trends = lazyPage(() => import('./Trends'));
// "After you cross" (v1.9.0) too: drivers never load it
const PlanOnward = lazyPage(async () => ({ default: (await import('./Onward')).PlanOnward }));
const After = lazyPage(async () => ({ default: (await import('./Onward')).After }));
import { useOnwardDoc } from './useOnward';
import type { OnwardDoc } from '../lib/onward';
import type { FromPick } from './Onward';
import { shownCrossing, quickestCrossing } from '../lib/nav';
import { nextLongWeekend } from '../lib/holidays';
import { KIND_DAYS, dayKind, kindLink } from '../lib/daykind';
import { AHEAD, FIRST_HR, acrossMidnight, advice, besideNow, dayAdvice, dayExtremes, easing, forecastAhead, forecastRange, kindRoad, pullDay, sgMidnight, type Side } from '../lib/planday';
import { lsGet, lsSet, useApp } from '../lib/store';
import { wxAt } from '../lib/weather';
import { ModeSwitch, OptionCard, WxIcon } from './Home';
import { PLAN_WORDS } from '../lib/i18n-plan';
import { HourChart, type HourBar } from './HourChart';
import { DayChips, LOCALE, dayMonth, hourText, whereOf } from './planParts';
import { DAYS, usePlanSide, type PlanSide } from './usePlan';
import { roadPartsFor } from '../lib/roads';
import { usualTotal } from '../lib/journey';
import type { Level } from '../lib/levels';
import type { Crossing } from '../lib/types';
import { confText } from '../lib/live';
import { CardSkeleton, PageSkeleton, Pills, StripLegend, Updated } from '../ui';

type Sub = 'trip' | 'trends' | 'cross' | 'after';
/** The Plan tab: plan a trip, or look at the usual week (trends). Each has its own address so Back works. */
export default function Plan({ sub }: { sub: Sub }) {
  const { t, lang } = useApp();
  // null while "after you cross" is switched off: then this tab is what it was before it
  const doc = useOnwardDoc(), w = PLAN_WORDS[lang], on = sub === 'after' && !doc ? (doc === undefined ? null : 'trip') : sub;
  return (
    <>
      <div className="plan-switch">
        <h1 className="sr-only">{t.plan}</h1>
        <Pills<Sub> label={t.plan} value={on ?? 'after'} onChange={(v) => { location.hash = v === 'trip' ? '#/plan' : `#/plan/${v}`; }}
          options={[{ v: 'trip', label: t.planTrip }, { v: 'trends', label: t.trends }, ...(doc ? [{ v: 'cross' as const, label: w.before }, { v: 'after' as const, label: w.after }] : [{ v: 'cross' as const, label: t.planCross }])]} />
      </div>
      {on === 'trip' ? <PlanTrip doc={doc ?? null} /> : on === 'trends' ? <Suspense fallback={<PageSkeleton />}><Trends /></Suspense> : on === 'cross' ? <Cross />
        : doc ? <Suspense fallback={<PageSkeleton />}><After doc={doc} /></Suspense> : <PageSkeleton />}
    </>
  );
}

function PlanTrip({ doc }: { doc: OnwardDoc | null }) {
  const { t, mode } = useApp();
  const pick = useFrom(!!doc);
  const onward = doc && (mode === 'bus' || mode === 'walk') ? doc : null;
  return (
    <div className="view plan">
      <ModeSwitch />
      {onward ? <Suspense fallback={<CardSkeleton />}><PlanOnward doc={onward} pick={pick} /></Suspense> : null}
      <PlanDay />
      {mode === 'walk' ? null : mode === 'bus' && !onward ? <section aria-labelledby="bus-h"><h2 id="bus-h" className="section-h">{t.planBusH}</h2><BusRoutes pick={pick} /></section>
        : <details className="fold plan-fold"><summary><span>{t.planBusH}</span></summary><BusRoutes pick={pick} /></details>}
    </div>
  );
}

/** next to the Causeway, where most bus trips start: the From nobody has picked yet */
const NEAREST = ['sg_north', 'my_jb_city'];
/** Where the trip starts, shared by the whole trip and the bus routes. */
function useFrom(onward: boolean): FromPick {
  const { network, n, direction, setDirection, zone } = useApp();
  const areas = network?.areas ?? [], fromSide = direction === 'sg_to_jb' ? 'SG' : 'MY';
  // only places where a bus route starts in this direction
  const fromAreas = areas.filter((a) => a.side === fromSide && network!.options.some((o) => o.dir === direction && o.from === a.id));
  const [from, setFrom] = useState<string>(() => lsGet(`bp.plan.from.${direction}`, ''));
  useEffect(() => setFrom(lsGet(`bp.plan.from.${direction}`, '')), [direction]); // each way remembers its own
  const [locating, setLocating] = useState(false);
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
  return { areas: fromAreas.map((a) => ({ id: a.id, name: n(a.name) })), from: (fromAreas.find((a) => a.id === from) ?? (onward ? fromAreas.find((a) => NEAREST.includes(a.id)) : null) ?? fromAreas[0])?.id ?? '', nearMe, locating,
    setFrom: (id) => { setFrom(id); lsSet(`bp.plan.from.${direction}`, id); } };
}

const FIRST_ROUTES = 3;
/** Which bus from your area: folded under car and motorbike, open for the bus. */
function BusRoutes({ pick }: { pick: FromPick }) {
  const { network, snapshot, t, n, lang, direction } = useApp();
  const w = PLAN_WORDS[lang];
  const fromSide = direction === 'sg_to_jb' ? 'SG' : 'MY';
  const areas = network?.areas ?? [];
  // To lists where a bus goes from the chosen From
  const opts = (network?.options ?? []).filter((o) => o.dir === direction);
  const [to, setTo] = useState<string>(() => lsGet(`bp.plan.to.${direction}`, ''));
  const f = pick.from;
  const toAreas = areas.filter((a) => a.side !== fromSide && opts.some((o) => o.from === f && o.to === a.id));
  const tt = toAreas.some((a) => a.id === to) ? to : toAreas[0]?.id ?? '';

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

  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [f, tt, direction]);
  const shown = all || ranked.length <= FIRST_ROUTES + 1 ? ranked : ranked.slice(0, FIRST_ROUTES);

  return (
    <>
      <form className="plan-form" onSubmit={(e) => e.preventDefault()}>
        <label>
          <span>{t.from}</span>
          <select value={f} onChange={(e) => pick.setFrom(e.target.value)}>
            {pick.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn ghost" onClick={pick.nearMe} disabled={pick.locating}>{pick.locating ? '…' : t.nearMe}</button>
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
        {shown.map(({ o }) => (
          <li key={o.id}>
            <OptionCard o={o} shared={shared} />
          </li>
        ))}
      </ol>
      {shown.length < ranked.length ? <button type="button" className="details-btn" onClick={() => setAll(true)}>{w.showAll(ranked.length)}</button> : null}
      {shared ? <p className="conf">{shared}</p> : null}
    </>
  );
}

/** The answer first (v1.7.0): the day, both crossings side by side in one table, then one crossing hour by hour. LTA-side
 *  and our own readings only: the live TomTom reading of the board is never in here. */
function PlanDay() {
  const { t, lang, mode, direction, now, advisories, crossing: picked, pickCrossing: setC } = useApp();
  const w = PLAN_WORDS[lang], walk = mode === 'walk';
  const cw = usePlanSide('causeway', mode), sl = usePlanSide('second_link', mode);
  const c = walk ? 'causeway' : shownCrossing(picked, quickestCrossing(cw.now, sl.now));
  const s = c === 'causeway' ? cw : sl;
  const [offset, setOffset] = useState(0);
  // the hour picked on the chart, for the road line; a new crossing, mode or day starts unpicked
  const [pickedHr, setPickedHr] = useState<number | null>(null);
  useEffect(() => setPickedHr(null), [c, mode, offset, direction]);
  const today = offset === 0, hour = new Date(now + 8 * 3600_000).getUTCHours(), day0 = sgMidnight(now, offset), kind = dayKind(day0);
  const H = (h: number) => hourText(h, lang);

  const usual = s.days[offset]!;
  const series = today ? pullDay(usual, hour, s.now, mode) : usual;
  // the hours before now: what crosslah showed then, or the usual where the log has none
  const log = new Map((today ? s.h?.shown?.[mode] ?? [] : []).map(([e, m]) => [e * 1000, m]));
  // forecast rain per hour (NEA for the next 2 hours, then MET Malaysia for JB), shown above the bars
  const wxHr = (hr: number) => { const k = wxAt(advisories?.weather, c, day0 + hr * 3600_000 + 1800_000)?.kind; return k === 'rain' || k === 'thunder' ? k : null; };
  const bars = series.slice(FIRST_HR).map((u, i): HourBar => {
    const h = FIRST_HR + i, past = today && h < hour, kept = past ? log.get(day0 + h * 3600_000) : undefined;
    const m = kept ?? u, isNow = today && h === hour && s.now != null, soon = today && s.now != null && h > hour && h <= hour + AHEAD;
    return { h, m, past, level: today ? besideNow(s.level(m), m, s.now, s.nowLevel) : s.level(m), est: !past && !isNow && !soon, say: kept != null || isNow ? undefined : soon ? w.forecast : w.usual, wx: wxHr(h) };
  });
  const extremes = dayExtremes(usual);
  const before = Math.max(0, hour - FIRST_HR), soonN = s.now == null ? 0 : Math.max(0, Math.min(24, hour + AHEAD + 1) - Math.max(hour, FIRST_HR));

  const longWk = nextLongWeekend(now);
  const dayText = (o: number) => { const d = new Date(sgMidnight(now, o)); return `${d.toLocaleDateString(LOCALE[lang], { weekday: 'short', timeZone: 'Asia/Singapore' })} ${d.toLocaleDateString('en-SG', { day: 'numeric', timeZone: 'Asia/Singapore' })}`; };
  const has = bars.some((b) => b.m != null);

  return (
    <>
      <div className="plan-top">
        <DayChips label={t.pickDay}>
          {Array.from({ length: DAYS }, (_, o) => <button key={o} type="button" aria-pressed={o === offset} onClick={() => setOffset(o)}>{o === 0 ? t.planToday : dayText(o)}</button>)}
        </DayChips>
      </div>
      {today ? <NextHours cw={cw} sl={walk ? null : sl} hour={hour} />
        : <OtherDay cw={cw} sl={walk ? null : sl} offset={offset} title={new Date(day0).toLocaleDateString(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' })} note={w.kindNote(w.kind[kind])} />}
      <section className="best" aria-labelledby="hour-h">
        <h2 id="hour-h">{w.hourH}</h2>
        {walk ? null : <Pills<Crossing> label={w.hourH} value={c} onChange={setC} options={[{ v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />}
        <HourChart what={`${c}:${mode}:${offset}:${direction}`} now={today ? hour : null} onPick={setPickedHr} rest={today ? hour : extremes?.slow.hr}
          label={`${w.hourH}, ${t[c]}, ${today ? t.planToday : dayText(offset)}`} bars={bars}
          spans={today && has ? [[w.earlier, before], [w.forecast, soonN], [w.usual, 24 - FIRST_HR - before - soonN]] : undefined}
          above={bars.some((b) => wxHr(b.h)) ? (
            <div className="hour-wx" aria-label={`${t.wxRain}: ${bars.filter((b) => wxHr(b.h)).map((b) => H(b.h)).join(', ')}`} role="img">
              {bars.map((b, i) => {
                // one icon where a rainy stretch starts, a thin line under the rest of it
                const k = wxHr(b.h), start = k && (i === 0 || wxHr(bars[i - 1]!.h) !== k);
                return <span key={b.h} className={k ? `on ${k}` : ''}>{start ? <WxIcon kind={k!} /> : null}</span>;
              })}
            </div>
          ) : null} />
        <RoadSay s={s} hour={pickedHr ?? (today ? hour : extremes?.slow.hr ?? null)} at={day0} />
      </section>
      {longWk ? <p className="muted small plan-long">{t.nextLong(`${dayMonth(longWk.from, lang)}–${dayMonth(longWk.to, lang)}`)}</p> : null}
    </>
  );
}

/** lv: how jammed that time is, as on the chart below; only the looks that colour the table use it (v2.0.0) */
type Cell = { m: number | null; about?: boolean; sub?: string; quick?: boolean; lv?: Level };
/** Minutes per crossing, a row each: one column when there is one crossing (walk). */
function PlanTable({ rows, names }: { rows: [string, Cell[]][]; names: string[] }) {
  const { t, lang, look } = useApp();
  const w = PLAN_WORDS[lang], lv = (x: Cell) => (look !== 'classic' && x.m != null && x.lv ? x.lv : 0);
  return (
    <table className={`plan-table n${names.length}`}>
      <thead><tr><th scope="col">{w.minutes}</th>{names.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
      <tbody>
        {rows.map(([name, cells]) => (
          <tr key={name}><th scope="row">{name}</th>{cells.map((x, i) => (
            <td key={i}><span className={lv(x) ? `lvx v${lv(x)}` : undefined}>{x.m == null ? <span className="muted">{t.noData}</span> : <b>{x.about ? '~' : ''}{Math.round(x.m)}</b>}{x.sub && x.m != null ? <small>{x.sub}</small> : null}{x.quick ? <em>{w.quicker}</em> : null}{lv(x) ? <i className="pl-lvl">{t.level[lv(x)]}</i> : null}</span></td>
          ))}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** Today: go now or later, and by which crossing. The sentence never says more than the ranges in the table allow. */
function NextHours({ cw, sl, hour }: { cw: PlanSide; sl: PlanSide | null; hour: number }) {
  const { t, lang, mode } = useApp();
  const w = PLAN_WORDS[lang], sides = sl ? [cw, sl] : [cw];
  const H = (k: number) => hourText(hour + k, lang);
  const side = (x: PlanSide): Side => ({ now: x.now, ahead: forecastAhead(acrossMidnight(x.days[0]!, x.days[1]!, hour), x.now, mode).map((a) => ({ ...a, r: a.m == null ? null : forecastRange(a.m, a.k) })) });
  const v = sides.map(side), live = v.some((x) => x.now != null);
  const ad = advice(v[0]!, v[1] ?? null);
  const ease = live ? easing(sides.map((x) => pullDay(x.days[0]!, hour, x.now, mode)), hour) : null;
  const later = ad.later;
  const say = [
    live || !v.some((x) => x.ahead.some((a) => a.m != null)) ? null : w.noLive,
    ad.now === 'same' ? w.advSame : ad.now ? w.advNow(t[ad.now]) : null,
    !later ? null : later.k === 'close' ? w.advClose : later.k === 'stays' ? w.advStays(H(later.until)) : w.advFrom(t[later.c], H(later.from)),
    ease === 'flat' ? w.waitFlat : ease ? w.eases(hourText(ease.hr, lang)) : null,
  ].filter(Boolean).join(' ');
  const order = ['causeway', 'second_link'] as const;
  const rows: [string, Cell[]][] = [
    ...(live ? [[w.nowRow, v.map((x, i) => ({ m: x.now, quick: ad.now === order[i], lv: sides[i]!.nowLevel }))] as [string, Cell[]]] : []),
    ...Array.from({ length: AHEAD }, (_, i): [string, Cell[]] => [H(i + 1), v.map((x, j) => { const a = x.ahead[i]!; return { m: a.m, about: true, sub: a.r ? `${a.r[0]}–${a.r[1]}` : undefined, quick: ad.quick[i] === order[j], lv: besideNow(sides[j]!.level(a.m), a.m, x.now, sides[j]!.nowLevel) }; })]),
  ];
  return (
    <section className="best plan-next" aria-labelledby="next-h">
      <h2 id="next-h">{w.goNow}</h2>
      {say ? <p className="plan-say">{say}</p> : null}
      <PlanTable rows={rows} names={sides.map((x) => t[x.c])} />
      {live ? <p className="muted small">{w.nextNote}</p> : null}
    </section>
  );
}

/** Another day: its slowest and quickest hour on each crossing. */
function OtherDay({ cw, sl, offset, title, note }: { cw: PlanSide; sl: PlanSide | null; offset: number; title: string; note: string }) {
  const { t, lang } = useApp();
  const w = PLAN_WORDS[lang], sides = sl ? [cw, sl] : [cw], days = sides.map((x) => x.days[offset]!);
  const ad = dayAdvice(days), ex = days.map(dayExtremes);
  const row = (k: 'quick' | 'slow'): Cell[] => ex.map((x, i) => ({ m: x?.[k].m ?? null, about: true, sub: x ? hourText(x[k].hr, lang) : undefined, lv: sides[i]!.level(x?.[k].m) }));
  return (
    <section className="best plan-next" aria-labelledby="next-h">
      <h2 id="next-h">{title}</h2>
      {ad ? <p className="plan-say">{ad === 'flat' ? w.flatDay : w.slowQuick(hourText(ad.slow, lang), hourText(ad.quick, lang))}</p> : null}
      <PlanTable rows={[[w.quickest, row('quick')], [w.slowest, row('slow')]]} names={sides.map((x) => t[x.c])} />
      <p className="muted small">{note}</p>
    </section>
  );
}

/** One sentence on the road at an hour of that kind of day, and the way to all of it in Trends. */
function RoadSay({ s, hour, at }: { s: PlanSide; hour: number | null; at: number }) {
  const { t, lang, mode, direction } = useApp();
  const w = PLAN_WORDS[lang], kinds = s.h?.kinds, bus = mode === 'bus', parts = roadPartsFor(mode);
  if (!kinds || !parts.length) return null;
  const kind = dayKind(at), enough = (kinds.days[kind]?.[0] ?? 0) >= KIND_DAYS;
  const r = enough && hour != null ? kindRoad(kinds.cells, kind, hour, parts) : null;
  const h = hour == null ? '' : hourText(hour, lang);
  const text = !enough ? (bus ? w.bridgeWait : w.roadWait) : !r ? null
    : bus ? w.bridgeAt(h, t.roadLvlIn[r === 'clear' ? 0 : r.level]!) : r === 'clear' ? w.roadClear(h) : w.roadAt(h, t.roadLvlIn[r.level]!, whereOf(w, direction, r.part));
  return (
    <div className="plan-road">
      {text ? <p className={enough ? '' : 'muted'}>{text}</p> : null}
      <a className="plan-link" href="#/plan/trends" onClick={() => { kindLink.kind = kind; }}><span>{bus ? w.seeBridge : w.seeParts}</span><span aria-hidden="true">›</span></a>
    </div>
  );
}
