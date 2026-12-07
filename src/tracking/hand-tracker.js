// HandTracker — MediaPipe Hand Landmarker (Tasks Vision 0.10.14), loaded from LOCAL files.
// Local engine/model are tried first, with CDN fallback; GPU delegate falls back to CPU.

import { LandmarkSmoother } from './one-euro.js';
import { TrackManager } from './track-manager.js';

const LOCAL_ENGINE = new URL('../../vendor/mediapipe/vision_bundle.mjs', import.meta.url).href;
const LOCAL_WASM = new URL('../../vendor/mediapipe/wasm', import.meta.url).href;
const LOCAL_MODEL = new URL('../../assets/models/hand_landmarker.task', import.meta.url).href;
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const CDN_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.status = 'idle';
    this.source = '';
    this.delegate = '';
    this.numHands = 2;
    this.confidence = 0.5;
    this.lastTs = 0;
    this.lastVideoTime = -1;
    this.smoothing = 0.6;
    this.trackManager = new TrackManager();
    this.smoothers = new Map();
    this.inferenceMs = 0;
    this.lastDetectionError = null;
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
    onStatus('error', 'হ্যান্ড-ট্র্যাকিং মডেল লোড হয়নি। পেজ রিলোড করুন; টাচ/মাউস কন্ট্রোল ব্যবহার করতে পারেন।');
    return false;
  }

  async configure({ numHands, confidence } = {}) {
    if (numHands !== undefined) this.numHands = numHands;
    if (confidence !== undefined) this.confidence = confidence;
    if (!this.landmarker) return;
    await this.landmarker.setOptions({
      numHands: this.numHands,
      minHandDetectionConfidence: this.confidence,
      minHandPresenceConfidence: this.confidence,
      minTrackingConfidence: Math.max(0.3, this.confidence - 0.1),
    });
  }

  setSmoothing(value) {
    this.smoothing = value;
    for (const smoother of this.smoothers.values()) smoother.setAmount(value);
  }

  reset() {
    this.trackManager.reset();
    for (const smoother of this.smoothers.values()) smoother.reset();
    this.smoothers.clear();
    this.lastVideoTime = -1;
    this.lastDetectionError = null;
  }

  /**
   * Returns null when no new detector result is available or detection failed.
   * A successful empty detection returns [] (with lifecycle metadata). Output
   * hands are fresh only; short-gap poses live in lifecycle metadata as predicted.
   */
  detect(video, nowMs, mirror) {
    if (!this.landmarker || video.readyState < 2) return null;
    if (video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;
    const timestamp = Math.max(nowMs, this.lastTs + 1);
    this.lastTs = timestamp;
    const start = performance.now();
    let result;
    try {
      result = this.landmarker.detectForVideo(video, timestamp);
      this.lastDetectionError = null;
    } catch (error) {
      this.lastDetectionError = error;
      console.warn('[tracker] detection failed', error);
      return null;
    }
    this.inferenceMs = this.inferenceMs * 0.8 + (performance.now() - start) * 0.2;

    const detections = (result.landmarks || []).map((landmarks, index) => ({
      points: landmarks.map((point) => ({ x: mirror ? 1 - point.x : point.x, y: point.y, z: point.z || 0 })),
      handedness: result.handedness?.[index]?.[0]?.categoryName || '',
      score: result.handedness?.[index]?.[0]?.score ?? 1,
    }));
    const lifecycle = this.trackManager.update(detections, timestamp);
    for (const id of lifecycle.removedTrackIds) {
      const smoother = this.smoothers.get(id);
      smoother?.reset();
      this.smoothers.delete(id);
    }

    const freshTracks = lifecycle.tracks.filter((track) => track.detection && track.source === 'detected')
      .sort((a, b) => a.firstSeenAt - b.firstSeenAt || a.id.localeCompare(b.id));
    const hands = freshTracks.map((track, slot) => {
      let smoother = this.smoothers.get(track.id);
      if (!smoother) {
        smoother = new LandmarkSmoother();
        smoother.setAmount(this.smoothing);
        this.smoothers.set(track.id, smoother);
      }
      return {
        ...track.detection,
        id: track.id,
        trackId: track.id,
        trackStatus: track.status,
        source: 'detected',
        slot,
        points: smoother.smooth(track.detection.points, timestamp),
      };
    });
    Object.defineProperty(hands, 'lifecycle', { value: lifecycle, enumerable: false });
    return hands;
  }
}

export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
