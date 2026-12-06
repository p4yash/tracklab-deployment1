// Solar System — Sun, 8 planets, orbits, the Moon, asteroid belt and a star field.
// Every texture is painted procedurally on a <canvas> at start-up (no image downloads):
// Earth continents + separate cloud layer + atmosphere glow, Jupiter's bands + Great Red Spot,
// Saturn's ring bands. Sizes and distances are scaled for display, not to real proportions.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

/* ------------------------------ procedural noise ------------------------------ */
function makeNoise(seed = 1) {
  const P = new Uint8Array(512); const r = mulberry(seed);
  const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const V = new Float32Array(256); for (let i = 0; i < 256; i++) V[i] = r();
  const fade = (t) => t * t * (3 - 2 * t);
  // value noise, periodic in x with period px (so textures wrap seamlessly around the sphere)
  const n2 = (x, y, px) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const h = (a, b) => V[P[(P[a & 255] + (b & 255)) & 511] & 255];
    const u = fade(xf), v = fade(yf);
    return (h(x0, yi) * (1 - u) + h(x1, yi) * u) * (1 - v) + (h(x0, yi + 1) * (1 - u) + h(x1, yi + 1) * u) * v;
  };
  return (x, y, oct = 4, base = 4) => { let s = 0, a = 0.5, f = base; for (let o = 0; o < oct; o++) { s += a * n2(x * f, y * f, f); a *= 0.5; f *= 2; } return s / (1 - Math.pow(0.5, oct)); };
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mix = (a, b, t) => a + (b - a) * t;
const mixC = (A, B, t) => [mix(A[0], B[0], t), mix(A[1], B[1], t), mix(A[2], B[2], t)];
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function paint(w, h, fn, alpha = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(w, h); const d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = fn(x / w, y / h); const i = (y * w + x) * 4;
    d[i] = o[0] * 255; d[i + 1] = o[1] * 255; d[i + 2] = o[2] * 255; d[i + 3] = alpha ? o[3] * 255 : 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 2;
  return t;
}

