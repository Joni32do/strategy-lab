/* Offline cache for the GitHub Pages build (main.js registers it only there).
 *
 * scripts/build_pages.py fills in VERSION and PRECACHE (every file of the
 * site). Files are served cache-first. A new deploy changes VERSION: the new
 * worker downloads the new files (past the HTTP cache), takes over at once
 * and deletes the old cache. The page (main.js) checks for a new worker on
 * every start and every return to the app, and reloads when one takes over,
 * so a home screen app updates itself within seconds of being opened. */

const VERSION = 'dev';
const PRECACHE = [/*__PRECACHE__*/];
const CACHE = `strategy-lab-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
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
