// Black Hole — a VISUAL APPROXIMATION, not a physics simulation.
// Each pixel traces a light ray bent with the Schwarzschild photon-orbit equation
// (a = -1.5·h²·r/|r|⁵, units of the Schwarzschild radius), which naturally produces the
// shadow, the photon ring and the lensed "back" of the accretion disk seen over the top.
// Disk brightness/colour, Doppler beaming and jets are artistic approximations.

import * as THREE from '../../vendor/three/three.module.js';
import { Scene } from './scene.js';

const quadVert = /* glsl */`void main(){ gl_Position=vec4(position.xy,0.,1.); }`;

const bhFrag = /* glsl */`
uniform vec2 uRes; uniform vec3 uCamPos; uniform mat4 uCamWorld, uProjInv;
uniform float uTime, uSteps, uEnergy, uLens, uDiskPhase, uTemp, uJets, uDiskOuter, uNebula, uFlare;
float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 sky(vec3 d){
  vec3 col=vec3(0.);
  for(int l=0;l<2;l++){ float sc=l==0?70.:170.; vec3 p=d*sc; vec3 id=floor(p); float h=hash(id);
    if(h>0.982){ vec3 c=fract(p)-0.5; col+=exp(-dot(c,c)*70.)*(h-0.982)*55.*mix(vec3(.7,.8,1.),vec3(1.,.85,.7),hash(id+3.)); } }
  float n=noise(d*2.5+10.)*noise(d*5.-4.);
  col+=(vec3(0.16,0.06,0.24)*n+vec3(0.02,0.05,0.09)*noise(d*1.7))*uNebula;
  return col;
}
vec3 blackbody(float t){ return mix(mix(vec3(1.,.22,.04),vec3(1.,.66,.3),smoothstep(0.,.5,t)),vec3(.82,.9,1.),smoothstep(.55,1.,t)); }
void main(){
  vec2 ndc=(gl_FragCoord.xy/uRes)*2.-1.;
  vec4 v=uProjInv*vec4(ndc,1.,1.);
  vec3 dir=normalize((uCamWorld*vec4(v.xyz/v.w,0.)).xyz);
  vec3 pos=uCamPos; vec3 col=vec3(0.); float alpha=0.; bool captured=false;
  vec3 hv=cross(pos,dir); float h2=dot(hv,hv);
  float rIn=3.0, rOut=uDiskOuter;
  for(int i=0;i<200;i++){
    if(float(i)>=uSteps) break;
    float r=length(pos);
    float dt=clamp(0.11*r,0.04,1.4);
    vec3 prev=pos;
    dir+=(-1.5*h2*pos/pow(r,5.)*uLens)*dt; pos+=dir*dt;
    if(length(pos)<1.0){ captured=true; break; }
    if(prev.y*pos.y<0.){
      float f=prev.y/(prev.y-pos.y); vec3 c=mix(prev,pos,f); float rc=length(c.xz);
      if(rc>rIn && rc<rOut){
        float ang=atan(c.z,c.x); float om=1./pow(rc,1.5); float rot=ang+uDiskPhase*om*6.;
        float bands=noise(vec3(rc*2.,rot*2.5,uTime*0.08))*0.6+noise(vec3(rc*7.,rot*8.,1.7))*0.4;
        float tN=1.-smoothstep(rIn,rOut,rc);
        vec3 vel=normalize(vec3(-c.z,0.,c.x))*sqrt(0.5/rc)*1.6;
        float dop=1.+dot(vel,-normalize(dir))*1.1;
        float bright=pow(tN,1.5)*(0.45+bands)*(uEnergy+uFlare*1.5)*pow(max(dop,0.15),3.);
        vec3 dc=blackbody(clamp(tN*0.8+(dop-1.)*0.4+uTemp,0.,1.))*bright*2.2;
        float a=clamp(bright*0.9,0.,1.)*smoothstep(rIn,rIn+0.5,rc)*(1.-smoothstep(rOut-2.5,rOut,rc));
        col+=dc*a*(1.-alpha); alpha+=a*(1.-alpha);
        if(alpha>0.98) break;
      }
    }
    if(uJets>0.){ float ax=length(pos.xz); float jy=abs(pos.y);
      float j=exp(-ax*ax*5./(0.15+jy*0.12))*smoothstep(1.2,3.,jy)*exp(-jy*0.1);
      col+=vec3(.45,.62,1.)*j*uJets*0.09*dt*(1.-alpha)*(0.55+0.45*noise(vec3(pos.y*1.5-uTime*4.,ax*4.,0.))); }
    if(r>70. && dot(pos,dir)>0.) break;
  }
  if(!captured) col+=sky(normalize(dir))*(1.-alpha);
  col=col/(1.+col*0.55);
  gl_FragColor=vec4(pow(col,vec3(0.92)),1.);
}`;

