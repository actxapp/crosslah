// Trends (v1.7.0): the week ahead by date, where the queue stands on each kind of day, and what crosslah showed in the
// last 7 days. The same usual pattern as Trip (usePlan.ts), so the two never disagree.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ModeSwitch } from './Home';
import { useApp } from '../lib/store';
import { nearestBox } from '../lib/clock';
import { hourLabel } from '../lib/i18n';
import { PLAN_WORDS } from '../lib/i18n-plan';
import { HourChart } from './HourChart';
import type { Crossing, Mode } from '../lib/types';
import { effectiveDow } from '../lib/holidays';
import { Pills } from '../ui';
import { modeLevel, type Level } from '../lib/levels';
import { quickestCrossing, shownCrossing } from '../lib/nav';
import { KINDS, KIND_DAYS, dayKind, dayTag, kindLink, readyOn, schoolOnly, type DayKind } from '../lib/daykind';
import { FIRST_HR, fullDays, kindCells, longestKm, partLevel, usualKm, queueSpan, runs, sgMidnight } from '../lib/planday';
import type { Series } from '../lib/forecast';
import { worstWindow } from '../lib/peak';
import { roadPartsFor } from '../lib/roads';
import { levelBg } from './RoadParts';
import { DayChips, LOCALE, dayMonth, hourText, partSide, whereOf } from './planParts';
import { DAYS, usePlanSide, type PlanSide } from './usePlan';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const ROAD_HOURS = HOURS.slice(FIRST_HR);

