// v1.6.8: the seven looks of the share picture (design board "crosslah! share board", Card frame, at 4×). Every level is
// a word as well as a colour; words and numbers stay inside the safe area (paint.ts).
import type { Dict } from '../i18n';
import type { Level } from '../levels';
import type { StoryCell, StoryModel } from '../storycard';
import type { FestId } from '../festive';
import type { LookId } from './looks';
import { timeText } from '../timetext';
import { BLUE, H, SAFE_BOTTOM as B, SAFE_TOP as T, W, box, ell, fit, font, gauge, inBox, pill, shape, wordmark, wrap, type Ctx } from './paint';
import { drawFestive } from './festive-draw';

/** level inks, levels 0 (no reading) to 5 */
export type Pal = readonly string[];
const INK = {
  classic: ['#4a5a6b', '#1f6e49', '#466b16', '#7a5300', '#9a4508', '#a8231b'],
  night: ['#9fb2c6', '#3fc489', '#9bd25a', '#f2c94c', '#ff9a4a', '#ff6b6b'],
  flap: ['#a7b0ba', '#3fc489', '#9bd25a', '#f5c542', '#ff8a3d', '#ff6b6b'],
  kopi: ['#5a5448', '#1d6b45', '#1d6b45', '#7a5300', '#c0261d', '#c0261d'],
  stamp: ['#4a5a6b', '#1d6b45', '#1d6b45', '#7a5300', '#b3261e', '#b3261e'],
  square: ['#a3b2c1', '#1f8a5b', '#5f8f25', '#c98a00', '#c25a0c', '#c42b2b'],
} as const;
const KOPI_TAG = { bg: ['#8a8578', '#1d6b45', '#1d6b45', '#f2c94c', '#c0261d', '#c0261d'], ink: ['#ffffff', '#ffffff', '#ffffff', '#2b1d00', '#ffffff', '#ffffff'] };

const num = (c: StoryCell) => (c ? timeText(c) : '–');
/** "16–91+": the four trips by one way of travelling, lowest to highest */
const span = (x: StoryModel['ranges']['bus'], none: string) => (x ? `${x[0] === x[1] ? '' : `${x[0]}–`}${timeText({ m: x[1], open: x[2] })}` : none);

export interface TableOpt {
  x: number; w: number; y: number; cols: [number, number, number]; align: 'center' | 'right';
  modes: [string, string, string]; headInk: string; nameInk: string; line?: string; pal: Pal;
  headH: number; rowH: number; namePx?: number; numPx?: [number, number, number];
  glow?: boolean;
  /** draws one cell instead of the plain number (Departures tiles, Kopi tags) */
  cell?: (ctx: Ctx, c: StoryCell, k: number, cx: number, mid: number, colW: number) => void;
}
/** The board as a table per direction: a header (direction, the three modes), then a row per crossing. Returns the y under it. */
export function table(ctx: Ctx, s: StoryModel, o: TableOpt): number {
  const nameW = o.w - o.cols[0] - o.cols[1] - o.cols[2];
  const colL = (k: number) => o.x + nameW + o.cols.slice(0, k).reduce((a, b) => a + b, 0);
  const at = (k: number) => (o.align === 'center' ? colL(k) + o.cols[k] / 2 : colL(k) + o.cols[k] - 4);
  let y = o.y;
  for (const d of s.dirs) {
    ctx.textAlign = 'left'; ctx.fillStyle = o.headInk;
    fit(ctx, d.name, o.x, y + o.headH * 0.66, nameW - 12, 800, 38);
    o.modes.forEach((m, k) => { ctx.textAlign = o.align; ctx.fillStyle = o.headInk; fit(ctx, m, at(k), y + o.headH * 0.66, o.cols[k] - 8, 600, 36); });
    y += o.headH;
    if (o.line) { ctx.fillStyle = o.line; ctx.fillRect(o.x, y - 8, o.w, 3); }
    for (const r of d.rows) {
      ctx.textAlign = 'left'; ctx.fillStyle = o.nameInk;
      fit(ctx, r.name, o.x, y + o.rowH * 0.44, nameW - 12, 800, o.namePx ?? 40);
      ctx.fillStyle = o.pal[r.level]!; fit(ctx, r.word, o.x, y + o.rowH * 0.84, nameW - 12, 600, 36);
      r.cells.forEach((c, k) => {
        const mid = y + o.rowH / 2;
        if (o.cell) { o.cell(ctx, c, k, colL(k) + o.cols[k] / 2, mid, o.cols[k]); return; }
        const px = o.numPx?.[k] ?? 60;
        ctx.textAlign = o.align; ctx.fillStyle = c ? o.pal[c.level]! : o.pal[0]!;
        if (o.glow && k === 0 && c) { ctx.shadowColor = o.pal[c.level]!; ctx.shadowBlur = 28; }
        fit(ctx, num(c), at(k), mid + px * 0.36, o.cols[k] - 8, 800, px);
        ctx.shadowBlur = 0;
      });
      y += o.rowH;
      if (o.line) { ctx.fillStyle = o.line; ctx.fillRect(o.x, y - 2, o.w, 2); }
    }
  }
  return y;
}

