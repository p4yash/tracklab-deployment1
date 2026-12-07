# TrackLab Agent Command Book (English) — Part 2: T3–T8, C1, D1, F1–F8

> Add this whole file to `docs/AGENT_BOOK.md` exactly as written. Do not summarize or change anything.
> Task files can later be split into `docs/tasks/<ID>.md`.
> Part 1 (T1, T2, master prompt) is separate. Tasks run in this order:
> `T1 → T2 → T3 → C1 → T4 → D1 → F1 → F2 → T5 → F3 → F4 → T6 → F5 → F6 → F8 → T7 → F7 → T8`
> Low-budget short list: **T1, T2, T3, C1, F1, T5**.

## Project context (applies to every task)

- Project: TrackLab, a browser hand-tracking creative studio (MediaPipe hand landmarks + Three.js). Static site, deployed on Netlify. Repo: `p4yash/tracklab-deployment1`.
- UI language: Bengali (keep all user-facing text in Bengali). Code, comments, docs, commit messages: English.
- Target device: Huawei Y7a (4 GB RAM, Mali GPU), Brave browser. Everything must stay light.
- Owner's complaint: many features were copied from trendy Instagram reels and do not meet expectations; the system design should be simpler and more professional.
- Hand commands must NOT be fixed. Each hand is independent and more accurate.

## Standard Gates (referenced by D1 and every F task — apply them in full)

**Research Gate (mandatory — code written without it makes the task incomplete):**
Before writing code, use web search/fetch to read at least 2 open-source implementations of the feature's technique on GitHub or in official docs. In `docs/RESEARCH.md` record for each: URL · license · technique learned · what we wrote ourselves. Search keywords are given inside each task. If the web is unreachable, write that in the file, label the feature "research not done", and continue. Never invent sources or URLs. If the license is not clear and permissive (MIT/Apache/BSD), or the source is TouchDesigner/Derivative samples or an unlicensed demo, do NOT copy code — take the idea and write your own.

**Quality Gate:**
The feature must reach the intended *feel* of the reel (see "Expectation" in each task); "something is visible on screen" is not enough. If it is too heavy for the Y7a, ship a simplified Low-mode version or turn it off. Particle counts and resolution values are starting guesses only — if not measured on a real device, write "not measured"; never invent numbers.

**Standard Finish (end of every task):**
Add every new `src/**/*.js` file to the `SHELL` list in `sw.js`; bump `VERSION`; run `node tools/make-single-html.mjs`; run `node --test tests/` and paste the real output; tick the task in `PLAN.md` and add one line to Checkpoints. Mark any incomplete or untested part "beta".

Every task starts with: read `AGENTS.md` and `PLAN.md` and follow all their rules (previous tasks must be merged per `PLAN.md`).

---

## T3 — Independent, accurate gestures + custom gestures

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1 and T2 must be merged.)

Research: read GitHub `mediapipe-samples` (`gesture_recognizer`) and the 21-landmark hand schema; update `docs/RESEARCH.md`.

Work:
1. In `gesture-engine.js`, compute finger state independent of rotation and scale: per-finger joint angle/curl (0–1), finger-to-palm distance, normalized by hand size (wrist → middle MCP). Do not use orientation-dependent conditions like `tip.y < pip.y`.
2. Every gesture becomes a data definition (per-finger curl ranges + optional conditions). Port the existing 12 gestures to this format; results must stay the same as before. Do not break existing SIGNALS (`hand.x`, `pinchGap`, etc.) or the rules in `mapping.js`.
3. Each hand is fully independent (own track id, debounce, hysteresis, cooldown). Per-gesture confidence; no trigger at low confidence.
4. Custom gestures (label "beta"): record a pose and name it; nearest-neighbour match on the normalized landmark vector + threshold; store in `localStorage` (never camera images); simple Bengali UI in the panel.
5. `tests/gesture.test.mjs`: synthetic landmarks for every gesture, rotated and scaled variants, two independent hands, custom match.
6. **Commands are not fixed, they are independent:** gesture → action bindings can be set per *hand role* and per *two-hand combination* (e.g. left-hand fist = X, right-hand fist = Y, both hands open together = Z). Role = "primary/secondary hand" (handedness as a soft hint + track ID), not tied only to a Left/Right label. In T3 implement the data model and per-hand independence; the full binding engine and UI are in C1.
7. Per-gesture and per-custom-gesture "sensitivity" slider (threshold); configurable hold-time to reduce false triggers.
8. Standard Finish.

