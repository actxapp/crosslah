// The story card: the whole board as a 1080 × 1920 image to share (Instagram story and the rest of the phone's share
// sheet). LTA data only, like the logo gauge: TomTom's results may not be shared. Made on the phone; nothing uploaded.
// Design: docs/superpowers/specs/2026-12-20-story-card-design.md.
import type { Dict, Lang } from './i18n';
import type { Crossing, Direction } from './types';
import { gaugeAngle } from './gauge';
import { DIAL_ARCS, DIAL_COLORS, DIAL_NEEDLE } from './dial';
import type { Level, Lv } from './levels';

export type StoryMode = 'car' | 'moto' | 'bus';
export type StoryCell = { m: number; lo: number | null; hi: number | null; level: Level } | null;
export type StoryInput = {
  now: number;
  lang: Lang;
  /** the logo gauge: the four LTA car estimates together */
  gauge: { ratio: number; level: Lv } | null;
  cells: Record<Direction, Record<Crossing, Record<StoryMode, StoryCell>>>;
};
export type StoryRow = { name: string; level: Level; word: string; cells: StoryCell[] };
export type StoryModel = {
  level: Lv; deg: number; day: string; clock: string; head: string; line: string; ask: string;
  dirs: { name: string; rows: StoryRow[] }[];
  file: string;
};

export const STORY_MODES: StoryMode[] = ['car', 'moto', 'bus'];
const DIRS: Direction[] = ['sg_to_jb', 'jb_to_sg'];
const CROSSINGS: Crossing[] = ['causeway', 'second_link'];
const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-SG', ta: 'ta-SG' };
const SG = 'Asia/Singapore';

/** The card's own words: they are needed only once the card is drawn, so they live here, out of the first download. */
type StoryWords = {
  storyNow: string[]; storyAsk: string;
  storyTrip: (crossing: string, dir: string, mode: string) => string;
  storySlowest: (trip: string, m: number) => string;
  storyWorst: (trip: string, m: number, hi: number) => string;
};
export const STORY_WORDS: Record<Lang, StoryWords> = {
  en: {
    storyNow: ['', 'Quiet right now', 'Normal right now', 'Busy right now', 'Jammed right now', 'Very jammed right now'], storyAsk: 'Jam or not? Check first lah!',
    storyTrip: (crossing, dir, mode) => `${crossing} into ${dir === 'sg_to_jb' ? 'JB' : 'Singapore'} by ${mode === 'car' ? 'car' : mode === 'moto' ? 'motorbike' : 'bus'}`,
    storySlowest: (trip, m) => `Slowest: ${trip}, about ${m} min`,
    storyWorst: (trip, m, hi) => `${trip}: about ${m} min, could be up to ${hi} if it gets worse`,
  },
  ms: {
    storyNow: ['', 'Lengang sekarang', 'Biasa sekarang', 'Sibuk sekarang', 'Sesak sekarang', 'Sangat sesak sekarang'], storyAsk: 'Sesak atau tidak? Semak dahulu lah!',
    storyTrip: (crossing, dir, mode) => `${crossing} ke ${dir === 'sg_to_jb' ? 'JB' : 'Singapura'} dengan ${mode === 'car' ? 'kereta' : mode === 'moto' ? 'motosikal' : 'bas'}`,
    storySlowest: (trip, m) => `Paling perlahan: ${trip}, kira-kira ${m} min`,
    storyWorst: (trip, m, hi) => `${trip}: kira-kira ${m} min, boleh mencecah ${hi} jika bertambah teruk`,
  },
  zh: {
    storyNow: ['', '现在畅通', '现在正常', '现在繁忙', '现在拥堵', '现在严重拥堵'], storyAsk: '塞不塞？先查一查！',
    storyTrip: (crossing, dir, mode) => `${mode === 'car' ? '开车' : mode === 'moto' ? '骑摩托车' : '搭巴士'}经${crossing}${dir === 'sg_to_jb' ? '去新山' : '去新加坡'}`,
    storySlowest: (trip, m) => `最慢：${trip}，约 ${m} 分钟`,
    storyWorst: (trip, m, hi) => `${trip}：约 ${m} 分钟，若更塞可能长达 ${hi} 分钟`,
  },
  ta: {
    storyNow: ['', 'இப்போது அமைதி', 'இப்போது இயல்பு', 'இப்போது பரபரப்பு', 'இப்போது நெரிசல்', 'இப்போது கடும் நெரிசல்'], storyAsk: 'நெரிசலா இல்லையா? முதலில் பாருங்கள்!',
    storyTrip: (crossing, dir, mode) => `${mode === 'car' ? 'காரில்' : mode === 'moto' ? 'மோட்டார் சைக்கிளில்' : 'பேருந்தில்'} ${crossing} வழியாக ${dir === 'sg_to_jb' ? 'JB-க்கு' : 'சிங்கப்பூருக்கு'}`,
    storySlowest: (trip, m) => `மிக மெதுவானது: ${trip}, சுமார் ${m} நிமிடம்`,
    storyWorst: (trip, m, hi) => `${trip}: சுமார் ${m} நிமிடம், மோசமானால் ${hi} வரை ஆகலாம்`,
  },
};

