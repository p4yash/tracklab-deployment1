// TrackLab Service Worker: versioned shell resources for offline availability.
const VERSION = 'tracklab-v4.3-t1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/base.css', './css/studio.css',
  './assets/icons/icon.svg', './assets/icons/icon-192.png',
  './src/app/studio.js', './src/app/perf.js', './src/camera/camera.js',
  './src/gestures/gesture-engine.js', './src/gestures/mapping.js',
  './src/tracking/hand-tracker.js', './src/tracking/one-euro.js', './src/tracking/track-manager.js',
  './src/scenes/scene.js', './src/scenes/particles.js', './src/scenes/blackhole.js',
  './src/scenes/magic.js', './src/scenes/morph.js', './src/scenes/solar.js', './src/scenes/objects.js',
  './src/ui/overlay.js', './src/ui/panels.js',
  './vendor/three/three.module.js', './vendor/three/three.core.js',
  './vendor/mediapipe/vision_bundle.mjs',
  './assets/fonts/hind-siliguri-bengali-400-normal.woff2', './assets/fonts/hind-siliguri-bengali-600-normal.woff2',
  './assets/fonts/hind-siliguri-latin-400-normal.woff2', './assets/fonts/hind-siliguri-latin-600-normal.woff2',
  './assets/fonts/unbounded-latin-500-normal.woff2', './assets/fonts/unbounded-latin-700-normal.woff2',
  './assets/fonts/jetbrains-mono-latin-400-normal.woff2', './assets/fonts/jetbrains-mono-latin-500-normal.woff2',
];
const HEAVY = /\/(vendor|assets)\//;
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|storage\.googleapis\.com)\//;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = await caches.open(VERSION);
    for (const key of await caches.keys()) {
      if (key === VERSION) continue;
      const old = await caches.open(key);
      for (const request of await old.keys()) {
        if (/\.(wasm|task)$/.test(new URL(request.url).pathname)) {
          const response = await old.match(request);
          if (response) await keep.put(request, response);
        }
      }
      await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  const same = url.origin === self.location.origin;
  if (!same && !CDN.test(request.url)) return;
  if (same && url.pathname.startsWith('/.netlify/')) return;

  if (request.mode === 'navigate') {
    const isHome = /\/(index\.html)?$/.test(url.pathname);
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(isHome ? './index.html' : request, copy));
      }
      return response;
    }).catch(async () => (await caches.match(request, { ignoreSearch: true })) || caches.match('./index.html')));
    return;
  }
  if (!same || HEAVY.test(url.pathname)) {
    event.respondWith(caches.match(request, { ignoreSearch: true }).then((hit) => hit || fetch(request).then((response) => {
      if (response.ok || response.type === 'opaque') {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(request, copy));
      }
      return response;
    })));
    return;
  }
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request).then((response) => { if (response.ok) cache.put(request, response.clone()); return response; }).catch(() => hit);
    return hit || network;
  }));
});
