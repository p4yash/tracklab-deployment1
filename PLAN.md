# TrackLab — Plan

## Version note
The true version is the `VERSION` in `sw.js` (currently `tracklab-v4.3`, and `src/scenes/objects.js` exists). `AGENTS.md` may still say v4.2 — treat `sw.js` as the source of truth and update `AGENTS.md` to v4.3 as part of the first task that touches it.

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
Tasks refer to `tools/make-single-html.mjs`, `tests/`, and `docs/RESEARCH.md`. If any of these do not exist, say so in your summary. Do not silently invent a replacement for `tools/make-single-html.mjs`; create `tests/` and `docs/RESEARCH.md` only as the task requires.

## Checkpoints
(One line per finished task: date · task · what changed · tests status.)

## HANDOFF
(Write here only if the budget is running out: what is done / what remains / next step.)
