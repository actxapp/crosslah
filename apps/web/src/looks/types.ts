// The pieces a look may draw in its own way (v2.0.0; the camera v2.0.1). Each gets today's ready-made values: a look never works out a time.
// A piece a look leaves out is Classic's.
import type { ComponentType, ReactNode } from 'react';
import type { Crossing, Mode } from '../lib/types';
import type { Lang } from '../lib/i18n';
import type { Level } from '../lib/levels';
import type { Answer } from '../views/Home';
import type { HourBar } from '../views/HourChart';

export type Answers = Record<Crossing, Record<Mode, Answer>>;
/** Top of Now: both crossings by every way of travelling. `children`: the other way */
export type StageProps = { answers: Answers; sel: { c: Crossing; m: Mode }; onPick: (c: Crossing, m: Mode) => void; saves?: { c: Crossing; min: number } | null; children?: ReactNode };
/** The drawing inside the hour chart; the reading, the keys and the screen-reader text stay in HourChart. `top`: the scale's end */
/** read: the bar whose time is read out, picked or not */
export type HourPlotProps = { bars: HourBar[]; top: number; sel: number | null; read: number | null; nowIdx: number; say: (m: number) => string };
/** One day of the week chart, 24 hours from midnight. The cells' box must span the row's full width: taps are measured on it */
/** top: the slowest hour of the whole week, so every row is drawn to one scale */
export type WeekPlotProps = { name: string; top: number; levels: Level[]; mins: (number | null)[]; sel: number | null };
/** side: which side of the water it is on ('sea': the crossing itself). chip: the bus or train numbers, ready drawn */
export type TripStep = { k: string; cls: string; side: 'sg' | 'sea' | 'jb'; at: number; min: number; title: ReactNode; sub?: ReactNode; chip?: ReactNode };
export type StepsProps = { steps: TripStep[]; clock: (at: number) => string };

/** The camera to check first at the Causeway. live: the picture of now, which keeps itself fresh. frames: the last hour, oldest
 *  first, the newest last. onOpen: the large view */
export type CamProps = { name: string; about: string; frames: { image: string; at: string }[]; live: ReactNode; open: string; onOpen: () => void };

export interface Pieces {
  Stage?: ComponentType<StageProps>;
  HourPlot?: ComponentType<HourPlotProps> & { /** which bar a tap at (x, y) of a w × h box means; without it, by left to right */ at?: (x: number, y: number, w: number, h: number, n: number) => number | null };
  WeekPlot?: ComponentType<WeekPlotProps> & {
    /** the hour a tap at (x, y) of a day's own box means; without it, 24 hours from left to right */
    at?: (x: number, width: number, levels: Level[], mins: (number | null)[], y: number, height: number) => number;
    /** the hours written under the columns, evenly spread ([]: none); without it 0, 6, 12 and 18 */
    axis?: number[];
    /** how to read it, in place of the hours under it */
    note?: (lang: Lang) => string;
  };
  Steps?: ComponentType<StepsProps>;
  Cam?: ComponentType<CamProps>;
  /** page headings as sentences (Answer only) */
  titles?: (lang: Lang) => Record<'cams' | 'set' | 'alerts' | 'how', string>;
}
