// Performance modes + adaptive resolution. Tuned with a budget Android phone (Huawei Y7a class:
// Kirin 710A, Mali-G51, 4 GB RAM) as the "Low" baseline.

export const PERF_MODES = {
  low: { label: 'Low', particles: 9000, maxDpr: 1, camera: { width: 320, height: 240 }, detectMs: 66, bhSteps: 56, quality: 0.6 },
  balanced: { label: 'Balanced', particles: 24000, maxDpr: 1.5, camera: { width: 640, height: 480 }, detectMs: 40, bhSteps: 90, quality: 0.8 },
  high: { label: 'High', particles: 70000, maxDpr: 2, camera: { width: 960, height: 720 }, detectMs: 16, bhSteps: 150, quality: 1 },
};

export function suggestMode() {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile && (mem <= 4 || cores <= 8)) return 'low';
  if (mem <= 4 || cores <= 4) return 'low';
  if (mobile) return 'balanced';
  return mem >= 8 && cores >= 8 ? 'high' : 'balanced';
}

/** Tracks FPS and nudges an internal render scale (0.5..1) to hold ~30+ fps. */
export class PerfMonitor {
  constructor() { this.fps = 60; this.frames = 0; this.acc = 0; this.scale = 1; this.adaptive = true; this.window = []; this.onChange = null; this.onStarve = null; }
  tick(dt) {
    this.frames++; this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc; this.frames = 0; this.acc = 0;
      this.window.push(this.fps); if (this.window.length > 4) this.window.shift();
      if (!this.adaptive || this.window.length < 4) return;
      const avg = this.window.reduce((a, b) => a + b, 0) / this.window.length;
      let next = this.scale;
      if (avg < 20 && this.scale <= 0.5) { this.window.length = 0; this.onStarve?.(avg); return; } // already at minimum scale → step down a mode
      if (avg < 24) next = Math.max(0.5, this.scale - 0.1);
      else if (avg > 52) next = Math.min(1, this.scale + 0.05);
      if (next !== this.scale) { this.scale = +next.toFixed(2); this.window.length = 0; this.onChange?.(this.scale); }
    }
  }
}
