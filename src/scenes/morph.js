// Metamorphosis — one GPU particle cloud that morphs through a sequence of formations.
// progress (0..1) walks the sequence Planet → Galaxy → Cube → DNA → Liquid sphere → Disc;
// by default it is driven by moving the hand left ↔ right. Open palm (hold) scatters the
// particles into a nebula cloud, a fist (hold) collapses them into a small burning disc —
// release and the formation re-assembles. All motion is computed in the vertex shader.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

export const FORMS = [
  { value: 0, label: 'পার্টিকেল গ্রহ', en: 'Ringed planet' },
  { value: 1, label: 'গ্যালাক্সি', en: 'Galaxy' },
  { value: 2, label: 'কিউব', en: 'Cube' },
  { value: 3, label: 'DNA', en: 'Double helix' },
  { value: 4, label: 'তরল গোলক', en: 'Liquid sphere' },
  { value: 5, label: 'জ্বলন্ত চাকতি', en: 'Accretion disc' },
];
const N = FORMS.length;

const vert = /* glsl */`
attribute vec4 aSeed;
uniform float uT, uProgress, uScatter, uCompress, uSize, uPixel, uHue, uHueSpan, uGlow, uNoise;
varying vec3 vColor;
#define PI 3.14159265
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(0.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 sph(vec2 s){ float th=acos(2.*s.x-1.), ph=2.*PI*s.y; return vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); }
vec3 form(float id, vec4 s, float t, out float tone){
  tone=0.;
  if(id<0.5){ // ringed planet
    if(s.w<0.68){ vec3 p=sph(s.xy); tone=step(0.55,fract(sin(dot(floor(p*3.2),vec3(12.9,78.2,37.7)))*437.5))*0.5; return p*1.15; }
    float r=1.6+pow(s.x,0.8)*0.95; float a=s.y*6.283+t*0.25/r; tone=0.8+step(0.55,fract(r*3.1))*0.4;
    vec3 p=vec3(cos(a)*r,(s.z-0.5)*0.03,sin(a)*r); float tl=0.42; return vec3(p.x,p.y*cos(tl)-p.z*sin(tl),p.y*sin(tl)+p.z*cos(tl)); }
  if(id<1.5){ float r=pow(s.x,0.7)*2.3; float arm=floor(s.y*3.);
    float a=arm*2.0944+r*2.2+t*0.35/(r+0.4)+(s.z-0.5)*0.7/(r+0.3); tone=1.-r/2.3;
    return vec3(cos(a)*r,(s.w-0.5)*0.3*exp(-r*0.9),sin(a)*r); }
  if(id<2.5){ float f=floor(s.x*6.); vec2 q=vec2(s.y,s.z)*2.-1.; vec3 p;
    if(f<1.) p=vec3(1,q); else if(f<2.) p=vec3(-1,q); else if(f<3.) p=vec3(q.x,1,q.y); else if(f<4.) p=vec3(q.x,-1,q.y); else if(f<5.) p=vec3(q,1); else p=vec3(q,-1);
    float edge=step(0.92,max(abs(q.x),abs(q.y))); tone=edge; return p*1.05; }
  if(id<3.5){ float u=s.x*2.-1.; float a=u*9.+t*0.8; float y=u*2.1;
    if(s.z<0.22){ float k=floor(u*14.)/14.; a=k*9.+t*0.8; y=k*2.1; tone=1.;
      return mix(vec3(cos(a)*.6,y,sin(a)*.6),vec3(cos(a+PI)*.6,y,sin(a+PI)*.6),s.w); }
    float st=step(0.5,s.y); tone=st*0.5; return mix(vec3(cos(a)*.6,y,sin(a)*.6),vec3(cos(a+PI)*.6,y,sin(a+PI)*.6),st)+(vec3(s.z,s.w,s.y)-0.5)*0.07; }
  if(id<4.5){ vec3 p=sph(s.xy); float w=0.16*sin(p.x*4.+t*1.8)*sin(p.y*5.-t*1.3)+0.1*sin(p.z*6.+t*2.3); tone=w*3.+0.5; return p*(1.25+w); }
  float r=0.45+pow(s.x,1.4)*1.9; float a=s.y*6.283+t*1.4/(r*r+0.2); tone=1.-(r-0.45)/1.9;
  return vec3(cos(a)*r,(s.z-0.5)*0.05*r,sin(a)*r);
}
void main(){
  float t=uT;
  float pr=uProgress*${(N - 1).toFixed(1)}; float ia=floor(pr); float ib=min(ia+1.,${(N - 1).toFixed(1)}); float m=pr-ia;
  float ta, tb;
  vec3 a=form(ia,aSeed,t,ta), b=form(ib,aSeed,t,tb);
  float mm=smoothstep(0.,1.,clamp(m*1.4-aSeed.w*0.4,0.,1.));
  vec3 p=mix(a,b,mm); float tone=mix(ta,tb,mm);
  p+=sin(aSeed.xyz*17.+t*1.3)*0.3*sin(mm*PI);
  p+=(vec3(sin(t*1.7+aSeed.x*40.),cos(t*1.3+aSeed.y*40.),sin(t*1.1+aSeed.z*40.)))*uNoise*0.15;
  // scatter → nebula cloud
  vec3 cloud=(aSeed.xyz-0.5)*vec3(7.5,4.6,4.)+vec3(sin(t*0.4+aSeed.w*9.),cos(t*0.3+aSeed.x*7.),sin(t*0.5+aSeed.y*8.))*0.5;
  p=mix(p,cloud,uScatter*(0.75+aSeed.w*0.25));
  // compress → small burning disc
  float cr=0.12+sqrt(aSeed.x)*0.42; float ca=aSeed.y*6.283+t*5./(cr+0.1);
  vec3 disc=vec3(cos(ca)*cr,(aSeed.z-0.5)*0.03,sin(ca)*cr);
  p=mix(p,disc,uCompress*(0.85+aSeed.w*0.15));
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(uSize*(0.45+aSeed.z)*uPixel*(260./-mv.z)*(1.+uCompress*0.4),1.,40.);
  float hue=uHue+aSeed.w*uHueSpan+tone*0.08;
  vec3 c=hsv2rgb(vec3(hue,0.75-tone*0.2,0.65+tone*0.5));
  vec3 hot=mix(vec3(1.,.95,.8),vec3(1.,.42,.08),smoothstep(0.1,0.55,length(p.xz)));
  c=mix(c,hot,uCompress);
  c=mix(c,hsv2rgb(vec3(hue+0.1,0.5,0.9)),uScatter*0.5);
  vColor=c*uGlow*(0.55+uCompress*0.8);
}`;

