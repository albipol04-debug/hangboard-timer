// Service worker: permite usar la app sin conexión (por ejemplo, en el rocódromo).
// Archivos propios: primero la red, y si no hay conexión, la copia guardada.
// Fuentes de Google: primero la copia guardada.
const CACHE = 'hangtimer-v2';
const SHELL = [
  './apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
  './', './index.html', './css/styles.css', './manifest.webmanifest', './icons/icon.svg', './insultos.txt',
  './js/app.js', './js/model.js', './js/runner.js', './js/sound.js', './js/storage.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !isFont) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isFont) {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    }
    try {
      // no-cache: revalida siempre, para no mezclar archivos de versiones distintas.
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html'));
    }
  })());
});
