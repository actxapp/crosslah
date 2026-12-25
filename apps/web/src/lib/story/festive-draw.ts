// v1.6.8: the festive look, one layout in seven colourings, chosen by the calendar (lib/festive.ts). The decorations sit
// in the top band; national days use their colours only (no flag, crest or emblem).
import type { Dict } from '../i18n';
import type { StoryModel } from '../storycard';
import type { FestId } from '../festive';
import { H, SAFE_BOTTOM as B, SAFE_TOP as T, W, dot, ell, fit, inBox, pill, shape, type Ctx } from './paint';
import { table } from './looks-draw';

export interface FestColours { from: string; to: string; ink: string; sub: string; head: string; gold: string; line: string; pal: readonly string[] }
const pal = (sub: string, q: string, b: string, j: string) => [sub, q, q, b, j, j] as const;
export const FEST: Record<FestId, FestColours> = {
  cny: { from: '#b3261e', to: '#7d1414', ink: '#fff4e0', sub: '#f7d58a', head: '#ffd95e', gold: '#f0c14b', line: 'rgba(240,193,75,0.55)', pal: pal('#f7d58a', '#b9f0a8', '#ffd95e', '#ffb199') },
  raya: { from: '#17704a', to: '#0b3d27', ink: '#f6f1e4', sub: '#f0d68a', head: '#f6d36b', gold: '#e0b54a', line: 'rgba(224,181,74,0.55)', pal: pal('#f0d68a', '#b9f0a8', '#f6d36b', '#ffad8f') },
  deepavali: { from: '#5a2a86', to: '#2e1247', ink: '#fbf2ff', sub: '#ffcf8a', head: '#ffc14d', gold: '#ff9f1c', line: 'rgba(255,159,28,0.55)', pal: pal('#ffcf8a', '#b9f0a8', '#ffc14d', '#ffad8f') },
  christmas: { from: '#1d5a42', to: '#123b2c', ink: '#f6f1e4', sub: '#f3d98f', head: '#f2d06b', gold: '#e0b54a', line: 'rgba(224,181,74,0.5)', pal: pal('#f3d98f', '#a6e3a1', '#f2d06b', '#ff9a76') },
  newyear: { from: '#1b2f5e', to: '#0b1530', ink: '#f4f6ff', sub: '#f3d98f', head: '#ffd95e', gold: '#e0b54a', line: 'rgba(224,181,74,0.5)', pal: pal('#f3d98f', '#b9f0a8', '#ffd95e', '#ffad8f') },
  sg_national: { from: '#d01c35', to: '#8f0b20', ink: '#ffffff', sub: '#ffe3e6', head: '#ffffff', gold: '#ffffff', line: 'rgba(255,255,255,0.55)', pal: pal('#ffe3e6', '#d7ffc9', '#ffe066', '#ffd0c2') },
  merdeka: { from: '#133f8f', to: '#071d45', ink: '#ffffff', sub: '#ffe27a', head: '#ffcc00', gold: '#ffcc00', line: 'rgba(255,204,0,0.5)', pal: pal('#ffe27a', '#b9f0a8', '#ffcc00', '#ffad8f') },
};

const burst = (x: number, y: number, r: number) =>
  [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
    return `M${x + c * r * 0.4} ${y + s * r * 0.4}L${x + c * r} ${y + s * r}`;
  }).join('');