Acceptance: tests pass; old gestures behave as before; correct on a rotated hand; two-hand gestures do not get mixed up.

---

## C1 — Command engine: gesture → action bindings (new task, draft)

> Note: the original C1 text was not available when this file was prepared. This C1 is a new draft written from the owner's stated requirement (commands must not be fixed; each hand independent; two-hand combinations). Review it before relying on it.

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T3 must be merged.)

Research: look at how open-source hand-gesture projects separate "recognition" from "action mapping" (search: "gesture to action mapping state machine javascript", "mediapipe gesture control config json"). Record in `docs/RESEARCH.md`.

Goal: one small, DOM-free command layer between the gesture engine (T3) and the actions in the app. Nothing hardcoded.

Work:
1. `src/commands/command-engine.js` (DOM-free): consumes gesture events (gesture id, track id, role, confidence, phase: enter/hold/exit/tap) and emits actions via a registry of named actions (`registerAction(name, handler)`).
2. Binding = data: `{ id, trigger: { gesture, role: primary|secondary|any, phase, minConfidence, holdMs }, combo?: { withGesture, withRole, maxDeltaMs }, action, params, enabledInScenes?: [...] }`. Support single-hand and two-hand combo triggers (e.g. both hands open together).
3. Roles: primary/secondary hand is decided from track ID + handedness as a soft hint; if roles swap or a hand is lost, bindings must not fire from predicted/stale data (see T1/T4 `source:'predicted'` rule).
4. Conflict resolution: deterministic priority (combo beats single; more specific beats general); a gesture used in a combo must not also fire its single-hand binding during the combo window (configurable).
5. Per-binding sensitivity and hold time (reuse T3 sliders); cooldown per binding; per-hand independent state.
6. Presets: ship 2–3 default binding sets (simple / creative / two-hand) as JSON; the user can edit, duplicate, reset. Store in `localStorage` with `schemaVersion`; migrate the old `mapping.js` saved rules without losing them.
7. Simple Bengali UI in the panel (collapsed under "advanced"): list of bindings, pick hand role, gesture, action; test button that shows the live detected gesture and which binding would fire. Touch targets ≥ 44px.
8. `tests/command-engine.test.mjs`: role swap, lost hand, predicted data ignored, combo vs single priority, cooldown, migration of old rules, two hands independent.
9. Standard Finish.

Acceptance: tests pass; old mappings still work after migration; no gesture→action pair is hardcoded outside data; two hands never trigger each other's bindings by mistake.

---

## T4 — Motion prediction and short occlusion

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T3 merged.)

Research: read reference implementations of One Euro and alpha-beta / constant-velocity Kalman from GitHub/docs; record in `docs/RESEARCH.md`.

Work:
1. `src/tracking/motion.js` (DOM-free): alpha-beta or Kalman; keep raw / filtered / predicted separate; uncertainty grows with `missedFrames`; prediction lasts at most N frames (configurable), then the track becomes lost. Blend back without a jerk on reacquisition.
2. Reset on camera change / resolution change / long absence / invalid timestamp.
3. `tests/bench-filters.mjs`: compare on synthetic paths raw→OneEuro, raw→Kalman, raw→Kalman→light OneEuro: jitter, lag, CPU time. The best measured configuration becomes the default; put results in a table in the PR. Do not stack filters blindly. Synthetic results are not real-device results — state clearly "not measured on device".
4. Predicted points are visually distinct in the UI/overlay (dashed/translucent).
5. `tests/motion.test.mjs`: uncertainty growth, expiry, no big jump on reacquisition.
6. Standard Finish.

---

## D1 — Simplify the system design and make it professional (UI + code structure)

Read `AGENTS.md` and `PLAN.md`; follow all rules. (Earlier tasks must be merged per `PLAN.md`.)
Apply the **Standard Gates** (Research Gate and Quality Gate).

Problem: there are many features but they are messy and heavy — the user's expectations are not met. Goal: less complex, clearer, professional.

