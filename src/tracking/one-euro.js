// One Euro Filter (Casiez et al., CHI 2012) — adaptive low-pass filter.
// Slow movement → strong smoothing (no jitter). Fast movement → light smoothing (no lag).
// Own implementation of the published algorithm: https://gery.casiez.net/1euro/

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuro {
  constructor(minCutoff = 1.2, beta = 12, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = null;
    this.dx = 0;
    this.t = 0;
  }
  filter(v, tMs) {
    if (this.x === null) { this.x = v; this.t = tMs; return v; }
    const dt = Math.max(0.002, (tMs - this.t) / 1000);
    this.t = tMs;
    const rawDx = (v - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
}

/** Smooths a full set of 21 (x,y,z) landmarks. `amount` 0 = raw, 1 = very smooth. */
export class LandmarkSmoother {
  constructor(count = 21) {
    this.count = count;
    this.filters = null;
    this.setAmount(0.6);
  }
  setAmount(amount) {
    this.amount = amount;
    // Map the user-facing 0..1 "smoothing" to One Euro parameters.
    this.minCutoff = 4.5 - amount * 4.1;   // 4.5 Hz (raw-ish) → 0.4 Hz (very smooth)
    this.beta = 40 - amount * 32;          // fast moves still respond quickly
    if (this.filters) for (const f of this.filters) for (const a of f) { a.minCutoff = this.minCutoff; a.beta = this.beta; }
  }
  reset() { this.filters = null; }
  smooth(points, tMs) {
    if (!this.filters) {
      this.filters = points.map(() => [0, 1, 2].map(() => new OneEuro(this.minCutoff, this.beta)));
    }
    return points.map((p, i) => ({
      x: this.filters[i][0].filter(p.x, tMs),
      y: this.filters[i][1].filter(p.y, tMs),
      z: this.filters[i][2].filter(p.z || 0, tMs),
    }));
  }
}
