// Particle Playground — GPU particle engine. Every particle's position is computed in the
// vertex shader from its random seed (no per-frame CPU work), so tens of thousands of
// particles stay smooth even on budget phones. Hand field (attract/repel/swirl), explosion
// and shape morphing are all uniforms driven by the gesture mapper.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

export const SHAPES = [
  { value: 0, label: 'গ্যালাক্সি', en: 'Galaxy' },
  { value: 1, label: 'এনার্জি ফিল্ড', en: 'Energy Field' },
  { value: 2, label: 'ওয়েভ', en: 'Wave' },
  { value: 3, label: 'DNA', en: 'DNA' },
  { value: 4, label: 'স্পাইরাল', en: 'Spiral' },
  { value: 5, label: 'বৃষ্টি', en: 'Rain' },
  { value: 6, label: 'আগুন', en: 'Fire' },
  { value: 7, label: 'চৌম্বক ক্ষেত্র', en: 'Magnetic' },
  { value: 8, label: 'তরল প্রবাহ', en: 'Liquid Flow' },
];

const vert = /* glsl */`
attribute vec4 aSeed;
uniform float uPhase, uShapeA, uShapeB, uMorph, uSize, uPixel, uSpread, uTwist;
uniform vec3 uHand; uniform float uHandOn, uForce, uRadius, uSwirl;
uniform vec3 uBurstC; uniform float uBurst;
uniform float uHue, uHueSpan, uGlow;
varying vec3 vColor;
#define PI 3.14159265
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(0.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 shape(float id, vec4 s, float t){
  if(id<0.5){ float r=pow(s.x,0.7)*2.4; float arm=floor(s.y*3.);
    float a=arm*2.0944+r*2.2+t*0.35/(r+0.4)+(s.z-0.5)*0.7/(r+0.3);
    float h=(s.w-0.5)*0.3*exp(-r*0.9)+(s.z-0.5)*0.07; return vec3(cos(a)*r,h,sin(a)*r); }
  if(id<1.5){ float th=acos(2.*s.x-1.), ph=2.*PI*s.y+t*0.2;
    float rr=1.3+0.13*sin(th*6.+t*2.)*sin(ph*4.-t)+(s.z-0.5)*0.06;
    return vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph))*rr; }
  if(id<2.5){ float x=(s.x-0.5)*5., z=(s.y-0.5)*5.;
    return vec3(x, sin(x*1.6+t*1.4)*0.35+cos(z*1.3+t*1.1)*0.3-0.2, z); }
  if(id<3.5){ float u=s.x*2.-1.; float a=u*9.+t*0.8; float y=u*2.2;
    if(s.z<0.22){ float k=floor(u*14.)/14.; a=k*9.+t*0.8; y=k*2.2;
      return mix(vec3(cos(a)*.55,y,sin(a)*.55),vec3(cos(a+PI)*.55,y,sin(a+PI)*.55),s.w); }
    float st=step(0.5,s.y); return mix(vec3(cos(a)*.55,y,sin(a)*.55),vec3(cos(a+PI)*.55,y,sin(a+PI)*.55),st)+(vec3(s.z,s.w,s.y)-0.5)*0.07; }
  if(id<4.5){ float h=s.x; float r=0.15+h*1.4+(s.z-0.5)*0.15; float a=h*18.-t*1.5+s.y*0.5;
    return vec3(cos(a)*r,h*3.-1.6,sin(a)*r); }
  if(id<5.5){ return vec3((s.x-0.5)*5., 2.-mod(t*(1.2+s.z*1.5)+s.w*4.,4.), (s.y-0.5)*3.); }
  if(id<6.5){ float life=fract(t*(0.35+s.z*0.35)+s.w); float ang=s.x*6.283; float rad=(1.-life)*0.7*sqrt(s.y);
    float wob=sin(life*9.+s.x*20.+t*3.)*0.12*life; return vec3(cos(ang)*rad+wob, life*2.6-1.3, sin(ang)*rad); }
  if(id<7.5){ float line=floor(s.y*14.); float ang=line/14.*6.283+t*0.05; float L=0.9+fract(s.y*14.)*1.3;
    float th=0.18+fract(s.x+t*0.06)*(PI-0.36); float r=L*pow(sin(th),2.);
    return vec3(r*sin(th)*cos(ang), r*cos(th), r*sin(th)*sin(ang))+(vec3(s.z,s.w,s.x)-0.5)*0.03; }
  vec3 b=(s.xyz-0.5)*vec3(4.5,2.6,2.);
  for(int i=0;i<3;i++){ b+=0.28*vec3(sin(b.y*1.7+t*0.7),sin(b.z*1.9+t*0.6+1.3),sin(b.x*1.5+t*0.5+2.1)); }
  return b*0.8;
}
float isFire(float id){ return 1.-step(0.5,abs(id-6.)); }
void main(){
  float t=uPhase;
  vec3 a=shape(uShapeA,aSeed,t), b=shape(uShapeB,aSeed,t);
  float m=smoothstep(0.,1.,clamp(uMorph*1.3-aSeed.w*0.3,0.,1.));
  vec3 p=mix(a,b,m);
  p+=sin(aSeed.xyz*20.+t)*0.35*sin(m*PI);
  p*=uSpread;
  float tw=uTwist*p.y; p.xz=mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*p.xz;
  vec4 w=modelMatrix*vec4(p,1.);
  vec3 d=w.xyz-uHand; float dist=length(d);
  float fall=exp(-dist*dist/(uRadius*uRadius))*uHandOn;
  if(uForce>0.){ w.xyz=mix(w.xyz,uHand+d*0.1,clamp(uForce*fall,0.,0.95)); }
  else { w.xyz+=normalize(d+1e-4)*(-uForce)*fall*1.5; }
  float sw=uSwirl*fall; vec2 dd=w.xy-uHand.xy; w.xy=uHand.xy+mat2(cos(sw),-sin(sw),sin(sw),cos(sw))*dd;
  vec3 bd=w.xyz-uBurstC; w.xyz+=normalize(bd+1e-4)*uBurst*(0.5+aSeed.z*2.6);
  vec4 mv=viewMatrix*w;
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(uSize*(0.45+aSeed.z)*(1.+fall*0.9)*uPixel*(260./-mv.z),1.,48.);
  float hue=uHue+aSeed.w*uHueSpan+length(p)*0.03;
  vec3 c=hsv2rgb(vec3(hue,0.78-fall*0.35,1.));
  float fire=mix(isFire(uShapeA),isFire(uShapeB),m);
  float h01=clamp((p.y/uSpread+1.3)/2.6,0.,1.);
  vec3 fc=mix(vec3(1.,.85,.55),mix(vec3(1.,.35,.06),vec3(.5,.05,.02),smoothstep(.4,1.,h01)),smoothstep(0.,.45,h01));
  c=mix(c,fc,fire);
  vColor=c*(0.5+fall*0.9+uBurst*0.35)*uGlow;
}`;

