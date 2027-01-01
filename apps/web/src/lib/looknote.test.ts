import { describe, expect, it } from 'vitest';
import { noteDue, usedBefore } from './looknote';

describe('"crosslah! has a new look."', () => {
  it('only for people who used crosslah! before, and only on three visits', () => {
    expect(noteDue({ used: false, seen: null, look: null })).toBe(false);
    for (const seen of [null, '1', '2']) expect(noteDue({ used: true, seen, look: null }), String(seen)).toBe(true);
    expect(noteDue({ used: true, seen: '3', look: null })).toBe(false);
    expect(noteDue({ used: true, seen: 'done', look: null })).toBe(false);
  });
  it('not for someone who has already picked a look', () => {
    expect(noteDue({ used: true, seen: null, look: 'classic' })).toBe(false);
  });
  it('a new visitor stays a new visitor on the next visits', () => {
    // the first visit of v2 writes the note's own mark, so what that visit leaves behind does not count as "used before"
    expect(usedBefore({ 'bp.dirHint': '1' })).toBe(true);
    expect(usedBefore({ 'bp.cache.live.json': '{}' })).toBe(true);
    expect(usedBefore({})).toBe(false);
    expect(noteDue({ used: true, seen: 'new', look: null })).toBe(false);
  });
});
