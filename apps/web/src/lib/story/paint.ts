// v1.6.8: what every share picture is drawn with. 1080 × 1920; Instagram covers the top 14 % and the bottom 20 %, so
// words and numbers stay between SAFE_TOP and SAFE_BOTTOM (decoration may run into the bands), and no text is under
// 36 px (9 px on the design board's quarter size).
import { DIAL_ARCS, DIAL_COLORS, DIAL_NEEDLE } from '../dial';

export const W = 1080, H = 1920, PAD = 64;
export const SAFE_TOP = 269, SAFE_BOTTOM = 1536, MIN_PX = 36;
export const BLUE = '#1f5fbf';
export type StoryTheme = 'dark' | 'light';
export type Ctx = CanvasRenderingContext2D;

const FACE = { body: 'Archivo, system-ui, sans-serif', mark: '"Plus Jakarta Sans", Archivo, sans-serif' };
export const font = (weight: number, px: number, mark = false) => `${weight} ${px}px ${mark ? FACE.mark : FACE.body}`;
/** the five faces the pictures use, all bundled (main.tsx) */
export const STORY_FONTS = [font(400, 20), font(500, 20), font(600, 20), font(800, 20), font(800, 20, true)];

export const ARCS = DIAL_ARCS.map((d, i) => [d, DIAL_COLORS[i]] as const);

export function shape(ctx: Ctx, d: string, o: { fill?: string; stroke?: string; width?: number; cap?: CanvasLineCap }) {
  const p = new Path2D(d);
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(p); }
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.width ?? 1; ctx.lineCap = o.cap ?? 'round'; ctx.lineJoin = 'round'; ctx.stroke(p); }
}
/** draw in a box given in another coordinate space (an SVG viewBox) */
export function inBox(ctx: Ctx, x: number, y: number, scale: number, ox: number, oy: number, f: () => void) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-ox, -oy); f(); ctx.restore();
}
export const dot = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
export const ell = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
export function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}

/** Text at one size if it fits, smaller (never under 36 px or 70 %) if not, then cut with "…"; returns the size used. */
export function fit(ctx: Ctx, text: string, x: number, y: number, max: number, weight: number, px: number, mark = false): number {
  const floor = Math.max(MIN_PX, px * 0.7);
  let size = px;
  ctx.font = font(weight, size, mark);
  while (ctx.measureText(text).width > max && size > floor) { size = Math.max(floor, size - 1); ctx.font = font(weight, size, mark); if (size === floor) break; }
  let s = text;
  while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2) + '…';
  ctx.fillText(s, x, y);
  return size;
}
/** Up to two lines, broken at spaces (or anywhere for text without them), the second cut with "…"; returns the lines. */
export function wrap(ctx: Ctx, text: string, x: number, y: number, max: number, lineH: number, weight: number, px: number): number {
  ctx.font = font(weight, px);
  if (ctx.measureText(text).width <= max) { ctx.fillText(text, x, y); return 1; }
  const spaced = text.includes(' ');
  const words = spaced ? text.split(' ') : [...text];
  let first = '';
  for (const w of words) {
    const next = first ? first + (spaced ? ' ' : '') + w : w;
    if (ctx.measureText(next).width > max) break;
    first = next;
  }
  if (!first) first = words[0]!;
  fit(ctx, first, x, y, max, weight, px);
  fit(ctx, text.slice(first.length).trim(), x, y + lineH, max, weight, px);
  return 2;
}

function needle(ctx: Ctx, deg: number, ink: string, hub: string | null, r = 4.6) {
  ctx.save(); ctx.translate(32, 40); ctx.rotate((deg * Math.PI) / 180); ctx.translate(-32, -40);
  shape(ctx, DIAL_NEEDLE, { fill: ink, stroke: ink, width: 1.4 });
  shape(ctx, dot(32, 40, r), { fill: ink });
  if (hub) shape(ctx, dot(32, 40, 1.7), { fill: hub });
  ctx.restore();
}

/** "cr" + the gauge dial as the "o" + "sslah!", baseline at y; returns its width. */
export function wordmark(ctx: Ctx, x: number, y: number, px: number, ink: string, deg: number): number {
  const k = px / 52;
  ctx.textAlign = 'left'; ctx.fillStyle = ink; ctx.font = font(800, px, true);
  ctx.fillText('cr', x, y);
  const crW = ctx.measureText('cr').width;
  inBox(ctx, x + crW + 2 * k, y - 26 * k, (34 / 42) * k, 11, 17, () => {
    shape(ctx, dot(15.09, 46.16, 4), { fill: DIAL_COLORS[0] }); shape(ctx, dot(48.91, 46.16, 4), { fill: DIAL_COLORS[4] });
    for (const [d, c] of ARCS) shape(ctx, d, { stroke: c, width: 8, cap: 'butt' });
    needle(ctx, deg, ink, null);
  });
  ctx.fillStyle = ink; ctx.font = font(800, px, true);
  const sx = x + crW + 2 * k + 34 * k + 2 * k;
  ctx.fillText('sslah!', sx, y);
  return sx + ctx.measureText('sslah!').width - x;
}

/** The gauge alone (Classic), width w, top-left at x, y; the live arc full, the others faint. */
export function gauge(ctx: Ctx, x: number, y: number, w: number, level: number, deg: number, ink: string, hub: string) {
  inBox(ctx, x, y, w / 46, 9, 19, () => {
    ARCS.forEach(([d, c], k) => { ctx.globalAlpha = k + 1 === level ? 1 : 0.35; shape(ctx, d, { stroke: c, width: 5 }); });
    ctx.globalAlpha = 1;
    needle(ctx, deg, ink, hub, 3.6);
  });
}

/** A rounded label, right edge at `right` (or left edge at `left`), vertical middle at y; returns its width. */
export function pill(ctx: Ctx, at: { right?: number; left?: number }, y: number, label: string, px: number, o: { bg?: string; ink: string; line?: string }): number {
  ctx.font = font(800, px);
  const w = ctx.measureText(label).width + px * 1.8, h = px * 2;
  const x = at.right != null ? at.right - w : at.left!;
  if (o.bg) box(ctx, x, y - h / 2, w, h, h / 2, o.bg);
  if (o.line) { ctx.strokeStyle = o.line; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x, y - h / 2, w, h, h / 2); ctx.stroke(); }
  ctx.fillStyle = o.ink; ctx.textAlign = 'left';
  ctx.fillText(label, x + px * 0.9, y + px * 0.36);
  return w;
}

/** Load the faces, paint, and make the PNG. */
export async function toPng(paint: (ctx: Ctx) => void): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) await Promise.all(STORY_FONTS.map((f) => document.fonts.load(f).catch(() => [])));
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(W, H);
    paint(c.getContext('2d') as unknown as Ctx);
    return c.convertToBlob({ type: 'image/png' });
  }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  paint(c.getContext('2d')!);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}

/** Paint small into an on-screen canvas (the sheet's look chips and the share button's picture). */
export function thumb(canvas: HTMLCanvasElement, paint: (ctx: Ctx) => void) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / W, canvas.height / H);
  paint(ctx);
}
