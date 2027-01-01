import type { Dict } from '../src/lib/i18n';
import type { HowDoc } from '../src/lib/i18n-how';

/** the dictionary with the How text beside it (v1.6.8: How lives in its own on-demand file) */
export type SeoDict = Dict & { how: HowDoc };
import { GUIDE_LANGS, GUIDES, guidePath } from '../src/guides/pages';
import { WORDS } from '../src/guides/words';
import { HOW_PATH } from '../src/lib/pages';

/**
 * Build-time only: the files search engines and AI assistants read. The app is one page drawn by JavaScript, so
 * these give them plain text to read: robots.txt, sitemap.xml, llms.txt, the home page's WebApplication
 * description, and the How tab's text as its own page. All text comes from the app's own strings (i18n.ts), so
 * nothing here says more than the app does. No live figures (and no TomTom figures) appear in any of them.
 */
export { HOW_PATH };

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const site0 = (site: string) => site.replace(/\/$/, '');

/** The How tab as a plain page: same headings and paragraphs, the wordmark, and a link back to the app. */
export function howPage(d: SeoDict, site: string, wordmark: string): string {
  const url = `${site0(site)}${HOW_PATH}`;
  const desc = 'Where the SG–JB crossing times on crosslah! come from: LTA traffic data, checkpoint cameras, bus positions, queue times people share anonymously, weather and holidays, and what it cannot see.';
  const body = d.how.sections
    .map((s) => `<section><h2>${esc(s.h)}</h2>${s.p.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(d.how.title)} · crosslah!</title>
<meta name="description" content="${esc(desc)}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="crosslah!" />
<meta property="og:title" content="${esc(d.how.title)} · crosslah!" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${site0(site)}/og.png" />
<meta name="theme-color" content="#f6f8fb" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0f1722" media="(prefers-color-scheme: dark)" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/icon-180.png" />
<style>
  :root { color-scheme: light dark; --bg: #f6f8fb; --ink: #0e1b2b; --muted: #4a5a6e; --link: #1f5fbf; --rule: #dde4ee; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f1722; --ink: #e8eef5; --muted: #a3b1c2; --link: #78aaff; --rule: #223044; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 17px/1.6 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  main { max-width: 42rem; margin: 0 auto; padding: 28px 20px 56px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 28px; }
  header > a:first-child { color: inherit; text-decoration: none; }
  header b { font: 800 1.6rem/1 'Plus Jakarta Sans', system-ui, sans-serif; letter-spacing: -0.03em; }
  .lg-o { width: 0.86em; height: 0.68em; margin: 0 0.02em; vertical-align: -0.02em; }
  @media (prefers-color-scheme: dark) {
    .o-g { stroke: #3fc489; } circle.o-g { fill: #3fc489; } .o-a { stroke: #f2c94c; }
    .o-r { stroke: #ff6b6b; } circle.o-r { fill: #ff6b6b; }
  }
  .open { font-weight: 600; color: var(--link); text-decoration: none; white-space: nowrap; }
  .open:hover, .open:focus-visible { text-decoration: underline; }
  a:focus-visible { outline: 2px solid var(--link); outline-offset: 3px; border-radius: 4px; }
  h1 { font-size: 1.9rem; line-height: 1.2; letter-spacing: -0.02em; margin: 0 0 8px; }
  h2 { font-size: 1.2rem; margin: 32px 0 6px; padding-top: 20px; border-top: 1px solid var(--rule); }
  p { margin: 0 0 12px; max-width: 70ch; }
  footer { margin-top: 36px; color: var(--muted); font-size: 0.9rem; }
</style>
</head>
<body>
<main>
<header><a href="/" aria-label="crosslah! home">${wordmark}</a><a class="open" href="/">Open crosslah!</a></header>
<article>
<h1>${esc(d.how.title)}</h1>
${body}
</article>
<footer><p>${esc(d.notAffiliated)}</p></footer>
</main>
</body>
</html>
`;
}

export function robotsTxt(site: string): string {
  return `User-agent: *
Allow: /
Disallow: /data/
Disallow: /traffic/
Disallow: /session
Disallow: /hello
Disallow: /feedback
Disallow: /__

Sitemap: ${site0(site)}/sitemap.xml
`;
}

/** No lastmod: a build date would change on every deploy, even when the pages did not, and search engines stop
 *  trusting a lastmod that always moves. */
export function sitemapXml(site: string): string {
  const url = (path: string) => `  <url><loc>${site0(site)}${path}</loc></url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${url('/')}
${url(HOW_PATH)}
${GUIDE_LANGS.flatMap((l) => GUIDES.map((g) => url(guidePath(g, l)))).join('\n')}
</urlset>
`;
}

/** llms.txt (llmstxt.org): a short Markdown summary that AI assistants can read in one go. */
export function llmsTxt(d: SeoDict, site: string): string {
  const s = site0(site);
  return `# crosslah!

> Free web app showing how long it takes to cross between Singapore and Johor Bahru (the Causeway via Woodlands
> Checkpoint, and the Second Link via Tuas Checkpoint) by car, motorbike, bus or on foot, in both directions,
> updated every minute (checkpoint camera images about every 5 minutes).

crosslah! combines official LTA DataMall traffic data (expressway times, speed bands, incidents), vehicle counts
from LTA checkpoint camera images (data.gov.sg), bus positions, queue times people share anonymously, NEA and MET
Malaysia weather, and Singapore and Johor holidays into an estimated crossing time. For drivers, live traffic from
TomTom is also used on the visitor's own screen only. Times are estimates for reference only.

${d.notAffiliated}

## Pages

- [crosslah!](${s}/): live crossing times, checkpoint cameras, official notices and a trip planner
- [${d.how.title}](${s}${HOW_PATH}): where every number comes from, how the signs are combined, and the limits

## Guides

Each has the usual minutes for every hour of the day, and all but the last have the latest estimate. Renewed every hour.

${GUIDES.map((g) => `- [${WORDS.en.pages[g].title}](${s}${guidePath(g, 'en')}): ${WORDS.en.pages[g].desc}`).join('\n')}
`;
}

/** The home page's meta description, read from index.html so the WebApplication description always matches it. */
export function metaDescription(indexHtml: string): string {
  const m = indexHtml.match(/<meta name="description" content="([^"]*)"/);
  if (!m) throw new Error('index.html has no meta description');
  return m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** The home page's WebApplication description for search engines, as a script tag that its text cannot close. */
export function webAppJsonLd(site: string, description: string): string {
  const json = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'crosslah!',
    url: `${site0(site)}/`,
    description,
    applicationCategory: 'TravelApplication',
    operatingSystem: 'Any (web browser)',
    inLanguage: ['en', 'ms', 'zh', 'ta'],
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'SGD' },
  });
  return `<script type="application/ld+json">${json.replace(/</g, '\\u003c')}</script>`;
}
