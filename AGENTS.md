# AGENTS.md — TrackLab Creative Motion Studio (v4.2)

- **Static site, no build step.** `netlify.toml` publishes the repo root (`publish = "."`). Do not add a bundler.
- `index.html` — studio entry; `src/` — ES modules (`app/` studio shell, `camera/`, `tracking/` MediaPipe hand tracker + One-Euro filter, `gestures/`, `scenes/` one file per studio, `ui/`).
- `css/` styles, `assets/` fonts/icons/hand model, `vendor/` vendored three.js and MediaPipe WASM (never edit).
- `sw.js` + `manifest.webmanifest` provide offline/PWA support — bump the cache version in `sw.js` when shipped files change.
- `tracklab-studio.html` is a generated single-file build (`node tools/make-single-html.mjs`); `legacy/tracklab-v3.html` is the previous version.
- UI copy is Bengali; target device is budget Android phones in Brave, so keep GPU/CPU cost low.
