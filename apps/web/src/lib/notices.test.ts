import { describe, expect, it } from 'vitest';
import { recentNotices } from './notices';

const now = Date.parse('2026-12-25T20:00:00+08:00');
const n = (id: string, at: string, kind = 'lta') => ({ id, at, kind, text: id }) as never;

describe('recentNotices: what "Before you go" says it holds while closed', () => {
  it('keeps the last 3 hours, newest first', () => {
    expect(recentNotices([n('old', '2026-12-25T15:00:00+08:00'), n('a', '2026-12-25T18:00:00+08:00'), n('b', '2026-12-25T19:30:00+08:00', 'flood')], now).map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('is empty with none or no data', () => {
    expect(recentNotices(undefined, now)).toEqual([]);
    expect(recentNotices([], now)).toEqual([]);
  });
});
