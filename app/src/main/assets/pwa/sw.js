/**
 * VSE Photo Editor - Service Worker
 * Caches all core application shell assets for instant loading and full offline use.
 */

const CACHE_NAME = 'vse-photo-editor-v31';

// Resolve scope and fallback URLs relative to sw.js so subfolder hosting (e.g. /vse-photo-editor/) works seamlessly
const SW_SCOPE_URL = new URL('./', self.location.href);
const SW_SCOPE_PATH = SW_SCOPE_URL.pathname;
const INDEX_HTML_URL = new URL('./index.html', self.location.href).href;
const SCOPE_ROOT_URL = SW_SCOPE_URL.href;

// Core files required for the app to run offline (all relative to sw.js; heavy codecs stay lazy-loaded)
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './storage-db.js',
  './shader-engine.js',
  './image-formats.js',
  './zip-builder.js',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/favicon-64.png',
  './icons/splash-logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((oldName) => caches.delete(oldName))
      )
    )
  );
  self.clients.claim();
});

// Explicitly cache lazy-loaded RAW WASM/Worker files after the first RAW file is opened
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_RAW_CODEC_ASSETS' || !Array.isArray(data.urls)) {
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const rawUrl of data.urls) {
        try {
          const resolvedUrl = new URL(rawUrl, self.location.href);
          if (resolvedUrl.origin !== self.location.origin || !resolvedUrl.pathname.startsWith(SW_SCOPE_PATH)) {
            continue;
          }
          const existing = await cache.match(resolvedUrl.href);
          if (!existing) {
            const response = await fetch(resolvedUrl.href);
            if (response && response.status === 200) {
              await cache.put(resolvedUrl.href, response.clone());
            }
          }
        } catch (_) {
          // Ignore transient offline caching errors
        }
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Only handle same-origin GET requests inside this app's hosting folder
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(SW_SCOPE_PATH)
  ) {
    return;
  }

  // Never intercept Android WebView local photo streaming endpoint
  if (url.pathname.startsWith('/picked-photo') || url.pathname.startsWith(`${SW_SCOPE_PATH}picked-photo`)) {
    return;
  }

  // Network-first for app shell and lazy codecs so updates load cleanly, caching for offline use
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached =
          (await caches.match(event.request)) ||
          (await caches.match(event.request, { ignoreSearch: true }));
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          // Fall back to cached subfolder entry points so offline launches always open the app
          const cachedShell =
            (await caches.match(INDEX_HTML_URL)) ||
            (await caches.match(SCOPE_ROOT_URL));
          if (cachedShell) return cachedShell;
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
