// Answer (v2.0.0): jam or not? One sentence in the colour of the jam, and everything after it is a question with its answer.
import '@fontsource/bricolage-grotesque/latin-400.css';
import '@fontsource/bricolage-grotesque/latin-500.css';
import '@fontsource/bricolage-grotesque/latin-600.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/bricolage-grotesque/latin-800.css';
import './answer.css';
import { ANSWER_WORDS, SAME_MIN, sentence } from '../lib/answerwords';
import { DAY_PARTS, partHour, partLvl } from '../lib/dayparts';
import { fmtTime } from '../lib/i18n';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { useApp } from '../lib/store';
import { gapHolds, sizeOf, spanText, timeText } from '../lib/timetext';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, ModeIco, modeLabels, MODES, NoWalk, StageRest, Time, TimeButton, useStageParts } from './stageParts';
import { StepList } from './steps';
import type { Pieces, StageProps, WeekPlotProps } from './types';

function Stage(p: StageProps) {
  const { t, lang, snapshot } = useApp();
  const w = ANSWER_WORDS[lang], label = modeLabels(t), { c, m } = p.sel, o = c === 'causeway' ? 'second_link' : 'causeway';
  const go = canGo(c, m), a = p.answers[c][m], b = canGo(o, m) ? p.answers[o][m] : null, st = useStageParts(a, m), gap = a.m != null && b?.m != null && gapHolds({ ...a, m: a.m }, { ...b, m: b.m }, SAME_MIN) ? b.m - a.m : null;
  const names = { causeway: t.causeway, second_link: t.second_link }, join = lang === 'zh' ? '' : ' ', stop = lang === 'zh' ? '。' : '.';
  const say = go ? sentence(lang, names, { c, m: a.m, level: a.level, open: a.open || b?.open }, b?.m ?? null, p.saves?.c ?? null) : `${t.walkCausewayOnly}${stop}`;
  const slow = [a.slowest ? t.slowestAt({ road: t.stageRoad, sg: t.stSgCiq, bridge: t.stageBridge, jb: t.stJbCiq }[a.slowest]) : null, a.queue ? t.queueKm(a.queue.km, a.queue.where) : null].filter(Boolean);
  return (
    <section className="board an" aria-labelledby="board-h">
      <div className={`an-now lvx v${go ? a.level : 0}`}>
        {snapshot ? <p className="an-ask">{w.ask(fmtTime(snapshot.generated_at, lang))}</p> : null}
        <h1 id="board-h" className="an-say"><span className="sr-only">{t.boardH}: </span>{say}</h1>
        {go ? <p className={`an-big ${sizeOf(a)}`}><b><Time a={a} /></b><span><strong>{w.minBy[m]}</strong><span>{t[c]}{a.lo != null && a.m != null ? <> · {spanText(a)}</> : null}</span></span></p> : null}
        {go && st ? (
          <ol className="an-parts">
            {st.parts.map((x) => <li key={x.k} className={x.level > 3 ? 'slow' : undefined} style={{ flexGrow: Math.max(x.m, 1.5) }}><b>{Math.round(x.m)}</b><span>{x.label}{x.level > 2 && x.word ? <em>{x.word}</em> : null}</span></li>)}
          </ol>
        ) : null}
        {go && m !== 'walk' ? <p className="an-road"><BoardRoad c={c} mode={m} /></p> : null}
        {slow.length ? <p className="an-road">{slow.join(' · ')}</p> : null}
      </div>
      {/* the other crossing; the same as its button in the table below */}
      {b ? (
        <div className={`an-band lvx v${b.level}`} onClick={() => p.onPick(o, m)}>
          <p className="an-h">{t[o]}: {timeText(b)} {t.min}</p>
          <p>{[b.level ? `${t.level[b.level]}${stop}` : null, gap == null ? null : Math.abs(gap) <= SAME_MIN ? w.same : gap > 0 ? w.slower(gap) : w.quicker(-gap)].filter(Boolean).join(join)} {m !== 'walk' ? <BoardRoad c={o} mode={m} /> : null}</p>
        </div>
      ) : null}
      <div className="an-rest">
        <p className="an-h">{w.others}</p>
        <table className="an-table">
          <thead><tr><td />{CROSSINGS.map((x) => <th key={x} scope="col">{t[x]}</th>)}</tr></thead>
          <tbody>
            {MODES.map((x) => (
              <tr key={x}>
                <th scope="row"><ModeIco m={x} />{label[x]}</th>
                {CROSSINGS.map((k) => {
                  const v = p.answers[k][x];
                  return <td key={k}>{canGo(k, x)
                    ? <TimeButton className={`an-cell lvx v${v.m == null ? 0 : v.level}`} c={k} m={x} a={v} on={c === k && m === x} onPick={p.onPick}><span><b><Time a={v} /></b> {t.min}</span>{v.m != null && v.level ? <span>{t.level[v.level]}</span> : null}</TimeButton>
                    : <NoWalk className="an-cell off">{LOOK_WORDS[lang].noWalk}</NoWalk>}</td>;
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

/** a day in four words */
function WeekPlot({ levels, sel }: WeekPlotProps) {
  const { t } = useApp();
  return <>{DAY_PARTS.map((d) => { const l = partLvl(levels, d); return <span key={d[0]} className={`an-part lvx v${l}${sel != null && sel >= d[0] && sel < d[1] ? ' on' : ''}`}>{l ? t.level[l] : '–'}</span>; })}</>;
}
const answer: Pieces = {
  Stage, Steps: StepList,
  WeekPlot: Object.assign(WeekPlot, {
    at: (x: number, width: number, levels: WeekPlotProps['levels'], mins: WeekPlotProps['mins']) => partHour(levels, mins, DAY_PARTS[Math.min(3, Math.max(0, Math.floor((x / width) * 4)))]!),
    axis: DAY_PARTS.map((d) => d[0]),
  }),
  titles: (lang) => ANSWER_WORDS[lang].titles,
};
export default answer;
