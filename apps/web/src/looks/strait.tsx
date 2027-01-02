// Strait (v2.0.0), what everyone sees first: the water from above with both crossings, cars where the queue stands, and waits
// drawn as tides. Times, levels and buttons come from stageParts; nothing is worked out here.
import '@fontsource/instrument-sans/latin-400.css';
import '@fontsource/instrument-sans/latin-500.css';
import '@fontsource/instrument-sans/latin-600.css';
import '@fontsource/instrument-sans/latin-700.css';
import './strait.css';
import type { Level } from '../lib/levels';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { useApp } from '../lib/store';
import { tideAt, tidePath, topLine } from '../lib/tide';
import { sizeOf } from '../lib/timetext';
import type { Crossing } from '../lib/types';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, Headline, ModeIco, modeLabels, MODES, NoWalk, StageRest, Time, TimeButton, useStageParts, type StagePart } from './stageParts';
import { StepIco } from './steps';
import type { HourPlotProps, Pieces, StageProps, StepsProps, WeekPlotProps } from './types';

// ---------- the scene: Johor at the top, Singapore at the bottom, the Second Link west (left) of the Causeway ----------
const H = 590;
/** leaving Singapore the cars queue below each checkpoint, the other way above it: the same road turned round */
const PLACES: Record<Exclude<StagePart['k'], 'onward'>, [from: number, to: number, pin: number]> = { second: [56, 168, 108], bridge: [168, 394, 0], first: [394, 452, 441], to: [452, 590, 517] };
const BOOTHS = [56, 440];
const SPACE = [70, 46, 34, 27, 19, 13.5]; // px from car to car: the more jammed, the closer

function Lane({ lv, out }: { lv: Partial<Record<StagePart['k'], Level>>; out: boolean }) {
  return (
    <svg className="st-lane" viewBox={`0 0 52 ${H}`} width="52" height={H} aria-hidden="true">
      <path d={`M26 0V${H}`} className="st-road" strokeWidth="34" /><path d={`M26 0V${H}`} className="st-dash" />
      <path d="M9 186V392M43 186V392" className="st-rail" />
      <g transform={out ? undefined : `translate(0 ${H}) scale(1 -1)`}>
        {(Object.keys(PLACES) as (keyof typeof PLACES)[]).map((k) => {
          const [a, b] = PLACES[k], l = lv[k] ?? 0, g = SPACE[l]!, cars = [];
          for (let lane = 0; lane < 2; lane++) for (let y = a + 6 + lane * (g / 2.4); y < b - 10; y += g) cars.push(<rect key={`${lane}${y}`} x={14 + lane * 15} y={+y.toFixed(1)} width="8" height="10.5" rx="2.6" />);
          return <g key={k} className={`st-cars c${l}`}>{cars}</g>;
        })}
        {BOOTHS.map((y) => <g key={y}><rect x="0" y={y - 7} width="52" height="15" rx="5" className="st-booth" /><path d={`M14 ${y - 3}v7M26 ${y - 3}v7M38 ${y - 3}v7`} className="st-gate" /></g>)}
      </g>
    </svg>
  );
}

/** houses and trees on both shores, beside the road */
const Shore = () => (
  <svg className="st-shore" viewBox={`0 0 195 ${H}`} width="195" height={H} aria-hidden="true">
    <g className="st-house"><rect x="92" y="26" width="24" height="34" rx="4" /><rect x="122" y="42" width="30" height="20" rx="4" /><rect x="164" y="86" width="20" height="28" rx="4" /><rect x="72" y="548" width="30" height="20" rx="4" /><rect x="150" y="470" width="26" height="30" rx="4" /><rect x="128" y="488" width="18" height="18" rx="4" /></g>
    <g className="st-tree"><circle cx="164" cy="140" r="8" /><circle cx="173" cy="144" r="6" /><circle cx="80" cy="150" r="8" /><circle cx="89" cy="154" r="6" /><circle cx="172" cy="424" r="8" /><circle cx="181" cy="428" r="6" /><circle cx="134" cy="562" r="8" /><circle cx="143" cy="566" r="6" /></g>
    <path className="st-wave" d="M132 242q12-7 24 0t24 0M66 246q10-6 20 0t20 0M84 378q12-7 24 0t24 0M146 366q10-6 20 0t20 0M62 364q8-5 16 0" />
  </svg>
);

