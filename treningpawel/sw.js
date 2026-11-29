// Offline cache for /treningpawel/. Bump VERSION when any precached file changes,
// and the ?v= tag on exercises.js in index.html when that file changes.
const VERSION = 'treningpawel-v4';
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

  // Everything network first (page and its script stay in step when online),
  // cache when offline or the network is slow.
  const key = req.mode === 'navigate' ? '/treningpawel/' : req;
  event.respondWith(
    caches.open(VERSION).then((cache) =>
      Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)])
        .then((res) => {
          if (res && res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cache.match(key, { ignoreSearch: true }))
    )
  );
});
