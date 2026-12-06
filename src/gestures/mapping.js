// GestureMapper — the universal "Gesture → Parameter → Change" system.
// Continuous rules: signal (0..1) → shaped by sensitivity/invert → range → eased by response speed.
// Trigger rules: discrete gesture → scene action (tap = once on enter, hold = while active).
// Every workspace keeps its own rule set in localStorage, editable from the "Gesture Map" panel.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const KEY = (scene) => `tracklab.map.v1.${scene}`;
let uid = 0;
export const newId = () => `m${Date.now().toString(36)}${(uid++).toString(36)}`;

export class GestureMapper {
  constructor() { this.scene = null; this.rules = []; this.triggers = []; this.live = {}; this.lastTap = {}; }

  attach(scene) {
    this.scene = scene;
    this.live = {};
    const saved = this._load(scene.id);
    const defs = scene.defaultMapping();
    this.rules = (saved?.rules || defs.rules).map((r) => ({ id: newId(), enabled: true, sensitivity: 1, response: 8, invert: false, ...r }));
    this.triggers = (saved?.triggers || defs.triggers).map((t) => ({ id: newId(), enabled: true, ...t }));
  }

  resetDefaults() { localStorage.removeItem(KEY(this.scene.id)); this.attach(this.scene); }
  save() { try { localStorage.setItem(KEY(this.scene.id), JSON.stringify({ rules: this.rules.map(strip), triggers: this.triggers.map(strip) })); } catch {} }
  _load(id) { try { return JSON.parse(localStorage.getItem(KEY(id)) || 'null'); } catch { return null; } }

  /** Applies all rules for this frame. Returns the set of params currently driven by gestures. */
  apply(frame, dt) {
    const scene = this.scene; if (!scene) return new Set();
    const driven = new Set();
    for (const r of this.rules) {
      if (!r.enabled) continue;
      const s = frame.signals[r.source];
      const p = scene.paramDef(r.target);
      if (s === undefined || !p) continue;
      let v = clamp(0.5 + (s - 0.5) * r.sensitivity);
      if (r.invert) v = 1 - v;
      const lo = r.min ?? p.min, hi = r.max ?? p.max;
      const target = lo + (hi - lo) * v;
      const k = 1 - Math.exp(-dt * r.response);
      const cur = this.live[r.id] ?? scene.params[r.target];
      const next = cur + (target - cur) * k;
      this.live[r.id] = next;
      scene.params[r.target] = next;
      driven.add(r.target);
    }
    // Holds: active while the mapped gesture is active on any hand.
    const holds = {};
    for (const t of this.triggers) {
      if (!t.enabled) continue;
      const a = scene.actionDef(t.action); if (!a || a.type !== 'hold') continue;
      holds[t.action] = holds[t.action] || frame.hands.some((h) => h.gesture === t.gesture);
    }
    for (const a of scene.actions) if (a.type === 'hold') scene.setHold(a.key, !!holds[a.key]);
    // Taps: fire once when the gesture becomes active (with cooldown so it never machine-guns).
    for (const e of frame.events) {
      if (e.type !== 'enter' && e.type !== 'tap') continue;
      for (const t of this.triggers) {
        if (!t.enabled || t.gesture !== e.gesture) continue;
        const a = scene.actionDef(t.action); if (!a || a.type !== 'tap') continue;
        const last = this.lastTap[t.id] || 0;
        if (e.t - last < 700) continue;
        this.lastTap[t.id] = e.t;
        scene.trigger(t.action, frame);
      }
    }
    return driven;
  }
}

function strip(o) { const { id, ...rest } = o; return rest; }
