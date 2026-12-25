// Your own crossing as a share picture (1080 × 1920), in the looks of lib/story/trip-skin.ts. Only that trip's own
// numbers: no board data, no TomTom. v1.6.8: inside Instagram's safe area, text at least 36 px.
import type { Dict, Lang } from './i18n';
import { crossingRows, type CrossingRow, tripWhen } from './crossing';
import { CROSSING_WORDS } from './i18n-crossing';
import { STORY_WORDS, storyFileName } from './storycard';
import type { FestId } from './festive';
import type { LookId } from './story/looks';
import { SAFE_BOTTOM as B, SAFE_TOP as T, W, box, fit, font, toPng, wrap, type Ctx } from './story/paint';
import { bigMinutes, footer, frame, skin } from './story/trip-skin';
import type { Trip } from '../tracker/trip';

export interface TripCardModel {
  title: string; when: string; crossing: string; rows: CrossingRow[]; total: number; estimated: boolean; minWord: string;
  about: (n: number, min: string) => string; ask: string; tagShort: string; greet: Record<FestId, string>; file: string;
}

export function tripModel(trip: Trip, lang: Lang, t: Dict): TripCardModel {
  const w = tripWhen(trip, lang), cw = CROSSING_WORDS[lang], sw = STORY_WORDS[lang];
  return {
    title: trip.from === 'bridge'
      ? (trip.estimated ? cw.tripTitleBridgeAbout : cw.tripTitleBridge)(t[trip.crossing], trip.total)
      : (trip.estimated ? cw.tripTitleAbout : cw.tripTitle)(t[trip.dir], trip.total),
    when: `${w.day}, ${w.from}`,
    crossing: trip.from === 'bridge' ? `${t[trip.dir]} · ${cw.fromBridge(t[trip.crossing])}` : t[trip.crossing],
    rows: crossingRows(trip, t, cw),
    total: trip.total, estimated: !!trip.estimated,
    minWord: t.min,
    about: cw.about,
    ask: sw.storyAsk, tagShort: sw.tagShort, greet: sw.greet,
    file: storyFileName(trip.end),
  };
}

export function drawTrip(ctx: Ctx, m: TripCardModel, look: LookId, fest: FestId | null): void {
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.shadowBlur = 0;
  const sk = skin(ctx, look, fest), x = sk.x, w = W - 2 * x;
  frame(ctx, look, T - 24, B - 196);
  let y = T;
  if (look === 'festive') { ctx.fillStyle = sk.accent; fit(ctx, m.greet[fest ?? 'christmas'], x, y + 48, w, 800, 44); y += 64; }
  ctx.fillStyle = sk.sub; fit(ctx, m.when, x, y + 44, w, 600, 36);
  const hero = look === 'big' || look === 'flap';
  let rowH = 130;
  if (hero) {
    const base = y + 44 + 24 + 200;
    if (m.estimated) { ctx.fillStyle = sk.sub; fit(ctx, m.about(m.total, m.minWord).split(String(m.total))[0]!.trim() || '~', x, y + 104, w, 600, 36); }
    const nw = bigMinutes(ctx, look, sk, m.total, x, base + (m.estimated ? 20 : 0), 260);
    ctx.fillStyle = sk.ink; fit(ctx, m.minWord, x + nw + 20, base + (m.estimated ? 20 : 0), w - nw - 20, 800, 64);
    y = base + 40;
    ctx.fillStyle = sk.ink; const n = wrap(ctx, m.title, x, y + 44, w, 50, 600, 40);
    y += 44 + (n - 1) * 50;
    rowH = 116;
  } else {
    ctx.fillStyle = look === 'classic' ? sk.ink : sk.accent;
    const n = wrap(ctx, m.title, x, y + 140, w, 84, 800, 72);
    y += 140 + (n - 1) * 84;
  }
  ctx.fillStyle = sk.sub; fit(ctx, m.crossing, x, y + 60, w, 500, 36);
  // the stages, each with a bar the length of its share of the trip
  const top = y + 92, inX = x + (sk.panel ? 36 : 0), inW = w - (sk.panel ? 72 : 0);
  const total = Math.max(1, m.rows.reduce((a, r) => a + r.min, 0));
  if (sk.panel) box(ctx, x, top, w, 32 + m.rows.length * rowH, 40, sk.panel);
  let ty = top + (sk.panel ? 24 : 0);
  for (const r of m.rows) {
    const mins = r.est ? m.about(r.min, m.minWord) : `${r.min} ${m.minWord}`, cap = r.est ? 400 : 260;
    ctx.font = font(800, 44);
    const mw = Math.min(cap, ctx.measureText(mins).width);
    ctx.textAlign = 'left'; ctx.fillStyle = sk.ink; fit(ctx, r.label, inX, ty + 54, inW - mw - 24, 600, 36);
    ctx.textAlign = 'right'; fit(ctx, mins, inX + inW, ty + 56, cap, 800, 44);
    ctx.textAlign = 'left';
    box(ctx, inX, ty + 78, inW, 20, 10, sk.track);
    const bw = Math.max(20, (inW * r.min) / total);
    if (r.est) { // worked out, not seen: an outline, not a solid bar
      ctx.strokeStyle = sk.accent; ctx.lineWidth = 4; ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.roundRect(inX + 2, ty + 80, bw - 4, 16, 8); ctx.stroke(); ctx.setLineDash([]);
    } else box(ctx, inX, ty + 78, bw, 20, 10, r.kind === 'between' ? sk.sub : sk.accent);
    ty += rowH;
  }
  footer(ctx, look, fest, sk, m.ask, m.tagShort);
}

export const tripPng = (m: TripCardModel, look: LookId, fest: FestId | null): Promise<Blob> => toPng((ctx) => drawTrip(ctx, m, look, fest));
