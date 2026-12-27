import { lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { quickestCrossing, savesMin, savesShown, shownCrossing } from '../lib/nav';
import { useApp, useHistory } from '../lib/store';
import type { AdvisoriesDoc, Crossing, Direction, JourneyOption, Mode, RoadLevel } from '../lib/types';
import { isSlow, modeLevel, type Level as Lvl } from '../lib/levels';
import { alertsFor } from '../lib/alerts';
import { cardDue } from '../lib/autodir';
import { TripStrip } from './TripStrip';
import type { LiveTrip } from '../tracker/trip';
import type { SharePick } from './sheet';
import { bridgeKmNow, queueLine, slowLocalKm, estimateDrive, incidentDirection, type Reason } from '../lib/drive';
import { driveKeys, smoothEstimate } from '../lib/smooth';
import { confText, isLive, shownLive } from '../lib/live';
import { recentNotices } from '../lib/notices';
import { freshItems, type FreshKey } from '../lib/fresh';
import { freshTrip } from '../lib/roads';
import { BoardRoad, BoothWords, BothCrossings, RoadChangeLine, boothBg, levelBg, levelInk, useRoadNow } from './RoadParts';
import { bayWait, CONF_OF, crowdOf, leadsWithRange, modeRange, spreadOf } from '../lib/sure';
import { busCrossing, WALK_MIN } from '../lib/bus';
import { BRIDGE, busCore, driveInputs, ROAD, walkCore, type LtaDocs } from '../lib/ltaanswer';
import { usualTotal } from '../lib/journey';
import { wxAt, wxNow, wxRainMm } from '../lib/weather';
import { dayHoliday, effectiveDow, holidayRush } from '../lib/holidays';
import { busCkptHourly, driveHourly, pullSeries, walkHourly, type Series } from '../lib/forecast';
import { fmtTime, hourLabel } from '../lib/i18n';
import { TT_FRESH_MS, useTomTom, type TomTom } from '../lib/tomtom';
import { Confidence, FavButton, Level, Minutes, ReasonLine, Reveal, BoardSkeleton, Strip, StripLegend, Updated } from '../ui';
import { CamViewer } from './Cameras';
import { camerasFor, savedFrame } from '../lib/cameras';
import { LiveFrame } from './LiveFrame';
import { NextBuses } from './Routes';
import { IcaPosts } from './IcaPosts';
import { CausewayBuses, Notices, QueueLine, TaxiLine, busesOnBridge } from './Advisories';

// who uses crosslah, the share links and the image card: below the board, so it loads after the first screen;
// offline it is left out (its counts and links need the internet anyway)
const Community = lazy((): Promise<{ default: ComponentType<{ sharing: boolean; onShare: () => void; tripsVersion: number; onSharePic: (p: SharePick) => void }> }> => import('./Community').catch(() => ({ default: () => null })));
// your own crossing: only loaded when the phone has kept one
const CrossingCard = lazy(() => import('./MyCrossing').then((m) => ({ default: m.CrossingCard })).catch(() => ({ default: () => null })));
const ShareSheet = lazy((): Promise<{ default: ComponentType<{ pick: SharePick; live: LiveTrip | null; tripsVersion: number; onClose: () => void }> }> => import('./ShareSheet').catch(() => ({ default: () => null })));
const hasTrips = () => { try { return cardDue(localStorage.getItem('bp.trips.v1'), localStorage.getItem('bp.tripSeen'), Date.now()); } catch { return false; } };

const CROSSINGS: Crossing[] = ['causeway', 'second_link'];

/** One bus way across. On Plan (`shared` given) the places are in the form above, so the card leads with the bus number
 *  and its time, and the source line is said once under the list; a saved one on Now keeps its places. */
export function OptionCard({ o, shared }: { o: JourneyOption; shared?: string | null }) {
  const { snapshot, n, network, t, stops } = useApp();
  const lean = shared !== undefined;
  const live = snapshot?.journeys[o.id];
  const from = network?.areas.find((a) => a.id === o.from);
  const to = network?.areas.find((a) => a.id === o.to);
  const board = stops?.stops[o.board];
  const usual = usualTotal(live);
  // under the door-to-door total: the crossing alone, counted as the board counts it
  const ckpt = usual == null && live?.[3]?.length ? (({ first, bridge, second }) => first + bridge + second)(busCrossing(o.legs, live[3])) : null;
  const chips = <span className="routes">{o.routes.map((r) => <span key={r} className="route-chip">{r}</span>)}</span>;
  // the slow checkpoint is marked among the minutes instead of said again in a sentence
  const why = live?.[5], slow = lean && why && 'z' in why && why.t === 'ciq' ? why.z : null;
  const places = `${n(from?.name)} → ${n(to?.name)}`;
  return (
    <article className={`option${lean ? ' lean' : ''}${usual != null ? ' off' : ''}`}>
      <header>
        <h3>{chips}{lean ? <span className="sr-only">{places}</span> : places}</h3>
        {usual != null ? (
          <span className="usual-min"><Minutes m={usual} big /><small>{t.whenRunning}</small></span>
        ) : <Minutes m={live?.[0]} big />}
        <FavButton kind="option" id={o.id} />
      </header>
      {ckpt != null ? <p className="ckpt-total muted small">{Math.round(ckpt)} {t.min} · {t.walkCkpt}</p> : null}
      <Strip option={o} live={live} />
      {lean && (
        <dl className="facts">
          {board?.[1] ? <div><dt>{t.wait}</dt><dd><Level level={board[1]} /></dd></div> : null}
          {o.legs.map((l, i) => {
            if (l.t !== 'ciq') return null;
            const lvl = snapshot?.zones[l.z]?.[1]; // with no recent report, the minutes alone: the line under the list says it is an estimate
            return <div key={i} className={slow === l.z ? 'slow' : undefined}><dt>{l.z.startsWith('sg_') ? t.stSgCiq : t.stJbCiq}</dt><dd><Minutes m={live?.[3]?.[i]} />{lvl ? <> <Level level={lvl} /></> : null}</dd></div>;
          })}
        </dl>
      )}
      {slow ? <div className="sr-only"><ReasonLine reason={why} routes={o.routes} /></div> : <ReasonLine reason={why} routes={o.routes} />}
      {lean && live && confText(live, t) === shared ? null : <Confidence live={live} />}
    </article>
  );
}

/** LTA expressway time towards the SG checkpoint (leaving SG), plus incidents near this checkpoint. */
function RoadLine({ c }: { c: Crossing }) {
  const { snapshot, direction, t } = useApp();
  const r = direction === 'sg_to_jb' ? snapshot?.road?.[ROAD[c][0]] : undefined;
  const inc = snapshot?.incidents?.filter((i) => i.crossing === c && (incidentDirection(i.message) ?? direction) === direction).slice(0, 2) ?? [];
  if (!r && !inc.length) return null;
  return (
    <div className="road">
      {r ? (
        <p className={r[1] != null && r[0] - r[1] >= 5 ? 'worse' : ''}>
          {t.roadTo(ROAD[c][1], Math.round(r[0]))}{r[1] != null ? <span className="muted"> ({t.roadUsual(Math.round(r[1]))})</span> : null}
        </p>
      ) : null}
      {inc.map((i) => <p key={i.message} className="incident">{i.message}</p>)}
    </div>
  );
}

// MRT stations beside the boarding stops (LTA station codes)
const NEAR_MRT: Record<string, [string, string]> = {
  st_kranji_mrt: ['NS7', 'Kranji MRT'], st_marsiling: ['NS8', 'Marsiling MRT'], st_woodlands_int: ['NS9', 'Woodlands MRT'], st_tuas_link: ['EW33', 'Tuas Link MRT'],
};

/** Around the boarding stop: next bus load (LTA Bus Arrival), usual busyness (LTA Passenger Volume), MRT crowd. */
function StopLine({ o }: { o: JourneyOption }) {
  const { stops, t, n, zone, now, direction } = useApp();
  const stopName = n(zone(o.board)?.name);
  const live = o.routes.filter((r) => stops?.next?.[o.board]?.[direction]?.[r]?.length);
  const load = live.length ? undefined : o.routes.map((r) => [r, stops?.load?.[o.board]?.[r]] as const).find(([, v]) => v);
  const vol = stops?.volume?.[o.board];
  const sg = new Date(now + 8 * 3600_000);
  const edow = effectiveDow(now); // a public holiday counts as a weekend day
  const day = edow === 0 || edow === 6 ? vol?.weekend : vol?.weekday;
  const busy = day?.filter((x) => x > 0).sort((a, b) => a - b);
  const pct = day && busy?.length ? Math.round((day[sg.getUTCHours()] / busy[busy.length >> 1]) * 100) : null;
  const mrt = NEAR_MRT[o.board];
  const lvl = mrt ? stops?.mrt?.[mrt[0]] : undefined;
  if (!live.length && !load && pct == null && !lvl) return null;
  return (
    <div className="road">
      {live.map((r) => (
        <p key={r}>{t.nextBus(r, stopName)}: <NextBuses stop={o.board} service={r} dir={direction} /></p>
      ))}
      {load ? (
        <p className={load[1]![0] === 'LSD' ? 'worse' : ''}>
          {t.nextBus(load[0], stopName)}: {t.load[load[1]![0]]}{load[1]![1] != null ? <span className="muted"> · {t.inMin(load[1]![1])}</span> : null}
        </p>
      ) : null}
      {pct != null ? <p className="muted">{stopName}: {t.stopUsual(pct)}</p> : null}
      {lvl ? <p className={lvl === 'h' ? 'worse' : ''}>{mrt![1]}: {t.mrtCrowd[lvl]}</p> : null}
    </div>
  );
}

// ---------- driving (car / motorbike) ----------
// Road to the checkpoint + checkpoints & bridge (lib/drive.ts). Inputs: the LTA-calibrated typical week for the
// checkpoint zones (F), LTA expressway time and speed bands (SG side), BAS.MY bus speeds (JB side), LTA bus positions
// on the Causeway. Nobody measures car queues inside the checkpoints: it stays an estimate.

/** LTA speed bands on the SG half of the bridge, this trip's direction; readings over 10 minutes old are not used */

/** tt: this visitor's TomTom delay (and where it is), for their own board only (the header gauge never uses this live reading, so it is the same for all).
 *  raw: the estimate as worked out this minute, not eased (the admin check page).
 *  mine: this visitor's own board cell, eased under its own key (driveKeys), so TomTom can come and go smoothly. */
export function useDriveEstimate(c: Crossing, mode: Mode, dir?: Direction, tt?: Pick<TomTom, 'delay' | 'parts'> | null, raw = false, mine = false) {
  const app = useApp();
  const { snapshot, advisories, cameras, now } = app;
  const direction = dir ?? app.direction;
  const h = useHistory(`${c}_${direction}`);
  const docs: LtaDocs = { snapshot, advisories, cameras, network: app.network, stops: app.stops, history: h };
  const est = estimateDrive({ ...driveInputs(docs, c, direction, mode === 'moto' ? 'moto' : 'car', now), ttDelay: tt?.delay ?? null, ttParts: tt?.parts ?? null });
  // eased only once the data is in: a first guess made before it loads must not hold the number down
  const k = driveKeys(c, direction, mode, mine);
  const shown = raw || !h || !snapshot ? est : smoothEstimate(k.key, est, now, k.pick);
  return { ...shown, ready: !!h };
}

// ---------- petrol in Malaysia ----------
/** Its own card, so drivers find it: this week's pump prices, each with its rough Singapore-dollar price. */
function FuelCard() {
  const { fx, t, lang } = useApp();
  if (!fx?.fuel) return null;
  const f = fx.fuel, r = fx.myr_per_sgd;
  const date = new Date(`${f.date}T12:00:00+08:00`).toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang === 'ms' ? 'ms-MY' : lang === 'ta' ? 'ta-SG' : 'en-SG', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
  const rows: [string, number, string | null][] = [['RON97', f.ron97, null], [t.diesel, f.diesel, null], ['RON95', f.ron95, t.ron95Short]];
  return (
    <section className="fuel-card" aria-labelledby="h-fuel">
      <h2 id="h-fuel" className="section-h">{t.fuelCardH}</h2>
      <ul className="fuel-grid">
        {rows.map(([name, rm, note]) => (
          <li key={name} className={note ? 'off' : undefined}>
            <span className="fuel-name">{name}</span>
            <strong className="fuel-rm">RM{rm.toFixed(2)}</strong>
            {note ? <span className="fuel-note">{note}</span> : <span className="fuel-sgd">≈ S${(rm / r).toFixed(2)}</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">{t.fuelH(date)}</p>
    </section>
  );
}

// ---------- exchange rate ----------
function FxCard() {
  const { fx, t, lang } = useApp();
  const [amt, setAmt] = useState('100');
  const [sgdFirst, setSgdFirst] = useState(true);
  if (!fx) return null;
  const r = fx.myr_per_sgd;
  const a = Number(amt.replace(/,/g, ''));
  const out = Number.isFinite(a) ? (sgdFirst ? a * r : a / r) : null;
  const date = new Date(`${fx.date}T12:00:00+08:00`).toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang === 'ms' ? 'ms-MY' : lang === 'ta' ? 'ta-SG' : 'en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' });
  return (
    <section className="fx" aria-labelledby="h-fx">
      <h2 id="h-fx" className="section-h">{t.fxH}</h2>
      <p className="fx-rate"><strong>{t.fxLine(r.toFixed(4))}</strong> <span className="muted">· {t.fxRev((1 / r).toFixed(4))}</span></p>
      <div className="fx-conv">
        <label>
          <span className="sr-only">{t.fxAmount}</span>
          <span className="cur" aria-hidden="true">{sgdFirst ? 'S$' : 'RM'}</span>
          <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label={`${t.fxAmount} (${sgdFirst ? 'SGD' : 'MYR'})`} />
        </label>
        <button type="button" className="icon-btn" onClick={() => setSgdFirst(!sgdFirst)} aria-label={t.fxSwap} title={t.fxSwap}>⇄</button>
        <output aria-live="polite">{out == null ? '–' : `${sgdFirst ? 'RM' : 'S$'} ${out.toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</output>
      </div>
      <p className="muted small">{t.fxNote(date)}</p>
    </section>
  );
}

// ---------- Now: one answer (A), where the time goes (B), live view ----------
/** Minutes by place, in travel order: getting to the first checkpoint, first checkpoint, bridge, second checkpoint,
 *  and (bus) the ride on after it. `first` is the Singapore checkpoint when leaving Singapore. */
export type Parts = { to: number; first: number; bridge: number; second: number; onward: number };
export type Answer = {
  c: Crossing; m: number | null; lo: number | null; hi: number | null; level: Lvl;
  road: number | null; checkpoints: number | null; live: string[]; series: Series; hour: number;
  parts: Parts | null; reasons: Reason[];
  /** car and motorbike: the part running furthest over its quiet time, and this visitor's TomTom reading */
  slowest?: 'road' | 'sg' | 'bridge' | 'jb' | null;
  tt?: TomTom | null;
  /** bus: minutes between the two checkpoint queues now (bay wait + ride over), and left out of the door-to-door trip */
  bus?: { between: number; outside: number };  /** v1.6.0: whether the card leads with the range (unsure) or one number, and the shared checkpoint times behind it */
  /** car and motorbike (v1.6.0): the queue standing on the bridge or the road into the SG checkpoint, in km */
  queue?: { where: 'bridge' | 'road'; km: number } | null;
  /** v1.6.0: when each source behind this time was read (epoch ms), for "LTA 2 min ago · cameras 1 min ago" */
  srcs?: { k: FreshKey; at: number | null }[];
  lead?: 'range' | 'number';
  crowd?: { n: number; together: boolean } | null;
};

/** What is known ahead for each hour of the day `offset` days from now: holidays, and showers forecast by NEA for
 *  the next 2 hours (live rain already counts for the current hour). */
export function useHourAdj(c: Crossing, offset: number, dir?: Direction) {
  const app = useApp();
  const { now, advisories } = app;
  const direction = dir ?? app.direction;
  const hol = dayHoliday(now, offset, direction);
  const sgNow = new Date(now + 8 * 3600_000).getUTCHours();
  const day0 = Date.parse(`${new Date(now + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10)}T00:00:00+08:00`);
  return (hr: number) => {
    const w = offset === 0 && hr > sgNow ? wxAt(advisories?.weather, c, day0 + hr * 3600_000 + 1800_000) : null;
    return { holiday: hol(hr), rainMm: w?.src === 'sg' ? wxRainMm(w.kind) : 0 };
  };
}

/** The quicker crossing for a mode on the published data only (no live TomTom reading): Plan and Trends open on it when nothing is picked. */
export function useQuickest(mode: Mode): Crossing {
  const cw = useAnswer('causeway', mode), sl = useAnswer('second_link', mode);
  return quickestCrossing(cw.m, sl.m);
}

/** "Saves 9 min" under the quicker crossing (v1.6.0): from the published data, like useQuickest, so the live TomTom reading never decides it. */
export function useSaves(mode: Mode) {
  const cw = useAnswer('causeway', mode), sl = useAnswer('second_link', mode);
  return mode === 'walk' ? null : savesMin(cw.m, sl.m);
}

/** tt: this visitor's TomTom reading for this crossing (used only while under 10 minutes old).
 *  mine: a cell of this visitor's own board (car and motorbike take TomTom; see useDriveEstimate). */
export function useAnswer(c: Crossing, mode: Mode, tt: TomTom | null = null, mine = false, dir?: Direction): Answer {
  const app = useApp();
  const { snapshot, network, now, stops, advisories, cameras } = app;
  // dir: the answer for that direction instead of the one on screen (the story card shows both)
  const direction = dir ?? app.direction;
  const h = useHistory(`${c}_${direction}`);
  const fresh = tt && now - Date.parse(tt.at) < TT_FRESH_MS ? tt : null;
  const drive = useDriveEstimate(c, mode, direction, mode === 'car' || mode === 'moto' ? fresh : null, false, mine);
  const adj = useHourAdj(c, 0, direction);
  const sg = new Date(now + 8 * 3600_000);
  const dow = effectiveDow(now), hour = sg.getUTCHours();
  if (mode === 'car' || mode === 'moto') {
    const m = Math.max(1, Math.round(drive.road + drive.checkpoints)); // to the minute, so live changes show
    const series = pullSeries(driveHourly(h?.ciq_typical, dow, c, direction, mode, adj), hour, drive.road + drive.checkpoints);
    const st = drive.stages, out = direction === 'sg_to_jb';
    const parts = { to: drive.road, first: out ? st.sg : st.jb, bridge: st.bridge, second: out ? st.jb : st.sg, onward: 0 };
    const spread = spreadOf(snapshot?.zones, Object.keys(h?.ciq_typical ?? {}));
    const [lo, hi] = modeRange(m, { conf: drive.conf, ckpt: st.sg + st.jb, spread, waitMax: null }); // the bridge is ranged on confidence
    const queue = queueLine(direction, direction === 'sg_to_jb' ? slowLocalKm(advisories, c, now) : null, bridgeKmNow(advisories, c, direction, now));
    const roadAt = (k: string) => (snapshot?.road?.[k] ? snapshot.road[k]![2] * 1000 : null);
    const q = cameras?.queues?.[`${c}_${direction}`];
    const ltaAt = Math.max(roadAt(ROAD[c][0]) ?? 0, c === 'causeway' ? roadAt(BRIDGE[direction]) ?? 0 : 0, advisories?.bridges ? Date.parse(advisories.bridges.at) || 0 : 0) || null;
    const srcs: Answer['srcs'] = [{ k: 'lta', at: ltaAt }, { k: 'cams', at: q ? Math.min(...Object.values(q).map(([, at]) => Date.parse(at))) : null }];
    const maps = freshTrip(snapshot, c, direction, now); // v1.6.7: the road readings behind the stage bar's words
    if (maps) srcs.push({ k: 'maps', at: maps.at });
    return { c, m, lo, hi, queue, srcs, lead: leadsWithRange({ conf: drive.conf, spread }) ? 'range' : 'number', crowd: crowdOf(spread), level: drive.ready ? drive.level : 0, road: drive.road, checkpoints: drive.checkpoints, live: drive.live, series, hour, parts, reasons: drive.reasons, slowest: drive.ready ? drive.slowest : null, tt: fresh };
  }
  const docs: LtaDocs = { snapshot, advisories, cameras, network, stops, history: h };
  if (mode === 'walk') {
    // walking over the Causeway (only there): both checkpoint queues, live or usual, plus the walk
    const none: Answer = { c, m: null, lo: null, hi: null, level: 0, road: null, checkpoints: null, live: [], series: Array(24).fill(null), hour, parts: null, reasons: [] };
    const w = walkCore(docs, c, direction, now);
    if (!w) return none;
    const { j, adj: adjW, parts, m } = w;
    const series = pullSeries(walkHourly(h?.ciq_typical, dow), hour, m);
    const quiet = Object.values(h?.ciq_typical ?? {}).reduce((q, cells) => q + cells.reduce((x, y) => Math.min(x, y[2]), Infinity), 0) + WALK_MIN;
    // no usual-week queues for both checkpoints yet (history still loading): show no level rather than a false jam
    const r = Object.keys(h?.ciq_typical ?? {}).length >= 2 && Number.isFinite(quiet) && quiet > WALK_MIN ? m / quiet : null;
    const conf = CONF_OF[j[1]], spread = spreadOf(snapshot?.zones, Object.keys(h?.ciq_typical ?? {}));
    const [lo, hi] = modeRange(m, { conf, ckpt: parts.first + parts.second, spread, waitMax: null });
    const srcsW: Answer['srcs'] = [{ k: 'lta', at: Date.parse(snapshot?.generated_at ?? '') }, { k: 'crowd', at: spread ? Date.parse(snapshot?.computed_at ?? '') : null }];
    return { ...none, m, lo, hi, srcs: srcsW, lead: leadsWithRange({ conf, spread }) ? 'range' : 'number', crowd: crowdOf(spread), level: modeLevel('walk', r), series, parts,
      live: adjW.live.filter((k) => k === 'crowd' || k === 'holiday'), reasons: adjW.reasons.filter((x) => x.k === 'holiday') };
  }
  // bus: checkpoint to checkpoint, from the server's door-to-door legs plus live conditions it does not include
  const core = busCore(docs, c, direction, now);
  let m: number | null = null, door: number | null = null, parts: Parts | null = null, live: string[] = [], reasons: Reason[] = [];
  let bus: Answer['bus'];
  let lo: number | null = null, hi: number | null = null, lead: Answer['lead'], crowd: Answer['crowd'] = null, srcs: Answer['srcs'];
  if (core) {
    const { j, adj: adjBus, head, ciq } = core;
    door = core.door; parts = core.parts; m = core.m;
    bus = { between: m - ciq, outside: door - m };
    live = adjBus.live; reasons = adjBus.reasons;
    // the range: the checkpoint queues' spread, the rest on the journey's confidence, and the wait at the bay from none
    // to the full gap between buses (m already holds the expected wait, so it is taken out first)
    const bay = bayWait(head.legs, adjBus.mins, now);
    const conf = CONF_OF[j[1]], spread = spreadOf(snapshot?.zones, Object.keys(h?.ciq_typical ?? {}));
    // the wait at the bay can run past one gap (busy bay, full bus): never less than the wait expected
    [lo, hi] = modeRange(m - (bay?.expected ?? 0), { conf, ckpt: ciq, spread, waitMax: bay ? Math.max(bay.gap, bay.expected) : null }, m);
    lead = leadsWithRange({ conf, spread }) ? 'range' : 'number'; crowd = crowdOf(spread);
    srcs = [{ k: 'lta', at: Date.parse(snapshot?.generated_at ?? '') }, { k: 'crowd', at: spread ? Date.parse(snapshot?.computed_at ?? '') : null }];
  }
  // the status compares the whole trip with its quietest usual hour (the history is door to door)
  const quiet = (h?.typical ?? []).reduce((q, x) => Math.min(q, x[2]), Infinity);
  const r = door != null && Number.isFinite(quiet) && quiet > 0 ? door / quiet : null;
  const level = modeLevel('bus', r);
  const series = bus ? pullSeries(busCkptHourly(h?.ciq_typical, h?.typical, dow, bus.between, bus.outside), hour, m) : Array(24).fill(null);
  return { c, m, lo, hi, lead, crowd, srcs, level, road: null, checkpoints: null, live, series, hour, parts, reasons, bus };
}

function StatusChip({ level }: { level: Answer['level'] }) {
  const { t } = useApp();
  if (!level) return <span className="status s0">…</span>;
  return <span className={`status s${level}`}><i aria-hidden="true" />{t.level[level]}</span>;
}

/** Live or the usual for this hour: so a calm status from the usual week is not read as a live reading. */
function SourceTag({ live }: { live: string[] }) {
  const { t } = useApp();
  const on = isLive(live);
  return <span className={`src-tag${on ? ' on' : ''}`} title={on ? t.driveLive(shownLive(live).map((k) => t.liveSig[k] ?? k).join(', ')) : t.driveTypical}>{on ? t.srcLive : t.srcUsual}</span>;
}

/** Why the time is what it is: each live condition and the minutes it adds. */
function WhyChips({ reasons }: { reasons: Reason[] }) {
  const { t } = useApp();
  if (!reasons.length) return null;
  return (
    <ul className="why" aria-label={t.whyLabel}>
      {reasons.slice(0, 4).map((r) => (
        <li key={r.k} className={r.add > 0 ? 'up' : 'down'}>{t.why[r.k] ?? r.k} <b>{r.add > 0 ? '+' : '−'}{Math.abs(Math.round(r.add))} {t.min}</b></li>
      ))}
    </ul>
  );
}

const WX_ICON: Record<string, string> = {
  thunder: 'M7 15a4 4 0 1 1 .9-7.9A5.5 5.5 0 0 1 18.5 9 3.5 3.5 0 0 1 18 16M12 13l-2 4h3l-2 4',
  rain: 'M7 15a4 4 0 1 1 .9-7.9A5.5 5.5 0 0 1 18.5 9 3.5 3.5 0 0 1 18 16M9 18l-1 2M13 18l-1 2M17 18l-1 2',
};
export const WxIcon = ({ kind }: { kind: string }) => (
  <svg className={`wx-i ${kind}`} viewBox="0 0 24 24" aria-hidden="true"><path d={WX_ICON[kind] ?? WX_ICON.rain} /></svg>
);

/** Weather that matters for the trip: NEA's 2-hour forecast at the checkpoint, then MET Malaysia for JB later today. */
function WeatherLine({ c }: { c: Crossing }) {
  const { advisories, t, lang, now } = useApp();
  const w = wxNow(advisories?.weather, advisories?.rain, c, now);
  const place = c === 'causeway' ? 'Woodlands' : 'Tuas';
  const hr = new Date(now + 8 * 3600_000).getUTCHours();
  const day = hr >= 7 && hr < 19;
  const bits: string[] = [];
  const sky = w.sky === 'cloud' ? t.wxSky.cloud : w.sky === 'fair' ? t.wxSky[day ? 'day' : 'night'] : null;
  if (sky || w.temp != null) bits.push([sky, w.temp != null ? `${w.temp}°C` : null].filter(Boolean).join(', '));
  if (w.raining != null) bits.push(w.raining ? t.wxWet(place) : t.wxDry(place));
  if (w.likely) bits.push(t.wxLikely(t.wx[w.likely.kind], fmtTime(w.likely.until, lang)));
  else if (w.later) bits.push(t.wxLater(t.wx[w.later.kind], fmtTime(w.later.from, lang)));
  if (!bits.length) return null;
  const icon = w.raining ? (w.fc === 'thunder' ? 'thunder' : 'rain') : w.sky === 'fair' ? (day ? 'fair' : 'cloud') : (w.sky ?? 'cloud');
  const line = bits.join(' · ');
  return <p className="wx-line"><WxIcon kind={icon} /><span>{line.charAt(0).toUpperCase() + line.slice(1)}</span></p>;
}

export const modeLabels = (t: ReturnType<typeof useApp>['t']): Record<Mode, string> => ({ car: t.modeCar, moto: t.modeMoto, bus: t.modeBus, walk: t.modeWalk });

/** Car / Motorbike / Bus / Walk with a marker that slides to the choice. */
export function ModeSwitch() {
  const { t, mode, setMode } = useApp();
  const modes = MODES.map((m) => [m, modeLabels(t)[m]] as [Mode, string]);
  const i = modes.findIndex(([m]) => m === mode);
  return (
    <div className="mode-switch" role="group" aria-label={t.modeLabel}>
      <span className="mode-mark" aria-hidden="true" style={{ transform: `translateX(${i * 100}%)` }} />
      {modes.map(([m, label]) => (
        <button key={m} type="button" aria-pressed={m === mode} onClick={() => setMode(m)}>{label}</button>
      ))}
    </div>
  );
}


/** B: the trip drawn as a line in travel order: to the checkpoint, first checkpoint, bridge, second checkpoint
 *  (and for buses, the ride on), with the minutes of each part. */
function StageLine({ a, mode }: { a: Answer; mode: Mode }) {
  const bus = mode === 'bus', walk = mode === 'walk';
  const { t, direction, stops, now } = useApp();
  // v1.6.7: the road readings, merged into the bar (null when none is fresh); v1.6.8: a bus gets the bridge only
  const road = useRoadNow(a.c);
  const p = a.parts;
  if (!p) return null;
  const buses = a.c === 'causeway' && mode !== 'walk' ? busesOnBridge(stops, direction, now).length : 0;
  const out = direction === 'sg_to_jb';
  const [from, to] = out ? [t.stageSg, t.stageJb] : [t.stageJb, t.stageSg];
  // the bottleneck when we know it (car), else both checkpoints once the trip is busy
  const first = out ? 'sg' : 'jb', second = out ? 'jb' : 'sg';
  const slowAt = (k: string) => (a.slowest !== undefined ? a.slowest === k : isSlow(a.level) && (k === first || k === second));
  const segs = [
    { k: 'to', cls: `road${slowAt('road') ? ' slow' : ''}`, label: bus ? t.stBusTo : t.stRoad, m: p.to },
    { k: 'first', cls: `ckpt${slowAt(first) ? ' slow' : ''}`, label: out ? t.stSgCiq : t.stJbCiq, m: p.first },
    { k: 'bridge', cls: `bridge${slowAt('bridge') ? ' slow' : ''}`, label: walk ? t.stWalk : t.stageBridge, m: p.bridge },
    { k: 'second', cls: `ckpt${slowAt(second) ? ' slow' : ''}`, label: out ? t.stJbCiq : t.stSgCiq, m: p.second },
    { k: 'onward', cls: 'onward', label: t.stOnward, m: p.onward },
  ].filter((x) => (x.k !== 'onward' && x.k !== 'to') || x.m >= 1);
  // the road line under each piece, by the piece's key (never by position): to = part 1, first = its booths (2),
  // bridge = 3, second = the road into it (4) and its booths (5) as two fixed halves; onward has no map part
  const rd = road?.read;
  const line = (k: string): Record<string, string> | null => !rd || (bus && k !== 'bridge') ? null
    : k === 'to' ? { '--rl-a': levelBg(rd[1]) } : k === 'first' ? { '--rl-a': boothBg(rd[2]) } : k === 'bridge' ? { '--rl-a': levelBg(rd[3]) }
    : k === 'second' ? { '--rl-a': levelBg(rd[4]), '--rl-b': boothBg(rd[5]) } : null;
  const word = (l: RoadLevel | null | undefined) => l == null ? null : <dd className="rlvl" style={{ color: levelInk(l) }}>{t.roadLvl[l]}</dd>;
  const words = (k: string) => !rd || !road || (bus && k !== 'bridge') ? null
    : k === 'to' || k === 'bridge' ? word(rd[k === 'to' ? 1 : 3])
    : k === 'first' ? <BoothWords t={t} l={rd[2]} note={road.booth[0]} />
    : k === 'second' ? <>{rd[4] != null ? <dd className="rlvl" style={{ color: levelInk(rd[4]) }}>{t.roadIn(t.roadLvl[rd[4]]!)}</dd> : null}<BoothWords t={t} l={rd[5]} note={road.booth[1]} /></>
    : null;
  return (
    <div className="stage">
      <div className="stage-ends" aria-hidden="true"><span>{from}</span><span>{to}</span></div>
      <div className={`stage-bar${rd ? ' has-road' : ''}`} role="img" aria-label={segs.map((x) => `${x.label} ${Math.round(x.m)} ${t.min}`).join(', ')}>
        {segs.map((x, i) => (
          <span key={x.k} className={`seg ${x.cls}${line(x.k) ? (x.k === 'second' ? ' rl rl2' : ' rl') : ''}`} style={{ flexGrow: Math.max(x.m, 1.5), animationDelay: `${i * 0.08}s`, ...line(x.k) }}>
            {x.k === 'bridge' && buses ? <span className="bridge-buses" aria-hidden="true">{Array.from({ length: Math.min(buses, 4) }, (_, k) => <i key={k} style={{ animationDelay: `${k * 1.1}s` }} />)}</span> : null}
          </span>
        ))}
      </div>
      <dl className={`stage-nums${rd ? ' road' : ''}`} style={{ gridTemplateColumns: `repeat(${segs.length}, minmax(0, 1fr))` }}>
        {segs.map((x) => (
          <div key={x.k} className={`n-${x.cls.split(' ')[0]}${x.cls.includes('slow') ? ' slow' : ''}`}><dt>{x.label}</dt><dd>{Math.round(x.m)}</dd>{words(x.k)}</div>
        ))}
      </dl>
      {a.slowest || a.queue ? (
        <p className="slowest">
          {a.slowest ? t.slowestAt({ road: t.stageRoad, sg: t.stSgCiq, bridge: t.stageBridge, jb: t.stJbCiq }[a.slowest]) : null}
          {a.slowest && a.queue ? ' · ' : null}
          {a.queue ? t.queueKm(a.queue.km, a.queue.where) : null}
        </p>
      ) : null}
      {road ? <RoadChangeLine c={a.c} d={direction} road={road} /> : null}
      {buses ? <p className="muted small">{t.busesOnBridge(buses)}</p> : null}
    </div>
  );
}

/** Always shown on the Walk card: the JB side means crossing busy roads on foot. */
function WalkCaution() {
  const { t } = useApp();
  return (
    <div className="walk-caution" role="note">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
      <p><strong>{t.walkCautionH}.</strong> {t.walkCaution}</p>
    </div>
  );
}

/** Walking over the Causeway: what to expect. */
function WalkDetails() {
  const { t } = useApp();
  return (
    <>
      <p>{t.walkHow}</p>
      <h3 className="walk-tips-h">{t.walkTipsH}</h3>
      <ul className="walk-tips">{t.walkTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      <p className="muted small">{t.walkNote}</p>
    </>
  );
}

/** The checkpoint you are heading for, by name: the links carry nothing about you, and the maps app finds your start. */
const DEST: Record<Crossing, Record<Direction, string>> = {
  causeway: { sg_to_jb: 'Woodlands Checkpoint, Singapore', jb_to_sg: 'Bangunan Sultan Iskandar, Johor Bahru' },
  second_link: { sg_to_jb: 'Tuas Checkpoint, Singapore', jb_to_sg: 'Kompleks Sultan Abu Bakar, Gelang Patah' },
};
function NavLinks({ c }: { c: Crossing }) {
  const { t, direction } = useApp();
  const q = encodeURIComponent(DEST[c][direction]);
  return (
    <p className="nav-links">
      {t.navTo}{' '}
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`} target="_blank" rel="noopener noreferrer">Google Maps</a>
      {' · '}
      <a href={`https://waze.com/ul?q=${q}&navigate=yes`} target="_blank" rel="noopener noreferrer">Waze</a>
    </p>
  );
}

/** One line when LTA lists road alerts near this checkpoint now; the list is on its own page. */
function AlertsLine({ c }: { c: Crossing }) {
  const { t, advisories, now } = useApp();
  const n = alertsFor(advisories, c, now).open.length;
  return n ? <p><a className="link-btn" href="#/alerts">{t.alertsLink(n)}</a></p> : null;
}

function DriveDetails({ a }: { a: Answer }) {
  const { t, direction, snapshot, mode } = useApp();
  const tt = a.tt; // the same call the card's estimate used
  const jb = direction === 'jb_to_sg' && a.c === 'causeway' ? snapshot?.road?.jb_ciq_bus_kmh : undefined;
  return (
    <>
      <BothCrossings />
      {tt ? <p className="tomtom">{t.tomtomLine(tt.minutes, tt.delay)} <span className="muted small">· {t.tomtomNote} © TomTom</span></p> : null}
      <RoadLine c={a.c} />
      <AlertsLine c={a.c} />
      <QueueLine c={a.c} />
      {jb ? <div className="road"><p className={jb[1] != null && jb[0] < jb[1] * 0.6 ? 'worse' : ''}>{t.jbSpeed(Math.round(jb[0]))}</p></div> : null}
      {a.c === 'causeway' ? <CausewayBuses /> : null}
      <TaxiLine c={a.c} />
      <p className="muted small">{isLive(a.live) ? t.driveLive(shownLive(a.live).map((k) => t.liveSig[k] ?? k).join(', ')) : t.driveTypical} {mode === 'moto' ? t.motoNote : ''}</p>
      <NavLinks c={a.c} />
      <p className="muted small">{t.driveNote}</p>
      <p><a className="link-btn" href="#/plan/cross">{t.crossLink}</a></p>
    </>
  );
}

function BusDetails({ a }: { a: Answer }) {
  const c = a.c;
  const { network, snapshot, direction, t, n, zone } = useApp();
  const head = network?.options.find((o) => o.headline === `${c}_${direction}`);
  if (!head) return null;
  const live = snapshot?.journeys[head.id];
  const ciqs = head.legs.flatMap((l, i) => (l.t === 'ciq' ? [{ z: l.z, i }] : []));
  return (
    <>
      <p className="sub">{head.routes.join(' + ')} · {n(network?.areas.find((x) => x.id === head.from)?.name)} → {n(network?.areas.find((x) => x.id === head.to)?.name)}</p>
      <Strip option={head} live={live} />
      <StripLegend />
      <p><a className="link-btn" href="#/plan/cross">{t.crossLink}</a></p>
      <div className="ciqs">
        {ciqs.map(({ z, i }, k) => {
          const zl = snapshot?.zones[z];
          return (
            <div key={z} className="ciq-card">
              <span className="ciq-label">{k === 0 ? t.departureCiq : t.arrivalCiq}</span>
              <strong>{n(zone(z)?.name)}</strong>
              {/* the same minutes as the strip above: this checkpoint with its bus-bay wait, live conditions added */}
              <Minutes m={a.parts ? (k === 0 ? a.parts.first : a.parts.second) : live?.[3]?.[i]} />
              <Level level={zl?.[1]} />
              {zl?.[0] != null ? <small className="count">{zl[0]} {t.waiting}</small> : null}
            </div>
          );
        })}
      </div>
      <ReasonLine reason={live?.[5]} />
      <BothCrossings />
      <RoadLine c={c} />
      {c === 'causeway' ? <CausewayBuses /> : null}
      <TaxiLine c={c} />
      <StopLine o={head} />
      <Confidence live={live} />
    </>
  );
}

const MODES: Mode[] = ['car', 'moto', 'bus', 'walk'];
type Answers = Record<Crossing, Record<Mode, Answer>>;

/** C: every crossing and mode at once. Tapping a time selects it; the card below explains that one. */
function Board({ answers, sel, onPick, saves, children }: { answers: Answers; sel: { c: Crossing; m: Mode }; onPick: (c: Crossing, m: Mode) => void; saves?: { c: Crossing; min: number } | null; children?: React.ReactNode }) {
  const { t } = useApp();
  const label = modeLabels(t);
  return (
    <section className="board" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      <div className="board-head" aria-hidden="true"><span className="board-unit">{t.min}</span>{MODES.map((m) => <span key={m}>{label[m]}</span>)}</div>
      {CROSSINGS.map((c) => {
        // the word names the mode it is about: the selected mode's own level, never another mode's
        const none = sel.m === 'walk' && c !== 'causeway';
        const lvl = none ? 0 : answers[c][sel.m].level;
        const word = none ? '–' : lvl ? t.level[lvl] : '…';
        return (
          <div key={c} className="board-row">
            <span className="board-name"><strong>{t[c]}</strong><span key={`${sel.m}${lvl}`} className={`board-status s${lvl}`}>{label[sel.m]} · {word}</span></span>
            {MODES.map((m) => {
              const v = answers[c][m].m;
              const on = sel.c === c && sel.m === m;
              // the number in its level colour (Quiet to Very jammed), so the board reads at a glance
              // no level yet (still loading): a neutral colour, so it does not look busy
              const lv = answers[c][m].level;
              const tone = ` l${v == null ? 0 : lv}`;
              if (m === 'walk' && c !== 'causeway') {
                return <span key={m} className="cell off" title={t.walkCausewayOnly} aria-label={`${t[c]}, ${label[m]}: ${t.walkCausewayOnly}`}>–</span>;
              }
              return (
                <button key={m} type="button" className={`cell${v != null && v >= 100 ? ' w3' : ''}${tone}`} aria-pressed={on} onClick={() => onPick(c, m)}
                  aria-label={`${t[c]}, ${label[m]}: ${v ?? '–'} ${t.min}${v != null && lv ? `, ${t.level[lv]}` : ''}`}>
                  <span key={v ?? 'none'} className="flip">{v ?? '–'}{v != null ? <small className="unit" aria-hidden="true">{t.min}</small> : null}</span>
                </button>
              );
            })}
            {/* always there, even empty, and across the whole row: picking another time never changes the board's height */}
            <span className="board-sub">{sel.m !== 'walk' ? <BoardRoad c={c} mode={sel.m} /> : null}{saves?.c === c ? <span className="board-saves">{t.savesMin(saves.min)}</span> : null}</span>
          </div>
        );
      })}
      <div className="board-row rts" aria-label={`${t.rts}: ${t.rtsSoonShort}`}>
        <p><strong>{t.rts}</strong> · {t.soon}</p>
        <span className="rts-soon">{t.rtsRoute}</span>
      </div>
      {children}
      <p className="board-note">{t.boardNote}</p>
    </section>
  );
}

/** The selected time explained: status, range, when it eases, and where the time goes (B). */
function Selected({ a, mode }: { a: Answer; mode: Mode }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const label = modeLabels(t);
  return (
    <section className="hero" aria-labelledby="sel-h">
      {/* read out when the choice, its time or its status changes; not the whole card each minute */}
      <p className="sr-only" role="status">{a.m != null ? `${t[a.c]}, ${label[mode]}: ${a.lead === 'range' && a.lo != null ? `${a.lo}–${a.hi}` : a.m} ${t.min}${a.level ? `, ${t.level[a.level]}` : ''}` : ''}</p>
      <header>
        <h2 id="sel-h">{t[a.c]} · {label[mode]}</h2>
        <span className="sel-tags"><StatusChip key={a.level} level={a.level} /><SourceTag live={a.live} />{a.tt && a.live.includes('tomtom') ? <span className="src-tag on tt" title={t.tomtomNote}>{t.ttTag}</span> : null}</span>
      </header>
      {a.m != null ? (
        a.lead === 'range' && a.lo != null ? (
          // unsure: the range is the answer (v1.6.0); the middle figure stays in the line for reference
          <p className="sel-range"><strong className={a.level ? `s${a.level}` : undefined}><span key={`${a.lo}-${a.hi}`} className="flip">{a.lo}–{a.hi} {t.min}</span></strong> · {t.driveEstTag}</p>
        ) : (
          <p className="sel-range"><strong className={a.level ? `s${a.level}` : undefined}><span key={a.m} className="flip">{a.m} {t.min}</span></strong>{a.lo != null ? <> · {a.lo}–{a.hi} · {t.driveEstTag}</> : null}</p>
        )
      ) : null}
      {/* when jammed, the slow end of the range said plainly: how bad it could get right now */}
      {a.m != null && a.level >= 4 && a.hi != null && a.lead !== 'range' ? <p className="sel-worst">{t.worstNow(a.hi)}</p> : null}
      {a.m != null && a.crowd ? <p className="sel-crowd muted small">{a.crowd.together ? t.crowdTogether(a.crowd.n) : t.crowdSpread(a.crowd.n)}</p> : null}
      <StageLine a={a} mode={mode} />
      <WhyChips reasons={a.reasons} />
      <WeatherLine c={a.c} />
      {a.m != null ? <FreshLine srcs={a.srcs} /> : null}
      {mode === 'walk' ? <WalkCaution /> : null}
      <div className="hero-more">
      <button type="button" className="details-btn" aria-expanded={open} aria-controls="hero-details" onClick={() => setOpen(!open)}>
        {open ? t.hideDetails : t.showDetails}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <Reveal id="hero-details" open={open} className="details">{mode === 'bus' ? <BusDetails a={a} /> : mode === 'walk' ? <WalkDetails /> : <DriveDetails a={a} />}</Reveal>
      </div>
    </section>
  );
}

/** One quiet line: how long ago each source behind this time was read; an old one reads in the stale ink. */
function FreshLine({ srcs }: { srcs: Answer['srcs'] }) {
  const { t, now } = useApp();
  const items = freshItems(srcs ?? [], now);
  if (!items.length) return null;
  const name: Record<FreshKey, string> = { lta: t.srcLta, cams: t.srcCams, crowd: t.srcCrowd, maps: t.srcMaps };
  return (
    <p className="sel-fresh muted small">
      {items.map((x, i) => <span key={x.k} className={x.stale ? 'stale' : undefined}>{i ? ' · ' : ''}{name[x.k]} {t.agoMin(x.min)}</span>)}
    </p>
  );
}

/** Live view: the cameras to check first, swipeable; the full set is one tap away. */
function LiveStrip({ first }: { first: Crossing }) {
  const { t, n, network, cameras, direction, dataDown } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const waiting = !network && !dataDown; // its room is kept until the list comes, so what is under it stays put
  const { list, first: firsts } = camerasFor(network?.cameras, direction);
  const ordered = [...list.filter((c) => c.crossing === first), ...list.filter((c) => c.crossing !== first)]
    .filter((c) => c.views.some((v) => v.direction === direction)).slice(0, 4);
  // when the quicker crossing changes the order (as the times load), the browser keeps the old first card in view and the
  // row slides away from its start: put it back, unless someone has already moved the row themselves
  const row = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const mark = () => { touched.current = true; };
  const order = ordered.map((c) => c.id).join();
  useLayoutEffect(() => { if (row.current && !touched.current) row.current.scrollLeft = 0; }, [order]);
  if (!ordered.length && !waiting) return null;
  return (
    <section className="live-strip" aria-labelledby="lv-h">
      <header><h2 id="lv-h">{t.liveView}</h2><a href="#/cameras">{t.allCameras}</a></header>
      <div ref={row} className="strip-scroll" onPointerDown={mark} onWheel={mark} onFocus={mark}>
        {waiting ? [0, 1].map((k) => <div key={k} className="strip-cam" aria-hidden="true"><div className="cam-ph" /></div>) : null}
        {ordered.map((c) => {
          const f = cameras?.frames.find((x) => x.id === c.id);
          return (
            <button key={c.id} type="button" className="strip-cam" onClick={() => setOpen(c.id)} aria-label={`${t.camOpen}: ${n(c.name)}`}>
              <LiveFrame src={f?.image} at={f?.captured_at} fallback={savedFrame(cameras, c.id)} />
              <span className="strip-name">{n(c.name)}{firsts.has(c.id) ? ` · ${t.checkFirst}` : ''}</span>
            </button>
          );
        })}
      </div>
      {open ? <CamViewer id={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/** The two holiday rush windows (v1.6.0): one line above the board, only while one is on. Names no holiday. */
function RushLine() {
  const { t, direction, snapshot } = useApp();
  const rush = holidayRush(snapshot ? Date.now() : 0, direction);
  if (!rush) return null;
  return <p className="rush-line" role="note">{rush === 'eve' ? t.rushEve : t.rushReturn}</p>;
}

/** One quiet line: the other direction right now by the way of travelling picked (LTA data), with a tap to switch to it. */
function OtherWay() {
  const { t, direction, setDirection, mode, dataDown } = useApp();
  const other: Direction = direction === 'sg_to_jb' ? 'jb_to_sg' : 'sg_to_jb';
  const cw = useAnswer('causeway', mode, null, false, other), sl = useAnswer('second_link', mode, null, false, other);
  // a time with no level is a first guess made before the history loads
  const times = [cw, sl].filter((a) => a.m != null && a.level > 0);
  if (dataDown) return null;
  if (!times.length) return <div className="board-other" aria-hidden="true" />; // its room is kept, so nothing moves when it comes
  return (
    <div className="board-other">
      <p>
        <span className="bo-h">{t.otherWay} · {t[other]}</span>
        <span className="bo-v">{modeLabels(t)[mode]}: {times.map((a, i) => <span key={a.c}>{t[a.c]} {a.m} {t.min}{i < times.length - 1 ? ' · ' : ''}</span>)}</span>
      </p>
      <button type="button" className="bo-switch" onClick={() => setDirection(other)}>{t.switchDir}</button>
    </div>
  );
}

const NOTICE_ICON = 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z';
/** The things to know before setting off, folded away so Now stays about right now. While shut, a sign says when LTA or
 *  PUB put out a notice in the last 3 hours; the notices come first inside. */
function BeforeGo() {
  const { t, advisories, now } = useApp();
  const [open, setOpen] = useState(false);
  const kinds = [...new Set(recentNotices(advisories?.notices, now).map((x) => t.noticeKind[x.kind] ?? x.kind))];
  return (
    <section className="before-go">
      <h2 className="section-h">
        <button type="button" aria-expanded={open} aria-controls="before-go" onClick={() => setOpen(!open)}>
          <span>{t.beforeGo}</span>
          {kinds.length ? (
            <span className="bg-sign"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={NOTICE_ICON} /></svg><span className="sr-only">{t.noticesH}: </span>{kinds.slice(0, 2).join(', ')}</span>
          ) : null}
          <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </h2>
      <Reveal id="before-go" open={open} keep className="before-in">
        <Notices />
        <FuelCard />
        <FxCard />
        <IcaPosts />
      </Reveal>
    </section>
  );
}

export default function Home({ sharing = false, onShare = () => {}, tripsVersion = 0, live = null }: { sharing?: boolean; onShare?: () => void; tripsVersion?: number; live?: LiveTrip | null }) {
  const { snapshot, t, favs, network, routes, n, dataDown, mode, setMode, direction, crossing, pickCrossing } = useApp();
  const trips = useMemo(hasTrips, [tripsVersion]);
  const loading = (!network || !snapshot) && !dataDown;
  // TomTom for both crossings this way, for this visitor's own board (car and motorbike cells): two calls per
  // 10 minutes, only while travelling by car or motorbike, after the data is in. Never stored or shared: the logo
  // gauge, plan and share card stay on LTA data. The Worker's daily cap still applies; past it, the board goes on
  // without TomTom.
  const ttOn = !loading && (mode === 'car' || mode === 'moto');
  const tt: Record<Crossing, TomTom | null> = { causeway: useTomTom('causeway', direction, ttOn), second_link: useTomTom('second_link', direction, ttOn) };
  const answers: Answers = {
    causeway: { car: useAnswer('causeway', 'car', tt.causeway, true), moto: useAnswer('causeway', 'moto', tt.causeway, true), bus: useAnswer('causeway', 'bus'), walk: useAnswer('causeway', 'walk') },
    second_link: { car: useAnswer('second_link', 'car', tt.second_link, true), moto: useAnswer('second_link', 'moto', tt.second_link, true), bus: useAnswer('second_link', 'bus'), walk: useAnswer('second_link', 'walk') },
  };
  const auto = quickestCrossing(answers.causeway[mode].m, answers.second_link[mode].m);
  // never under the crossing the board shows as slower, nor far from the gap the board's own cells show
  const lta = useSaves(mode), other = auto === 'causeway' ? 'second_link' : 'causeway';
  const boardGap = answers[auto][mode].m != null && answers[other][mode].m != null ? answers[other][mode].m! - answers[auto][mode].m! : null;
  const saves = lta?.c === auto ? savesShown(lta, boardGap) : null;
  const selC = shownCrossing(crossing, auto);
  // the card explains the very number its board cell shows: same estimate, same easing, no jump on a tap
  const selA = answers[selC][mode];
  const shown = answers;
  const favOptions = favs.filter((f) => f.kind === 'option').map((f) => network?.options.find((o) => o.id === f.id)).filter(Boolean) as JourneyOption[];
  const favRoutes = favs.filter((f) => f.kind === 'route').map((f) => routes?.routes.find((r) => r.id === f.id)).filter(Boolean);
  // v1.6.8: one share sheet for the whole screen; focus goes back to the button that opened it
  const [sheet, setSheet] = useState<SharePick | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const openSheet = useCallback((p: SharePick) => { opener.current = document.activeElement as HTMLElement | null; setSheet(p); }, []);
  const closeSheet = useCallback(() => { setSheet(null); setTimeout(() => opener.current?.focus(), 0); }, []);
  return (
    <div className="view home" aria-busy={loading}>
      <Updated at={snapshot?.generated_at} loading={loading} countdown />
      {dataDown ? <p className="banner" role="status">{t.dataDown}</p> : null}
      <TripStrip live={live} onShare={() => openSheet({ mode: 'trip' })} />
      {trips ? <Suspense fallback={null}><CrossingCard version={tripsVersion} onSharePic={openSheet} /></Suspense> : null}
      {loading ? <BoardSkeleton /> : (
        <>
          <RushLine />
          <Board answers={shown} sel={{ c: selC, m: mode }} saves={saves} onPick={(c, m) => { pickCrossing(c); setMode(m); }}><OtherWay /></Board>
          <Selected a={selA} mode={mode} />
        </>
      )}
      <p className="usual-link"><a className="link-btn" href="#/plan">{t.usualH} →</a></p>
      <LiveStrip first={selC} />
      <BeforeGo />
      {mode === 'bus' && (favOptions.length > 0 || favRoutes.length > 0) ? (
        <section aria-labelledby="h-favs">
          <h2 id="h-favs" className="section-h">{t.favourites}</h2>
          {favOptions.map((o) => <OptionCard key={o.id} o={o} />)}
          {favRoutes.map((r) => (
            <a key={r!.id} className="route-row" href={`#/routes/${encodeURIComponent(r!.id)}`}>
              <span className="route-chip outline" style={{ ['--rc' as string]: r!.color }}>{r!.id}</span> {r!.operator}
            </a>
          ))}
        </section>
      ) : null}
      <Suspense fallback={null}><Community sharing={sharing} onShare={onShare} tripsVersion={tripsVersion} onSharePic={openSheet} /></Suspense>
      {sheet ? <Suspense fallback={null}><ShareSheet pick={sheet} live={live} tripsVersion={tripsVersion} onClose={closeSheet} /></Suspense> : null}
      <footer className="disclaimer">
        <p className="muted small">{t.notAffiliated} <a href="#/how">{t.howLink}</a></p>
      </footer>
    </div>
  );
}