/** crosslah-YYYY-MM-DD-HHMM.png in Singapore time */
export function storyFileName(now: number): string {
  const d = new Date(now + 8 * 3600_000).toISOString();
  return `crosslah-${d.slice(0, 10)}-${d.slice(11, 13)}${d.slice(14, 16)}.png`;
}

/** What the card says, or null before the board has numbers (the button stays off). */
export function storyModel(i: StoryInput, t: Dict): StoryModel | null {
  const w = STORY_WORDS[i.lang];
  if (!i.gauge) return null;
  const level = i.gauge.level;
  let slow: { trip: string; cell: NonNullable<StoryCell> } | null = null;
  const dirs = DIRS.map((d) => ({
    name: t[d],
    rows: CROSSINGS.map((c): StoryRow => {
      const cells = STORY_MODES.map((m) => {
        const x = i.cells[d][c][m];
        // a range only for car and motorbike; bus times come from timetables and queues, without one
        const cell: StoryCell = x && Number.isFinite(x.m) ? { m: Math.round(x.m), lo: m === 'bus' ? null : x.lo, hi: m === 'bus' ? null : x.hi, level: x.level } : null;
        if (cell && (!slow || cell.m > slow.cell.m)) slow = { trip: w.storyTrip(t[c], d, m), cell };
        return cell;
      });
      const lvl = cells.reduce<Level>((a, x) => (x && x.level > a ? x.level : a), 0);
      return { name: t[c], level: lvl, word: t.level[lvl] ?? '', cells };
    }),
  }));
  if (!slow) return null;
  const { trip, cell } = slow as { trip: string; cell: NonNullable<StoryCell> };
  const line = level >= 4 && cell.hi != null && cell.hi > cell.m ? w.storyWorst(trip, cell.m, cell.hi) : w.storySlowest(trip, cell.m);
  const at = new Date(i.now);
  const locale = LOCALE[i.lang] ?? 'en-SG';
  return {
    level,
    deg: gaugeAngle(i.gauge.ratio),
    day: new Intl.DateTimeFormat(locale, { timeZone: SG, weekday: 'long', day: 'numeric', month: 'short' }).format(at),
    clock: new Intl.DateTimeFormat(locale, { timeZone: SG, hour: 'numeric', minute: '2-digit' }).format(at),
    head: w.storyNow[level],
    ask: w.storyAsk,
    line,
    dirs,
    file: storyFileName(i.now),
  };
}

// ---------- painting: the canvas design (540 × 960) at 2× ----------
export type StoryTheme = 'dark' | 'light';
const W = 1080, H = 1920, PAD = 64;
const PAL = {
  dark: { bg: '#0e1620', card: '#16212d', line: '#2a3846', ink: '#e8eef3', ink2: '#a3b2c1', off: '#5d6c7c', hub: '#0e1620', L: ['#a3b2c1', '#3fc489', '#9bd25a', '#f2c94c', '#ff9a4a', '#ff6b6b'] },
  light: { bg: '#f4f7fa', card: '#ffffff', line: '#dce3e9', ink: '#0e1b2b', ink2: '#4a5a6b', off: '#8a97a5', hub: '#f4f7fa', L: ['#4a5a6b', '#1f6e49', '#466b16', '#7a5300', '#9a4508', '#a8231b'] },
};
const BLUE = '#1f5fbf';
const ARCS = DIAL_ARCS.map((d, i) => [d, DIAL_COLORS[i]] as const);
const NEEDLE = DIAL_NEEDLE;
const ICONS: Record<StoryMode, string[]> = {
  car: ['M4 16v-4l2.2-5h11.6L20 12v4z', 'M4 12h16', 'M6.4 16.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0', 'M14.4 16.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0'],
  moto: ['M2.5 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M15.5 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M5.5 16l4-6h4.5l4.5 6', 'M14 10l1.5-3h2.5', 'M8 10h3'],
  bus: ['M7.5 3h9a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1 -2.5 2.5h-9a2.5 2.5 0 0 1 -2.5 -2.5v-10a2.5 2.5 0 0 1 2.5 -2.5z', 'M5 11h14', 'M8 21v-3M16 21v-3'],
};
const LINK = ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'];
const FACE = { body: 'Archivo, system-ui, sans-serif', mark: '"Plus Jakarta Sans", Archivo, sans-serif' };
const font = (weight: number, px: number, face = FACE.body) => `${weight} ${px}px ${face}`;

