// crosslah service worker. Offline shell only: the page always comes from the network when there is one, and
// data (/data/*, /traffic/*) is never cached here. __BUILD__ is replaced at build time, so each deploy is a new
// worker that takes over at once and deletes the previous build's cache.
const BUILD = '__BUILD__';
const SHELL = `crosslah-shell-${BUILD}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // network first (revalidated, never a stale page); the cached shell only when offline
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => caches.match('/')));
  }
});
