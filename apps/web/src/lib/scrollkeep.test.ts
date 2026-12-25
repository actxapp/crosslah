import { describe, expect, it } from 'vitest';
import { ScrollKeep } from './scrollkeep';

describe('ScrollKeep: Back returns to where you were, a new visit starts at the top', () => {
  it('a new entry (no stamp) opens at the top and is stamped', () => {
    const k = new ScrollKeep();
    const a = k.arrive(null);
    expect(a.y).toBe(0);
    expect(a.fresh).toBe(true);
    expect(typeof a.id).toBe('number');
  });
  it('Back to an entry gives the place it was left at', () => {
    const k = new ScrollKeep();
    const now = k.arrive(null);
    k.save(700);
    const cams = k.arrive(null);
    k.save(120);
    const back = k.arrive(now.id);
    expect(back).toMatchObject({ y: 700, fresh: false, id: now.id });
    expect(k.arrive(cams.id).y).toBe(120);
  });
  it('the same page opened again by a tap is a new entry, so it starts at the top', () => {
    const k = new ScrollKeep();
    k.arrive(null); k.save(500);
    k.arrive(null);
    expect(k.arrive(null).y).toBe(0);
  });
  it('a stamp from before a reload (not in memory) opens at the top and never collides with a new one', () => {
    const k = new ScrollKeep();
    const old = k.arrive(41);
    expect(old.y).toBe(0);
    expect(k.arrive(null).id).not.toBe(41);
  });
});
