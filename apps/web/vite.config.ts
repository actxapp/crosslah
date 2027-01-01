import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { pickCommit } from './src/lib/commit';
import { notFoundPage, withFront } from './build/front';
import { csp, withSecurityHeaders } from './build/headers';
import { versionImage } from './build/og';
import { HOW_PATH, howPage, llmsTxt, metaDescription, robotsTxt, sitemapXml, webAppJsonLd } from './build/seo';
import { DICTS } from './src/lib/i18n';
import { HOW } from './src/lib/i18n-how';
import { firstPaint } from './src/lib/looks';
import { MAP_STYLE } from './src/lib/mapstyle';
import { wordmark } from '../../tools/brand/logo.mjs';
import react from '@vitejs/plugin-react';

/** Link previews (WhatsApp, Messenger, Telegram) need absolute URLs: __SITE_URL__ in index.html becomes VITE_SITE_URL
 *  (default https://crosslah.app). The card gets ?v=<hash of og.png> so a new card is fetched again, not served from
 *  the chat app's cache. */
const siteUrl = (url: string): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) =>
    versionImage(html.replaceAll('__SITE_URL__', url.replace(/\/$/, '')), '/og.png', readFileSync(new URL('./public/og.png', import.meta.url))),
});

/** index.html's first-paint script, from the one list of looks (src/lib/looks.ts). */
const lookHead = (): Plugin => ({
  name: 'look-head',
  transformIndexHtml: { order: 'pre', handler: (html) => { if (!html.includes('/*looks*/')) throw new Error('index.html has lost its /*looks*/ mark'); return html.replace('/*looks*/', () => firstPaint()); } },
});

// Version stamp: semver from package.json + the git commit the build comes from.
const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;
function commit(): string {
  // Cloudflare Workers Builds / Pages, GitHub Actions; any that is not a real hash is skipped, then git is asked
  const env = process.env;
  return pickCommit([env.WORKERS_CI_COMMIT_SHA, env.CF_PAGES_COMMIT_SHA, env.GITHUB_SHA], () => {
    try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; }
  });
}
const COMMIT = commit();
const BUILD_ID = `${VERSION}+${COMMIT}`;

/** Writes dist/version.json (the forced-update check reads it) and stamps the build into sw.js, so a new deploy
 *  is a new service worker too. */
const buildStamp = (): Plugin => ({
  name: 'build-stamp',
  apply: 'build',
  closeBundle() {
    const out = (f: string) => fileURLToPath(new URL(`./dist/${f}`, import.meta.url));
    writeFileSync(out('version.json'), JSON.stringify({ id: BUILD_ID, version: VERSION, commit: COMMIT, built: new Date().toISOString() }));
    const sw = out('sw.js');
    writeFileSync(sw, readFileSync(sw, 'utf8').replaceAll('__BUILD__', BUILD_ID));
  },
});

/** Search engines and AI assistants: robots.txt, sitemap.xml, llms.txt and the How tab as a plain page
 *  (build/seo.ts), plus the home page's WebApplication description (from its meta description). */
const seoHead = (url: string): Plugin => ({
  name: 'seo-head',
  transformIndexHtml: (html) => html.replace('</head>', `  ${webAppJsonLd(url, metaDescription(html))}\n  </head>`),
});
const seoFiles = (url: string): Plugin => ({
  name: 'seo-files',
  apply: 'build',
  closeBundle() {
    const out = (f: string) => fileURLToPath(new URL(`./dist/${f}`, import.meta.url));
    mkdirSync(out(HOW_PATH.slice(1)), { recursive: true });
    writeFileSync(out(`${HOW_PATH.slice(1)}index.html`), howPage({ ...DICTS.en, how: HOW.en }, url, wordmark()));
    writeFileSync(out('robots.txt'), robotsTxt(url));
    writeFileSync(out('sitemap.xml'), sitemapXml(url));
    writeFileSync(out('llms.txt'), llmsTxt({ ...DICTS.en, how: HOW.en }, url));
  },
});