const modes = (s: StoryModel, t: Dict, short = false): [string, string, string] => [t.modeCar, short ? s.words.motoShort : t.modeMoto, t.modeBus];

function classic(ctx: Ctx, s: StoryModel, t: Dict) {
  const ink = '#0e1b2b', ink2 = '#4a5a6b';
  ctx.fillStyle = '#f3f6f8'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left'; ctx.fillStyle = ink2; fit(ctx, s.day, 64, T + 44, 640, 600, 36);
  ctx.fillStyle = ink; fit(ctx, s.clock, 64, T + 148, 640, 800, 100);
  gauge(ctx, W - 64 - 232, T + 24, 232, s.level, s.deg, ink, '#f3f6f8');
  ctx.fillStyle = INK.classic[s.level]!; fit(ctx, s.head, 64, T + 228, 952, 800, 68);
  ctx.fillStyle = ink2; const n = wrap(ctx, s.line, 64, T + 280, 952, 46, 400, 36);
  const top = T + 280 + (n - 1) * 46 + 32;
  box(ctx, 64, top, 952, 640, 48, '#ffffff');
  table(ctx, s, { x: 100, w: 880, y: top + 16, cols: [176, 176, 176], align: 'center', modes: modes(s, t), headInk: ink, nameInk: ink, line: '#e6ebf0', pal: INK.classic, headH: 84, rowH: 108 });
  const mid = B - 104;
  wordmark(ctx, 64, mid + 18, 52, ink, s.deg);
  pill(ctx, { right: W - 64 }, mid, 'crosslah.app', 44, { bg: BLUE, ink: '#ffffff' });
  ctx.fillStyle = ink2; fit(ctx, s.words.tag, 64, B - 12, 952, 600, 36);
}

function night(ctx: Ctx, s: StoryModel, t: Dict) {
  const g = ctx.createRadialGradient(W / 2, H * 0.1, 0, W / 2, H * 0.1, W * 1.2);
  g.addColorStop(0, '#13294a'); g.addColorStop(0.62, '#0a1828'); g.addColorStop(1, '#0a1828');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const sub = '#9fb2c6';
  ctx.textAlign = 'left'; ctx.fillStyle = sub; fit(ctx, s.day, 72, T + 40, 936, 400, 36);
  ctx.fillStyle = '#f2f5f8'; fit(ctx, s.clock, 72, T + 174, 936, 800, 152);
  ctx.shadowColor = 'rgba(242,201,76,0.45)'; ctx.shadowBlur = 40;
  ctx.fillStyle = '#f2c94c'; fit(ctx, s.head, 72, T + 254, 936, 800, 64);
  ctx.shadowBlur = 0;
  ctx.fillStyle = sub; const n = wrap(ctx, s.line, 72, T + 306, 936, 46, 400, 36);
  table(ctx, s, { x: 72, w: 936, y: T + 306 + (n - 1) * 46 + 28, cols: [208, 208, 208], align: 'right', modes: modes(s, t), headInk: sub, nameInk: '#f2f5f8', line: '#1c324a', pal: INK.night, headH: 72, rowH: 104, numPx: [72, 60, 60], glow: true });
  ctx.textAlign = 'left'; ctx.fillStyle = sub; fit(ctx, s.words.tag, 72, B - 20, 520, 400, 36);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffc845'; fit(ctx, 'crosslah.app', W - 72, B - 20, 400, 800, 60);
}