const ptVert = /* glsl */`
attribute vec4 aSeed; uniform float uT, uInfall, uOuter, uPixel, uSize; uniform vec3 uCam; varying float vA; varying vec3 vC;
void main(){
  float life=fract(aSeed.x+uT*uInfall*(0.015+aSeed.z*0.03));
  float r=mix(uOuter*1.25,1.6,pow(life,0.8));
  float ang=aSeed.y*6.2832+uT*2.2/pow(r,1.5)*3.;
  vec3 p=vec3(cos(ang)*r,(aSeed.w-0.5)*0.05*r,sin(ang)*r);
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  // hide particles that sit behind the black hole's shadow (~2.6 r_s)
  vec3 toP=p-uCam; float tc=clamp(dot(-uCam,toP)/dot(toP,toP),0.,1.); float miss=length(uCam+toP*tc);
  float behind=step(length(uCam),length(toP))*(1.-smoothstep(2.4,3.2,miss));
  vA=(1.-behind)*smoothstep(0.,.08,life)*(1.-smoothstep(.85,1.,life));
  vC=mix(vec3(1.,.5,.15),vec3(.85,.9,1.),life);
  gl_PointSize=clamp(uSize*uPixel*(0.6+aSeed.z)*(160./-mv.z),1.,16.);
}`;
const ptFrag = /* glsl */`varying float vA; varying vec3 vC;
void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vC*vA*smoothstep(0.5,0.,d),1.); }`;

export class BlackHoleScene extends Scene {
  constructor() {
    super();
    this.id = 'blackhole';
    this.note = 'ভিজ্যুয়াল অনুমান, বাস্তব পদার্থবিজ্ঞান সিমুলেশন নয়।';
    this.name = 'Black Hole';
    this.renderScale = 0.6;
    this.defineParams([
      { key: 'yaw', label: 'ঘূর্ণন (Rotation)', min: 0, max: 1, step: 0.001, default: 0.5, group: 'view' },
      { key: 'tilt', label: 'দেখার কোণ (Tilt)', min: 0, max: 1, step: 0.001, default: 0.1, group: 'view' },
      { key: 'size', label: 'আকার / কাছে আনা', min: 0, max: 1, step: 0.001, default: 0.45, group: 'view' },
      { key: 'autoRotate', label: 'স্বয়ংক্রিয় ঘূর্ণন', min: 0, max: 1, step: 0.01, default: 0.08, group: 'view' },
      { key: 'energy', label: 'শক্তি / উজ্জ্বলতা', min: 0.2, max: 2.5, step: 0.01, default: 1.1, group: 'disk' },
      { key: 'diskSpeed', label: 'ডিস্কের ঘূর্ণন গতি', min: 0, max: 3, step: 0.01, default: 1, group: 'disk' },
      { key: 'diskOuter', label: 'ডিস্কের বিস্তার', min: 6, max: 16, step: 0.1, default: 11, group: 'disk' },
      { key: 'temp', label: 'তাপমাত্রা (রং)', min: -0.4, max: 0.4, step: 0.01, default: 0, group: 'disk' },
      { key: 'lens', label: 'Gravitational Lensing', min: 0, max: 1.2, step: 0.01, default: 1, group: 'space' },
      { key: 'jets', label: 'এনার্জি জেট', min: 0, max: 1, step: 0.01, default: 0.35, group: 'space' },
      { key: 'nebula', label: 'নীহারিকা (পটভূমি)', min: 0, max: 1.5, step: 0.01, default: 0.6, group: 'space' },
      { key: 'particles', label: 'কক্ষপথের কণা', min: 0, max: 1, step: 0.01, default: 0.7, group: 'space' },
      { key: 'infall', label: 'কণা আকর্ষণ (Infall)', min: 0, max: 3, step: 0.01, default: 0.6, group: 'space' },
    ]);
    this.actions = [
      { key: 'feed', label: 'আকর্ষণ বাড়াও (Feed) — ধরে রাখুন', type: 'hold' },
      { key: 'flare', label: 'এনার্জি ফ্লেয়ার', type: 'tap' },
      { key: 'toggleJets', label: 'জেট চালু/বন্ধ', type: 'tap' },
      { key: 'pause', label: 'চালু / Pause', type: 'tap' },
      { key: 'resetView', label: 'ভিউ রিসেট', type: 'tap' },
    ];
    this.t = 0; this.diskPhase = 0; this.spin = 0; this.flareT = 99; this.feed = 0; this.ptT = 0;
  }

  defaultMapping() {
    return {
      rules: [
        { source: 'hand.x', target: 'yaw', response: 4 },
        { source: 'hand.height', target: 'tilt', min: 0.02, max: 0.75, response: 4 },
        { source: 'hand.depth', target: 'size', response: 3 },
        { source: 'hand.open', target: 'energy', min: 0.5, max: 2, response: 4 },
        { source: 'hand.roll', target: 'diskSpeed', min: 0.2, max: 2.6, response: 4 },
        { source: 'two.distance', target: 'lens', min: 0.2, max: 1.2, response: 4 },
      ],
      triggers: [
        { gesture: 'FIST', action: 'feed' },
        { gesture: 'OPEN_PALM', action: 'flare' },
        { gesture: 'PEACE', action: 'toggleJets' },
        { gesture: 'THUMBS_UP', action: 'pause' },
      ],
    };
  }