const PAINTERS = {
  sun: (n) => (u, v) => { const g = n(u, v, 5, 8); const s = n(u + 0.3, v, 3, 3); return mixC([1, 0.55, 0.12], [1, 0.95, 0.65], g * 0.7 + s * 0.4); },
  mercury: (n) => (u, v) => { const g = n(u, v, 5, 6); const c = sstep(0.62, 0.7, n(u + 0.5, v, 2, 10)); return mixC([0.42, 0.4, 0.38], [0.7, 0.68, 0.64], g - c * 0.25); },
  venus: (n) => (u, v) => { const g = n(u + n(u, v, 3, 2) * 0.3, v * 3, 4, 3); return mixC([0.78, 0.6, 0.32], [0.98, 0.88, 0.62], g); },
  earth: (n) => (u, v) => {
    const lat = Math.abs(v - 0.5) * 2; const e = n(u, v, 6, 3);
    if (lat > 0.86 + n(u, v, 3, 8) * 0.08) return [0.93, 0.96, 1];
    if (e < 0.52) return mixC([0.03, 0.12, 0.35], [0.06, 0.3, 0.55], sstep(0.3, 0.52, e));
    const dry = sstep(0.3, 0.6, n(u + 0.4, v, 3, 5)) * (1 - lat);
    return mixC(mixC([0.12, 0.36, 0.12], [0.62, 0.5, 0.3], dry), [0.55, 0.52, 0.48], sstep(0.68, 0.8, e));
  },
  clouds: (n) => (u, v) => { const c = n(u + n(u, v, 2, 3) * 0.25, v, 5, 4); const a = sstep(0.5, 0.75, c); return [1, 1, 1, a * 0.9]; },
  moon: (n) => (u, v) => { const g = n(u, v, 5, 5); const m = sstep(0.55, 0.62, n(u + 0.2, v, 2, 3)); return mixC([0.72, 0.72, 0.7], [0.38, 0.38, 0.4], m * 0.7 + (1 - g) * 0.3); },
  mars: (n) => (u, v) => { const lat = Math.abs(v - 0.5) * 2; if (lat > 0.88 + n(u, v, 2, 6) * 0.06) return [0.95, 0.93, 0.9];
    const g = n(u, v, 6, 4); return mixC([0.45, 0.17, 0.08], [0.85, 0.42, 0.2], g); },
  jupiter: (n) => (u, v) => {
    const turb = n(u, v * 2, 4, 4) * 0.08;
    const b = Math.sin((v + turb) * Math.PI * 18) * 0.5 + 0.5; const b2 = Math.sin((v + turb) * Math.PI * 7) * 0.5 + 0.5;
    let c = mixC([0.62, 0.45, 0.32], [0.95, 0.9, 0.8], b * 0.6 + b2 * 0.4);
    // Great Red Spot (southern hemisphere)
    const dx = Math.min(Math.abs(u - 0.68), 1 - Math.abs(u - 0.68)) / 0.07, dy = (v - 0.64) / 0.035; const r = Math.hypot(dx, dy);
    if (r < 1.3) c = mixC(c, mixC([0.75, 0.3, 0.18], [0.9, 0.55, 0.4], sstep(0, 1, r)), sstep(1.3, 0.8, r));
    return c;
  },
  saturn: (n) => (u, v) => { const t = n(u, v * 2, 3, 3) * 0.04; const b = Math.sin((v + t) * Math.PI * 14) * 0.5 + 0.5; return mixC([0.78, 0.66, 0.45], [0.96, 0.9, 0.72], b); },
  uranus: (n) => (u, v) => { const b = Math.sin(v * Math.PI * 8) * 0.04; return [0.6 + b, 0.85 + b, 0.9]; },
  neptune: (n) => (u, v) => { const t = n(u, v * 2, 4, 3); const b = Math.sin((v + t * 0.05) * Math.PI * 10) * 0.5 + 0.5; return mixC([0.12, 0.25, 0.7], [0.3, 0.5, 0.95], b * 0.5 + t * 0.4); },
  ring: (n) => (u) => { const g = n(u * 6, 0.5, 4, 8); const gap = sstep(0.02, 0, Math.abs(u - 0.62)) ; const a = (0.35 + g * 0.65) * sstep(0, 0.05, u) * sstep(1, 0.92, u) * (1 - gap * 0.9);
    return [...mixC([0.6, 0.52, 0.4], [0.95, 0.88, 0.72], g), a]; },
};

export const BODIES = [
  { key: 'mercury', label: 'বুধ', en: 'Mercury', r: 0.18, d: 2.3, speed: 1.6, tilt: 0.03 },
  { key: 'venus', label: 'শুক্র', en: 'Venus', r: 0.3, d: 3.1, speed: 1.17, tilt: 0.05 },
  { key: 'earth', label: 'পৃথিবী', en: 'Earth', r: 0.33, d: 4.0, speed: 1, tilt: 0.41 },
  { key: 'mars', label: 'মঙ্গল', en: 'Mars', r: 0.23, d: 4.9, speed: 0.8, tilt: 0.44 },
  { key: 'jupiter', label: 'বৃহস্পতি', en: 'Jupiter', r: 0.85, d: 7.3, speed: 0.43, tilt: 0.05 },
  { key: 'saturn', label: 'শনি', en: 'Saturn', r: 0.72, d: 9.6, speed: 0.32, tilt: 0.47 },
  { key: 'uranus', label: 'ইউরেনাস', en: 'Uranus', r: 0.48, d: 11.6, speed: 0.23, tilt: 1.7 },
  { key: 'neptune', label: 'নেপচুন', en: 'Neptune', r: 0.46, d: 13.3, speed: 0.18, tilt: 0.49 },
];
const FOCUS = [{ value: -1, label: 'সূর্য / পুরো দৃশ্য', en: 'Overview' }, ...BODIES.map((b, i) => ({ value: i, label: b.label, en: b.en }))];

