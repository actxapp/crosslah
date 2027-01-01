// After the checkpoint (v1.9.0): the whole trip in Plan, the departures in After, and "You're through" on Now.
// Every time says where it comes from: Live only for a bus standing there now, Timetable for the rest.
import { useCallback, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useAnswer } from './Home';
import { useOnward, useOnwardDoc, type Onward } from './useOnward';
import { usePlanSide } from './usePlan';
import { LOCALE } from './planParts';
import { ONWARD_WORDS, type OnwardWords } from '../lib/i18n-onward';
import { PLAN_WORDS } from '../lib/i18n-plan';
import { clockAt } from '../lib/crossing';
import { acrossMidnight, forecastAhead } from '../lib/planday';
import { HUBS, PICK, closeThrough, jbPlaces, pickIn, placeChips, placeOf, stationIn, throughNow, usualWaits, whenOf, type Through } from '../lib/onwardPicks';
import { WALK_HUB, boardRows, busBase, feedState, feedUp, goOn, isTrain, lastBack, low, noChange, planBack, planHome, planOut, stationIndex, startsLater, tripRuns, walkBase, type Base, type Go, type HomeGo, type OnwardDoc, type Plan, type Step, type Trouble, type Way } from '../lib/onward';
import { boxFor, mrtTrouble, slowLines } from '../lib/trouble';
import { lsGet, lsSet, useApp } from '../lib/store';
import { loadTrips } from '../tracker/trip';
import type { Crossing, Direction, NextBus } from '../lib/types';
import { Pills } from '../ui';
import { phone } from '../lib/phone';

const MIN = 60_000, KTMB = 'https://www.ktmb.com.my/';

// ---------- words with names and times in them ----------
function useSay() {
  const { lang, now } = useApp();
  const w = ONWARD_WORDS[lang];
  const clock = (t: number) => clockAt(t, lang).replace(/ /g, '\u00a0');
  return {
    w, lang, clock,
    /** with the day when it is not plain which one */
    when: (t: number) => {
      const k = whenOf(t, now), c = clock(t);
      return k === 'time' ? c : k === 'tomorrow' ? w.tomorrow(c) : w.onDay(new Date(t).toLocaleDateString(LOCALE[lang], { weekday: 'long', timeZone: 'Asia/Singapore' }), c);
    },
    place: (id: string) => { const p = placeOf(id); return p ? (p.short ?? p.name)[lang] : id; },
    svc: (s: string) => (s === 'SS' ? w.train : s === 'ETS' ? w.ets : s === '*' ? w.allWays : s),
  };
}
/** the name inside a sentence in bold, wherever the language puts it */
function Bold({ text, name }: { text: string; name: string }) {
  const i = text.indexOf(name);
  return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<b>{name}</b>{text.slice(i + name.length)}</>;
}
const Chip = ({ s }: { s: string }) => <span className={`route-chip${isTrain(s) ? ' rail' : ''}`}>{s === 'SS' ? 'KTM' : s}</span>;
function Src({ live, text }: { live: boolean; text?: string }) {
  const { w } = useSay();
  return <span className={live ? 'src-live' : 'src-plan'}><i aria-hidden="true" />{text ?? (live ? w.live : w.timetable)}</span>;
}
const TrainLink = () => { const { w } = useSay(); return <a className="link-btn on-link" href={KTMB} target="_blank" rel="noopener noreferrer">{w.ktmb}</a>; };

// ---------- trouble on the way ----------
type On = { way: Way; ride: Go['ride'] };
const troublesOf = (o: Onward, on: On[]): Trouble[] => on.flatMap((g) => o.find(g.way, g.ride));
/** The one yellow box: not running, or a timetable too old for times */
function TroubleBox({ o, goes }: { o: Onward; goes: On[] }) {
  const { w, clock, svc } = useSay();
  const box = boxFor(troublesOf(o, goes)), n = o.live?.notice;
  if (!box) return null;
  const own = box.first.by === 'owner' && n ? n : null, train = goes.some((g) => g.way.feed === 'ktm') && feedState('ktm', o.doc.feeds.ktm, o.now) === 'old';
  return (
    <div className="on-box" role="status">
      <b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.4v.1" /></svg>{own ? w.off(own.svc.map(svc).join(', ')) : train ? w.oldTrain : w.oldBus}</b>
      <p>{own ? w.until(own.text, clock(Date.parse(own.until))) : w.oldText}</p>
      {own ? <p className="small">{w.byUs(clock(Date.parse(own.at)))} {own.url ? <a href={own.url} target="_blank" rel="noopener noreferrer">{w.official}</a> : null}</p>
        : train ? <p className="small"><a href={KTMB} target="_blank" rel="noopener noreferrer">{w.ktmb}</a></p> : null}
      {box.more ? <p className="small">{w.plusMore(box.more)}</p> : null}
    </div>
  );
}
/** What only makes it slower: a line each */
function SlowLines({ o, goes }: { o: Onward; goes: On[] }) {
  const { w, lang, clock } = useSay();
  return <>{slowLines(troublesOf(o, goes)).map((x) => {
    const t = clock(x.until ?? o.now);
    return <p key={`${x.by}${x.text}`} className="on-note">{x.by === 'met' ? w.met(lang === 'en' ? x.text || w.metAny : lang === 'ms' ? x.text_ms || w.metAny : w.metAny, t) : <>{w.until(x.text ?? '', t)} {x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{w.official}</a> : null}</>}</p>;
  })}</>;
}
/** LTA's word on each MRT line of the way home; silent while LTA's answer is missing or old */
function LineState({ lines }: { lines: string }) {
  const { advisories, now } = useApp();
  const { w } = useSay();
  const bad = lines ? mrtTrouble(advisories, lines, now) : null;
  if (!bad) return null;
  return <>{[...new Set(lines.split(','))].map((l) => {
    const late = bad.some((b) => b.line === l), name = w.lines[l] ?? l;
    return late ? <p key={l} className="on-late">{w.lineBad(name)}</p> : <p key={l} className="on-ok"><Src live text={w.lineOk(name)} /></p>;
  })}</>;
}

