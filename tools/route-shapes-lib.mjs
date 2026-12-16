// Pure helpers for tools/route-shapes.mjs. Points are [lng, lat].

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** Requests of at most `size` waypoints; each starts where the previous one ended. */
export function chunks(pts, size = 25) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i += size - 1) out.push(pts.slice(i, i + size));
  return out.filter((c) => c.length >= 2);
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas–Peucker with tolerance in degrees (0.0001 ≈ 11 m), rounded to 5 decimals. */
export function simplify(pts, eps = 0.0001) {
  if (pts.length < 3) return pts.map(r5);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > max) { max = d; idx = i; }
    }
    if (idx >= 0 && max > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]).map(r5);
}
const r5 = (p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];

/** LTA stops from the one nearest `first` to the one nearest `last` after it (works for loop services). */
export function sliceBetween(stops, first, last) {
  let i0 = 0;
  stops.forEach((s, i) => { if (d2(s, first) < d2(stops[i0], first)) i0 = i; });
  let i1 = -1;
  for (let i = i0 + 1; i < stops.length; i++) if (i1 < 0 || d2(stops[i], last) < d2(stops[i1], last)) i1 = i;
  return i1 < 0 ? [stops[i0]] : stops.slice(i0, i1 + 1);
}

/** Never replace a line with nothing: a failed or degenerate route keeps the previous shape. */
export function keepOrReplace(old, next) {
  return next && next.length >= 2 ? next : old;
}

const rad = (x) => (x * Math.PI) / 180;
export function km(a, b) {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Compass bearing in degrees (0 = north) from a to b. */
export function bearing(a, b) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Waypoints inside a checkpoint sit on bus-only lanes a car router cannot use: drop those within `maxKm`. */
export function dropNear(pts, centres, maxKm) {
  return pts.filter((p) => centres.every((c) => km(p, c) > maxKm));
}