/** The front page's words (build/front.ts), the page for a wrong address, and the fonts of the guide pages (src/guides/page.ts):
 *  the Worker draws those pages, so their fonts need names that stay the same from build to build. */
const frontHead = (): Plugin => ({ name: 'front', transformIndexHtml: { order: 'pre', handler: withFront } });
const FONTS = { 'instrument-sans-400': 'instrument-sans/files/instrument-sans-latin-400-normal', 'instrument-sans-600': 'instrument-sans/files/instrument-sans-latin-600-normal',
  'instrument-sans-700': 'instrument-sans/files/instrument-sans-latin-700-normal', 'plus-jakarta-sans-800': 'plus-jakarta-sans/files/plus-jakarta-sans-latin-800-normal' };
const guideFiles = (url: string): Plugin => ({
  name: 'guide-files',
  apply: 'build',
  closeBundle() {
    const out = (f: string) => fileURLToPath(new URL(`./dist/${f}`, import.meta.url));
    writeFileSync(out('404.html'), notFoundPage(url));
    mkdirSync(out('fonts'), { recursive: true });
    for (const [name, file] of Object.entries(FONTS)) copyFileSync(createRequire(import.meta.url).resolve(`@fontsource/${file}.woff2`), out(`fonts/${name}.woff2`));
  },
});

/** The safety headers (build/headers.ts), from the built pages. Goes after seoFiles, which writes the How page. */
const securityHeaders = (connect: (string | undefined)[]): Plugin => ({
  name: 'security-headers',
  apply: 'build',
  closeBundle() {
    const at = (f: string) => fileURLToPath(new URL(f, import.meta.url));
    const pages = ['./dist/index.html', `./dist${HOW_PATH}index.html`].map((f) => readFileSync(at(f), 'utf8'));
    writeFileSync(at('./dist/_headers'), withSecurityHeaders(readFileSync(at('./public/_headers'), 'utf8'), csp(pages, connect)));
  },
});

/** The map chunk is MapLibre (~1.1 MB) and loads only on the Map tab, so Vite's one size warning is raised past it.
 *  Every other chunk, the first download above all, still warns past 500 kB. */
const MAP_CHUNK = 'MapView';
const chunkBudget = (limit = 500_000): Plugin => ({
  name: 'chunk-budget',
  apply: 'build',
  generateBundle(_, bundle) {
    for (const c of Object.values(bundle)) {
      if (c.type === 'chunk' && c.name !== MAP_CHUNK && Buffer.byteLength(c.code) > limit) {
        this.warn(`${c.fileName} is ${Math.round(Buffer.byteLength(c.code) / 1000)} kB, over the ${limit / 1000} kB budget: load more of it on demand`);
      }
    }
  },
});

const ENV = (mode: string) => loadEnv(mode, process.cwd(), 'VITE_');
const SITE = (mode: string) => (ENV(mode).VITE_SITE_URL || 'https://crosslah.app').replace(/\/$/, '');
/** where the page fetches from, besides its own site */
const CONNECT = (mode: string) => {
  const e = ENV(mode);
  return [e.VITE_SUPABASE_URL, e.VITE_DATA_BASE, e.VITE_MAP_STYLE_LIGHT || MAP_STYLE.light, e.VITE_MAP_STYLE_DARK || MAP_STYLE.dark];
};

// In dev, /session and /data/* are proxied to `wrangler dev` (port 8787).
export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_COMMIT__: JSON.stringify(COMMIT) },
  plugins: [react(), lookHead(), frontHead(), buildStamp(), chunkBudget(), siteUrl(SITE(mode)), seoHead(SITE(mode)), seoFiles(SITE(mode)), guideFiles(SITE(mode)), securityHeaders(CONNECT(mode))],
  build: { chunkSizeWarningLimit: 1200 },
  server: {
    proxy: {
      '/session': 'http://127.0.0.1:8787',
      '/data': 'http://127.0.0.1:8787',
      '/traffic': 'http://127.0.0.1:8787',
    },
  },
}));
