// A day of waits drawn as a tide (the Strait look): one smooth line through every hour's own minutes (Catmull-Rom).
type Vals = (number | null)[];
const val = (v: Vals, i: number) => v[Math.min(v.length - 1, Math.max(0, i))] ?? 0;

/** minutes at a place between hours: 2.5 is halfway from the third hour to the fourth; a missing hour counts as none */
export function tideAt(v: Vals, x: number): number {
  const i = Math.floor(x), f = x - i, [a, b, c, d] = [val(v, i - 1), val(v, i), val(v, i + 1), val(v, i + 2)];
  const y = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3);
  // between two hours it stays within a little of both: a peak is the hour's own, never the curve's
  return Math.min(Math.max(b, c) * 1.05, Math.max(0, y));
}

const STEPS = 6, n1 = (x: number) => +x.toFixed(1);
/** hour i's slice, from half an hour before it to half an hour after: 20 wide, 100 high for `top` minutes */
export function tidePath(v: Vals, i: number, top: number): string {
  return `M${i * 20} 100${topLine(v, i, i + 1, top).replace('M', 'L')}L${(i + 1) * 20} 100Z`;
}
/** the line along the top from slice `from` to the start of slice `to` */
export function topLine(v: Vals, from: number, to: number, top: number): string {
  let d = '';
  for (let k = from * STEPS; k <= to * STEPS; k++) d += `${d ? 'L' : 'M'}${n1((k / STEPS) * 20)} ${n1(100 - (tideAt(v, k / STEPS - 0.5) / top) * 96)}`;
  return d;
}
