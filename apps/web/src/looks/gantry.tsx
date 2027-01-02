// Gantry (v2.0.0): read it like the sign over the expressway. Both crossings hang side by side with all four ways to cross on
// each, the white tab says which is quicker, and the road below has its cars where the queue stands.
import '@fontsource/overpass/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-700.css';
import '@fontsource/overpass/latin-800.css';
import '@fontsource/overpass/latin-900.css';
import './gantry.css';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { useApp } from '../lib/store';
import { sizeOf } from '../lib/timetext';
import type { Crossing } from '../lib/types';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, ModeIco, MODES, NoWalk, StageRest, Time, TimeButton } from './stageParts';
import { StepList } from './steps';
import type { Pieces, StageProps } from './types';

function Sign({ c, p }: { c: Crossing; p: StageProps }) {
  const { t, lang } = useApp();
  const m = p.sel.m, go = canGo(c, m), a = p.answers[c][m], none = LOOK_WORDS[lang].noWalk;
  return (
    <div className="ga-fork">
      <p className="ga-tab">{p.saves?.c === c ? <b>{t.savesMin(p.saves.min)}</b> : null}</p>
      <div className="ga-sign"><div>
        <h2>{t[c]}</h2>
        {/* the chosen way of travelling, large; the same as its button below, which is the one that is read out */}
        <div className={`ga-big lvx v${go ? a.level : 0}`} aria-hidden="true" onClick={go ? () => p.onPick(c, m) : undefined}>
          {go ? <><p className={sizeOf(a)}><b><Time a={a} /></b> <small>{t.min}</small></p><span>{a.level ? <><i className="ga-lamp" />{t.level[a.level]}</> : null}</span></> : <span>{none}</span>}
        </div>
        <div className="ga-ways">
          {MODES.map((x) => {
            const b = p.answers[c][x];
            return canGo(c, x)
              ? <TimeButton key={x} className={`ga-way lvx v${b.m == null ? 0 : b.level}`} c={c} m={x} a={b} on={p.sel.c === c && m === x} onPick={p.onPick}><ModeIco m={x} /><span><b><Time a={b} /></b> <small>{t.min}</small></span><i className="ga-lamp" /></TimeButton>
              : <NoWalk key={x} className="ga-way off"><ModeIco m={x} /><span>{none}</span></NoWalk>;
          })}
        </div>
        <svg className="ga-arrow" viewBox="0 0 34 34" aria-hidden="true"><path d="M12 1h10v17h9L17 33 3 18h9Z" /></svg>
      </div></div>
    </div>
  );
}

function Stage(p: StageProps) {
  const { t } = useApp();
  return (
    <section className="board ga" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      <div className="ga-truss" aria-hidden="true" />
      <div className="ga-signs">{CROSSINGS.map((c) => <Sign key={c} c={c} p={p} />)}</div>
      {p.sel.m !== 'walk' ? <div className="ga-amber">{CROSSINGS.map((c) => <p key={c}><b>{t[c]}</b> <BoardRoad c={c} mode={p.sel.m} /></p>)}</div> : null}
      <div className="ga-rest"><StageRest>{p.children}</StageRest></div>
    </section>
  );
}

const gantry: Pieces = { Stage, Steps: StepList };
export default gantry;
