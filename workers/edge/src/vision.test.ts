import { describe, expect, it } from 'vitest';
import { jpegSize, newFrames, packPoints, vehiclePoints } from './vision';
import { dirCounts, keepPoints, stageQueues, STAGES, type CamUsual } from './lanes';

describe('jpegSize', () => {
  it('reads width and height from the frame header', () => {
    // SOI, then a SOF0 segment: FFC0, length 17, precision 8, height 1080, width 1920
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x07, 0x80, 0x03]);
    expect(jpegSize(b)).toEqual({ w: 1920, h: 1080 });
  });
  it('gives null for something that is not a JPEG', () => {
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });
  it('skips fill bytes before a marker', () => {
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0, 0, 0]);
    expect(jpegSize(b)).toEqual({ w: 1280, h: 720 });
  });
});

describe('newFrames', () => {
  const f = (id: string, image: string, at: string) => ({ id, image, captured_at: at });
  it('a frame is new when its camera has a new capture time, not just a new link (DataMall re-signs links every fetch)', () => {
    const prev = [f('2701', 'https://x/a?sig=1', '2026-12-18T06:00:00Z'), f('2702', 'https://x/b?sig=1', '2026-12-18T06:00:00Z')];
    const now = [f('2701', 'https://x/a?sig=2', '2026-12-18T06:00:00Z'), f('2702', 'https://x/b?sig=2', '2026-12-18T06:01:00Z')];
    expect(newFrames(now, prev).map((x) => x.id)).toEqual(['2702']);
  });
  it('skips frames with no image or time', () => {
    expect(newFrames([{ id: '1', image: null, captured_at: '2026-12-18T06:00:00Z' }, { id: '2', image: 'u', captured_at: null }], undefined)).toEqual([]);
  });
});

describe('vehiclePoints', () => {
  // DETR answers in a 1333 x 800 resized frame, whatever the camera's own size
  const det = (label: string, score: number, x: number, y: number) => ({ label, score, box: { xmin: x - 10, ymin: y - 10, xmax: x + 10, ymax: y + 10 } });
  it('places each box centre on a 0-1000 scale of the frame', () => {
    expect(vehiclePoints([det('car', 0.9, 666.5, 400)])).toEqual([{ x: 500, y: 500, k: 'car' }]);
    expect(vehiclePoints([det('car', 0.9, 1333, 800)])).toEqual([{ x: 1000, y: 1000, k: 'car' }]);
  });
  it('names the vehicle type, keeps riders (motorbikes are often seen as a person) and drops the rest', () => {
    const r = vehiclePoints([det('truck', 0.8, 100, 100), det('bus', 0.7, 100, 100), det('motorcycle', 0.6, 100, 100), det('person', 0.9, 100, 100), det('traffic light', 0.9, 100, 100), det('car', 0.3, 100, 100)]);
    expect(r.map((v) => v.k)).toEqual(['lorry', 'bus', 'moto', 'rider']);
  });
  it('packs points as x, y, type code triples for storage', () => {
    expect(packPoints([{ x: 10, y: 20, k: 'car' }, { x: 30, y: 40, k: 'rider' }])).toEqual([10, 20, 0, 30, 40, 4]);
  });
});

