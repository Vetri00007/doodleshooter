// Offline-capable Service Worker for Kingdom of Dawn PWA.
// Network-first for HTML/JS/CSS so updates ship right away; cache-first for heavy assets/vendor.
const CACHE_NAME = 'kod-v14-assets';
const SHELL = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './assets/icons/app-192.png',
  './assets/icons/app-512.png',
  './assets/icons/blood_splat.svg',
  './assets/icons/tenrings.svg',
  './assets/icons/crossbow.svg',
  './assets/icons/laser.svg',
  './assets/icons/jericho.svg',
  './assets/icons/shield.svg',
  './assets/icons/arsenal.svg',
  './assets/icons/quake.svg',
  './assets/icons/glaive.svg',
  './assets/icons/starbow.svg',
  './assets/icons/reaper.svg',
  './assets/icons/mortar.svg',
  './assets/vfx/explosion.webp',
  './assets/vfx/muzzle.webp',
  './assets/vfx/smoke.webp',
  './assets/vfx/shockwave.webp',
  './assets/vfx/scorch.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  const isAsset = p.includes('/assets/') || p.includes('/vendor/');
  if (isAsset) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