// ---------- picking a place or a home station ----------
function usePick(key: string): [unknown, (v: string) => void] {
  const [v, set] = useState<unknown>(() => lsGet<unknown>(key, null));
  return [v, (x) => { set(x); lsSet(key, x); }];
}
function PlaceChips({ ids, value, onPick }: { ids: string[]; value: string | null; onPick: (id: string) => void }) {
  const { w, place } = useSay();
  const [all, setAll] = useState(false);
  const { chips, more } = placeChips(ids, value);
  return (
    <div className="chips" role="group" aria-label={w.whereH}>
      {(all ? ids : chips).map((id) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)}>{place(id)}</button>)}
      {more ? <button type="button" className="chip-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? w.fewer : w.more}</button> : null}
    </div>
  );
}
function HomePick({ doc, value, onPick }: { doc: OnwardDoc; value: string | null; onPick: (code: string) => void }) {
  const { w } = useSay();
  const list = useMemo(() => (doc.mrt?.stations ?? []).map(([codes, name]) => ({ code: codes.split('/')[0]!, codes, name })).sort((a, b) => a.name.localeCompare(b.name)), [doc.mrt]);
  // a station can be saved under any of its codes
  const i = value ? stationIndex(doc.mrt, value) : -1, shown = i < 0 ? '' : doc.mrt!.stations[i]![0].split('/')[0]!;
  return (
    <div className="on-home">
      <label><span>{w.homePick}</span>
        <select value={shown} onChange={(e) => { if (e.target.value) onPick(e.target.value); }}>
          <option value="" disabled>{w.homeNone}</option>
          {list.map((s) => <option key={s.code} value={s.code}>{`${s.name} (${s.codes})`}</option>)}
        </select>
      </label>
      <p className="muted small">{w.homeKept}</p>
    </div>
  );
}
const stationName = (doc: OnwardDoc, code: string) => doc.mrt?.stations[stationIndex(doc.mrt, code)]?.[1] ?? code;

/** LTA's live buses at the stop after Singapore immigration; null when the reading is old */
function useBay(doc: OnwardDoc): { bays: Record<string, NextBus[]> | null; waits: Record<string, number> } {
  const { stops, routes, now } = useApp();
  const waits = useMemo(() => usualWaits(routes?.routes ?? [], Object.keys(doc.sgbus ?? {})), [routes, doc.sgbus]);
  const fresh = stops && now - Date.parse(stops.generated_at) < 5 * MIN;
  return { bays: fresh ? stops.next?.st_wdl_bay_sg?.jb_to_sg ?? null : null, waits };
}

// ---------- Plan, Trip ----------
export type FromPick = { areas: { id: string; name: string }[]; from: string; setFrom: (id: string) => void; nearMe: () => void; locating: boolean };
const AHEAD_H = [0, 1, 2, 3];
/** how much longer the checkpoints are expected to take `h` hours from now, by the forecast of "Go now or later?" */
function useLater(c: Crossing, h: number): number {
  const { mode, now } = useApp();
  const s = usePlanSide(c, mode), hour = new Date(now + 8 * 3600_000).getUTCHours();
  if (!h || s.now == null) return 0;
  const m = forecastAhead(acrossMidnight(s.days[0]!, s.days[1]!, hour), s.now, mode)[h - 1]?.m;
  return m == null ? 0 : m - s.now;
}

