import { describe, expect, it } from 'vitest';
import { countGrid, jpegSize, newFrames } from './vision';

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

describe('countGrid', () => {
  const det = (label: string, score: number, x: number, y: number) => ({ label, score, box: { xmin: x - 10, ymin: y - 10, xmax: x + 10, ymax: y + 10 } });
  it('counts confident vehicles by where their centre falls in a 4 by 4 grid', () => {
    const r = countGrid([det('car', 0.9, 100, 100), det('truck', 0.8, 1900, 1070), det('bus', 0.7, 1000, 600), det('motorcycle', 0.6, 100, 120)], 1920, 1080);
    expect(r.total).toBe(4);
    expect(r.grid[0]).toBe(2); // top-left
    expect(r.grid[15]).toBe(1); // bottom-right
    expect(r.grid[2 * 4 + 2]).toBe(1); // middle
  });
  it('leaves out people, other objects and unsure detections', () => {
    const r = countGrid([det('person', 0.99, 100, 100), det('car', 0.3, 100, 100), det('traffic light', 0.9, 50, 50)], 1920, 1080);
    expect(r.total).toBe(0);
    expect(r.grid.every((n) => n === 0)).toBe(true);
  });
});
