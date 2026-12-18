// Vehicle counts from the LTA checkpoint cameras (Workers AI object detection, @cf/facebook/detr-resnet-50).
// Only each vehicle's rough position and type are kept, never the image. lanes.ts maps the positions to each
// direction's lanes; the counts are collected before they are allowed to move any crossing time.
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

export type Kind = 'car' | 'lorry' | 'bus' | 'moto' | 'rider';
export type Pt = { x: number; y: number; k: Kind };
const KIND: Record<string, Kind> = { car: 'car', truck: 'lorry', bus: 'bus', motorcycle: 'moto', person: 'rider' };
const CODE: Kind[] = ['car', 'lorry', 'bus', 'moto', 'rider'];
// DETR on Workers AI gives boxes in its input stretched to a fixed 1333 x 800, not in the camera frame's own pixels
// (checked on 1920 x 1080 LTA frames, 18 Dec 2026: unscaled boxes reach y 795, which a shape-keeping 1333 x 750
// could not, and boxes scaled from 1333 x 800 sit on the vehicles), so the frame's own size does not matter
const SPACE = { w: 1333, h: 800 };

/** Confident vehicles (and people, as motorbike riders are often seen as one) as box centres on a 0-1000 scale of the frame. */
export function vehiclePoints(dets: Detection[], minScore = MIN_SCORE): Pt[] {
  const out: Pt[] = [];
  for (const d of dets) {
    const k = KIND[d.label];
    if (!k || !(d.score >= minScore)) continue;
    const s = (v: number, max: number) => Math.min(1000, Math.max(0, Math.round((v / max) * 1000)));
    out.push({ x: s((d.box.xmin + d.box.xmax) / 2, SPACE.w), y: s((d.box.ymin + d.box.ymax) / 2, SPACE.h), k });
  }
  return out;
}

/** Points flattened to x, y, type code triples (car 0, lorry 1, bus 2, moto 3) for storage; keepPoints removes riders first. */
export const packPoints = (pts: Pt[]) => pts.flatMap((p) => [p.x, p.y, CODE.indexOf(p.k)]);

/** Frames with an image whose camera has a new capture time since `prev`. Keyed by camera and time, not by link:
 *  DataMall signs its links afresh on every fetch, so the link alone would make every frame look new. */
export function newFrames<F extends { id: string; image: string | null; captured_at: string | null }>(frames: F[], prev: F[] | undefined): F[] {
  const seen = new Set((prev ?? []).map((f) => `${f.id}|${f.captured_at}`));
  return frames.filter((f) => f.image && f.captured_at && !seen.has(`${f.id}|${f.captured_at}`));
}