const frag = /* glsl */`
varying vec3 vColor;
void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard;
  float a=smoothstep(0.5,0.,d); gl_FragColor=vec4(vColor*a*a,1.); }`;

export class ParticleScene extends Scene {
  constructor() {
    super();
    this.id = 'particles';
    this.name = 'Particle Playground';
    this.defineParams([
      { key: 'size', label: 'কণার আকার', min: 0.3, max: 4, step: 0.05, default: 1.4, group: 'look' },
      { key: 'density', label: 'ঘনত্ব (কণার সংখ্যা)', min: 0.1, max: 1, step: 0.01, default: 1, group: 'look' },
      { key: 'glow', label: 'উজ্জ্বলতা', min: 0.2, max: 1.6, step: 0.01, default: 0.85, group: 'look' },
      { key: 'hue', label: 'রং (Hue)', min: 0, max: 1, step: 0.005, default: 0.53, group: 'look' },
      { key: 'hueSpan', label: 'রঙের বৈচিত্র্য', min: 0, max: 1, step: 0.01, default: 0.22, group: 'look' },
      { key: 'spread', label: 'বিস্তার / স্কেল', min: 0.4, max: 2.2, step: 0.01, default: 1, group: 'motion' },
      { key: 'speed', label: 'গতি', min: 0, max: 3, step: 0.01, default: 1, group: 'motion' },
      { key: 'twist', label: 'মোচড় (Twist)', min: -2, max: 2, step: 0.01, default: 0, group: 'motion' },
      { key: 'rotY', label: 'ঘূর্ণন (Y)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'motion' },
      { key: 'rotX', label: 'কাত (X)', min: 0, max: 1, step: 0.001, default: 0.56, group: 'motion' },
      { key: 'spin', label: 'স্বয়ংক্রিয় ঘূর্ণন', min: 0, max: 1, step: 0.01, default: 0.15, group: 'motion' },
      { key: 'zoom', label: 'জুম', min: 0, max: 1, step: 0.001, default: 0.45, group: 'motion' },
      { key: 'morphTime', label: 'মর্ফিং সময় (সে.)', min: 0.3, max: 4, step: 0.05, default: 1.4, group: 'motion' },
      { key: 'focusX', label: 'হ্যান্ড-ফিল্ড X', min: 0, max: 1, step: 0.001, default: 0.5, group: 'field' },
      { key: 'focusY', label: 'হ্যান্ড-ফিল্ড Y', min: 0, max: 1, step: 0.001, default: 0.5, group: 'field' },
      { key: 'attract', label: 'আকর্ষণ শক্তি', min: 0, max: 1, step: 0.01, default: 0.85, group: 'field' },
      { key: 'repel', label: 'বিকর্ষণ শক্তি', min: 0, max: 1.5, step: 0.01, default: 0.9, group: 'field' },
      { key: 'radius', label: 'ফিল্ডের ব্যাসার্ধ', min: 0.3, max: 3, step: 0.01, default: 1.3, group: 'field' },
      { key: 'swirl', label: 'ঘূর্ণি (Swirl)', min: 0, max: 3, step: 0.01, default: 0.5, group: 'field' },
      { key: 'burstPower', label: 'বিস্ফোরণ শক্তি', min: 0.3, max: 3, step: 0.01, default: 1.3, group: 'field' },
    ]);
    this.actions = [
      { key: 'explode', label: 'বিস্ফোরণ (Explosion)', type: 'tap' },
      { key: 'attract', label: 'আকর্ষণ (Attract) — ধরে রাখুন', type: 'hold' },
      { key: 'repel', label: 'বিকর্ষণ (Repel) — ধরে রাখুন', type: 'hold' },
      { key: 'nextShape', label: 'পরের ফর্মেশন', type: 'tap' },
      { key: 'prevShape', label: 'আগের ফর্মেশন', type: 'tap' },
      { key: 'pause', label: 'Simulation চালু / Pause', type: 'tap' },
      { key: 'randomColor', label: 'র‍্যান্ডম রং', type: 'tap' },
    ];
    this.choices = [{ key: 'shape', label: 'ফর্মেশন', options: SHAPES }];
    this.shape = 0; this.prevShape = 0; this.morph = 1; this.phase = 0; this.spinAngle = 0;
    this.burstT = 99; this.force = 0; this.handOn = 0;
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.x', target: 'focusX' },
        { source: 'hand.height', target: 'focusY' },
        { source: 'hand.pinchGap', target: 'size', min: 0.5, max: 3.2, response: 6 },
        { source: 'hand.roll', target: 'rotY', sensitivity: 1.3, response: 5 },
        { source: 'hand.depth', target: 'spread', min: 0.7, max: 1.7, response: 4 },
        { source: 'two.distance', target: 'zoom', response: 5 },
      ],
      triggers: [
        { gesture: 'OPEN_PALM', action: 'explode' },
        { gesture: 'FIST', action: 'attract' },
        { gesture: 'ROCK', action: 'repel' },
        { gesture: 'PEACE', action: 'nextShape' },
        { gesture: 'THUMBS_UP', action: 'pause' },
      ],
    };
  }

  init({ renderer, perf }) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    this.uniforms = {
      uPhase: { value: 0 }, uShapeA: { value: 0 }, uShapeB: { value: 0 }, uMorph: { value: 1 }, uSize: { value: 1 },
      uPixel: { value: 1 }, uSpread: { value: 1 }, uTwist: { value: 0 }, uHand: { value: new THREE.Vector3() }, uHandOn: { value: 0 },
      uForce: { value: 0 }, uRadius: { value: 1.3 }, uSwirl: { value: 0 }, uBurstC: { value: new THREE.Vector3() }, uBurst: { value: 0 },
      uHue: { value: 0.5 }, uHueSpan: { value: 0.2 }, uGlow: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
    this.setPerf(perf);
  }

  setPerf(mode) {
    const n = mode.particles;
    if (this.points && this.count === n) return;
    if (this.points) { this.scene.remove(this.points); this.points.geometry.dispose(); }
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.count = n;
  }

  setChoice(key, value) { if (key === 'shape') this.setShape(+value); }
  getChoice(key) { return key === 'shape' ? this.shape : null; }
  setShape(s) {
    const n = SHAPES.length; s = ((s % n) + n) % n;
    if (s === this.shape) return;
    this.prevShape = this.morph >= 1 ? this.shape : this.prevShape;
    this.shape = s; this.morph = 0;
    this.onChoice?.('shape', s);
  }

  trigger(key) {
    const P = this.params;
    if (key === 'explode') { this.burstT = 0; this.uniforms.uBurstC.value.copy(this.uniforms.uHand.value); }
    else if (key === 'nextShape') this.setShape(this.shape + 1);
    else if (key === 'prevShape') this.setShape(this.shape - 1);
    else if (key === 'pause') { this.paused = !this.paused; this.onToast?.(this.paused ? 'Simulation থামানো হয়েছে' : 'Simulation চলছে'); }
    else if (key === 'randomColor') { P.hue = Math.random(); P.hueSpan = 0.1 + Math.random() * 0.5; }
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.uniforms.uPixel.value = this.renderer.getPixelRatio(); }

  update(dt, frame) {
    const P = this.params, U = this.uniforms;
    if (!this.paused) { this.phase += dt * P.speed; this.spinAngle += dt * P.spin * 0.6; this.burstT += dt; }
    if (this.morph < 1) this.morph = Math.min(1, this.morph + dt / P.morphTime);
    // Camera distance from zoom; world-space extents of the z=0 plane for hand → world mapping.
    const dist = 9.5 - P.zoom * 6.5;
    this.camera.position.set(0, 0, dist); this.camera.lookAt(0, 0, 0);
    const halfH = Math.tan((this.camera.fov * Math.PI) / 360) * dist, halfW = halfH * this.camera.aspect;
    U.uHand.value.set((P.focusX - 0.5) * 2 * halfW, (P.focusY - 0.5) * 2 * halfH, 0);
    const present = frame.hands.length > 0;
    this.handOn += ((present ? 1 : 0) - this.handOn) * Math.min(1, dt * 6);
    U.uHandOn.value = this.handOn;
    const targetForce = this.holds.attract ? P.attract : this.holds.repel ? -P.repel : 0;
    this.force += (targetForce - this.force) * Math.min(1, dt * 5);
    U.uForce.value = this.force;
    const bt = this.burstT;
    U.uBurst.value = bt < 6 ? P.burstPower * 2.2 * (1 - Math.exp(-bt * 9)) * Math.exp(-bt * 1.4) : 0;
    U.uPhase.value = this.phase; U.uShapeA.value = this.prevShape; U.uShapeB.value = this.shape; U.uMorph.value = this.morph;
    U.uSize.value = P.size; U.uSpread.value = P.spread; U.uTwist.value = P.twist; U.uRadius.value = P.radius;
    U.uSwirl.value = P.swirl + (this.holds.attract ? 1.2 : 0); U.uHue.value = P.hue; U.uHueSpan.value = P.hueSpan; U.uGlow.value = P.glow;
    this.points.rotation.set((P.rotX - 0.5) * Math.PI * 0.9, (P.rotY - 0.5) * Math.PI * 2 + this.spinAngle, 0);
    this.points.geometry.setDrawRange(0, Math.max(500, Math.floor(this.count * P.density)));
  }

  render(renderer) { renderer.setClearColor(0x05060b, 1); renderer.render(this.scene, this.camera); }

  dispose() { this.points?.geometry.dispose(); this.material?.dispose(); }
}