/** The whole trip, by bus or on foot: where to, then step by step, then the other ways. */
export function PlanOnward({ doc, pick }: { doc: OnwardDoc; pick: FromPick }) {
  const { direction, mode, network, routes, snapshot, t } = useApp();
  const { w, place } = useSay();
  const o = useOnward(doc), out = direction === 'sg_to_jb', walk = mode === 'walk';
  const [saved, setPlace] = usePick(PICK.place), [home, setHome] = usePick(PICK.home);
  const [h, setH] = useState(0), [open, setOpen] = useState(false);
  const extra = { causeway: useLater('causeway', h), second_link: useLater('second_link', h) };
  const parts = useAnswer('causeway', 'walk').parts;
  const { bays, waits } = useBay(doc);

  // only areas with a bus over the Causeway: what follows starts at its checkpoints
  const options = useMemo(() => (network?.options ?? []).filter((x) => x.dir === direction), [network, direction]);
  const areas = pick.areas.filter((a) => options.some((x) => x.from === a.id && x.crossing === 'causeway'));
  const f = areas.some((a) => a.id === pick.from) ? pick.from : areas[0]?.id ?? '';
  const ids = useMemo(() => (walk ? ['jb', ...jbPlaces(doc, [], '')] : jbPlaces(doc, options, f)), [doc, options, f, walk]);
  const to = out ? pickIn(saved, ids) : null, station = out ? null : stationIn(doc, home);
  const start = o.now + h * 3600_000;

  const hours = (id: string) => routes?.routes.find((r) => r.id === id)?.hours;
  const plans = useMemo((): Plan[] => {
    // running now, and by its first and last bus also when you get to it
    const running = (x: (typeof options)[number]): Base[] => { const j = snapshot?.journeys[x.id]; return j?.[0] == null || !tripRuns(x, j[3], hours, start, extra[x.crossing]) ? [] : [busBase(x, j[3], extra[x.crossing])].filter((b): b is Base => !!b); };
    const mine = walk ? [] : options.filter((x) => x.from === f);
    const foot = walk && parts ? [walkBase(parts, direction, extra.causeway)] : [];
    if (!out) return station ? planBack({ doc, station, bases: walk ? foot : mine.filter((x) => x.crossing === 'causeway').flatMap(running), bays, waits, start, now: o.now }) : [];
    const area = placeOf(to ?? '')?.area, direct = area ? mine.filter((x) => x.to === area).flatMap(running) : [];
    return planOut({ doc, live: o.live, bases: walk ? foot : mine.filter((x) => x.to === 'my_jb_city' && x.crossing === 'causeway').flatMap(running), direct: walk && to === 'jb' ? foot : direct, place: to ?? '', start, now: o.now, troubleOf: o.worst });
  }, [o, options, routes, snapshot, f, to, station, walk, out, parts, bays, waits, start, extra.causeway, extra.second_link]); // eslint-disable-line react-hooks/exhaustive-deps

  const goes = plans.flatMap((p) => p.go ?? []), area = placeOf(to ?? '')?.area;
  const unknown = h > 0 && !walk && !plans.length && startsLater(options.filter((x) => x.from === f && ((x.crossing === 'causeway' && (!out || x.to === 'my_jb_city')) || (out && x.to === area))),
    Object.fromEntries(Object.entries(snapshot?.journeys ?? {}).map(([id, j]) => [id, j?.[0]])), hours, start);
  const fromName = walk ? (out ? t.stSgCiq : t.stJbCiq) : areas.find((a) => a.id === f)?.name ?? '';
  const loading = !network || !snapshot;
  return (
    <>
      {out ? <TroubleBox o={o} goes={goes} /> : null}
      <section className="best on-where" aria-labelledby="where-h">
        <h2 id="where-h">{out ? w.whereH : w.homeH}</h2>
        {out ? <PlaceChips ids={ids} value={to} onPick={setPlace} /> : <HomePick doc={doc} value={station} onPick={setHome} />}
        <div className="on-from">
          <p><Bold text={h ? w.fromIn(fromName, h) : w.fromNow(fromName)} name={fromName} /></p>
          <button type="button" className="link-btn on-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? w.done : w.change}</button>
        </div>
        {open ? (
          <div className="on-change">
            {walk ? null : (
              <div className="plan-form">
                <label><span>{t.from}</span><select value={f} onChange={(e) => pick.setFrom(e.target.value)}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                <button type="button" className="btn ghost" onClick={pick.nearMe} disabled={pick.locating}>{pick.locating ? '…' : t.nearMe}</button>
              </div>
            )}
            {walk ? null : <p className="muted small">{t.nearMeNote}</p>}
            <div className="chips" role="group" aria-label={w.leaving}>{AHEAD_H.map((x) => <button key={x} type="button" aria-pressed={x === h} onClick={() => setH(x)}>{x ? w.leaveIn(x) : w.leaveNow}</button>)}</div>
          </div>
        ) : null}
      </section>
      {loading || (!out && !station) ? null : plans[0] ? <TripCard o={o} p={plans[0]} to={to} station={station} start={start} goes={goes} />
        : <section className="best"><p>{!out && doc.sgOld ? w.askFirstSub : unknown ? w.notYetKnown : out ? (h ? w.noBusThen : w.noBus)(place(to ?? '')) : w.noHome}</p>{out ? <AllLink /> : null}</section>}
      {plans.length > 1 ? <OtherWays plans={plans.slice(1)} title={to ? w.otherH(place(to)) : w.otherHome} walk={walk} /> : null}
    </>
  );
}
const AllLink = () => { const { w } = useSay(); return <a className="plan-link" href="#/plan/after"><span>{w.allFrom}</span><span aria-hidden="true">›</span></a>; };