Research keywords: "mobile-first creative tool UI patterns bottom sheet", "three.js scene lifecycle dispose pattern", "MediaPipe web hand tracking app architecture".

Work:
1. Short audit: read `src/app/studio.js`, `src/ui/panels.js`, `index.html`, `css/`; write `docs/DESIGN_AUDIT.md`: duplicate code, unnecessary controls, crowded areas, broken/slow parts (with proof from the code).
2. UI: the main screen shows only the camera/scene + one small toolbar (switch studio, camera, performance, settings). All advanced sliders go into collapsible panels/bottom sheets. Each studio has a default "simple" view (3–5 main controls) and an "advanced" view. Bengali text short; icon + label consistent; touch targets ≥ 44px; correct in portrait and landscape.
3. Code: move repeated scene code (camera-cover mapping, filters, trails) into common modules (`src/lib/…`); behavior must not change. On scene switch, dispose geometry/material/texture/render-target; only one scene active at a time.
4. Defaults: Low mode, 1 hand; heavy features off. First run: a 3-step mini guide (camera permission → show your hand → try one gesture).
5. Do not remove any feature; only organize.

Acceptance: every previous studio opens; main screen is clean; duplication reduced (state how many lines were removed, measured).

Standard Finish.

---

## F1 — Energy Orb and Aura HUD (reels #8 and #5 — highest priority)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: a blue-white swirling glowing ball above the palm (follows the hand smoothly, scales with hand size); around the palm a rotating colorful radial bars, orbit circles and lines (Aura) — rotation and intensity change with hand speed and openness.
Existing: `magic.js` already has an Energy Orb — read it first and find what is missing (glow, trail, smoothness, behavior when the hand is lost), then improve it. Add the Aura new (inside `magic.js` or as a separate module — write the reason).
Research keywords: "three.js additive blending glow sprite shader", "GPU particles curl noise three.js", "radial HUD canvas generative", "hand tracking particle orb mediapipe three.js".
Technique hints: glow = additive blending + small downscaled blur (not full UnrealBloom — too heavy on the Y7a); trail = feedback buffer (ping-pong render target) + decay; Aura = small instanced lines/circles, rotation in the vertex shader (no per-frame allocation).
Integration: position via `coord-map`; speed/size from the track ID's filtered data; predicted → faded/static; lost → gradually fade out.
Low mode: small particle count, trail off.
Tests (Node): coord/motion-independent logic (size ↔ hand-size mapping, clamping).

Standard Finish.

---

## F2 — Hand Frame and camera filter accuracy (reels #2, #10, #4)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: a quadrilateral frame made with the fingers of both hands — corners stay stuck to the fingertips, do not jitter, perspective stays correct when rotated; inside the frame the filters (thermal, scan, halftone, ink-poster, invert, hue, mosaic, invisibility) look clean and smooth; multiple frames layered + poster text (reel #4).
Known problem: `PLAN.md` and old notes say Hand Frame / 3D Portal have accuracy problems. First read `magic.js` (`toS`, target corners, follow) and find the cause; write it in `docs/RESEARCH.md` or `DESIGN_AUDIT` (from reading the code, not guessing).
Research keywords: "perspective quad homography canvas webgl", "webgl video texture quad corners shader", "one euro filter per corner jitter", "invisibility cloak background capture webgl".
Work:
1. Corner position: use `coord-map` + track-ID-based filtered/predicted data; a light separate filter per corner; the frame must not "flip" if IDs swap between the two hands (depends on T1).
2. Perspective: correct homography / distortion-free two-triangle texture mapping from the four corners (fix any curved artifacts from interpolation).
3. If a hand is lost, the frame fades out over a limited time (labelled predicted), no sudden jump.
4. Unify the filter pipeline (do not break existing filters).
5. Optional: 2nd/3rd frame layers and text overlay (beta).
Tests: corner order / flip prevention, fade logic when a hand is lost.

Standard Finish.

---

## T5 — Pink cursor + Air Pen

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T4 merged.)
License: the Air Pen demo has no LICENSE and the TouchDesigner samples are restricted — do not copy code, take ideas only. Write your own code and use the existing `HandTracker` / track id (no separate tracking engine).

