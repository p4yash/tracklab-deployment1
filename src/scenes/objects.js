// 3D Studio (M3) — two views in one workspace:
//  • ভলিউম বক্স: a wireframe cube that sticks to one hand (position, size = hand distance, tilt = roll).
//    The other hand picks what lives inside: ☝ fire · ✌ smoke · 🤟(3) lily · 🖐 dragon wings.
//    Content is ported from legacy/tracklab-v3.html (fx_volume) but rebuilt as three.js meshes and
//    GPU particles — fire/smoke move entirely in the vertex shader, so no per-frame allocations.
//  • ৩ডি অবজেক্ট: Sphere / Cube / Torus / Icosahedron with colour, roughness, metalness,
//    transparency and spin speed — rotated and scaled by the hand.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

export const VIEWS = [
  { value: 0, label: 'ভলিউম বক্স', en: '3D Volume Box' },
  { value: 1, label: '৩ডি অবজেক্ট', en: '3D Object' },
];
export const CONTENTS = [
  { value: 0, label: 'আগুন', en: 'Fire (☝)' },
  { value: 1, label: 'ধোঁয়া', en: 'Smoke (✌)' },
  { value: 2, label: 'লিলি ফুল', en: 'Lily (3 fingers)' },
  { value: 3, label: 'ড্রাগন উইংস', en: 'Dragon wings (🖐)' },
];
export const SHAPES = [
  { value: 0, label: 'Sphere', en: 'গোলক' },
  { value: 1, label: 'Cube', en: 'কিউব' },
  { value: 2, label: 'Torus', en: 'টরাস' },
  { value: 3, label: 'Icosahedron', en: 'আইকোসাহেড্রন' },
];
// gesture of the *other* hand → box content
const PICK = { POINT: 0, PEACE: 1, THREE: 2, OPEN_PALM: 3 };

const fxVert = /* glsl */`
attribute vec4 aSeed;
uniform float uT, uPixel, uSize, uMode, uHue;
varying vec4 vCol;
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(0.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
void main(){
  vec3 p; float size; vec3 col; float a;
  if(uMode<0.5){ // fire: rises from the island floor, life = fract(time + seed)
    float life=fract(uT*0.9+aSeed.w);
    float ang=aSeed.x*6.2832, r=sqrt(aSeed.y)*0.55*(1.-life*0.7);
    p=vec3(cos(ang)*r, -0.62+life*1.25*(0.6+aSeed.z*0.6), sin(ang)*r);
    p.x+=sin(uT*4.+aSeed.z*9.+life*5.)*0.06*life;
    size=(2.+aSeed.z*3.)*(1.1-life);
    col=hsv2rgb(vec3(0.15-life*0.14,1.,1.)); a=(1.-life)*0.85;
  } else { // smoke: slow puffs drifting up and outwards
    float life=fract(uT*0.22+aSeed.w);
    vec3 dir=(aSeed.xyz-0.5)*vec3(0.9,0.3,0.9);
    p=vec3(0.,-0.4,0.)+dir*life*1.2+vec3(0.,life*1.1,0.);
    p.x+=sin(uT*0.8+aSeed.z*6.)*0.12*life;
    size=(9.+aSeed.z*10.)*(0.5+life);
    col=hsv2rgb(vec3(uHue+(aSeed.x-0.5)*0.12,0.75,0.9)); a=sin(life*3.1416)*0.22;
  }
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(size*uSize*uPixel*(30./-mv.z),1.,90.);
  vCol=vec4(col,a);
}`;
const fxFrag = /* glsl */`
varying vec4 vCol;
void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float f=smoothstep(0.5,0.,d); gl_FragColor=vec4(vCol.rgb*vCol.a*f,1.); }`;

