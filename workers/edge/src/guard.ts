// /data friction (v1.6.2, owner's choice): crosslah!'s own pages only, no obvious scripts, and a generous per-IP
// limit. The IP is only counted in Cloudflare's rate limiter for the minute, never stored (like HELLO_LIMIT).
// A determined copier can still fake a browser: this stops casual reuse, the Terms forbid the rest.

/** HTTP tools and script libraries, by the name they send (an empty name counts: every browser sends one). */
const SCRIPT_UA = /^$|curl|wget|python|aiohttp|httpx|go-http-client|node-fetch|^node$|undici|axios|got\b|okhttp|java\/|libwww|perl|ruby|php|scrapy|httpie|postman|insomnia|headlesschrome|phantomjs|puppeteer|playwright|selenium/i;
export const scripted = (ua: string) => SCRIPT_UA.test(ua.trim());

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** A Response to send instead of the data, or null to serve it. `self` is this site's origin; `limit` the
 *  per-minute check (true while under it). */
export async function dataGuard(req: Request, self: string, limit: () => Promise<boolean>): Promise<Response | null> {
  const origin = req.headers.get('origin');
  // another website reading our files from its own page (browsers say so in these two headers)
  if ((origin && origin !== self && !LOCAL.test(origin)) || req.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response('forbidden', { status: 403 });
  }
  if (scripted(req.headers.get('user-agent') ?? '')) return new Response('forbidden', { status: 403 });
  if (!(await limit())) return new Response('too many requests', { status: 429, headers: { 'retry-after': '60' } });
  return null;
}