export default function Trends() {
  const { t, lang, now, mode, crossing: picked, pickCrossing: setC } = useApp();
  const w = PLAN_WORDS[lang], walk = mode === 'walk';
  const cw = usePlanSide('causeway', mode), sl = usePlanSide('second_link', mode);
  const c = walk ? 'causeway' : shownCrossing(picked, quickestCrossing(cw.now, sl.now));
  const s = c === 'causeway' ? cw : sl;
  const hour = new Date(now + 8 * 3600_000).getUTCHours(), today0 = sgMidnight(now);
  const date = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(LOCALE[lang], { ...o, timeZone: 'Asia/Singapore' });
  const dayNum = (ms: number, first: boolean) => {
    const wd = date(ms, { weekday: 'short' }), n = new Date(ms + 8 * 3600_000).getUTCDate();
    return first || n === 1 ? `${wd} ${date(ms, { day: 'numeric', month: 'short' })}` : `${wd} ${n}`;
  };

  const usualNow = s.days[0]?.[hour] ?? null, tag = dayTag(now);
  const d = s.now != null && usualNow != null ? Math.round(s.now - usualNow) : null;
  // a holiday runs like its own kind of day, so it is not compared with "a usual Friday"; the Sunday that ends a break is
  const when = w.whenAt(tag && tag !== 'last' ? w.tag[tag] : date(now, { weekday: 'long' }), hourText(hour, lang));

  // the next 7 dates, tomorrow first
  const week = Array.from({ length: DAYS - 1 }, (_, i) => { const start = today0 + (i + 1) * 86400_000, tg = dayTag(start); return { start, s: s.days[i + 1]!, sub: tg ? w.tag[tg] : undefined }; });
  const worst = worstWindow(week.map((x) => x.s));
  const last = fullDays(s.h?.shown?.[mode], today0);
  const early = !s.h?.usual_kinds?.[mode]?.length;
  const rows = (xs: { start: number; s: Series; sub?: string }[]) => xs.map((x) => ({ key: x.start, name: dayNum(x.start, false), long: date(x.start, { weekday: 'short', day: 'numeric', month: 'short' }), sub: x.sub, s: x.s }));

  return (
    <div className="view plan trends">
      <div className="plan-top">
        <ModeSwitch />
        {walk ? null : <Pills<Crossing> label={t.trends} value={c} onChange={setC} options={[{ v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />}
      </div>

      {s.now != null ? (
        <section className="best trend-now"><p><b>{s.now} {t.min}</b> {d == null ? t.now : Math.abs(d) < 3 ? w.nowSame(when) : d > 0 ? w.nowMore(d, when) : w.nowLess(-d, when)}</p></section>
      ) : null}

      <section className="best" aria-labelledby="week-h">
        <h2 id="week-h">{w.weekH}</h2>
        {week.some((x) => x.s.some((m) => m != null)) ? (
          <>
            {worst ? <p>{w.worst} <b>{date(week[worst.dow]!.start, { weekday: 'short', day: 'numeric', month: 'short' })}, {hourText(worst.from, lang)}–{hourText(worst.to, lang)}</b></p> : null}
            <HeatDays rows={rows(week)} level={s.level} label={w.weekH} about what={`${c}:${mode}`} />
            <Legend />
            <p className="muted small">{early ? w.weekEarly : w.weekNote}</p>
          </>
        ) : <p className="muted">{t.noData}</p>}
      </section>

      <QueuePlace s={s} mode={mode} />
      <Checkpoints key={mode} s={s} mode={mode} hour={hour} />

      <section className="best" aria-labelledby="last-h">
        <h2 id="last-h">{w.last7H}</h2>
        {last ? (
          <>
            <p className="muted small">{w.last7Note}</p>
            <HeatDays rows={rows(last.map((x) => ({ ...x, sub: undefined })))} level={s.level} label={w.last7H} what={`${c}:${mode}`} />
          </>
        ) : <p className="muted">{w.last7Wait}</p>}
      </section>
    </div>
  );
}

/** The five level colours, as on Now and Trip. */
function Legend() {
  const { t } = useApp();
  return (
    <p className="status-legend" aria-hidden="true">
      {([1, 2, 3, 4, 5] as const).map((l) => <span key={l}><i className={`heat-cell s${l}`} />{t.level[l]}</span>)}
    </p>
  );
}

type Row = { key: number; name: string; long: string; sub?: string; s: Series };
/** Days down, hours across. The whole grid is one control: a tap or drag picks an hour, arrow keys move by hour and day. */
function HeatDays({ rows, level, label, about, what }: { rows: Row[]; level: (m: number | null) => Level; label: string; about?: boolean; what: string }) {
  const { t, lang, pieces: { WeekPlot } } = useApp();
  const [sel, setSel] = useState<[number, number] | null>(null);
  useEffect(() => setSel(null), [what]);
  const body = useRef<HTMLDivElement>(null);
  // unpicked, the slowest hour is read out
  let top: [number, number] = [0, 0];
  rows.forEach((r, i) => r.s.forEach((m, h) => { if (m != null && m > (rows[top[0]]!.s[top[1]] ?? -1)) top = [i, h]; }));
  const high = Math.max(60, rows[top[0]]?.s[top[1]] ?? 0);
  const [ri, h] = sel && rows[sel[0]] ? sel : top;
  const m = rows[ri]?.s[h] ?? null, lvl = level(m);
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const lines = [...(body.current?.querySelectorAll<HTMLElement>('.heat7-cells') ?? [])];
    const boxes = lines.map((x) => x.getBoundingClientRect());
    const i = nearestBox(boxes, e.clientX, e.clientY), b = boxes[i];
    if (b) setSel([i, WeekPlot?.at ? WeekPlot.at(e.clientX - b.left, b.width, HOURS.map((x) => level(rows[i]!.s[x] ?? null)), HOURS.map((x) => rows[i]!.s[x] ?? null), e.clientY - b.top, b.height) : Math.min(23, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * 24)))]);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (e.key === 'Escape') setSel(null);
    if (!by) return;
    e.preventDefault();
    setSel([Math.min(rows.length - 1, Math.max(0, ri + by[0]!)), Math.min(23, Math.max(0, h + by[1]!))]);
  };
  const said = `${rows[ri]?.long}, ${hourLabel(h, lang)}`;
  return (
    <div className="heat7">
      <p className="hour-read" aria-live="polite"><strong>{said}</strong> {m == null ? t.noData : <><b>{about ? '~' : ''}{Math.round(m)}</b> {t.min}{lvl ? <> · {t.level[lvl]}</> : null}</>}</p>
      <div ref={body} className="heat7-body" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={rows.length * 24 - 1} aria-valuenow={ri * 24 + h}
        aria-valuetext={`${said}: ${m == null ? t.noData : `${Math.round(m)} ${t.min}${lvl ? `, ${t.level[lvl]}` : ''}`}`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); at(e); }} onPointerMove={(e) => { if (e.buttons) at(e); }} onKeyDown={key}>
        {rows.map((r, i) => (
          <div key={r.key} className="heat7-row" aria-hidden="true">
            <span>{r.name}{r.sub ? <small>{r.sub}</small> : null}</span>
            <div className={`heat7-cells${WeekPlot ? ' own' : ''}`}>{WeekPlot ? <WeekPlot name={r.name} top={high} mins={HOURS.map((x) => r.s[x] ?? null)} levels={HOURS.map((x) => level(r.s[x] ?? null))} sel={sel && i === ri ? h : null} /> : HOURS.map((x) => <i key={x} className={`heat-cell s${level(r.s[x] ?? null)}${sel && i === ri && x === h ? ' sel' : ''}`} />)}</div>
          </div>
        ))}
      </div>
      {WeekPlot?.note ? <p className="muted small heat7-note">{WeekPlot.note(lang)}</p> : <div className="heat7-axis hour-axis" aria-hidden="true">{(WeekPlot?.axis ?? [0, 6, 12, 18]).map((x, i, all) => <span key={x} style={{ left: `${(i / all.length) * 100}%` }}>{hourLabel(x, lang)}</span>)}</div>}
    </div>
  );
}