const up5 = (t: number) => Math.ceil(t / (5 * MIN)) * 5 * MIN;
function TripCard({ o, p, to, station, start, goes }: { o: Onward; p: Plan; to: string | null; station: string | null; start: number; goes: Go[] }) {
  const { direction, now } = useApp();
  const { w, when, clock, place } = useSay();
  const name = to ? place(to) : station ? stationName(o.doc, station) : '', bad = p.go ? low(p.go) : 0;
  const through = () => { setMark(PICK.tap, { dir: direction, at: Date.now() }); location.hash = '#/'; };
  return (
    <section className="best on-trip" aria-labelledby="trip-h">
      <div>
        <h2 id="trip-h">{bad === 3 ? w.noneNow(name) : p.arrive == null ? w.askFirst(name) : w.by(name, when(up5(p.arrive)))}</h2>
        {bad === 3 ? null : <p className="muted">{p.total == null ? w.askFirstSub : w.wholeTrip(p.total)}</p>}
      </div>
      {p.go?.ride && !bad && p.go.later ? <p className="on-warn">{w.noMore(name, when(p.go.ride.leave))}</p> : null}
      {p.steps.length ? <Steps o={o} p={p} name={name} /> : null}
      {p.go?.ticket && !bad ? <p className="on-note">{w.ticket}</p> : null}
      {p.go && bad === 1 ? <p className="on-warn">{w.unseen(p.go.way.svc)}</p> : null}
      <SlowLines o={o} goes={p.go && bad < 3 ? [p.go] : []} />
      {p.home ? <><LineState lines={p.home.lines} />{p.home.last ? <p>{w.lastTrain(stationName(o.doc, p.home.entry), clock(p.home.last))}</p> : null}</> : null}
      {to && bad < 3 ? <BackLine o={o} to={to} arrive={p.arrive ?? now} /> : null}
      {bad === 3 && goes.length < 2 ? <AllLink /> : null}
      {goes.some((g) => isTrain(g.way.svc)) ? <TrainLink /> : null}
      {start - o.now < 30 * MIN ? <button type="button" className="btn on-through" onClick={through}>{w.through}</button> : null}
    </section>
  );
}
/** The last way back from there without a ticket, for the day of arrival */
function BackLine({ o, to, arrive }: { o: Onward; to: string; arrive: number }) {
  const { w, when, place, svc } = useSay();
  const last = lastBack(o.doc, to, arrive, o.now, o.worst);
  if (!last) return null;
  return <p>{last.ride.leave < arrive ? w.backGone(place(to)) : w.backLast(place(to), when(last.ride.leave), svc(last.way.svc))}</p>;
}

