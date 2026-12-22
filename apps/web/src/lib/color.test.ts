import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, INK_DARK, textOn } from './color';

describe('textOn', () => {
  it('picks dark ink on light colours and white on dark ones, both readable', () => {
    expect(textOn('#e8a317')).toBe(INK_DARK);
    expect(textOn('#7b3fa0')).toBe('#ffffff');
    expect(contrast(textOn('#e8a317'), '#e8a317')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(textOn('#7b3fa0'), '#7b3fa0')).toBeGreaterThanOrEqual(4.5);
  });
  it('knows black on white is 21:1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});

describe('journey strip numbers', () => {
  // the light theme's :root block, then the dark one
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const blocks = [...css.matchAll(/--leg-wait:[^}]*/g)].map((m) => m[0]);
  it('each leg colour has its number ink, chosen by textOn, in both themes', () => {
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const b of blocks) {
      for (const k of ['wait', 'ride', 'ciq', 'bridge', 'walk']) {
        const bg = b.match(new RegExp(`--leg-${k}: (#[0-9a-f]{6})`))?.[1];
        const ink = b.match(new RegExp(`--leg-${k}-ink: (#[0-9a-f]{6})`))?.[1];
        expect(ink, `--leg-${k}-ink`).toBe(textOn(bg!));
      }
    }
  });
});

describe('level text colours', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const tok = (from: number, name: string) => css.slice(from).match(new RegExp(`--${name}: (#[0-9a-f]{6})`))![1];
  it('read at 4.5:1 or more on the card and the page, in both themes', () => {
    const dark = css.indexOf("[data-theme='dark']");
    for (const at of [0, dark]) {
      for (const bg of [tok(at, 'surface'), tok(at, 'bg')]) {
        for (const l of [1, 2, 3, 4, 5]) expect(contrast(tok(at, `l${l}-ink`), bg), `l${l}-ink on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
