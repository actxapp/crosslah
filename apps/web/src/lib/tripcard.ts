// Your own crossing as a story card (1080 × 1920), in the look of the board's story card (lib/storycard.ts).
// Only that trip's own numbers: no board data, no TomTom. The logo's needle rests (it is not a reading here).
import type { Dict, Lang } from './i18n';
import { crossingRows, type CrossingRow, tripWhen } from './crossing';
import { CROSSING_WORDS } from './i18n-crossing';
import {
  STORY_FONTS, STORY_H, STORY_PAD, STORY_W, STORY_WORDS, drawAddress, drawBrand, storyFileName, storyFit, storyFont, storyPalette, storyWrap,
  type StoryTheme,
} from './storycard';
import type { Trip } from '../tracker/trip';

export interface TripCardModel { title: string; when: string; crossing: string; rows: CrossingRow[]; minWord: string; about: (n: number, min: string) => string; ask: string; file: string }

export function tripModel(trip: Trip, lang: Lang, t: Dict): TripCardModel {
  const w = tripWhen(trip, lang), cw = CROSSING_WORDS[lang];
  return {
    title: trip.from === 'bridge'
      ? (trip.estimated ? cw.tripTitleBridgeAbout : cw.tripTitleBridge)(t[trip.crossing], trip.total)
      : (trip.estimated ? cw.tripTitleAbout : cw.tripTitle)(t[trip.dir], trip.total),
    when: `${w.day}, ${w.from}`,
    crossing: trip.from === 'bridge' ? `${t[trip.dir]} · ${cw.fromBridge(t[trip.crossing])}` : t[trip.crossing],
    rows: crossingRows(trip, t, cw),
    minWord: t.min,
    about: cw.about,
    ask: STORY_WORDS[lang].storyAsk,
    file: storyFileName(trip.end),
  };
}

const BAR = { dark: '#5b9bf0', light: '#1f5fbf' };

export function drawTrip(ctx: CanvasRenderingContext2D, m: TripCardModel, theme: StoryTheme): void {
  const p = storyPalette(theme), W = STORY_W, PAD = STORY_PAD;
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, W, STORY_H);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  drawBrand(ctx, theme, 0);

  let y = 292;
  ctx.fillStyle = p.ink2; storyFit(ctx, m.when, PAD, y, W - 2 * PAD, 600, 40);
  y += 110;
  ctx.fillStyle = p.ink;
  const lines = storyWrap(ctx, m.title, PAD, y, W - 2 * PAD, 92, 800, 80);
  y += (lines - 1) * 92 + 64;
  ctx.fillStyle = p.ink2; storyFit(ctx, m.crossing, PAD, y, W - 2 * PAD, 500, 36);

  // the stages, each with a bar the length of its share of the trip
  const rowH = 150, inX = PAD + 40, inW = W - 2 * PAD - 80;
  const top = y + 56, total = Math.max(1, m.rows.reduce((a, r) => a + r.min, 0));
  ctx.fillStyle = p.card;
  ctx.beginPath(); ctx.roundRect(PAD, top, W - 2 * PAD, 40 + m.rows.length * rowH, 40); ctx.fill();
  let ty = top + 32;
  for (const r of m.rows) {
    const mins = r.est ? m.about(r.min, m.minWord) : `${r.min} ${m.minWord}`, cap = r.est ? 400 : 260;
    ctx.font = storyFont(800, 48);
    const mw = Math.min(cap, ctx.measureText(mins).width);
    ctx.textAlign = 'left'; ctx.fillStyle = p.ink; storyFit(ctx, r.label, inX, ty + 56, inW - mw - 24, 700, 36);
    ctx.textAlign = 'right'; storyFit(ctx, mins, inX + inW, ty + 58, cap, 800, 48);
    ctx.textAlign = 'left';
    ctx.fillStyle = p.line; ctx.beginPath(); ctx.roundRect(inX, ty + 84, inW, 20, 10); ctx.fill();
    ctx.fillStyle = r.kind === 'between' ? p.off : r.kind === 'bridge' ? p.ink2 : BAR[theme];
    const bw = Math.max(20, (inW * r.min) / total);
    if (r.est) { // worked out, not seen: an outline, not a solid bar
      ctx.strokeStyle = BAR[theme]; ctx.lineWidth = 4; ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.roundRect(inX + 2, ty + 86, bw - 4, 16, 8); ctx.stroke(); ctx.setLineDash([]);
    } else { ctx.beginPath(); ctx.roundRect(inX, ty + 84, bw, 20, 10); ctx.fill(); }
    ty += rowH;
  }

  drawAddress(ctx, theme, m.ask);
}

export async function tripPng(m: TripCardModel, theme: StoryTheme): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) await Promise.all(STORY_FONTS.map((f) => document.fonts.load(f).catch(() => [])));
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(STORY_W, STORY_H);
    drawTrip(c.getContext('2d') as unknown as CanvasRenderingContext2D, m, theme);
    return c.convertToBlob({ type: 'image/png' });
  }
  const c = document.createElement('canvas');
  c.width = STORY_W; c.height = STORY_H;
  drawTrip(c.getContext('2d')!, m, theme);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}
