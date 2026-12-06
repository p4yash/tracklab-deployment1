// Camera Magic — live camera effects driven by hand landmarks, all in one fullscreen shader.
//  • Energy Orb: a glowing, swirling plasma ball that follows each palm (size = hand openness).
//  • Hand Frame: thumb + index tips of two hands form a quad; inside it the camera is filtered
//    (thermal, invert, hue shift, mosaic, halftone, ink poster, scan-line, invisibility…).
//    With touch/mouse (no camera) the frame follows the pointer; pinch-zoom resizes it.
// Everything is approximated with GLSL — no extra models, works on budget phones.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

export const FILTERS = [
  { value: 0, label: 'থার্মাল', en: 'Thermal' },
  { value: 1, label: 'ইনভার্ট', en: 'Invert' },
  { value: 2, label: 'রংধনু হিউ', en: 'Hue shift' },
  { value: 3, label: 'মোজাইক', en: 'Mosaic / pixel grid' },
  { value: 4, label: 'হাফটোন', en: 'Halftone' },
  { value: 5, label: 'ইংক পোস্টার', en: 'Ink threshold' },
  { value: 6, label: 'স্ক্যান-লাইন', en: 'Cyan scan' },
  { value: 7, label: 'অদৃশ্য', en: 'Invisibility' },
  { value: 8, label: 'নিয়ন এজ', en: 'Neon edges' },
];

const vert = /* glsl */`void main(){ gl_Position=vec4(position.xy,0.,1.); }`;