/** v1.8.0: how long the queue usually is, by hour, for the kind of day picked. Bus: on the bridge. */
function UsualKm({ s, kind, mode, what }: { s: PlanSide; kind: DayKind; mode: Mode; what: string }) {
  const { t, lang, now } = useApp();
  const w = PLAN_WORDS[lang], km = usualKm(s.h?.kinds?.cells, kind, roadPartsFor(mode)), top = km && longestKm(km);
  if (!km || !top) return null;
  const hour = new Date(now + 8 * 3600_000).getUTCHours(), today = kind === dayKind(now) && hour >= FIRST_HR;
  const say = (x: number) => (x ? t.queueKmLen(x.toFixed(1)) : t.queueNone);
  return (
    <div className="usual-km">
      <h3 className="chart-h">{w.kmH}</h3>
      <p>{top === 'none' ? w.kmNone : w.kmSay(hourText(top.hr, lang), t.queueAbout(top.km.toFixed(1)).replace(/ (?=\S+$)/, '\u00a0'))}</p>
      {top === 'none' ? null : (
        <HourChart what={what} label={w.kmH} now={today ? hour : null} rest={today && km[hour] != null ? hour : top.hr} step={1} fmt={say}
          bars={ROAD_HOURS.map((h) => ({ h, m: km[h] ?? null, level: 0 as const, say: w.usual }))} />
      )}
    </div>
  );
}

/** Where the queue usually stands, per kind of day: a strip per part of the road, never the booths. Bus: the bridge only
 *  (own lanes near the checkpoints). Walking: nothing to show. */
function QueuePlace({ s, mode }: { s: PlanSide; mode: Mode }) {
  const { t, lang, now, direction } = useApp();
  const w = PLAN_WORDS[lang], kinds = s.h?.kinds, parts = roadPartsFor(mode), bus = mode === 'bus';
  const [kind, setKind] = useState<DayKind>(() => kindLink.kind ?? dayKind(now));
  const ref = useRef<HTMLElement>(null), shown = !!kinds && parts.length > 0;
  // opened from a day on Trip: that day's kind, brought into view once its data is in
  useEffect(() => {
    if (!kindLink.kind || !shown) return;
    kindLink.kind = null;
    ref.current?.scrollIntoView({ block: 'start' });
  }, [shown]);
  if (!kinds || !parts.length) return null;
  const [n, from, to] = kinds.days[kind] ?? [0, '', ''], enough = n >= KIND_DAYS;
  const cells = kindCells(kinds.cells, kind), by = new Map(cells.map((x) => [x[1], x]));
  const span = enough ? queueSpan(kinds.cells, kind, parts) : null, by3 = readyOn(kind, now, n);
  const H = (x: number) => hourText(x, lang);
  const name = (p: 1 | 3 | 4) => ({ sg: t.beforeSg, jb: t.beforeJb, bridge: t.stageBridge })[partSide(direction, p)];
  return (
    <section ref={ref} className="best queue-place" aria-labelledby="queue-h">
      <h2 id="queue-h">{bus ? w.bridgeH : w.queueH}</h2>
      <div className="kinds" role="group" aria-label={w.kindPick}>
        {KINDS.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{w.kind[k]}<small>{w.kindSub[k]}</small></button>)}
      </div>
      {!enough || span == null ? (
        <>
          <p>{w.collect(Math.min(n, KIND_DAYS))}</p>
          {by3 ? <p className="muted small">{w.collectBy(dayMonth(by3, lang))}</p> : null}
        </>
      ) : (
        <>
          <p aria-live="polite">{span === 'clear' ? w.queueClear : span === 'light' ? w.queueLight : w.queueSay(whereOf(w, direction, span.part), H(span.from), H(span.to))}</p>
          <div>
            {parts.map((p) => (
              <div key={p} className="road-day" role="img" aria-label={`${name(p)}: ${runs(cells, p).map(([l, a, b]) => `${t.roadLvlIn[l]} ${H(a)}–${H(b)}`).join(', ') || t.noData}`}>
                <span>{name(p)}</span>
                <div>{ROAD_HOURS.map((x) => <i key={x} style={{ background: levelBg(partLevel(by.get(x), p)) }} />)}</div>
              </div>
            ))}
            <div className="hour-axis" aria-hidden="true">{[6, 12, 18, 23].map((x) => <span key={x} className={x === 23 ? 'end' : ''} style={x === 23 ? undefined : { left: `${((x - FIRST_HR + 0.5) / ROAD_HOURS.length) * 100}%` }}>{hourLabel(x, lang)}</span>)}</div>
          </div>
          <p className="status-legend" aria-hidden="true">{([0, 1, 2, 3] as const).map((l) => <span key={l}><i className="heat-cell" style={{ background: levelBg(l) }} />{t.roadLvl[l]}</span>)}</p>
          <p className="muted small">{w.fromDays(n)}{schoolOnly(from, to) ? ` ${w.schoolOnly}` : ''}</p>
          <UsualKm s={s} kind={kind} mode={mode} what={`${s.c}:${direction}:${mode}:${kind}`} />
        </>
      )}
    </section>
  );
}

