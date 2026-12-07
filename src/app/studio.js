// TrackLab Creative Motion Studio — app orchestrator.
// camera → hand tracker → gesture engine → gesture mapper → active scene → WebGL renderer.

import * as THREE from '../../vendor/three/three.module.js';
import { CameraManager, cameraDiagnostics } from '../camera/camera.js';
import { HandTracker } from '../tracking/hand-tracker.js';
import { GestureEngine, GESTURES } from '../gestures/gesture-engine.js';
import { GestureMapper } from '../gestures/mapping.js';
import { PERF_MODES, PerfMonitor, suggestMode } from './perf.js';
import { ParticleScene } from '../scenes/particles.js';
import { BlackHoleScene } from '../scenes/blackhole.js';
import { MagicScene } from '../scenes/magic.js';
import { MorphScene } from '../scenes/morph.js';
import { SolarScene } from '../scenes/solar.js';
import { ObjectScene } from '../scenes/objects.js';
import { coverRect, drawHands, drawVirtualCursor } from '../ui/overlay.js';
import { renderProps, renderMap, renderTracking, renderLive } from '../ui/panels.js';

const $ = (s) => document.querySelector(s);
const SETTINGS_KEY = 'tracklab.settings.v1';

const WORKSPACES = {
  tracking: { label: 'হ্যান্ড ট্র্যাকিং', make: null },
  particles: { label: 'পার্টিকেল', make: () => new ParticleScene() },
  blackhole: { label: 'ব্ল্যাক হোল', make: () => new BlackHoleScene() },
  magic: { label: 'ক্যামেরা ম্যাজিক', make: () => new MagicScene() },
  morph: { label: 'মেটামরফোসিস', make: () => new MorphScene() },
  solar: { label: 'সৌরজগৎ', make: () => new SolarScene() },
  objects: { label: '৩ডি স্টুডিও', make: () => new ObjectScene() },
};

const app = {
  settings: Object.assign({ perf: 'auto', mirror: true, pip: true, numHands: 2, smoothing: 0.6, confidence: 0.55, stableFrames: 3, detectHz: 0 },
    safeJSON(localStorage.getItem(SETTINGS_KEY))),
  camera: new CameraManager($('#video')),
  tracker: new HandTracker(),
  engine: new GestureEngine(),
  mapper: new GestureMapper(),
  perf: new PerfMonitor(),
  scenes: {},
  ws: null, scene: null, mode: null, frame: null,
  lastDetect: 0, freshAt: 0, trackerMsg: '', running: false,
};
window.__tracklab = app; // handy for debugging from the console

function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
app.saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(app.settings)); } catch {} };

/* ------------------------------ renderer ------------------------------ */
const glCanvas = $('#gl');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
} catch (e) {
  console.error(e);
  $('#glError').hidden = false;
}
glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('GPU রিসেট হয়েছে — পুনরায় চালু হচ্ছে…'); });
glCanvas.addEventListener('webglcontextrestored', () => location.reload());

function modeKey() { return app.settings.perf === 'auto' ? (app.autoMode || suggestMode()) : app.settings.perf; }
function applyPerfMode() {
  app.mode = PERF_MODES[modeKey()];
  for (const s of Object.values(app.scenes)) s.setPerf(app.mode);
  resize();
  if (app.camera.active) {
    const want = app.mode.camera;
    if (app.camera.size.width !== want.width) app.startCamera({ size: want });
  } else app.camera.size = app.mode.camera;
  $('#perfLabel').textContent = app.settings.perf === 'auto' ? `অটো · ${app.mode.label}` : app.mode.label;
}
app.perf.onChange = () => resize();
// Adaptive: if FPS stays low even at the smallest render scale, drop to the next lighter mode (auto only).
app.perf.onStarve = () => {
  if (app.settings.perf !== 'auto') return;
  const order = ['high', 'balanced', 'low'], i = order.indexOf(modeKey());
  if (i < 0 || i >= order.length - 1) return;
  app.autoMode = order[i + 1]; app.perf.scale = 1; applyPerfMode();
  toast(`FPS কম — স্বয়ংক্রিয়ভাবে ${app.mode.label} মোডে নামানো হলো`);
};

