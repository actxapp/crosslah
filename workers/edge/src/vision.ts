// Vehicle counts from the LTA checkpoint cameras (Workers AI object detection, @cf/facebook/detr-resnet-50).
// Only the counts are kept: no image is stored. Phase 1 collects them per 4x4 grid cell so each camera's lanes
// can be mapped to a direction before the counts are allowed to move any crossing time.
export const VEHICLES = new Set(['car', 'truck', 'bus', 'motorcycle']);
export const MIN_SCORE = 0.5;

export type Detection = { label: string; score: number; box: { xmin: number; ymin: number; xmax: number; ymax: number } };

/** Width and height from a JPEG's start-of-frame header, or null. */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 8 < b.length) {
    if (b[i] !== 0xff) return null;
    if (b[i + 1] === 0xff) { i++; continue; } // fill byte before a marker
    const m = b[i + 1];
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; } // standalone markers carry no length
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

/** Confident vehicles, counted by the 4x4 cell (row-major, top-left first) their box centre falls in. */
export function countGrid(dets: Detection[], w: number, h: number, minScore = MIN_SCORE): { total: number; grid: number[] } {
  const grid = new Array(16).fill(0);
  let total = 0;
  for (const d of dets) {
    if (!VEHICLES.has(d.label) || !(d.score >= minScore)) continue;
    const cx = (d.box.xmin + d.box.xmax) / 2, cy = (d.box.ymin + d.box.ymax) / 2;
    const col = Math.min(3, Math.max(0, Math.floor((cx / w) * 4))), row = Math.min(3, Math.max(0, Math.floor((cy / h) * 4)));
    grid[row * 4 + col]++;
    total++;
  }
  return { total, grid };
}

/** Frames with an image whose camera has a new capture time since `prev`. Keyed by camera and time, not by link:
 *  DataMall signs its links afresh on every fetch, so the link alone would make every frame look new. */
export function newFrames<F extends { id: string; image: string | null; captured_at: string | null }>(frames: F[], prev: F[] | undefined): F[] {
  const seen = new Set((prev ?? []).map((f) => `${f.id}|${f.captured_at}`));
  return frames.filter((f) => f.image && f.captured_at && !seen.has(`${f.id}|${f.captured_at}`));
}
