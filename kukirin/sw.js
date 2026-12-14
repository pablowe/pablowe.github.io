// Offline cache for /kukirin/. Bump VERSION when the list of precached files changes.
const VERSION = 'kukirin-v2';
const PRECACHE = [
  '/kukirin/',
  '/kukirin/game.js',
  '/kukirin/leaderboard.js',
  '/kukirin/style.css',
  '/kukirin/manifest.webmanifest',
  '/kukirin/assets/barrel.png',
  '/kukirin/assets/barrier.png',
  '/kukirin/assets/barrier_small.png',
  '/kukirin/assets/bench.png',
  '/kukirin/assets/block.png',
  '/kukirin/assets/boost.png',
  '/kukirin/assets/boy_front.png',
  '/kukirin/assets/boy_hit.png',
  '/kukirin/assets/boy_run.png',
  '/kukirin/assets/clinic.png',
  '/kukirin/assets/coin1.png',
  '/kukirin/assets/coin2.png',
  '/kukirin/assets/coin3.png',
  '/kukirin/assets/cone.png',
  '/kukirin/assets/crate.png',
  '/kukirin/assets/duck1.png',
  '/kukirin/assets/duck1_r.png',
  '/kukirin/assets/duck_flap1.png',
  '/kukirin/assets/duck_flap1_r.png',
  '/kukirin/assets/duck_fly.png',
  '/kukirin/assets/duck_fly_r.png',
  '/kukirin/assets/fence.png',
  '/kukirin/assets/girl_back.png',
  '/kukirin/assets/girl_front.png',
  '/kukirin/assets/girl_push.png',
  '/kukirin/assets/girl_side.png',
  '/kukirin/assets/girl_wheelie.png',
  '/kukirin/assets/icon-192.png',
  '/kukirin/assets/icon-512.png',
  '/kukirin/assets/icon-maskable-512.png',
  '/kukirin/assets/icon.png',
  '/kukirin/assets/lamp.png',
  '/kukirin/assets/planter.png',
  '/kukirin/assets/shield.png',
  '/kukirin/assets/shield_glow.png',
  '/kukirin/assets/sign.png',
  '/kukirin/assets/spit.mp3',
  '/kukirin/assets/spit.png',
  '/kukirin/assets/splat.png',
  '/kukirin/assets/trash.png',
  '/kukirin/assets/tree.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kukirin-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // media streams use range requests (Safari needs real 206 answers): leave them to the network
  if (req.headers.has('range')) return;

  // network first so a new deploy shows up right away; cache when offline or slow
  const key = req.mode === 'navigate' ? '/kukirin/' : req;
  event.respondWith(
    caches.open(VERSION).then((cache) =>
      Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)])
        .then((res) => {
          if (res && res.ok && res.status === 200) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cache.match(key, { ignoreSearch: true }))
    )
  );
});
