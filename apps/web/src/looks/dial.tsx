// Dial (v2.0.0): the five-arc dial of the logo becomes the thing you read and turn. One big dial for the chosen way, a small one
// for every other; a day is a ring of 24 hours, midnight at the top; a part of a trip is its minutes on the ring of one hour.
import '@fontsource/hanken-grotesk/latin-300.css';
import '@fontsource/hanken-grotesk/latin-400.css';
import '@fontsource/hanken-grotesk/latin-500.css';
import '@fontsource/hanken-grotesk/latin-600.css';
import './dial.css';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { arcPath, clockBar, hourAt, minuteArc, REST, ringAt, ringPick, ringPull, ringTurns, SPANS, spot, turnAt, wedge } from '../lib/clock';
import { slowHour } from '../lib/dayparts';
import { CLOCKS, TURN } from '../lib/dialwords';
import { fmtTime, hourLabel } from '../lib/i18n';
import { FRAME_SIZE } from '../lib/near';
import { LOOK_WORDS } from '../lib/i18n-looks';
import type { Level } from '../lib/levels';
import { useApp } from '../lib/store';
import { sizeOf, spanText } from '../lib/timetext';
import { WxIcon } from '../views/Home';
import { BoardRoad } from '../views/RoadParts';
import { canGo, CROSSINGS, Headline, ModeIco, modeLabels, MODES, NoWalk, StageRest, Time, TimeButton } from './stageParts';
import type { CamProps, HourPlotProps, Pieces, StageProps, StepsProps, WeekPlotProps } from './types';

// ---------- the dials ----------
const TICKS = Array.from({ length: 41 }, (_, i) => `M${spot(163, 163, 151, 200 - i * 5.5)}L${spot(163, 163, i % 4 ? 145 : 140, 200 - i * 5.5)}`);
/** The big one, 326 wide. No level, no needle: a scale with nothing on it says "not known" */
const Scale = ({ level }: { level: Level }) => (
  <svg viewBox="0 0 326 326" aria-hidden="true">
    <path d={TICKS.join('')} className="di-tick" />
    {SPANS.map(([a, b], i) => <path key={a} d={arcPath(163, 163, 122, a, b)} className={`di-arc lvx v${level ? i + 1 : 0}`} strokeWidth={i + 1 === level ? 24 : 15} />)}
    {level ? <path d="M163 79V27" className="di-needle" style={{ transform: `rotate(${90 - REST[level]!}deg)` }} /> : null}
  </svg>
);
/** The small one, 72 by 50: only the arc of its level is lit */
const Gauge = ({ level }: { level: Level }) => (
  <svg viewBox="0 0 72 50" aria-hidden="true">
    {SPANS.map(([a, b], i) => <path key={a} d={arcPath(36, 36, 31, a, b)} className={`di-arc lvx v${i + 1 === level ? level : 0}`} strokeWidth={i + 1 === level ? 6.6 : 4.4} />)}
  </svg>
);

function Stage(p: StageProps) {
  const { t, lang } = useApp();
  const label = modeLabels(t), none = LOOK_WORDS[lang].noWalk, { c, m } = p.sel, go = canGo(c, m), a = p.answers[c][m], level = go && a.m != null ? a.level : 0;
  return (
    <section className="board di" aria-labelledby="board-h">
      <h1 id="board-h" className="sr-only">{t.boardH}</h1>
      {/* the same as its button below, which is the one that is read out */}
      <div className="di-face" aria-hidden="true">
        <Scale level={level} />
        <div className="di-read">
          {go ? <><p className={`di-num ${sizeOf(a)}`}><Time a={a} /></p><p className="di-word">{t.min}{level ? <> · {t.level[level]}</> : null}</p>{a.m != null && a.lo != null ? <p className="di-sub">{spanText(a)} {t.min}</p> : null}</> : <p className="di-word">{none}</p>}
        </div>
        <p className="di-who"><b>{t[c]}</b><span>{label[m]}</span></p>
      </div>
      <Headline p={p} className="di-say" />
      <div className="di-panel">
        <div className="di-modes" aria-hidden="true">{MODES.map((x) => <span key={x}><ModeIco m={x} />{label[x]}</span>)}</div>
        {CROSSINGS.map((k) => (
          <div key={k} className="di-row">
            <p><b>{t[k]}</b>{m !== 'walk' ? <BoardRoad c={k} mode={m} /> : null}</p>
            <div>{MODES.map((x) => {
              const v = p.answers[k][x], l = v.m == null ? 0 : v.level;
              return canGo(k, x)
                ? <TimeButton key={x} className={`di-key lvx v${l}`} c={k} m={x} a={v} on={c === k && m === x} onPick={p.onPick}><span className="di-mini"><Gauge level={l} /><b className={sizeOf(v)}><Time a={v} /></b></span>{l ? <em>{t.level[l]}</em> : null}</TimeButton>
                : <NoWalk key={x} className="di-key off">{none}</NoWalk>;
            })}</div>
          </div>
        ))}
      </div>
      <StageRest>{p.children}</StageRest>
    </section>
  );
}

