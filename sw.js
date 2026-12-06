// TrackLab service worker — makes the studio work offline after the first visit.
// • App shell (HTML, CSS, JS modules, fonts, icons) is pre-cached on install.
// • Heavy files (MediaPipe WASM ~9 MB, hand model ~7.5 MB, three.js) are cached the first
//   time they are used, then always served from the cache (cache-first).
// • Bump VERSION whenever the app files change so phones pick up the new build.
const VERSION = 'tracklab-v4.3';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/base.css', './css/studio.css',
  './assets/icons/icon.svg', './assets/icons/icon-192.png',
  './src/app/studio.js', './src/app/perf.js', './src/camera/camera.js',
  './src/gestures/gesture-engine.js', './src/gestures/mapping.js',
  './src/tracking/hand-tracker.js', './src/tracking/one-euro.js',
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

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = await caches.open(VERSION);
    for (const k of await caches.keys()) {
      if (k === VERSION) continue;
      // carry big runtime files (wasm, model) over to the new cache instead of downloading them again
      const old = await caches.open(k);
      for (const req of await old.keys()) if (/\.(wasm|task)$/.test(new URL(req.url).pathname)) { const r = await old.match(req); if (r) await keep.put(req, r); }
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (!same && !CDN.test(req.url)) return;
  if (same && url.pathname.startsWith('/.netlify/')) return;

  // Pages: network first (fresh deploys), cache as offline fallback.
  if (req.mode === 'navigate') {
    const isHome = /\/(index\.html)?$/.test(url.pathname);
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(isHome ? './index.html' : req, copy)); }
      return r;
    })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) || caches.match('./index.html')));
    return;
  }
  // Heavy / third-party files: cache first.
  if (!same || HEAVY.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return r;
    })));
    return;
  }
  // App code + styles: stale-while-revalidate.
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