function Side({ c, p }: { c: Crossing; p: StageProps }) {
  const { t, lang, direction } = useApp();
  const m = p.sel.m, go = canGo(c, m), a = p.answers[c][m], st = useStageParts(a, m), out = direction === 'sg_to_jb';
  const parts = go ? st?.parts.filter((x) => x.k !== 'onward') ?? [] : [], y = (v: number) => (out ? v : H - v);
  return (
    <div className={`st-side${p.sel.c === c ? ' on' : ''}${go ? '' : ' none'}`}>
      <Shore />
      <Lane out={out} lv={Object.fromEntries(parts.map((x) => [x.k, x.level]))} />
      {/* the same as its button in the table under the picture, for a finger that goes to the picture */}
      <div className={`st-big ${sizeOf(a)}`} style={{ top: 300 }} onClick={go ? () => p.onPick(c, m) : undefined}>
        <b>{t[c]}</b>
        {go ? <p className="st-min"><strong><Time a={a} /></strong> {t.min}</p> : <p>{LOOK_WORDS[lang].noWalk}</p>}
        {go && a.level ? <span className={`lvx v${a.level} st-chip`}>{t.level[a.level]}</span> : null}
      </div>
      {parts.filter((x) => x.k !== 'bridge').map((x) => (
        <p key={x.k} className={`st-pin lvx v${x.level}`} style={{ top: y(PLACES[x.k as keyof typeof PLACES][2]) }}><span>{x.label}</span><b>{Math.round(x.m)} {t.min}</b>{x.level >= 3 ? <small>{x.word}</small> : null}</p>
      ))}
    </div>
  );
}

