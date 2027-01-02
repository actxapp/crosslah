// Shophouse (v2.0.0): a wall of glazed tiles under a row of shophouses. One tile, one answer; a tile's colour is the jam.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/latin-700.css';
import './shophouse.css';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { slowHour } from '../lib/dayparts';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { TILE_WORDS } from '../lib/i18n-tiles';
import { PLAN_WORDS } from '../lib/i18n-plan';
import { PART_WORDS } from '../lib/partwords';
import { phone } from '../lib/phone';
import { pullDay, sgMidnight } from '../lib/planday';
import { useApp } from '../lib/store';
import { busRuns, busyHour, laterBest, moveTile, rainState, readTiles, wideTiles, type TileId } from '../lib/tiles';
import { sizeOf } from '../lib/timetext';
import type { Crossing } from '../lib/types';
import { busesOnBridge } from '../views/Advisories';
import { OtherWay, useWeather, WxIcon } from '../views/Home';
import { hourText, LOCALE } from '../views/planParts';
import { BoardRoad } from '../views/RoadParts';
import { usePlanSide } from '../views/usePlan';
import { canGo, CROSSINGS, ModeIco, modeLabels, MODES, NoWalk, StageRest, Time, TimeButton, useStageParts } from './stageParts';
import { StepList } from './steps';
import type { Pieces, StageProps, WeekPlotProps } from './types';

function Cross({ c, p }: { c: Crossing; p: StageProps }) {
  const { t, lang } = useApp();
  const m = p.sel.m, go = canGo(c, m), a = p.answers[c][m], none = LOOK_WORDS[lang].noWalk, label = modeLabels(t);
  return (
    <div className={`sh-tile sh-cross lvx v${go && a.m != null ? a.level : 0}`}>
      <h2>{t[c]}</h2>
      {/* the chosen way of travelling, large; the same as its button below, which is the one that is read out */}
      <div className="sh-big" aria-hidden="true" onClick={go ? () => p.onPick(c, m) : undefined}>
        {go ? <><p className={sizeOf(a)}><b><Time a={a} /></b> {t.min}</p><p>{a.m != null && a.level ? <>{t.level[a.level]} · </> : null}{label[m]}</p></> : <p>{none}</p>}
      </div>
      {m !== 'walk' ? <BoardRoad c={c} mode={m} /> : null}
      {p.saves?.c === c ? <p className="sh-save">{t.savesMin(p.saves.min)}</p> : null}
      <div className="sh-ways">
        {MODES.map((x) => {
          const b = p.answers[c][x];
          return canGo(c, x)
            ? <TimeButton key={x} className="sh-way" c={c} m={x} a={b} on={p.sel.c === c && m === x} onPick={p.onPick}><ModeIco m={x} /><span><span className="sh-min"><b><Time a={b} /></b> {t.min}</span>{b.m != null && b.level ? <em>{t.level[b.level]}</em> : null}</span></TimeButton>
            : <NoWalk key={x} className="sh-way off"><ModeIco m={x} /><span>{none}</span></NoWalk>;
        })}
      </div>
    </div>
  );
}

