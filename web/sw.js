/* Service worker: offline-first shell, fresh-when-online recipes, cached images and fonts.
   `npm run build` replaces VERSION and PRECACHE with the hashed bundle list. */
const VERSION = 'dev';
const PRECACHE = ['./', 'index.html', 'app.css', 'config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
const SHELL = `shell-${VERSION}`;
const DATA = 'data-v1';
const MEDIA = 'media-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => (VERSION === 'dev' ? self.skipWaiting() : null)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data?.type === 'cache') e.waitUntil(caches.open(DATA).then((c) => c.addAll(e.data.urls)).catch(() => {}));
});

// A stalled connection (weak signal, network switch) can hang forever: after 4s, answer from cache if we have a copy.
const networkFirst = async (req, cacheName, fallback) => {
  const cache = await caches.open(cacheName);
  const cached = () => cache.match(req, { ignoreSearch: true }).then((hit) => hit || (fallback && caches.match(fallback)));
  const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
  const slow = new Promise((r) => setTimeout(r, 4000)).then(cached).then((hit) => hit || net);
  try { return await Promise.race([net, slow]); } catch { return (await cached()) || Response.error(); }
};
const staleWhileRevalidate = async (req, cacheName, event) => {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => null);
  if (hit) { event.waitUntil(net); return hit; }
  return (await net) || Response.error();
};
const cacheFirst = async (req, cacheName) => {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(cacheName)).put(req, res.clone());
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return; // auth + AI: always live

  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, SHELL, 'index.html'));
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) return e.respondWith(cacheFirst(req, MEDIA));
  if (url.pathname.includes('/data/images/')) return e.respondWith(cacheFirst(req, MEDIA));
  if (url.pathname.includes('/data/recipes/') || url.pathname.endsWith('/data/index.json') || url.pathname.endsWith('/data/collections.json')) return e.respondWith(networkFirst(req, DATA));
  if (url.pathname.includes('/data/')) return e.respondWith(staleWhileRevalidate(req, DATA, e));
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/assets/')) return e.respondWith(cacheFirst(req, SHELL)); // content-hashed
  e.respondWith(staleWhileRevalidate(req, SHELL, e));
});
