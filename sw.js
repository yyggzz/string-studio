/**
 * String Studio (弦律工坊) Offline-Capable PWA Service Worker.
 * - Pre-caches the complete static app shell on install.
 * - Uses network-first for HTML navigations (with offline index.html fallback).
 * - Uses stale-while-revalidate for static JS, CSS, and icon assets so updates roll out cleanly.
 */

const CACHE_NAME = 'string-studio-v58';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.svg?v=2',
  './apple-touch-icon.png?v=2',
  './icon-192.png',
  './icon-512.png',
  './assets/woods/rosewood.webp',
  './styles/main.css',
  './src/main.js',
  './src/data/i18n.js',
  './src/data/musicData.js',
  './src/data/progression.js',
  './src/audio/synthEngine.js',
  './src/audio/pitchDetector.js',
  './src/modules/chordDiagram.js',
  './src/modules/fretboardView.js',
  './src/modules/practiceTrainer.js',
  './src/modules/tunerView.js',
  './src/modules/metronomeView.js',
  './src/modules/miniGames.js',
  './src/modules/practiceLog.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML navigations, falling back to cached app shell offline
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Stale-while-revalidate for static assets (JS, CSS, SVG, PNG, manifest)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    )
  );
});
