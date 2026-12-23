const version = 'dd2c0e5575d09814';
const files = [
  "index.html",
  "manifest.webmanifest",
  "dist/garden.bundle.js",
  "css/fonts.css",
  "css/style.css",
  "assets/icon-180.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-maskable.png",
  "assets/fonts/manrope-cyrillic-400-normal.woff2",
  "assets/fonts/manrope-latin-400-normal.woff2",
  "assets/fonts/manrope-cyrillic-600-normal.woff2",
  "assets/fonts/manrope-latin-600-normal.woff2",
  "assets/fonts/cormorant-cyrillic-600-normal.woff2",
  "assets/fonts/cormorant-latin-600-normal.woff2"
];
// Список ресурсов и версия кэша добавляются при сборке.
const prefix = 'miniJGarden:' + self.registration.scope + ':';
const cacheName = prefix + version;
const index = new URL('index.html', self.registration.scope).href;
const urls = new Set(files.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  // Не заменяем предыдущую версию, пока не загружен весь комплект.
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(Array.from(urls, url => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url = request.url;
  if (request.mode === 'navigate') {
    const path = url.split('?')[0];
    if (path === self.registration.scope || path === index) url = index;
  }
  if (!urls.has(url)) return;
  event.respondWith(caches.match(url, { cacheName }).then(response => response || fetch(request)));
});
