/* =====================================================================
   GESTES — ictus anti-rebond, amplitude → nuance, doigt/souris, webcam
   (js/tracking.js), battue lumineuse (overlay 2D).
   ===================================================================== */
import { $, S, SECTIONS, SEC_NAME, clamp, lerp, nowS, toast, emit } from './core.js';
import { ictus, musicPhase, applySection } from './audio.js';

let picker = null;
export const setPicker = fn => { picker = fn; };
const GS = { t: 0, x: 0, y: 0, peak: 0, top: 0 };
export function feedSample(px, py, t) {
  S.tx = px; S.ty = py;
  const H = S.h, rx = px / H, ry = py / H;
  if (!GS.t || t - GS.t > .5) { GS.t = t; GS.x = rx; GS.y = ry; S.pny = ry; S.vy = 0; S.goingDown = false; GS.top = ry; return; }
  const dt = t - GS.t; if (dt < .004) return;
  const cam = S.mode === 'camera';
  const k = 1 - Math.exp(-dt * (cam ? (30 - 20 * S.smooth) : (60 - 40 * S.smooth)));
  GS.x += (rx - GS.x) * k; GS.y += (ry - GS.y) * k; GS.t = t;
  const vy = (GS.y - S.pny) / dt; S.pny = GS.y;
  S.vy += (vy - S.vy) * (1 - Math.exp(-dt * 26));
  // hystérésis : armement à la descente (seuil bas → gestes pianissimo), déclenchement au rebond
  const thOn = (cam ? .13 : .08) / S.sens, thOff = cam ? .05 : .035, minDrop = (cam ? .014 : .01) / S.sens;
  if (!S.goingDown) {
    GS.top = Math.min(GS.top, GS.y);
    if (S.vy > thOn) { S.goingDown = true; GS.peak = S.vy; }
    if (S.vy < -thOff) GS.top = GS.y;
  } else {
    GS.peak = Math.max(GS.peak, S.vy);
    if (S.vy < -thOff) {
      S.goingDown = false;
      const drop = GS.y - GS.top;
      if ((cam || S.pattern === 1) && drop > minDrop && GS.peak > thOn * 1.1) ictus(t);
      GS.top = GS.y;
    }
  }
  S.hist.push({ t, x: GS.x, y: GS.y });
  while (S.hist.length && t - S.hist[0].t > 1.4) S.hist.shift();
}
export function gestureStep(dt, now) {
  const k = S.mode === 'camera' ? (26 - 20 * S.smooth) : (40 - 22 * S.smooth);
  S.bx += (S.tx - S.bx) * clamp(dt * k, 0, 1);
  S.by += (S.ty - S.by) * clamp(dt * k, 0, 1);
  S.trail.push({ x: S.bx, y: S.by }); if (S.trail.length > 26) S.trail.shift();
  while (S.hist.length && now - S.hist[0].t > 1.4) S.hist.shift();
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const p of S.hist) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const amp = S.hist.length > 2 ? Math.max(x1 - x0, y1 - y0) : 0;
  const moving = S.phase === 'playing' && !S.auto && now - S.lastIctus < 2.2;
  if (moving) S.dbTarget = lerp(-18, 3, clamp((amp - .03) / (.42 * S.ampScale), 0, 1));
  const target = now < S.railHold ? S.railDb : S.dbTarget;
  S.db += (target - S.db) * clamp(dt * 1.6, 0, 1);
}
export function nuanceLabel(db) { return db < -14 ? 'pp' : db < -9.5 ? 'p' : db < -5 ? 'mp' : db < -1.5 ? 'mf' : db < 1.5 ? 'f' : 'ff'; }
const gc = $('guide'), g2 = gc.getContext('2d');
// Schémas de battue classiques (coordonnées normalisées : x vers la droite, y vers le bas)
const SHAPES = {
  2: [[0, 1], [.55, .1]],
  3: [[-.18, 1], [1, .55], [.05, -1]],
  4: [[0, 1], [-.95, .45], [1, .5], [.05, -1]]
};
function guideGeom() {
  const portrait = S.w / S.h < 1, cx = S.w * .5, cy = S.h * (portrait ? .56 : .58), rx = Math.min(S.w * .17, 150), ry = Math.min(S.h * .13, 105);
  if (S.pattern === 1) return { cx, cy, rx, ry, n: 1, nodes: [{ x: cx, y: cy + ry, n: '1' }] };
  const sh = SHAPES[S.pattern] || SHAPES[4];
  return { cx, cy, rx, ry, n: sh.length, nodes: sh.map(([x, y], i) => ({ x: cx + x * rx, y: cy + y * ry, n: String(i + 1) })) };
}
function guidePoint(ph, G0) {
  if (S.pattern === 1) {
    const y = G0.cy + G0.ry - 2 * G0.ry * Math.pow(Math.sin(Math.PI * ph), 1.3);
    return { x: G0.cx + G0.rx * .22 * Math.sin(Math.PI * 2 * ph), y };
  }
  const N = G0.n, n = G0.nodes, s = Math.min(N - 1, Math.floor(ph * N)), u = ph * N - s, a = n[s], b = n[(s + 1) % N];
  const cX = (a.x + b.x) / 2 + (s === N - 1 ? -G0.rx * .35 : 0), cY = Math.max(a.y, b.y) + G0.ry * .3;
  const e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, iu = 1 - e;
  return { x: iu * iu * a.x + 2 * iu * e * cX + e * e * b.x, y: iu * iu * a.y + 2 * iu * e * cY + e * e * b.y };
}
export function drawGuide(now) {
  g2.clearRect(0, 0, S.w, S.h);
  if (!S.started) return;
  const G0 = guideGeom(), ph = musicPhase(), alpha = S.phase === 'finished' ? .2 : 1, N = G0.n;
  g2.save(); g2.globalAlpha = alpha; g2.lineCap = 'round'; g2.lineJoin = 'round';
  if (S.showGuide) {
    // tracé discret de la battue
    g2.shadowColor = 'rgba(255,230,180,.6)'; g2.shadowBlur = 8; g2.strokeStyle = 'rgba(255,248,230,.28)'; g2.lineWidth = 2;
    g2.setLineDash([2, 7]); g2.beginPath(); for (let i = 0; i <= 120; i++) { const p = guidePoint(i / 120, G0); i ? g2.lineTo(p.x, p.y) : g2.moveTo(p.x, p.y); } g2.stroke(); g2.setLineDash([]);
    // temps numérotés : le prochain temps s'allume à l'approche
    const cur = S.pattern === 1 ? 0 : Math.min(N - 1, Math.floor(ph * N));
    G0.nodes.forEach((nd, i) => {
      const prox = S.pattern === 1 ? Math.pow(1 - Math.min(ph, 1 - ph) * 2, 6) : (i === (cur + 1) % N ? Math.pow(ph * N - cur, 3) : 0);
      const r = 10 + prox * 6;
      g2.shadowBlur = 10 + prox * 14; g2.fillStyle = `rgba(255,246,225,${.55 + prox * .45})`; g2.beginPath(); g2.arc(nd.x, nd.y, r, 0, 7); g2.fill();
      g2.shadowBlur = 0; g2.fillStyle = '#2a0a10'; g2.font = '700 12px Jost,sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(nd.n, nd.x, nd.y + 1);
    });
    // repère calé sur la musique
    const o = guidePoint(ph, G0); g2.shadowBlur = 16; g2.fillStyle = 'rgba(255,255,255,.85)'; g2.beginPath(); g2.arc(o.x, o.y, 6, 0, 7); g2.fill(); g2.shadowBlur = 0;
  }
  // traînée de votre baguette
  for (let i = 1; i < S.trail.length; i++) {
    const a = S.trail[i - 1], b = S.trail[i], k = i / S.trail.length;
    g2.strokeStyle = `rgba(255,250,235,${k * .75})`; g2.lineWidth = k * 4.5; g2.beginPath(); g2.moveTo(a.x, a.y); g2.lineTo(b.x, b.y); g2.stroke();
  }
  const tr = 8 + S.flash * 16, tg = g2.createRadialGradient(S.bx, S.by, 1, S.bx, S.by, tr);
  tg.addColorStop(0, '#fff'); tg.addColorStop(.4, 'rgba(255,240,200,.75)'); tg.addColorStop(1, 'rgba(255,240,200,0)');
  g2.fillStyle = tg; g2.beginPath(); g2.arc(S.bx, S.by, tr, 0, 7); g2.fill();
  if (S.flash > .02) { g2.strokeStyle = `rgba(255,236,190,${S.flash * .9})`; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(S.ringX, S.ringY, 14 + (1 - S.flash) * 46, 0, 7); g2.stroke(); }
  g2.restore();
  drawJudge(now);
  drawCameraHUD(g2, S.w, S.h);
  // ictus par passage sur un temps (battue complète, au doigt/souris)
  if (S.pattern !== 1 && S.mode === 'touch') {
    G0.nodes.forEach((nd, i) => { if (Math.hypot(S.bx - nd.x, S.by - nd.y) < 44 && S.lastNode !== i) { S.lastNode = i; ictus(now); } });
  }
}
const pointers = new Map();
function zoneAtX(x) { return SECTIONS[clamp(Math.floor(x / S.w * 4), 0, 3)]; }
export function setSection(sec) {
  if (S.section === sec) return;
  S.section = sec; applySection();
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.sec === sec));
  emit('section', sec);
}
const stageEl = $('stage');
stageEl.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: nowS(), x0: e.clientX, y0: e.clientY, role: pointers.size === 0 ? 'baton' : 'left' });
  const p = pointers.get(e.pointerId);
  if (p.role === 'baton') feedSample(e.clientX, e.clientY, nowS());
  else setSection(zoneAtX(e.clientX));
});
addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; if (p.role === 'baton') feedSample(e.clientX, e.clientY, nowS()); else { setSection(zoneAtX(e.clientX)); S.railHold = nowS() + 2.5; S.railDb = lerp(3, -18, clamp(e.clientY / S.h, 0, 1)); } }
  else if (e.pointerType === 'mouse' && S.mode === 'touch' && !railDrag) feedSample(e.clientX, e.clientY, nowS());
});
const endPtr = e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  if (p.role === 'baton' && nowS() - p.t < .25 && Math.hypot(p.x - p.x0, p.y - p.y0) < 10 && S.started) picker && picker(p.x, p.y);
  pointers.delete(e.pointerId);
};
addEventListener('pointerup', endPtr); addEventListener('pointercancel', endPtr);
addEventListener('wheel', e => { S.railDb = clamp((nowS() < S.railHold ? S.railDb : S.db) + (e.deltaY < 0 ? 1.5 : -1.5), -18, 3); S.railHold = nowS() + 3; }, { passive: true });

