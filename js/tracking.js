/* =====================================================================
   SUIVI WEBCAM — MAINS + BRAS (MediaPipe Hands + Pose)
   - Boucle dédiée sur chaque image de la caméra (requestVideoFrameCallback),
     indépendante du rendu 3D : la battue est échantillonnée à 30-60 Hz.
   - Le squelette (Pose) donne l'identité anatomique de chaque bras : chaque main
     détectée est rattachée au poignet le plus proche → plus d'inversion gauche/droite,
     et le poignet prend le relais quand la main est floue dans un geste rapide.
   - Coordonnées normalisées par la largeur d'épaules : indépendant de la distance.
   - Filtre One-Euro (lisse à l'arrêt, réactif en mouvement).
   - Ictus = point bas du geste (inversion de la vitesse verticale), horodaté au
     moment réel du point bas (compensation de latence).
   RÔLES : main/bras DROIT = battue (tempo) ; main/bras GAUCHE = nuance
   (bas = piano, haut = forte). Main gauche : index pointé = solo du pupitre visé,
   poing fermé = Tutti.
   ===================================================================== */
import { $, S, SECTIONS, SEC_NAME, clamp, lerp, toast } from './core.js';
import { ictus } from './audio.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const T = {
  video: null, stream: null, hands: null, pose: null, running: false, lastVT: -1,
  bat: null, left: null, pose0: null, info: '', dynLabel: '',
  // détecteur d'ictus
  y: 0, vy: 0, tPrev: 0, down: false, topY: 0, botY: 0, botT: 0, lastIctus: 0, lastIv: .6, range: .3, ys: [],
  // main gauche
  dyn: null, lstate: 'aucune', pointSec: null, pointSince: 0, fistSince: 0
};
export const TRACK = T;

/* ---------- Filtre One-Euro (Casiez et al.) ---------- */
class OneEuro {
  constructor(minCut = 1.6, beta = .9, dCut = 1.2) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  static a(cut, dt) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dx = (x - this.x) / dt; this.dx += OneEuro.a(this.dCut, dt) * (dx - this.dx);
    const cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cut, dt) * (x - this.x); return this.x;
  }
}
const fbx = new OneEuro(1.8, 1.2), fby = new OneEuro(1.8, 1.2), fdyn = new OneEuro(.8, .3);

export async function startCamera() {
  if (S.mode === 'camera') { stopCamera(); return; }
  $('bCam').textContent = 'Ouverture de la caméra…';
  try {
    T.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' }, audio: false });
  } catch (err) {
    $('bCam').textContent = 'Démarrer la caméra';
    toast('La caméra est bloquée ici. Ouvrez la version téléchargée (fichier .html ou serveur local) pour diriger à la webcam ; souris, doigt et clavier fonctionnent partout.', 7000);
    return;
  }
  T.video = document.createElement('video'); T.video.playsInline = true; T.video.muted = true; T.video.srcObject = T.stream;
  await T.video.play();
  try {
    const V = await import(`${MP}/vision_bundle.mjs`);
    const fs = await V.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const make = async (Cls, opts) => { try { return await Cls.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); } catch (_) { return Cls.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); } };
    T.hands = await make(V.HandLandmarker, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .4, minHandPresenceConfidence: .4, minTrackingConfidence: .4 });
    try { T.pose = await make(V.PoseLandmarker, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 }); }
    catch (_) { T.pose = null; }
  } catch (err) {
    stopCamera(); toast('La détection des mains n’a pas pu se charger (connexion requise).', 6000); return;
  }
  S.mode = 'camera'; T.running = true; $('cam').classList.add('on'); $('bCam').textContent = 'Arrêter la caméra';
  fbx.reset(); fby.reset(); fdyn.reset();
  toast('Caméra active — reculez à 1,5-2 m, buste et bras visibles. Main DROITE : battez la mesure. Main GAUCHE : en bas = piano, en haut = forte · index pointé = solo · poing = Tutti.', 8000);
  loop();
}
export function stopCamera() {
  T.running = false;
  if (T.stream) T.stream.getTracks().forEach(t => t.stop());
  T.stream = null; T.hands = null; T.pose = null; S.mode = 'touch'; $('cam').classList.remove('on'); $('bCam').textContent = 'Démarrer la caméra';
}
function loop() {
  if (!T.running) return;
  const v = T.video, next = () => { if (!T.running) return; 'requestVideoFrameCallback' in v ? v.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); };
  if (v.readyState >= 2 && v.currentTime !== T.lastVT) { T.lastVT = v.currentTime; try { process(performance.now()); } catch (e) { console.warn(e); } }
  next();
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const vis = p => p && (p.visibility ?? 1) > .5;
function handShape(lm) {
  const w = lm[0]; let ext = 0, curl = 0; const exts = [];
  [[8, 5], [12, 9], [16, 13], [20, 17]].forEach(([tip, mcp]) => { const r = dist(lm[tip], w) / (dist(lm[mcp], w) + 1e-4); exts.push(r > 1.42); if (r > 1.42) ext++; if (r < 1.15) curl++; });
  if (curl >= 4 || (curl >= 3 && !exts[0])) return 'poing';
  if (exts[0] && !exts[1] && !exts[2] && !exts[3]) return 'index';
  if (ext >= 3) return 'ouverte';
  return 'mi';
}

