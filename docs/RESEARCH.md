// TrackLab tracking research for T1.

## MediaPipe Hand Landmarker

- URL: https://github.com/google-ai-edge/mediapipe-samples-web/blob/20962901383b7e273e869315b41d5302f8c7238c/src/tasks/hand-landmarker.ts
- License: Apache-2.0 (repository LICENSE: https://github.com/google-ai-edge/mediapipe-samples-web/blob/20962901383b7e273e869315b41d5302f8c7238c/LICENSE)
- Technique learned: a detector result aligns each landmarks array with the corresponding handedness classification; detections are observations, not persistent application-level identities. The sample demonstrates result handling, not persistent multi-hand association.
- What TrackLab implements independently: a bounded, deterministic assignment between the current at-most-two observations and retained tracks, using predicted palm-center proximity, normalized landmark-shape distance, and handedness only as a soft cost. No sample code is copied.

## One Euro Filter

- URL: https://github.com/casiez/OneEuroFilter/blob/3e2b68b692be3465444057698819ac258ddcdc71/javascript/OneEuroFilter.js
- License: BSD-3-Clause (stated in the source header).
- Technique learned: maintain filter state per signal; use timestamps to adapt the low-pass response from filtered derivative/speed; reset state when a signal identity is discarded.
- What TrackLab implements independently: preserve the repository's existing `LandmarkSmoother` algorithm and create/retain its instance per persistent track ID. No reference implementation code is copied.