function petalGeometry(lift) {
  // ribbon along +x: u = length, v = side; vertex colours white → pink → deep pink
  const US = 10, pos = [], col = [], idx = [];
  const c0 = new THREE.Color('#ffe3ee'), c1 = new THREE.Color('#f45b9a'), c2 = new THREE.Color('#d81b60'), c = new THREE.Color();
  for (let i = 0; i <= US; i++) {
    const u = i / US, r = 0.62 * u, w = 0.15 * Math.sin(Math.PI * Math.pow(u, 0.8)) * (1 + 0.35 * u);
    const y = lift * r * (1 - 0.3 * u) - 0.2 * u * u;
    for (const s of [-1, 0, 1]) {
      pos.push(r, y + (s === 0 ? 0.025 * Math.sin(Math.PI * u) : 0), s * w);
      if (u < 0.55) c.copy(c0).lerp(c1, u / 0.55); else c.copy(c1).lerp(c2, (u - 0.55) / 0.45);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < US; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j, b = a + 1, d = a + 3, e = a + 4;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function makeLily() {
  const g = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 });
  const geoA = petalGeometry(0.3), geoB = petalGeometry(0.5);
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(k % 2 ? geoB : geoA, petalMat);
    m.rotation.y = (k / 6) * Math.PI * 2 + (k % 2 ? 0.2 : 0);
    m.position.y = 0.12; g.add(m);
  }
  const green = new THREE.MeshStandardMaterial({ color: 0x2f8a3a, roughness: 0.7 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.74, 6), green);
  stem.position.y = -0.25; g.add(stem);
  for (const s of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.45, 5), green);
    leaf.position.set(s * 0.18, -0.38, 0); leaf.rotation.z = s * -0.9; g.add(leaf);
  }
  const stamenMat = new THREE.LineBasicMaterial({ color: 0xc2185b });
  const pts = [], tipGeo = new THREE.SphereGeometry(0.03, 6, 4), tipMat = new THREE.MeshStandardMaterial({ color: 0x7a1030 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, e = new THREE.Vector3(Math.cos(a) * 0.3, 0.42 + Math.sin(a * 2) * 0.04, Math.sin(a) * 0.3);
    pts.push(0, 0.12, 0, e.x, e.y, e.z);
    const t = new THREE.Mesh(tipGeo, tipMat); t.position.copy(e); g.add(t);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, stamenMat));
  return g;
}

function wingGeometry(side) {
  const pos = [0, 0, 0], idx = [];
  for (let k = 0; k < 4; k++) { const th = 0.35 + (k - 1.5) * 0.34, len = 0.78 - k * 0.12; pos.push(side * Math.cos(th) * len, Math.sin(th) * len * 0.85, -0.05 * k); }
  pos.push(side * 0.18, -0.2, 0);
  for (let k = 1; k < 5; k++) idx.push(0, k, k + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function makeDragon() {
  const g = new THREE.Group();
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xa00c1c, emissive: 0x3a0006, side: THREE.DoubleSide, roughness: 0.6, transparent: true, opacity: 0.92 });
  const boneMat = new THREE.LineBasicMaterial({ color: 0xff5a5a });
  g.userData.wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.06, 0.02, 0);
    const wg = wingGeometry(s);
    pivot.add(new THREE.Mesh(wg, wingMat));
    const p = wg.attributes.position.array, bones = [];
    for (let k = 1; k <= 4; k++) bones.push(0, 0, 0, p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bones, 3));
    pivot.add(new THREE.LineSegments(bg, boneMat));
    pivot.userData.side = s; g.add(pivot); g.userData.wings.push(pivot);
  }
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8e0f1c, roughness: 0.5, metalness: 0.2 });
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, -0.18, 0), new THREE.Vector3(0, -0.4, 0.05), new THREE.Vector3(0.04, -0.62, 0.12)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.06, 6, false), bodyMat));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc4202e, roughness: 0.45 }));
  head.position.y = 0.2; g.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd34d }), eyeGeo = new THREE.SphereGeometry(0.018, 6, 4);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(s * 0.04, 0.23, 0.085); g.add(e); }
  return g;
}