const COLOUR: Record<Step['k'], string> = { bus: 'ride', ciq: 'ciq', bridge: 'bridge', over: 'foot', ride: 'ride', walk: 'foot', go: 'go', mrt: 'go', end: 'end' };
function Steps({ o, p, name }: { o: Onward; p: Plan; name: string }) {
  const { n, zone, t, pieces: { Steps: Own } } = useApp();
  const { w, clock } = useSay();
  const zoneName = (z: string | undefined) => (z ? n(zone(z)?.name) || z : '');
  const waiting = (s: Step) => { const wait = s.wait ?? 0; return wait ? w.waitRide(wait, Math.max(1, s.min - wait)) : w.about(Math.max(1, s.min)); };
  const say = (s: Step): { title: ReactNode; sub?: ReactNode; chips?: string[] } => {
    switch (s.k) {
      case 'bus': return { title: zoneName(s.z), sub: waiting(s), chips: p.base.routes.slice(0, 1) }; // a second one is the next bus, not a choice
      case 'ciq': return { title: s.z?.startsWith('sg_') ? t.stSgCiq : t.stJbCiq, sub: w.about(Math.max(1, s.min)) };
      case 'bridge': return { title: p.base.option?.crossing === 'second_link' ? w.overLink : w.over, sub: s.wait ? w.overWait(Math.max(1, s.min)) : w.about(Math.max(1, s.min)), chips: p.steps.some((x) => x.k === 'bus') ? undefined : p.base.routes.slice(0, 1) }; // on foot to the checkpoint: the bus starts here
      case 'over': return { title: w.walkOver, sub: w.about(s.min) };
      case 'walk': return { title: w.walkTo(s.z ? (s.z.startsWith('sg_') ? t.stSgCiq : t.stJbCiq) : HUBS.jbs.name.en), sub: s.spare != null && s.spare > 0 && s.spare < 180 ? w.spare(s.min, s.spare) : w.walkMin(s.min) };
      case 'ride': return s.entry ? { title: w.busMrt(stationName(o.doc, s.entry)), sub: <>{waiting(s)} <Src live={!!p.home?.live} text={p.home?.live ? undefined : w.usual} /></>, chips: [s.svc!] } : { title: w.onTo(zoneName(s.z)), sub: waiting(s), chips: p.base.routes.slice(1) };
      case 'go': return { title: w.to(name), sub: <>{isTrain(s.svc!) ? w.aboard(s.min) : w.aboutAboard(s.min)} <Src live={!!p.go?.live} /></>, chips: [s.svc!] };
      case 'mrt': return { title: w.mrtTo(name), sub: w.mrtMin(s.min) };
      case 'end': return { title: name };
    }
  };
  if (Own) {
    // which side of the water each step is on: a checkpoint says it, the crossing itself is the strait
    const sea = p.steps.findIndex((s) => s.k === 'bridge' || s.k === 'over'), from = p.steps.find((s) => s.k === 'ciq')?.z?.startsWith('sg_') === false ? 'jb' : 'sg';
    return <Own clock={clock} steps={p.steps.map((s, i) => ({ k: s.k, cls: COLOUR[s.k], at: s.at, min: s.min, side: sea < 0 || i < sea ? from : i === sea ? 'sea' : from === 'sg' ? 'jb' : 'sg', ...((x) => ({ title: x.title, sub: x.sub, chip: x.chips?.map((c) => <Chip key={c} s={c} />) }))(say(s)) }))} />;
  }
  return (
    <ol className="on-steps">
      {p.steps.map((s, i) => {
        const x = say(s);
        return (
          <li key={`${s.k}${i}`} className={`st-${COLOUR[s.k]}`}>
            <time dateTime={new Date(s.at).toISOString()}>{clock(s.at)}</time><i aria-hidden="true" />
            <div><b>{x.title}{x.chips?.map((c) => <Chip key={c} s={c} />)}</b>{x.sub ? <span>{x.sub}</span> : null}</div>
          </li>
        );
      })}
    </ol>
  );
}

function OtherWays({ plans, title, walk }: { plans: Plan[]; title: string; walk: boolean }) {
  const { lang, t } = useApp();
  const { w, when } = useSay();
  const [all, setAll] = useState(false);
  const shown = all || plans.length <= 4 ? plans : plans.slice(0, 3), jb = plans.some((p) => p.go);
  const note = (p: Plan): string => {
    const g = p.go;
    if (!g) return noChange(p) ? w.noChange : '';
    const bad = low(g);
    if (bad) return bad === 3 ? w.notRunning : bad === 2 ? w.oldRow : w.unseen(g.way.svc);
    const gap = g.ride && g.next ? Math.round((g.next.leave - g.ride.leave) / MIN) : null, walkStep = p.steps.find((s) => s.k === 'walk');
    return [g.ticket ? w.ticket : gap != null && gap <= 40 ? w.every(gap) : '', walkStep?.spare != null && walkStep.spare < 4 ? w.tight : ''].filter(Boolean).join(' ');
  };
  return (
    <section className="best on-other" aria-labelledby="other-h">
      <h2 id="other-h">{title}</h2>
      <ol>
        {shown.map((p) => {
          const x = note(p), chips = [...(walk ? [] : p.base.routes), ...(p.go ? [p.go.way.svc] : p.home && !p.base.routes.includes(p.home.svc) ? [p.home.svc] : [])];
          return (
            <li key={p.id} className={p.go && low(p.go) ? 'off' : undefined}>
              <p className="on-row"><span className="routes">{chips.map((c) => <Chip key={c} s={c} />)}</span>{p.arrive == null ? null : <span>{w.byT(when(up5(p.arrive)))}</span>}{p.total == null ? null : <strong>{p.total} <small>{t.min}</small></strong>}</p>
              {p.total == null ? null : <TripStrip p={p} />}
              {x ? <p className="muted small">{x}</p> : null}
            </li>
          );
        })}
      </ol>
      {shown.length < plans.length ? <button type="button" className="details-btn" onClick={() => setAll(true)}>{PLAN_WORDS[lang].showAll(plans.length)}</button> : null}
      {jb ? <AllLink /> : null}
    </section>
  );
}
/** the trip as a strip, like the bus routes' own */
function TripStrip({ p }: { p: Plan }) {
  const { t } = useApp();
  const legs: [string, number, string][] = p.steps.flatMap((s): [string, number, string][] => {
    const wait = s.k === 'walk' ? s.spare ?? 0 : s.wait ?? 0, own = s.k === 'walk' ? s.min : s.min - wait;
    const kind = s.k === 'ciq' ? 'ciq' : s.k === 'bridge' || s.k === 'over' ? 'bridge' : s.k === 'walk' ? 'walk' : s.k === 'mrt' || (s.k === 'go' && isTrain(s.svc!)) ? 'rail' : 'ride';
    const a: [string, number, string] = [kind, own, kind === 'ciq' ? t.ciqQueue : kind === 'bridge' ? t.bridge : kind === 'walk' ? t.walk : t.ride], b: [string, number, string] = ['wait', wait, t.wait];
    return s.k === 'walk' ? [a, b] : [b, a];
  }).filter(([, m]) => m > 0);
  const sum = legs.reduce((a, [, m]) => a + m, 0) || 1;
  return <div className="strip" role="img" aria-label={legs.map(([, m, x]) => `${x} ${m} ${t.min}`).join(', ')}>{legs.map(([k, m], i) => <span key={i} className={`leg live ${k}`} style={{ flexGrow: Math.max(2, (m / sum) * 100) }}>{m / sum > 0.13 ? <small>{m}</small> : null}</span>)}</div>;
}