const frag = /* glsl */`
precision highp float;
uniform vec2 uRes; uniform float uTime;
uniform sampler2D uVideo, uBg; uniform float uHasVideo, uHasBg, uMirror;
uniform vec4 uCover;                       // x,y,w,h of the video rect in screen uv (top-left origin)
uniform vec2 uQ[4]; uniform float uFrameOn, uFilter, uStrength, uOutside, uEdge, uCell;
uniform vec3 uOrb[2]; uniform float uOrbOn[2], uOrbHue, uOrbPower, uCharge;
#define PI 3.14159265
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(0.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 rgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10;
  return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)),d/(q.x+e),q.x); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec2 toVideo(vec2 s){ vec2 v=(s-uCover.xy)/uCover.zw; if(uMirror>0.5) v.x=1.-v.x; return vec2(v.x,1.-v.y); }
vec3 cam(vec2 s){
  if(uHasVideo<0.5){ // no camera: soft animated backdrop so the effects are still visible
    float n=noise(s*4.+uTime*0.1)*0.5+noise(s*9.-uTime*0.07)*0.25;
    return mix(vec3(0.03,0.04,0.08),vec3(0.10,0.12,0.22),n)*(1.2-length(s-0.5)); }
  return texture2D(uVideo,toVideo(s)).rgb; }
vec3 bg(vec2 s){ return uHasBg>0.5 ? texture2D(uBg,toVideo(s)).rgb : vec3(0.02,0.03,0.05); }
float lum(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); }
float cross2(vec2 a, vec2 b){ return a.x*b.y-a.y*b.x; }
// signed distance (in px) to the quad border; negative inside
float quadSD(vec2 p){
  float d=1e9; float s=1.; bool inside=true; float sgn=0.;
  for(int i=0;i<4;i++){
    vec2 a=uQ[i], b=uQ[i==3?0:i+1];
    vec2 e=(b-a)*uRes, w=(p-a)*uRes;
    float h=clamp(dot(w,e)/max(dot(e,e),1e-4),0.,1.);
    d=min(d,length(w-e*h));
    float c=cross2(e,w);
    if(i==0) sgn=sign(c); else if(sign(c)!=sgn) inside=false;
  }
  return inside ? -d : d;
}
vec3 thermal(float l){
  vec3 c=mix(vec3(0.05,0.0,0.25),vec3(0.55,0.0,0.75),smoothstep(0.,0.25,l));
  c=mix(c,vec3(1.0,0.15,0.1),smoothstep(0.25,0.5,l));
  c=mix(c,vec3(1.0,0.8,0.0),smoothstep(0.5,0.75,l));
  return mix(c,vec3(1.0,1.0,0.85),smoothstep(0.75,1.,l)); }
vec3 applyFilter(vec2 s, vec3 c){
  float f=uFilter; float k=uStrength;
  vec3 o=c;
  if(f<0.5){ o=thermal(lum(c)); }
  else if(f<1.5){ o=1.-c; }
  else if(f<2.5){ vec3 h=rgb2hsv(c); h.x=fract(h.x+uTime*0.15+s.y*0.6); h.y=min(1.,h.y*1.6+0.25); o=hsv2rgb(h); }
  else if(f<3.5){ vec2 px=uCell/uRes; vec2 q=(floor(s/px)+0.5)*px; o=cam(q);
    vec2 g=fract(s/px); o*=0.75+0.25*step(0.08,min(g.x,g.y)); }
  else if(f<4.5){ vec2 px=uCell*0.8/uRes; vec2 q=(floor(s/px)+0.5)*px; float l=lum(cam(q));
    float r=length(fract(s/px)-0.5); float dot1=smoothstep(r-0.04,r+0.04,(1.-l)*0.62);
    o=mix(vec3(0.97,0.93,0.82),vec3(0.08,0.07,0.12),dot1); }
  else if(f<5.5){ float l=lum(c); float t=0.45+0.08*sin(uTime*2.);
    o=l>t ? vec3(0.96,0.95,0.9) : vec3(0.04); o=mix(o,vec3(0.95,0.18,0.25),step(abs(l-t),0.05)); }
  else if(f<6.5){ float l=lum(c); float scan=0.6+0.4*sin(s.y*uRes.y*1.4);
    float sweep=smoothstep(0.03,0.,abs(fract(s.y*0.5-uTime*0.25)-0.5)); o=vec3(0.1,0.9,1.0)*l*scan+vec3(0.4,1.,1.)*sweep*0.6; o+=vec3(0.,0.15,0.2); }
  else if(f<7.5){ vec2 wob=vec2(sin(s.y*60.+uTime*4.),cos(s.x*50.+uTime*3.))*0.0025; o=bg(s+wob);
    float sh=noise(s*40.+uTime)*0.08; o+=vec3(0.3,0.6,1.)*sh; }
  else { vec2 px=1./uRes; float gx=lum(cam(s+vec2(px.x,0)))-lum(cam(s-vec2(px.x,0))); float gy=lum(cam(s+vec2(0,px.y)))-lum(cam(s-vec2(0,px.y)));
    float e=smoothstep(0.04,0.2,length(vec2(gx,gy))); o=hsv2rgb(vec3(fract(s.x+s.y+uTime*0.1),0.8,1.))*e*1.6+c*0.12; }
  return mix(c,o,k);
}
vec3 orb(vec2 s, vec3 O, float hue){
  vec2 d=(s-O.xy)*vec2(uRes.x/uRes.y,1.); float r=length(d); float R=O.z;
  float a=atan(d.y,d.x);
  float core=exp(-pow(r/(R*0.45),2.)*2.);
  float plasma=noise(vec2(a*3.+uTime*2.5,r/R*4.-uTime*3.))*noise(vec2(a*5.-uTime*1.7,r/R*7.+uTime));
  float shell=smoothstep(R*1.05,R*0.85,r)*plasma*1.8;
  float halo=exp(-r/R*2.2)*0.9;
  float rings=0.;
  for(int i=0;i<3;i++){ float fi=float(i); float rr=R*(1.25+fi*0.32+0.06*sin(uTime*2.+fi));
    float arc=smoothstep(0.55,1.,sin(a*(2.+fi)+uTime*(2.2-fi*0.9)*(mod(fi,2.)*2.-1.)));
    rings+=smoothstep(R*0.035,0.,abs(r-rr))*arc*(0.9-fi*0.2); }
  vec3 cA=hsv2rgb(vec3(hue,0.75,1.)), cB=hsv2rgb(vec3(hue+0.08,0.35,1.));
  return (cB*core*1.4+cA*shell+cA*halo*0.6+cB*rings)*uOrbPower;
}
void main(){
  vec2 s=vec2(gl_FragCoord.x/uRes.x, 1.-gl_FragCoord.y/uRes.y);
  vec3 c=cam(s);
  if(uFrameOn>0.01){
    float sd=quadSD(s);
    float inside=smoothstep(1.5,-1.5,sd)*uFrameOn;
    float lo=lum(c);
    vec3 outC=mix(c,vec3(lo)*0.55,uOutside*uFrameOn);
    c=mix(outC,applyFilter(s,c),inside);
    float edge=exp(-abs(sd)/3.)*uEdge*uFrameOn;
    vec3 ec=hsv2rgb(vec3(fract(uOrbHue+0.5+atan(s.y-0.5,s.x-0.5)/6.283+uTime*0.1),0.6,1.));
    c+=ec*edge;
    // corner brackets
    for(int i=0;i<4;i++){ float cd=length((s-uQ[i])*uRes); c+=vec3(0.9,1.,0.5)*smoothstep(7.,3.,cd)*uFrameOn; }
  }
  for(int i=0;i<2;i++){ if(uOrbOn[i]>0.01) c+=orb(s,uOrb[i],uOrbHue+float(i)*0.12+uCharge*0.05)*uOrbOn[i]; }
  c=c/(1.+max(0.,lum(c)-1.)*0.5);
  gl_FragColor=vec4(c,1.);
}`;

