// Offline cache for /treningpawel/. Bump VERSION when any precached file changes.
const VERSION = 'treningpawel-v1';
const PRECACHE = [
  '/treningpawel/',
  '/treningpawel/exercises.js',
  '/treningpawel/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-256x256.png',
  '/favicon-32x32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('treningpawel-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Page: network first (fresh when online), cache when offline or the network is slow.
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(VERSION).then((cache) =>
        Promise.race([fetch(req), timeout(4000)])
          .then((res) => {
            if (res && res.ok) cache.put('/treningpawel/', res.clone());
            return res;
          })
          .catch(() => cache.match('/treningpawel/'))
      )
    );
    return;
  }

  // Other files: cache first, refresh in the background.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      return network;
    })
  );
});
