// GestureEngine — turns smoothed landmarks into stable gestures + continuous 0..1 signals.
// Gesture state is attached to persistent track IDs; predicted data never advances recognition.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export const GESTURES = {
  NONE: { label: 'কোনো ইশারা নেই', icon: '·' },
  OPEN_PALM: { label: 'খোলা হাত (Open Palm)', icon: '🖐' },
  FIST: { label: 'মুঠো (Closed Fist)', icon: '✊' },
  PINCH: { label: 'চিমটি (Pinch)', icon: '🤏' },
  POINT: { label: '১ আঙুল (Point)', icon: '☝' },
  PEACE: { label: '২ আঙুল (Peace / V)', icon: '✌' },
  THREE: { label: '৩ আঙুল', icon: '🤟' },
  FOUR: { label: '৪ আঙুল', icon: '🖖' },
  THUMBS_UP: { label: 'থাম্বস আপ', icon: '👍' },
  OK: { label: 'OK চিহ্ন', icon: '👌' },
  ROCK: { label: 'রক (তর্জনী+কনিষ্ঠা)', icon: '🤘' },
  ILY: { label: 'I Love You', icon: '🤟' },
  CALL: { label: 'কল (বুড়ো+কনিষ্ঠা)', icon: '🤙' },
};

export const SIGNALS = {
  'hand.x': 'হাত বাম ↔ ডান',
  'hand.height': 'হাত নিচে ↕ ওপরে',
  'hand.depth': 'হাত পেছনে ↔ সামনে (দূরত্ব)',
  'hand.roll': 'হাত ঘোরানো (Roll)',
  'hand.open': 'হাত কতটা খোলা',
  'hand.pinchGap': 'বুড়ো আঙুল–তর্জনী ফাঁক',
  'hand.speed': 'হাতের গতি',
  'hand.fingers': 'আঙুল সংখ্যা',
  'two.distance': 'দুই হাতের দূরত্ব',
  'two.angle': 'দুই হাতের কোণ',
};

const d2 = (a, b, ax = 1) => Math.hypot((a.x - b.x) * ax, a.y - b.y);

class HandState {
  constructor() {
    this.ext = [false, false, false, false, false];
    this.candidate = 'NONE'; this.candFrames = 0;
    this.gesture = 'NONE'; this.since = 0;
    this.prevCenter = null; this.prevT = 0; this.speed = 0;
    this.pinched = false;
  }
}

export class GestureEngine {
  constructor() {
    this.stableFrames = 3;
    this.aspect = 4 / 3;
    this.states = new Map();
    this.frame = { hands: [], primary: null, two: null, signals: {}, events: [], source: 'none' };
    this.listeners = new Set();
    this.virtualTrackId = 'virtual-primary';
  }

