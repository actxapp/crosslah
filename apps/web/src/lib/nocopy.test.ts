import { describe, expect, it } from 'vitest';
import { blocked, copyText, noCopy } from './nocopy';

// a stand-in for an element: closest() finds an editable ancestor or not
const el = (editable: boolean) => ({ closest: (s: string) => (editable && /input/.test(s) ? {} : null) });

describe('blocked', () => {
  it('stops copy, cut, the long-press / right-click menu, selecting and dragging on the page', () => {
    for (const type of ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart']) expect(blocked(type, el(false))).toBe(true);
  });
  it('leaves typing fields alone (the converter and feedback boxes still select, copy and paste)', () => {
    for (const type of ['copy', 'cut', 'contextmenu', 'selectstart']) expect(blocked(type, el(true))).toBe(false);
  });
  it('never blocks paste or other events', () => {
    expect(blocked('paste', el(false))).toBe(false);
    expect(blocked('click', el(false))).toBe(false);
  });
  it('a target that is not an element (text node, window) counts as the page', () => {
    expect(blocked('copy', null)).toBe(true);
  });
});

describe('noCopy (review fix)', () => {
  it('stops the copy without emptying what the person already had on their clipboard', () => {
    const on: Record<string, (e: unknown) => void> = {};
    noCopy({ addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; } } as never);
    let set = 0, stopped = 0;
    on.copy!({ target: { closest: () => null }, preventDefault: () => { stopped++; }, clipboardData: { setData: () => { set++; } } });
    expect(stopped).toBe(1);
    expect(set).toBe(0);
  });
});

describe('copyText (review fix: in-app browsers with no clipboard API)', () => {
  const fakeDoc = (ok: boolean) => {
    const made: { value: string; removed: boolean }[] = [];
    return {
      made,
      doc: {
        createElement: () => { const el = { value: '', removed: false, setAttribute() {}, style: {}, select() {}, remove() { el.removed = true; } }; made.push(el); return el; },
        body: { appendChild() {} },
        execCommand: () => ok,
      },
    };
  };
  it('uses the clipboard API when it works', async () => {
    let got = '';
    const { doc, made } = fakeDoc(true);
    expect(await copyText('https://crosslah.app/', { writeText: async (t: string) => { got = t; } }, doc as never)).toBe(true);
    expect(got).toBe('https://crosslah.app/');
    expect(made).toHaveLength(0);
  });
  it('falls back to a hidden text box when the API is missing or refused', async () => {
    const { doc, made } = fakeDoc(true);
    expect(await copyText('https://crosslah.app/', undefined, doc as never)).toBe(true);
    expect(made[0]!.value).toBe('https://crosslah.app/');
    expect(made[0]!.removed).toBe(true);
    const r = fakeDoc(true);
    expect(await copyText('x', { writeText: async () => { throw new Error('no'); } }, r.doc as never)).toBe(true);
  });
  it('says so when nothing worked', async () => {
    expect(await copyText('x', undefined, fakeDoc(false).doc as never)).toBe(false);
  });
});