// ---------- a day round the clock ----------
const BOX = 340, MID = BOX / 2, IN = 92, OUT = 142, WET = 149, KNOB = 157;
const DAY = Array.from({ length: 24 }, (_, h) => h);
const angle = (h: number) => 90 - (h + 0.5) * 15;
/** where a part of the ring is, for what is laid over it */
const place = (r: number, h: number): CSSProperties => { const [x, y] = spot(MID, MID, r, angle(h)).split(' '); return { left: `${(+x! / BOX) * 100}%`, top: `${(+y! / BOX) * 100}%` }; };

function HourPlot({ bars, top, sel, read, nowIdx, say }: HourPlotProps) {
  const { t, lang } = useApp();
  const on = read ?? (nowIdx >= 0 ? nowIdx : null), b = on == null ? null : bars[on]!, first = bars[0]?.h ?? 0;
  return (
    <>
      <svg className="di-ring" viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden="true">
        {DAY.map((h) => {
          const x = bars[h - first], m = x?.m;
          return <path key={h} d={wedge(MID, IN, m == null ? IN + 5 : IN + Math.max(3, ((OUT - IN) * m) / top), h)} className={`lvx v${m == null ? 0 : x!.level}${m == null ? ' none' : x!.past ? ' past' : ''}${x?.est ? ' est' : ''}${h - first === sel ? ' sel' : ''}`} />;
        })}
        {bars.map((x) => (x.wx ? <path key={x.h} d={arcPath(MID, MID, WET, 90 - x.h * 15, 90 - (x.h + 1) * 15)} className={`di-wet ${x.wx}`} /> : null))}
        {/* midnight and noon, unless the knob is there: the middle says its hour */}
        {b?.h === 23 || b?.h === 0 ? null : <text x={MID} y={23} className="di-hr">{hourLabel(0, lang)}</text>}{b?.h === 11 || b?.h === 12 ? null : <text x={MID} y={BOX - 11} className="di-hr">{hourLabel(12, lang)}</text>}
        {b ? <path d={`M${spot(MID, MID, IN - 9, angle(b.h))}L${spot(MID, MID, KNOB, angle(b.h))}`} className="di-hand" /> : null}
      </svg>
      {bars.map((x, i) => (x.wx && bars[i - 1]?.wx !== x.wx && i !== on ? <span key={x.h} className={`di-cloud ${x.wx}`} aria-hidden="true" style={place(KNOB + 3, x.h)}><WxIcon kind={x.wx} /></span> : null))}
      {b ? <span className="di-knob" aria-hidden="true" style={place(KNOB, b.h)} /> : null}
      {b ? (
        <div className="di-mid" aria-hidden="true">
          <b>{on === nowIdx ? t.nowTag : hourLabel(b.h, lang)}</b>
          <p className={b.m != null && say(b.m).length > 7 ? 'long' : undefined}>{b.m == null ? '–' : <Big say={say(b.m)} about={!!b.say} />}</p>
          {b.m == null ? <span>{t.noData}</span> : <>{b.level && !b.past ? <span>{t.level[b.level]}</span> : null}{b.say ? <span className="muted">{b.say}</span> : null}</>}
        </div>
      ) : null}
    </>
  );
}
/** "29 min" with the number large and the rest small; words without a number ("no queue") stay as they are */
function Big({ say, about }: { say: string; about: boolean }) {
  const n = /[\d.]+/.exec(say);
  return n ? <>{about ? '~' : ''}{say.slice(0, n.index) ? <small>{say.slice(0, n.index)}</small> : null}{n[0]}<small>{say.slice(n.index + n[0].length)}</small></> : <small>{say}</small>;
}
function WeekPlot({ name, levels, sel }: WeekPlotProps) {
  return (
    <>
      <svg className="di-ring" viewBox="0 0 100 100" aria-hidden="true">
        {levels.map((l, h) => <path key={h} d={wedge(50, 30, 48, h)} className={`lvx v${l}${l ? '' : ' none'}`} />)}
        {sel == null ? null : <><path d={wedge(50, 30, 48, sel)} className="sel" /><path d={`M${spot(50, 50, 26, angle(sel))}L${spot(50, 50, 49, angle(sel))}`} className="di-hand" /></>}
      </svg>
      <b>{name}</b>
    </>
  );
}

