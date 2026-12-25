// TomTom live traffic, passed straight through to the one visitor who asked. TomTom terms (clause 11.4) forbid storing
// Results or caching them to serve multiple users: nothing here is stored or cached; only a daily call count is kept.

/** [lat, lng] from where our road part starts to just past the far checkpoint. */
export const TRIPS: Record<string, [[number, number], [number, number]]> = {
  causeway_sg_to_jb: [[1.3420, 103.7745], [1.4720, 103.7610]], // BKE at PIE → JB city past CIQ
  // JB → SG starts well back on the main way in (TomTom's own fastest: Lebuhraya Tebrau, then Lingkaran Dalam; the E3
  // south of the Gelang Patah interchange), so a long queue to the Johor checkpoint is on the route (checked live 20 Dec)
  causeway_jb_to_sg: [[1.4932, 103.7666], [1.4380, 103.7720]], // Lebuhraya Tebrau → BKE past Woodlands Checkpoint
  // Second Link points sit on the expressways themselves: the first ones (checked live 20 Dec 2026) were on local roads,
  // and TomTom drove a 34 km loop by Forest City to reach them
  second_link_sg_to_jb: [[1.3220, 103.7026], [1.3882, 103.5921]], // AYE in Jurong → E3 past Sultan Abu Bakar CIQ
  second_link_jb_to_sg: [[1.4250, 103.6022], [1.3441, 103.6413]], // E3 before Sultan Abu Bakar CIQ → AYE past Tuas Checkpoint
};

export function tripUrl(trip: string, key: string): string | null {
  const t = Object.hasOwn(TRIPS, trip) ? TRIPS[trip] : null;
  if (!t) return null;
  const pts = t.map(([a, b]) => `${a.toFixed(4)},${b.toFixed(4)}`).join(':');
  return `https://api.tomtom.com/routing/1/calculateRoute/${pts}/json?traffic=true&travelMode=car&routeType=fastest&sectionType=traffic&key=${encodeURIComponent(key)}`;
}

export type Part = 'road' | 'sg' | 'bridge' | 'jb';
type Zone = 'jbRoad' | 'jbCp' | 'bridge' | 'sgCp' | 'sgRoad';
// Where each stretch of a crossing is, from the routes TomTom drove on 20 Dec 2026. The Causeway runs north-south, so
// by latitude: BSI from 1.463 (the bridge's Johor end, as in bridge.ts) to Tambak Johor, Woodlands from 1.436. The
// Second Link runs east-west, so by longitude: the bridge from 103.622 to 103.634, Tuas to 103.641; west of the bridge the
// E3 runs north, so KSAB is south of 1.392 (a 5 km/h stretch at 1.378 on 20 Dec) and the E3 north of it is the road.
function zoneOf(trip: string, lat: number, lng: number): Zone {
  if (trip.startsWith('causeway')) return lat > 1.4685 ? 'jbRoad' : lat > 1.463 ? 'jbCp' : lat >= 1.4485 ? 'bridge' : lat >= 1.436 ? 'sgCp' : 'sgRoad';
  return lng < 103.622 ? (lat > 1.392 ? 'jbRoad' : 'jbCp') : lng < 103.634 ? 'bridge' : lng < 103.641 ? 'sgCp' : 'sgRoad';
}
/** The part of the estimate (lib/drive.ts in the app) a point of this trip is in. "road" is the road to the first
 *  checkpoint; the road after the second one counts with that checkpoint. */
export function partOf(trip: string, lat: number, lng: number): Part {
  const z = zoneOf(trip, lat, lng);
  const toJb = trip.endsWith('sg_to_jb');
  if (z === 'bridge') return 'bridge';
  if (z === 'jbCp' || z === 'jbRoad') return z === 'jbRoad' && !toJb ? 'road' : 'jb';
  return z === 'sgRoad' && toJb ? 'road' : 'sg';
}