/** Bus and walk: the queues inside the checkpoints, and the recorded bus trips door to door, folded. */
function Checkpoints({ s, mode, hour }: { s: PlanSide; mode: Mode; hour: number }) {
  const { t, lang, n, zone, now, network, snapshot, direction } = useApp();
  const w = PLAN_WORDS[lang], bus = mode === 'bus', h = s.h;
  const [offset, setOffset] = useState(0);
  const zones = bus || mode === 'walk' ? Object.keys(h?.ciq_typical ?? h?.ciq ?? {}) : [];
  if (!zones.length) return null;
  const start = sgMidnight(now, offset), startHr = start / 3600_000, dow = effectiveDow(start), today = offset === 0;
  const head = network?.options.find((o) => o.headline === `${s.c}_${direction}`), live = head ? snapshot?.journeys[head.id] : undefined;
  const dayText = new Date(start).toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
  // recorded where people reported, this hour's live figure, the usual week elsewhere
  const chart = (id: string, title: string, rec: Map<number, number | null>, usual: Map<string, number>, quiet: number, nowM: number | null): ReactNode => (
    <div key={id}>
      <h3 className="chart-h">{title}</h3>
      <HourChart what={`${id}:${offset}`} now={today ? hour : null} label={`${title}, ${dayText}`}
        bars={HOURS.map((hr) => {
          const past = offset < 0 || hr <= hour, r = past ? rec.get(startHr + hr) ?? (today && hr === hour ? nowM : null) : null, m = r ?? usual.get(`${dow}:${hr}`) ?? null;
          return { h: hr, m, level: m == null || !(quiet > 0) || !Number.isFinite(quiet) ? 0 : modeLevel('bus', m / quiet), est: r == null && m != null, say: r == null ? w.usual : undefined };
        })} />
    </div>
  );
  const grid = (xs: [number, number, number, number?][] | undefined) => ({ usual: new Map((xs ?? []).map(([d, hr, m]) => [`${d}:${hr}`, m])), quiet: Math.min(...(xs ?? []).map((x) => x[2])) });
  const door = grid(h?.typical);
  return (
    <details className="fold plan-fold">
      <summary><span>{bus ? w.busH : w.ckptH}</span></summary>
      {bus ? (
        <>
          <DayChips label={t.pickDay}>
            {[-7, -6, -5, -4, -3, -2, -1, 0].map((o) => <button key={o} type="button" aria-pressed={o === offset} onClick={() => setOffset(o)}>
              {o === 0 ? t.planToday : new Date(sgMidnight(now, o)).toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' })}</button>)}
          </DayChips>
          {chart('door', t.busDoorH, new Map((h?.total ?? []).map(([e, m]) => [Math.floor(e / 3600), m])), door.usual, door.quiet, live?.[0] ?? null)}
        </>
      ) : null}
      {zones.map((z) => {
        const g = grid(h?.ciq_typical?.[z]), i = head?.legs.findIndex((l) => l.t === 'ciq' && l.z === z) ?? -1;
        return chart(z, n(zone(z)?.name), new Map((h?.ciq[z] ?? []).map((p) => [Math.floor(p[0] / 3600), p[2]])), g.usual, g.quiet, i < 0 ? null : live?.[3]?.[i] ?? null);
      })}
      <p className="muted small">{t.ciqEstNote}</p>
    </details>
  );
}