describe('dirCounts', () => {
  const pt = (x: number, y: number, k: 'car' | 'lorry' | 'bus' | 'moto' | 'rider' = 'car') => ({ x, y, k });
  it('counts each vehicle for the direction of the lane it is in, by type', () => {
    const r = dirCounts('2701', [pt(521, 648), pt(521, 648, 'lorry'), pt(573, 787, 'lorry')])!;
    expect(r.jb).toEqual({ car: 1, lorry: 1, bus: 0, moto: 0 });
    expect(r.sg).toEqual({ car: 0, lorry: 1, bus: 0, moto: 0 });
  });
  it('counts a rider as a motorbike once, and ignores people off the road', () => {
    const r = dirCounts('2702', [pt(208, 741, 'rider'), pt(150, 150, 'moto'), pt(208, 745, 'rider'), pt(208, 741, 'moto'), pt(833, 185, 'rider')])!;
    expect(r.sg.moto).toBe(1);
    expect(r.jb.moto).toBe(0);
  });
  it('one motorbike is one, whether it is seen as the bike, its rider, or a rider and a passenger (riders sit above the bike)', () => {
    // 2704's centre carriageway, as seen live: rider about 35 above the bike, a passenger just behind
    const r = dirCounts('2704', [pt(520, 600, 'rider'), pt(522, 612, 'rider'), pt(521, 640, 'moto'), pt(680, 820, 'rider'), pt(683, 832, 'rider')])!;
    expect(r.jb.moto).toBe(2);
  });
  it('a person standing in a car lane (an officer at the booths, say) is not a motorbike', () => {
    // 4713's queue towards the booths
    expect(dirCounts('4713', [pt(800, 450, 'rider')])!.jb.moto).toBe(0);
  });
  it('a person just off the road does not hide a rider in the motorbike lane', () => {
    expect(dirCounts('2702', [pt(165, 745, 'rider'), pt(175, 741, 'rider')])!.sg.moto).toBe(1);
  });
  it('4703: one motorbike in the lane by the cones does not hand it to Singapore', () => {
    expect(dirCounts('4703', [pt(469, 300, 'rider'), pt(469, 310, 'moto')])!.lent).toBe('jb');
  });
  it('keeps no people: a lone rider in a motorbike lane is kept as a motorbike, other people are dropped', () => {
    const kept = keepPoints('2702', [pt(208, 741, 'rider'), pt(833, 185, 'rider'), pt(150, 150, 'car'), pt(500, 900, 'rider'), pt(500, 910, 'moto')]);
    expect(kept).toEqual([pt(208, 741, 'moto'), pt(150, 150, 'car'), pt(500, 910, 'moto')]);
    expect(keepPoints('9999', [pt(1, 1, 'rider'), pt(2, 2, 'bus')])).toEqual([pt(2, 2, 'bus')]);
  });
  it('4703: the lane by the cones counts for Singapore when it is queued and the Johor lanes are clear', () => {
    const lent = [pt(469, 306), pt(417, 278), pt(469, 306, 'lorry')];
    expect(dirCounts('4703', lent)).toMatchObject({ lent: 'sg', sg: { car: 2, lorry: 1 }, jb: { car: 0 } });
    expect(dirCounts('4703', [pt(469, 306), pt(260, 213), pt(260, 213)])).toMatchObject({ lent: 'jb', jb: { car: 3 } });
  });
  it('knows nothing about a camera it has no lanes for', () => {
    expect(dirCounts('9999', [pt(1, 1)])).toBeNull();
  });
});

describe('stageQueues: camera counts against the usual for the hour, per trip stage', () => {
  const now = Date.parse('2026-12-28T10:00:00Z'); // 18:00 in Singapore
  const at = '2026-12-28T09:55:00Z';
  const u = (cam: string, dir: 'jb' | 'sg', med: number, days = 14): CamUsual => ({ cam, dir, hr: 17, med, days });
  it('sums the cameras that show one stage (Woodlands checkpoint and the BKE into it)', () => {
    const q = stageQueues({ '2702': { jb: [12, at] }, '2704': { jb: [30, at] } }, [u('2702', 'jb', 6), u('2704', 'jb', 15)], now);
    expect(q.causeway_sg_to_jb?.sg).toEqual([2, at]);
  });
  it('counts the 4713 lorry and bus road towards Johor with the rest of the Tuas queue', () => {
    expect(STAGES['4713'].jb).toEqual(['second_link_sg_to_jb', 'sg']);
  });
  it('leaves out a camera whose usual is under 3 vehicles (night noise) or with under 7 days of counts', () => {
    expect(stageQueues({ '2702': { jb: [4, at] } }, [u('2702', 'jb', 2)], now)).toEqual({});
    expect(stageQueues({ '2702': { jb: [4, at] } }, [u('2702', 'jb', 5, 6)], now)).toEqual({});
  });
  it('leaves out a count over 20 minutes old', () => {
    expect(stageQueues({ '2702': { jb: [12, '2026-12-28T09:35:00Z'] } }, [u('2702', 'jb', 6)], now)).toEqual({});
  });
  it('rounds the ratio to 2 decimals and keeps the oldest time used', () => {
    const q = stageQueues({ '2702': { jb: [10, at] }, '2704': { jb: [10, '2026-12-28T09:50:00Z'] } }, [u('2702', 'jb', 6), u('2704', 'jb', 6)], now);
    expect(q.causeway_sg_to_jb?.sg).toEqual([1.67, '2026-12-28T09:50:00Z']);
  });
});
