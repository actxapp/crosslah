import { describe, expect, it } from 'vitest';
import { jpegSize, newFrames, packPoints, vehiclePoints } from './vision';
import { bikeCounts, dirCounts, keepPoints, stageQueues, steadyCounts, STAGES, REACH_KM, QUEUE_MIN, type CamUsual } from './lanes';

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
    const r = vehiclePoints([det('truck', 0.8, 100, 100), det('bus', 0.7, 300, 100), det('motorcycle', 0.6, 500, 100), det('person', 0.9, 100, 100), det('traffic light', 0.9, 100, 100), det('car', 0.29, 100, 100)]);
    expect(r.map((v) => v.k)).toEqual(['lorry', 'bus', 'moto', 'rider']);
  });
  it('keeps vehicles from a score of 0.3: at night DETR is unsure of far, headlight-blurred cars in a queue', () => {
    expect(vehiclePoints([det('car', 0.3, 100, 100), det('car', 0.29, 100, 100)]).length).toBe(1);
  });
  it('drops a second, lower-scored box on the same vehicle (DETR at a low score often boxes one car twice)', () => {
    const r = vehiclePoints([det('car', 0.4, 102, 101), det('truck', 0.9, 100, 100), det('car', 0.8, 300, 300)]);
    expect(r.map((v) => v.k)).toEqual(['lorry', 'car']);
  });
  it('keeps two vehicles that only touch, and a rider over a motorbike', () => {
    expect(vehiclePoints([det('car', 0.9, 100, 100), det('car', 0.9, 112, 100)]).length).toBe(2);
    expect(vehiclePoints([det('motorcycle', 0.9, 100, 100), det('person', 0.9, 100, 100)]).length).toBe(2);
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
    expect(q.causeway_sg_to_jb?.sg).toEqual([2, at, 27]); // both queued: the BKE camera 1.8 km back sets at least 27 min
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

describe('queue reach: the furthest camera showing a queue sets an "at least" time (19 Dec 2026)', () => {
  const now = Date.parse('2026-12-28T10:00:00Z');
  const at = '2026-12-28T09:55:00Z';
  const u = (cam: string, dir: 'jb' | 'sg', med: number): CamUsual => ({ cam, dir, hr: 17, med, days: 14 });
  it('knows how far back each camera is', () => {
    expect(REACH_KM).toEqual({ '2702': 0.1, '2704': 1.8, '2701': 0.3, '4713': 0.1, '4712': 1.0, '4703': 0.3 });
  });
  it('a queue at the checkpoint camera alone is a short floor', () => {
    expect(stageQueues({ '2702': { jb: [24, at] } }, [u('2702', 'jb', 12)], now).causeway_sg_to_jb?.sg).toEqual([2, at, 2]);
  });
  it('counts are on the 0.3-score scale (about 1.5x the 0.5 one): queue floor 22 vehicles, usual 5+', () => {
    expect(QUEUE_MIN).toBe(22);
    expect(stageQueues({ '2704': { jb: [40, at] } }, [u('2704', 'jb', 4)], now).causeway_sg_to_jb?.sg).toBeUndefined();
    expect(stageQueues({ '2704': { jb: [40, at] } }, [u('2704', 'jb', 5)], now).causeway_sg_to_jb?.sg?.[0]).toBe(8);
  });
  it('a few cars in a quiet hour are not a queue, however many times the usual (under QUEUE_MIN in the frame)', () => {
    expect(stageQueues({ '2704': { jb: [10, at] } }, [u('2704', 'jb', 5)], now).causeway_sg_to_jb?.sg).toEqual([2, at]);
    expect(stageQueues({ '2704': { jb: [21, at] } }, [u('2704', 'jb', 6)], now).causeway_sg_to_jb?.sg).toEqual([3.5, at]);
  });
  it('the far camera queued with the near one not queued still sets the far floor', () => {
    const q = stageQueues({ '2702': { jb: [8, at] }, '2704': { jb: [30, at] } }, [u('2702', 'jb', 8), u('2704', 'jb', 12)], now);
    expect(q.causeway_sg_to_jb?.sg).toEqual([1.9, at, 27]);
  });
  it('below 1.8 times the usual is not a queue, so no floor', () => {
    expect(stageQueues({ '2704': { jb: [17, at] } }, [u('2704', 'jb', 10)], now).causeway_sg_to_jb?.sg).toEqual([1.7, at]);
  });
  it('a queue 1 km back on the Tuas approach means at least 15 min', () => {
    expect(stageQueues({ '4712': { jb: [30, at] } }, [u('4712', 'jb', 15)], now).second_link_sg_to_jb?.sg).toEqual([2, at, 15]);
  });
});

describe('steadyCounts: the middle of the last 3 frames, so one odd frame does not swing the queue', () => {
  const now = Date.parse('2026-12-28T10:00:00Z');
  const ago = (m: number) => new Date(now - m * 60_000).toISOString();
  const row = (cam: string, jb: number | null, sg: number | null, m: number) => ({ cam, jb, sg, at: ago(m) });
  it('uses the middle of the last 3 counts, with the newest frame time', () => {
    let s = steadyCounts(undefined, [row('2701', 3, 5, 10)], now);
    s = steadyCounts(s.recent, [row('2701', 38, 18, 5)], now);
    s = steadyCounts(s.recent, [row('2701', 17, 9, 0)], now);
    expect(s.counts['2701']).toEqual({ jb: [17, ago(0)], sg: [9, ago(0)] });
  });
  it('keeps only the last 3 frames', () => {
    let s = steadyCounts(undefined, [row('2702', 100, 0, 15)], now);
    for (const [n, m] of [[10, 10], [12, 5], [14, 0]]) s = steadyCounts(s.recent, [row('2702', n, 0, m)], now);
    expect(s.recent['2702']?.jb?.map((x) => x[0])).toEqual([10, 12, 14]);
    expect(s.counts['2702']?.jb).toEqual([12, ago(0)]);
  });
  it('leaves out frames over 20 minutes old; two left give their average, one gives itself', () => {
    let s = steadyCounts(undefined, [row('4713', 40, 0, 30)], now);
    s = steadyCounts(s.recent, [row('4713', 10, 0, 5)], now);
    s = steadyCounts(s.recent, [row('4713', 13, 0, 0)], now);
    expect(s.counts['4713']?.jb).toEqual([12, ago(0)]);
    expect(steadyCounts(undefined, [row('4712', 7, 1, 0)], now).counts['4712']).toEqual({ jb: [7, ago(0)], sg: [1, ago(0)] });
  });
  it('a frame counted again (an older cameras.json read back) or older than the last one is not added twice', () => {
    let s = steadyCounts(undefined, [row('2701', 3, 0, 10)], now);
    s = steadyCounts(s.recent, [row('2701', 38, 0, 5)], now);
    s = steadyCounts(s.recent, [row('2701', 38, 0, 5)], now);
    s = steadyCounts(s.recent, [row('2701', 50, 0, 8)], now);
    expect(s.recent['2701']?.jb).toEqual([[3, ago(10)], [38, ago(5)]]);
    expect(s.counts['2701']?.jb).toEqual([21, ago(5)]);
  });
  it('skips a frame with no lane counts and keeps other cameras', () => {
    const s = steadyCounts(steadyCounts(undefined, [row('2704', 5, 0, 5)], now).recent, [row('2704', null, null, 0), row('2702', 9, 2, 0)], now);
    expect(s.counts['2704']?.jb).toEqual([5, ago(5)]);
    expect(s.counts['2702']?.jb).toEqual([9, ago(0)]);
  });
});

describe('bikeCounts: motorbikes each way, for telling an empty bike lane from a car jam', () => {
  const pt = (x: number, y: number, k: 'car' | 'moto' | 'rider') => ({ x, y, k });
  it('counts motorbikes (and lone riders in a bike lane) by direction, and no cars', () => {
    // 2702: (789, 700) and (760, 600) are on the motorbike road towards the Causeway, (200, 900) on the one out to the
    // BKE; the rider just above the first bike is its rider, the one at (760, 600) rides alone; the car is on the car road
    const r = bikeCounts('2702', [pt(789, 700, 'moto'), pt(792, 690, 'rider'), pt(760, 600, 'rider'), pt(200, 900, 'moto'), pt(650, 900, 'car')]);
    expect(r).toEqual({ jb: 2, sg: 1 });
  });
  it('null for a camera with no lanes drawn', () => {
    expect(bikeCounts('9999', [pt(1, 1, 'moto')])).toBeNull();
  });
});
