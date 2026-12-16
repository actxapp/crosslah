// TomTom live traffic, passed straight through to the one visitor who asked. TomTom terms (clause 11.4) forbid storing
// Results or caching them to serve multiple users: nothing here is stored or cached; only a daily call count is kept.

/** [lat, lng] from where our road part starts to just past the far checkpoint. */
export const TRIPS: Record<string, [[number, number], [number, number]]> = {
  causeway_sg_to_jb: [[1.3420, 103.7745], [1.4720, 103.7610]], // BKE at PIE → JB city past CIQ
  causeway_jb_to_sg: [[1.4720, 103.7610], [1.4380, 103.7720]], // JB city → BKE past Woodlands Checkpoint
  second_link_sg_to_jb: [[1.3110, 103.7280], [1.3700, 103.6300]], // AYE at Clementi → past Sultan Abu Bakar CIQ
  second_link_jb_to_sg: [[1.3700, 103.6300], [1.3300, 103.6500]], // past Sultan Abu Bakar CIQ → AYE past Tuas Checkpoint
};

export function tripUrl(trip: string, key: string): string | null {
  const t = Object.hasOwn(TRIPS, trip) ? TRIPS[trip] : null;
  if (!t) return null;
  const pts = t.map(([a, b]) => `${a.toFixed(4)},${b.toFixed(4)}`).join(':');
  return `https://api.tomtom.com/routing/1/calculateRoute/${pts}/json?traffic=true&travelMode=car&routeType=fastest&key=${encodeURIComponent(key)}`;
}

export function parseSummary(j: unknown): { minutes: number; delay: number } | null {
  const s = (j as { routes?: { summary?: { travelTimeInSeconds?: number; trafficDelayInSeconds?: number } }[] })?.routes?.[0]?.summary;
  if (!s || typeof s.travelTimeInSeconds !== 'number') return null;
  return { minutes: Math.round(s.travelTimeInSeconds / 60), delay: Math.round((s.trafficDelayInSeconds ?? 0) / 60) };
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
    const cap = Number(d.cap) > 0 ? Math.floor(Number(d.cap)) : 600; // 600 × 31 < TomTom's 20,000 free Routing requests a month
    if (!(await d.take(cap))) return none(429); // today's allowance used up: the page hides the TomTom line
    const res = await d.fetch(target);
    const sum = res.ok ? parseSummary(await res.json()) : null;
    if (!sum) return none(502);
    return Response.json({ ...sum, at: new Date().toISOString(), source: '© TomTom' }, { headers: { 'cache-control': 'private, no-store' } });
  } catch {
    return none(503);
  }
}
