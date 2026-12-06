// Base class every workspace scene extends. Keeps the UI + gesture mapper generic.
export class Scene {
  constructor() {
    this.id = 'scene'; this.name = ''; this.params = {}; this.paramDefs = []; this.actions = []; this.choices = [];
    this.holds = {}; this.renderScale = 1; this.paused = false;
  }
  defineParams(defs) { this.paramDefs = defs; for (const d of defs) this.params[d.key] = d.default; }
  resetParams() { for (const d of this.paramDefs) this.params[d.key] = d.default; }
  paramDef(k) { return this.paramDefs.find((d) => d.key === k); }
  actionDef(k) { return this.actions.find((a) => a.key === k); }
  setHold(k, on) { this.holds[k] = on; }
  trigger(_k, _frame) {}
  setChoice(_key, _value) {}
  getChoice(_key) { return null; }
  defaultMapping() { return { rules: [], triggers: [] }; }
  init(_ctx) {} resize(_w, _h) {} update(_dt, _frame, _t) {} render(_renderer) {} dispose() {} setPerf(_mode) {}
}