Work:
1. `src/features/fingertip.js`: a pink/magenta cursor on landmark 8 (via `coord-map`); configurable color/size; light trail. detected = filled dot, predicted = dashed, lost = nothing (or a faded last position).
2. `src/features/airpen.js`: draw with a pinch (thumb 4 – index 8) or a configurable gesture; brush color/thickness/opacity; each stroke carries a timestamp and track id.
3. If tracking is lost or predicted, the stroke ends — never join a gap with a straight line.
4. Undo/Redo/Clear; PNG export (optional JSON); stroke history bounded.
5. Mobile touch buttons (everything works without a keyboard); Bengali labels; "beta" mark; put it in a new workspace or the existing "Hand tracking" as seems right (follow the "Adding a studio" rule in `AGENTS.md`) — write the reason.
6. `tests/airpen.test.mjs`: stroke split on dropout, undo/redo, limits.
7. Standard Finish.

---

## F3 — 3D Volume Box and 3D studio refinement (reel #3)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: one hand holds a 3D wireframe box that stays attached to the hand (position, size = hand distance, rotation = roll); the other hand's gesture changes the object inside (fire, smoke, flower, dragon); no jitter, no false gesture triggers.
Existing: v4.3 has `src/scenes/objects.js` (343 lines, 7 keys) — read it first and write what exists/is missing. It has not been tested on a device.
Research keywords: "three.js GPU particles fire smoke vertex shader", "three.js instanced particles soft sprite", "hand anchored 3d object mediapipe three.js".
Work: (1) run the other-hand gesture through T3 confidence/debounce (and C1 bindings) to reduce false triggers; (2) box position and rotation from filtered data, fade out when the hand is lost; (3) lower particle count in Low mode; (4) improve smoke/fire look (soft sprite, additive/normal blending, size-fade) — change only what can be understood from reading the code; (5) correct dispose.

Standard Finish.

---

## F4 — Liquid Glass Hand (reel #11)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: a glassy, liquid-like, wavy outline around the hand; moving fingers leaves a smooth glossy trail and slight distortion — a feeling that "the air has a surface".
Research keywords: "webgl metaball outline", "signed distance field hand outline canvas", "fresnel glass shader three.js", "ribbon trail three.js", "feedback buffer displacement distortion".
Technique hints: hand skeleton from the 21 landmarks → thick capsule/stream (offscreen low-res canvas or SDF in a shader) → fresnel/gradient gloss + light noise wave; trail = ring buffer + feedback decay. Avoid heavy full-screen passes; render at 40–50% resolution and upscale (starting guess, not measured).
Limit: in Low mode only a simple outline + trail.
Label: "beta".

Standard Finish.

---

## T6 — Timeline + 3D trail

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T5 merged.)

1. `src/tracking/timeline.js` (DOM-free): ring buffer; sample `{timestamp, trackId, source: detected|filtered|predicted, confidence, position, velocity, gesture}`; 5/15/30 second presets; pause/clear; JSON export/import (with `schemaVersion`). Never store camera video.
2. Three.js trail (in the existing 3D engine, separate module): brightness/thickness by speed; label z as "approximate relative depth" (not meters). In Low mode a short trail and fewer updates; dispose geometry/material correctly.
3. `tests/timeline.test.mjs`: ring-buffer limit, export/import, schemaVersion.
4. Standard Finish.

---

## F5 — Sandevistan echo trail (reel #13)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: while moving, rainbow-gradient "echo" copies of past frames stay behind; the hand gets the same echo.
Research keywords: "video echo trail effect webgl ring buffer frames", "sandevistan effect shader", "frame history texture array three.js", "background subtraction silhouette canvas".
Technique hints: ring-buffer 4–8 camera frames in small (320×240 or less) offscreen textures; tint each copy by hue with decreasing alpha; to show only the moving part without a silhouette use frame difference (simple technique; inspiration only from the TouchDesigner sample idea, no code copying). Hand echo = landmark history (reuse the T6 timeline/ring buffer).
Trigger: button + configurable gesture (skip the frown trigger — it needs a face model).
Memory: bounded, no per-frame allocation; 3 copies in Low mode.
Label: "beta".

Standard Finish.

---