const atmoVert = /* glsl */`varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const atmoFrag = /* glsl */`uniform vec3 uColor; uniform float uPower; varying vec3 vN; varying vec3 vV;
void main(){ float f=pow(1.-max(dot(vN,vV),0.),2.6); gl_FragColor=vec4(uColor*f*uPower,1.); }`;

export class SolarScene extends Scene {
  constructor() {
    super();
    this.id = 'solar';
    this.name = 'Solar System';
    this.note = 'আকার ও দূরত্বের অনুপাত বাস্তবসম্মত নয় — প্রদর্শনের জন্য স্কেল করা। সব টেক্সচার কোড দিয়ে আঁকা (procedural)।';
    this.defineParams([
      { key: 'timeSpeed', label: 'সময়ের গতি', min: 0, max: 4, step: 0.01, default: 0.6, group: 'time' },
      { key: 'spinSpeed', label: 'নিজ অক্ষে ঘূর্ণন', min: 0, max: 4, step: 0.01, default: 1, group: 'time' },
      { key: 'yaw', label: 'ঘোরানো (চারপাশে)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'view' },
      { key: 'tilt', label: 'উপর থেকে কোণ', min: 0, max: 1, step: 0.001, default: 0.35, group: 'view' },
      { key: 'zoom', label: 'জুম', min: 0, max: 1, step: 0.001, default: 0.35, group: 'view' },
      { key: 'planetScale', label: 'গ্রহের আকার', min: 0.5, max: 2.5, step: 0.01, default: 1, group: 'look' },
      { key: 'orbits', label: 'কক্ষপথ রেখা', min: 0, max: 1, step: 0.01, default: 0.35, group: 'look' },
      { key: 'sunGlow', label: 'সূর্যের আভা', min: 0, max: 2, step: 0.01, default: 1, group: 'look' },
      { key: 'atmo', label: 'বায়ুমণ্ডলের আভা', min: 0, max: 2, step: 0.01, default: 1, group: 'look' },
    ]);
    this.actions = [
      { key: 'nextPlanet', label: 'পরের গ্রহে যান', type: 'tap' },
      { key: 'prevPlanet', label: 'আগের গ্রহে যান', type: 'tap' },
      { key: 'overview', label: 'পুরো দৃশ্য', type: 'tap' },
      { key: 'freeze', label: 'সময় থামাও — ধরে রাখুন', type: 'hold' },
      { key: 'pause', label: 'চালু / Pause', type: 'tap' },
    ];
    this.choices = [{ key: 'focus', label: 'ফোকাস', options: FOCUS }];
    this.focus = -1; this.time = 0; this.target = new THREE.Vector3(); this.camDist = 30;
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.x', target: 'yaw', response: 3 },
        { source: 'hand.height', target: 'tilt', min: 0.05, max: 0.85, response: 3 },
        { source: 'two.distance', target: 'zoom', response: 4 },
        { source: 'hand.pinchGap', target: 'timeSpeed', min: 0, max: 2.5, response: 4, enabled: false },
      ],
      triggers: [
        { gesture: 'PEACE', action: 'nextPlanet' },
        { gesture: 'POINT', action: 'prevPlanet', enabled: false },
        { gesture: 'OPEN_PALM', action: 'overview' },
        { gesture: 'FIST', action: 'freeze' },
        { gesture: 'THUMBS_UP', action: 'pause' },
      ],
    };
  }

  init({ renderer, perf }) {
    this.renderer = renderer;
    const hi = (perf?.quality ?? 0.6) >= 0.8;
    const TW = hi ? 512 : 256, TH = TW / 2, SEG = hi ? 48 : 28;
    const n = makeNoise(7);
    const tex = (k, alpha) => paint(TW, TH, PAINTERS[k](n), alpha);
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
    S.add(new THREE.AmbientLight(0xffffff, 0.14));
    const sunLight = new THREE.PointLight(0xfff2dd, 2.6, 0, 0); S.add(sunLight);

    // star field
    const starN = hi ? 2500 : 1200, sp = new Float32Array(starN * 3), sc = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 120 + Math.random() * 60, s = Math.sqrt(1 - u * u);
      sp.set([Math.cos(a) * s * r, u * r, Math.sin(a) * s * r], i * 3); const b = 0.4 + Math.random() * 0.6; sc.set([b, b, b * (0.85 + Math.random() * 0.3)], i * 3);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    S.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, vertexColors: true })));

    // sun + glow sprite
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(1.3, SEG, SEG / 2), new THREE.MeshBasicMaterial({ map: tex('sun') }));
    S.add(this.sun);
    const gc = document.createElement('canvas'); gc.width = gc.height = 128; const gx = gc.getContext('2d');
    const grd = gx.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, 'rgba(255,230,160,1)'); grd.addColorStop(0.25, 'rgba(255,170,60,.55)'); grd.addColorStop(1, 'rgba(255,120,20,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 128, 128);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.set(7, 7, 1); S.add(this.glow);

    // planets
    this.orbitMat = new THREE.LineBasicMaterial({ color: 0x6f86b8, transparent: true, opacity: 0.35, depthWrite: false });
    this.planets = BODIES.map((b, i) => {
      const pivot = new THREE.Object3D(); pivot.rotation.y = Math.random() * Math.PI * 2; S.add(pivot);
      const holder = new THREE.Object3D(); holder.position.x = b.d; pivot.add(holder);
      const axis = new THREE.Object3D(); axis.rotation.z = b.tilt; holder.add(axis);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(b.r, SEG, SEG / 2), new THREE.MeshLambertMaterial({ map: tex(b.key) }));
      axis.add(mesh);
      const extra = {};
      if (b.key === 'earth') {
        extra.clouds = new THREE.Mesh(new THREE.SphereGeometry(b.r * 1.025, SEG, SEG / 2), new THREE.MeshLambertMaterial({ map: tex('clouds', true), transparent: true, depthWrite: false }));
        axis.add(extra.clouds);
        extra.atmo = this._atmo(b.r * 1.09, [0.35, 0.6, 1.0], SEG); axis.add(extra.atmo);
        const moonPivot = new THREE.Object3D(); holder.add(moonPivot);
        extra.moon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10), new THREE.MeshLambertMaterial({ map: tex('moon') }));
        extra.moon.position.x = 0.62; moonPivot.add(extra.moon); extra.moonPivot = moonPivot;
      }
      if (b.key === 'venus') { extra.atmo = this._atmo(b.r * 1.08, [1, 0.8, 0.45], SEG); axis.add(extra.atmo); }
      if (b.key === 'saturn' || b.key === 'uranus') {
        const inner = b.r * (b.key === 'saturn' ? 1.25 : 1.4), outer = b.r * (b.key === 'saturn' ? 2.3 : 1.75);
        const rg = new THREE.RingGeometry(inner, outer, hi ? 128 : 72, 1);
        const pos = rg.attributes.position, uv = rg.attributes.uv, v = new THREE.Vector3();
        for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k); uv.setXY(k, (v.length() - inner) / (outer - inner), 0.5); }
        const rt = paint(256, 4, PAINTERS.ring(n), true); rt.wrapS = THREE.ClampToEdgeWrapping;
        const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: rt, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: b.key === 'saturn' ? 1 : 0.35 }));
        ring.rotation.x = -Math.PI / 2; axis.add(ring);
      }
      // orbit line
      const pts = []; for (let k = 0; k <= 128; k++) { const a = (k / 128) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * b.d, 0, Math.sin(a) * b.d)); }
      const orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.orbitMat); S.add(orbit);
      return { ...b, i, pivot, holder, mesh, ...extra };
    });

    // asteroid belt between Mars and Jupiter
    const an = hi ? 2600 : 1200, ap = new Float32Array(an * 3);
    for (let i = 0; i < an; i++) { const a = Math.random() * Math.PI * 2, r = 5.6 + Math.random() * 0.9 + (Math.random() - 0.5) * 0.3; ap.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.18, Math.sin(a) * r], i * 3); }
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    this.belt = new THREE.Points(ag, new THREE.PointsMaterial({ color: 0xa89a88, size: 0.035, sizeAttenuation: true }));
    S.add(this.belt);
  }

  _atmo(r, color, seg) {
    const m = new THREE.ShaderMaterial({ vertexShader: atmoVert, fragmentShader: atmoFrag, uniforms: { uColor: { value: new THREE.Vector3(...color) }, uPower: { value: 1 } },
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    return new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg / 2), m);
  }

  setChoice(key, value) {
    if (key !== 'focus') return;
    this.focus = Math.max(-1, Math.min(BODIES.length - 1, +value));
    this.onChoice?.('focus', this.focus);
  }
  getChoice(key) { return key === 'focus' ? this.focus : null; }

  trigger(key) {
    const n = BODIES.length;
    if (key === 'nextPlanet') { this.setChoice('focus', this.focus + 1 >= n ? -1 : this.focus + 1); this._announce(); }
    else if (key === 'prevPlanet') { this.setChoice('focus', this.focus - 1 < -1 ? n - 1 : this.focus - 1); this._announce(); }
    else if (key === 'overview') { if (this.focus !== -1) { this.setChoice('focus', -1); this._announce(); } }
    else if (key === 'pause') { this.paused = !this.paused; this.onToast?.(this.paused ? 'সময় থেমে আছে' : 'সময় চলছে'); }
  }
  _announce() { this.onToast?.(this.focus < 0 ? 'পুরো সৌরজগৎ' : `${BODIES[this.focus].label} (${BODIES[this.focus].en})`); }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  update(dt, _frame) {
    const P = this.params;
    const run = !this.paused && !this.holds.freeze;
    const dts = run ? dt * P.timeSpeed : 0;
    this.time += dts;
    this.sun.rotation.y += dt * 0.05 * P.spinSpeed;
    this.glow.material.opacity = Math.min(1, P.sunGlow); this.glow.scale.setScalar(4 + P.sunGlow * 3.5);
    this.orbitMat.opacity = P.orbits; this.orbitMat.visible = P.orbits > 0.01;
    for (const p of this.planets) {
      p.pivot.rotation.y += dts * p.speed * 0.25;
      p.mesh.rotation.y += dt * P.spinSpeed * (p.key === 'venus' ? -0.1 : 0.6) * (run ? 1 : 0);
      p.holder.scale.setScalar(P.planetScale);
      if (p.clouds) p.clouds.rotation.y += dt * P.spinSpeed * 0.75 * (run ? 1 : 0);
      if (p.moonPivot) p.moonPivot.rotation.y += dts * 2.2;
      if (p.atmo) p.atmo.material.uniforms.uPower.value = P.atmo;
    }
    this.belt.rotation.y += dts * 0.05;

    // camera: orbit around the focused body
    const f = this.focus >= 0 ? this.planets[this.focus] : null;
    const goal = new THREE.Vector3();
    if (f) f.holder.getWorldPosition(goal);
    this.target.lerp(goal, Math.min(1, dt * 4));
    const base = f ? f.r * P.planetScale * (f.key === 'saturn' ? 9 : 7) : 34;
    const dist = base * (1.6 - P.zoom * 1.25);
    this.camDist += (dist - this.camDist) * Math.min(1, dt * 3);
    const yaw = (P.yaw - 0.5) * Math.PI * 2, pitch = 0.05 + P.tilt * 1.35;
    this.camera.position.set(
      this.target.x + Math.sin(yaw) * Math.cos(pitch) * this.camDist,
      this.target.y + Math.sin(pitch) * this.camDist,
      this.target.z + Math.cos(yaw) * Math.cos(pitch) * this.camDist);
    this.camera.lookAt(this.target);
  }

  render(renderer) { renderer.setClearColor(0x020308, 1); renderer.render(this.scene, this.camera); }
}
