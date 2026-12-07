// Persistent, DOM-free association for up to two hand detections.
// Track IDs are independent of detector array order and presentation slots.

const DEFAULTS = Object.freeze({
  maxHands: 2,
  maxDistance: 0.32,
  maxShapeDistance: 0.9,
  maxPredictionFrames: 2,
  maxLostFrames: 12,
  confirmationHits: 2,
  handednessPenalty: 0.04,
  unmatchedCost: 0.38,
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = (v) => Number.isFinite(v);

function pointOf(detection, index) {
  const point = detection?.points?.[index];
  return point && finite(point.x) && finite(point.y) ? point : null;
}

function describe(detection) {
  const points = detection?.points;
  if (!Array.isArray(points) || points.length < 21) return null;
  const wrist = pointOf(detection, 0);
  const middleMcp = pointOf(detection, 9);
  if (!wrist || !middleMcp) return null;
  const scale = Math.max(1e-4, Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y));
  let cx = 0, cy = 0, count = 0;
  for (const index of [0, 5, 9, 13, 17]) {
    const point = pointOf(detection, index);
    if (!point) continue;
    cx += point.x; cy += point.y; count++;
  }
  if (!count) return null;
  const shape = [];
  for (let index = 0; index < 21; index++) {
    const point = pointOf(detection, index);
    if (!point) return null;
    shape.push((point.x - wrist.x) / scale, (point.y - wrist.y) / scale);
  }
  return {
    position: { x: cx / count, y: cy / count },
    wrist: { x: wrist.x, y: wrist.y },
    scale,
    shape,
    handedness: detection.handedness || '',
    confidence: finite(detection.score) ? clamp(detection.score, 0, 1) : 1,
    detection,
  };
}

function shapeDistance(a, b) {
  let sum = 0;
  for (let index = 0; index < a.length; index++) {
    const delta = a[index] - b[index];
    sum += delta * delta;
  }
  return Math.sqrt(sum / a.length);
}

function pairCost(track, detection, timestamp, options) {
  const dt = Math.max(0, (timestamp - track.lastSeenAt) / 1000);
  const predictedX = track.position.x + clamp(track.velocity.x * dt, -0.3, 0.3);
  const predictedY = track.position.y + clamp(track.velocity.y * dt, -0.3, 0.3);
  const distance = Math.hypot(detection.position.x - predictedX, detection.position.y - predictedY);
  if (distance > options.maxDistance) return Infinity;
  const shape = shapeDistance(track.shape, detection.shape);
  if (shape > options.maxShapeDistance) return Infinity;
  const handednessMismatch = track.handedness && detection.handedness && track.handedness !== detection.handedness;
  return distance + shape * 0.16 + (handednessMismatch ? options.handednessPenalty : 0);
}

function bestAssignment(tracks, detections, timestamp, options) {
  let bestCost = Infinity;
  let best = Array(detections.length).fill(-1);
  const assigned = new Set();
  const current = Array(detections.length).fill(-1);
  function visit(index, cost) {
    if (cost >= bestCost) return;
    if (index === detections.length) { bestCost = cost; best = current.slice(); return; }
    current[index] = -1;
    visit(index + 1, cost + options.unmatchedCost);
    for (let trackIndex = 0; trackIndex < tracks.length; trackIndex++) {
      if (assigned.has(trackIndex)) continue;
      const candidateCost = pairCost(tracks[trackIndex], detections[index], timestamp, options);
      if (!finite(candidateCost) || candidateCost >= options.unmatchedCost) continue;
      assigned.add(trackIndex); current[index] = trackIndex;
      visit(index + 1, cost + candidateCost);
      assigned.delete(trackIndex);
    }
  }
  visit(0, 0);
  return best;
}

/** Maintains short-lived identities across reordering and bounded detection gaps. */
export class TrackManager {
  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.tracks = new Map();
    this.nextId = 1;
    this.pendingRemovedIds = [];
    this.lastResult = { tracks: [], removedTrackIds: [] };
  }

  reset() {
    this.pendingRemovedIds.push(...this.tracks.keys());
    this.tracks.clear();
    this.lastResult = { tracks: [], removedTrackIds: this.pendingRemovedIds.slice() };
  }

  /**
   * Update from one successfully processed detector frame. An empty array means
   * detection succeeded but found no hands; callers must not call this on errors
   * or skipped video frames.
   */
  update(input, timestamp) {
    const options = this.options;
    const detections = (Array.isArray(input) ? input : []).slice(0, options.maxHands).map(describe).filter(Boolean);
    const active = [...this.tracks.values()].sort((a, b) => a.id.localeCompare(b.id));
    const assignment = bestAssignment(active, detections, timestamp, options);
    const usedTracks = new Set();
    const removedTrackIds = this.pendingRemovedIds.splice(0);

    for (let detectionIndex = 0; detectionIndex < detections.length; detectionIndex++) {
      const detection = detections[detectionIndex];
      const trackIndex = assignment[detectionIndex];
      let track;
      if (trackIndex >= 0) {
        track = active[trackIndex];
        usedTracks.add(track.id);
        const elapsed = Math.max(1, timestamp - track.lastSeenAt) / 1000;
        const velocityX = (detection.position.x - track.position.x) / elapsed;
        const velocityY = (detection.position.y - track.position.y) / elapsed;
        track.velocity.x = track.velocity.x * 0.35 + velocityX * 0.65;
        track.velocity.y = track.velocity.y * 0.35 + velocityY * 0.65;
        track.hits++;
        track.status = track.hits >= options.confirmationHits ? 'tracked' : 'tentative';
        track.missedFrames = 0;
      } else {
        track = {
          id: `hand-${this.nextId++}`,
          status: 'tentative',
          firstSeenAt: timestamp,
          lastSeenAt: timestamp,
          ageFrames: 0,
          missedFrames: 0,
          confidence: detection.confidence,
          position: { ...detection.position },
          velocity: { x: 0, y: 0 },
          wrist: { ...detection.wrist },
          scale: detection.scale,
          shape: detection.shape,
          handedness: detection.handedness,
          hits: 1,
        };
        this.tracks.set(track.id, track);
      }
      track.lastSeenAt = timestamp;
      track.ageFrames++;
      track.confidence = detection.confidence;
      track.position = { ...detection.position };
      track.wrist = { ...detection.wrist };
      track.scale = detection.scale;
      track.shape = detection.shape;
      if (detection.handedness) track.handedness = detection.handedness;
      track._detection = detection.detection;
    }

    for (const track of active) {
      if (usedTracks.has(track.id)) continue;
      // A tentative observation has not earned a persistent identity yet.
      if (track.status === 'tentative') {
        this.tracks.delete(track.id);
        removedTrackIds.push(track.id);
        continue;
      }
      track.missedFrames++;
      track.ageFrames++;
      track.confidence *= 0.85;
      track._detection = null;
      track.status = track.missedFrames <= options.maxPredictionFrames ? 'predicted' : 'lost';
      if (track.missedFrames > options.maxLostFrames) {
        this.tracks.delete(track.id);
        removedTrackIds.push(track.id);
      }
    }

    const snapshots = [...this.tracks.values()].sort((a, b) => a.id.localeCompare(b.id)).map((track) => ({
      id: track.id,
      status: track.status,
      source: track.status === 'predicted' ? 'predicted' : track.status === 'lost' ? 'lost' : 'detected',
      firstSeenAt: track.firstSeenAt,
      lastSeenAt: track.lastSeenAt,
      ageFrames: track.ageFrames,
      missedFrames: track.missedFrames,
      confidence: track.confidence,
      position: { ...track.position },
      velocity: { ...track.velocity },
      handedness: track.handedness,
      detection: track._detection,
    }));
    this.lastResult = { tracks: snapshots, removedTrackIds };
    return this.lastResult;
  }
}
