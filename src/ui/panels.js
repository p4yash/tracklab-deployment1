// Side-panel UI: Properties, Gesture Map editor, Tracking settings, Live data.
import { GESTURES, SIGNALS } from '../gestures/gesture-engine.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

const fmt = (v, step) => (step >= 1 ? Math.round(v) : step >= 0.1 ? v.toFixed(1) : v.toFixed(2));
const GROUPS = { look: 'চেহারা', motion: 'গতি ও ঘূর্ণন', field: 'হ্যান্ড-ফিল্ড', view: 'ক্যামেরা ভিউ', disk: 'অ্যাক্রিশন ডিস্ক', space: 'স্থান-কাল ও কণা', orb: 'এনার্জি অর্ব', frame: 'হ্যান্ড ফ্রেম ও ফিল্টার', morph: 'রূপান্তর', time: 'সময়', obj: '৩ডি অবজেক্ট ম্যাটেরিয়াল', vol: 'ভলিউম বক্স' };

/* ------------------------------ Properties ------------------------------ */
export function renderProps(root, scene, { onAction, onHold }) {
  root.replaceChildren();
  const sliders = new Map();
  if (scene.note) root.append(h('p', { class: 'p-help note' }, scene.note));
  for (const c of scene.choices) {
    const wrap = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': c.label });
    for (const o of c.options) {
      const b = h('button', { class: 'chip', 'data-v': o.value, role: 'radio', title: o.en || '',
        onclick: () => { scene.setChoice(c.key, o.value); sync(); } }, o.label);
      wrap.append(b);
    }
    const sync = () => wrap.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.v === scene.getChoice(c.key))));
    sync(); scene.onChoice = sync;
    root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, c.label), wrap));
  }
  if (scene.actions.length) {
    const acts = h('div', { class: 'actions' });
    for (const a of scene.actions) {
      const b = h('button', { class: `act ${a.type}`, title: a.type === 'hold' ? 'চেপে ধরে রাখুন' : '' }, a.label.replace(' — ধরে রাখুন', ''));
      if (a.type === 'tap') b.onclick = () => onAction(a.key);
      else {
        const on = (v) => (e) => { e.preventDefault(); onHold(a.key, v); b.classList.toggle('on', v); };
        b.onpointerdown = on(true); b.onpointerup = b.onpointerleave = b.onpointercancel = on(false);
      }
      acts.append(b);
    }
    root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'অ্যাকশন (হাত ছাড়াও ব্যবহার করা যায়)'), acts));
  }
  const groups = {};
  for (const d of scene.paramDefs) (groups[d.group] ||= []).push(d);
  for (const [g, defs] of Object.entries(groups)) {
    const sec = h('details', { class: 'p-section', open: g === Object.keys(groups)[0] || undefined }, h('summary', { class: 'p-title' }, GROUPS[g] || g));
    for (const d of defs) {
      const val = h('output', { class: 'p-val' });
      const dot = h('span', { class: 'driven', title: 'হাতের ইশারা এখন এটি নিয়ন্ত্রণ করছে' });
      const input = h('input', { type: 'range', min: d.min, max: d.max, step: d.step, 'aria-label': d.label });
      input.value = scene.params[d.key];
      input.oninput = () => { scene.params[d.key] = +input.value; val.textContent = fmt(+input.value, d.step); };
      val.textContent = fmt(scene.params[d.key], d.step);
      sec.append(h('label', { class: 'slider' }, h('span', { class: 'p-label' }, dot, d.label), val, input));
      sliders.set(d.key, { input, val, dot, d });
    }
    root.append(sec);
  }
  root.append(h('button', { class: 'btn ghost wide', onclick: () => { scene.resetParams(); refresh(new Set()); } }, 'সব মান রিসেট করুন'));
  function refresh(driven) {
    for (const [k, s] of sliders) {
      const on = driven.has(k);
      s.dot.classList.toggle('on', on);
      if (document.activeElement !== s.input) { s.input.value = scene.params[k]; s.val.textContent = fmt(scene.params[k], s.d.step); }
    }
  }
  return { refresh };
}

