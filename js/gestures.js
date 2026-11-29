/* =====================================================================
   GESTES — ictus anti-rebond, amplitude → nuance, doigt/souris, webcam
   (MediaPipe Hands), battue lumineuse (overlay 2D), anneau main gauche.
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
function guideGeom() {
  const cx = S.w * .5, cy = S.h * (S.w / S.h < 1 ? .56 : .6), rx = Math.min(S.w * .2, 170), ry = Math.min(S.h * .15, 120);
  if (S.pattern === 1) return { cx, cy, rx, ry, nodes: [{ x: cx, y: cy + ry, n: '1' }] };
  return { cx, cy, rx, ry, nodes: [{ x: cx - rx * .18, y: cy + ry, n: '1' }, { x: cx + rx * 1.0, y: cy + ry * .55, n: '2' }, { x: cx + rx * .05, y: cy - ry, n: '3' }] };
}
function guidePoint(ph, G0) {
  if (S.pattern === 1) {
    const y = G0.cy + G0.ry - 2 * G0.ry * Math.pow(Math.sin(Math.PI * ph), 1.3);
    return { x: G0.cx + G0.rx * .22 * Math.sin(Math.PI * 2 * ph), y };
  }
  const n = G0.nodes, s = Math.min(2, Math.floor(ph * 3)), u = ph * 3 - s, a = n[s], b = n[(s + 1) % 3];
  const cX = (a.x + b.x) / 2 + (s === 2 ? -G0.rx * .5 : 0), cY = Math.max(a.y, b.y) + G0.ry * .32;
  const e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, iu = 1 - e;
  return { x: iu * iu * a.x + 2 * iu * e * cX + e * e * b.x, y: iu * iu * a.y + 2 * iu * e * cY + e * e * b.y };
}
export function drawGuide(now) {
  g2.clearRect(0, 0, S.w, S.h);
  if (!S.started) return;
  const G0 = guideGeom(), ph = musicPhase(), alpha = S.phase === 'finished' ? .2 : 1;
  g2.save(); g2.globalAlpha = alpha; g2.lineCap = 'round'; g2.lineJoin = 'round';
  // tracé complet de la battue
  g2.shadowColor = 'rgba(255,255,255,.9)'; g2.shadowBlur = 14; g2.strokeStyle = 'rgba(255,255,255,.42)'; g2.lineWidth = 3;
  g2.beginPath(); for (let i = 0; i <= 90; i++) { const p = guidePoint(i / 90, G0); i ? g2.lineTo(p.x, p.y) : g2.moveTo(p.x, p.y); } g2.stroke();
  // flèches
  g2.fillStyle = 'rgba(255,255,255,.75)';
  [.18, .5, .82].forEach(t => { const a = guidePoint(t, G0), b = guidePoint(t + .01, G0), an = Math.atan2(b.y - a.y, b.x - a.x); g2.save(); g2.translate(a.x, a.y); g2.rotate(an); g2.beginPath(); g2.moveTo(8, 0); g2.lineTo(-5, -5); g2.lineTo(-5, 5); g2.fill(); g2.restore(); });
  // temps numérotés
  const cur = S.pattern === 1 ? 0 : Math.min(2, Math.floor(ph * 3));
  G0.nodes.forEach((n, i) => {
    const prox = S.pattern === 1 ? Math.pow(1 - Math.min(ph, 1 - ph) * 2, 6) : (i === (cur + 1) % 3 ? Math.pow(ph * 3 - cur, 3) : 0);
    const r = 15 + prox * 8;
    const halo = g2.createRadialGradient(n.x, n.y, 1, n.x, n.y, r * 2.2);
    halo.addColorStop(0, 'rgba(255,255,255,.95)'); halo.addColorStop(.45, `rgba(255,236,180,${.35 + prox * .4})`); halo.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = halo; g2.beginPath(); g2.arc(n.x, n.y, r * 2.2, 0, 7); g2.fill();
    g2.fillStyle = '#fff'; g2.beginPath(); g2.arc(n.x, n.y, r * .72, 0, 7); g2.fill();
    g2.shadowBlur = 0; g2.fillStyle = '#2a0a10'; g2.font = '700 15px Jost,sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(n.n, n.x, n.y + 1); g2.shadowBlur = 14;
  });
  // orbe-guide calé sur la musique
  const o = guidePoint(ph, G0), og = g2.createRadialGradient(o.x, o.y, 1, o.x, o.y, 26);
  og.addColorStop(0, '#fff'); og.addColorStop(.4, 'rgba(255,255,255,.8)'); og.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = og; g2.beginPath(); g2.arc(o.x, o.y, 26, 0, 7); g2.fill();
  // traînée de votre baguette
  for (let i = 1; i < S.trail.length; i++) {
    const a = S.trail[i - 1], b = S.trail[i], k = i / S.trail.length;
    g2.strokeStyle = `rgba(255,250,235,${k * .9})`; g2.lineWidth = k * 7; g2.beginPath(); g2.moveTo(a.x, a.y); g2.lineTo(b.x, b.y); g2.stroke();
  }
  const tr = 14 + S.flash * 22, tg = g2.createRadialGradient(S.bx, S.by, 1, S.bx, S.by, tr);
  tg.addColorStop(0, '#fff'); tg.addColorStop(.4, 'rgba(255,240,200,.85)'); tg.addColorStop(1, 'rgba(255,240,200,0)');
  g2.fillStyle = tg; g2.beginPath(); g2.arc(S.bx, S.by, tr, 0, 7); g2.fill();
  if (S.flash > .02) { g2.strokeStyle = `rgba(255,255,255,${S.flash})`; g2.lineWidth = 2; g2.beginPath(); g2.arc(S.ringX, S.ringY, 20 + (1 - S.flash) * 60, 0, 7); g2.stroke(); }
  g2.restore();
  drawJudge(now);
  // ictus par passage sur un temps (battue à 3 temps, au doigt/souris)
  if (S.pattern === 3 && S.mode === 'touch') {
    G0.nodes.forEach((n, i) => { if (Math.hypot(S.bx - n.x, S.by - n.y) < 46 && S.lastNode !== i) { S.lastNode = i; ictus(now); } });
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
const CAM = { video: null, lm: null, last: -1, stream: null };
const LH = { zone: null, since: 0, progress: 0, x: 0, y: 0, visible: false, state: 'none' };
const HC = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
export async function startCamera() {
  if (S.mode === 'camera') { stopCamera(); return; }
  $('bCam').textContent = 'Ouverture de la caméra…';
  try {
    CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  } catch (err) {
    $('bCam').textContent = 'Démarrer la caméra';
    toast("La caméra est bloquée dans cet aperçu. Ouvrez la version locale (index.html servi en localhost) pour diriger à la webcam ; le doigt, la souris et le clavier fonctionnent ici.", 7000);
    return;
  }
  CAM.video = document.createElement('video'); CAM.video.playsInline = true; CAM.video.muted = true; CAM.video.srcObject = CAM.stream;
  await CAM.video.play();
  try {
    const V = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
    const fs = await V.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
    const opts = d => ({ baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: d }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 });
    try { CAM.lm = await V.HandLandmarker.createFromOptions(fs, opts('GPU')); } catch (_) { CAM.lm = await V.HandLandmarker.createFromOptions(fs, opts('CPU')); }
  } catch (err) {
    stopCamera(); toast('MediaPipe Hands n’a pas pu se charger (connexion ou restrictions de la page).', 6000); return;
  }
  S.mode = 'camera'; $('cam').classList.add('on'); $('bCam').textContent = 'Arrêter la caméra';
  toast('Caméra active : main droite = baguette · main gauche ouverte levée = solo · poing = Tutti.', 5500);
}
export function stopCamera() {
  if (CAM.stream) CAM.stream.getTracks().forEach(t => t.stop());
  CAM.stream = null; CAM.lm = null; S.mode = 'touch'; LH.visible = false; $('cam').classList.remove('on'); $('bCam').textContent = 'Démarrer la caméra';
}
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function handShape(lm) {
  const palm = d2(lm[0], lm[9]) + 1e-4;
  const ext = [8, 12, 16, 20].map(i => d2(lm[i], lm[0]) / palm);
  const avg = ext.reduce((a, b) => a + b, 0) / 4;
  return avg < 1.2 ? 'fist' : avg > 1.55 ? 'open' : 'mid';
}
const cc = $('camCanvas'), c2 = cc.getContext('2d');
export function cameraStep(nowMs) {
  if (!CAM.lm || !CAM.video || CAM.video.readyState < 2 || CAM.video.currentTime === CAM.last) return;
  CAM.last = CAM.video.currentTime;
  const res = CAM.lm.detectForVideo(CAM.video, nowMs);
  const W = cc.width, H = cc.height;
  c2.save(); c2.translate(W, 0); c2.scale(-1, 1); c2.drawImage(CAM.video, 0, 0, W, H); c2.restore();
  c2.fillStyle = 'rgba(20,4,8,.25)'; c2.fillRect(0, 0, W, H);
  c2.strokeStyle = 'rgba(255,214,150,.35)'; c2.lineWidth = 1; c2.font = '500 11px Jost,sans-serif'; c2.fillStyle = 'rgba(255,236,200,.8)';
  SECTIONS.forEach((s, i) => { if (i) { c2.beginPath(); c2.moveTo(i * W / 4, 0); c2.lineTo(i * W / 4, H); c2.stroke(); } c2.fillText(SEC_NAME[s].slice(0, 6), i * W / 4 + 4, 13); });
  c2.setLineDash([4, 4]); c2.beginPath(); c2.moveTo(0, H * .68); c2.lineTo(W, H * .68); c2.stroke(); c2.setLineDash([]);
  let right = null, left = null;
  const hands = res.landmarks || [], hd = res.handednesses || res.handedness || [];
  hands.forEach((lm, i) => {
    const label = hd[i] && hd[i][0] ? hd[i][0].categoryName : 'Left';
    let isRight = label === 'Left'; // image non miroir : l'étiquette MediaPipe est inversée
    if (S.swap) isRight = !isRight;
    if (isRight && !right) right = lm; else if (!left) left = lm; else right = right || lm;
  });
  if (hands.length === 1 && !right) { right = left; left = null; }
  const draw = (lm, color) => {
    c2.strokeStyle = color; c2.lineWidth = 2;
    HC.forEach(([a, b]) => { c2.beginPath(); c2.moveTo((1 - lm[a].x) * W, lm[a].y * H); c2.lineTo((1 - lm[b].x) * W, lm[b].y * H); c2.stroke(); });
    c2.fillStyle = '#fff'; lm.forEach(p => { c2.beginPath(); c2.arc((1 - p.x) * W, p.y * H, 2, 0, 7); c2.fill(); });
  };
  const now = nowS();
  if (right) {
    draw(right, '#f1c66b');
    const x = 1 - (right[8].x * .5 + right[9].x * .5), y = right[8].y * .5 + right[9].y * .5;
    feedSample(clamp((x - .5) * 1.3 + .5, 0, 1) * S.w, clamp((y - .5) * 1.3 + .5, 0, 1) * S.h, now);
  }
  LH.visible = !!left;
  if (left) {
    draw(left, '#7fd18c');
    const shape = handShape(left), zx = 1 - left[9].x, raised = left[0].y < .68;
    LH.x = clamp((zx - .5) * 1.3 + .5, 0, 1) * S.w; LH.y = clamp((left[9].y - .5) * 1.3 + .5, 0, 1) * S.h;
    if (shape === 'fist' || !raised) {
      LH.state = 'tutti'; LH.zone = null; LH.progress = 0;
      if (S.section !== 'tutti') setSection('tutti');
    } else if (shape === 'open') {
      // zone morte : on garde la zone courante tant que la main n'en sort pas de 4 %
      let z = clamp(Math.floor(zx * 4), 0, 3);
      const cur = LH.zone ?? SECTIONS.indexOf(S.section);
      if (cur >= 0 && zx > cur / 4 - .04 && zx < (cur + 1) / 4 + .04) z = cur;
      if (z !== LH.zone) { LH.zone = z; LH.since = now; }
      LH.progress = SECTIONS[z] === S.section ? 1 : clamp((now - LH.since) / .3, 0, 1);
      LH.state = 'solo';
      if (LH.progress >= 1 && S.section !== SECTIONS[z]) setSection(SECTIONS[z]);
      c2.fillStyle = 'rgba(127,209,140,.2)'; c2.fillRect(z * W / 4, 0, W / 4, H);
    } else LH.state = 'mid';
    c2.fillStyle = '#fff'; c2.font = '600 12px Jost,sans-serif';
    c2.fillText(shape === 'fist' ? 'poing : Tutti' : !raised ? 'main baissée' : shape === 'open' ? 'main ouverte' : '…', 6, H - 8);
  }
}
// anneau de validation autour de la main gauche (0,3 s)
export function drawLeftRing() {
  if (S.mode !== 'camera' || !LH.visible) return;
  g2.save();
  g2.lineWidth = 4; g2.lineCap = 'round';
  g2.strokeStyle = 'rgba(255,255,255,.22)'; g2.beginPath(); g2.arc(LH.x, LH.y, 30, 0, 7); g2.stroke();
  const col2 = LH.state === 'tutti' ? '#f1c66b' : '#7fd18c';
  g2.strokeStyle = col2; g2.shadowColor = col2; g2.shadowBlur = 12;
  g2.beginPath(); g2.arc(LH.x, LH.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (LH.state === 'tutti' ? 1 : LH.progress)); g2.stroke();
  g2.shadowBlur = 0; g2.fillStyle = '#fff'; g2.font = '600 12px Jost,sans-serif'; g2.textAlign = 'center';
  g2.fillText(LH.state === 'tutti' ? 'Tutti' : LH.zone != null ? SEC_NAME[SECTIONS[LH.zone]] : '', LH.x, LH.y + 48);
  g2.restore();
}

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