const frag = /* glsl */`
varying vec3 vColor;
void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard;
  float a=smoothstep(0.5,0.,d); gl_FragColor=vec4(vColor*a*a,1.); }`;

export class MorphScene extends Scene {
  constructor() {
    super();
    this.id = 'morph';
    this.name = 'Metamorphosis';
    this.note = 'হাত বাম ↔ ডান সরালে আকার বদলায়। 🖐 খোলা হাত ধরে রাখলে কণা ছড়িয়ে মেঘ, ✊ মুঠো করলে জ্বলন্ত চাকতিতে সংকোচন।';
    this.defineParams([
      { key: 'progress', label: 'রূপান্তরের অগ্রগতি', min: 0, max: 1, step: 0.001, default: 0, group: 'morph' },
      { key: 'autoSpeed', label: 'স্বয়ংক্রিয় রূপান্তর গতি', min: 0, max: 1, step: 0.01, default: 0, group: 'morph' },
      { key: 'noise', label: 'কম্পন (Noise)', min: 0, max: 2, step: 0.01, default: 0.2, group: 'morph' },
      { key: 'size', label: 'কণার আকার', min: 0.3, max: 4, step: 0.05, default: 1.3, group: 'look' },
      { key: 'density', label: 'ঘনত্ব', min: 0.1, max: 1, step: 0.01, default: 1, group: 'look' },
      { key: 'glow', label: 'উজ্জ্বলতা', min: 0.2, max: 1.6, step: 0.01, default: 0.9, group: 'look' },
      { key: 'hue', label: 'রং (Hue)', min: 0, max: 1, step: 0.005, default: 0.58, group: 'look' },
      { key: 'hueSpan', label: 'রঙের বৈচিত্র্য', min: 0, max: 1, step: 0.01, default: 0.25, group: 'look' },
      { key: 'speed', label: 'গতি', min: 0, max: 3, step: 0.01, default: 1, group: 'motion' },
      { key: 'rotY', label: 'ঘূর্ণন (Y)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'motion' },
      { key: 'rotX', label: 'কাত (X)', min: 0, max: 1, step: 0.001, default: 0.58, group: 'motion' },
      { key: 'spin', label: 'স্বয়ংক্রিয় ঘূর্ণন', min: 0, max: 1, step: 0.01, default: 0.2, group: 'motion' },
      { key: 'zoom', label: 'জুম', min: 0, max: 1, step: 0.001, default: 0.4, group: 'motion' },
      { key: 'scatterSpeed', label: 'ছড়ানো / সংকোচনের গতি', min: 0.5, max: 8, step: 0.1, default: 2.5, group: 'motion' },
    ]);
    this.actions = [
      { key: 'scatter', label: 'ছড়িয়ে মেঘ — ধরে রাখুন', type: 'hold' },
      { key: 'compress', label: 'সংকুচিত চাকতি — ধরে রাখুন', type: 'hold' },
      { key: 'nextForm', label: 'পরের আকার', type: 'tap' },
      { key: 'prevForm', label: 'আগের আকার', type: 'tap' },
      { key: 'autoMorph', label: 'স্বয়ংক্রিয় রূপান্তর চালু / বন্ধ', type: 'tap' },
      { key: 'pause', label: 'চালু / Pause', type: 'tap' },
      { key: 'randomColor', label: 'র‍্যান্ডম রং', type: 'tap' },
    ];
    this.choices = [{ key: 'form', label: 'আকার (সরাসরি যান)', options: FORMS }];
    this.t = 0; this.spinAngle = 0; this.scatter = 0; this.compress = 0; this.goal = null;
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.x', target: 'progress', response: 3 },
        { source: 'hand.height', target: 'rotX', min: 0.3, max: 0.8, response: 3 },
        { source: 'hand.roll', target: 'rotY', sensitivity: 1.2, response: 4 },
        { source: 'two.distance', target: 'zoom', response: 4 },
      ],
      triggers: [
        { gesture: 'OPEN_PALM', action: 'scatter' },
        { gesture: 'FIST', action: 'compress' },
        { gesture: 'PEACE', action: 'autoMorph' },
        { gesture: 'THUMBS_UP', action: 'pause' },
      ],
    };
  }

  init({ renderer, perf }) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    this.u = { uT: { value: 0 }, uProgress: { value: 0 }, uScatter: { value: 0 }, uCompress: { value: 0 }, uSize: { value: 1 }, uPixel: { value: 1 },
      uHue: { value: 0.5 }, uHueSpan: { value: 0.2 }, uGlow: { value: 1 }, uNoise: { value: 0 } };
    this.material = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.u,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
    this.setPerf(perf);
  }

  setPerf(mode) {
    const n = Math.round(mode.particles * 0.8);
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

  setChoice(key, value) { if (key === 'form') { this.goal = Math.max(0, Math.min(N - 1, +value)) / (N - 1); this.onChoice?.('form', +value); } }
  getChoice(key) { return key === 'form' ? Math.round(this.params.progress * (N - 1)) : null; }

  trigger(key) {
    const P = this.params;
    const cur = Math.round(P.progress * (N - 1));
    if (key === 'nextForm') this.setChoice('form', (cur + 1) % N);
    else if (key === 'prevForm') this.setChoice('form', (cur - 1 + N) % N);
    else if (key === 'autoMorph') { P.autoSpeed = P.autoSpeed > 0.01 ? 0 : 0.35; this.onToast?.(P.autoSpeed ? 'স্বয়ংক্রিয় রূপান্তর চালু' : 'স্বয়ংক্রিয় রূপান্তর বন্ধ'); }
    else if (key === 'pause') { this.paused = !this.paused; this.onToast?.(this.paused ? 'থামানো হয়েছে' : 'চলছে'); }
    else if (key === 'randomColor') { P.hue = Math.random(); P.hueSpan = 0.1 + Math.random() * 0.5; }
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.u.uPixel.value = this.renderer.getPixelRatio(); }

  update(dt, frame) {
    const P = this.params, U = this.u;
    if (!this.paused) { this.t += dt * P.speed; this.spinAngle += dt * P.spin * 0.6; }
    if (P.autoSpeed > 0 && !this.paused) { this.autoT = (this.autoT || 0) + dt * P.autoSpeed * 0.12; P.progress = 0.5 - 0.5 * Math.cos(this.autoT * Math.PI * 2); this.goal = null; }
    if (this.goal !== null) {
      P.progress += (this.goal - P.progress) * Math.min(1, dt * 3);
      if (Math.abs(this.goal - P.progress) < 0.002 || frame.hands.length) this.goal = null;
    }
    const k = Math.min(1, dt * P.scatterSpeed);
    this.scatter += ((this.holds.scatter ? 1 : 0) - this.scatter) * k;
    this.compress += ((this.holds.compress ? 1 : 0) - this.compress) * k;
    U.uT.value = this.t; U.uProgress.value = P.progress; U.uScatter.value = this.scatter; U.uCompress.value = this.compress;
    U.uSize.value = P.size; U.uHue.value = P.hue; U.uHueSpan.value = P.hueSpan; U.uGlow.value = P.glow; U.uNoise.value = P.noise;
    this.camera.position.set(0, 0, 9.5 - P.zoom * 6); this.camera.lookAt(0, 0, 0);
    this.points.rotation.set((P.rotX - 0.5) * Math.PI * 0.9, (P.rotY - 0.5) * Math.PI * 2 + this.spinAngle, 0);
    this.points.geometry.setDrawRange(0, Math.max(500, Math.floor(this.count * P.density)));
  }

  render(renderer) { renderer.setClearColor(0x04050a, 1); renderer.render(this.scene, this.camera); }
  dispose() { this.points?.geometry.dispose(); this.material?.dispose(); }
}