/** the five faces the card uses, all bundled (main.tsx) */
export const STORY_FONTS = [font(400, 20), font(500, 20), font(600, 20), font(800, 20), font(800, 20, FACE.mark)];

function shape(ctx: CanvasRenderingContext2D, d: string, o: { fill?: string; stroke?: string; width?: number }) {
  const p = new Path2D(d);
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(p); }
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.width ?? 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(p); }
}
/** draw in a box given in another coordinate space (an SVG viewBox) */
function inBox(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, ox: number, oy: number, f: () => void) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-ox, -oy); f(); ctx.restore();
}
function needle(ctx: CanvasRenderingContext2D, deg: number, ink: string, hub: string | null, r = 4.6) {
  ctx.save(); ctx.translate(32, 40); ctx.rotate((deg * Math.PI) / 180); ctx.translate(-32, -40);
  shape(ctx, NEEDLE, { fill: ink, stroke: ink, width: 1.4 });
  shape(ctx, `M${32 - r} 40a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, { fill: ink });
  if (hub) shape(ctx, 'M30.3 40a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0', { fill: hub });
  ctx.restore();
}
const dot = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Text at one size if it fits, smaller down to 70% if not, then cut with "…"; returns the size used. */
function fit(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, weight: number, px: number, face = FACE.body): number {
  let size = px;
  ctx.font = font(weight, size, face);
  while (ctx.measureText(text).width > max && size > px * 0.7) { size -= 1; ctx.font = font(weight, size, face); }
  let s = text;
  while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2) + '…';
  ctx.fillText(s, x, y);
  return size;
}
/** Up to two lines, broken at spaces (or anywhere for text without them), the second cut with "…". */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lineH: number, weight: number, px: number): number {
  ctx.font = font(weight, px);
  if (ctx.measureText(text).width <= max) { ctx.fillText(text, x, y); return 1; }
  const words = text.includes(' ') ? text.split(' ') : [...text];
  const sep = text.includes(' ') ? ' ' : '';
  let first = '';
  for (const w of words) {
    const next = first ? first + sep + w : w;
    if (ctx.measureText(next).width > max) break;
    first = next;
  }
  if (!first) first = words[0];
  ctx.fillText(first, x, y);
  fit(ctx, text.slice(first.length).trim(), x, y + lineH, max, weight, px);
  return 2;
}

// shared with the trip card (lib/tripcard.ts)
export const STORY_W = W, STORY_H = H, STORY_PAD = PAD;
export const storyPalette = (theme: StoryTheme) => PAL[theme];
export { fit as storyFit, wrap as storyWrap, font as storyFont };

/** the logo tile and wordmark ("cr" + the gauge dial as the "o" + "sslah!") at the top of a card */
export function drawBrand(ctx: CanvasRenderingContext2D, theme: StoryTheme, deg: number): void {
  const p = PAL[theme];
  const y = 112;
  inBox(ctx, PAD, y + 4, 80 / 64, 0, 0, () => {
    shape(ctx, 'M15 0h34a15 15 0 0 1 15 15v34a15 15 0 0 1 -15 15h-34a15 15 0 0 1 -15 -15v-34a15 15 0 0 1 15 -15z', { fill: BLUE });
    ctx.globalAlpha = 0.55; shape(ctx, 'M8 52h48', { stroke: '#fff', width: 3 }); ctx.globalAlpha = 1;
    shape(ctx, dot(15, 52, 3.6), { fill: '#f2b705' }); shape(ctx, dot(49, 52, 3.6), { fill: '#f2b705' });
    shape(ctx, dot(15.09, 46.16, 3.25), { fill: DIAL_COLORS[0] }); shape(ctx, dot(48.91, 46.16, 3.25), { fill: DIAL_COLORS[4] });
    for (const [d, c] of ARCS) { ctx.lineCap = 'butt'; const q = new Path2D(d); ctx.strokeStyle = c; ctx.lineWidth = 6.5; ctx.stroke(q); }
    needle(ctx, deg, '#fff', BLUE);
  });
  const mx = PAD + 80 + 20, my = y + 62;
  ctx.fillStyle = p.ink; ctx.font = font(800, 52, FACE.mark);
  ctx.fillText('cr', mx, my);
  const crW = ctx.measureText('cr').width;
  inBox(ctx, mx + crW + 2, my - 26, 34 / 42, 11, 17, () => {
    shape(ctx, dot(15.09, 46.16, 4), { fill: DIAL_COLORS[0] }); shape(ctx, dot(48.91, 46.16, 4), { fill: DIAL_COLORS[4] });
    for (const [d, c] of ARCS) { ctx.lineCap = 'butt'; const q = new Path2D(d); ctx.strokeStyle = c; ctx.lineWidth = 8; ctx.stroke(q); }
    needle(ctx, deg, p.ink, null);
  });
  ctx.fillStyle = p.ink; ctx.font = font(800, 52, FACE.mark);
  ctx.fillText('sslah!', mx + crW + 2 + 34 + 2, my);
}

/** the ask and the address at the foot of a card, clear of Instagram's bottom bar */
export function drawAddress(ctx: CanvasRenderingContext2D, theme: StoryTheme, ask: string): void {
  const p = PAL[theme];
  ctx.textAlign = 'center';
  const pillH = 108, pillY = H - 252 - pillH;
  ctx.fillStyle = p.ink; fit(ctx, ask, W / 2, pillY - 28, W - 2 * PAD, 600, 38);
  ctx.font = font(800, 50);
  const label = 'crosslah.app', lw = ctx.measureText(label).width, pw = 56 + 44 + 20 + lw + 56;
  ctx.fillStyle = BLUE; ctx.beginPath(); ctx.roundRect(W / 2 - pw / 2, pillY, pw, pillH, pillH / 2); ctx.fill();
  inBox(ctx, W / 2 - pw / 2 + 56, pillY + (pillH - 44) / 2, 44 / 24, 0, 0, () => { for (const q of LINK) shape(ctx, q, { stroke: '#fff', width: 2.4 }); });
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.font = font(800, 50);
  ctx.fillText(label, W / 2 - pw / 2 + 56 + 44 + 20, pillY + pillH / 2 + 18);
  ctx.textAlign = 'left';
}

/** Paints the card at 1080 × 1920. */
export function drawStory(ctx: CanvasRenderingContext2D, s: StoryModel, theme: StoryTheme, t: Dict): void {
  const p = PAL[theme];
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  drawBrand(ctx, theme, s.deg);

  // day, time and the gauge
  let y = 112 + 88 + 52;
  ctx.fillStyle = p.ink2; fit(ctx, s.day, PAD, y + 40, W - 2 * PAD - 320, 600, 40);
  ctx.fillStyle = p.ink; fit(ctx, s.clock, PAD, y + 40 + 100, W - 2 * PAD - 320, 800, 104);
  inBox(ctx, W - PAD - 300, y + 4, 300 / 46, 9, 19, () => {
    ARCS.forEach(([d, c], k) => { ctx.globalAlpha = k + 1 === s.level ? 1 : 0.35; shape(ctx, d, { stroke: c, width: 5 }); });
    ctx.globalAlpha = 1;
    needle(ctx, s.deg, p.ink, p.hub, 3.6);
  });

  // headline and the slowest trip
  y += 176 + 32;
  ctx.fillStyle = p.L[s.level]; fit(ctx, s.head, PAD, y + 64, W - 2 * PAD, 800, 76);
  ctx.fillStyle = p.ink2;
  const lines = wrap(ctx, s.line, PAD, y + 64 + 12 + 34, W - 2 * PAD, 44, 400, 32);
  y += 64 + 12 + 34 + (lines - 1) * 44;

  // the board: a table per direction
  const cardX = PAD, cardW = W - 2 * PAD, inX = cardX + 32, inW = cardW - 64, nameW = 256, colW = (inW - nameW) / 3;
  const top = y + 40;
  const rowsH = s.dirs.length * (92 + 2 * 116) + (s.dirs.length - 1) * 28;
  ctx.fillStyle = p.card;
  ctx.beginPath(); ctx.roundRect(cardX, top, cardW, 28 + rowsH + 12, 40); ctx.fill();
  let ty = top + 28;
  const colX = (k: number) => inX + nameW + colW * k + colW / 2;
  s.dirs.forEach((d, di) => {
    ctx.textAlign = 'left'; ctx.fillStyle = p.ink;
    fit(ctx, d.name, inX, ty + 34, nameW - 8, 800, 30);
    ctx.fillStyle = p.ink2; ctx.font = font(500, 22); ctx.fillText(t.min, inX, ty + 66);
    STORY_MODES.forEach((m, k) => {
      inBox(ctx, colX(k) - 22, ty + 4, 44 / 24, 0, 0, () => { for (const q of ICONS[m]) shape(ctx, q, { stroke: p.ink2, width: 1.9 }); });
      ctx.textAlign = 'center'; ctx.fillStyle = p.ink2;
      fit(ctx, m === 'car' ? t.modeCar : m === 'moto' ? t.modeMoto : t.modeBus, colX(k), ty + 76, colW - 8, 500, 22);
    });
    ty += 92;
    for (const r of d.rows) {
      ctx.fillStyle = p.line; ctx.fillRect(inX, ty, inW, 2);
      ctx.textAlign = 'left'; ctx.fillStyle = p.ink; fit(ctx, r.name, inX, ty + 52, nameW - 8, 800, 32);
      ctx.fillStyle = p.L[r.level]; fit(ctx, r.word, inX, ty + 84, nameW - 8, 800, 24);
      r.cells.forEach((cell, k) => {
        ctx.textAlign = 'center';
        if (!cell) { ctx.fillStyle = p.off; ctx.font = font(600, 44); ctx.fillText('–', colX(k), ty + 70); return; }
        ctx.fillStyle = p.L[cell.level]; fit(ctx, String(cell.m), colX(k), ty + 62, colW - 8, 800, 52);
        if (cell.lo != null && cell.hi != null) { ctx.fillStyle = p.ink2; fit(ctx, `${cell.lo}–${cell.hi}`, colX(k), ty + 94, colW - 8, 500, 22); }
      });
      ty += 116;
    }
    if (di < s.dirs.length - 1) ty += 28;
  });

  drawAddress(ctx, theme, s.ask);
}

/** The card as a PNG, once its fonts are in. */
export async function storyPng(s: StoryModel, theme: StoryTheme, t: Dict): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) await Promise.all(STORY_FONTS.map((f) => document.fonts.load(f).catch(() => [])));
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(W, H);
    drawStory(c.getContext('2d') as unknown as CanvasRenderingContext2D, s, theme, t);
    return c.convertToBlob({ type: 'image/png' });
  }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  drawStory(c.getContext('2d')!, s, theme, t);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}

/** Share the card where the phone can share files; save it otherwise. Closing the share sheet does nothing.
 *  The image goes alone: on iPhone a link or text alongside it makes Instagram Stories drop out of the share sheet,
 *  or share only the link. The address is on the card, and the tip asks for a link sticker. */
export async function shareOrSave(
  file: File,
  env: { nav: Pick<Navigator, 'share' | 'canShare'> | null; save: (f: File) => void },
): Promise<'shared' | 'saved' | 'cancelled'> {
  const { nav, save } = env;
  const payload: ShareData = { files: [file] };
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare(payload)) {
    try {
      await nav.share(payload);
      return 'shared';
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
    }
  }
  save(file);
  return 'saved';
}

/** A card made ahead is used only in the language and theme it was made in (right after a switch, the old one waits). */
export type MadeCard = { file: File; lang: Lang; theme: StoryTheme };
export function cardFits(card: MadeCard | null, lang: Lang, theme: StoryTheme): boolean {
  return !!card && card.lang === lang && card.theme === theme;
}
