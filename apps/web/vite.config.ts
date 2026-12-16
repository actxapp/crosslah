import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Link previews (WhatsApp, Messenger, Telegram) need absolute URLs: __SITE_URL__ in index.html becomes VITE_SITE_URL
 *  (default https://crosslah.app). */
const siteUrl = (url: string): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', url.replace(/\/$/, '')),
});

// In dev, /session and /data/* are proxied to `wrangler dev` (port 8787).
export default defineConfig(({ mode }) => ({
  plugins: [react(), siteUrl(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL || 'https://crosslah.app')],
  server: {
    proxy: {
      '/session': 'http://127.0.0.1:8787',
      '/data': 'http://127.0.0.1:8787',
      '/traffic': 'http://127.0.0.1:8787',
    },
  },
}));
