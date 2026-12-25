import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchNear } from './near';

type Cb = (entries: { isIntersecting: boolean }[]) => void;
const made: { cb: Cb; opts: Record<string, string>; el: unknown; off: boolean }[] = [];
class FakeObserver {
  me: (typeof made)[number];
  constructor(cb: Cb, opts: Record<string, string>) { this.me = { cb, opts, el: null, off: false }; made.push(this.me); }
  observe(el: unknown) { this.me.el = el; }
  disconnect() { this.me.off = true; }
}
afterEach(() => { made.length = 0; vi.unstubAllGlobals(); });
const box = {} as Element;

describe('watchNear', () => {
  it('says when a box comes near the screen, and when it leaves again', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const said: boolean[] = [];
    watchNear(box, (n) => said.push(n));
    expect(made[0].el).toBe(box);
    expect(said).toEqual([]); // nothing is loaded before the browser has answered
    made[0].cb([{ isIntersecting: false }]);
    made[0].cb([{ isIntersecting: true }]);
    made[0].cb([{ isIntersecting: false }]);
    expect(said).toEqual([false, true, false]);
  });
  it('goes by the newest answer when several come at once (a fast scroll)', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const said: boolean[] = [];
    watchNear(box, (n) => said.push(n));
    made[0].cb([{ isIntersecting: false }, { isIntersecting: true }]);
    expect(said).toEqual([true]);
  });
  it('starts about one card early, down the page and along a sideways row', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    watchNear(box, () => {});
    expect(made[0].opts).toEqual({ rootMargin: '300px 0px', scrollMargin: '0px 200px' });
  });
  it('stops watching when told to', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    watchNear(box, () => {})();
    expect(made[0].off).toBe(true);
  });
  it('a browser that cannot watch gets every picture at once', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const said: boolean[] = [];
    watchNear(box, (n) => said.push(n));
    expect(said).toEqual([true]);
  });
});

describe('every picture has a fixed size', () => {
  const files = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true });
  const imgs = Object.entries(files).flatMap(([f, code]) => [...code.matchAll(/<img\b[\s\S]*?\/>/g)].map((m) => ({ f, tag: m[0] })));
  it('finds the pictures', () => expect(imgs.length).toBeGreaterThan(2));
  it('gives its width and height', () => {
    expect(imgs.filter(({ tag }) => !/\{\.\.\.FRAME_SIZE\}|width=.*height=/s.test(tag))).toEqual([]);
  });
});
