import { describe, expect, it } from 'vitest';
import { bestShot, camerasFor, facing, latestFrame, nextShot, savedFrame } from './cameras';
import type { Camera } from './types';

const cam = (id: string, crossing: Camera['crossing'], views: [Camera['views'][number]['direction'], number][]): Camera =>
  ({ id, crossing, name: { en: id }, views: views.map(([direction, weight]) => ({ zone: 'z', direction, weight })) }) as unknown as Camera;

const CAMS = [
  cam('2701', 'causeway', [['sg_to_jb', 1]]),
  cam('2702', 'causeway', [['jb_to_sg', 0.5]]),
  cam('2704', 'causeway', [['sg_to_jb', 0.8]]),
  cam('4703', 'second_link', [['sg_to_jb', 0.7], ['jb_to_sg', 0.7]]),
  cam('4713', 'second_link', [['sg_to_jb', 0.5], ['jb_to_sg', 0.5]]),
];

describe('camerasFor', () => {
  it('lists every camera whatever the direction, grouped by crossing', () => {
    const { list } = camerasFor(CAMS, 'jb_to_sg');
    expect(list.map((c) => c.id).sort()).toEqual(['2701', '2702', '2704', '4703', '4713']);
    expect(list.map((c) => c.crossing)).toEqual(['causeway', 'causeway', 'causeway', 'second_link', 'second_link']);
  });

  it('puts the cameras for your direction first within each crossing', () => {
    expect(camerasFor(CAMS, 'jb_to_sg').list.map((c) => c.id)).toEqual(['2702', '2701', '2704', '4703', '4713']);
    expect(camerasFor(CAMS, 'sg_to_jb').list.map((c) => c.id)).toEqual(['2701', '2704', '2702', '4703', '4713']);
  });

  it('marks one camera per crossing to check first, only one that looks your way', () => {
    expect([...camerasFor(CAMS, 'jb_to_sg').first].sort()).toEqual(['2702', '4703']);
    expect([...camerasFor(CAMS, 'sg_to_jb').first].sort()).toEqual(['2701', '4703']);
  });
});

describe('facing', () => {
  it('says which way a camera looks', () => {
    expect(facing(CAMS[0])).toBe('sg_to_jb');
    expect(facing(CAMS[1])).toBe('jb_to_sg');
    expect(facing(CAMS[3])).toBe('both');
  });
});

describe('latestFrame', () => {
  const doc = (frames: { id: string; image: string | null; captured_at: string | null }[], history?: Record<string, [string, string][]>) =>
    ({ generated_at: '', attribution: '', frames, history }) as never;
  it('uses the feed frame when it has an image', () => {
    expect(latestFrame(doc([{ id: '2701', image: 'a', captured_at: 't1' }]), '2701')).toEqual({ image: 'a', at: 't1' });
  });
  it('falls back to the newest saved frame when the feed has none', () => {
    const d = doc([{ id: '2701', image: null, captured_at: null }], { '2701': [['h1', '2026-12-18T04:50:00Z'], ['h2', '2026-12-18T04:55:00Z']] });
    expect(latestFrame(d, '2701')).toEqual({ image: 'h2', at: '2026-12-18T04:55:00Z' });
  });
  it('gives nothing when there is no frame at all', () => {
    expect(latestFrame(doc([]), '2701')).toBeNull();
    expect(latestFrame(null, '2701')).toBeNull();
  });
  it('the saved frame is the fallback for a feed frame that fails to load', () => {
    const d = doc([{ id: '2701', image: 'a', captured_at: 't1' }], { '2701': [['h1', 't0']] });
    expect(savedFrame(d, '2701')).toEqual({ image: 'h1', at: 't0' });
    expect(savedFrame(doc([{ id: '2701', image: 'a', captured_at: 't1' }], { '2701': [['a', 't1']] }), '2701')).toBeNull();
  });
  it('the saved fallback skips the feed image itself and takes the one before', () => {
    const d = doc([{ id: '2701', image: 'x', captured_at: 't2' }], { '2701': [['w', 't1'], ['x', 't2']] });
    expect(savedFrame(d, '2701')).toEqual({ image: 'w', at: 't1' });
  });
});

describe('which picture a camera card shows', () => {
  const A = { image: 'a', at: '2026-12-25T14:00:00Z' }, B = { image: 'b', at: '2026-12-25T14:05:00Z' }, C = { image: 'c', at: '2026-12-25T14:06:00Z' };
  it('the latest, or the saved one when the latest would not load', () => {
    expect(bestShot(C, A, new Set())).toBe(C);
    expect(bestShot(C, A, new Set(['c']))).toBe(A);
    expect(bestShot(null, A, new Set())).toBe(A);
    expect(bestShot(C, A, new Set(['a', 'c']))).toBeNull();
  });
  it('a newer picture takes over; the same one does not load again', () => {
    expect(nextShot(null, B)).toBe(B);
    expect(nextShot(B, C)).toBe(C);
    expect(nextShot(B, { ...B })).toBeNull();
    expect(nextShot(B, null)).toBeNull();
  });
  it('an older one never replaces it (the latest failed, and the card was scrolled away and back)', () => {
    expect(nextShot(B, bestShot(C, A, new Set(['c'])))).toBeNull();
    // the same moment written with another time zone is not older
    expect(nextShot(B, { image: 'b2', at: '2026-12-25T22:05:00+08:00' })).not.toBeNull();
    expect(nextShot(B, { image: 'x', at: null })).not.toBeNull();
  });
});