// ---------- one bus or train ----------
/** minutes to go, big; the time itself when it is more than 90 minutes away */
function InMin({ at, now }: { at: number; now: number }) {
  const { t } = useApp();
  const { when } = useSay();
  const m = Math.max(0, Math.round((at - now) / MIN));
  return m > 90 ? <strong className="on-at">{when(at)}</strong> : <strong className="on-min">{m} <small>{t.min}</small></strong>;
}
function GoRow({ g, now, first, best }: { g: Go; now: number; first: boolean; best: string }) {
  const { w, when, clock, place, svc } = useSay();
  const to = place(g.way.place), bad = low(g), train = isTrain(g.way.svc), wait = g.next ? Math.round((g.next.leave - now) / MIN) : null;
  return (
    <li className={first && !bad ? 'top' : bad ? 'off' : undefined}>
      <p className="on-name"><Chip s={g.way.svc} /><span>{train ? svc(g.way.svc) : w.busTo(to)}</span></p>
      {bad === 3 ? <strong className="on-at">{w.notRunning}</strong> : g.ride ? <InMin at={g.ride.leave} now={now} /> : <strong className="on-at">{w.checkFirst}</strong>}
      {bad === 3 ? g.ride ? <p>{w.dueAt(when(g.ride.leave))}</p> : null : g.ride && g.arrive ? <p>{train ? w.leaves(when(g.ride.leave), to, clock(g.arrive)) : <>{w.inAbout(to, when(g.arrive))}{wait != null && wait <= 90 ? `, ${w.nextIn(wait)}` : ''}</>}</p> : null}
      <p className="on-tags">{bad === 1 ? <span className="on-warn">{w.unseen(g.way.svc)}</span> : bad === 2 ? <span className="on-warn">{w.oldRow}</span> : bad ? null : <Src live={g.live} />}{g.ticket && !bad ? <span>{w.ticket}</span> : null}{first && !bad ? <b>{best}</b> : null}</p>
    </li>
  );
}
function HomeRow({ doc, g, now, first }: { doc: OnwardDoc; g: HomeGo; now: number; first: boolean }) {
  const { t } = useApp();
  const { w, when } = useSay();
  return (
    <li className={first ? 'top' : undefined}>
      <p className="on-name"><Chip s={g.svc} /><span>{w.toMrt(stationName(doc, g.entry))}</span></p>
      <InMin at={g.leave} now={now} />
      <p>{w.homeAbout(when(up5(g.arrive)))}</p>
      <p className="on-tags"><Src live={g.live} text={g.live ? undefined : g.load ? w.timetable : w.usual} />{g.load ? <span>{t.load[g.load]}</span> : null}{first ? <b>{w.quickest}</b> : null}</p>
    </li>
  );
}
/** The buses at the stop after Singapore immigration; with a home station, when each gets you there. */
function BayList({ doc, station }: { doc: OnwardDoc; station: string | null }) {
  const { now: clockNow, t } = useApp();
  const { w, when, clock } = useSay();
  const { bays, waits } = useBay(doc), now = Math.floor(clockNow / MIN) * MIN;
  // "Home about 3:15" twice: the one that leaves first goes first
  const list = (station ? planHome({ doc, station, bays, waits, ready: now, now }) : []).sort((a, b) => up5(a.arrive) - up5(b.arrive) || a.leave - b.leave);
  if (list.length) {
    const last = list.find((g) => g.last != null);
    return (
      <>
        <ol className="on-list">{list.map((g, i) => <HomeRow key={g.svc} doc={doc} g={g} now={now} first={i === 0} />)}</ol>
        <LineState lines={list[0]!.lines} />
        {last ? <p>{w.lastTrain(stationName(doc, last.entry), clock(last.last!))}</p> : null}
      </>
    );
  }
  const rows = Object.entries(doc.sgbus ?? {}).flatMap(([svc, stops]) => { const b = bays?.[svc]?.find((x) => x[0] * 1000 >= now), s = stops.at(-1); return b && s ? [{ svc, b, s, at: b[0] * 1000 }] : []; }).sort((a, b) => a.at - b.at);
  return (
    <>
      {doc.sgOld && (station || !rows.length) ? <p className="on-warn">{rows.length ? w.oldTrain : w.askFirstSub}</p> : station ? <p className="on-warn">{w.noHome}</p> : null}
      {rows.length ? (
        <ol className="on-list">{rows.map(({ svc, b, s, at }) => (
          <li key={svc}><p className="on-name"><Chip s={svc} /><span>{w.toMrt(stationName(doc, s[0]))}</span></p><InMin at={at} now={now} />
            <p>{w.offAbout(when(at + s[1] * MIN))}</p><p className="on-tags"><Src live={b[2] === 1} /><span>{t.load[b[1]]}</span></p></li>
        ))}</ol>
      ) : doc.sgOld ? null : <p className="muted">{w.nothingBay}</p>}
    </>
  );
}