  onEvent(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** @param hands fresh hands from HandTracker.detect; isNew indicates a detector result */
  update(hands, now, isNew = true) {
    const events = [];
    const out = [];
    const lifecycle = hands.lifecycle;
    const trackInfo = new Map((lifecycle?.tracks || []).map((track) => [track.id, track]));

    for (const h of hands) {
      if (!h.points || h.source === 'predicted' || h.trackStatus === 'predicted' || h.trackStatus === 'lost') continue;
      const trackId = h.trackId || h.id || `slot:${h.slot ?? 0}`;
      let state = this.states.get(trackId);
      if (!state) { state = new HandState(); this.states.set(trackId, state); }
      const slot = h.slot ?? 0;
      const features = this._features(h.points, state, now, isNew);
      if (isNew && h.source !== 'predicted') this._debounce(state, features.raw, now, slot, events, trackId);
      out.push({ ...features, id: trackId, trackId, source: 'detected', slot, handedness: h.handedness, points: h.points,
        gesture: state.gesture, since: state.since });
    }

    if (isNew) {
      const remove = new Set(lifecycle?.removedTrackIds || []);
      for (const [trackId, info] of trackInfo) {
        if (info.status === 'lost') remove.add(trackId);
      }
      for (const [trackId, state] of this.states) {
        const info = trackInfo.get(trackId);
        const predicted = info?.status === 'predicted' || hands.some((h) => (h.trackId || h.id) === trackId && h.source === 'predicted');
        if (predicted) {
          this._closeGesture(state, now, events, trackId, this._slotFor(trackId, hands, info));
          state.candidate = 'NONE'; state.candFrames = 0; state.prevCenter = null;
          continue;
        }
        if (remove.has(trackId)) {
          this._closeGesture(state, now, events, trackId, this._slotFor(trackId, hands, info));
          this.states.delete(trackId);
        }
      }
      // Compatibility for callers without lifecycle metadata: absent hands are gone.
      if (!lifecycle) {
        const present = new Set(out.map((hand) => hand.trackId));
        for (const [trackId, state] of this.states) {
          if (present.has(trackId) || trackId === this.virtualTrackId) continue;
          this._closeGesture(state, now, events, trackId, 0);
          this.states.delete(trackId);
        }
      }
    }
    out.sort((a, b) => a.slot - b.slot);
    this._compose(out, events, 'camera');
    return this.frame;
  }

  _slotFor(trackId, hands, info) {
    const hand = hands.find((item) => (item.trackId || item.id) === trackId);
    if (hand) return hand.slot ?? 0;
    return info?.slot ?? 0;
  }

  _closeGesture(state, now, events, trackId, slot) {
    if (state.gesture !== 'NONE') events.push({ type: 'exit', gesture: state.gesture, slot, trackId, t: now });
    state.gesture = 'NONE';
  }

  /** Touch/mouse fallback: a virtual hand remains independent of camera tracks. */
  updateVirtual(v, now) {
    const events = [];
    let state = this.states.get(this.virtualTrackId);
    if (!v) {
      if (state) {
        this._closeGesture(state, now, events, this.virtualTrackId, 0);
        this.states.delete(this.virtualTrackId);
      }
      this._compose([], events, 'pointer');
      return this.frame;
    }
    if (!state) { state = new HandState(); this.states.set(this.virtualTrackId, state); }
    const center = { x: v.x, y: v.y };
    if (state.prevCenter) {
      const speed = Math.hypot(center.x - state.prevCenter.x, center.y - state.prevCenter.y) / Math.max(0.008, (now - state.prevT) / 1000);
      state.speed += (speed - state.speed) * 0.25;
    }
    state.prevCenter = center; state.prevT = now;
    this._debounce(state, v.gesture || 'NONE', now, 0, events, this.virtualTrackId, 1);
    if (v.tap) events.push({ type: 'tap', gesture: v.tap, slot: 0, trackId: this.virtualTrackId, t: now });
    const hand = { id: this.virtualTrackId, trackId: this.virtualTrackId, slot: 0, source: 'detected', x: v.x, y: v.y,
      height: 1 - v.y, depth: v.depth ?? 0.5, roll: v.roll ?? 0.5, open: state.gesture === 'FIST' ? 0 : 1,
      pinchGap: v.pinchGap ?? 0.6, speed: clamp(state.speed / 2.5), fingers: state.gesture === 'FIST' ? 0 : 1,
      gesture: state.gesture, since: state.since, virtual: true };
    this._compose([hand], events, 'pointer', v.two);
    return this.frame;
  }

  _compose(hands, events, source, virtualTwo) {
    const primary = hands[0] || null;
    let two = null;
    if (hands.length >= 2) {
      const [a, b] = hands;
      const dist = Math.hypot((a.x - b.x) * this.aspect, a.y - b.y);
      two = { distance: clamp((dist - 0.12) / 0.9), angle: clamp(0.5 + Math.atan2(b.y - a.y, b.x - a.x) / Math.PI) };
    } else if (virtualTwo) two = virtualTwo;
    const signals = {};
    if (primary) {
      signals['hand.x'] = primary.x; signals['hand.height'] = primary.height; signals['hand.depth'] = primary.depth;
      signals['hand.roll'] = primary.roll; signals['hand.open'] = primary.open; signals['hand.pinchGap'] = primary.pinchGap;
      signals['hand.speed'] = primary.speed; signals['hand.fingers'] = primary.fingers;
    }
    if (two) { signals['two.distance'] = two.distance; signals['two.angle'] = two.angle; }
    this.frame = { hands, primary, two, signals, events, source };
    for (const event of events) for (const listener of this.listeners) listener(event, this.frame);
  }

  _features(points, state, now, isNew) {
    const ax = this.aspect;
    const palm = Math.max(0.02, d2(points[0], points[9], ax));
    const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
    fingers.forEach(([tip, pip], index) => {
      const ratio = d2(points[tip], points[0], ax) / Math.max(1e-4, d2(points[pip], points[0], ax));
      state.ext[index + 1] = state.ext[index + 1] ? ratio > 1.04 : ratio > 1.16;
    });
    const thumbOut = d2(points[4], points[5], ax) / palm;
    const thumbRatio = d2(points[4], points[17], ax) / Math.max(1e-4, d2(points[3], points[17], ax));
    state.ext[0] = state.ext[0] ? (thumbOut > 0.48 && thumbRatio > 1.0) : (thumbOut > 0.62 && thumbRatio > 1.06);

    const pinchDistance = d2(points[4], points[8], ax) / palm;
    state.pinched = state.pinched ? pinchDistance < 0.42 : pinchDistance < 0.3;
    const spread = [4, 8, 12, 16, 20].reduce((sum, index) => sum + d2(points[index], points[0], ax), 0) / 5 / palm;
    const open = clamp((spread - 0.95) / 0.9);
    const center = { x: (points[0].x + points[5].x + points[9].x + points[13].x + points[17].x) / 5,
      y: (points[0].y + points[5].y + points[9].y + points[13].y + points[17].y) / 5 };
    if (isNew) {
      if (state.prevCenter) {
        const dt = Math.max(0.01, (now - state.prevT) / 1000);
        const speed = Math.hypot((center.x - state.prevCenter.x) * ax, center.y - state.prevCenter.y) / dt;
        state.speed += (speed - state.speed) * 0.3;
      }
      state.prevCenter = center; state.prevT = now;
    }
    const roll = Math.atan2((points[9].x - points[0].x) * ax, -(points[9].y - points[0].y));
    const count = state.ext.filter(Boolean).length;
    const [thumb, index, middle, ring, pinky] = state.ext;
    let raw = 'NONE';
    if (state.pinched && middle && ring && pinky) raw = 'OK';
    else if (state.pinched && !(middle && ring)) raw = 'PINCH';
    else if (count === 5) raw = 'OPEN_PALM';
    else if (!index && !middle && !ring && !pinky) raw = thumb && points[4].y < points[5].y - palm * 0.3 ? 'THUMBS_UP' : 'FIST';
    else if (index && !middle && !ring && pinky) raw = thumb ? 'ILY' : 'ROCK';
    else if (thumb && !index && !middle && !ring && pinky) raw = 'CALL';
    else if (index && !middle && !ring && !pinky) raw = 'POINT';
    else if (index && middle && !ring && !pinky) raw = 'PEACE';
    else if (index && middle && ring && !pinky) raw = 'THREE';
    else if (index && middle && ring && pinky && !thumb) raw = 'FOUR';

    return { raw, x: center.x, y: center.y, height: 1 - center.y, depth: clamp((palm - 0.09) / 0.26),
      roll: clamp(0.5 + roll / Math.PI), open, pinchGap: clamp((pinchDistance - 0.15) / 1.25),
      speed: clamp(state.speed / 2.5), fingers: count / 5, ext: state.ext.slice(), palm, pinchD: pinchDistance,
      tip: points[8], thumb: points[4] };
  }

  _debounce(state, raw, now, slot, events, trackId, framesOverride) {
    const needed = framesOverride || this.stableFrames;
    if (raw === state.candidate) state.candFrames++;
    else { state.candidate = raw; state.candFrames = 1; }
    if (state.candFrames >= needed && state.gesture !== raw) {
      if (state.gesture !== 'NONE') events.push({ type: 'exit', gesture: state.gesture, slot, trackId, t: now });
      state.gesture = raw; state.since = now;
      if (raw !== 'NONE') events.push({ type: 'enter', gesture: raw, slot, trackId, t: now });
    }
  }
}
