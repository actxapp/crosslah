// Which side of the border a position is on, worked out on the phone (it never leaves it). Used only to pick the
// direction pill. BORDER is a rough line along the Johor Strait, drawn by hand for crosslah (not copied from a map
// service): good to a few hundred metres, which is why anything closer than 300 m, or closer than the fix's own
// accuracy, is "not sure". Loaded on demand.
export type Side = 'sg' | 'my';

/** [lng, lat], west to east: Tuas and the Second Link, Kranji, the Causeway, Sembawang, north of Ubin and Tekong, then south between Tekong and Pengerang */
export const BORDER: [number, number][] = [
  [103.58, 1.2], [103.595, 1.27], [103.607, 1.305], [103.617, 1.333], [103.628, 1.354], [103.645, 1.385],
  [103.665, 1.425], [103.69, 1.452], [103.725, 1.457], [103.75, 1.457], [103.769, 1.4535], [103.79, 1.462],
  [103.82, 1.473], [103.85, 1.465], [103.88, 1.435], [103.92, 1.428], [103.96, 1.43], [104.0, 1.433],
  [104.04, 1.44], [104.065, 1.425], [104.075, 1.4], [104.075, 1.33], [104.08, 1.25], [104.08, 1.2],
];
// the Singapore side: the line closed along lat 1.20 (both ends already sit on it)
const SG_POLY = BORDER;

const BOX = { s: 1.2, n: 2.6, w: 102.4, e: 104.5 };
const MARGIN_M = 300;
const WORST_FIX_M = 1000;

function inside(lng: number, lat: number, poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** within m metres of any of the points (flat-earth) */
export function nearAny(lat: number, lng: number, pts: [number, number][], m: number): boolean {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_574;
  return pts.some(([a, b]) => Math.hypot((b - lng) * kx, (a - lat) * ky) < m);
}

/** metres from the point to the border line (flat-earth, fine at this size) */
export function borderDistanceM(lat: number, lng: number): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_574;
  let best = Infinity;
  for (let i = 1; i < BORDER.length; i++) {
    const ax = (BORDER[i - 1][0] - lng) * kx, ay = (BORDER[i - 1][1] - lat) * ky;
    const bx = (BORDER[i][0] - lng) * kx, by = (BORDER[i][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

export function sideOf(lat: number, lng: number, accuracyM: number): Side | null {
  if (![lat, lng, accuracyM].every(Number.isFinite) || accuracyM > WORST_FIX_M) return null;
  if (lat < BOX.s || lat > BOX.n || lng < BOX.w || lng > BOX.e) return null;
  if (borderDistanceM(lat, lng) < Math.max(MARGIN_M, accuracyM)) return null;
  return inside(lng, lat, SG_POLY) ? 'sg' : 'my';
}