/* ------------------------------ Gesture Map ------------------------------ */
export function renderMap(root, mapper, scene, onChange) {
  root.replaceChildren();
  const meters = [];
  const save = () => { mapper.save(); onChange?.(); };
  root.append(h('p', { class: 'p-help' }, 'কোন ইশারা → কোন প্যারামিটার → কী পরিবর্তন — নিজের মতো সাজান। পরিবর্তন স্বয়ংক্রিয়ভাবে এই ডিভাইসে সংরক্ষিত হয়।'));

  const cont = h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'অবিরাম নিয়ন্ত্রণ (হাতের নড়াচড়া → মান)'));
  for (const r of mapper.rules) {
    const p = scene.paramDef(r.target);
    const meter = h('i', { class: 'meter-fill' });
    meters.push({ r, meter });
    const src = select(Object.entries(SIGNALS).map(([v, l]) => [v, l]), r.source, (v) => { r.source = v; save(); });
    const tgt = select(scene.paramDefs.map((d) => [d.key, d.label]), r.target, (v) => {
      r.target = v; delete r.min; delete r.max; delete mapper.live[r.id]; save(); renderMap(root, mapper, scene, onChange);
    });
    const det = h('details', { class: 'map-detail' }, h('summary', {}, 'সূক্ষ্ম সমন্বয়'),
      num('সংবেদনশীলতা (Sensitivity)', 0.2, 3, 0.05, r.sensitivity, (v) => { r.sensitivity = v; save(); }),
      num('প্রতিক্রিয়ার গতি (Response)', 1, 20, 0.5, r.response, (v) => { r.response = v; save(); }),
      p ? num('সর্বনিম্ন মান (Range min)', p.min, p.max, p.step, r.min ?? p.min, (v) => { r.min = v; save(); }) : null,
      p ? num('সর্বোচ্চ মান (Range max)', p.min, p.max, p.step, r.max ?? p.max, (v) => { r.max = v; save(); }) : null,
      h('label', { class: 'check' }, check(r.invert, (v) => { r.invert = v; save(); }), 'উল্টো দিকে (Invert)'));
    cont.append(h('div', { class: `map-row ${r.enabled ? '' : 'off'}` },
      h('div', { class: 'map-line' }, src, h('span', { class: 'arrow' }, '→'), tgt,
        h('label', { class: 'switch', title: 'চালু/বন্ধ' }, check(r.enabled, (v) => { r.enabled = v; save(); renderMap(root, mapper, scene, onChange); }), h('span')),
        h('button', { class: 'icon-btn', title: 'মুছুন', 'aria-label': 'মুছুন', onclick: () => { mapper.rules = mapper.rules.filter((x) => x !== r); save(); renderMap(root, mapper, scene, onChange); } }, '×')),
      h('div', { class: 'meter' }, meter), det));
  }
  cont.append(h('button', { class: 'btn ghost wide', onclick: () => {
    mapper.rules.push({ id: crypto.randomUUID?.() || String(Math.random()), source: 'hand.x', target: scene.paramDefs[0].key, enabled: true, sensitivity: 1, response: 8, invert: false });
    save(); renderMap(root, mapper, scene, onChange);
  } }, '+ নতুন নিয়ন্ত্রণ যোগ করুন'));
  root.append(cont);

  const trig = h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'ইশারা → অ্যাকশন'));
  for (const t of mapper.triggers) {
    const gs = select(Object.entries(GESTURES).filter(([k]) => k !== 'NONE').map(([k, g]) => [k, `${g.icon} ${g.label}`]), t.gesture, (v) => { t.gesture = v; save(); });
    const as = select(scene.actions.map((a) => [a.key, a.label]), t.action, (v) => { t.action = v; save(); });
    trig.append(h('div', { class: `map-row ${t.enabled ? '' : 'off'}` }, h('div', { class: 'map-line' }, gs, h('span', { class: 'arrow' }, '→'), as,
      h('label', { class: 'switch' }, check(t.enabled, (v) => { t.enabled = v; save(); renderMap(root, mapper, scene, onChange); }), h('span')),
      h('button', { class: 'icon-btn', 'aria-label': 'মুছুন', onclick: () => { mapper.triggers = mapper.triggers.filter((x) => x !== t); save(); renderMap(root, mapper, scene, onChange); } }, '×'))));
  }
  trig.append(h('button', { class: 'btn ghost wide', onclick: () => {
    mapper.triggers.push({ id: String(Math.random()), gesture: 'POINT', action: scene.actions[0].key, enabled: true }); save(); renderMap(root, mapper, scene, onChange);
  } }, '+ নতুন ইশারা-অ্যাকশন'));
  root.append(trig);
  root.append(h('button', { class: 'btn ghost wide danger', onclick: () => { mapper.resetDefaults(); onChange?.(); renderMap(root, mapper, scene, onChange); } }, 'ডিফল্ট ম্যাপিং ফিরিয়ে আনুন'));

  return { update(frame) { for (const { r, meter } of meters) { const s = frame.signals[r.source]; meter.style.transform = `scaleX(${s === undefined ? 0 : s})`; meter.parentElement.classList.toggle('idle', s === undefined); } } };
}

