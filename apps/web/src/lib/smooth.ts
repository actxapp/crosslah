// The shown driving estimate eases towards each new one instead of jumping when a reading comes or goes.
// Kept in memory for this page only (never saved), so nothing worked out from TomTom is stored.
import { levelOf, rangeOf, type DriveEstimate } from './drive';

/** seen: when each live source was first seen (−∞ for those already there when the trip was first shown) */
type Kept = { at: number; road: number; sg: number; bridge: number; jb: number; seen: Record<string, number>; tag?: string };
const kept = new Map<string, Kept>();
const HALF_MIN = 2, FAST_HALF_MIN = 1, RESTART_MS = 15 * 60_000, FAST_FOR_MS = 10 * 60_000;
/** official LTA readings with trust 4: for 10 minutes after one arrives, a rise shows twice as fast */
const STRONG = ['road', 'jam'];

export function resetSmoothing() { kept.clear(); }

const live = (p: Kept | undefined, now: number): p is Kept => !!p && now >= p.at && now - p.at < RESTART_MS;

/** Whether an estimate from this snapshot may be kept to ease from: not the copy saved on an earlier visit, which held
 *  the board on the old number for minutes after the live one was in (v1.7.0). */
export const easable = (s: { generated_at?: string } | null | undefined, now: number) => now - Date.parse(s?.generated_at ?? '') < RESTART_MS;

/** `key`: one trip as one visitor sees it. `pick`: the card the visitor picked (`tag` = its crossing), which starts
 *  from the board's number under `from` whenever the pick changes, so TomTom arriving or expiring eases in, never jumps. */
export function smoothEstimate(key: string, target: DriveEstimate, now: number, pick?: { from: string; tag: string }): DriveEstimate {
  const t = { road: target.road, ...target.stages };
  const own = kept.get(key);
  const prev = pick && !(live(own, now) && own.tag === pick.tag) ? kept.get(pick.from) : own;
  let s = t;
  const cont = live(prev, now);
  const seen: Record<string, number> = {};
  for (const k of target.live) seen[k] = cont ? prev!.seen[k] ?? now : -Infinity;
  if (cont) {
    const p = prev!;
    const dt = (now - p.at) / 60_000;
    const rising = t.road + t.sg + t.bridge + t.jb > p.road + p.sg + p.bridge + p.jb;
    const fast = rising && STRONG.some((k) => now - (seen[k] ?? -Infinity) < FAST_FOR_MS);
    const k = 1 - 0.5 ** (dt / (fast ? FAST_HALF_MIN : HALF_MIN));
    const ease = (a: number, b: number) => (Math.abs(b - a) < 1 ? b : a + (b - a) * k);
    s = { road: ease(p.road, t.road), sg: ease(p.sg, t.sg), bridge: ease(p.bridge, t.bridge), jb: ease(p.jb, t.jb) };
  }
  // easing compounds over time, so many renders in one minute move the number no more than one would
  kept.set(key, { at: now, ...s, seen, tag: pick?.tag });
  if (s === t) return target;
  const checkpoints = s.sg + s.bridge + s.jb, total = s.road + checkpoints;
  const quiet = (target.road + target.checkpoints) / target.ratio;
  const ratio = total / quiet;
  const [lo, hi] = rangeOf(total, target.conf, target.apart);
  return { ...target, road: s.road, checkpoints, stages: { sg: s.sg, bridge: s.bridge, jb: s.jb }, lo, hi, ratio, level: levelOf(ratio) };
}

/** Which eased number a drive estimate uses. The shared one (logo gauge, plan, the other way) stays on LTA data, the
 *  same for everyone. This visitor's own board cells (car and motorbike, TomTom blended in while fresh) keep their
 *  own, starting from the shared number, so TomTom arriving or expiring eases in and out instead of jumping. */
export function driveKeys(c: string, dir: string, mode: string, mine: boolean): { key: string; pick?: { from: string; tag: string } } {
  const lta = `${c}|${dir}|${mode}|lta`;
  return mine ? { key: `${c}|${dir}|${mode}|mine`, pick: { from: lta, tag: 'mine' } } : { key: lta };
}