function strait(ctx: Ctx, s: StoryModel, t: Dict) {
  ctx.fillStyle = '#d4eaf1'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(31,95,191,0.06)'; ctx.lineWidth = 8;
  for (let y = -200; y < H + 200; y += 56) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y - 190); ctx.stroke(); }
  const ink = '#0e1b2b', sub = '#34495e';
  // the clock first: the words take what it leaves, or "Very jammed right now" is cut short
  const clock = `${s.clock}, ${s.dayShort}`; ctx.textAlign = 'right'; ctx.fillStyle = sub; fit(ctx, clock, W - 64, T + 64, 380, 600, 36);
  ctx.font = font(600, 36); const left = 952 - 28 - Math.min(380, ctx.measureText(clock).width);
  ctx.textAlign = 'left'; ctx.fillStyle = INK.classic[s.level]!; ctx.font = font(800, 56); fit(ctx, s.head, 64, T + 64, left, 800, ctx.measureText(s.head).width > left ? 66 : 80);
  const y0 = T + 96, mx = 64;
  inBox(ctx, mx, y0, 4, 0, 0, () => {
    shape(ctx, 'M0 0H238V40C214 50 196 36 172 46C150 55 124 40 100 50C74 60 46 44 22 54C12 58 6 56 0 54Z', { fill: '#eef1e6' });
    shape(ctx, 'M0 206H238V160C218 152 200 166 176 156C150 146 126 162 100 154C76 147 48 160 26 152C14 148 6 150 0 152Z', { fill: '#eef1e6' });
    shape(ctx, 'M40 44V158', { stroke: ink, width: 5 });
    shape(ctx, 'M198 40V158', { stroke: ink, width: 5 });
  });
  ctx.textAlign = 'left'; ctx.fillStyle = sub;
  fit(ctx, s.words.jbShore, mx, y0 + 44, 600, 600, 36);
  fit(ctx, s.words.sgShore, mx, y0 + 798, 600, 600, 36);
  ctx.fillStyle = ink; fit(ctx, s.cars[2]!.name, mx + 80, y0 + 110, 380, 800, 38);
  ctx.textAlign = 'right'; fit(ctx, s.cars[0]!.name, W - 72, y0 + 110, 380, 800, 38);
  // one badge per trip: Second Link right of its line (west), Causeway left of its line (east); into JB above
  const badge = (x: number, y: number, car: StoryModel['cars'][number]) => {
    ctx.shadowColor = 'rgba(14,27,43,0.14)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    box(ctx, x, y, 296, 184, 36, '#ffffff');
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    const c = INK.classic[car.level]!;
    ctx.textAlign = 'left'; ctx.fillStyle = sub; fit(ctx, car.d === 'sg_to_jb' ? s.words.intoJb : s.words.intoSg, x + 18, y + 48, 260, 600, 36);
    ctx.fillStyle = c; ctx.font = font(800, 64);
    const m = timeText(car);
    ctx.fillText(m, x + 18, y + 118);
    const mw = ctx.measureText(m).width;
    if (car.m != null) fit(ctx, ` ${t.min}`, x + 18 + mw, y + 118, 260 - mw, 600, 36);
    fit(ctx, car.word, x + 18, y + 164, 260, 600, 36);
  };
  // Second Link's line is at x 224 (to 234 with its width), Causeway's at 856 (from 846): the badges sit between
  badge(mx + 178, y0 + 224, s.cars[2]!); badge(mx + 178, y0 + 424, s.cars[3]!);
  badge(mx + 482, y0 + 224, s.cars[0]!); badge(mx + 482, y0 + 424, s.cars[1]!);
  ctx.textAlign = 'left'; ctx.fillStyle = sub;
  wrap(ctx, s.words.rangesLine(s.ranges.moto && span(s.ranges.moto, ''), s.ranges.bus && span(s.ranges.bus, '')), 64, y0 + 880, 952, 46, 400, 36);
  const mid = B - 76;
  wordmark(ctx, 64, mid + 18, 52, ink, s.deg);
  pill(ctx, { right: W - 64 }, mid, 'crosslah.app', 44, { bg: ink, ink: '#ffffff' });
}

