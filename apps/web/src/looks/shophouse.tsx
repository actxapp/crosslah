// Shophouse (v2.0.0): a wall of glazed tiles under a row of shophouses. One tile, one answer; a tile's colour is the jam.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/latin-700.css';
import './shophouse.css';
import { slowHour } from '../lib/dayparts';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { PART_WORDS } from '../lib/partwords';
import { useApp } from '../lib/store';
import type { Crossing } from '../lib/types';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, ModeIco, modeLabels, MODES, NoWalk, StageRest, TimeButton, useStageParts } from './stageParts';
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
        {go ? <><p className={(a.m ?? 0) > 99 ? 'long' : undefined}><b>{a.m ?? '–'}</b> {t.min}</p><p>{a.m != null && a.level ? <>{t.level[a.level]} · </> : null}{label[m]}</p></> : <p>{none}</p>}
      </div>
      {m !== 'walk' ? <BoardRoad c={c} mode={m} /> : null}
      {p.saves?.c === c ? <p className="sh-save">{t.savesMin(p.saves.min)}</p> : null}
      <div className="sh-ways">
        {MODES.map((x) => {
          const b = p.answers[c][x];
          return canGo(c, x)
            ? <TimeButton key={x} className="sh-way" c={c} m={x} a={b} on={p.sel.c === c && m === x} onPick={p.onPick}><ModeIco m={x} /><span><span className="sh-min"><b>{b.m ?? '–'}</b> {t.min}</span>{b.m != null && b.level ? <em>{t.level[b.level]}</em> : null}</span></TimeButton>
            : <NoWalk key={x} className="sh-way off"><ModeIco m={x} /><span>{none}</span></NoWalk>;
        })}
      </div>
    </div>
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
      <StageRest>{p.children}</StageRest>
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