function resize() {
  const stage = $('#stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  if (renderer && app.scene) {
    const pr = Math.min(window.devicePixelRatio || 1, app.mode.maxDpr) * app.perf.scale * (app.scene.renderScale || 1);
    renderer.setPixelRatio(Math.max(0.35, pr));
    renderer.setSize(w, h, false);
    app.scene.resize(w, h);
  }
  for (const c of [$('#trackCanvas')]) { const dpr = Math.min(2, window.devicePixelRatio || 1); c.width = w * dpr; c.height = h * dpr; }
  app.engine.aspect = (app.camera.video.videoWidth || 4) / (app.camera.video.videoHeight || 3);
}
new ResizeObserver(() => resize()).observe($('#stage'));

/* ------------------------------ workspaces ------------------------------ */
function setWorkspace(ws) {
  if (!WORKSPACES[ws]) ws = 'particles';
  app.ws = ws;
  document.body.dataset.ws = ws;
  document.querySelectorAll('.ws-tabs [data-ws]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.ws === ws)));
  $('#lockedCard').hidden = true;
  if (ws !== 'tracking') {
    if (!app.scenes[ws]) {
      const s = WORKSPACES[ws].make();
      s.onToast = toast;
      if (renderer) s.init({ renderer, perf: app.mode, video: app.camera.video });
      app.scenes[ws] = s;
    }
    app.scene = app.scenes[ws];
    app.mapper.attach(app.scene);
  } else app.scene = null;
  app.syncPip?.();
  history.replaceState(null, '', `#${ws}`);
  buildPanel();
  resize();
  updateHints();
}

/* ------------------------------ panel ------------------------------ */
let panelTab = 'props';
let views = {};
function buildPanel() {
  const tabs = app.ws === 'tracking'
    ? [['props', 'লাইভ ডেটা'], ['tracking', 'ট্র্যাকিং সেটিং']]
    : [['props', 'প্রপার্টি'], ['map', 'ইশারা ম্যাপ'], ['tracking', 'ট্র্যাকিং']];
  if (!tabs.some(([k]) => k === panelTab)) panelTab = 'props';
  const bar = $('#panelTabs');
  bar.replaceChildren(...tabs.map(([k, l]) => {
    const b = document.createElement('button');
    b.textContent = l; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === panelTab));
    b.onclick = () => { panelTab = k; buildPanel(); };
    return b;
  }));
  const body = $('#panelBody');
  views = {};
  if (panelTab === 'props') {
    if (app.ws === 'tracking') views.live = renderLive(body);
    else views.props = renderProps(body, app.scene, {
      onAction: (k) => app.scene.trigger(k, app.frame),
      onHold: (k, v) => { manualHolds[k] = v; },
    });
  } else if (panelTab === 'map') views.map = renderMap(body, app.mapper, app.scene, updateHints);
  else views.tracking = renderTracking(body, app);
  body.scrollTop = 0;
}
const manualHolds = {};

function updateHints() {
  const strip = $('#hintStrip');
  if (!app.scene) { strip.replaceChildren(); return; }
  const items = app.mapper.triggers.filter((t) => t.enabled).slice(0, 5).map((t) => {
    const g = GESTURES[t.gesture], a = app.scene.actionDef(t.action);
    const el = document.createElement('span');
    el.innerHTML = `<b>${g?.icon || ''}</b>${a ? a.label.replace(' — ধরে রাখুন', '') : ''}`;
    el.dataset.g = t.gesture;
    return el;
  });
  strip.replaceChildren(...items);
}