function big(ctx: Ctx, s: StoryModel, t: Dict) {
  const ink = '#0e1b2b', sub = '#4a5a6b';
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left'; ctx.fillStyle = ink; fit(ctx, 'crosslah!', 72, T + 48, 400, 800, 48);
  ctx.textAlign = 'right'; fit(ctx, `${s.dayShort}, ${s.clock}`, W - 72, T + 48, 500, 600, 36);
  ctx.fillRect(72, T + 72, 936, 8);
  const hero = (label: string, y: number, f: StoryModel['fast'][keyof StoryModel['fast']], px: number, minPx: number) => {
    ctx.textAlign = 'left'; ctx.fillStyle = ink; fit(ctx, label, 72, y, 936, 600, 38);
    const base = y + 20 + px * 0.75;
    const m = f ? timeText(f) : '–';
    // "118+" is wider than the page at this size: smaller, so its "min" stays beside it
    ctx.font = font(800, minPx); const room = 936 - 16 - ctx.measureText(t.min).width;
    ctx.font = font(800, px); const wide = ctx.measureText(m).width;
    if (wide > room) ctx.font = font(800, Math.floor((px * room) / wide));
    ctx.fillText(m, 72, base);
    const mw = ctx.measureText(m).width;
    if (f) fit(ctx, t.min, 72 + mw + 16, base, 936 - mw - 16, 800, minPx);
    return base;
  };
  // the lowest time may be longer still: then nobody knows which is the fastest
  const head = (f: StoryModel['fast'][keyof StoryModel['fast']], fast: string, car: string) => (f?.open ? car : fast);
  let y = hero(head(s.fast.sg_to_jb, s.words.fastJb, s.words.carJb), T + 136, s.fast.sg_to_jb, 400, 76);
  ctx.fillStyle = sub; if (s.fast.sg_to_jb) fit(ctx, `${s.fast.sg_to_jb.crossing}, ${s.fast.sg_to_jb.word}`, 72, y + 60, 936, 400, 36);
  y = hero(`${head(s.fast.jb_to_sg, s.words.fastSg, s.words.carSg)}${s.fast.jb_to_sg ? `: ${s.fast.jb_to_sg.crossing}` : ''}`, y + 130, s.fast.jb_to_sg, 224, 52);
  ctx.fillStyle = '#dce3e9'; ctx.fillRect(72, y + 40, 936, 3);
  // the small rows: the other crossing by car each way, then motorbike and bus over all four trips
  const other = (d: 'sg_to_jb' | 'jb_to_sg') => s.cars.find((x) => x.d === d && x.name !== s.fast[d]?.crossing) ?? null;
  const worst = (m: 'moto' | 'bus') => s.dirs.flatMap((d) => d.rows.map((row) => row.cells[m === 'moto' ? 1 : 2]?.level ?? 0)).reduce<Level>((a, b) => (b > a ? b : a), 0);
  const rows: [string, string, Level][] = [];
  for (const d of ['sg_to_jb', 'jb_to_sg'] as const) {
    const o = other(d);
    if (o) rows.push([s.words.storyTrip(o.name, d, 'car'), timeText(o), o.level]);
  }
  rows.push([s.words.motoAny, span(s.ranges.moto, '–'), worst('moto')], [s.words.busAny, span(s.ranges.bus, '–'), worst('bus')]);
  let ry = y + 104;
  for (const [label, m, lv] of rows) {
    box(ctx, 72, ry - 30, 28, 28, 8, INK.square[lv]!);
    ctx.textAlign = 'right'; ctx.fillStyle = ink; ctx.font = font(800, 36);
    const mw = Math.min(220, ctx.measureText(m).width);
    fit(ctx, m, W - 72, ry, 220, 800, 36);
    ctx.textAlign = 'left'; fit(ctx, label, 124, ry, 936 - 52 - mw - 24, 400, 36);
    ry += 60;
  }
  ctx.fillStyle = ink; ctx.fillRect(72, B - 86, 936, 8);
  ctx.textAlign = 'left'; fit(ctx, s.words.tagShort, 72, B - 20, 500, 600, 36);
  ctx.textAlign = 'right'; ctx.fillStyle = BLUE; fit(ctx, 'crosslah.app', W - 72, B - 20, 420, 800, 56);
}

