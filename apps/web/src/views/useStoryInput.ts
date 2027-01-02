// What today's-times pictures show: the board as twelve answers from the published data (direction × crossing × mode, no
// live TomTom reading, not this visitor's own board) and the logo gauge. Moved out of the old StoryShare (v1.6.8): the share button and the
// sheet both draw from it.
import { useApp } from '../lib/store';
import type { Crossing, Direction } from '../lib/types';
import { liveNow, overall } from '../lib/gauge';
import { useAnswer, useDriveEstimate, type Answer } from './Home';
import type { StoryCell, StoryInput } from '../lib/storycard';

const cell = (a: Answer): StoryCell => (a.m == null ? null : { m: a.m, lo: a.lo, hi: a.hi, level: a.level, open: a.open });

/** The picture's input, and a key that changes whenever anything on it would. */
export function useStoryInput(): { input: Omit<StoryInput, 'lang'>; key: string } {
  const { snapshot, now, dataDown } = useApp();
  // fixed order, twelve calls
  const a = (c: Crossing, m: 'car' | 'moto' | 'bus', d: Direction) => useAnswer(c, m, null, false, d);
  const sc = { car: a('causeway', 'car', 'sg_to_jb'), moto: a('causeway', 'moto', 'sg_to_jb'), bus: a('causeway', 'bus', 'sg_to_jb') };
  const ss = { car: a('second_link', 'car', 'sg_to_jb'), moto: a('second_link', 'moto', 'sg_to_jb'), bus: a('second_link', 'bus', 'sg_to_jb') };
  const jc = { car: a('causeway', 'car', 'jb_to_sg'), moto: a('causeway', 'moto', 'jb_to_sg'), bus: a('causeway', 'bus', 'jb_to_sg') };
  const js = { car: a('second_link', 'car', 'jb_to_sg'), moto: a('second_link', 'moto', 'jb_to_sg'), bus: a('second_link', 'bus', 'jb_to_sg') };
  // the logo gauge, as in Brand.tsx
  const g = [
    useDriveEstimate('causeway', 'car', 'sg_to_jb'), useDriveEstimate('causeway', 'car', 'jb_to_sg'),
    useDriveEstimate('second_link', 'car', 'sg_to_jb'), useDriveEstimate('second_link', 'car', 'jb_to_sg'),
  ];
  const live = liveNow(snapshot?.generated_at, now, dataDown);
  const gauge = live ? overall(g.map((e) => (e.ready ? e.ratio : null))) : null;
  const minute = Math.floor(now / 60_000);
  const cells: StoryInput['cells'] = {
    sg_to_jb: { causeway: { car: cell(sc.car), moto: cell(sc.moto), bus: cell(sc.bus) }, second_link: { car: cell(ss.car), moto: cell(ss.moto), bus: cell(ss.bus) } },
    jb_to_sg: { causeway: { car: cell(jc.car), moto: cell(jc.moto), bus: cell(jc.bus) }, second_link: { car: cell(js.car), moto: cell(js.moto), bus: cell(js.bus) } },
  };
  return { input: { now: minute * 60_000, gauge, cells }, key: JSON.stringify([minute, gauge, cells]) };
}

/** Save a file to the phone (a download where there is no share sheet). */
export function saveFile(f: File) {
  const u = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = u; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10_000);
}
