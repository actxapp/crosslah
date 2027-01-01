// The guide pages for people who search (v2.1.0), drawn when they are asked for: the words ship with the release, the figures come
// from guides.json, made once an hour. Every trouble with the figures ends in the same page without them, never in an error.
import { readGuides, type Guides } from '../../../apps/web/src/guides/figures';
import { guidePage } from '../../../apps/web/src/guides/page';
import { guideAt } from '../../../apps/web/src/guides/pages';

/** the address in the pages' own links to themselves, whatever host they were asked on */
const SITE = 'https://crosslah.app';
const KEEP_S = 600;
/** without figures (the first hour, a failed read): look again soon, but not for every visitor */
const RETRY_S = 60;
const WAIT_MS = 3000;

/** Cloudflare adds _headers only to the page files, not to what a Worker makes. No script of ours runs here; Cloudflare adds its
 *  visit counter itself. */
const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; script-src https://static.cloudflareinsights.com; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

type Read = (signal: AbortSignal) => Promise<Response>;

/** The figures file, kept 10 minutes in Cloudflare's own store; null when there is none to use. */
async function figures(origin: string, ctx: ExecutionContext, read: Read): Promise<Guides | null> {
  const key = new Request(`${origin}/data/v2/guides.json`);
  const hit = await caches.default.match(key);
  if (hit) return readGuides(await hit.json());
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS);
  let g: Guides | null = null;
  try {
    const r = await read(stop.signal);
    if (!r.ok) throw new Error(`guides.json ${r.status}`);
    g = readGuides(await r.json());
    if (!g) throw new Error('guides.json: not figures');
  } catch (e) {
    console.error(String(e));
  } finally {
    clearTimeout(timer);
  }
  ctx.waitUntil(caches.default.put(key, Response.json(g, { headers: { 'cache-control': `public, max-age=${g ? KEEP_S : RETRY_S}` } })).catch((e) => console.error(String(e))));
  return g;
}

/** The answer to a guide address; null when it is not one. */
export async function serveGuide(req: Request, url: URL, ctx: ExecutionContext, read: Read): Promise<Response | null> {
  const at = guideAt(url.pathname);
  if (!at) return guideAt(`${url.pathname}/`) ? Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 301) : null;
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  const draw = (guides: Guides | null) => guidePage({ ...at, guides, now: Date.now(), site: SITE });
  let g: Guides | null = null, html: string;
  try {
    g = await figures(url.origin, ctx, read);
    html = draw(g);
  } catch (e) {
    console.error(String(e));
    g = null;
    html = draw(null);
  }
  return new Response(req.method === 'HEAD' ? null : html, { headers: { ...HEADERS, 'cache-control': `public, max-age=${g ? KEEP_S : RETRY_S}` } });
}
