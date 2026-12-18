import { describe, expect, it } from 'vitest';
import { mergeFrames, type Frame } from './cams';

const f = (id: string, image: string | null, captured_at: string | null = '2026-12-18T05:00:00Z'): Frame => ({ id, image, captured_at, lat: 1, lng: 103 });

describe('mergeFrames', () => {
  const T = Date.parse('2026-12-18T05:10:00Z'); // a fixed "now", so these do not expire with the clock
  it('keeps the last good frame for a camera the feed left out', () => {
    const out = mergeFrames([f('2701', 'old1'), f('2702', 'old2')], [f('2701', 'new1', '2026-12-18T05:01:00Z')], ['2701', '2702'], T);
    expect(out.map((x) => [x.id, x.image])).toEqual([['2701', 'new1'], ['2702', 'old2']]);
    expect(out[1].captured_at).toBe('2026-12-18T05:00:00Z');
  });
  it('keeps the last good frame when the feed sends a camera with no image', () => {
    const out = mergeFrames([f('2701', 'old1')], [f('2701', null, null)], ['2701'], T);
    expect(out[0].image).toBe('old1');
  });
  it('keeps every last frame when the fetch failed', () => {
    const out = mergeFrames([f('2701', 'old1'), f('2702', 'old2')], null, ['2701', '2702'], T);
    expect(out.map((x) => x.image)).toEqual(['old1', 'old2']);
  });
  it('drops a kept frame once it is over 2 hours old', () => {
    const now = Date.parse('2026-12-18T08:00:00Z');
    const out = mergeFrames([f('2701', 'old1', '2026-12-18T05:00:00Z')], null, ['2701'], now);
    expect(out[0].image).toBeNull();
  });
});

describe('mergeFrames with short-lived links', () => {
  it('keeps a DataMall frame (signed link) only while its link still works, about 14 minutes', () => {
    const now = Date.parse('2026-12-18T05:20:00Z');
    const prev = [f('2701', 'https://dm.example/x.jpg?sig=1', '2026-12-18T05:00:00Z')];
    expect(mergeFrames(prev, null, ['2701'], now, 14 * 60_000)[0].image).toBeNull();
    expect(mergeFrames(prev, null, ['2701'], Date.parse('2026-12-18T05:10:00Z'), 14 * 60_000)[0].image).toBe('https://dm.example/x.jpg?sig=1');
  });
});
