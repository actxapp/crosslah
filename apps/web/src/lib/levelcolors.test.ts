// The five level colours must stay apart for people with red-green colour blindness (review, 25 Dec 2026): in light mode
// Busy and Jammed came out almost the same. Distances are CIE76 after the Machado (2009) full-strength simulation.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const block = (sel: string) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
const vars = (b: string) => [1, 2, 3, 4, 5].map((l) => new RegExp(`--l${l}: (#[0-9a-f]{6})`).exec(b)![1]!);
const LIGHT = vars(block(":root, [data-theme='light']"));
type V = number[];
const lin = (h: string): V => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const lab = ([r, g, b]: V): V => {
  const x = f((0.4124 * r! + 0.3576 * g! + 0.1805 * b!) / 0.9505), y = f(0.2126 * r! + 0.7152 * g! + 0.0722 * b!), z = f((0.0193 * r! + 0.1192 * g! + 0.9505 * b!) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const SEE: Record<string, V[] | null> = {
  usual: null,
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
const as = (m: V[] | null, c: V) => (m ? m.map((r) => Math.max(0, r.reduce((s, x, i) => s + x * c[i]!, 0))) : c);

describe('level colours (light)', () => {
  for (const [name, m] of Object.entries(SEE)) {
    it(`${name}: every pair of levels is told apart`, () => {
      const q = LIGHT.map((h) => lab(as(m, lin(h))));
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
        expect(Math.hypot(...q[i]!.map((v, k) => v - q[j]![k]!)), `${LIGHT[i]} ${LIGHT[j]}`).toBeGreaterThanOrEqual(10);
      }
    });
  }
  it('stand out from a white card (3:1)', () => {
    for (const h of LIGHT) { const [r, g, b] = lin(h); expect(1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05), h).toBeGreaterThanOrEqual(3); }
  });
  it('the map draws the same five colours', () => {
    const map = readFileSync(new URL('../views/MapView.tsx', import.meta.url), 'utf8');
    for (const h of LIGHT) expect(map).toContain(h);
  });
});