/* ------------------------------ camera + tracking ------------------------------ */
app.startCamera = async (opts = {}) => {
  showOnboard(false);
  setTrackStatus('loading', 'ক্যামেরা চালু হচ্ছে…');
  const trackerReady = app.tracker.load((state, msg) => { app.trackerMsg = msg; if (state !== 'ready' || app.camera.active) setTrackStatus(state === 'ready' ? 'search' : state, msg); });
  try {
    await app.camera.start({ size: app.mode.camera, ...opts });
    app.tracker.reset();
    app.settings.camGranted = true; app.saveSettings();
    resize();
    $('#camBtn').textContent = 'ক্যামেরা বন্ধ';
    $('#camBtn').classList.add('live');
    const ok = await trackerReady;
    setTrackStatus(ok ? 'search' : 'error', ok ? 'হাত দেখান…' : app.trackerMsg);
  } catch (e) {
    setTrackStatus('error', 'ক্যামেরা বন্ধ');
    showOnboard(true, e.message);
  }
};
app.stopCamera = () => {
  app.camera.stop(); app.tracker.reset();
  $('#camBtn').textContent = 'ক্যামেরা চালু';
  $('#camBtn').classList.remove('live');
  setTrackStatus('off', 'টাচ / মাউস মোড');
  if (panelTab === 'tracking') buildPanel();
};
app.flipCamera = async () => {
  if (!app.camera.active) { app.camera.facing = app.camera.facing === 'user' ? 'environment' : 'user'; return app.startCamera(); }
  setTrackStatus('loading', 'ক্যামেরা বদলানো হচ্ছে…');
  try { await app.camera.flip(); app.tracker.reset(); resize(); setTrackStatus('search', 'হাত দেখান…'); toast(app.camera.facing === 'user' ? 'সামনের ক্যামেরা' : 'পেছনের ক্যামেরা'); }
  catch (e) { showOnboard(true, e.message); }
};
app.applyTracking = (reconfigure) => {
  const S = app.settings;
  app.tracker.setSmoothing(S.smoothing);
  app.engine.stableFrames = S.stableFrames;
  app.tracker.configure({ numHands: S.numHands, confidence: S.confidence }).catch(() => {});
  app.saveSettings();
  void reconfigure;
};
app.syncPip = () => { $('#pip').hidden = !app.settings.pip || app.ws === 'tracking' || app.ws === 'magic'; };
app.diagnostics = () => {
  const d = cameraDiagnostics();
  const v = app.camera.video;
  return {
    'Secure context': d.secure ? 'হ্যাঁ ✓' : 'না ✗ (HTTPS/localhost দরকার)',
    'ক্যামেরা API': d.hasApi ? 'আছে ✓' : 'নেই ✗',
    'ব্রাউজার': d.isBrave ? 'Brave' : (navigator.userAgentData?.brands?.map((b) => b.brand).filter((b) => !/Not/.test(b)).join(', ') || 'অন্যান্য'),
    'ক্যামেরা': app.camera.active ? `${v.videoWidth}×${v.videoHeight} · ${app.camera.facing === 'user' ? 'সামনের' : 'পেছনের'}` : 'বন্ধ',
    'AI ইঞ্জিন': app.tracker.status === 'ready' ? `${app.tracker.source === 'local' ? 'লোকাল ফাইল (অফলাইন)' : 'CDN'} · ${app.tracker.delegate}` : app.tracker.status,
    'Inference': app.tracker.inferenceMs ? `${app.tracker.inferenceMs.toFixed(1)} ms` : '—',
    'Performance': `${app.mode.label} · রেন্ডার স্কেল ${app.perf.scale}`,
    'FPS': app.perf.fps.toFixed(0),
  };
};

const statusEl = $('#trackStatus');
function setTrackStatus(state, text) { statusEl.dataset.state = state; statusEl.querySelector('span').textContent = text; }

function showOnboard(show, error) {
  $('#onboard').hidden = !show;
  const err = $('#onboardError');
  err.hidden = !error; err.textContent = error || '';
  $('#onboardRetry').textContent = error ? 'আবার চেষ্টা করুন' : 'ক্যামেরা চালু করুন';
}