export class ObjectScene extends Scene {
  constructor() {
    super();
    this.id = 'objects';
    this.name = '3D Studio';
    this.note = 'ভলিউম বক্স: এক হাতে কিউব ধরুন; অন্য হাতে ☝ আগুন · ✌ ধোঁয়া · ৩ আঙুল লিলি · 🖐 ড্রাগন। ৩ডি অবজেক্ট: হাত সরালে ঘোরে, হাত কাছে আনলে বড় হয়।';
    this.defineParams([
      { key: 'hue', label: 'রং (Hue)', min: 0, max: 1, step: 0.005, default: 0.55, group: 'obj' },
      { key: 'roughness', label: 'রুক্ষতা (Roughness)', min: 0, max: 1, step: 0.01, default: 0.35, group: 'obj' },
      { key: 'metalness', label: 'ধাতব ভাব (Metalness)', min: 0, max: 1, step: 0.01, default: 0.3, group: 'obj' },
      { key: 'opacity', label: 'স্বচ্ছতা (Opacity)', min: 0.1, max: 1, step: 0.01, default: 1, group: 'obj' },
      { key: 'wire', label: 'ওয়্যারফ্রেম মিশ্রণ', min: 0, max: 1, step: 1, default: 0, group: 'obj' },
      { key: 'speed', label: 'ঘূর্ণন গতি', min: 0, max: 3, step: 0.01, default: 0.6, group: 'motion' },
      { key: 'rotY', label: 'ঘূর্ণন (Y)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'motion' },
      { key: 'rotX', label: 'কাত (X)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'motion' },
      { key: 'scale', label: 'আকার', min: 0.3, max: 2, step: 0.01, default: 1, group: 'motion' },
      { key: 'boxSize', label: 'বক্সের আকার', min: 0.4, max: 2, step: 0.01, default: 1, group: 'vol' },
      { key: 'fxSize', label: 'আগুন/ধোঁয়া কণার আকার', min: 0.3, max: 3, step: 0.05, default: 1, group: 'vol' },
      { key: 'smokeHue', label: 'ধোঁয়ার রং', min: 0, max: 1, step: 0.005, default: 0.62, group: 'vol' },
    ]);
    this.actions = [
      { key: 'nextContent', label: 'বক্সে পরের বস্তু', type: 'tap' },
      { key: 'nextShape', label: 'পরের আকার', type: 'tap' },
      { key: 'toggleView', label: 'বক্স ↔ অবজেক্ট', type: 'tap' },
      { key: 'randomColor', label: 'র‍্যান্ডম রং', type: 'tap' },
      { key: 'pause', label: 'চালু / Pause', type: 'tap' },
    ];
    this.choices = [
      { key: 'view', label: 'ভিউ', options: VIEWS },
      { key: 'content', label: 'বক্সের ভেতরে', options: CONTENTS },
      { key: 'shape', label: '৩ডি অবজেক্টের আকার', options: SHAPES },
    ];
    this.view = 0; this.content = 0; this.shape = 0; this.t = 0; this.spin = 0; this.lockT = 0;
    this.box = { x: 0, y: 0, s: 1, rz: 0, seen: false };
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.x', target: 'rotY', response: 4 },
        { source: 'hand.height', target: 'rotX', min: 0.25, max: 0.75, response: 4 },
        { source: 'hand.depth', target: 'scale', min: 0.6, max: 1.6, response: 4 },
      ],
      triggers: [
        { gesture: 'THUMBS_UP', action: 'toggleView' },
        { gesture: 'ROCK', action: 'nextShape' },
        { gesture: 'CALL', action: 'randomColor' },
      ],
    };
  }

