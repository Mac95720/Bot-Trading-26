const CACHE_NAME = 'fx-signal-pulse-v6.7';
const ASSETS = ['./', './index.html', './styles.css?v=6.7', './app.js?v=6.7', './manifest.json', './icon.svg'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.url.includes('twelvedata.com')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