/** "6 pm": the number large, its words small, in the order of the language */
function Hour({ say }: { say: string }) {
  const n = /\d+/.exec(say);
  return n ? <p className="sh-no">{say.slice(0, n.index)}<b>{n[0]}</b>{say.slice(n.index + n[0].length)}</p> : <p className="sh-no">{say}</p>;
}
/** The small tiles under the two crossings, in the order of the person whose wall it is. */
function Tiles({ p }: { p: StageProps }) {
  const { t, lang, now, direction, stops, routes, dataDown, pickCrossing } = useApp();
  const w = TILE_WORDS[lang], { m } = p.sel, c = canGo(p.sel.c, m) ? p.sel.c : 'causeway', label = modeLabels(t);
  const cw = usePlanSide('causeway', m), sl = usePlanSide('second_link', m), side = c === 'causeway' ? cw : sl;
  const wx = useWeather(c), hour = new Date(now + 8 * 3600_000).getUTCHours(), today = (s: typeof cw) => ({ s: pullDay(s.days[0]!, hour, s.now, m), now: s.now, board: p.answers[s.c][m].m, runs: m === 'bus' ? busRuns(routes?.routes, s.c) : undefined });
  // the usual times come a moment after the page: until then a tile waits, and only then says it has none
  const [late, setLate] = useState(false), none = late ? t.noData : '…';
  useEffect(() => { const id = setTimeout(() => setLate(true), 5000); return () => clearTimeout(id); }, []);
  const go = laterBest(hour, today(cw), canGo('second_link', m) ? today(sl) : null);
  const week = side.days.slice(1), busy = busyHour(week), buses = busesOnBridge(stops, direction, now).length;
  const rain = w.rain[rainState(wx.w, now)];

  const tile: Record<TileId, [name: string, node: ReactNode]> = {
    later: [w.laterH, (
      <a className="sh-tile sh-mint" href="#/plan" onClick={() => { if (go && typeof go === 'object') pickCrossing(go.c); }}>
        <h2>{w.laterH}</h2>
        {go && go !== 'none' ? go === 'now' ? <p className="sh-no">{w.laterNow}</p> : <Hour say={hourText(go.hr, lang)} /> : go ? null : <p className="sh-no">–</p>}
        <p>{!go ? none : go === 'none' ? w.laterNone : go === 'now' ? w.laterNo : w.laterAt(Math.round(go.m), t[go.c])}</p>
      </a>
    )],
    rain: [rain, <div className="sh-tile sh-sky"><h2>{rain}</h2>{wx.line ? <><WxIcon kind={wx.icon} /><p>{wx.line}</p></> : <p>{t.noData}</p>}</div>],
    week: [busy ? w.weekH(hourText(busy.hr, lang)) : PLAN_WORDS[lang].weekH, (
      <div className="sh-tile sh-week">
        <header><h2>{busy ? w.weekH(hourText(busy.hr, lang)) : PLAN_WORDS[lang].weekH}</h2><a href="#/plan/trends">{w.everyHour}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></a></header>
        <ol>{week.map((s, i) => { const l = busy ? side.level(s[busy.hr]) : 0; return <li key={i} className={`lvx v${l}`}><i aria-hidden="true" /><b>{new Date(sgMidnight(now, i + 1)).toLocaleDateString(LOCALE[lang], { weekday: 'short', timeZone: 'Asia/Singapore' })}</b><span>{l ? t.level[l] : '–'}</span></li>; })}</ol>
        <p>{busy ? <>{w.weekSub(t[c], label[m])}{busy.flat ? null : ` · ${w.busiest}`}</> : none}</p>
      </div>
    )],
    buses: [w.busesH, <a className="sh-tile sh-sky" href="#/map"><h2>{w.busesH}</h2>{buses ? <p className="sh-no"><b>{buses}</b></p> : null}<p>{buses ? w.busesOn : w.busesMap}</p></a>],
    back: [t.otherWay, <OtherWay wait={none} />],
  };

  // moving them: two buttons on each tile, for a finger, a key or a screen reader alike; the order stays on this phone
  const [order, setOrder] = useState(() => readTiles(phone.getItem('bp.tiles'))), [moving, setMoving] = useState(false), [said, setSaid] = useState('');
  const shown = order.filter((x) => x !== 'back' || !dataDown), wide = wideTiles(shown);
  const held = useRef<HTMLButtonElement | null>(null);
  const move = (id: TileId, step: -1 | 1, button: HTMLButtonElement) => {
    const next = moveTile(order, id, step, shown);
    if (next === order) return;
    held.current = button; setOrder(next); phone.setItem('bp.tiles', next.join());
    const seen = next.filter((x) => shown.includes(x)); setSaid(w.at(tile[id][0], seen.indexOf(id) + 1, seen.length));
  };
  // a moved tile's button loses the focus with the move: give it back
  useLayoutEffect(() => { held.current?.focus(); held.current = null; }, [order]);
  return (
    <>
      <ul className={`sh-tiles${moving ? ' moving' : ''}`}>
        {shown.map((id, i) => (
          <li key={id} className={wide.has(id) ? 'wide' : undefined}>
            <div inert={moving}>{tile[id][1]}</div>
            {moving ? (
              <p className="sh-move">
                <button type="button" aria-label={w.up(tile[id][0])} aria-disabled={!i} onClick={(e) => move(id, -1, e.currentTarget)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg></button>
                <button type="button" aria-label={w.down(tile[id][0])} aria-disabled={i === shown.length - 1} onClick={(e) => move(id, 1, e.currentTarget)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">{said}</p>
      <button type="button" className="link-btn sh-sort" onClick={() => { setMoving(!moving); setSaid(''); }}>{moving ? w.done : w.move}</button>
    </>
  );
}

function Stage(p: StageProps) {
  const { t, lang } = useApp();
  const { c, m } = p.sel, a = p.answers[c][m], st = useStageParts(a, m);
  const say = [a.slowest ? t.slowestAt({ road: t.stageRoad, sg: t.stSgCiq, bridge: t.stageBridge, jb: t.stJbCiq }[a.slowest]) : null, a.queue ? t.queueKm(a.queue.km, a.queue.where) : null].filter(Boolean);
  return (
    <section className="board sh" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      <div className="sh-front" aria-hidden="true" />
      <div className="sh-wall">{CROSSINGS.map((x) => <Cross key={x} c={x} p={p} />)}</div>
      {canGo(c, m) && st ? (
        <div className="sh-tile sh-parts">
          <h2>{PART_WORDS[lang].parts(t[c])}</h2>
          <ol>{st.parts.map((x) => <li key={x.k} className={`lvx v${x.level}`} style={{ flexGrow: Math.max(x.m, 1.5) }}><b>{Math.round(x.m)}</b><span>{x.label}{x.level && x.word ? <em>{x.word}</em> : null}</span></li>)}</ol>
          {say.length ? <p>{say.join(' · ')}</p> : null}
        </div>
      ) : null}
      <Tiles p={p} />
      <StageRest />
    </section>
  );
}

const TILES = Array.from({ length: 12 }, (_, i): [number, number] => [i * 2, i * 2 + 2]);
/** a day in twelve floor tiles of two hours */
function WeekPlot({ levels, mins, sel }: WeekPlotProps) {
  return <>{TILES.map((d) => <i key={d[0]} className={`sh-cell lvx v${levels[slowHour(levels, mins, d)] ?? 0}${sel != null && sel >= d[0] && sel < d[1] ? ' on' : ''}`} />)}</>;
}
const shophouse: Pieces = {
  Stage, Steps: StepList,
  WeekPlot: Object.assign(WeekPlot, { at: (x: number, width: number, levels: WeekPlotProps['levels'], mins: WeekPlotProps['mins']) => slowHour(levels, mins, TILES[Math.min(11, Math.max(0, Math.floor((x / width) * 12)))]!) }),
};
export default shophouse;