/** one split-flap tile with a character, top-left x, y */
function tile(ctx: Ctx, x: number, y: number, w: number, h: number, ch: string, ink: string) {
  box(ctx, x, y, w, h, w * 0.14, '#262b33');
  ctx.fillStyle = '#2c323b'; ctx.fillRect(x, y + h / 2, w, h / 2 - w * 0.1);
  ctx.fillStyle = '#0b0d10'; ctx.fillRect(x, y + h / 2 - 2, w, 4);
  ctx.textAlign = 'center'; ctx.fillStyle = ink; ctx.font = font(800, Math.max(36, Math.round(w)));
  ctx.fillText(ch, x + w / 2, y + h / 2 + Math.max(36, w) * 0.36);
}

function flap(ctx: Ctx, s: StoryModel, t: Dict) {
  const amber = '#f5c542', sub = '#a7b0ba';
  ctx.fillStyle = '#121417'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left'; ctx.fillStyle = amber;
  ctx.font = font(800, 40);
  const hw = Math.min(520, ctx.measureText(s.words.flapHead).width);
  fit(ctx, s.words.flapHead, 64, T + 44, 520, 800, 40);
  ctx.textAlign = 'right'; ctx.fillStyle = sub; ctx.font = font(400, 36);
  const dw = Math.min(360, ctx.measureText(s.dayShort).width);
  fit(ctx, s.dayShort, W - 64, T + 44, 360, 400, 36);
  ctx.fillStyle = '#2a2f37'; ctx.fillRect(64 + hw + 24, T + 30, Math.max(0, 952 - hw - dw - 48), 3);
  let x = 64;
  for (const ch of s.clock24) { tile(ctx, x, T + 76, 88, 124, ch, '#f2f2f2'); x += 100; }
  ctx.textAlign = 'left'; ctx.fillStyle = amber; fit(ctx, s.head, 64, T + 272, 952, 800, 56);
  table(ctx, s, {
    x: 64, w: 952, y: T + 300, cols: [216, 120, 120], align: 'center', modes: modes(s, t, true), headInk: sub, nameInk: '#f2f2f2', line: '#2a2f37', pal: INK.flap, headH: 68, rowH: 112,
    cell: (c2, c, k, cx, mid, colW) => {
      if (k > 0 || !c) { c2.textAlign = 'center'; c2.fillStyle = '#f2f2f2'; fit(c2, num(c), cx, mid + 17, colW - 8, 600, 48); return; }
      const digits = [...num(c)], gap = 8;
      const w = Math.min(64, (colW - 8 - gap * (digits.length - 1)) / digits.length), h = w * 1.4;
      let dx = cx - (digits.length * w + gap * (digits.length - 1)) / 2;
      for (const d of digits) { tile(c2, dx, mid - h / 2, w, h, d, INK.flap[c.level]!); dx += w + gap; }
    },
  });
  ctx.textAlign = 'left'; ctx.fillStyle = sub; fit(ctx, s.words.tagShort, 64, B - 20, 520, 400, 36);
  ctx.textAlign = 'right'; ctx.fillStyle = amber; fit(ctx, 'crosslah.app', W - 64, B - 20, 400, 800, 60);
}

