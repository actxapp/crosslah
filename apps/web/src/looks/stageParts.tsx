// What every look's top of Now is made of (v2.0.0). A look decides where things go and how they are drawn; which buttons there
// are, what they say aloud, each part's time and its level come from here, so the seven looks can't tell different stories.
import type { ReactNode } from 'react';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { isSlow, type Level } from '../lib/levels';
import { roadToLevel } from '../lib/partlevel';
import { roadPartsFor } from '../lib/roads';
import { useApp } from '../lib/store';
import { gapHolds, timeText } from '../lib/timetext';
import type { Crossing, Mode, RoadLevel } from '../lib/types';
import { busesOnBridge } from '../views/Advisories';
import type { Answer } from '../views/Home';
import { useRoadNow } from '../views/RoadParts';
import type { StageProps } from './types';

export const CROSSINGS: Crossing[] = ['causeway', 'second_link'];
export const MODES: Mode[] = ['car', 'moto', 'bus', 'walk'];
export const modeLabels = (t: ReturnType<typeof useApp>['t']): Record<Mode, string> => ({ car: t.modeCar, moto: t.modeMoto, bus: t.modeBus, walk: t.modeWalk });

/** there is no way to walk over the Second Link */
export const canGo = (c: Crossing, m: Mode) => m !== 'walk' || c === 'causeway';

const MODE_ICON: Record<Mode, ReactNode> = {
  car: <><path d="M4 16v-3.2l1.9-4.9A2 2 0 0 1 7.8 6.6h8.4a2 2 0 0 1 1.9 1.3L20 12.8V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" /><path d="M4.4 12.4h15.2M6.5 17v1.8M17.5 17v1.8M7.4 14.7h1.4M15.2 14.7h1.4" /></>,
  moto: <><circle cx="5.5" cy="16" r="3" /><circle cx="18.5" cy="16" r="3" /><path d="M5.5 16l3.6-5.2h5.2l4.2 5.2M14.3 10.8 12.8 7h-2.3M8.6 16h5.2l2-3.4M7 9.6h3" /></>,
  bus: <><rect x="5" y="4" width="14" height="13.5" rx="2.4" /><path d="M5 11.5h14M8 17.5V20M16 17.5V20M8.2 14.6h.9M14.9 14.6h.9M9.6 6.4h4.8" /></>,
  walk: <><circle cx="13" cy="4.6" r="1.7" /><path d="M12.6 8.4 9 10.6l-.8 3M12.6 8.4l-1 5 3 2.6.8 4.2M11.6 13.4l-1 3.2-2.4 3.6M12.8 9l2 2.4 2.6.8" /></>,
};
export const ModeIco = ({ m }: { m: Mode }) => <svg className="ico mode-ico" viewBox="0 0 24 24" aria-hidden="true">{MODE_ICON[m]}</svg>;

/** A time as the looks draw it: the plus of "114+" smaller and raised. */
export const Time = ({ a }: { a: { m: number | null; open?: boolean } }) => <>{a.m ?? '–'}{a.m != null && a.open ? <sup className="plus">+</sup> : null}</>;

/** One of the eight times: a button that picks it, or the "no walkway" mark. `children` draws the time; read out the same everywhere. */
export function TimeButton({ c, m, a, on, onPick, className, children }: { c: Crossing; m: Mode; a: Answer; on: boolean; onPick: (c: Crossing, m: Mode) => void; className: string; children: ReactNode }) {
  const { t } = useApp();
  const name = `${t[c]}, ${modeLabels(t)[m]}`;
  return (
    <button type="button" className={className} aria-pressed={on} onClick={() => onPick(c, m)}
      aria-label={`${name}: ${a.m != null && a.open ? t.orMore(a.m) : `${a.m ?? '–'} ${t.min}`}${a.m != null && a.level ? `, ${t.level[a.level]}` : ''}`}>{children}</button>
  );
}
export function NoWalk({ className, children = '–' }: { className: string; children?: ReactNode }) {
  const { t } = useApp();
  return <span className={className} title={t.walkCausewayOnly} aria-label={`${t.second_link}, ${t.modeWalk}: ${t.walkCausewayOnly}`}>{children}</span>;
}

/** Which way to go, in one line: the time saved (from the published data, as under Classic's board), "about the same" when it is,
 *  else the picked time. Never a saving the times on screen do not show, nor "the same" when one may be more. */
