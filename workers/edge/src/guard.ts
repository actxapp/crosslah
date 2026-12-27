// /data friction (v1.6.2, owner's choice): crosslah!'s own pages only, no obvious scripts, and a generous per-IP
// limit. The IP is only counted in Cloudflare's rate limiter for the minute, never stored (like HELLO_LIMIT).
// A determined copier can still fake a browser: this stops casual reuse, the Terms forbid the rest.

/** HTTP tools and script libraries, by the name they send (an empty name counts: every browser sends one). */
const SCRIPT_UA = /^$|curl|wget|python|aiohttp|httpx|go-http-client|node-fetch|^node$|undici|axios|got\b|okhttp|java\/|libwww|perl|ruby|php|scrapy|httpie|postman|insomnia|headlesschrome|phantomjs|puppeteer|playwright|selenium/i;
export const scripted = (ua: string) => SCRIPT_UA.test(ua.trim());

// Chrome, Edge, Samsung Internet and Firefox of the last five years always say where a request comes from
// (sec-fetch-site). Safari only does since 16.4, and search engines do not, so those are let through.
const says = (ua: string) => !/compatible;/i.test(ua) && Number(/(?:Chrome|Firefox)\/(\d+)/.exec(ua)?.[1] ?? 0) >= 90;

/** What a rate limit counts by: an IPv4 address as it is, an IPv6 one by its first 64 bits, since one home or phone gets all
 *  the addresses behind those. Anything else ("local", a traffic pass) stays as it is. */
export function netKey(ip: string): string {
  if (!/^[0-9a-f:.]+$/i.test(ip) || !ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** A Response to send instead of the data, or null to serve it. `self` is this site's origin; `limit` the
 *  per-minute check (true while under it). */
export async function dataGuard(req: Request, self: string, limit: () => Promise<boolean>): Promise<Response | null> {
  const origin = req.headers.get('origin');
  // another website reading our files from its own page (browsers say so in these two headers)
  if ((origin && origin !== self && !LOCAL.test(origin)) || req.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response('forbidden', { status: 403 });
  }
  const ua = req.headers.get('user-agent') ?? '';
  if (scripted(ua) || (says(ua) && !req.headers.has('sec-fetch-site'))) return new Response('forbidden', { status: 403 });
  if (!(await limit())) return new Response('too many requests', { status: 429, headers: { 'retry-after': '60' } });
  return null;
}