/** The background, the gold frame and the festival's decoration in the top band. */
export function festBackground(ctx: Ctx, fest: FestId) {
  const f = FEST[fest];
  const g = ctx.createRadialGradient(W / 2, 0, 0, W / 2, 0, H * 0.75);
  g.addColorStop(0, f.from); g.addColorStop(1, f.to);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = f.gold; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(32, 32, W - 64, H - 64, 40); ctx.stroke();
  inBox(ctx, 0, 0, 4, 0, 0, () => {
    if (fest === 'cny') {
      shape(ctx, 'M0 6H270M60 6v8M210 6v8', { stroke: '#f0c14b', width: 1.5 });
      for (const x of [60, 210]) {
        shape(ctx, ell(x, 30, 17, 15), { fill: '#e23b2e', stroke: '#f0c14b', width: 1.5 });
        shape(ctx, `M${x - 12} 30h24M${x} 15v30`, { stroke: '#f0c14b', width: 0.8 });
        shape(ctx, `M${x - 3} 46h6l-1 10h-4z`, { fill: '#f0c14b' });
      }
      for (const [x, y, r] of [[120, 20, 3], [135, 14, 3.5], [150, 22, 3]]) shape(ctx, dot(x!, y!, r!), { fill: '#f7c6c6' });
    } else if (fest === 'raya') {
      for (const x of [48, 222]) {
        shape(ctx, `M${x} 6v8`, { stroke: '#e0b54a', width: 1 });
        shape(ctx, `M${x} 14l14 14-14 14-14-14z`, { fill: '#e0b54a', stroke: '#0b3d27', width: 1 });
        shape(ctx, `M${x - 7} 21l14 14M${x + 7} 21l-14 14`, { stroke: '#0b3d27', width: 1 });
      }
      for (let x = 70; x < 200; x += 12) shape(ctx, `M${x} 52l6-6 6 6`, { stroke: 'rgba(240,205,115,0.6)', width: 1.2 });
    } else if (fest === 'deepavali') {
      for (let y = 4; y < 60; y += 11) for (let x = 4; x < 270; x += 11) shape(ctx, dot(x, y, 1.2), { fill: 'rgba(255,159,28,0.45)' });
      for (const x of [70, 125, 180]) {
        shape(ctx, `M${x} 40q10 8 20 0z`, { fill: '#ff9f1c' });
        shape(ctx, `M${x + 10} 38q-4-7 0-14q4 7 0 14z`, { fill: '#ffd166' });
      }
    } else if (fest === 'christmas') {
      inBox(ctx, 20, 10, 230 / 270, 0, 0, () => {
        shape(ctx, 'M0 8 Q 67 40 135 22 T 270 10', { stroke: '#e0b54a', width: 1 });
        for (const [x, y, r, c] of [[34, 20, 5, '#d6453d'], [80, 28, 4, '#e0b54a'], [132, 23, 5, '#d6453d'], [184, 17, 4, '#e0b54a'], [232, 13, 5, '#d6453d']] as const) shape(ctx, dot(x, y, r), { fill: c });
      });
    } else {
      // New Year (gold), Singapore National Day (white on red), Hari Merdeka (yellow on navy, with red-white stripes)
      if (fest === 'merdeka') for (let y = 0; y < 14; y += 4) { ctx.fillStyle = '#d7263d'; ctx.fillRect(0, y, 270, 2); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + 2, 270, 2); }
      const c = fest === 'newyear' ? '#f3d98f' : fest === 'sg_national' ? '#ffffff' : '#ffcc00';
      shape(ctx, burst(58, 34, 20) + burst(206, 30, 16) + burst(134, 24, 10), { stroke: c, width: 1.6 });
    }
  });
}

/** The festive picture of today's times. */
export function drawFestive(ctx: Ctx, s: StoryModel, t: Dict, fest: FestId): void {
  const f = FEST[fest];
  festBackground(ctx, fest);
  ctx.textAlign = 'left'; ctx.fillStyle = f.ink; fit(ctx, 'crosslah!', 80, T + 56, 420, 800, 56);
  ctx.textAlign = 'right'; ctx.fillStyle = f.sub; fit(ctx, `${s.dayShort}, ${s.clock}`, W - 80, T + 52, 460, 400, 36);
  ctx.textAlign = 'left'; ctx.fillStyle = f.sub; fit(ctx, s.words.greet[fest], 80, T + 124, 920, 800, 48);
  ctx.fillStyle = f.head; fit(ctx, s.head, 80, T + 212, 920, 800, 76);
  table(ctx, s, { x: 80, w: 920, y: T + 240, cols: [184, 184, 184], align: 'center', modes: [t.modeCar, t.modeMoto, t.modeBus], headInk: f.sub, nameInk: f.ink, line: f.line, pal: f.pal, headH: 72, rowH: 104, numPx: [68, 56, 56] });
  ctx.textAlign = 'left'; ctx.fillStyle = f.sub; fit(ctx, s.words.tagShort, 80, B - 40, 440, 400, 36);
  pill(ctx, { right: W - 80 }, B - 56, 'crosslah.app', 44, { line: f.gold, ink: f.ink });
}
