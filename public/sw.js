/**
 * VSE Photo Editor — Offline Service Worker
 *
 * Precaches the core shell and all bundled local fonts (./fonts/*.woff2)
 * so text layers render consistently offline and in full-resolution export
 * with zero external font requests.
 */

const CACHE_NAME = 'vse-photo-editor-v2-fonts';
const AI_MODEL_CACHE = 'vse-ai-models-v1';

const FONT_ASSETS = [
  './fonts/fonts.css',
  './fonts/abril-fatface-latin-400-normal.woff2',
  './fonts/abril-fatface-latin-ext-400-normal.woff2',
  './fonts/bebas-neue-latin-400-normal.woff2',
  './fonts/bebas-neue-latin-ext-400-normal.woff2',
  './fonts/caveat-latin-500-normal.woff2',
  './fonts/caveat-latin-700-normal.woff2',
  './fonts/caveat-latin-ext-500-normal.woff2',
  './fonts/caveat-latin-ext-700-normal.woff2',
  './fonts/dancing-script-latin-500-normal.woff2',
  './fonts/dancing-script-latin-700-normal.woff2',
  './fonts/dancing-script-latin-ext-500-normal.woff2',
  './fonts/dancing-script-latin-ext-700-normal.woff2',
  './fonts/inter-cyrillic-400-italic.woff2',
  './fonts/inter-cyrillic-400-normal.woff2',
  './fonts/inter-cyrillic-700-italic.woff2',
  './fonts/inter-cyrillic-700-normal.woff2',
  './fonts/inter-cyrillic-ext-400-italic.woff2',
  './fonts/inter-cyrillic-ext-400-normal.woff2',
  './fonts/inter-cyrillic-ext-700-italic.woff2',
  './fonts/inter-cyrillic-ext-700-normal.woff2',
  './fonts/inter-greek-400-italic.woff2',
  './fonts/inter-greek-400-normal.woff2',
  './fonts/inter-greek-700-italic.woff2',
  './fonts/inter-greek-700-normal.woff2',
  './fonts/inter-greek-ext-400-italic.woff2',
  './fonts/inter-greek-ext-400-normal.woff2',
  './fonts/inter-greek-ext-700-italic.woff2',
  './fonts/inter-greek-ext-700-normal.woff2',
  './fonts/inter-latin-400-italic.woff2',
  './fonts/inter-latin-400-normal.woff2',
  './fonts/inter-latin-700-italic.woff2',
  './fonts/inter-latin-700-normal.woff2',
  './fonts/inter-latin-ext-400-italic.woff2',
  './fonts/inter-latin-ext-400-normal.woff2',
  './fonts/inter-latin-ext-700-italic.woff2',
  './fonts/inter-latin-ext-700-normal.woff2',
  './fonts/jetbrains-mono-latin-400-italic.woff2',
  './fonts/jetbrains-mono-latin-400-normal.woff2',
  './fonts/jetbrains-mono-latin-700-italic.woff2',
  './fonts/jetbrains-mono-latin-700-normal.woff2',
  './fonts/jetbrains-mono-latin-ext-400-italic.woff2',
  './fonts/jetbrains-mono-latin-ext-400-normal.woff2',
  './fonts/jetbrains-mono-latin-ext-700-italic.woff2',
  './fonts/jetbrains-mono-latin-ext-700-normal.woff2',
  './fonts/lora-latin-400-italic.woff2',
  './fonts/lora-latin-400-normal.woff2',
  './fonts/lora-latin-700-italic.woff2',
  './fonts/lora-latin-700-normal.woff2',
  './fonts/lora-latin-ext-400-italic.woff2',
  './fonts/lora-latin-ext-400-normal.woff2',
  './fonts/lora-latin-ext-700-italic.woff2',
  './fonts/lora-latin-ext-700-normal.woff2',
  './fonts/montserrat-latin-400-italic.woff2',
  './fonts/montserrat-latin-400-normal.woff2',
  './fonts/montserrat-latin-700-italic.woff2',
  './fonts/montserrat-latin-700-normal.woff2',
  './fonts/montserrat-latin-ext-400-italic.woff2',
  './fonts/montserrat-latin-ext-400-normal.woff2',
  './fonts/montserrat-latin-ext-700-italic.woff2',
  './fonts/montserrat-latin-ext-700-normal.woff2',
  './fonts/noto-sans-cyrillic-400-normal.woff2',
  './fonts/noto-sans-cyrillic-700-normal.woff2',
  './fonts/noto-sans-cyrillic-ext-400-normal.woff2',
  './fonts/noto-sans-cyrillic-ext-700-normal.woff2',
  './fonts/noto-sans-devanagari-400-normal.woff2',
  './fonts/noto-sans-devanagari-700-normal.woff2',
  './fonts/noto-sans-greek-400-normal.woff2',
  './fonts/noto-sans-greek-700-normal.woff2',
  './fonts/noto-sans-greek-ext-400-normal.woff2',
  './fonts/noto-sans-greek-ext-700-normal.woff2',
  './fonts/noto-sans-latin-400-normal.woff2',
  './fonts/noto-sans-latin-700-normal.woff2',
  './fonts/noto-sans-latin-ext-400-normal.woff2',
  './fonts/noto-sans-latin-ext-700-normal.woff2',
  './fonts/noto-sans-sinhala-latin-400-normal.woff2',
  './fonts/noto-sans-sinhala-latin-700-normal.woff2',
  './fonts/noto-sans-sinhala-latin-ext-400-normal.woff2',
  './fonts/noto-sans-sinhala-latin-ext-700-normal.woff2',
  './fonts/noto-sans-sinhala-sinhala-400-normal.woff2',
  './fonts/noto-sans-sinhala-sinhala-700-normal.woff2',
  './fonts/noto-sans-vietnamese-400-normal.woff2',
  './fonts/noto-sans-vietnamese-700-normal.woff2',
  './fonts/oswald-latin-500-normal.woff2',
  './fonts/oswald-latin-700-normal.woff2',
  './fonts/oswald-latin-ext-500-normal.woff2',
  './fonts/oswald-latin-ext-700-normal.woff2',
  './fonts/playfair-display-latin-400-italic.woff2',
  './fonts/playfair-display-latin-400-normal.woff2',
  './fonts/playfair-display-latin-700-italic.woff2',
  './fonts/playfair-display-latin-700-normal.woff2',
  './fonts/playfair-display-latin-ext-400-italic.woff2',
  './fonts/playfair-display-latin-ext-400-normal.woff2',
  './fonts/playfair-display-latin-ext-700-italic.woff2',
  './fonts/playfair-display-latin-ext-700-normal.woff2',
];

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/favicon-32.png',
  './icons/favicon-64.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  ...FONT_ASSETS,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((assetUrl) =>
            cache.add(assetUrl).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== AI_MODEL_CACHE)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache MediaPipe segmentation & face landmark models lazily on demand so AI Masking and Retouch work offline after first download.
  if (
    url.origin === 'https://storage.googleapis.com' &&
    url.pathname.startsWith('/mediapipe-models/')
  ) {
    event.respondWith(
      caches.open(AI_MODEL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // Only handle same-origin requests beyond MediaPipe models; never intercept Google OAuth/Drive or external APIs.
  if (url.origin !== self.location.origin) return;

  // Cache-first for bundled fonts, icons, vendor decoders/WASM, and hashed build assets
  if (
    url.pathname.includes('/fonts/') ||
    url.pathname.includes('/icons/') ||
    url.pathname.includes('/vendor/') ||
    url.pathname.includes('/assets/')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first with offline cache fallback for HTML/app shell
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
  );
});
