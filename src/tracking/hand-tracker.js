// HandTracker — MediaPipe Hand Landmarker (Tasks Vision 0.10.14), loaded from LOCAL files.
// Order of attempts: local engine+model (works offline) → CDN fallback (online only).
// GPU delegate first, CPU fallback (some Mali GPUs on budget Android phones fail on GPU).

import { LandmarkSmoother } from './one-euro.js';

const LOCAL_ENGINE = new URL('../../vendor/mediapipe/vision_bundle.mjs', import.meta.url).href;
const LOCAL_WASM = new URL('../../vendor/mediapipe/wasm', import.meta.url).href;
const LOCAL_MODEL = new URL('../../assets/models/hand_landmarker.task', import.meta.url).href;
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const CDN_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.status = 'idle';     // idle | loading | ready | error
    this.source = '';         // 'local' | 'cdn'
    this.delegate = '';
    this.numHands = 2;
    this.confidence = 0.5;
    this.lastTs = 0;
    this.lastVideoTime = -1;
    this.smoothing = 0.6;
    this.slots = [null, null];
    this.smoothers = [new LandmarkSmoother(), new LandmarkSmoother()];
    this.inferenceMs = 0;
  }

  load(onStatus = () => {}) {
    if (this.landmarker) return Promise.resolve(true);
    if (!this._loading) this._loading = this._load(onStatus).finally(() => { if (!this.landmarker) this._loading = null; });
    return this._loading;
  }

  async _load(onStatus) {
    this.status = 'loading';
    onStatus('loading', 'হ্যান্ড-ট্র্যাকিং ইঞ্জিন লোড হচ্ছে…');
    const tries = [
      { name: 'local', engine: LOCAL_ENGINE, wasm: LOCAL_WASM, model: LOCAL_MODEL },
      { name: 'cdn', engine: `${CDN}/vision_bundle.mjs`, wasm: `${CDN}/wasm`, model: CDN_MODEL },
    ];
    for (const t of tries) {
      try {
        const vision = await import(/* @vite-ignore */ t.engine);
        const fileset = await vision.FilesetResolver.forVisionTasks(t.wasm);
        for (const delegate of ['GPU', 'CPU']) {
          try {
            this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: t.model, delegate },
              runningMode: 'VIDEO',
              numHands: this.numHands,
              minHandDetectionConfidence: this.confidence,
              minHandPresenceConfidence: this.confidence,
              minTrackingConfidence: Math.max(0.3, this.confidence - 0.1),
            });
            this.delegate = delegate;
            break;
          } catch (e) { console.warn(`[tracker] ${t.name}/${delegate} failed`, e); }
        }
        if (this.landmarker) {
          this.source = t.name;
          this.status = 'ready';
          onStatus('ready', `ট্র্যাকিং প্রস্তুত · ${t.name === 'local' ? 'লোকাল (অফলাইন)' : 'CDN'} · ${this.delegate}`);
          return true;
        }
      } catch (e) { console.warn(`[tracker] engine ${t.name} failed`, e); }
    }
    this.status = 'error';
    onStatus('error', 'হ্যান্ড-ট্র্যাকিং মডেল লোড হয়নি। পেজ রিলোড করুন; টাচ/মাউস কন্ট্রোল এখনো কাজ করবে।');
    return false;
  }

  async configure({ numHands, confidence } = {}) {
    if (numHands) this.numHands = numHands;
    if (confidence) this.confidence = confidence;
    if (!this.landmarker) return;
    await this.landmarker.setOptions({
      numHands: this.numHands,
      minHandDetectionConfidence: this.confidence,
      minHandPresenceConfidence: this.confidence,
      minTrackingConfidence: Math.max(0.3, this.confidence - 0.1),
    });
  }

  setSmoothing(v) { this.smoothing = v; this.smoothers.forEach((s) => s.setAmount(v)); }

  reset() { this.slots = [null, null]; this.smoothers.forEach((s) => s.reset()); this.lastVideoTime = -1; }

  /**
   * Runs detection on the current video frame. Returns null when no new frame was processed
   * (same video frame or engine not ready), otherwise an array of smoothed hands:
   * { points:[{x,y,z}] (0..1, mirrored if requested), handedness, score, slot }
   */
  detect(video, nowMs, mirror) {
    if (!this.landmarker || video.readyState < 2) return null;
    if (video.currentTime === this.lastVideoTime) return null; // skip duplicate frames
    this.lastVideoTime = video.currentTime;
    const ts = Math.max(nowMs, this.lastTs + 1); // MediaPipe needs strictly increasing timestamps
    this.lastTs = ts;
    const t0 = performance.now();
    let res;
    try { res = this.landmarker.detectForVideo(video, ts); } catch (e) { console.warn(e); return null; }
    this.inferenceMs = this.inferenceMs * 0.8 + (performance.now() - t0) * 0.2;

    const raw = (res.landmarks || []).map((lm, i) => ({
      points: mirror ? lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : lm,
      handedness: res.handedness?.[i]?.[0]?.categoryName || '',
      score: res.handedness?.[i]?.[0]?.score ?? 1,
    }));

    // Keep each physical hand in a stable slot (nearest wrist), so smoothing never jumps between hands.
    const used = new Set();
    const next = [null, null];
    for (const h of raw) {
      let best = -1, bestD = 0.25;
      for (let s = 0; s < 2; s++) {
        const prev = this.slots[s];
        if (!prev || used.has(s)) continue;
        const d = Math.hypot(prev.points[0].x - h.points[0].x, prev.points[0].y - h.points[0].y);
        if (d < bestD) { bestD = d; best = s; }
      }
      if (best < 0) best = !this.slots[0] && !used.has(0) ? 0 : (!this.slots[1] && !used.has(1) ? 1 : (used.has(0) ? 1 : 0));
      if (used.has(best)) continue;
      used.add(best);
      if (!this.slots[best]) this.smoothers[best].reset();
      next[best] = { ...h, slot: best, miss: 0, points: this.smoothers[best].smooth(h.points, ts) };
    }
    // Brief dropouts (1–3 frames) keep the last pose instead of flickering the hand off and on.
    for (let s = 0; s < 2; s++) {
      if (next[s]) continue;
      const prev = this.slots[s];
      if (prev && prev.miss < 3) next[s] = { ...prev, miss: prev.miss + 1 };
      else this.smoothers[s].reset();
    }
    this.slots = next;
    return next.filter(Boolean);
  }
}

export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