const lerp = (a, b, k) => a + (b - a) * k;

export class MagicScene extends Scene {
  constructor() {
    super();
    this.id = 'magic';
    this.name = 'Camera Magic';
    this.note = 'এক হাত: তালুর ওপর এনার্জি অর্ব। দুই হাত: বুড়ো আঙুল + তর্জনী দিয়ে ফ্রেম বানান — ভেতরে ফিল্টার। ✌ = পরের ফিল্টার, 👍 = ব্যাকগ্রাউন্ড ধরুন (অদৃশ্য ইফেক্ট)।';
    this.defineParams([
      { key: 'orbSize', label: 'অর্বের আকার', min: 0.03, max: 0.3, step: 0.005, default: 0.09, group: 'orb' },
      { key: 'orbPower', label: 'অর্বের উজ্জ্বলতা', min: 0, max: 2, step: 0.01, default: 1, group: 'orb' },
      { key: 'orbHue', label: 'অর্বের রং (Hue)', min: 0, max: 1, step: 0.005, default: 0.56, group: 'orb' },
      { key: 'orbLift', label: 'তালু থেকে উচ্চতা', min: 0, max: 1, step: 0.01, default: 0.35, group: 'orb' },
      { key: 'strength', label: 'ফিল্টারের তীব্রতা', min: 0, max: 1, step: 0.01, default: 1, group: 'frame' },
      { key: 'cell', label: 'মোজাইক / হাফটোন সেল (px)', min: 4, max: 40, step: 1, default: 12, group: 'frame' },
      { key: 'outside', label: 'ফ্রেমের বাইরে ম্লান', min: 0, max: 1, step: 0.01, default: 0.35, group: 'frame' },
      { key: 'edge', label: 'ফ্রেমের আলো (Edge glow)', min: 0, max: 2, step: 0.01, default: 0.9, group: 'frame' },
      { key: 'follow', label: 'ফ্রেম স্মুদিং', min: 0.05, max: 1, step: 0.01, default: 0.45, group: 'frame' },
    ]);
    this.actions = [
      { key: 'nextFilter', label: 'পরের ফিল্টার', type: 'tap' },
      { key: 'prevFilter', label: 'আগের ফিল্টার', type: 'tap' },
      { key: 'charge', label: 'অর্ব চার্জ — ধরে রাখুন', type: 'hold' },
      { key: 'captureBg', label: 'ব্যাকগ্রাউন্ড ধরুন (অদৃশ্য ইফেক্টের জন্য)', type: 'tap' },
      { key: 'toggleOrb', label: 'অর্ব চালু / বন্ধ', type: 'tap' },
      { key: 'toggleFrame', label: 'ফ্রেম চালু / বন্ধ', type: 'tap' },
      { key: 'randomColor', label: 'র‍্যান্ডম রং', type: 'tap' },
    ];
    this.choices = [{ key: 'filter', label: 'ফ্রেমের ভেতরের ফিল্টার', options: FILTERS }];
    this.filter = 0; this.orbEnabled = true; this.frameEnabled = true;
    this.q = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];
    this.frameOn = 0; this.orbOn = [0, 0]; this.orbPos = [[0.5, 0.5, 0.1], [0.5, 0.5, 0.1]]; this.charge = 0;
    this.renderScale = 0.85;
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.open', target: 'orbSize', min: 0.05, max: 0.16, response: 6 },
        { source: 'hand.roll', target: 'orbHue', min: 0.42, max: 0.82, response: 3 },
      ],
      triggers: [
        { gesture: 'PEACE', action: 'nextFilter' },
        { gesture: 'FIST', action: 'charge' },
        { gesture: 'THUMBS_UP', action: 'captureBg' },
        { gesture: 'ROCK', action: 'randomColor' },
      ],
    };
  }

  init({ renderer, video }) {
    this.renderer = renderer; this.video = video;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.videoTex = this._videoTexture();
    this.bgCanvas = document.createElement('canvas');
    this.bgTex = new THREE.CanvasTexture(this.bgCanvas);
    this.u = {
      uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
      uVideo: { value: this.videoTex }, uBg: { value: this.bgTex }, uHasVideo: { value: 0 }, uHasBg: { value: 0 }, uMirror: { value: 1 },
      uCover: { value: new THREE.Vector4(0, 0, 1, 1) },
      uQ: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
      uFrameOn: { value: 0 }, uFilter: { value: 0 }, uStrength: { value: 1 }, uOutside: { value: 0.3 }, uEdge: { value: 1 }, uCell: { value: 12 },
      uOrb: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uOrbOn: { value: [0, 0] }, uOrbHue: { value: 0.55 }, uOrbPower: { value: 1 }, uCharge: { value: 0 },
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.u, depthTest: false, depthWrite: false }));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  _videoTexture() {
    const tex = new THREE.VideoTexture(this.video);
    tex.colorSpace = THREE.NoColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    return tex;
  }

  setChoice(key, value) { if (key === 'filter') { this.filter = ((+value % FILTERS.length) + FILTERS.length) % FILTERS.length; this.onChoice?.('filter', this.filter); } }
  getChoice(key) { return key === 'filter' ? this.filter : null; }

  trigger(key) {
    if (key === 'nextFilter') { this.setChoice('filter', this.filter + 1); this.onToast?.(`ফিল্টার: ${FILTERS[this.filter].label}`); }
    else if (key === 'prevFilter') { this.setChoice('filter', this.filter - 1); this.onToast?.(`ফিল্টার: ${FILTERS[this.filter].label}`); }
    else if (key === 'captureBg') this.captureBackground();
    else if (key === 'toggleOrb') { this.orbEnabled = !this.orbEnabled; this.onToast?.(this.orbEnabled ? 'এনার্জি অর্ব চালু' : 'এনার্জি অর্ব বন্ধ'); }
    else if (key === 'toggleFrame') { this.frameEnabled = !this.frameEnabled; this.onToast?.(this.frameEnabled ? 'হ্যান্ড ফ্রেম চালু' : 'হ্যান্ড ফ্রেম বন্ধ'); }
    else if (key === 'randomColor') this.params.orbHue = Math.random();
  }

  /** Stores the current camera frame; the "অদৃশ্য" filter shows it inside the frame. */
  captureBackground() {
    const v = this.video;
    if (!v || v.readyState < 2) { this.onToast?.('আগে ক্যামেরা চালু করুন'); return; }
    this.bgCanvas.width = v.videoWidth; this.bgCanvas.height = v.videoHeight;
    this.bgCanvas.getContext('2d').drawImage(v, 0, 0);
    this.bgTex.dispose(); this.bgTex = new THREE.CanvasTexture(this.bgCanvas); // new size → fresh GPU texture
    this.u.uBg.value = this.bgTex; this.u.uHasBg.value = 1;
    this.onToast?.('ব্যাকগ্রাউন্ড সংরক্ষিত — এখন ফ্রেমের ভেতরে "অদৃশ্য" ফিল্টার দেখুন');
    if (this.filter !== 7) this.setChoice('filter', 7);
  }

  resize(w, h) { this.w = w; this.h = h; const pr = this.renderer.getPixelRatio(); this.u.uRes.value.set(w * pr, h * pr); }

  update(dt, frame, t) {
    const P = this.params, U = this.u, v = this.video;
    U.uTime.value = t;
    const hasVid = v && v.readyState >= 2 && v.videoWidth > 0 && !!v.srcObject;
    U.uHasVideo.value = hasVid ? 1 : 0;
    if (hasVid && (v.videoWidth !== this.vidW || v.videoHeight !== this.vidH)) {
      // camera resolution changed (flip / perf mode) → recreate the texture so the GPU allocation matches
      if (this.vidW) { this.videoTex.dispose(); this.videoTex = this._videoTexture(); U.uVideo.value = this.videoTex; }
      this.vidW = v.videoWidth; this.vidH = v.videoHeight;
    }
    // cover rect (screen uv) for the video
    const W = this.w || 1, H = this.h || 1;
    let cover = [0, 0, 1, 1];
    if (hasVid) {
      const s = Math.max(W / v.videoWidth, H / v.videoHeight), dw = v.videoWidth * s, dh = v.videoHeight * s;
      cover = [(W - dw) / 2 / W, (H - dh) / 2 / H, dw / W, dh / H];
    }
    U.uCover.value.set(...cover);
    U.uMirror.value = document.body.classList.contains('mirror') ? 1 : 0;
    const toS = (p) => [cover[0] + p.x * cover[2], cover[1] + p.y * cover[3]];

    // ---- frame corners
    const hands = frame.hands;
    let target = null;
    if (hands.length >= 2 && hands[0].points && hands[1].points) {
      target = [toS(hands[0].points[4]), toS(hands[0].points[8]), toS(hands[1].points[8]), toS(hands[1].points[4])];
    } else if (hands.length === 1 && hands[0].virtual) {
      const p = hands[0], r = 0.12 + p.pinchGap * 0.22, ry = r * W / H;
      target = [[p.x - r, p.y - ry], [p.x + r, p.y - ry], [p.x + r, p.y + ry], [p.x - r, p.y + ry]];
    }
    if (target) {
      // order corners around their centroid so the quad is always convex/non-twisted
      const cx = target.reduce((s, q) => s + q[0], 0) / 4, cy = target.reduce((s, q) => s + q[1], 0) / 4;
      target.sort((A, B) => Math.atan2((A[1] - cy) * H, (A[0] - cx) * W) - Math.atan2((B[1] - cy) * H, (B[0] - cx) * W));
      const k = this.frameOn < 0.05 ? 1 : 1 - Math.pow(1 - P.follow, dt * 60);
      for (let i = 0; i < 4; i++) { this.q[i][0] = lerp(this.q[i][0], target[i][0], k); this.q[i][1] = lerp(this.q[i][1], target[i][1], k); }
    }
    const want = target && this.frameEnabled ? 1 : 0;
    this.frameOn = lerp(this.frameOn, want, Math.min(1, dt * 8));
    for (let i = 0; i < 4; i++) U.uQ.value[i].set(this.q[i][0], this.q[i][1]);
    U.uFrameOn.value = this.frameOn; U.uFilter.value = this.filter; U.uStrength.value = P.strength;
    U.uOutside.value = P.outside; U.uEdge.value = P.edge; U.uCell.value = P.cell * this.renderer.getPixelRatio();

    // ---- orbs (above each palm)
    this.charge = lerp(this.charge, this.holds.charge ? 1 : 0, Math.min(1, dt * 3));
    for (let i = 0; i < 2; i++) {
      const hnd = hands[i];
      let on = 0;
      if (hnd && this.orbEnabled) {
        let x, y, palm = 0.12;
        if (hnd.points) {
          const p = hnd.points, c = toS({ x: (p[0].x + p[9].x) / 2, y: (p[0].y + p[9].y) / 2 }), m = toS(p[9]), w = toS(p[0]);
          palm = Math.hypot((m[0] - w[0]) * W / H, m[1] - w[1]);
          x = c[0] + (m[0] - w[0]) * P.orbLift * 2.2; y = c[1] + (m[1] - w[1]) * P.orbLift * 2.2;
        } else { x = hnd.x; y = hnd.y; }
        const size = P.orbSize * (0.6 + palm * 3) * (1 + this.charge * 0.9);
        const o = this.orbPos[i], k = this.orbOn[i] < 0.05 ? 1 : Math.min(1, dt * 18);
        o[0] = lerp(o[0], x, k); o[1] = lerp(o[1], y, k); o[2] = lerp(o[2], size, Math.min(1, dt * 8));
        on = 1;
      }
      this.orbOn[i] = lerp(this.orbOn[i], on, Math.min(1, dt * 7));
      U.uOrb.value[i].set(...this.orbPos[i]); U.uOrbOn.value[i] = this.orbOn[i];
    }
    U.uOrbHue.value = P.orbHue; U.uOrbPower.value = P.orbPower * (1 + this.charge * 0.8); U.uCharge.value = this.charge;
  }

  render(renderer) { renderer.render(this.scene, this.camera); }
  dispose() { this.videoTex?.dispose(); this.bgTex?.dispose(); this.quad?.material.dispose(); }
}
