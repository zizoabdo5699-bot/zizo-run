const CACHE = 'zizo-run-v13';
const FILES = ['./', 'index.html', '7-h1a.js', '19-h1b.js', '21-h2a.js', '4-h2b.js', 'sprite3.js', '10-sprite4a.js', '11-sprite4b.js', '12-sprite4c.js', '13-sprite4d.js', '14-sprite4e.js', '15-logo1.js', '22-logo2.js', '24-game1.js', '18-game2.js', 'fonts.css', 'manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => fetch(new Request(f, { cache: 'reload' }))
      .then((r) => (r && r.ok ? c.put(f, r) : null))
      .catch(() => null)))).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
