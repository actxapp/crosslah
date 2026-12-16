import { describe, expect, it } from 'vitest';
import { camerasFor, facing } from './cameras';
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