/* ------------------------------ Tracking settings ------------------------------ */
export function renderTracking(root, app) {
  root.replaceChildren();
  const S = app.settings;
  const camSel = h('select', { 'aria-label': 'ক্যামেরা' });
  const fillCams = async () => {
    const list = await app.camera.listDevices();
    camSel.replaceChildren(h('option', { value: '' }, 'স্বয়ংক্রিয় (সামনের/পেছনের বাটন অনুযায়ী)'), ...list.map((c) => h('option', { value: c.id }, c.label)));
    camSel.value = app.camera.deviceId || '';
  };
  camSel.onchange = () => app.startCamera({ deviceId: camSel.value });
  fillCams();
  root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'ক্যামেরা'),
    h('label', { class: 'field' }, 'ক্যামেরা নির্বাচন', camSel),
    h('div', { class: 'row2' },
      h('button', { class: 'btn ghost', onclick: () => app.flipCamera() }, 'সামনের ↔ পেছনের'),
      h('button', { class: 'btn ghost', onclick: fillCams }, 'তালিকা রিফ্রেশ')),
    h('label', { class: 'check' }, check(S.mirror, (v) => { S.mirror = v; app.saveSettings(); }), 'আয়নার মতো দেখাও (সামনের ক্যামেরা)'),
    h('label', { class: 'check' }, check(S.pip, (v) => { S.pip = v; app.saveSettings(); app.syncPip(); }), 'ছোট ক্যামেরা প্রিভিউ দেখাও'),
    h('button', { class: 'btn ghost wide', onclick: () => (app.camera.active ? app.stopCamera() : app.startCamera()) }, app.camera.active ? 'ক্যামেরা বন্ধ করুন' : 'ক্যামেরা চালু করুন')));

  root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'ট্র্যাকিং আচরণ'),
    seg('হাতের সংখ্যা', [[1, 'এক হাত'], [2, 'দুই হাত']], S.numHands, (v) => { S.numHands = v; app.applyTracking(); }),
    num('স্মুদিং (ঝাঁকুনি কমানো)', 0, 1, 0.01, S.smoothing, (v) => { S.smoothing = v; app.applyTracking(); }),
    num('Confidence Threshold', 0.3, 0.9, 0.01, S.confidence, (v) => { S.confidence = v; app.applyTracking(true); }),
    num('ইশারা স্থিরতা (ফ্রেম)', 1, 8, 1, S.stableFrames, (v) => { S.stableFrames = v; app.applyTracking(); }),
    seg('ট্র্যাকিং ফ্রিকোয়েন্সি', [[0, 'অটো'], [10, '10Hz'], [15, '15Hz'], [30, '30Hz']], S.detectHz, (v) => { S.detectHz = v; app.applyTracking(); }),
    h('p', { class: 'p-help' }, 'স্মুদিং বেশি = স্থির কিন্তু একটু ধীর। ইশারা স্থিরতা বেশি = ভুল ইশারা কম, কিন্তু সাড়া একটু দেরিতে। দুর্বল ফোনে ১০–১৫Hz ট্র্যাকিং ল্যাগ কমায়।')));

  const diag = h('dl', { class: 'diag' });
  root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'ডায়াগনস্টিক'), diag));
  return { update() {
    const d = app.diagnostics();
    diag.replaceChildren(...Object.entries(d).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]));
  } };
}