/* ------------------------------ pointer / touch fallback ------------------------------ */
const pointer = { x: 0.5, y: 0.5, pressed: false, lastSeen: -1e9, depth: 0.5, pinchGap: 0.6, tap: null, touches: new Map(), lastDown: 0, two: null, baseDist: 0 };
const stage = $('#stage');
stage.addEventListener('pointermove', (e) => onPtr(e));
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.hud, .pip, .onboard, .locked, .hint-strip')) return;
  onPtr(e); pointer.touches.set(e.pointerId, [e.clientX, e.clientY]);
  const now = performance.now();
  if (pointer.touches.size === 1) { if (now - pointer.lastDown < 320) pointer.tap = 'OPEN_PALM'; pointer.lastDown = now; pointer.pressed = true; }
  if (pointer.touches.size === 2) { pointer.pressed = false; pointer.baseDist = pinchDist(); }
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(t, (e) => { pointer.touches.delete(e.pointerId); if (pointer.touches.size < 2) pointer.two = null; if (!pointer.touches.size) pointer.pressed = false; });
stage.addEventListener('wheel', (e) => { pointer.depth = Math.max(0, Math.min(1, pointer.depth - e.deltaY * 0.0012)); pointer.lastSeen = performance.now(); }, { passive: true });
function pinchDist() { const [a, b] = [...pointer.touches.values()]; return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; }
function onPtr(e) {
  const r = stage.getBoundingClientRect();
  if (pointer.touches.has(e.pointerId)) pointer.touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointer.touches.size >= 2) {
    const d = pinchDist(); const pts = [...pointer.touches.values()];
    pointer.pinchGap = Math.max(0, Math.min(1, d / Math.min(r.width, r.height)));
    pointer.two = { distance: pointer.pinchGap, angle: 0.5 + Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) / Math.PI };
    pointer.x = ((pts[0][0] + pts[1][0]) / 2 - r.left) / r.width; pointer.y = ((pts[0][1] + pts[1][1]) / 2 - r.top) / r.height;
  } else { pointer.x = (e.clientX - r.left) / r.width; pointer.y = (e.clientY - r.top) / r.height; }
  pointer.lastSeen = performance.now();
}

/* ------------------------------ main loop ------------------------------ */
let lastT = performance.now(), hudT = 0, rafId = 0;
const trackCtx = $('#trackCanvas').getContext('2d');
const pipCanvas = $('#pipCanvas'), pipCtx = pipCanvas.getContext('2d');

function loop(now) {
  rafId = requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  app.perf.tick(dt);

  // 1) input
  let frame;
  const camLive = app.camera.active && app.tracker.status === 'ready';
  if (camLive) {
    const interval = app.settings.detectHz ? 1000 / app.settings.detectHz : app.mode.detectMs;
    let hands = null;
    if (now - app.lastDetect >= interval) {
      hands = app.tracker.detect(app.camera.video, now, app.settings.mirror && app.camera.mirrored);
      if (hands) app.lastDetect = now;
    }
    if (hands) {
      app.freshAt = now;
      frame = app.engine.update(hands, now, true);
    } else if (now - app.freshAt > 300) {
      // No fresh detection for a while: never keep stale hands alive.
      frame = { ...app.engine.frame, hands: [], primary: null, events: [] };
    } else {
      frame = { ...app.engine.frame, events: [] };
    }
    if (hands) setTrackStatus(hands.length ? 'live' : 'search', hands.length ? `${hands.length} হাত ট্র্যাক হচ্ছে` : 'হাত দেখান…');
  } else {
    const active = now - pointer.lastSeen < 2500 || pointer.touches.size > 0;
    frame = app.engine.updateVirtual(active ? { x: pointer.x, y: pointer.y, depth: pointer.depth, pinchGap: pointer.pinchGap,
      gesture: pointer.pressed ? 'FIST' : 'NONE', tap: pointer.tap, two: pointer.two } : null, now);
    pointer.tap = null;
  }
  app.frame = frame;

  // 2) gestures → scene
  let driven = new Set();
  if (app.scene) {
    driven = app.mapper.apply(frame, dt);
    for (const [k, v] of Object.entries(manualHolds)) if (v) app.scene.setHold(k, true);
    for (const e of frame.events) if (e.type === 'enter') flashHint(e.gesture);
    app.scene.update(dt, frame, now / 1000);
    if (renderer) app.scene.render(renderer);
  }

  // 3) overlays
  if (app.ws === 'tracking') drawTrackingView(frame);
  else if (!$('#pip').hidden) drawPip(frame);
  else if (frame.source === 'pointer') { /* cursor drawn on tracking canvas only */ }

  // 4) HUD + panel (throttled)
  hudT += dt;
  if (hudT > 0.2) {
    hudT = 0;
    $('#fps').textContent = app.perf.fps.toFixed(0);
    document.body.classList.toggle('mirror', app.settings.mirror && app.camera.mirrored);
    document.body.classList.toggle('cam-live', app.camera.active);
    const g = frame.primary ? GESTURES[frame.primary.gesture] : null;
    $('#gestureIcon').textContent = g ? g.icon : '·';
    $('#gestureName').textContent = g ? g.label : (frame.source === 'pointer' ? 'টাচ/মাউস দিয়ে নিয়ন্ত্রণ' : 'হাত শনাক্ত হয়নি');
    $('#handsCount').textContent = frame.source === 'pointer' ? 'পয়েন্টার' : `${frame.hands.length} হাত`;
    views.props?.refresh(driven); views.map?.update(frame); views.live?.update(frame); views.tracking?.update();
  }
}