// ---------- Plan, After ----------
export function After({ doc }: { doc: OnwardDoc }) {
  const { direction, setDirection, t } = useApp();
  const { w, lang } = useSay(), name = PLAN_WORDS[lang].after;
  return (
    <div className="view plan on-after">
      <Pills<Direction> label={name} value={direction} onChange={(v) => setDirection(v, 'manual')} options={[{ v: 'sg_to_jb', label: w.inJb }, { v: 'jb_to_sg', label: w.inSg }]} />
      <h2 className="sr-only">{name}: {t[direction]}</h2>
      {direction === 'sg_to_jb' ? <JbBoard doc={doc} /> : <SgBoard doc={doc} />}
    </div>
  );
}
function JbBoard({ doc }: { doc: OnwardDoc }) {
  const { w, lang, place, when } = useSay();
  const o = useOnward(doc), [hub, setHub] = useState<Way['hub']>('jbs');
  const rows = boardRows(doc, o.live, hub, o.now, o.worst), name = HUBS[hub].name[lang];
  // a notice for one place counts here too, though the row itself may still run to the others
  const every = doc.ways.filter((x) => x.hub === hub).map((way): On => ({ way, ride: rows.find((r) => r.go.way === way)?.go.ride ?? null }));
  const checked = Math.min(...(['jb', 'ktm'] as const).flatMap((f) => { const c = doc.feeds[f]?.checked; return c ? [Date.parse(c)] : []; }));
  return (
    <>
      <TroubleBox o={o} goes={every} />
      <section className="best on-leave" aria-labelledby="board-h">
        <div><h2 id="board-h">{w.leavingFrom(name)}</h2><p className="muted">{hub === 'jbs' ? w.hubNote(WALK_HUB) : w.larkinNote}</p></div>
        <Pills<Way['hub']> label={w.leavingFrom(name)} value={hub} onChange={setHub} options={[{ v: 'jbs', label: HUBS.jbs.name[lang] }, { v: 'larkin', label: HUBS.larkin.name[lang] }]} />
        <ol className="on-board">
          {rows.map(({ svc, places, go }) => {
            const bad = low(go);
            return (
              <li key={svc} className={bad ? 'off' : undefined} style={bad || !go.ride ? undefined : { '--wait': Math.min(60, Math.max(0, Math.round((go.ride.leave - o.now) / MIN))) } as CSSProperties}>
                <Chip s={svc} />
                <div><b>{places.map(place).join(', ')}</b>{bad === 1 ? <span className="on-warn">{w.unseen(svc)}</span> : bad === 2 ? <span className="on-warn">{w.oldRow}</span> : bad ? null : <Src live={go.live} />}{go.ticket && !bad ? <span>{w.ticket}</span> : null}</div>
                {bad === 3 ? <strong className="on-at">{w.notRunning}</strong> : bad === 2 || !go.ride ? <strong className="on-at">{w.checkFirst}</strong> : bad === 1 ? <strong className="on-at">{w.mayNot}</strong> : <InMin at={go.ride.leave} now={o.now} />}
              </li>
            );
          })}
        </ol>
        <SlowLines o={o} goes={every} />
        {hub === 'jbs' ? <TrainLink /> : null}
        <div className="on-foot muted small">{feedUp(o.live, o.now) ? null : <p>{w.noLive}</p>}<p>{Number.isFinite(checked) ? `${w.checkedAt(when(checked))} ` : ''}{w.sources}</p></div>
      </section>
    </>
  );
}
function SgBoard({ doc }: { doc: OnwardDoc }) {
  const { w } = useSay();
  const [home, setHome] = usePick(PICK.home), station = stationIn(doc, home);
  return (
    <section className="best on-leave" aria-labelledby="board-h">
      <div><h2 id="board-h">{w.bayH}</h2><p className="muted">{w.bayNote}</p></div>
      <HomePick doc={doc} value={station} onPick={setHome} />
      <BayList doc={doc} station={station} />
      <p className="on-foot muted small">{w.sgSources}</p>
    </section>
  );
}

