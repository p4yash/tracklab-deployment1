# TrackLab — Plan

## Version note
The true version is the `VERSION` in `sw.js` (currently `tracklab-v4.3-t1`, and `src/scenes/objects.js` exists). `AGENTS.md` version tracks the current app baseline. The single-HTML build generator is not present in this checkout; do not replace it without approval.

## Run in this order
Work on ONE task per session. Details for each task are in `docs/AGENT_BOOK.md` (T3 onward) and `docs/AGENT_BOOK_PART1_T1-T2.md` (T1, T2).

- [ ] T1 — Persistent hand IDs + fix stale landmarks
- [ ] T2 — Universal coordinate mapper
- [ ] T3 — Independent, accurate gestures + custom gestures
- [ ] C1 — Command engine: gesture → action bindings (draft)
- [ ] T4 — Motion prediction and short occlusion
- [ ] D1 — Simplify system design (UI + code structure)
- [ ] F1 — Energy Orb and Aura HUD
- [ ] F2 — Hand Frame and camera filter accuracy
- [ ] T5 — Pink cursor + Air Pen
- [ ] F3 — 3D Volume Box refinement
- [ ] F4 — Liquid Glass Hand
- [ ] T6 — Timeline + 3D trail
- [ ] F5 — Sandevistan echo trail
- [ ] F6 — Media Studio + Spatial Gallery
- [ ] F8 — Manual editor + motion graphics + accessibility
- [ ] T7 — Diagnostics + settings + simple UI + dispose
- [ ] F7 — Poster, face/silhouette particles, pop-art (optional, heavy)
- [ ] T8 — Final verification

Short list if the budget is very low: T1, T2, T3, C1, F1, T5.

## Rules in short
Full rules are in `AGENTS.md` and `.github/copilot-instructions.md`. Static site, no bundler, no new dependencies, Bengali UI, small edits, never edit `vendor/`, never invent numbers, mark untested work "beta".

## Missing tooling note
Tasks refer to `tools/make-single-html.mjs`, `tests/`, and `docs/RESEARCH.md`. The generator is absent; the research log and focused tests were added for T1. Do not silently invent a replacement generator.

## Checkpoints
- 2026-12-07 · T1 implementation · stable track IDs, track-keyed smoothing/gesture state, predicted input suppression; automated tests not run in this environment.

## HANDOFF