/* ------------------------------ Live data (Hand Tracking Studio) ------------------------------ */
export function renderLive(root) {
  root.replaceChildren();
  const rows = {};
  const sig = h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'লাইভ সিগন্যাল (০–১)'));
  for (const [k, label] of Object.entries(SIGNALS)) {
    const fill = h('i', { class: 'meter-fill' }); const out = h('output', { class: 'p-val' }, '—');
    rows[k] = { fill, out };
    sig.append(h('div', { class: 'sig' }, h('span', { class: 'p-label' }, label), out, h('div', { class: 'meter' }, fill)));
  }
  const fingerNames = ['বুড়ো', 'তর্জনী', 'মধ্যমা', 'অনামিকা', 'কনিষ্ঠা'];
  const fingers = fingerNames.map((n) => h('span', { class: 'finger' }, n));
  const lib = h('div', { class: 'glib' });
  const gEls = {};
  for (const [k, g] of Object.entries(GESTURES)) { if (k === 'NONE') continue; gEls[k] = h('div', { class: 'g' }, h('b', {}, g.icon), h('span', {}, g.label)); lib.append(gEls[k]); }
  root.append(h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'আঙুলের অবস্থা'), h('div', { class: 'fingers' }, fingers)), sig,
    h('div', { class: 'p-section' }, h('div', { class: 'p-title' }, 'শনাক্তযোগ্য ইশারা'), lib,
      h('p', { class: 'p-help' }, 'ইশারা সক্রিয় হলে আলো জ্বলে। প্রতিটি ইশারা কয়েক ফ্রেম স্থির থাকলে তবেই গণ্য হয় (Debounce) — হাত সামান্য কাঁপলে ইফেক্ট বদলায় না।')));
  return { update(frame) {
    for (const [k, r] of Object.entries(rows)) { const v = frame.signals[k]; r.fill.style.transform = `scaleX(${v ?? 0})`; r.out.textContent = v === undefined ? '—' : v.toFixed(2); }
    const ext = frame.primary?.ext || [];
    fingers.forEach((f, i) => f.classList.toggle('on', !!ext[i]));
    const active = new Set(frame.hands.map((x) => x.gesture));
    for (const [k, el] of Object.entries(gEls)) el.classList.toggle('on', active.has(k));
  } };
}

/* ------------------------------ small controls ------------------------------ */
function select(opts, value, onChange) {
  const s = h('select', {}, ...opts.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value; s.onchange = () => onChange(s.value); return s;
}
function check(value, onChange) { const c = h('input', { type: 'checkbox' }); c.checked = !!value; c.onchange = () => onChange(c.checked); return c; }
function num(label, min, max, step, value, onChange) {
  const out = h('output', { class: 'p-val' }, fmt(+value, step));
  const i = h('input', { type: 'range', min, max, step, 'aria-label': label }); i.value = value;
  i.oninput = () => { out.textContent = fmt(+i.value, step); onChange(+i.value); };
  return h('label', { class: 'slider' }, h('span', { class: 'p-label' }, label), out, i);
}
function seg(label, opts, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  for (const [v, l] of opts) {
    const b = h('button', { role: 'radio', 'aria-checked': String(v === value), onclick: () => {
      wrap.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', 'false')); b.setAttribute('aria-checked', 'true'); onChange(v);
    } }, l);
    wrap.append(b);
  }
  return h('div', { class: 'field' }, h('span', { class: 'p-label' }, label), wrap);
}
