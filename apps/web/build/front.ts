import { CSS, WORDMARK } from '../src/guides/page';
import { GUIDES, guidePath } from '../src/guides/pages';
import { WORDS } from '../src/guides/words';
import { DICTS } from '../src/lib/i18n';
import { HOW_PATH } from '../src/lib/pages';

/**
 * Build-time only: the words of the front page for search engines, AI assistants and people without JavaScript, and the page for a
 * wrong address. Both are plain files, so neither shows minutes: they would be as old as the last release.
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const { common, pages } = WORDS.en;

/** Lies under the opening picture from the first frame; the app takes its place when it starts. */
export function frontText(): string {
  return `<div class="front">
<h1>Causeway jam now: how long to cross between Singapore and Johor Bahru</h1>
<p>crosslah! shows how long it takes to cross at Woodlands (the Causeway) and at Tuas (the Second Link) right now, both ways, by car, motorbike, bus or on foot. The times are updated every minute, next to the checkpoint cameras, official notices, the weather and the best hour to go. Free, no sign-up.</p>
<noscript><p>The live times need JavaScript. The guides below open without it.</p></noscript>
<h2>Guides</h2>
<ul>${GUIDES.map((g) => `<li><a href="${guidePath(g, 'en')}">${esc(pages[g].title)}</a></li>`).join('')}</ul>
<p><a href="${HOW_PATH}">${esc(common.how)}</a></p>
<p>${esc(DICTS.en.notAffiliated)}</p>
</div>`;
}

const MARK = '<!--front-->';
export function withFront(indexHtml: string): string {
  if (!indexHtml.includes(MARK)) throw new Error(`index.html has lost its ${MARK} mark`);
  return indexHtml.replace(MARK, () => frontText());
}

/** dist/404.html: what Cloudflare sends, with code 404, for an address that is neither a file nor one of the Worker's. */
export function notFoundPage(site: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>This page does not exist | crosslah!</title>
<meta name="robots" content="noindex" />
<meta property="og:site_name" content="crosslah!" />
<meta property="og:image" content="${site.replace(/\/$/, '')}/og.png" />
<meta name="theme-color" content="#f1f5f0" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0f2a33" media="(prefers-color-scheme: dark)" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/icon-180.png" />
<style>${CSS}</style>
</head>
<body>
<header class="in"><a class="home" href="/" aria-label="${esc(common.home)}">${WORDMARK}</a></header>
<main><div class="hero plain"><div class="txt in"><h1>This page does not exist</h1><p class="lead">The address may have been typed a little differently, or the page has moved. The live times are on the front page.</p><div class="go"><a class="btn" href="/">${esc(common.open)}</a></div></div></div></main>
<footer><div class="in"><nav aria-label="Guides"><b>Guides</b>${GUIDES.map((g) => `<a href="${guidePath(g, 'en')}">${esc(common.link[g])}</a>`).join('')}<a href="${HOW_PATH}">${esc(common.how)}</a></nav>
<p>${esc(DICTS.en.notAffiliated)}</p></div></footer>
</body>
</html>
`;
}
