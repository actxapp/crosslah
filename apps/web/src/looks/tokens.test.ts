// The colours of every look, read from the style files themselves (v2.0.0): enough contrast to read, the five jam levels kept
// apart for colour-blind people too, and no look's rules reaching into another look.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '../lib/color';
import { LOOK_IDS, LOOKS } from '../lib/looks';

type Vars = Record<string, string>;
const css = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** the rules of a file, top level only: [what it applies to, what is inside] */
function rules(s: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0, from = 0, open = 0, quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') { if (!depth++) open = i; }
    else if (ch === '}' && !--depth) { out.push([s.slice(from, open).trim(), s.slice(open + 1, i)]); from = i + 1; }
  }
  return out;
}
/** the selectors of a rule, one by one: a comma inside brackets is not between two of them */
function parts(sel: string): string[] {
  const out = ['']; let deep = 0;
  for (const ch of sel) { if (ch === '(') deep++; if (ch === ')') deep--; if (ch === ',' && !deep) out.push(''); else out[out.length - 1] += ch; }
  return out.map((x) => x.trim());
}
/** the variables set directly in a rule, not those of a rule inside it */
function vars(body: string): Vars {
  let flat = '', depth = 0;
  for (const ch of body.replace(/"[^"]*"/g, '""')) { if (ch === '{') depth++; else if (ch === '}') { depth--; flat += ';'; } else if (!depth) flat += ch; }
  return Object.fromEntries([...flat.matchAll(/(?:^|[;\s])(--[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
}
const BASE = [...rules(css('../styles.css')), ...rules(css('./base.css')), ...rules(css('./tabs.css'))];
/** a look's variables as the browser ends up with them: the ground, then the look's own, light before dark */
function tokens(look: string, dark: boolean): (v: string) => string {
  const own = look === 'classic' ? [] : rules(css(`./${look}.css`)), is = (sel: string, want: string) => sel.split(',').some((x) => x.trim() === want);
  const pick = (from: [string, string][], ...sel: string[]) => sel.flatMap((w) => from.filter(([x]) => is(x, w)).map(([, b]) => vars(b)));
  const all: Vars = Object.assign({}, ...pick(BASE, ':root', '[data-theme]', ...(dark ? ["[data-theme='dark']"] : [])), ...pick(own, `html[data-look='${look}']`, ...(dark ? [`html[data-look='${look}'][data-theme='dark']`] : [])));
  const get = (v: string, deep = 0): string => { const x = all[v], to = x && /^var\((--[\w-]+)\)$/.exec(x)?.[1]; return to && deep < 9 ? get(to, deep + 1) : x ?? ''; };
  return (v) => { const x = get(v); if (!/^#[0-9a-f]{6}$/i.test(x)) throw new Error(`${look} ${v}: "${x}" is not a plain colour`); return x; };
}

// how two colours look, for usual sight and for full red and green blindness (Machado 2009); distance is CIE76, as in levelcolors.test.ts
const lin = (h: string) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const lab = (c: number[]) => {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), dot = (a: number, b: number, d: number) => a * c[0]! + b * c[1]! + d * c[2]!;
  const x = f(dot(0.4124, 0.3576, 0.1805) / 0.9505), y = f(dot(0.2126, 0.7152, 0.0722)), z = f(dot(0.0193, 0.1192, 0.9505) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const SIGHT = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
const seen = (h: string, m: number[][]) => lab(m.map((r) => Math.max(0, r.reduce((a, x, i) => a + x * lin(h)[i]!, 0))));
const five = (v: string) => [1, 2, 3, 4, 5].map((l) => `--${v}${l}`);

describe.each(LOOK_IDS.flatMap((look) => [{ look, dark: false }, { look, dark: true }]))('$look, dark: $dark', ({ look, dark }) => {
  const c = tokens(look, dark);
  const low = (list: [ink: string, on: string, need: number][]) => list.map(([i, on, need]) => ({ i, on, need, is: +contrast(c(i), c(on)).toFixed(2) })).filter((x) => x.is < x.need);

  it('text reads on the page and on a card (4.5:1)', () => {
    expect(low(['--ink', '--ink-2', '--accent'].flatMap((i) => [[i, '--bg', 4.5], [i, '--surface', 4.5]] as [string, string, number][]))).toEqual([]);
    expect(low(five('l').map((l) => [`${l}-ink`, '--surface', 4.5]))).toEqual([]);
  });
  it('words on a button, a chip, a level colour and a tab', () => {
    expect(low([['--accent-ink', '--accent', 4.5], ...five('f').map((f): [string, string, number] => [f === '--f3' ? '--f3-ink' : '--f-ink', f, 4.5])])).toEqual([]);
    if (look !== 'classic') expect(low([['--chip-ink', '--chip', 4.5], ['--tab-on-ink', '--tab-on', 4.5], ['--hd-ink', '--hd-bg', 4.5]])).toEqual([]);
  });
  it('the jam colours stand out from a card (3:1)', () => expect(low(five('l').map((l) => [l, '--surface', 3]))).toEqual([]));
  // the dark set every look shares has been on the map, the board and the share pictures since December 2026: its closest pairs
  // (Normal with Busy, Normal with Jammed) measure 8 to 9.2, and a word always stands beside them. A look's own fills need 10
  it.each(Object.entries(SIGHT))('%s sight: every two jam levels are told apart', (_, m) => {
    const near = (['l', 'f'] as const).flatMap((v) => { const need = dark && (v === 'l' || c('--f1') === c('--l1')) ? 8 : 10, q = five(v).map((x) => ({ x, at: seen(c(x), m) })); return q.flatMap((a, i) => q.slice(i + 1).map((b) => ({ pair: `${a.x} ${b.x}`, far: +Math.hypot(...a.at.map((n, k) => n - b.at[k]!)).toFixed(1) })).filter((x) => x.far < need)); });
    expect(near).toEqual([]);
  });
  // Classic's differ a little from its page, as they did before v2
  if (look !== 'classic') it('the page colours painted before the app opens are the look\'s own', () => {
    expect([LOOKS[look].bg[dark ? 1 : 0], LOOKS[look].ink[dark ? 1 : 0]]).toEqual([c('--bg'), c('--ink')]);
  });
});

describe.each(LOOK_IDS.filter((x) => x !== 'classic'))('%s.css', (look) => {
  it('every rule is under its own look', () => {
    const own = `html[data-look='${look}']`, out: string[] = [];
    const walk = (s: string) => { for (const [sel, body] of rules(s)) { if (/^@(media|supports)/.test(sel)) walk(body); else if (!/^@(font-face|keyframes)/.test(sel) && !parts(sel).every((x) => x.startsWith(own))) out.push(sel); } };
    walk(css(`./${look}.css`));
    expect(out).toEqual([]);
  });
});
