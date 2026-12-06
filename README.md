# TrackLab Creative Motion Studio

A gesture-controlled creative studio that runs entirely in the browser: your phone or laptop camera
tracks your hands (MediaPipe Hand Landmarker) and your gestures drive live visuals — particles,
a black hole, an energy orb and hand-frame camera filters, a morphing particle planet, and a
procedurally-textured solar system. The UI is in Bengali and tuned for budget Android phones
(Huawei Y7a class) in Brave.

**Studios:** হ্যান্ড ট্র্যাকিং · পার্টিকেল · ব্ল্যাক হোল · ক্যামেরা ম্যাজিক · মেটামরফোসিস · সৌরজগৎ
(plus the previous all-in-one version at `/legacy/tracklab-v3`).

## Technology
- Plain HTML + ES modules, **no build step** (Netlify publishes the repo root as-is).
- Three.js r187 (vendored in `vendor/three`) for WebGL; custom GLSL shaders for every effect.
- MediaPipe Tasks Vision 0.10.14 (vendored WASM + `hand_landmarker.task` model) with GPU → CPU fallback.
- Service worker (`sw.js`) + web manifest: after the first online visit it works offline and can be
  installed with "Add to Home screen".

## Run locally
Camera access needs HTTPS or `localhost`, so open it through a local web server, e.g.
`npx serve .` or `netlify dev`, then visit the printed `http://localhost…` address.
Opening `index.html` straight from disk (`file://`) shows a warning — use the Netlify link instead.

**Deploy:** push to the connected repo, or drag this folder onto Netlify's deploy drop zone.
**Brave camera permission:** tap the icon left of the address bar → Site settings → Camera → Allow
(on Android also Settings → Apps → Brave → Permissions → Camera).

## Single-file version
`tracklab-studio.html` is the whole studio in one HTML file (all JS, CSS and fonts inlined; three.js and
the MediaPipe engine/model come from the CDN when the file is not served from this site). It is
generated — after editing `src/` or `css/`, run `node tools/make-single-html.mjs` to refresh it.
Download it from the "⬇ HTML ফাইল" link in the top bar.

## Roadmap
See [PLAN.md](PLAN.md): 3D Volume Box & 3D objects, Media Studio & Spatial Gallery, Motion Graphics
& manual editor, Sign Communication, and final polish.