function process(nowMs) {
  const v = T.video;
  processResults(T.hands.detectForVideo(v, nowMs), T.pose ? T.pose.detectForVideo(v, nowMs) : null, nowMs);
}
// Analyse d'une image (séparée de la caméra : testable avec des squelettes simulés)
export function processResults(hr, pr, nowMs) {
  const t = nowMs / 1000;
  const P = pr && pr.landmarks && pr.landmarks[0];
  // épaules / poignets anatomiques (image non miroir : le bras droit de la personne est à gauche de l'image)
  const ls = P && P[11], rs = P && P[12], lw = P && P[15], rw = P && P[16], le = P && P[13], re = P && P[14];
  const body = P && vis(ls) && vis(rs) ? { cx: (ls.x + rs.x) / 2, cy: (ls.y + rs.y) / 2, sw: Math.max(.06, dist(ls, rs)) } : null;
  // rattacher chaque main au poignet le plus proche (sinon : étiquette MediaPipe)
  let right = null, left = null;
  (hr.landmarks || []).forEach((lm, i) => {
    let isRight;
    if (P && (vis(lw) || vis(rw))) isRight = (vis(rw) ? dist(lm[0], rw) : 9) < (vis(lw) ? dist(lm[0], lw) : 9);
    else { const lab = hr.handednesses?.[i]?.[0]?.categoryName || hr.handedness?.[i]?.[0]?.categoryName || 'Left'; isRight = lab === 'Left'; }
    if (S.swap) isRight = !isRight;
    if (isRight && !right) right = lm; else if (!isRight && !left) left = lm;
  });
  const swap = S.swap;
  const RW = swap ? lw : rw, RE = swap ? le : re, LW = swap ? rw : lw, RS = swap ? ls : rs;

  /* --- BATTUE : main droite (pointe index + paume), sinon poignet du squelette prolongé --- */
  let bp = null;
  if (right) bp = { x: right[8].x * .55 + right[9].x * .45, y: right[8].y * .55 + right[9].y * .45, src: 'main' };
  else if (vis(RW)) { const k = vis(RE) ? .35 : 0; bp = { x: RW.x + (RW.x - (RE ? RE.x : RW.x)) * k, y: RW.y + (RW.y - (RE ? RE.y : RW.y)) * k, src: 'bras' }; }
  T.bat = bp;
  if (bp) {
    // repère du corps : centré sur l'épaule droite, unité = largeur d'épaules
    let sx, sy, unit;
    if (body && vis(RS)) { unit = body.sw; sx = .5 - (bp.x - RS.x) / (unit * 2.6) - .08; sy = .42 + (bp.y - RS.y) / (unit * 2.3); }
    else { unit = .25; sx = 1 - bp.x; sx = (sx - .5) * 1.35 + .5; sy = (bp.y - .5) * 1.35 + .5; }
    const fx = fbx.f(clamp(sx, -.05, 1.05), t), fy = fby.f(clamp(sy, -.05, 1.05), t);
    S.tx = fx * S.w; S.ty = fy * S.h; S.bx = S.tx; S.by = S.ty;
    S.hist.push({ t, x: fx * S.w / S.h, y: fy }); while (S.hist.length && t - S.hist[0].t > 1.4) S.hist.shift();
    detectBeat(bp.y / unit, t);
  } else { fbx.reset(); fby.reset(); T.down = false; }

  /* --- NUANCE : hauteur du bras/de la main gauche --- */
  let h = null;
  if (body && vis(LW)) h = (body.cy - LW.y) / body.sw;                       // > 0 au-dessus des épaules
  else if (left) h = (.55 - left[9].y) / .18;
  // bras gauche relâché le long du corps (sans main visible) = inactif : la nuance reste où elle est
  if (h !== null && !left && h < -2.1) h = null;
  if (h !== null) {
    const k = clamp((h + 1.7) / 2.9, 0, 1);                                     // hanche ≈ pp · épaules ≈ mf · au-dessus de la tête ≈ ff
    T.dyn = fdyn.f(k, t);
    S.railDb = lerp(-18, 3, T.dyn); S.railHold = t + .5;
  } else { T.dyn = null; fdyn.reset(); }

  /* --- MAIN GAUCHE : index pointé = solo, poing = Tutti --- */
  T.lstate = left ? handShape(left) : (h !== null ? 'bras' : 'aucune');
  if (left && T.lstate === 'poing') {
    if (!T.fistSince) T.fistSince = t;
    if (t - T.fistSince > .25 && S.section !== 'tutti') emitSection('tutti');
    T.pointSec = null;
  } else {
    T.fistSince = 0;
    if (left && T.lstate === 'index') {
      const x = 1 - left[8].x, dx = -(left[8].x - left[5].x);                  // position + direction (miroir)
      const z = clamp(Math.floor(clamp(x + dx * 2.5, 0, .999) * 4), 0, 3), sec = SECTIONS[z];
      if (sec !== T.pointSec) { T.pointSec = sec; T.pointSince = t; }
      if (t - T.pointSince > .35 && S.section !== sec) emitSection(sec);
    } else T.pointSec = null;
  }
  T.pose0 = P; if (T.video) draw(hr.landmarks || [], P, right, left, body);
}
let sectionCb = null;
export const onCameraSection = fn => { sectionCb = fn; };
const emitSection = s => sectionCb && sectionCb(s);