type Route = {
  summary?: { travelTimeInSeconds?: number; trafficDelayInSeconds?: number };
  legs?: { points?: { latitude: number; longitude: number }[] }[];
  sections?: { sectionType?: string; startPointIndex?: number; endPointIndex?: number; delayInSeconds?: number }[];
};
/** Travel time and delay in minutes, and the delay split by part: each slow stretch's delay shared by distance. */
export function parseSummary(j: unknown, trip = ''): { minutes: number; delay: number; parts?: Record<Part, number> } | null {
  const r = (j as { routes?: Route[] })?.routes?.[0];
  const s = r?.summary;
  if (!s || typeof s.travelTimeInSeconds !== 'number') return null;
  const out = { minutes: Math.round(s.travelTimeInSeconds / 60), delay: Math.round((s.trafficDelayInSeconds ?? 0) / 60) };
  // section point indices run over the whole route; every trip has two points, so one leg
  const pts = (r.legs ?? []).flatMap((l) => l.points ?? []);
  if (!trip || !pts.length) return out;
  const sec: Record<Part, number> = { road: 0, sg: 0, bridge: 0, jb: 0 };
  for (const x of r.sections ?? []) {
    if (x.sectionType !== 'TRAFFIC' || !(Number(x.delayInSeconds) > 0)) continue;
    const a = Math.max(0, x.startPointIndex ?? 0), b = Math.min(pts.length - 1, x.endPointIndex ?? a);
    if (b < a) continue;
    // by distance, not by point: TomTom puts many points on a twisting checkpoint ramp and few on a straight bridge
    const bits: [Part, number][] = [];
    for (let k = a; k < b; k++) {
      const p = pts[k], q = pts[k + 1];
      const len = Math.hypot(q.latitude - p.latitude, (q.longitude - p.longitude) * Math.cos((p.latitude * Math.PI) / 180));
      bits.push([partOf(trip, (p.latitude + q.latitude) / 2, (p.longitude + q.longitude) / 2), len]);
    }
    const total = bits.reduce((t, [, l]) => t + l, 0);
    if (!(total > 0)) { sec[partOf(trip, pts[a].latitude, pts[a].longitude)] += x.delayInSeconds!; continue; }
    for (const [part, l] of bits) sec[part] += (x.delayInSeconds! * l) / total;
  }
  const min = (v: number) => Math.round(v / 6) / 10;
  return { ...out, parts: { road: min(sec.road), sg: min(sec.sg), bridge: min(sec.bridge), jb: min(sec.jb) } };
}

/** TomTom calls allowed per Singapore day: a whole number above 0, else 600 (600 × 31 < TomTom's 20,000 free Routing
 *  requests a month). Visitors and the admin live check read it the same way. */
export function dailyCap(v: string | undefined): number {
  const n = Math.floor(Number(v));
  return n > 0 ? n : 600;
}

/** Only our own pages may spend the daily allowance. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  return !!origin && origin === new URL(req.url).origin;
}

// ---------- traffic pass: a short-lived ticket, signed by us, handed out only after the Turnstile bot check ----------
// Headers like sec-fetch-site can be faked by scripts; a pass cannot. It names no one: expiry + random nonce + signature.
export const PASS_TTL_MS = 10 * 60_000;
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', enc.encode(`crosslah-traffic-pass:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function signPass(secret: string, now = Date.now()): Promise<string> {
  const body = `${now + PASS_TTL_MS}.${hex(crypto.getRandomValues(new Uint8Array(12)).buffer)}`;
  return `${body}.${hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)))}`;
}

/** The pass's nonce when it is ours and unexpired, else null. */
export async function verifyPass(secret: string, pass: string | null, now = Date.now()): Promise<string | null> {
  const m = /^(\d{13})\.([0-9a-f]{24})\.([0-9a-f]{64})$/.exec(pass ?? '');
  if (!m || Number(m[1]) < now || Number(m[1]) > now + PASS_TTL_MS + 60_000) return null;
  const sig = new Uint8Array(m[3].match(/../g)!.map((h) => parseInt(h, 16)));
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, enc.encode(`${m[1]}.${m[2]}`));
  return ok ? m[2] : null;
}

export type TomTomDeps = {
  key: string | undefined;
  cap: string | undefined;
  /** per-visitor limit (Cloudflare Rate Limiting, keyed on IP; nothing stored by us): true = allowed */
  limit: (ip: string) => Promise<boolean>;
  /** takes one call from today's allowance: true = allowed */
  take: (cap: number) => Promise<boolean>;
  fetch: (url: string) => Promise<Response>;
  /** checks the x-traffic-pass header: its nonce when valid, else null */
  pass: (pass: string | null) => Promise<string | null>;
};

/** GET /traffic/tomtom?trip=…: one TomTom call for this visitor, passed through and never cached or stored. */
export async function handleTomTom(req: Request, d: TomTomDeps): Promise<Response> {
  const none = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (!d.key) return none(404);
  if (!sameOrigin(req)) return none(403);
  const target = tripUrl(new URL(req.url).searchParams.get('trip') ?? '', d.key);
  if (!target) return none(400);
  try {
    const nonce = await d.pass(req.headers.get('x-traffic-pass'));
    if (!nonce) return none(401); // the page fetches a new pass (Turnstile) and tries again
    // per pass and per IP: one solved check cannot be replayed from many places, nor one place hammer us
    if (!(await d.limit(`pass:${nonce}`)) || !(await d.limit(req.headers.get('cf-connecting-ip') ?? 'unknown'))) return none(429);
    const cap = dailyCap(d.cap);
    if (!(await d.take(cap))) return none(429); // today's allowance used up: the page hides the TomTom line
    const res = await d.fetch(target);
    const sum = res.ok ? parseSummary(await res.json(), new URL(req.url).searchParams.get('trip') ?? '') : null;
    if (!sum) return none(502);
    return Response.json({ ...sum, at: new Date().toISOString(), source: '© TomTom' }, { headers: { 'cache-control': 'private, no-store' } });
  } catch {
    return none(503);
  }
}
