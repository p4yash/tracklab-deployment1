# Copilot instructions — TrackLab

TrackLab is a browser hand-tracking creative studio (MediaPipe hand landmarks + Three.js). Static site deployed on Netlify. Target device: Huawei Y7a (4 GB RAM, Mali GPU), Brave browser.

Always read `AGENTS.md` and `PLAN.md` first.

- UI text is Bengali. Code, comments, docs and commit messages are English.
- Static site: no bundler, no `package.json`, no new dependencies. Small targeted edits, no full rewrites. Never edit `vendor/`.
- Do not break existing scenes (including the 3D studio), gesture mappings, PWA, camera fallback, or Bengali UI.
- Hand commands are data, not hardcoded. Each hand is independent (own track ID). Predicted or stale data must never behave like a fresh detection.
- Keep it light: default Low mode, bounded histories and particle counts, no per-frame allocation, dispose GPU resources on scene change.
- Research before code: read at least 2 open-source implementations and record them in `docs/RESEARCH.md` (URL, license, technique, what we wrote). Never invent sources. Do not copy code with unclear or non-permissive licenses.
- Be honest: never claim something works without running it; never invent FPS/accuracy/memory numbers ("not measured"); mark untested work "beta".
- Tests: Node built-in runner, `node --test tests/`; logic in small DOM-free modules.
- End of each task: add new `src/**/*.js` to the `SHELL` list in `sw.js`, bump `VERSION`, run `node tools/make-single-html.mjs`, run `node --test tests/` and show real output, tick `PLAN.md`, add one Checkpoints line.
- One task per session. If the budget runs out, stop with the site working and write a HANDOFF in `PLAN.md`.