function kopi(ctx: Ctx, s: StoryModel, t: Dict) {
  const red = '#c0261d', ink = '#1d1d1d';
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#e6e3dc'); g.addColorStop(0.38, '#f6f5f1'); g.addColorStop(0.58, '#e0ddd5'); g.addColorStop(1, '#f3f2ee');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // the floor tiles, in the top band (decoration only)
  for (let y = 0; y < 208; y += 68) for (let x = 0; x < W; x += 68) { ctx.fillStyle = ((x + y) / 68) % 2 ? '#f4f4ef' : '#1f6b4a'; ctx.fillRect(x, y, 68, 68); }
  const cx = 56, cw = 968;
  box(ctx, cx, T, cw, 760, 32, red);
  box(ctx, cx + 12, T + 100, cw - 24, 648, 22, '#fbfaf6');
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; fit(ctx, 'crosslah!', cx + 40, T + 70, 420, 800, 52);
  ctx.textAlign = 'right'; fit(ctx, `${s.clock}, ${s.dayShort}`, cx + cw - 40, T + 66, 440, 600, 36);
  ctx.textAlign = 'left'; ctx.fillStyle = red; fit(ctx, s.head, cx + 40, T + 168, cw - 80, 800, 56);
  table(ctx, s, {
    x: cx + 40, w: cw - 80, y: T + 190, cols: [130, 130, 130], align: 'center', modes: modes(s, t, true), headInk: ink, nameInk: ink, line: '#d9d3c5', pal: INK.kopi, headH: 64, rowH: 104,
    cell: (c2, c, _k, mx, mid, colW) => {
      const lv = c ? c.level : 0, label = num(c);
      c2.font = font(800, 48);
      const tw = Math.min(colW - 12, Math.max(84, c2.measureText(label).width + 32));
      box(c2, mx - tw / 2, mid - 34, tw, 68, 14, KOPI_TAG.bg[lv]!);
      c2.textAlign = 'center'; c2.fillStyle = KOPI_TAG.ink[lv]!; fit(c2, label, mx, mid + 17, tw - 12, 800, 48);
    },
  });
  // the kopi cup by the address
  inBox(ctx, 64, B - 160, 3.2, 0, 0, () => {
    shape(ctx, ell(28, 38, 26, 5), { fill: '#ffffff', stroke: '#b8b1a3', width: 1 });
    shape(ctx, 'M12 12h32l-3 22a4 4 0 0 1-4 3H19a4 4 0 0 1-4-3z', { fill: '#ffffff', stroke: '#b8b1a3', width: 1 });
    shape(ctx, ell(28, 12, 16, 3.5), { fill: '#6b3f22' });
    shape(ctx, 'M44 16c8 0 8 10 0 10', { stroke: '#b8b1a3', width: 2.5 });
  });
  ctx.textAlign = 'left'; ctx.fillStyle = ink; fit(ctx, s.words.tag, 280, B - 92, 736, 600, 36);
  ctx.fillStyle = red; fit(ctx, 'crosslah.app', 280, B - 24, 736, 800, 60);
}

