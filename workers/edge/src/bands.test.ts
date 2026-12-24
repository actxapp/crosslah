import { describe, expect, it } from 'vitest';
import { BRIDGE_LINKS, bridgeCrawl, bridgeCrawlKm, bridgeMissing } from './bands';

const link = (id: number, band: number, km = 0.1) => ({ LinkID: String(id), SpeedBand: band, StartLat: '1.35', StartLon: '103.63', EndLat: String(1.35 + km / 111), EndLon: '103.63' });

describe('bridgeCrawl', () => {
  it('gives, per bridge and direction, the share of known length crawling under 20 km/h', () => {
    const [a, b, c] = BRIDGE_LINKS.second_link_jb_to_sg;
    const out = bridgeCrawl([link(a, 1), link(b, 2), link(c, 6)]);
    expect(out.second_link_jb_to_sg).toBeCloseTo(2 / 3, 2);
  });
  it('ignores links with no speed reading (band 0) and other roads', () => {
    const [a, b] = BRIDGE_LINKS.causeway_jb_to_sg;
    const out = bridgeCrawl([link(a, 0), link(b, 7, 0.2), link(999999, 1)]);
    expect(out.causeway_jb_to_sg).toBe(0);
  });
  it('says nothing for a bridge with under 150 m of readings', () => {
    const [a] = BRIDGE_LINKS.causeway_sg_to_jb;
    expect(bridgeCrawl([link(a, 1, 0.1)]).causeway_sg_to_jb).toBeUndefined();
  });
});

describe('bridgeCrawlKm', () => {
  it('gives the km crawling under 20 km/h, as `<bridge>_km`', () => {
    const [a, b] = BRIDGE_LINKS.second_link_jb_to_sg;
    const out = bridgeCrawlKm([link(a, 2, 0.5), link(b, 5, 0.5)]);
    expect(out.second_link_jb_to_sg_km).toBeCloseTo(0.5, 2);
  });
  it('says nothing for a bridge with under 150 m of readings, like bridgeCrawl', () => {
    const [a] = BRIDGE_LINKS.causeway_sg_to_jb;
    expect(bridgeCrawlKm([link(a, 1, 0.1)]).causeway_sg_to_jb_km).toBeUndefined();
  });
});

describe('bridgeMissing', () => {
  it('names a bridge direction with under half its links found, even when most links overall are there', () => {
    const all = Object.values(BRIDGE_LINKS).flat().filter((id) => !BRIDGE_LINKS.causeway_sg_to_jb.includes(id));
    expect(bridgeMissing(new Set(all))).toEqual(['causeway_sg_to_jb']);
    expect(bridgeMissing(new Set(Object.values(BRIDGE_LINKS).flat()))).toEqual([]);
  });
});
