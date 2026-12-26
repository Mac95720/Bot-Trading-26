const CACHE_NAME = 'forex-bot-pro-v1';
const ASSETS = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('fetch', (e) => {
  if (e.request.url.includes('api.twelvedata.com')) return;
  e.respondWith(caches.match(e.request).then((res) => res || fetch(e.request)));
});