  init({ renderer, perf }) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.u = {
      uRes: { value: new THREE.Vector2(1, 1) }, uCamPos: { value: new THREE.Vector3() }, uCamWorld: { value: new THREE.Matrix4() },
      uProjInv: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uSteps: { value: perf.bhSteps }, uEnergy: { value: 1 },
      uLens: { value: 1 }, uDiskPhase: { value: 0 }, uTemp: { value: 0 }, uJets: { value: 0.3 }, uDiskOuter: { value: 11 },
      uNebula: { value: 0.6 }, uFlare: { value: 0 },
    };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: bhFrag, uniforms: this.u, depthTest: false, depthWrite: false }));
    this.quad.frustumCulled = false; this.quad.renderOrder = 0;
    this.scene.add(this.quad);

    this.pu = { uT: { value: 0 }, uInfall: { value: 0.6 }, uOuter: { value: 11 }, uPixel: { value: 1 }, uSize: { value: 1 }, uCam: { value: new THREE.Vector3() } };
    this.ptMat = new THREE.ShaderMaterial({ vertexShader: ptVert, fragmentShader: ptFrag, uniforms: this.pu, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
    this.setPerf(perf);
  }

  setPerf(mode) {
    if (this.u) this.u.uSteps.value = mode.bhSteps;
    this.renderScale = mode.quality >= 1 ? 0.85 : mode.quality >= 0.8 ? 0.7 : 0.55;
    const n = Math.round(mode.particles / 6);
    if (this.points && this.count === n) return;
    if (this.points) { this.scene.remove(this.points); this.points.geometry.dispose(); }
    const seeds = new Float32Array(n * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.points = new THREE.Points(g, this.ptMat); this.points.frustumCulled = false; this.points.renderOrder = 1;
    this.scene.add(this.points); this.count = n;
  }

  trigger(key) {
    if (key === 'flare') this.flareT = 0;
    else if (key === 'toggleJets') { this.params.jets = this.params.jets > 0.05 ? 0 : 0.6; this.onToast?.(this.params.jets ? 'এনার্জি জেট চালু' : 'এনার্জি জেট বন্ধ'); }
    else if (key === 'pause') { this.paused = !this.paused; this.onToast?.(this.paused ? 'Pause' : 'চলছে'); }
    else if (key === 'resetView') { for (const k of ['yaw', 'tilt', 'size']) this.params[k] = this.paramDef(k).default; this.spin = 0; }
  }

  resize(w, h) {
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.u.uRes.value.set(Math.floor(w * pr), Math.floor(h * pr));
    this.pu.uPixel.value = pr;
  }

  update(dt) {
    const P = this.params;
    if (!this.paused) {
      this.t += dt; this.diskPhase += dt * P.diskSpeed; this.spin += dt * P.autoRotate * 0.25;
      this.ptT += dt * (1 + this.feed * 3);
    }
    this.flareT += dt;
    this.feed += ((this.holds.feed ? 1 : 0) - this.feed) * Math.min(1, dt * 3);
    const flare = this.flareT < 3 ? Math.sin(Math.min(1, this.flareT * 4) * Math.PI * 0.5) * Math.exp(-this.flareT * 1.5) : 0;

    const dist = 34 - P.size * 22;
    const yaw = (P.yaw - 0.5) * Math.PI * 2 + this.spin;
    const pitch = (2 + P.tilt * 78) * (Math.PI / 180);
    this.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    const U = this.u;
    U.uCamPos.value.copy(this.camera.position);
    U.uCamWorld.value.copy(this.camera.matrixWorld);
    U.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    U.uTime.value = this.t; U.uDiskPhase.value = this.diskPhase;
    U.uEnergy.value = P.energy * (1 + this.feed * 0.6); U.uFlare.value = flare; U.uLens.value = P.lens;
    U.uTemp.value = P.temp + this.feed * 0.15; U.uJets.value = P.jets * (1 + this.feed); U.uDiskOuter.value = P.diskOuter; U.uNebula.value = P.nebula;
    const pu = this.pu;
    pu.uT.value = this.ptT; pu.uInfall.value = P.infall * (1 + this.feed * 4); pu.uOuter.value = P.diskOuter; pu.uCam.value.copy(this.camera.position);
    this.points.visible = P.particles > 0.01;
    this.points.geometry.setDrawRange(0, Math.floor(this.count * P.particles));
  }

  render(renderer) { renderer.setClearColor(0x000000, 1); renderer.render(this.scene, this.camera); }
  dispose() { this.quad?.geometry.dispose(); this.quad?.material.dispose(); this.points?.geometry.dispose(); this.ptMat?.dispose(); }
}
