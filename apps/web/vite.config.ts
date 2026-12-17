import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { pickCommit } from './src/lib/commit';
import { versionImage } from './build/og';
import react from '@vitejs/plugin-react';

/** Link previews (WhatsApp, Messenger, Telegram) need absolute URLs: __SITE_URL__ in index.html becomes VITE_SITE_URL
 *  (default https://crosslah.app). The card gets ?v=<hash of og.png> so a new card is fetched again, not served from
 *  the chat app's cache. */
const siteUrl = (url: string): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) =>
    versionImage(html.replaceAll('__SITE_URL__', url.replace(/\/$/, '')), '/og.png', readFileSync(new URL('./public/og.png', import.meta.url))),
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

// In dev, /session and /data/* are proxied to `wrangler dev` (port 8787).
export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_COMMIT__: JSON.stringify(COMMIT) },
  plugins: [react(), buildStamp(), siteUrl(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL || 'https://crosslah.app')],
  server: {
    proxy: {
      '/session': 'http://127.0.0.1:8787',
      '/data': 'http://127.0.0.1:8787',
      '/traffic': 'http://127.0.0.1:8787',
    },
  },
}));
