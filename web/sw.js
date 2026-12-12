/* Offline cache for the GitHub Pages build (main.js registers it only there).
 *
 * scripts/build_pages.py fills in VERSION and PRECACHE (every file of the
 * site). Files are served cache-first. A new deploy changes VERSION: the new
 * worker caches the new files and deletes the old cache, so the app updates
 * on the launch after the one that found the update. */

const VERSION = 'dev';
const PRECACHE = [/*__PRECACHE__*/];
const CACHE = `strategy-lab-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(PRECACHE))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
