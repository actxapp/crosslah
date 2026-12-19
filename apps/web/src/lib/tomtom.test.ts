import { describe, expect, it } from 'vitest';
import { ttDue, TT_FRESH_MS } from './tomtom';

describe('ttDue: when the board asks TomTom again', () => {
  const last = { key: 'causeway_jb_to_sg', nonce: 0, tick: 0, at: 1_000_000 };
  it('asks the first time', () => expect(ttDue(null, 'causeway_jb_to_sg', 0, 0, 1_000_000)).toBe(true));
  it('does not ask again when the visitor switches to bus and back within 10 minutes', () =>
    expect(ttDue(last, 'causeway_jb_to_sg', 0, 0, 1_000_000 + 2 * 60_000)).toBe(false));
  it('asks again for a different trip', () => expect(ttDue(last, 'causeway_sg_to_jb', 0, 0, 1_000_000 + 60_000)).toBe(true));
  it('asks again on a retry or a refresh tick', () => {
    expect(ttDue(last, 'causeway_jb_to_sg', 1, 0, 1_000_001)).toBe(true);
    expect(ttDue(last, 'causeway_jb_to_sg', 0, 1, 1_000_001)).toBe(true);
  });
  it('asks again once the last reading is nearly 10 minutes old', () =>
    expect(ttDue(last, 'causeway_jb_to_sg', 0, 0, 1_000_000 + TT_FRESH_MS - 60_000)).toBe(true));
});
