import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOKS, LOOK_IDS, applyFrame, firstPaint, readLook, readTabs, tabStyle } from './looks';

/** runs the first-paint script of index.html against a made-up page */
function paint(store: Record<string, string> | 'blocked', systemDark = false) {
  const root = { dataset: {} as Record<string, string>, style: { v: {} as Record<string, string>, setProperty(k: string, x: string) { this.v[k] = x; } } };
  const meta = { content: '', setAttribute(_: string, v: string) { this.content = v; } };
  const g = {
    document: { documentElement: root, querySelector: () => meta },
    localStorage: { getItem: (k: string) => { if (store === 'blocked') throw new Error('blocked'); return store[k] ?? null; } },
    matchMedia: () => ({ matches: systemDark }),
  };
  new Function('document', 'localStorage', 'matchMedia', 'window', firstPaint())(g.document, g.localStorage, g.matchMedia, g);
  const { look, theme, tabs } = root.dataset;
  return { look, theme, tabs, themeColor: meta.content, vars: root.style.v };
}

describe('the list of looks', () => {
  it('Strait is what everyone sees first, Classic comes last', () => {
    expect(DEFAULT_LOOK).toBe('strait');
    expect(LOOK_IDS).toEqual(['strait', 'gantry', 'answer', 'passport', 'shophouse', 'dial', 'classic']);
  });
  it('each look has its own tab style', () => {
    expect(LOOK_IDS.map((id) => LOOKS[id].tabs)).toEqual(['float', 'bar', 'words', 'bar', 'bar', 'round', 'glass']);
    expect(tabStyle('strait', 'look')).toBe('float');
    expect(tabStyle('strait', 'round')).toBe('round');
  });
  it('anything else in storage is no choice', () => {
    for (const x of ['neon', '', null, '"gantry"', 'toString', '__proto__']) expect(readLook(x), String(x)).toBeNull();
    expect(readLook('gantry')).toBe('gantry');
    for (const x of ['x', null, 'glass']) expect(readTabs(x), String(x)).toBe('look');
    expect(readTabs('words')).toBe('words');
  });
});

describe('before the first paint', () => {
  it('nothing chosen: Strait, the phone\'s light or dark, its own tabs', () => {
    expect(paint({})).toMatchObject({ look: 'strait', theme: 'light', tabs: 'float', themeColor: LOOKS.strait.bg[0], vars: { '--sp-bg': LOOKS.strait.bg[0], '--sp-ink': LOOKS.strait.ink[0] } });
    expect(paint({}, true)).toMatchObject({ look: 'strait', theme: 'dark', themeColor: LOOKS.strait.bg[1] });
  });
  it('the saved choices are there from the start', () => {
    expect(paint({ 'bp.look': 'gantry', 'bp.theme': 'dark' })).toMatchObject({ look: 'gantry', theme: 'dark', tabs: 'bar', themeColor: '#12171b' });
    expect(paint({ 'bp.look': 'classic', 'bp.theme': 'light', 'bp.tabs': 'round' }, true)).toMatchObject({ look: 'classic', theme: 'light', tabs: 'round', themeColor: '#f6f8fb' });
  });
  it('the phone\'s own bar takes the colour of what is next to it: the page, or a header of its own colour', () => {
    expect(paint({ 'bp.look': 'passport', 'bp.theme': 'light' })).toMatchObject({ themeColor: '#74182a', vars: { '--sp-bg': '#e6dfea' } });
    expect(paint({ 'bp.look': 'passport', 'bp.theme': 'dark' })).toMatchObject({ themeColor: '#4f0f1c', vars: { '--sp-bg': '#1c1a28' } });
  });
  it('blocked storage or junk in it: Strait', () => {
    expect(paint('blocked', true)).toMatchObject({ look: 'strait', theme: 'dark', tabs: 'float' });
    expect(paint({ 'bp.look': 'neon', 'bp.tabs': 'glass', 'bp.theme': 'blue' })).toMatchObject({ look: 'strait', theme: 'light', tabs: 'float' });
  });
  it('the app sets exactly what the script sets', () => {
    for (const look of LOOK_IDS) for (const theme of ['light', 'dark'] as const) for (const tabs of ['look', 'words'] as const) {
      const root = { dataset: {} as Record<string, string> }, meta = { content: '', setAttribute(_: string, v: string) { this.content = v; } };
      applyFrame({ look, theme, tabs }, root, meta);
      const p = paint({ 'bp.look': look, 'bp.theme': theme, 'bp.tabs': tabs });
      expect({ ...root.dataset, themeColor: meta.content }).toEqual({ look: p.look, theme: p.theme, tabs: p.tabs, themeColor: p.themeColor });
    }
  });
});
