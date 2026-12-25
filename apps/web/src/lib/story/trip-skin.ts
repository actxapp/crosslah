// v1.6.8: the looks for a picture of one crossing ("My crossing", live or finished). Each look gives its background,
// colours and footer; the picture draws its own content on top. Strait map is not offered here (it maps all four trips).
import type { FestId } from '../festive';
import type { LookId } from './looks';
import { BLUE, H, SAFE_BOTTOM as B, W, box, ell, fit, font, inBox, pill, shape, wordmark, wrap, type Ctx } from './paint';
import { FEST, festBackground } from './festive-draw';

export const TRIP_LOOKS: LookId[] = ['classic', 'night', 'big', 'flap', 'kopi', 'stamp'];
export const tripLookList = (fest: FestId | null): LookId[] => (fest ? ['festive', ...TRIP_LOOKS] : [...TRIP_LOOKS]);

export interface Skin {
  /** text, quieter text, the accent (title, the stage bar), the empty bar, the panel behind the stages (or none) */
  ink: string; sub: string; accent: string; track: string; panel: string | null; x: number;
}

/** Paints the look's background (and its top-band decoration) and gives the colours to draw with. */
export function skin(ctx: Ctx, look: LookId, fest: FestId | null): Skin {
  switch (look) {
    case 'night': {
      const g = ctx.createRadialGradient(W / 2, H * 0.1, 0, W / 2, H * 0.1, W * 1.2);
      g.addColorStop(0, '#13294a'); g.addColorStop(0.62, '#0a1828'); g.addColorStop(1, '#0a1828');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      return { ink: '#f2f5f8', sub: '#9fb2c6', accent: '#f2c94c', track: '#1c324a', panel: null, x: 72 };
    }
    case 'big':
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      return { ink: '#0e1b2b', sub: '#4a5a6b', accent: BLUE, track: '#dce3e9', panel: null, x: 72 };
    case 'flap':
      ctx.fillStyle = '#121417'; ctx.fillRect(0, 0, W, H);
      return { ink: '#f2f2f2', sub: '#a7b0ba', accent: '#f5c542', track: '#2a2f37', panel: null, x: 64 };
    case 'kopi': {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#e6e3dc'); g.addColorStop(0.38, '#f6f5f1'); g.addColorStop(0.58, '#e0ddd5'); g.addColorStop(1, '#f3f2ee');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < 208; y += 68) for (let x = 0; x < W; x += 68) { ctx.fillStyle = ((x + y) / 68) % 2 ? '#f4f4ef' : '#1f6b4a'; ctx.fillRect(x, y, 68, 68); }
      return { ink: '#1d1d1d', sub: '#5a5448', accent: '#c0261d', track: '#e4dfd3', panel: '#fbfaf6', x: 96 };
    }
    case 'stamp': {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#e9f1eb'); g.addColorStop(1, '#dce8e2');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(29,107,69,0.08)';
      for (let r = 28; r < 1500; r += 28) { ctx.beginPath(); ctx.arc(240, 340, r, 0, Math.PI * 2); ctx.stroke(); }
      return { ink: '#16302a', sub: '#3d5a52', accent: '#1d6b45', track: '#cfe0d7', panel: null, x: 96 };
    }
    case 'festive': {
      const f = FEST[fest ?? 'christmas'];
      festBackground(ctx, fest ?? 'christmas');
      return { ink: f.ink, sub: f.sub, accent: f.head, track: 'rgba(255,255,255,0.16)', panel: null, x: 80 };
    }
    default:
      ctx.fillStyle = '#f3f6f8'; ctx.fillRect(0, 0, W, H);
      return { ink: '#0e1b2b', sub: '#4a5a6b', accent: BLUE, track: '#dce3e9', panel: '#ffffff', x: 64 };
  }
}

/** The frame around the content, for the looks that have one (Kopi's red board, Passport's double-ruled stamp). */
export function frame(ctx: Ctx, look: LookId, top: number, bottom: number) {
  if (look === 'kopi') {
    ctx.strokeStyle = '#c0261d'; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(62, top, W - 124, bottom - top, 32); ctx.stroke();
  } else if (look === 'stamp') {
    ctx.save(); ctx.translate(W / 2, (top + bottom) / 2); ctx.rotate((-2 * Math.PI) / 180); ctx.translate(-W / 2, -(top + bottom) / 2);
    ctx.strokeStyle = '#1d6b45'; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(66, top, W - 132, bottom - top, 48); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(82, top + 16, W - 164, bottom - top - 32, 36); ctx.stroke();
    ctx.restore();
  }
}

