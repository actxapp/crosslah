import { describe, expect, it } from 'vitest';
import { defaultLook, lookList, LOOKS } from './looks';

describe('lookList', () => {
  it('the seven looks on a normal day', () => {
    expect(lookList(null)).toEqual(['classic', 'night', 'strait', 'big', 'flap', 'kopi', 'stamp']);
    expect(LOOKS).toHaveLength(7);
  });
  it('festive first inside a window', () => {
    const l = lookList('cny');
    expect(l[0]).toBe('festive');
    expect(l).toHaveLength(8);
  });
});

describe('defaultLook', () => {
  it('festive wins inside its window', () => expect(defaultLook('cny', 'kopi', 'light')).toBe('festive'));
  it('else the look this phone last used', () => expect(defaultLook(null, 'kopi', 'light')).toBe('kopi'));
  it('a look that no longer exists falls back to the theme', () => expect(defaultLook(null, 'sticker', 'dark')).toBe('night'));
  it('festive saved after its window falls back', () => expect(defaultLook(null, 'festive', 'light')).toBe('classic'));
  it('nothing saved: Classic in light, Night in dark', () => {
    expect(defaultLook(null, null, 'light')).toBe('classic');
    expect(defaultLook(null, undefined, 'dark')).toBe('night');
  });
});

describe('defaultLook for My crossing', () => {
  const TRIP = ['classic', 'night', 'big', 'flap', 'kopi', 'stamp'] as const;
  it('a look My crossing does not have (Strait map) falls back to the theme', () => expect(defaultLook(null, 'strait', 'light', [...TRIP])).toBe('classic'));
  it('a look it has is kept', () => expect(defaultLook(null, 'kopi', 'dark', [...TRIP])).toBe('kopi'));
});