  init({ renderer, perf }) {
    this.renderer = renderer;
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 50);
    this.camera.position.set(0, 0, 6);
    S.add(new THREE.HemisphereLight(0xbfd9ff, 0x20140c, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 5); S.add(key);
    this.rim = new THREE.PointLight(0x66e0ff, 6, 12, 1.5); this.rim.position.set(-3, -1, 2); S.add(this.rim);

    // ---- 3D object
    this.geos = [new THREE.SphereGeometry(1, 40, 28), new THREE.BoxGeometry(1.5, 1.5, 1.5, 1, 1, 1),
      new THREE.TorusGeometry(0.95, 0.36, 18, 56), new THREE.IcosahedronGeometry(1.15, 0)];
    this.mat = new THREE.MeshStandardMaterial({ color: 0x44ccff, roughness: 0.35, metalness: 0.3, flatShading: false });
    this.obj = new THREE.Mesh(this.geos[0], this.mat);
    this.wireMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.25 });
    this.objWire = new THREE.Mesh(this.geos[0], this.wireMat); this.obj.add(this.objWire);
    S.add(this.obj);

    // ---- volume box
    const B = this.boxGroup = new THREE.Group();
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 1.7, 1.7));
    B.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })));
    const corners = new THREE.BufferGeometry(); const cp = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cp.push(x * 0.85, y * 0.85, z * 0.85);
    corners.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    B.add(new THREE.Points(corners, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09 })));
    this.u = { uT: { value: 0 }, uPixel: { value: 1 }, uSize: { value: 1 }, uMode: { value: 0 }, uHue: { value: 0.6 } };
    this.fxMat = new THREE.ShaderMaterial({ vertexShader: fxVert, fragmentShader: fxFrag, uniforms: this.u,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    // charred island under the fire
    const island = this.island = new THREE.Group();
    island.add(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.05, 0.5, 14), new THREE.MeshStandardMaterial({ color: 0x3a2618, flatShading: true, roughness: 0.9 })));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.04, 14), new THREE.MeshStandardMaterial({ color: 0x2c3a1f, emissive: 0x401000, roughness: 0.9 }));
    top.position.y = 0.25; island.add(top);
    island.position.y = -0.9; island.scale.setScalar(0.85);
    this.lily = makeLily(); this.dragon = makeDragon();
    B.add(island, this.lily, this.dragon);
    S.add(B);
    this.setPerf(perf);
    this.applyVisibility();
  }

  setPerf(mode) {
    const n = mode.particles <= 9000 ? 700 : mode.particles <= 24000 ? 1400 : 2600;
    if (this.fx && this.fxCount === n) return;
    if (this.fx) { this.boxGroup.remove(this.fx); this.fx.geometry.dispose(); }
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.fx = new THREE.Points(g, this.fxMat); this.fx.frustumCulled = false;
    this.boxGroup.add(this.fx); this.fxCount = n;
    this.applyVisibility();
  }

  applyVisibility() {
    if (!this.obj) return;
    const box = this.view === 0;
    this.obj.visible = !box; this.boxGroup.visible = box;
    this.fx.visible = this.content <= 1; this.island.visible = this.content === 0;
    this.lily.visible = this.content === 2; this.dragon.visible = this.content === 3;
    this.u.uMode.value = this.content;
    // smoke uses fewer, bigger puffs
    this.fx.geometry.setDrawRange(0, this.content === 1 ? Math.min(220, this.fxCount) : this.fxCount);
    this.obj.geometry = this.objWire.geometry = this.geos[this.shape];
  }

  setChoice(key, value) {
    value = +value;
    if (key === 'view') this.view = value === 1 ? 1 : 0;
    else if (key === 'content') this.content = ((value % 4) + 4) % 4;
    else if (key === 'shape') this.shape = ((value % 4) + 4) % 4;
    else return;
    this.applyVisibility(); this.onChoice?.();
  }
  getChoice(key) { return key === 'view' ? this.view : key === 'content' ? this.content : key === 'shape' ? this.shape : null; }

  trigger(key) {
    if (key === 'nextContent') { this.setChoice('view', 0); this.setChoice('content', this.content + 1); this.onToast?.(CONTENTS[this.content].label); }
    else if (key === 'nextShape') { this.setChoice('view', 1); this.setChoice('shape', this.shape + 1); this.onToast?.(SHAPES[this.shape].label); }
    else if (key === 'toggleView') { this.setChoice('view', 1 - this.view); this.onToast?.(VIEWS[this.view].label); }
    else if (key === 'randomColor') { this.params.hue = Math.random(); this.params.smokeHue = Math.random(); }
    else if (key === 'pause') { this.paused = !this.paused; this.onToast?.(this.paused ? 'থামানো হয়েছে' : 'চলছে'); }
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.u.uPixel.value = this.renderer.getPixelRatio(); }

  update(dt, frame) {
    const P = this.params;
    if (!this.paused) { this.t += dt; this.spin += dt * P.speed; }
    const k = Math.min(1, dt * 8);
    // world extents of the z=0 plane, for mapping screen-space hand positions
    const hh = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z, hw = hh * this.camera.aspect;

    if (this.view === 0) {
      const hands = frame.hands, holder = hands[0], picker = hands[1];
      // second hand picks the content (debounced by the gesture engine + a short lock)
      if (picker && PICK[picker.gesture] !== undefined && PICK[picker.gesture] !== this.content && performance.now() - this.lockT > 500) {
        this.lockT = performance.now(); this.setChoice('content', PICK[picker.gesture]); this.onToast?.(CONTENTS[this.content].label);
      }
      const B = this.box;
      if (holder) {
        const tx = (holder.x - 0.5) * 2 * hw, ty = (0.5 - holder.y) * 2 * hh + 0.9;
        const ts = (0.55 + (holder.depth ?? 0.5) * 1.1) * P.boxSize;
        if (!B.seen) { B.x = tx; B.y = ty; B.s = ts; B.seen = true; }
        B.x += (tx - B.x) * k; B.y += (ty - B.y) * k; B.s += (ts - B.s) * k;
        B.rz += ((0.5 - (holder.roll ?? 0.5)) * 1.2 - B.rz) * k;
      } else {
        B.seen = false;
        B.x += (0 - B.x) * k * 0.3; B.y += (0 - B.y) * k * 0.3; B.s += (P.boxSize - B.s) * k * 0.3; B.rz += (0 - B.rz) * k * 0.3;
      }
      const G = this.boxGroup;
      G.position.set(B.x, B.y, 0); G.scale.setScalar(B.s);
      G.rotation.set(0.25 + (P.rotX - 0.5) * 0.8, this.spin * 1.1, B.rz);
      if (!this.paused) {
        this.u.uT.value = this.t;
        if (this.content === 3) {
          const flap = Math.sin(this.t * 4.2) * 0.55;
          for (const w of this.dragon.userData.wings) w.rotation.z = w.userData.side * flap;
          this.dragon.rotation.y = Math.sin(this.t * 0.7) * 0.55 - this.spin * 1.1 * 0.5;
        }
        if (this.content === 2) this.lily.rotation.y = Math.sin(this.t * 0.5) * 0.3;
      }
      this.u.uSize.value = P.fxSize; this.u.uHue.value = P.smokeHue;
    } else {
      const M = this.mat;
      M.color.setHSL(P.hue, 0.7, 0.55); M.roughness = P.roughness; M.metalness = P.metalness;
      const tr = P.opacity < 0.99;
      if (M.transparent !== tr) { M.transparent = tr; M.depthWrite = !tr; M.needsUpdate = true; }
      M.opacity = P.opacity;
      this.objWire.visible = P.wire > 0.5;
      this.rim.color.setHSL((P.hue + 0.5) % 1, 0.8, 0.6);
      this.obj.rotation.set((P.rotX - 0.5) * Math.PI, (P.rotY - 0.5) * Math.PI * 2 + this.spin, 0);
      this.obj.scale.setScalar(P.scale);
      this.obj.position.set(0, 0, 0);
    }
  }

  render(renderer) { renderer.setClearColor(0x05060c, 1); renderer.render(this.scene, this.camera); }
  dispose() {
    this.scene?.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    this.geos?.forEach((g) => g.dispose());
  }
}
