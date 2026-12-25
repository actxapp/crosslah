// v1.6.8: "My crossing, live", the picture of a crossing still under way: where crosslah! last saw you and when, the
// minutes so far, and (when there is an estimate) about how long is left. Made on the phone from what the "Timing your
// crossing" strip already shows; nothing is sent.
import type { Dict, Lang } from '../i18n';
import { CROSSING_WORDS } from '../i18n-crossing';
import { liveLine } from '../crossing';
import { STORY_WORDS, storyFileName } from '../storycard';
import type { FestId } from '../festive';
import type { LiveTrip } from '../../tracker/trip';
import type { LookId } from './looks';
import { SAFE_BOTTOM as B, SAFE_TOP as T, W, dot, fit, shape, toPng, wrap, type Ctx } from './paint';
import { bigMinutes, footer, frame, skin } from './trip-skin';

export interface LiveStop { name: string; state: 'done' | 'here' | 'next' | 'skip'; note: string }
export interface LiveModel {
  title: string; trip: string; mins: number; soFarRest: string; stops: LiveStop[]; foot: string;
  tag: string; tagShort: string; greet: Record<FestId, string>; file: string;
}

const STOPS = ['dep', 'bridge', 'arr'] as const;

/** Minutes of the parts still ahead: after the first checkpoint the bridge and the second checkpoint; on the bridge,
 *  the second checkpoint; in it, nothing is said. */
export function aheadMin(kind: LiveTrip['kind'], parts: { bridge: number; second: number } | null): number | null {
  if (!parts || kind === 'arr') return null;
  return Math.max(1, Math.round(kind === 'dep' ? parts.bridge + parts.second : parts.second));
}

export function liveModel(live: LiveTrip, t: Dict, lang: Lang, now: number, ahead: number | null): LiveModel {
  const cw = CROSSING_WORDS[lang], sw = STORY_WORDS[lang];
  const l = liveLine(live, t, lang, Math.max(now, live.at));
  const at = STOPS.indexOf(live.kind);
  const since = liveLine({ ...live, at: live.start }, t, lang, now).time;
  const stops = STOPS.map((k, i): LiveStop => {
    const name = liveLine({ ...live, kind: k }, t, lang, now).place;
    if (i === 0 && live.from === 'bridge') return { name, state: 'skip', note: t.notSeen };
    if (i === at) return { name, state: 'here', note: cw.liveSeen(l.time) };
    if (i < at) return { name, state: 'done', note: i === 0 ? cw.liveSince(since) : '' };
    return { name, state: 'next', note: i === STOPS.length - 1 && ahead != null ? cw.liveAhead(ahead) : '' };
  });
  return {
    title: cw.liveTitle, trip: cw.liveTrip(t[live.crossing], live.dir), mins: l.min, soFarRest: cw.liveSoFarRest, stops,
    foot: cw.liveFoot, tag: sw.storyAsk, tagShort: sw.tagShort, greet: sw.greet, file: storyFileName(live.at),
  };
}

export function drawLive(ctx: Ctx, m: LiveModel, look: LookId, fest: FestId | null): void {
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.shadowBlur = 0;
  const sk = skin(ctx, look, fest), x = sk.x, w = W - 2 * x;
  frame(ctx, look, T - 24, B - 196);
  let y = T;
  if (look === 'festive') { ctx.fillStyle = sk.accent; fit(ctx, m.greet[fest ?? 'christmas'], x, y + 48, w, 800, 44); y += 64; }
  shape(ctx, dot(x + 14, y + 30, 14), { fill: '#e5484d' });
  ctx.fillStyle = sk.accent; fit(ctx, m.title, x + 44, y + 44, w - 44, 800, 40);
  ctx.fillStyle = sk.ink; fit(ctx, m.trip, x, y + 128, w, 800, 64);
  const px = look === 'big' ? 280 : 200, base = y + 128 + 36 + px * 0.75;
  const nw = bigMinutes(ctx, look, sk, m.mins, x, base, px);
  ctx.fillStyle = sk.ink; fit(ctx, m.soFarRest, x + nw + 20, base, w - nw - 20, 800, 52);
  // the three stops on a line: done, here (where you were last seen), next
  let sy = base + 96;
  const rowH = 150;
  m.stops.forEach((s, i) => {
    const cx = x + 22, cy = sy + 8;
    if (i < m.stops.length - 1) { ctx.fillStyle = sk.track; ctx.fillRect(cx - 4, cy, 8, rowH); }
    const on = s.state === 'done' || s.state === 'here';
    shape(ctx, dot(cx, cy, s.state === 'here' ? 22 : 16), on ? { fill: sk.accent } : { fill: 'transparent', stroke: sk.sub, width: 5 });
    if (s.state === 'here') shape(ctx, dot(cx, cy, 34), { stroke: sk.accent, width: 4 });
    ctx.textAlign = 'left'; ctx.fillStyle = s.state === 'skip' ? sk.sub : sk.ink;
    fit(ctx, s.name, x + 72, sy + 24, w - 72, 800, 44);
    if (s.note) { ctx.fillStyle = sk.sub; fit(ctx, s.note, x + 72, sy + 74, w - 72, 500, 36); }
    sy += rowH;
  });
  ctx.fillStyle = sk.sub; wrap(ctx, m.foot, x, B - 262, w, 46, 500, 36);
  footer(ctx, look, fest, sk, m.tag, m.tagShort);
}

export const livePng = (m: LiveModel, look: LookId, fest: FestId | null): Promise<Blob> => toPng((ctx) => drawLive(ctx, m, look, fest));
