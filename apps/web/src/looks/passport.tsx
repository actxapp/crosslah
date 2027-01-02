// Passport (v2.0.0): a trip is a page of your passport. The crossing you picked is the page with the picture, how busy it is is a
// rubber stamp, each part of the way leaves its own stamp, and every other way across is a ticket.
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/zilla-slab/latin-600.css';
import '@fontsource/zilla-slab/latin-700.css';
import './passport.css';
import { camerasFor, savedFrame } from '../lib/cameras';
import { fmtTime } from '../lib/i18n';
import { LOOK_WORDS } from '../lib/i18n-looks';
import type { Level } from '../lib/levels';
import { machineLines, PASSPORT_WORDS } from '../lib/passportwords';
import { useApp } from '../lib/store';
import { sizeOf, spanText } from '../lib/timetext';
import type { Crossing } from '../lib/types';
import { LiveFrame } from '../views/LiveFrame';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, Headline, ModeIco, modeLabels, MODES, NoWalk, StageRest, Time, TimeButton, useStageParts } from './stageParts';
import type { Pieces, StageProps, StepsProps } from './types';

const LOC = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' } as const;
/** how busy, as a rubber stamp with the day on it */
function Stamp({ level, at }: { level: Level; at: Date }) {
  const { t, lang } = useApp();
  return level ? <p className={`pa-stamp lvx v${level}`}><b>{t.level[level]}</b><span>{at.toLocaleDateString(LOC[lang], { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' })}</span></p> : null;
}
/** the picture on the page: the camera to check first on this crossing */
function Photo({ c }: { c: Crossing }) {
  const { lang, t, network, cameras, direction } = useApp();
  const { list, first } = camerasFor(network?.cameras, direction), cam = list.find((x) => x.crossing === c && first.has(x.id));
  if (!cam) return null;
  const f = cameras?.frames.find((x) => x.id === cam.id);
  return <a className="pa-photo" href="#/cameras" aria-label={PASSPORT_WORDS[lang].live(t[c])}><LiveFrame src={f?.image} at={f?.captured_at} fallback={savedFrame(cameras, cam.id)} /></a>;
}

function Stage(p: StageProps) {
  const { t, lang, direction, snapshot } = useApp();
  const w = PASSPORT_WORDS[lang], label = modeLabels(t), { c, m } = p.sel, o = c === 'causeway' ? 'second_link' : 'causeway';
  const go = canGo(c, m), a = p.answers[c][m], b = canGo(o, m) ? p.answers[o][m] : null, st = useStageParts(a, m);
  const at = new Date(snapshot?.generated_at ?? Date.now()), slow = a.slowest ? { road: t.stageRoad, sg: t.stSgCiq, bridge: t.stageBridge, jb: t.stJbCiq }[a.slowest] : null;
  return (
    <section className="board pa" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      <div className="pa-page">
        <header><div><h2>{t[c]}{'\u00a0'}· {label[m]}</h2>{snapshot ? <p className="pa-sub">{fmtTime(at, lang)}</p> : null}</div>{go ? <Stamp level={a.m == null ? 0 : a.level} at={at} /> : null}</header>
        <div className="pa-id">
          <Photo c={c} />
          <dl>
            <div className="pa-time"><dt>{w.time}</dt><dd className={sizeOf(a)}>{go ? <><b><Time a={a} /></b> {t.min}</> : t.walkCausewayOnly}</dd></div>
            {go && a.m != null && a.lo != null ? <div><dt>{w.could}</dt><dd>{spanText(a)} {t.min}</dd></div> : null}
            {a.queue ? <div><dt>{w.queue}</dt><dd>{t.queueKm(a.queue.km, a.queue.where)}</dd></div> : null}
            {slow ? <div><dt>{w.slowest}</dt><dd>{slow}</dd></div> : null}
          </dl>
        </div>
        <Headline p={p} className="pa-say" />
        <p className="pa-mrz" aria-hidden="true">{machineLines(direction, go ? a : { c, m: null, lo: null, hi: null }, m, at).map((x) => <span key={x}>{x}</span>)}</p>
      </div>
      {go && st ? (
        <div className="pa-way">
          <h2 className="section-h">{w.along}</h2>
          <ol className={`pa-stamps n${st.parts.length}`}>
            {st.parts.map((x) => <li key={x.k} className={`lvx v${x.level}`}><span className={`pa-seal ${x.k}`}><b>{Math.round(x.m)}</b><small>{t.min}</small></span><strong>{x.label}</strong>{x.level && x.word ? <em>{x.word}</em> : null}</li>)}
          </ol>
          {m !== 'walk' ? <BoardRoad c={c} mode={m} /> : null}
        </div>
      ) : null}
      {/* the other crossing; the same as its button among the tickets below */}
      {b ? (
        <div className="pa-page pa-two" onClick={() => p.onPick(o, m)}>
          <header><div><h2>{t[o]}{'\u00a0'}· {label[m]}</h2><p className={`pa-num ${sizeOf(b)}`}><b><Time a={b} /></b> {t.min}</p>{m !== 'walk' ? <BoardRoad c={o} mode={m} /> : null}</div><Stamp level={b.m == null ? 0 : b.level} at={at} /></header>
        </div>
      ) : null}
      <div className="pa-tickets">
        <h2 className="section-h">{w.every}</h2>
        <div className="pa-cols" aria-hidden="true">{CROSSINGS.map((x) => <span key={x}>{t[x]}</span>)}</div>
        {MODES.map((x) => (
          <div key={x} className="pa-ticket">
            <p><ModeIco m={x} />{label[x]}</p>
            {CROSSINGS.map((k) => {
              const v = p.answers[k][x];
              return canGo(k, x)
                ? <TimeButton key={k} className={`pa-fare lvx v${v.m == null ? 0 : v.level}`} c={k} m={x} a={v} on={c === k && m === x} onPick={p.onPick}><span><b><Time a={v} /></b> {t.min}</span>{v.m != null && v.level ? <em>{t.level[v.level]}</em> : null}</TimeButton>
                : <NoWalk key={k} className="pa-fare off">{LOOK_WORDS[lang].noWalk}</NoWalk>;
            })}
          </div>
        ))}
      </div>
      <div className="pa-rest"><StageRest>{p.children}</StageRest></div>
    </section>
  );
}

/** an itinerary: when on the left, what in the middle, how long on the right */
function Steps({ steps, clock }: StepsProps) {
  const { t } = useApp();
  return (
    <ol className="pa-steps">
      {steps.map((s, i) => (
        <li key={i}>
          <time dateTime={new Date(s.at).toISOString()}>{clock(s.at)}</time>
          <div><b>{s.title}{s.chip}</b>{s.sub ? <span>{s.sub}</span> : null}</div>
          {s.min >= 1 ? <strong>{Math.round(s.min)} {t.min}</strong> : null}
        </li>
      ))}
    </ol>
  );
}

const passport: Pieces = { Stage, Steps };
export default passport;