let railDrag = false;
const rail = $('rail');
const railSet = y => { const r = $('track').getBoundingClientRect(); S.railDb = lerp(-18, 3, clamp(1 - (y - r.top) / r.height, 0, 1)); S.railHold = nowS() + 3; };
rail.addEventListener('pointerdown', e => { e.stopPropagation(); railDrag = true; rail.setPointerCapture(e.pointerId); railSet(e.clientY); });
rail.addEventListener('pointermove', e => { if (railDrag) railSet(e.clientY); });
rail.addEventListener('pointerup', () => railDrag = false);
rail.addEventListener('pointercancel', () => railDrag = false);

/* =====================================================================
   10. ENTRÉES : webcam + MediaPipe Hands
       main droite = baguette ; main gauche ouverte et levée = solo (validé en 0,3 s) ;
       poing fermé ou main baissée = Tutti immédiat ; main absente = pupitre verrouillé
   ===================================================================== */
// Webcam : suivi des mains ET des bras → js/tracking.js
export { startCamera, stopCamera } from './tracking.js';
import { onCameraSection, onCameraCutoff, drawCameraHUD } from './tracking.js';
import { cutoff } from './audio.js';
onCameraSection(sec => setSection(sec));
onCameraCutoff(() => cutoff());

// Retour de précision : étiquette flottante au point d'ictus + série (« combo »)
const JCOL = { Parfait: '#fff3c4', Juste: '#bff0cf', Presque: '#f3d9a8', 'En avance': '#ffb4a8', 'En retard': '#ffb4a8' };
function drawJudge(now) {
  if (!S.judge || S.auto) return;
  const k = (now - S.judgeT) / 1.1; if (k > 1 || k < 0) return;
  const j = S.judge, a = 1 - k * k, y = S.ringY - 46 - k * 34;
  g2.save(); g2.globalAlpha = a; g2.textAlign = 'center'; g2.textBaseline = 'middle';
  g2.font = `italic 700 ${26 + (j.score === 1 ? 6 : 0) * (1 - k)}px 'Cormorant Garamond',Georgia,serif`;
  g2.shadowColor = 'rgba(0,0,0,.65)'; g2.shadowBlur = 10; g2.fillStyle = JCOL[j.label] || '#fff';
  g2.fillText(j.label, S.ringX, y);
  if (j.combo >= 3) { g2.font = "600 13px Jost,sans-serif"; g2.fillStyle = '#f1c66b'; g2.fillText('série × ' + j.combo, S.ringX, y + 22); }
  g2.restore();
}
export function resizeGuide() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  gc.width = S.w * dpr; gc.height = S.h * dpr; g2.setTransform(dpr, 0, 0, dpr, 0, 0);
}