function drawTrackingView(frame) {
  const c = trackCtx, W = c.canvas.width, H = c.canvas.height, dpr = W / stage.clientWidth;
  c.clearRect(0, 0, W, H);
  const v = app.camera.video;
  if (app.camera.active) {
    const r = coverRect(v.videoWidth, v.videoHeight, W, H);
    drawHands(c, frame, r, { scale: dpr });
  } else drawVirtualCursor(c, frame, W, H);
}

function drawPip(frame) {
  const v = app.camera.video;
  const W = pipCanvas.width, H = pipCanvas.height;
  pipCtx.fillStyle = '#05060b'; pipCtx.fillRect(0, 0, W, H);
  if (!app.camera.active || v.readyState < 2) return;
  const r = coverRect(v.videoWidth, v.videoHeight, W, H);
  const mirror = app.settings.mirror && app.camera.mirrored;
  pipCtx.save();
  if (mirror) { pipCtx.translate(W, 0); pipCtx.scale(-1, 1); }
  pipCtx.globalAlpha = 0.85; pipCtx.drawImage(v, r.x, r.y, r.w, r.h); pipCtx.restore();
  drawHands(pipCtx, frame, r, { labels: false, scale: W / 220 });
}

let hintTimer = 0;
function flashHint(gesture) {
  const el = [...$('#hintStrip').children].find((x) => x.dataset.g === gesture);
  const t = app.mapper.triggers.find((x) => x.enabled && x.gesture === gesture);
  if (!t) return;
  el?.classList.add('fire'); setTimeout(() => el?.classList.remove('fire'), 600);
  const g = GESTURES[gesture], a = app.scene.actionDef(t.action);
  const gt = $('#gToast'); gt.innerHTML = `<b>${g.icon}</b> ${a ? a.label.replace(' — ধরে রাখুন', '') : ''}`;
  gt.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => gt.classList.remove('show'), 900);
}

let toastTimer = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200); }

