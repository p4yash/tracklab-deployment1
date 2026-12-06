// GestureEngine — turns smoothed landmarks into stable gestures + continuous 0..1 signals.
// Stability: finger states use hysteresis, gestures must hold for N detection frames
// (debounce) before they become active, taps have a cooldown.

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
    this.prevCenter = null; this.speed = 0;
    this.pinched = false;
  }
}

export class GestureEngine {
  constructor() {
    this.stableFrames = 3;
    this.aspect = 4 / 3;
    this.states = [new HandState(), new HandState()];
    this.frame = { hands: [], primary: null, two: null, signals: {}, events: [], source: 'none' };
    this.listeners = new Set();
  }

  onEvent(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** @param hands array from HandTracker.detect ; isNew = fresh detection data */
  update(hands, now, isNew = true) {
    const events = [];
    const out = [];
    const present = new Set();
    for (const h of hands) {
      const st = this.states[h.slot] || (this.states[h.slot] = new HandState());
      present.add(h.slot);
      const f = this._features(h.points, st, now, isNew);
      if (isNew) this._debounce(st, f.raw, now, h.slot, events);
      out.push({ ...f, slot: h.slot, handedness: h.handedness, points: h.points, gesture: st.gesture, since: st.since });
    }
    if (isNew) {
      for (let s = 0; s < this.states.length; s++) {
        if (present.has(s)) continue;
        const st = this.states[s];
        if (st.gesture !== 'NONE') events.push({ type: 'exit', gesture: st.gesture, slot: s, t: now });
        this.states[s] = new HandState();
      }
    }
    out.sort((a, b) => a.slot - b.slot);
    this._compose(out, events, 'camera');
    return this.frame;
  }

  /** Touch/mouse fallback: a "virtual hand" so every workspace is usable without a camera. */
  updateVirtual(v, now) {
    const events = [];
    const st = this.states[0];
    if (!v) { if (st.gesture !== 'NONE') events.push({ type: 'exit', gesture: st.gesture, slot: 0, t: now }); this.states[0] = new HandState(); this._compose([], events, 'pointer'); return this.frame; }
    const center = { x: v.x, y: v.y };
    if (st.prevCenter) { const sp = Math.hypot(center.x - st.prevCenter.x, center.y - st.prevCenter.y) / Math.max(0.008, (now - st.prevT) / 1000); st.speed += (sp - st.speed) * 0.25; }
    st.prevCenter = center; st.prevT = now;
    this._debounce(st, v.gesture || 'NONE', now, 0, events, 1);
    if (v.tap) events.push({ type: 'tap', gesture: v.tap, slot: 0, t: now });
    const hand = { slot: 0, x: v.x, y: v.y, height: 1 - v.y, depth: v.depth ?? 0.5, roll: v.roll ?? 0.5, open: st.gesture === 'FIST' ? 0 : 1,
      pinchGap: v.pinchGap ?? 0.6, speed: clamp(st.speed / 2.5), fingers: st.gesture === 'FIST' ? 0 : 1, gesture: st.gesture, since: st.since, virtual: true };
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
    for (const e of events) for (const fn of this.listeners) fn(e, this.frame);
  }

  _features(p, st, now, isNew) {
    const ax = this.aspect;
    const palm = Math.max(0.02, d2(p[0], p[9], ax));
    // Finger extension with hysteresis: tip much farther from the wrist than the PIP joint.
    const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
    fingers.forEach(([tip, pip], i) => {
      const r = d2(p[tip], p[0], ax) / Math.max(1e-4, d2(p[pip], p[0], ax));
      const was = st.ext[i + 1];
      st.ext[i + 1] = was ? r > 1.04 : r > 1.16;
    });
    const thumbOut = d2(p[4], p[5], ax) / palm;           // thumb tip away from index knuckle
    const thumbR = d2(p[4], p[17], ax) / Math.max(1e-4, d2(p[3], p[17], ax));
    st.ext[0] = st.ext[0] ? (thumbOut > 0.48 && thumbR > 1.0) : (thumbOut > 0.62 && thumbR > 1.06);

    const pinchD = d2(p[4], p[8], ax) / palm;
    st.pinched = st.pinched ? pinchD < 0.42 : pinchD < 0.3;
    const spread = [4, 8, 12, 16, 20].reduce((s, k) => s + d2(p[k], p[0], ax), 0) / 5 / palm;
    const open = clamp((spread - 0.95) / 0.9);
    const center = { x: (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5, y: (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5 };
    if (isNew) {
      if (st.prevCenter) {
        const dt = Math.max(0.01, (now - st.prevT) / 1000);
        const sp = Math.hypot((center.x - st.prevCenter.x) * ax, center.y - st.prevCenter.y) / dt;
        st.speed += (sp - st.speed) * 0.3;
      }
      st.prevCenter = center; st.prevT = now;
    }
    // Roll: angle of wrist→middle-knuckle vector from vertical. ±90° → 0..1.
    const rollRad = Math.atan2((p[9].x - p[0].x) * ax, -(p[9].y - p[0].y));
    const count = st.ext.filter(Boolean).length;
    const [T, I, M, R, P] = st.ext;

    let raw = 'NONE';
    if (st.pinched && M && R && P) raw = 'OK';
    else if (st.pinched && !(M && R)) raw = 'PINCH';
    else if (count === 5) raw = 'OPEN_PALM';
    else if (!I && !M && !R && !P) raw = T && p[4].y < p[5].y - palm * 0.3 ? 'THUMBS_UP' : 'FIST';
    else if (I && !M && !R && P) raw = T ? 'ILY' : 'ROCK';
    else if (T && !I && !M && !R && P) raw = 'CALL';
    else if (I && !M && !R && !P) raw = 'POINT';
    else if (I && M && !R && !P) raw = 'PEACE';
    else if (I && M && R && !P) raw = 'THREE';
    else if (I && M && R && P && !T) raw = 'FOUR';

    return {
      raw, x: center.x, y: center.y, height: 1 - center.y,
      depth: clamp((palm - 0.09) / 0.26), roll: clamp(0.5 + rollRad / Math.PI), open,
      pinchGap: clamp((pinchD - 0.15) / 1.25), speed: clamp(st.speed / 2.5), fingers: count / 5,
      ext: st.ext.slice(), palm, pinchD, tip: p[8], thumb: p[4],
    };
  }

  _debounce(st, raw, now, slot, events, framesOverride) {
    const need = framesOverride || this.stableFrames;
    if (raw === st.candidate) st.candFrames++;
    else { st.candidate = raw; st.candFrames = 1; }
    if (st.candFrames >= need && st.gesture !== raw) {
      if (st.gesture !== 'NONE') events.push({ type: 'exit', gesture: st.gesture, slot, t: now });
      st.gesture = raw; st.since = now;
      if (raw !== 'NONE') events.push({ type: 'enter', gesture: raw, slot, t: now });
    }
  }
}