// ---------- a trip: each part on the ring of its hour ----------
function Steps({ steps, clock }: StepsProps) {
  const { t } = useApp();
  return (
    <ol className="lk-steps">
      {steps.map((s, i) => {
        const [from, to] = minuteArc(s.at, Math.max(1.5, s.min));
        return (
          <li key={i}>
            <svg className="di-hour" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="16" /><path d={arcPath(21, 21, 16, from, to)} /></svg>
            <div><b>{s.title}{s.chip}</b><span><time dateTime={new Date(s.at).toISOString()}>{clock(s.at)}</time>{s.sub ? <> · {s.sub}</> : null}</span></div>
            {s.min >= 1 ? <strong className="lk-min">{Math.round(s.min)} <small>{t.min}</small></strong> : null}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- Cameras: one round picture, the last hour on the ring round it ----------
const RIM = 152;
function Cam({ name, about, frames, live, open, onOpen }: CamProps) {
  const { t, lang } = useApp();
  // the picture turned back to, by its own address: new pictures come in while it is looked at. null: now
  const [back, setBack] = useState<string | null>(null), [bad, setBad] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), drag = useRef<number | null>(null), warm = useRef(false);
  const last = frames.length - 1, i = back == null ? last : Math.max(0, frames.findIndex((f) => f.image === back)), f = frames[i];
  const turns = ringTurns(frames.map((x) => x.at)), turn = turns[i] ?? 360, past = i < last;
  const go = (k: number) => setBack(k >= last ? null : frames[k]!.image);
  // the hour's pictures are fetched on the first touch of the ring, not before
  const ready = () => { if (!warm.current) { warm.current = true; frames.forEach((x) => { new Image().src = x.image; }); } };
  const at = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return turnAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height); };
  const move = (e: PointerEvent) => { if (drag.current == null) return; drag.current = ringPull(drag.current, at(e)); const k = ringAt(turns, drag.current); if (k !== i) go(k); };
  const [x, y] = spot(165, 165, RIM, 90 - turn).split(' '), knob: CSSProperties = { left: `${(+x! / 330) * 100}%`, top: `${(+y! / 330) * 100}%` };
  const when = f?.at ? fmtTime(f.at, lang) : null;
  return (
    <figure className="cam-own">
      <div className="di-look" ref={box}>
        <svg viewBox="0 0 330 330" aria-hidden="true">
          <circle cx="165" cy="165" r={RIM} className="di-rim" />
          {last > 0 ? <path d={arcPath(165, 165, RIM, 90, 90 - Math.min(359.9, turn))} className="di-turn" /> : null}
          {last > 0 ? <circle cx="165" cy="165" r={RIM} className="di-grip" onClick={(e) => { ready(); go(ringPick(turns, at(e))); }} /> : null}
        </svg>
        <button type="button" className="cam-open" onClick={onOpen} aria-label={open}>
          {/* the live picture stays loaded under an older one, so coming back to now is at once */}
          {live}
          {past ? bad === f!.image ? <span className="di-old cam-ph">{t.noData}</span> : <img {...FRAME_SIZE} className="di-old" src={f!.image} alt="" referrerPolicy="no-referrer" onError={() => setBad(f!.image)} /> : null}
        </button>
        {last > 0 ? (
          <>
            {/* the same ring for keys and screen readers */}
            <input type="range" className="di-range" min={0} max={last} value={i} aria-label={t.replay} aria-valuetext={`${past ? '' : `${t.camLive}, `}${when ?? ''}`} onFocus={ready} onChange={(e) => go(Number(e.target.value))} />
            <span className="di-knob" aria-hidden="true" style={knob}
              onPointerDown={(e) => { ready(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = ringPull(turn, at(e)); }} onPointerMove={move}
              onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
          </>
        ) : null}
      </div>
      <figcaption><strong>{name}</strong><span>{about}{when ? <> · <time dateTime={f!.at}>{when}</time></> : null}</span><span className="muted small">{last > 0 ? TURN[lang] : t.replayNone}</span></figcaption>
    </figure>
  );
}

const dial: Pieces = {
  Stage, Steps, Cam,
  HourPlot: Object.assign(HourPlot, { at: clockBar }),
  WeekPlot: Object.assign(WeekPlot, {
    // the middle of a small clock means that day's slowest hour
    at: (x: number, w: number, levels: WeekPlotProps['levels'], mins: WeekPlotProps['mins'], y: number, h: number) => hourAt(x, y, w, h) ?? slowHour(levels, mins, [0, 24]),
    note: (lang: keyof typeof CLOCKS) => CLOCKS[lang],
  }),
};
export default dial;
