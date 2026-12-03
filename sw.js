/* Cabinet d'Edina service worker.
 * Bump VERSION on every deploy so clients pick up the new shell. */
const VERSION = 'v1.5.1';
const SHELL = `edina-shell-${VERSION}`;
const DATA = 'edina-data';     // library.json & concepts.json (stale-while-revalidate)
const MEDIA = 'edina-media';   // images, PDFs, fonts (cache-first)

const SHELL_FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/md.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];
const DATA_FILES = ['content/library.json', 'content/concepts.json', 'content/timeline.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(SHELL_FILES);
    await (await caches.open(DATA)).addAll(DATA_FILES);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, DATA, MEDIA];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function staleWhileRevalidate(req, name, event) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  const update = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  if (hit) { event.waitUntil(update); return hit; }
  return update;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Audio uses range requests: let the network handle it.
  if (/\.(mp3|ogg|wav|m4a)$/i.test(url.pathname) || req.headers.has('range')) return;

  if (url.origin === location.origin) {
    if (req.mode === 'navigate') {
      event.respondWith(networkFirst(req, SHELL).catch(async () => (await caches.match('index.html')) || caches.match('./')));
      return;
    }
    if (url.pathname.endsWith('/content/library.json') || url.pathname.endsWith('/content/concepts.json') || url.pathname.endsWith('/content/timeline.json')) {
      event.respondWith(staleWhileRevalidate(req, DATA, event));
      return;
    }
    if (url.pathname.includes('/content/')) {
      event.respondWith(cacheFirst(req, MEDIA));
      return;
    }
    event.respondWith(networkFirst(req, SHELL));
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req, MEDIA).catch(() => new Response('', { status: 504 })));
  }
});
