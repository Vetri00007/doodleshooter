// Offline-capable Service Worker for Kingdom of Dawn PWA.
// Network-first for HTML/JS/CSS so updates ship right away; cache-first for heavy assets/vendor.
const CACHE_NAME = 'kod-v15-r2';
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
  './assets/hdri/plains_sunset_1k.hdr',
  './assets/mat_p2/grass_color.jpg',
  './assets/mat_p2/grass_normal.jpg',
  './assets/mat_p2/grass_rough.jpg',
  './assets/mat_p2/dirt_color.jpg',
  './assets/mat_p2/dirt_normal.jpg',
  './assets/mat_p2/dirt_rough.jpg',
  './assets/mat_p2/cobble_color.jpg',
  './assets/mat_p2/cobble_normal.jpg',
  './assets/mat_p2/cobble_rough.jpg',
  './assets/mat_p2/rock_terrain_color.jpg',
  './assets/mat_p2/rock_terrain_normal.jpg',
  './assets/mat_p2/rock_terrain_rough.jpg',
  './assets/mat_p2/bark_color.jpg',
  './assets/mat_p2/bark_normal.jpg',
  './assets/mat_p2/bark_rough.jpg',
  './assets/mat_p2/tree_leaves_rgba.webp',
  './assets/mat_p3/bricks_color.jpg',
  './assets/mat_p3/bricks_normal.jpg',
  './assets/mat_p3/bricks_rough.jpg',
  './assets/mat_p3/flag_color.jpg',
  './assets/mat_p3/flag_normal.jpg',
  './assets/mat_p3/flag_rough.jpg',
  './assets/mat_p3/wood_color.jpg',
  './assets/mat_p3/wood_normal.jpg',
  './assets/mat_p3/wood_rough.jpg',
  './assets/mat_p3/roof_color.jpg',
  './assets/mat_p3/roof_normal.jpg',
  './assets/mat_p3/roof_rough.jpg',
  './assets/mat_p3/iron_color.jpg',
  './assets/mat_p3/iron_normal.jpg',
  './assets/mat_p3/iron_rough.jpg',
  './assets/models/mjolnir/hero_viking.glb',
  './assets/models/mjolnir/billy_goat.glb',
  './assets/models/mjolnir/war_chariot.glb',
  './assets/models/isra/isra.glb',
  './assets/models/isra/ice_golem.glb',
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