## F6 — Media Studio + Spatial Gallery (P4, reel #6)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Expectation: upload multiple images/videos (drag-drop/file picker); layer list; position/scale/rotation/opacity/brightness/contrast/saturation/blur; text overlay; move/scale/rotate the selected layer with the hand. Spatial gallery: images float in 3D space; spreading both hands expands/zooms, rotating orbits.
Research keywords: "three.js image plane gallery 3d carousel", "VideoTexture three.js object URL", "Blob URL large video memory", "drag drop file input mobile".
Rules: use Blob URLs (do not copy large videos into memory); clear Bengali message for unsupported formats; limits on file count/size; `URL.revokeObjectURL` and texture dispose; verify the file input works on mobile. IndexedDB persistence optional (beta).
Gallery: use the existing two-hand SIGNALS (`two.distance` / `two.angle`).
Low mode: smaller texture size, fewer planes.

Standard Finish.

---

## F8 — Manual editor and motion graphics (P5) + accessibility (P6)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

P5: neon trail / glow / energy ring / glitch / wave distortion — each with a toggle + intensity; color picker, brush/eraser, Undo/Redo, project Save/Load (JSON), reset. (Reuse the T5 Air Pen stroke/undo module — no duplicates.)
P6: 8–10 built-in gestures → Bengali and English text; use the T3 custom gesture training; `speechSynthesis` output (tell the user if no Bengali voice is available); label: "gesture-to-text assistant, not a full sign-language translator".
Research keywords: "web speech synthesis bengali voice availability android", "canvas undo redo stroke history pattern".

Standard Finish.

---

## T7 — Diagnostics + settings + simple professional UI + dispose

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T6 merged.)

1. Collapsible "Tracking Diagnostics" panel (Bengali): FPS, inference ms, dropped frames, active track count, status, delegate (GPU/CPU), actual camera resolution.
2. Settings (only what really exists): number of hands, confidence, smoothing, prediction strength / max frames, track retention, mirror, cursor color, Air Pen on/off, timeline length, performance preset, tracker reset. Advanced options collapsed; main screen clean; touch-friendly.
3. Verify and fix Three.js geometry/material/texture dispose on scene switch; timeout and cleanup for camera/model loading.
4. Update `README.md` and `AGENTS.md`: new modules, data contracts, test commands, known limitations.
5. Standard Finish.

---

## F7 — Poster, face/silhouette particles and pop-art (reels #7, #12 — optional, heavy)

Read `AGENTS.md` and `PLAN.md`; follow all rules. Apply the **Standard Gates**.

Only after all earlier tasks are done and measured on the Y7a. Default off.
Expectation: a particle cloud from a person's silhouette (opening the hand increases noise and spreads it); a pop-art scene (halftone, speed lines, floating cubes, outline on the silhouette).
Research (with licenses): "mediapipe selfie segmentation web", "image segmenter tasks-vision" — which model / size / license, mobile cost. Before bundling a model, report its size and license; if unclear, drop it and use a simple alternative based on camera brightness / frame difference.
Lazy-load the model; cache it; fall back to the simple mode on failure. Label "beta".

Standard Finish.

---

## T8 — Final verification

Read `AGENTS.md` and `PLAN.md`; follow the rules. (T1–T7 merged.)

1. Include the real output of `node --test tests/` in the PR.
2. Run `node tools/make-single-html.mjs` to build `tracklab-studio.html`; state clearly which dependencies stay external (three.js CDN, MediaPipe/WASM/model when files live outside this site). If not everything is embedded, never say "fully offline".
3. Verify with a script that every new file is in the `sw.js` `SHELL` list (is every `src/**/*.js` listed?) and that `VERSION` was bumped.
4. Regression: the 7 studios (tracking, particles, blackhole, magic, morph, solar, objects) still import correctly — as far as static Node verification allows (import graph, syntax). If not run in a browser, say so clearly.
5. `docs/TEST_ANDROID_BN.md`: the owner's manual test list for Huawei Y7a / Brave — one hand still, slow/fast motion, hand disappearing and returning, two hands crossing, low light, front/rear camera, portrait/landscape, camera switch, permission denied; with the expected result for each.
6. `docs/REPORT.md`: table of measured vs "not measured" metrics; changelog; known limitations.
7. Tick T8 in `PLAN.md`.
