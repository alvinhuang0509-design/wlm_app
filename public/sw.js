/* eslint-disable no-restricted-globals */

const CACHE_VERSION = 'v1';
const STATIC_CACHE = `wlm-static-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/history.html',
  '/trends.html',
  '/profile.html',
  '/record.html',
  '/reminders.html',
  '/settings.html',
  '/login.html',
  '/about.html',
  '/badges.html',
  '/fiber.html',
  '/fiber-favorites.html',
  '/ai-report.html',
  '/assets/app.js',
  '/assets/config.js',
  '/assets/tailwindcss.js',
  '/assets/placeholder.svg',
  '/manifest.webmanifest',
];

function isApiRequest(url) {
  return url.origin === self.location.origin && url.pathname.startsWith('/api/');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isApiRequest(url)) return; // let the page handle offline fallback (IndexedDB cache)

  // Navigation: prefer fresh HTML, fallback to cached page (or /index.html).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => null);
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const byPath = await caches.match(url.pathname);
          if (byPath) return byPath;
          return caches.match('/index.html');
        })
    );
    return;
  }

  // Static assets: cache-first, then populate cache.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        const copy = response.clone();
        caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => null);
        return response;
      });
    })
  );
});