function stamp(ctx: Ctx, s: StoryModel, t: Dict) {
  const ink = '#16302a';
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#e9f1eb'); g.addColorStop(1, '#dce8e2');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // a fine pattern of rings, like a document page (no crest, no emblem)
  ctx.lineWidth = 3;
  for (const [x0, y0, col] of [[240, 340, 'rgba(29,107,69,0.08)'], [860, 1630, 'rgba(31,95,191,0.07)']] as const) {
    ctx.strokeStyle = col;
    for (let r = 28; r < 1500; r += 28) { ctx.beginPath(); ctx.arc(x0, y0, r, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.textAlign = 'left'; ctx.fillStyle = ink; fit(ctx, 'crosslah!', 72, T + 56, 400, 800, 52);
  ctx.textAlign = 'right'; fit(ctx, s.words.stampHead, W - 72, T + 56, 480, 600, 36);
  ctx.textAlign = 'left'; fit(ctx, `${s.dayShort}, ${s.clock}`, 72, T + 112, 936, 400, 36);
  ctx.fillStyle = INK.stamp[s.level]!; fit(ctx, s.head, 72, T + 196, 936, 800, 72);
  const rot = [-5, 4, 3, -4], rad = [104, 32, 32, 104];
  const order = [s.cars[0]!, s.cars[2]!, s.cars[1]!, s.cars[3]!]; // Causeway | Second Link, into JB then into Singapore
  const cell = (car: StoryModel['cars'][number]) => s.dirs[car.d === 'sg_to_jb' ? 0 : 1]!.rows[car.c === 'causeway' ? 0 : 1]!.cells;
  order.forEach((car, i) => {
    const x = 72 + (i % 2) * 488, y = T + 250 + Math.floor(i / 2) * 388, w = 440, h = 340, cx = x + w / 2;
    const col = INK.stamp[car.level]!;
    ctx.save(); ctx.translate(cx, y + h / 2); ctx.rotate((rot[i]! * Math.PI) / 180); ctx.translate(-cx, -(y + h / 2));
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, rad[i]!); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(x, y, w, h, rad[i]!); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x + 16, y + 16, w - 32, h - 32, Math.max(8, rad[i]! - 16)); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = col;
    fit(ctx, car.name, cx, y + 76, w - 72, 800, 36);
    fit(ctx, car.d === 'sg_to_jb' ? s.words.intoJb : s.words.intoSg, cx, y + 120, w - 72, 600, 36);
    const m = timeText(car);
    ctx.font = font(800, 96); const mw = ctx.measureText(m).width;
    ctx.font = font(600, 36); const minW = car.m == null ? 0 : ctx.measureText(` ${t.min}`).width;
    ctx.textAlign = 'left'; ctx.font = font(800, 96); ctx.fillText(m, cx - (mw + minW) / 2, y + 206);
    if (car.m != null) { ctx.font = font(600, 36); ctx.fillText(` ${t.min}`, cx - (mw + minW) / 2 + mw, y + 206); }
    ctx.textAlign = 'center';
    fit(ctx, car.word ? `${t.modeCar}, ${car.word}` : t.modeCar, cx, y + 256, w - 72, 800, 36);
    const [, mo, bu] = cell(car);
    fit(ctx, `${s.words.motoShort} ${num(mo!)}  ${t.modeBus} ${num(bu!)}`, cx, y + 300, w - 72, 600, 36);
    ctx.restore();
  });
  ctx.textAlign = 'left'; ctx.fillStyle = ink; wrap(ctx, s.words.stampNote, 72, B - 92, 480, 46, 600, 36);
  ctx.save(); ctx.translate(820, B - 90); ctx.rotate((-4 * Math.PI) / 180); ctx.translate(-820, -(B - 90));
  ctx.strokeStyle = BLUE; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(640, B - 168, 360, 152, 24); ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = BLUE; fit(ctx, s.words.tagShort, 820, B - 114, 320, 800, 36); fit(ctx, 'crosslah.app', 820, B - 46, 320, 800, 52);
  ctx.restore();
}

/** Paints a look at 1080 × 1920 (festive uses the festival found by the calendar). */
export function drawLook(ctx: Ctx, s: StoryModel, look: LookId, t: Dict, fest: FestId | null): void {
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.shadowBlur = 0;
  switch (look) {
    case 'night': return night(ctx, s, t);
    case 'strait': return strait(ctx, s, t);
    case 'big': return big(ctx, s, t);
    case 'flap': return flap(ctx, s, t);
    case 'kopi': return kopi(ctx, s, t);
    case 'stamp': return stamp(ctx, s, t);
    case 'festive': return drawFestive(ctx, s, t, fest ?? 'christmas');
    default: return classic(ctx, s, t);
  }
}