// ---------- Now ----------
// the tap on "I'm through" and the closed card are shared by the card, the question further down and Plan
const marks = new Set<() => void>();
let marked = 0;
const setMark = (key: string, v: unknown) => { lsSet(key, v); marked++; for (const f of marks) f(); };
const useMarks = () => useSyncExternalStore((f) => { marks.add(f); return () => marks.delete(f); }, () => marked);
function useThrough(version: number): Through | null {
  const { now } = useApp(), m = useMarks();
  return useMemo(() => throughNow({ tap: lsGet<unknown>(PICK.tap, null), trips: loadTrips(phone, now), closed: lsGet<unknown>(PICK.closed, null), now }), [now, m, version]);
}

/** "You're through. Next to ...": for 90 minutes after a crossing over the Causeway by bus or on foot */
export function NextCard({ version }: { version: number }) {
  const doc = useOnwardDoc(), th = useThrough(version);
  return doc && th ? <Next key={th.dir} doc={doc} th={th} /> : null;
}
function Next({ doc, th }: { doc: OnwardDoc; th: Through }) {
  const { t } = useApp();
  const { w, place } = useSay();
  const out = th.dir === 'sg_to_jb';
  const [saved, setPlace] = usePick(PICK.place), [home, setHome] = usePick(PICK.home), [pick, setPick] = useState(false);
  const ids = useMemo(() => jbPlaces(doc, [], ''), [doc]), to = ids.find((x) => x === saved) ?? null, station = stationIn(doc, home);
  const close = () => setMark(PICK.closed, closeThrough(th, Date.now()));
  const asking = out ? pick || !to : pick || !station;
  const title = out ? (to && !pick ? w.nextTo(place(to)) : w.nextAsk) : station && !pick ? w.nextTo(stationName(doc, station)) : w.nextHome;
  return (
    <section className="best on-next" aria-labelledby="next-on-h">
      <div className="on-head">
        <div><h2 id="next-on-h">{title}</h2><p className="muted">{out ? w.fromHub(WALK_HUB) : w.bayNote}</p></div>
        <button type="button" className="icon-btn" onClick={close} aria-label={t.installClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      {asking ? (out ? <PlaceChips ids={ids} value={to} onPick={(x) => { setPlace(x); setPick(false); }} /> : <HomePick doc={doc} value={station} onPick={(x) => { setHome(x); setPick(false); }} />) : null}
      {out ? to && !pick ? <NextJb doc={doc} to={to} /> : null : <BayList doc={doc} station={station} />}
      <div className="on-btns">
        {out ? <a className="btn primary" href={`https://www.google.com/maps/dir/?api=1&destination=${HUBS.jbs.at.join(',')}&travelmode=walking`} target="_blank" rel="noopener noreferrer">{w.showWay}</a> : null}
        {asking ? null : <button type="button" className="btn" onClick={() => setPick(true)}>{out ? w.otherPlaces : w.changeHome}</button>}
      </div>
      {out ? <AllLink /> : null}
      {th.by === 'tap' ? <a className="link-btn on-link" href="#/plan" onClick={close}>{w.notYet}</a> : null}
    </section>
  );
}
function NextJb({ doc, to }: { doc: OnwardDoc; to: string }) {
  const { w, place, when } = useSay();
  const o = useOnward(doc), list = goOn(doc, o.live, to, o.now + WALK_HUB * MIN, o.now, o.worst).slice(0, 4);
  if (!list.length) return <p>{w.noneNow(place(to))}</p>;
  // "Quickest" among those that run as planned; once one of them does not, the first is the best way now
  const best = list.some((g) => low(g) === 3) || list.some((g) => g.arrive != null && g.ticket && g.arrive < (list[0]!.arrive ?? 0)) ? w.bestNow : w.quickest;
  return (
    <>
      <TroubleBox o={o} goes={list} />
      {list[0]!.later && !low(list[0]!) ? <p className="on-warn">{w.noMore(place(to), when(list[0]!.ride!.leave))}</p> : null}
      <ol className="on-list">{list.map((g, i) => <GoRow key={g.way.id} g={g} now={o.now} first={i === 0} best={best} />)}</ol>
      <SlowLines o={o} goes={list} />
      {feedUp(o.live, o.now) ? null : <p className="muted small">{w.noLive}</p>}
      {list.some((g) => isTrain(g.way.svc)) ? <TrainLink /> : null}
    </>
  );
}
/** Lower on Now, by bus or on foot: two buttons, because which side you are on is not always the way the app is set to */
export function ThroughAsk({ version }: { version: number }) {
  const doc = useOnwardDoc(), th = useThrough(version), { w } = useSay();
  const tap = useCallback((dir: Direction) => { setMark(PICK.tap, { dir, at: Date.now() }); window.scrollTo({ top: 0 }); }, []);
  if (!doc || th) return null;
  return (
    <div className="on-ask">
      <p>{w.askThrough}</p>
      <div><button type="button" className="btn" onClick={() => tap('sg_to_jb')}>{w.amJb}</button><button type="button" className="btn" onClick={() => tap('jb_to_sg')}>{w.amSg}</button></div>
    </div>
  );
}
