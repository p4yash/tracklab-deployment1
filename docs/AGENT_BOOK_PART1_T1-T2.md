# TrackLab Agent Command Book — Part 1: T1, T2

Project context: TrackLab, browser hand-tracking studio (MediaPipe + Three.js), Bengali UI, English code/docs, Huawei Y7a target. Part 2 (T3–T8, C1, D1, F1–F8) is in `docs/AGENT_BOOK.md`.

## T1 — Persistent hand IDs + fix stale landmarks

Read `AGENTS.md` and `PLAN.md` and follow all their rules (Bengali UI, no new dependency/bundler, small edits, light for the Y7a, never invent numbers). Do not change anything outside this task's scope.

Research (before code): from GitHub/official docs read `google-ai-edge/mediapipe-samples` (hand_landmarker) and a One Euro Filter reference; write URL, license and what you learned in `docs/RESEARCH.md`. If the web is unreachable, write that in the file.

Work — T1 in `PLAN.md`:
1. `src/tracking/track-manager.js` (new, DOM-free): a persistent id for every hand; states tentative → tracked → predicted → lost → removed; `firstSeenAt` / `lastSeenAt` / `missedFrames` / `confidence`. Association: a small cost matrix (distance between wrist and palm centers, previous motion, landmark shape similarity, handedness only as a soft hint), deterministic, configurable thresholds. One detection must not match more than one track; no new ID every frame. IDs must not swap when two hands cross.
2. `src/tracking/hand-tracker.js`: remove the identity role of `slots=[null,null]` (slot is UI metadata only). Stop returning the old pose as if it were new when `miss<3`; stale/predicted data gets a `source:'predicted'` flag. Separate "nothing detected" from "detector failed".
3. `src/gestures/gesture-engine.js`: key states by track id (currently by `h.slot` — around L65–79) so state does not get mixed up when slots change. Hands with `source:'predicted'` must not fire gesture enter/tap events.
4. `tests/track-manager.test.mjs` (node:test): ID stability, array order change, two hands crossing, disappearing for 1–2 frames and returning, one detection per track, removal after expiry.
5. Add new JS files to the `SHELL` list in `sw.js`, bump `VERSION`, run `node tools/make-single-html.mjs`.

Acceptance: `node --test tests/` all pass (include real output in the PR); the existing 12 gestures and all scenes behave as before; the v4.3 3D studio is intact. At the end tick T1 in `PLAN.md` and add one line to Checkpoints. PR description: what changed / how it was tested / limitations.

## T2 — Universal coordinate mapper

Read `AGENTS.md` and `PLAN.md` and follow the rules. (T1 must be merged; confirm from the `PLAN.md` checkpoint.)

Goal: all mirror/cover/contain/orientation math in one place.
1. `src/tracking/coord-map.js` (DOM-free): normalized ↔ screen pixels. Consider video width/height, display size, object-fit cover vs contain (crop/letterbox), mirror, front/rear camera, orientation/resize, devicePixelRatio, viewport offset.
2. Remove duplicates, keeping behavior exactly the same: `coverRect` in `src/ui/overlay.js`, `toS` in `src/scenes/magic.js`, and the cover rect usage in `src/app/studio.js` (around L318 and L328). Read these first to understand the current behavior.
3. `tests/coord-map.test.mjs`: four corners, center, mirror on/off, portrait/landscape, cover/contain.
4. Do not add any new smoothing.
5. `sw.js` `SHELL` / `VERSION`, `node tools/make-single-html.mjs`, tick T2 in `PLAN.md` + checkpoint.

Acceptance: `node --test tests/` passes; the overlay and the camera magic frame appear in the same place as before.
