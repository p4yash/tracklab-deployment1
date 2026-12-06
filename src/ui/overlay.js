// Draws the camera feed + hand skeleton (full-screen tracking view and the small PiP preview).
import { HAND_BONES } from '../tracking/hand-tracker.js';
import { GESTURES } from '../gestures/gesture-engine.js';

/** Object-fit: cover mapping from normalized video coords to a w×h box. */
export function coverRect(vw, vh, w, h) {
  if (!vw || !vh) return { x: 0, y: 0, w, h };
  const s = Math.max(w / vw, h / vh);
  const dw = vw * s, dh = vh * s;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
}

const TIP = [4, 8, 12, 16, 20];

export function drawHands(ctx, frame, r, { labels = true, scale = 1 } = {}) {
  for (const hand of frame.hands) {
    if (!hand.points) continue;
    const P = hand.points.map((p) => [r.x + p.x * r.w, r.y + p.y * r.h]);
    const g = hand.gesture;
    const hot = g === 'FIST' || g === 'PINCH' || g === 'OK';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2 * scale;
    ctx.strokeStyle = hot ? 'rgba(255,92,170,.9)' : 'rgba(110,240,255,.85)';
    ctx.beginPath();
    for (const [a, b] of HAND_BONES) { ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); }
    ctx.stroke();
    for (let i = 0; i < 21; i++) {
      const tip = TIP.includes(i);
      const ext = tip && hand.ext ? hand.ext[TIP.indexOf(i)] : false;
      ctx.fillStyle = tip ? (ext ? '#e8ff6a' : 'rgba(255,255,255,.55)') : 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(P[i][0], P[i][1], (tip ? 4.2 : 2.6) * scale, 0, Math.PI * 2); ctx.fill();
    }
    // pinch gap indicator
    ctx.strokeStyle = `rgba(232,255,106,${0.25 + (1 - hand.pinchGap) * 0.6})`;
    ctx.setLineDash([4 * scale, 4 * scale]);
    ctx.beginPath(); ctx.moveTo(P[4][0], P[4][1]); ctx.lineTo(P[8][0], P[8][1]); ctx.stroke();
    ctx.setLineDash([]);
    if (labels && g !== 'NONE') {
      const info = GESTURES[g];
      const x = P[0][0], y = P[0][1] + 26 * scale;
      ctx.font = `600 ${13 * scale}px "Hind Siliguri", system-ui, sans-serif`;
      const text = `${info.icon} ${info.label}`;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(6,8,14,.78)';
      roundRect(ctx, x - tw / 2 - 8 * scale, y - 14 * scale, tw + 16 * scale, 22 * scale, 11 * scale); ctx.fill();
      ctx.fillStyle = '#f2f6ff'; ctx.textAlign = 'center'; ctx.fillText(text, x, y + 2 * scale); ctx.textAlign = 'left';
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function drawVirtualCursor(ctx, frame, w, h) {
  const p = frame.primary; if (!p || !p.virtual) return;
  const x = p.x * w, y = p.y * h, rad = 18 + (1 - p.pinchGap) * -8 + 10;
  ctx.strokeStyle = p.gesture === 'FIST' ? 'rgba(255,92,170,.9)' : 'rgba(110,240,255,.7)';
  ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, Math.max(8, rad), 0, Math.PI * 2); ctx.stroke();
}