// Ictus : point bas du geste (descente puis remontée), seuils relatifs à l'ampleur récente
function detectBeat(y, t) {
  const dt = t - T.tPrev; T.tPrev = t;
  if (dt <= 0 || dt > .25) { T.y = y; T.vy = 0; T.down = false; T.topY = y; return; }
  const vy = (y - T.y) / dt; T.y = y;
  T.vy += (vy - T.vy) * (1 - Math.exp(-dt * 30));
  T.ys.push({ t, y }); while (T.ys.length && t - T.ys[0].t > 2) T.ys.shift();
  let lo = 9, hi = -9; for (const p of T.ys) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
  T.range = Math.max(.25, hi - lo);
  const vOn = (.9 + .6 * T.range) / S.sens, minDrop = Math.max(.12, .22 * T.range) / S.sens;
  if (!T.down) {
    T.topY = Math.min(T.topY, y);
    if (T.vy > vOn) { T.down = true; T.botY = y; T.botT = t; }
    if (T.vy < -vOn * .5) T.topY = y;
  } else {
    if (y >= T.botY) { T.botY = y; T.botT = t; }
    if (T.vy < -vOn * .35) {                                                     // rebond : on a passé le point bas
      T.down = false;
      const cool = Math.max(.14, .3 * T.lastIv);
      if (T.botY - T.topY > minDrop && T.botT - T.lastIctus > cool) {
        if (T.lastIctus) T.lastIv = clamp(T.botT - T.lastIctus, .15, 2.5);
        T.lastIctus = T.botT; ictus(T.botT);
      }
      T.topY = y;
    }
  }
}

/* --- Aperçu caméra : image miroir, squelette des bras, mains, jauge de nuance --- */
const ARM = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24]];
const HC = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
function draw(hands, P, right, left, body) {
  const cc = $('camCanvas'), c = cc.getContext('2d'), W = cc.width, H = cc.height;
  c.save(); c.translate(W, 0); c.scale(-1, 1); c.drawImage(T.video, 0, 0, W, H); c.restore();
  c.fillStyle = 'rgba(20,4,8,.3)'; c.fillRect(0, 0, W, H);
  const X = p => (1 - p.x) * W, Y = p => p.y * H;
  if (P) {
    c.lineWidth = 4; c.lineCap = 'round';
    ARM.forEach(([a, b]) => { if (!vis(P[a]) || !vis(P[b])) return; const rightSide = [12, 14, 16].includes(a) || [12, 14, 16].includes(b); c.strokeStyle = (rightSide !== S.swap) ? 'rgba(241,198,107,.9)' : 'rgba(127,209,140,.9)'; c.beginPath(); c.moveTo(X(P[a]), Y(P[a])); c.lineTo(X(P[b]), Y(P[b])); c.stroke(); });
  }
  const hand = (lm, col) => { c.strokeStyle = col; c.lineWidth = 1.5; HC.forEach(([a, b]) => { c.beginPath(); c.moveTo(X(lm[a]), Y(lm[a])); c.lineTo(X(lm[b]), Y(lm[b])); c.stroke(); }); };
  if (right) hand(right, '#f1c66b'); if (left) hand(left, '#7fd18c');
  if (T.bat) { c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 10; c.beginPath(); c.arc(X(T.bat), Y(T.bat), 6, 0, 7); c.fill(); c.shadowBlur = 0; }
  // jauge de nuance (main gauche)
  c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(6, 18, 8, H - 36);
  if (T.dyn !== null) { const hh = (H - 36) * T.dyn; const g = c.createLinearGradient(0, H - 18, 0, 18); g.addColorStop(0, '#8fb8ff'); g.addColorStop(.5, '#f1c66b'); g.addColorStop(1, '#ff5a4a'); c.fillStyle = g; c.fillRect(6, H - 18 - hh, 8, hh); }
  c.font = '600 11px Jost,sans-serif'; c.fillStyle = '#fff';
  const lbl = { poing: 'poing : Tutti', index: 'index : solo ' + (T.pointSec ? SEC_NAME[T.pointSec] : ''), ouverte: 'main ouverte', mi: 'main gauche', bras: 'bras gauche', aucune: 'main gauche absente' }[T.lstate];
  c.fillText('G : ' + lbl, 20, H - 8);
  c.textAlign = 'right'; c.fillText('D : ' + (T.bat ? 'battue (' + T.bat.src + ')' : 'main droite absente'), W - 6, H - 8); c.textAlign = 'left';
  if (!body && T.pose) { c.fillStyle = 'rgba(255,200,120,.9)'; c.fillText('Reculez : buste et bras dans le cadre', 20, 14); }
}
