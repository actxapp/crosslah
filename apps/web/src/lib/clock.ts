// The geometry of the Dial look (v2.0.0): angles in degrees, 0 to the right, 90 at the top, as in a maths book.

const pol = (cx: number, cy: number, r: number, deg: number): [number, number] => { const a = (deg * Math.PI) / 180; return [+(cx + r * Math.cos(a)).toFixed(2), +(cy - r * Math.sin(a)).toFixed(2)]; };
/** a point on a circle, "x y" */
export const spot = (cx: number, cy: number, r: number, deg: number) => pol(cx, cy, r, deg).join(' ');
/** the path along a circle, clockwise from one angle to a smaller one */
export const arcPath = (cx: number, cy: number, r: number, from: number, to: number) => `M${spot(cx, cy, r, from)}A${r} ${r} 0 ${from - to > 180 ? 1 : 0} 1 ${spot(cx, cy, r, to)}`;

/** the logo's five arcs, quiet to very jammed, and where the needle rests for each level (1 to 5) */
export const SPANS: [number, number][] = [[200, 164], [156, 120], [112, 76], [68, 32], [24, -20]];
export const REST = [0, 182, 138, 94, 50, 2];

/** the hour a tap means on a day drawn round a clock, midnight at the top; null in the middle */
export function hourAt(x: number, y: number, w: number, h: number): number | null {
  const dx = x - w / 2, dy = y - h / 2;
  if (Math.hypot(dx, dy) < Math.min(w, h) * 0.2) return null;
  const turn = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1; // 0 at the top, clockwise
  return Math.min(23, Math.floor(turn * 24));
}
/** the same as the place of a bar, in a chart of `n` hours that ends at 11 pm; null for an hour it does not have */
export function clockBar(x: number, y: number, w: number, h: number, n: number): number | null {
  const hr = hourAt(x, y, w, h), i = hr == null ? -1 : hr - (24 - n);
  return i < 0 ? null : i;
}
/** one hour's piece of the ring, between two radii */
export function wedge(c: number, r0: number, r1: number, hr: number): string {
  const a = 90 - hr * 15 - 0.9, b = 90 - (hr + 1) * 15 + 0.9;
  return `M${spot(c, c, r0, a)}L${spot(c, c, r1, a)}A${r1} ${r1} 0 0 1 ${spot(c, c, r1, b)}L${spot(c, c, r0, b)}A${r0} ${r0} 0 0 0 ${spot(c, c, r0, a)}Z`;
}

/** a part of a trip on the ring of one hour: from the minute it starts, for as long as it takes, at most once round */
export function minuteArc(at: number, min: number): [number, number] {
  const from = 90 - (Math.floor(at / 60_000) % 60) * 6;
  return [from, from - Math.min(59.5, min) * 6];
}

type Box = { left: number; top: number; width: number; height: number };
/** the box whose middle is nearest to a point; -1 when there is none. Rows that share a middle line are told apart by height alone */
export const nearestBox = (boxes: Box[], x: number, y: number) => {
  const far = (b: Box) => Math.abs(x - (b.left + b.width / 2)) + Math.abs(y - (b.top + b.height / 2));
  return boxes.reduce((a, b, i) => (a < 0 || far(b) < far(boxes[a]!) ? i : a), -1);
};