/** Minutes drawn big: split-flap tiles on Departures, plain digits elsewhere; returns the width used. */
export function bigMinutes(ctx: Ctx, look: LookId, sk: Skin, n: number, x: number, base: number, px: number): number {
  if (look !== 'flap') { ctx.textAlign = 'left'; ctx.fillStyle = sk.ink; ctx.font = font(800, px); ctx.fillText(String(n), x, base); return ctx.measureText(String(n)).width; }
  const w = px * 0.62, h = w * 1.4, gap = 10;
  let dx = x;
  for (const ch of String(n)) {
    box(ctx, dx, base - h * 0.82, w, h, w * 0.14, '#262b33');
    ctx.fillStyle = '#0b0d10'; ctx.fillRect(dx, base - h * 0.82 + h / 2 - 2, w, 4);
    ctx.textAlign = 'center'; ctx.fillStyle = sk.accent; ctx.font = font(800, Math.round(w));
    ctx.fillText(ch, dx + w / 2, base - h * 0.82 + h / 2 + w * 0.36);
    dx += w + gap;
  }
  ctx.textAlign = 'left';
  return dx - gap - x;
}

/** The foot of the picture: the address in the look's own way, the tag line above it. */
export function footer(ctx: Ctx, look: LookId, fest: FestId | null, sk: Skin, tag: string, tagShort: string) {
  ctx.textAlign = 'left';
  switch (look) {
    case 'night': case 'flap':
      ctx.fillStyle = sk.sub; fit(ctx, look === 'flap' ? tagShort : tag, sk.x, B - 20, 520, 400, 36);
      ctx.textAlign = 'right'; ctx.fillStyle = look === 'flap' ? '#f5c542' : '#ffc845'; fit(ctx, 'crosslah.app', W - sk.x, B - 20, 400, 800, 60);
      return;
    case 'big':
      ctx.fillStyle = sk.ink; ctx.fillRect(72, B - 86, 936, 8);
      fit(ctx, tagShort, 72, B - 20, 500, 600, 36);
      ctx.textAlign = 'right'; ctx.fillStyle = BLUE; fit(ctx, 'crosslah.app', W - 72, B - 20, 420, 800, 56);
      return;
    case 'kopi':
      inBox(ctx, 64, B - 160, 3.2, 0, 0, () => {
        shape(ctx, ell(28, 38, 26, 5), { fill: '#ffffff', stroke: '#b8b1a3', width: 1 });
        shape(ctx, 'M12 12h32l-3 22a4 4 0 0 1-4 3H19a4 4 0 0 1-4-3z', { fill: '#ffffff', stroke: '#b8b1a3', width: 1 });
        shape(ctx, ell(28, 12, 16, 3.5), { fill: '#6b3f22' });
        shape(ctx, 'M44 16c8 0 8 10 0 10', { stroke: '#b8b1a3', width: 2.5 });
      });
      ctx.fillStyle = sk.ink; fit(ctx, tag, 280, B - 92, 736, 600, 36);
      ctx.fillStyle = '#c0261d'; fit(ctx, 'crosslah.app', 280, B - 24, 736, 800, 60);
      return;
    case 'stamp':
      ctx.fillStyle = sk.ink; wrap(ctx, tagShort, 96, B - 60, 480, 46, 600, 36);
      ctx.save(); ctx.translate(820, B - 90); ctx.rotate((-4 * Math.PI) / 180); ctx.translate(-820, -(B - 90));
      ctx.strokeStyle = BLUE; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(640, B - 168, 360, 152, 24); ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = BLUE; fit(ctx, 'crosslah.app', 820, B - 76, 320, 800, 52);
      ctx.restore();
      return;
    case 'festive': {
      const f = FEST[fest ?? 'christmas'];
      ctx.fillStyle = f.sub; fit(ctx, tagShort, 80, B - 40, 440, 400, 36);
      pill(ctx, { right: W - 80 }, B - 56, 'crosslah.app', 44, { line: f.gold, ink: f.ink });
      return;
    }
    default: {
      const mid = B - 104;
      wordmark(ctx, 64, mid + 18, 52, sk.ink, 0);
      pill(ctx, { right: W - 64 }, mid, 'crosslah.app', 44, { bg: BLUE, ink: '#ffffff' });
      ctx.fillStyle = sk.sub; fit(ctx, tag, 64, B - 12, 952, 600, 36);
    }
  }
}
