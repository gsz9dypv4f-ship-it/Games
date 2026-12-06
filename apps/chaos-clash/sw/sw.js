// Chaos Clash offline cache (Update D). Written into dist/sw.js at build time with the list
// of every file in the build and a hash of its contents (vite.config.ts, swPlugin).
//  - The page itself (index.html) always comes from the network first, so a new version is
//    picked up on the very next launch (no "open twice to update"); offline, the saved copy.
//  - Every other file of the game (scripts, 3D models, scenery, sounds, pictures) comes from
//    the phone's cache once downloaded, keyed by its content hash: a file that changed in an
//    update has a new hash, so it is downloaded again; unchanged files are never re-fetched.
//  - Files no longer part of the game are deleted when a new version takes over.
/* global self, caches, fetch, URL, Request, Response */
const VERSION = '__VERSION__';
/** path (relative to this file) -> content hash */
const ASSETS = __ASSETS__;
const IMMUTABLE = new Set(__IMMUTABLE__);
const pendingAssets = new Map();
// the preview copy (/chaos-clash-preview/) shares the origin with the live game: its own caches,
// so neither one clears the other's files
const SUFFIX = self.location.pathname.includes('/chaos-clash-preview/') ? '-preview' : '';
const CACHE = `chaos-clash-assets${SUFFIX}`;
const PAGES = `chaos-clash-pages${SUFFIX}`;
const FONTS = `chaos-clash-fonts${SUFFIX}`;
const scope = new URL(self.registration ? self.registration.scope : self.location.href);
const rel = (url) => (url.origin === scope.origin && url.pathname.startsWith(scope.pathname) ? decodeURIComponent(url.pathname.slice(scope.pathname.length)) : null);
const keyFor = (path) => new URL(`${path}?v=${ASSETS[path]}`, scope).href;

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // drop cached files that are no longer part of the game (or have changed)
    const cache = await caches.open(CACHE);
    const keep = new Set(Object.keys(ASSETS).map(keyFor));
    await Promise.all((await cache.keys()).map((req) => (keep.has(req.url) ? null : cache.delete(req))));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'version' && event.source) event.source.postMessage({ type: 'sw-version', version: VERSION });
});

/** Share one complete GET while CacheStorage catches up. Keep the original
 * response unconsumed so each requester and the cache get a fresh body. */
function pendingAsset(req, path, key, cache) {
  const existing = pendingAssets.get(key);
  if (existing) return existing;
  // The first page can fetch a hashed script before the worker takes control.
  // Reuse its HTTP copy on the next navigation. Stable public URLs still
  // revalidate so an update can never put old bytes under a new content hash.
  const response = fetch(new Request(req, { cache: IMMUTABLE.has(path) ? 'force-cache' : 'no-cache' }));
  const ready = response.then((res) => res.ok ? cache.put(key, res.clone()) : undefined).catch(() => {});
  const work = { response, ready };
  pendingAssets.set(key, work);
  void ready.then(() => { if (pendingAssets.get(key) === work) pendingAssets.delete(key); });
  return work;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // fonts: cache first (they never change)
  if (url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') {
    event.respondWith(caches.open(FONTS).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; })));
    return;
  }
  const path = rel(url);
  if (path === null) return; // other sites (the relay, ...): straight to the network
  if (req.mode === 'navigate' || path === '' || path === 'index.html') {
    // the page: network first (always the newest version), saved copy when offline
    event.respondWith((async () => {
      const c = await caches.open(PAGES);
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) c.put('index.html', res.clone());
        return res;
      } catch {
        return (await c.match('index.html')) || Response.error();
      }
    })());
    return;
  }
  // A ranged request must never coalesce with a full asset or another range.
  if (!(path in ASSETS) || url.search || req.headers.has('range')) return;
  event.respondWith((async () => {
    const key = keyFor(path);
    let cache;
    try {
      cache = await caches.open(CACHE);
      const hit = await cache.match(key);
      if (hit) return hit;
    } catch { return fetch(new Request(req, { cache: 'no-cache' })); }
    const work = pendingAsset(req, path, key, cache);
    event.waitUntil(work.ready);
    return (await work.response).clone();
  })());
});