function Stage(p: StageProps) {
  const { t, lang } = useApp();
  const w = LOOK_WORDS[lang], label = modeLabels(t);
  return (
    <section className="board st" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      <div className="st-scene" aria-hidden="true">
        <svg className="st-sea" viewBox={`0 0 390 ${H}`} preserveAspectRatio="none">
          <path d="M0 0H390V172C340 160 300 186 250 178C190 168 150 192 96 184C60 178 30 190 0 182Z" /><path d="M0 590V392C40 382 70 400 110 394C170 384 220 404 268 392C310 382 350 398 390 386V590Z" />
        </svg>
        <Side c="second_link" p={p} /><Side c="causeway" p={p} />
        <i className="st-name">{w.strait}</i>
      </div>
      <PartsAloud p={p} />
      <div className="st-sheet">
        <Headline p={p} className="st-head" />
        <table className="st-table">
          <thead><tr><th scope="col">{w.by}</th>{CROSSINGS.map((c) => <th key={c} scope="col">{t[c]}<span className="st-sub">{p.sel.m !== 'walk' ? <BoardRoad c={c} mode={p.sel.m} /> : null}</span></th>)}</tr></thead>
          <tbody>
            {MODES.map((m) => (
              <tr key={m}>
                <th scope="row"><span><ModeIco m={m} />{label[m]}</span></th>
                {CROSSINGS.map((c) => {
                  const a = p.answers[c][m];
                  return <td key={c}>{canGo(c, m) ? <TimeButton className={`st-cell lvx v${a.m == null ? 0 : a.level} ${sizeOf(a)}`} c={c} m={m} a={a} on={p.sel.c === c && p.sel.m === m} onPick={p.onPick}><i aria-hidden="true" /><b><Time a={a} /></b><small>{t.min}</small></TimeButton> : <NoWalk className="st-cell off">{w.noWalk}</NoWalk>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <StageRest>{p.children}</StageRest>
      </div>
    </section>
  );
}
/** the picture in words: each crossing's parts, with their minutes and levels */
function PartsAloud({ p }: { p: StageProps }) {
  const { t } = useApp();
  const one = { causeway: useStageParts(p.answers.causeway[p.sel.m], p.sel.m), second_link: useStageParts(p.answers.second_link[p.sel.m], p.sel.m) };
  return <ul className="sr-only">{CROSSINGS.filter((c) => canGo(c, p.sel.m) && one[c]).map((c) => <li key={c}>{t[c]}: {one[c]!.parts.map((x) => `${x.label} ${Math.round(x.m)} ${t.min}${x.word ? `, ${x.word}` : ''}`).join('; ')}</li>)}</ul>;
}

// ---------- charts: the height of the water is the wait ----------
type Slice = { level: Level; cls?: string };
function Tide({ vals, top, slices, mark, sel, dot }: { vals: (number | null)[]; top: number; slices: Slice[]; mark?: number; sel: number | null; dot?: boolean }) {
  const n = vals.length, at = (i: number) => `${((i + 0.5) / n) * 100}%`, up = (i: number) => `${Math.min(100, (tideAt(vals, i) / top) * 96)}%`;
  return (
    <>
      <svg className="tide" viewBox={`0 0 ${n * 20} 100`} preserveAspectRatio="none" aria-hidden="true">
        {slices.map((s, i) => (vals[i] == null ? null : <path key={i} className={`td l${s.level} ${s.cls ?? ''}`} d={tidePath(vals, i, top)} vectorEffect="non-scaling-stroke" />))}
        <path className="td-line" d={topLine(vals, 0, n, top)} vectorEffect="non-scaling-stroke" />
      </svg>
      {mark != null && mark >= 0 ? <span className="td-now" aria-hidden="true" style={{ left: at(mark) }} /> : null}
      {dot && mark != null && mark >= 0 && vals[mark] != null ? <span className="td-dot" aria-hidden="true" style={{ left: at(mark), bottom: up(mark) }} /> : null}
      {sel != null ? <span className="td-sel" aria-hidden="true" style={{ left: at(sel) }}><i style={{ bottom: up(sel) }} /></span> : null}
    </>
  );
}
function HourPlot({ bars, top, sel, nowIdx, say }: HourPlotProps) {
  const { t } = useApp();
  return (
    <>
      <span className="hour-top" aria-hidden="true">{say(top)}</span>
      <Tide vals={bars.map((b) => b.m)} top={top} sel={sel} mark={nowIdx} dot slices={bars.map((b) => ({ level: b.level, cls: `${b.past ? 'past' : ''}${b.est ? ' est' : ''}` }))} />
      {nowIdx >= 0 ? <b className="td-tag" aria-hidden="true" style={{ left: `${((nowIdx + 0.5) / bars.length) * 100}%` }}>{t.nowTag}</b> : null}
    </>
  );
}
const WeekPlot = ({ mins, levels, sel, top }: WeekPlotProps) => <Tide vals={mins} top={top} sel={sel} slices={levels.map((level) => ({ level }))} />;

// ---------- a trip: Singapore, the strait, Johor ----------
function Steps({ steps, clock }: StepsProps) {
  const { t, lang } = useApp();
  const bands: { side: 'sg' | 'sea' | 'jb'; list: typeof steps }[] = [];
  for (const s of steps) { const last = bands.at(-1); if (last?.side === s.side) last.list.push(s); else bands.push({ side: s.side, list: [s] }); }
  const name = { sg: t.stageSg, sea: LOOK_WORDS[lang].strait, jb: t.stageJb };
  return (
    <ol className="st-bands">
      {bands.map((b, i) => (
        <li key={i} className={`st-band ${b.side}`}>
          <p>{name[b.side]}</p>
          <ol>{b.list.map((s, k) => (
            <li key={k}><span className="st-ico" aria-hidden="true"><StepIco k={s.k} /></span>
              <div><b>{s.title}{s.chip}</b>{s.sub ? <span>{s.sub}</span> : null}</div><time dateTime={new Date(s.at).toISOString()}>{clock(s.at)}</time></li>
          ))}</ol>
        </li>
      ))}
    </ol>
  );
}

const strait: Pieces = { Stage, HourPlot, WeekPlot, Steps };
export default strait;