/* ------------------------------ wiring ------------------------------ */
document.querySelectorAll('.ws-tabs [data-ws]').forEach((b) => b.addEventListener('click', () => setWorkspace(b.dataset.ws)));
document.querySelectorAll('[data-locked]').forEach((b) => b.addEventListener('click', () => {
  const card = $('#lockedCard');
  card.querySelector('h2').textContent = b.dataset.title;
  card.querySelector('p').textContent = b.dataset.desc;
  card.hidden = false;
  document.querySelectorAll('.ws-tabs [data-ws]').forEach((x) => x.setAttribute('aria-current', 'false'));
}));
$('#lockedClose').onclick = () => setWorkspace(app.ws);
$('#camBtn').onclick = () => (app.camera.active ? app.stopCamera() : app.startCamera());
$('#flipBtn').onclick = () => app.flipCamera();
$('#onboardRetry').onclick = () => app.startCamera();
$('#onboardSkip').onclick = () => { showOnboard(false); setTrackStatus('off', 'টাচ / মাউস মোড'); };
$('#panelBtn').onclick = () => document.body.classList.toggle('panel-open');
$('#panelHandle').onclick = () => document.body.classList.toggle('panel-open');
$('#pipClose').onclick = () => { app.settings.pip = false; app.saveSettings(); app.syncPip(); };
const perfSel = $('#perfSel');
perfSel.value = app.settings.perf;
perfSel.onchange = () => { app.settings.perf = perfSel.value; app.autoMode = null; app.saveSettings(); app.perf.scale = 1; applyPerfMode(); toast(`Performance: ${app.mode.label}`); };
app.camera.addEventListener('status', (e) => { if (e.detail.state === 'off' && !app.camera.active) $('#camBtn').classList.remove('live'); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(rafId); rafId = 0; }       // pause rendering in background
  else if (!rafId) { lastT = performance.now(); rafId = requestAnimationFrame(loop); }
});
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea')) return;
  const keys = { 1: 'tracking', 2: 'particles', 3: 'blackhole', 4: 'magic', 5: 'morph', 6: 'solar', 7: 'objects' };
  if (keys[e.key]) setWorkspace(keys[e.key]);
  if (e.key === ' ' && app.scene) { e.preventDefault(); app.scene.trigger('pause'); }
  if (e.key === 'e' && app.scene) app.scene.trigger(app.scene.actions[0].key);
});

/* ------------------------------ boot ------------------------------ */
(function boot() {
  app.mode = PERF_MODES[modeKey()];
  app.camera.size = app.mode.camera;
  app.applyTracking();
  const diag = cameraDiagnostics();
  const list = $('#diagList');
  const items = [
    [diag.secure, diag.secure ? 'নিরাপদ সংযোগ (HTTPS / localhost) — ক্যামেরা চলবে' : 'নিরাপদ সংযোগ নেই — ক্যামেরা ব্লক হবে। ক্যামেরার জন্য Netlify লিংক (https://…netlify.app) ব্যবহার করুন'],
    [diag.hasApi, diag.hasApi ? 'ব্রাউজার ক্যামেরা সমর্থন করে' : 'এই ব্রাউজারে ক্যামেরা API নেই'],
    [true, 'সব প্রসেসিং আপনার ডিভাইসেই হয় — ভিডিও কোথাও পাঠানো হয় না'],
  ];
  if (diag.isBrave) items.push([true, 'Brave শনাক্ত হয়েছে: অনুমতি চাইলে "Allow" দিন। সমস্যা হলে ঠিকানার বারে 🦁 Shields → এই সাইটের জন্য বন্ধ করে দেখুন']);
  list.replaceChildren(...items.map(([ok, t]) => { const li = document.createElement('li'); li.dataset.ok = ok; li.textContent = t; return li; }));
  setWorkspace(location.hash.slice(1) || 'particles');
  applyPerfMode();
  app.syncPip();
  if (window.innerWidth > 860) document.body.classList.add('panel-open');
  setTrackStatus('off', 'ক্যামেরা বন্ধ');
  // Auto-start if camera permission was already granted; otherwise show the friendly onboarding card.
  (navigator.permissions?.query({ name: 'camera' }) || Promise.reject())
    .then((p) => { if (p.state === 'granted' && diag.secure) app.startCamera(); else showOnboard(true); })
    .catch(() => showOnboard(true));
  rafId = requestAnimationFrame(loop);
  // Warm the tracker in the background so the first camera start is faster.
  if (diag.secure) setTimeout(() => app.tracker.load((s, m) => { app.trackerMsg = m; }), 1200);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