export function Headline({ p, className }: { p: StageProps; className: string }) {
  const { t, lang } = useApp();
  const w = LOOK_WORDS[lang], { c, m } = p.sel, { m: a, open: ao } = p.answers.causeway[m], { m: b, open: bo } = p.answers.second_link[m];
  const say = p.saves ? w.saves(t[p.saves.c], p.saves.min) : m !== 'walk' && a != null && b != null && Math.abs(a - b) <= SAME_MIN && gapHolds({ m: a, open: ao }, { m: b, open: bo }, SAME_MIN) ? w.same : `${t[c]}: ${timeText(p.answers[c][m])} ${t.min}`;
  return <p className={className}>{say}</p>;
}
const SAME_MIN = 3;

/** Under the times, in every look: the RTS Link, the other way (`children`) and what the times measure. */
export function StageRest({ children }: { children?: ReactNode }) {
  const { t } = useApp();
  return (
    <>
      <div className="board-row rts" aria-label={`${t.rts}: ${t.rtsSoonShort}`}>
        <p><strong>{t.rts}</strong> · {t.soon}</p>
        <span className="rts-soon">{t.rtsRoute}</span>
      </div>
      {children}
      <p className="board-note">{t.boardNote}</p>
    </>
  );
}

export type StagePart = {
  k: 'to' | 'first' | 'bridge' | 'second' | 'onward'; label: string; m: number;
  /** Classic's own classes, slow part included */
  cls: string;
  /** the map's word for this stretch; undefined where the maps say nothing (the booths, never shown: owner, 27 Dec 2026) */
  road?: RoadLevel | null;
  /** how jammed this part is, 0 when not known, and the word that goes with its colour */
  level: Level; word: string | null;
};
/** Where the time goes, in travel order. null: no time to split. */
export function useStageParts(a: Answer, mode: Mode) {
  const bus = mode === 'bus', walk = mode === 'walk';
  const { t, direction, stops, now } = useApp();
  // v1.6.7: the road readings, merged into the bar (null when none is fresh); v1.6.8: a bus gets the bridge only
  const road = useRoadNow(a.c), p = a.parts;
  if (!p) return null;
  const buses = a.c === 'causeway' && !walk ? busesOnBridge(stops, direction, now).length : 0;
  const out = direction === 'sg_to_jb';
  // the bottleneck when we know it (car), else both checkpoints once the trip is busy
  const first = out ? 'sg' : 'jb', second = out ? 'jb' : 'sg';
  const slowAt = (k: string) => (a.slowest !== undefined ? a.slowest === k : isSlow(a.level) && (k === first || k === second));
  const all: Pick<StagePart, 'k' | 'cls' | 'label' | 'm'>[] = [
    { k: 'to', cls: `road${slowAt('road') ? ' slow' : ''}`, label: bus ? t.stBusTo : t.stRoad, m: p.to },
    { k: 'first', cls: `ckpt${slowAt(first) ? ' slow' : ''}`, label: out ? t.stSgCiq : t.stJbCiq, m: p.first },
    { k: 'bridge', cls: `bridge${slowAt('bridge') ? ' slow' : ''}`, label: walk ? t.stWalk : t.stageBridge, m: p.bridge },
    { k: 'second', cls: `ckpt${slowAt(second) ? ' slow' : ''}`, label: out ? t.stJbCiq : t.stSgCiq, m: p.second },
    { k: 'onward', cls: 'onward', label: t.stOnward, m: p.onward },
  ];
  // the road line and word under a piece, by the piece's key (never by position): the road, the bridge, and the road into the
  // second checkpoint. The booths have none (owner, 27 Dec 2026): on the maps they are nearly always red; onward has no map part
  const rd = road?.read, on = (k: string) => (k === 'to' ? 1 : k === 'bridge' ? 3 : k === 'second' ? 4 : null);
  const parts: StagePart[] = all.filter((x) => (x.k !== 'onward' && x.k !== 'to') || x.m >= 1).map((x) => {
    const n = on(x.k), r = rd && n && roadPartsFor(mode).includes(n) ? rd[n] : undefined;
    // the second checkpoint's reading is about the road into it, not the checkpoint: it has its own word, and no say in the colour
    const mapped = x.k !== 'second' && r != null, level: Level = mapped ? roadToLevel(r) : x.k === 'onward' ? 0 : a.lv?.[x.k] ?? 0;
    return { ...x, road: r, level, word: mapped ? t.roadLvl[r]! : level ? t.level[level] : null };
  });
  return { parts, road, buses, from: out ? t.stageSg : t.stageJb, to: out ? t.stageJb : t.stageSg };
}
