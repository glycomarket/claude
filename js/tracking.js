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
import { $, S, SECTIONS, SEC_NAME, clamp, lerp, toast, on } from './core.js';
import { ictus } from './audio.js';
import { L } from './i18n.js';
import { MOBILE } from './device.js';

const QS = new URLSearchParams(location.search);
const MP = QS.get('mpbase') || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = QS.get('mpmodels');            // (tests hors ligne : dossier local des modèles)
const HAND_URL = MODELS ? MODELS + '/hand.task' : 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE_URL = m => MODELS ? `${MODELS}/pose_${m}.task` : `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;
const HAND_OPTS = { baseOptions: { modelAssetPath: HAND_URL }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 };
const POSE_OPTS = m => ({ baseOptions: { modelAssetPath: POSE_URL(m) }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });

/* ---------- Détection dans un worker (fil d'exécution séparé) ----------
   MediaPipe ne bloque plus le rendu 3D : chaque image de la caméra est réduite à
   640 px (createImageBitmap, sur le GPU) et envoyée au worker, qui renvoie les
   points des mains et du squelette. Une seule image « en vol » : jamais de file
   d'attente, donc jamais de retard qui s'accumule. Worker « classique » car le
   chargeur WebAssembly de MediaPipe utilise importScripts. */
const WORKER_SRC = `
var exports = {}, module = { exports: exports };
// tout le reste dans une fermeture : le script MediaPipe (chargé en portée globale) a ses propres noms courts
(function () {
var V = null, FILESET = null, hands = null, pose = null, poseModel = '', lastPose = null, frameN = 0, cost = 12, lastTs = 0, swapping = false, cfg = null;
async function make(Cls, o) {
  if (cfg.delegate !== 'CPU') try { return await Cls.createFromOptions(FILESET, Object.assign({}, o, { baseOptions: Object.assign({}, o.baseOptions, { delegate: 'GPU' }) })); } catch (e) { }
  return Cls.createFromOptions(FILESET, Object.assign({}, o, { baseOptions: Object.assign({}, o.baseOptions, { delegate: 'CPU' }) }));
}
self.onmessage = async function (e) {
  var m = e.data;
  if (m.t === 'init') {
    try {
      cfg = m;
      // le script est récupéré puis chargé depuis un blob JavaScript (indépendant du type MIME servi par le CDN)
      var src = await (await fetch(m.mp + '/vision_bundle.cjs')).text();
      importScripts(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); V = module.exports && module.exports.FilesetResolver ? module.exports : exports;
      FILESET = await V.FilesetResolver.forVisionTasks(m.mp + '/wasm');
      hands = await make(V.HandLandmarker, m.hand);
      try { pose = await make(V.PoseLandmarker, m.pose[m.poseModel]); poseModel = m.poseModel; } catch (er) { pose = null; }
      postMessage({ t: 'ready', poseModel: poseModel });
    } catch (er) { postMessage({ t: 'fail', err: String(er && er.message || er) }); }
    return;
  }
  if (m.t === 'f') {
    var bmp = m.bmp, ts = Math.max(m.ts, lastTs + 1); lastTs = ts;
    try {
      var t0 = performance.now(), hr = hands.detectForVideo(bmp, ts);
      var nh = hr.landmarks ? hr.landmarks.length : 0;
      // squelette : à chaque image s'il manque une main, une image sur deux sinon
      var every = cost > 110 ? 4 : cost > 55 ? 3 : 2; frameN++;
      if (pose && (!lastPose || frameN % every === 0 || (nh < 1 && frameN % 2 === 0))) lastPose = pose.detectForVideo(bmp, ts);
      cost += (performance.now() - t0 - cost) * .08;
      postMessage({ t: 'r', ts: m.ts, cost: cost, poseModel: poseModel, hr: { landmarks: hr.landmarks, handednesses: hr.handednesses || hr.handedness }, pr: lastPose ? { landmarks: lastPose.landmarks } : null });
      if (cost > 30 && poseModel === 'full' && !swapping) {        // appareil trop lent : squelette « lite »
        swapping = true; make(V.PoseLandmarker, cfg.pose.lite).then(function (p) { try { pose.close(); } catch (x) {} pose = p; poseModel = 'lite'; cost = 12; });
      }
    } catch (er) { postMessage({ t: 'r', ts: m.ts, err: String(er && er.message || er), hr: { landmarks: [] }, pr: null }); }
    try { bmp.close(); } catch (x) {}
  }
};
})();`;
function restartWorker(delegate) {
  if (T.restarting || !T.running) return;
  T.restarting = true; T.errN = 0; T.restarts = (T.restarts || 0) + 1; T.lastRes = 0;
  try { T.worker && T.worker.terminate(); } catch (_) { }
  T.worker = null; T.workerP = null; T.busy = false;
  T.forceDelegate = delegate;
  preloadTracking().then(w => { T.restarting = false; if (!T.running) { try { w && w.terminate(); } catch (_) { } return; } T.worker = w; if (!w) { stopCamera(); toast(L('La détection des mains s’est arrêtée. Souris, doigt et touche J restent disponibles.', 'Hand tracking stopped. Mouse, touch and the J key still work.'), 7000); } });
}
function startWorker() {
  return new Promise(res => {
    let w;
    try { w = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }))); } catch (_) { return res(null); }
    const timer = setTimeout(() => { try { w.terminate(); } catch (_) { } res(null); }, 45000);
    w.onerror = () => { clearTimeout(timer); try { w.terminate(); } catch (_) { } res(null); };
    w.onmessage = e => {
      const m = e.data;
      if (m.t === 'ready') { clearTimeout(timer); T.poseModel = m.poseModel; T.readyT = performance.now(); w.onmessage = onWorker; w.onerror = () => restartWorker('cpu'); res(w); }
      else if (m.t === 'fail') { clearTimeout(timer); console.warn('worker MediaPipe', m.err); try { w.terminate(); } catch (_) { } res(null); }
    };
    const pm = QS.get('pose') || 'lite';
    w.postMessage({ t: 'init', mp: MP, hand: HAND_OPTS, pose: { lite: POSE_OPTS('lite'), full: POSE_OPTS('full') }, poseModel: pm === 'full' ? 'full' : 'lite', delegate: QS.get('mpdelegate') === 'cpu' || T.forceDelegate === 'cpu' ? 'CPU' : 'GPU' });
  });
}
function onWorker(e) {
  const m = e.data; if (m.t !== 'r') return;
  T.busy = false; T.cost = m.cost; T.nres = (T.nres || 0) + 1; if (m.poseModel) T.poseModel = m.poseModel;
  // détection en échec à chaque image (contexte GPU perdu, pilote capricieux) : on relance le worker sur le processeur
  if (m.err) { T.err = m.err; T.errN = (T.errN || 0) + 1; if (T.errN > 12) restartWorker('cpu'); return; }
  T.errN = 0;
  { const n = performance.now(); if (T.lastRes) T.fps = (T.fps || 10) + (1000 / Math.max(1, n - T.lastRes) - (T.fps || 10)) * .2; T.lastRes = n; S.camFps = T.fps; }
  T.latency = performance.now() - m.ts;
  if (!T.running) return;
  try { processResults(m.hr, m.pr, m.ts); } catch (er) { console.warn(er); }
}
const T = {
  video: null, stream: null, hands: null, pose: null, running: false, lastVT: -1,
  bat: null, left: null, pose0: null, info: '', dynLabel: '',
  // détecteur d'ictus
  y: 0, vy: 0, tPrev: 0, down: false, topY: 0, botY: 0, botT: 0, lastIctus: 0, lastIv: .6, range: .3, ys: [],
  // main gauche
  dyn: null, lstate: 'aucune', fistSince: 0, cutDone: false, cursor: null, zone: null, zoneSince: 0, zoneProgress: 0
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
// baguette : coupure basse plus haute et bêta fort → quasi aucun retard dès que la main bouge
const fbx = new OneEuro(2.6, 3.2), fby = new OneEuro(2.6, 3.2), fdyn = new OneEuro(.8, .3), fcur = new OneEuro(1, .5);

// Préchargement : la détection (MediaPipe + modèles, ~15 Mo) se charge pendant que le joueur regarde la
// carte de départ — au clic sur « Lever la baguette », elle est déjà prête (plus d'attente de 10 à 45 s)
export function preloadTracking() {
  if (!T.workerP) { T.preState = 'loading'; T.workerP = startWorker().then(w => { T.preState = w ? 'ready' : 'fail'; emitPre(); return w; }); emitPre(); }
  return T.workerP;
}
let preCb = null; const emitPre = () => preCb && preCb(T.preState);
export const onPreload = fn => { preCb = fn; };
export async function startCamera() {
  if (S.mode === 'camera') { stopCamera(); return; }
  $('bCam').textContent = L('Ouverture de la caméra…', 'Opening camera…');
  try {
    T.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: MOBILE ? 640 : 960 }, height: { ideal: MOBILE ? 360 : 540 }, frameRate: { ideal: MOBILE ? 30 : 60, min: 20 }, facingMode: 'user' }, audio: false });
  } catch (err) {
    $('bCam').textContent = L('Démarrer la caméra', 'Start camera');
    toast(L('La caméra est bloquée ici. Autorisez-la dans la barre d’adresse, ou ouvrez la version téléchargée ; souris, doigt et clavier fonctionnent partout.', 'The camera is blocked here. Allow it in the address bar, or open the downloaded version; mouse, touch and keyboard work everywhere.'), 7000);
    return;
  }
  T.video = document.createElement('video'); T.video.playsInline = true; T.video.muted = true; T.video.srcObject = T.stream;
  // vidéo présente dans le document (invisible) : le navigateur la décode et rappelle requestVideoFrameCallback
  T.video.setAttribute('aria-hidden', 'true'); T.video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(T.video);
  try { await T.video.play(); } catch (_) { }
  if (T.preState !== 'ready') toast(L('Chargement de la détection des mains et du corps…', 'Loading hand and body tracking…'), 4000);
  T.worker = await preloadTracking();
  if (T.worker) { cameraOn(); loopWorker(); return; }
  try {
    const V = await import(`${MP}/vision_bundle.mjs`);
    const fs = await V.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const make = async (Cls, opts) => { try { return await Cls.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); } catch (_) { return Cls.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); } };
    T.hands = await make(V.HandLandmarker, HAND_OPTS);
    // squelette « full » (plus précis sur coudes et poignets) ; repli « lite » si l'appareil ne suit pas
    T.makePose = m => make(V.PoseLandmarker, POSE_OPTS(m));
    try { const m = QS.get('pose') || 'lite'; T.pose = await T.makePose(m); T.poseModel = m; }
    catch (_) { T.pose = null; }
  } catch (err) {
    stopCamera(); toast(L('La détection des mains n’a pas pu se charger (connexion requise).', 'Hand tracking could not load (internet connection required).'), 6000); return;
  }
  cameraOn(); loop();
}
function cameraOn() {
  S.mode = 'camera'; T.running = true; T.busy = false; $('cam').classList.add('on'); $('bCam').textContent = L('Arrêter la caméra', 'Stop camera');
  fbx.reset(); fby.reset(); fdyn.reset(); T.env = null; T.amp = null; T.frame = null; T.tPrev = 0; T.errN = 0; T.camT = performance.now(); T.lastRes = 0;
  toast(L('Caméra active — reculez à 1,5-2 m, buste et bras visibles. Main DROITE : battez la mesure (l’ampleur donne la nuance). Main GAUCHE ouverte, montée ou baissée lentement = nuance ; index pointé vers un côté = pupitre (centre = Tutti) ; poing fermé = coupure.', 'Camera on — step back 1.5-2 m, chest and arms in view. RIGHT hand: beat time (size = dynamics). LEFT hand open, slowly raised or lowered = dynamics; index pointing to a side = section (centre = Tutti); closed fist = cut-off.'), 9000);
}
// boucle caméra → worker : chaque nouvelle image, si le worker est libre (sinon l'image est sautée).
// Deux déclencheurs : requestVideoFrameCallback (à chaque image) et une pompe de secours à 30 Hz si
// celui-ci se tait ; une image déjà envoyée n'est jamais renvoyée (currentTime).
function loopWorker() {
  if (!T.running) return;
  const v = T.video, rvfc = 'requestVideoFrameCallback' in v;
  const chain = (now, meta) => { if (!T.running || T.video !== v) return; T.rvfcT = performance.now(); tickWorker(meta); v.requestVideoFrameCallback(chain); };
  if (rvfc) v.requestVideoFrameCallback(chain);
  clearInterval(T.pump);
  T.pump = setInterval(() => { if (!T.running) return clearInterval(T.pump); if (!rvfc || performance.now() - (T.rvfcT || 0) > 120) tickWorker(null); }, 33);
}
function tickWorker(meta) {
  const v = T.video; if (!v || !T.worker) return;
  if (!T.busy && v.readyState >= 2 && v.currentTime !== T.lastVT && v.videoWidth) {
    T.lastVT = v.currentTime; T.busy = true; T.busyT = performance.now();
    // instant réel de capture (si le navigateur le donne, et seulement s'il est plausible) : l'ictus est daté au plus juste
    const pn = performance.now(), ct = meta && meta.captureTime, ts = ct > 0 && ct <= pn && pn - ct < 150 ? ct : pn - 20;
    const w = MOBILE || (T.cost || 0) > 80 ? 448 : 640, h = Math.round(w * v.videoHeight / v.videoWidth);   // téléphone ou PC lent : image plus petite, détection plus rapide
    createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' })
      .then(bmp => { if (!T.running || !T.worker) { bmp.close(); T.busy = false; return; } T.worker.postMessage({ t: 'f', bmp, ts }, [bmp]); })
      .catch(() => { T.busy = false; });
  } else if (T.busy && performance.now() - T.busyT > 4000) {   // image sans réponse : abandonnée (jamais de file d'attente)
    T.busy = false;
    // aucun résultat depuis 10 s (worker planté) : relance sur le processeur. Le premier calcul sur la carte
    // graphique peut prendre 1-2 s (compilation) : ce n'est pas une panne.
    if (performance.now() - (T.lastRes || Math.max(T.readyT || 0, T.camT || 0)) > 15000 && (T.restarts || 0) < 1) restartWorker('cpu');
  }
}
export function stopCamera() {
  T.running = false; clearInterval(T.pump);
  if (T.video) { try { T.video.pause(); T.video.srcObject = null; T.video.remove(); } catch (_) { } T.video = null; }
  if (T.worker) { try { T.worker.terminate(); } catch (_) { } T.worker = null; T.workerP = null; T.preState = null; }
  if (T.stream) T.stream.getTracks().forEach(t => t.stop());
  T.stream = null; T.hands = null; T.pose = null; S.mode = 'touch'; $('cam').classList.remove('on'); $('bCam').textContent = L('Démarrer la caméra', 'Start camera');
}
function loop() {
  if (!T.running) return;
  const v = T.video, rvfc = 'requestVideoFrameCallback' in v;
  const tick = () => { if (!T.running || T.video !== v) return; if (v.readyState >= 2 && v.currentTime !== T.lastVT) { T.lastVT = v.currentTime; try { process(performance.now()); } catch (e) { console.warn(e); } } };
  const chain = () => { if (!T.running || T.video !== v) return; T.rvfcT = performance.now(); tick(); v.requestVideoFrameCallback(chain); };
  if (rvfc) v.requestVideoFrameCallback(chain);
  clearInterval(T.pump);
  T.pump = setInterval(() => { if (!T.running) return clearInterval(T.pump); if (!rvfc || performance.now() - (T.rvfcT || 0) > 120) tick(); }, 33);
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

// Le squelette coûte plus cher que les mains : tant que la main droite est vue, il n'est
// recalculé qu'une image sur deux (identité des bras, hauteur du bras gauche) ; s'il
// devient la seule source (main floue), il tourne à chaque image. Si l'appareil peine
// (> 26 ms par image), on bascule seul sur le modèle « lite ».
let poseFrame = 0, lastPose = null, costEma = 16, swapping = false;
function process(nowMs) {
  const v = T.video, t0 = performance.now();
  const hr = T.hands.detectForVideo(v, nowMs);
  const needPose = !T.bat || T.bat.src !== 'main' || !(hr.landmarks && hr.landmarks.length) || (++poseFrame & 1) === 0;
  if (T.pose && needPose) lastPose = T.pose.detectForVideo(v, nowMs);
  processResults(hr, T.pose ? lastPose : null, nowMs);
  costEma += (performance.now() - t0 - costEma) * .05;
  if (costEma > 26 && T.poseModel === 'full' && T.makePose && !swapping) {
    swapping = true;
    T.makePose('lite').then(p => { if (p) { try { T.pose.close(); } catch (_) { } T.pose = p; T.poseModel = 'lite'; costEma = 16; } }).catch(() => { });
  }
}
on('beatmode', () => { T.lastIv = .5; T.lastIctus = 0; });
// Analyse d'une image (séparée de la caméra : testable avec des squelettes simulés)
export function processResults(hr, pr, nowMs) {
  const t = nowMs / 1000;
  const P = pr && pr.landmarks && pr.landmarks[0];
  // épaules / poignets anatomiques (image non miroir : le bras droit de la personne est à gauche de l'image)
  const ls = P && P[11], rs = P && P[12], lw = P && P[15], rw = P && P[16], le = P && P[13], re = P && P[14];
  let body = P && vis(ls) && vis(rs) ? { cx: (ls.x + rs.x) / 2, cy: (ls.y + rs.y) / 2, sw: Math.max(.06, dist(ls, rs)) } : null;
  // le squelette peut « clignoter » d'une image à l'autre : sans repère stable, l'échelle de la battue sautait
  // (largeur d'épaules ↔ valeur par défaut) et créait de faux temps. On garde le dernier repère 2 s, lissé.
  if (body) {
    const F = T.frame; T.frame = F && t - F.t < 2 ? { cx: F.cx + (body.cx - F.cx) * .25, cy: F.cy + (body.cy - F.cy) * .25, sw: F.sw + (body.sw - F.sw) * .08, rs: rs, ls: ls, t } : { ...body, rs, ls, t };
    body = T.frame;
  } else if (T.frame && t - T.frame.t < 2) body = T.frame;
  // rattacher chaque main au poignet le plus proche (sinon : étiquette MediaPipe)
  let right = null, left = null;
  // poignets du squelette utilisés seulement si les épaules sont vues dans cette image (un squelette « fantôme »
  // détecté sur une main seule rattachait la main au mauvais poignet)
  const HL = hr.landmarks || [], wristOK = !!(P && vis(ls) && vis(rs) && (vis(lw) || vis(rw)));
  const dR = lm => vis(rw) ? dist(lm[0], rw) : 9, dL = lm => vis(lw) ? dist(lm[0], lw) : 9;
  const label = i => (hr.handednesses?.[i]?.[0]?.categoryName || hr.handedness?.[i]?.[0]?.categoryName || 'Left') === 'Left';   // image non miroir : « Left » = main droite de la personne
  if (HL.length >= 2 && wristOK) {
    // deux mains : on choisit l'appariement (main ↔ poignet) le plus court au total
    const a = dR(HL[0]) + dL(HL[1]), b = dL(HL[0]) + dR(HL[1]);
    [right, left] = a <= b ? [HL[0], HL[1]] : [HL[1], HL[0]];
  } else if (HL.length >= 2) {
    const r0 = label(0), r1 = label(1);
    if (r0 !== r1) [right, left] = r0 ? [HL[0], HL[1]] : [HL[1], HL[0]];
    else [right, left] = HL[0][0].x < HL[1][0].x ? [HL[0], HL[1]] : [HL[1], HL[0]];   // même étiquette : la plus à gauche de l'image est la droite
  } else if (HL.length === 1) {
    // une seule main et pas de squelette (cadrage serré, peu de lumière) : c'est elle qui bat la mesure, quelle que
    // soit l'étiquette gauche/droite de MediaPipe (avant : main classée « gauche » → aucune battue, attente infinie)
    if (wristOK) { if (dR(HL[0]) < dL(HL[0])) right = HL[0]; else left = HL[0]; } else right = HL[0];
  }
  if (S.swap && !(HL.length === 1 && !wristOK)) [right, left] = [left, right];
  const swap = S.swap;
  const RW = swap ? lw : rw, RE = swap ? le : re, LW = swap ? rw : lw, RS0 = swap ? ls : rs;
  const RS = vis(RS0) ? RS0 : body ? (swap ? body.ls : body.rs) : null;          // épaule droite : dernière connue

  /* --- BATTUE : main droite (pointe index + paume), sinon poignet du squelette prolongé --- */
  let bp = null;
  // point du poignet prolongé dans l'axe de l'avant-bras (robuste au flou de mouvement)
  const armPt = vis(RW) ? (() => { const k = vis(RE) ? .35 : 0; return { x: RW.x + (RW.x - (RE ? RE.x : RW.x)) * k, y: RW.y + (RW.y - (RE ? RE.y : RW.y)) * k }; })() : null;
  if (right) {
    bp = { x: right[8].x * .55 + right[9].x * .45, y: right[8].y * .55 + right[9].y * .45, src: 'main' };
    // mémorise l'écart main ↔ bras pour qu'une perte de la main ne fasse pas sauter la baguette
    if (armPt) { const ox = bp.x - armPt.x, oy = bp.y - armPt.y; T.off = T.off ? { x: T.off.x * .8 + ox * .2, y: T.off.y * .8 + oy * .2 } : { x: ox, y: oy }; }
  } else if (armPt) bp = { x: armPt.x + (T.off ? T.off.x : 0), y: armPt.y + (T.off ? T.off.y : 0), src: 'bras' };
  T.bat = bp;
  if (bp) {
    // repère du corps : centré sur l'épaule droite, unité = largeur d'épaules
    let sx, sy, unit;
    if (body && RS) {
      unit = body.sw;
      // calibration automatique : l'enveloppe de VOS gestes récents occupe l'écran (petits ou grands gestes)
      const u = -(bp.x - RS.x) / unit, v = (bp.y - RS.y) / unit, E = T.env || (T.env = { u0: u - 1, u1: u + 1, v0: v - 1, v1: v + 1 });
      const k = .004; E.u0 = Math.min(u, E.u0 + k); E.u1 = Math.max(u, E.u1 - k); E.v0 = Math.min(v, E.v0 + k); E.v1 = Math.max(v, E.v1 - k);
      const su = Math.max(1.6, E.u1 - E.u0), sv = Math.max(1.4, E.v1 - E.v0);
      sx = .12 + .76 * (u - (E.u0 + E.u1) / 2 + su / 2) / su; sy = .14 + .72 * (v - (E.v0 + E.v1) / 2 + sv / 2) / sv;
    }
    else { unit = .25; sx = 1 - bp.x; sx = (sx - .5) * 1.35 + .5; sy = (bp.y - .5) * 1.35 + .5; }
    const fx = fbx.f(clamp(sx, -.05, 1.05), t), fy = fby.f(clamp(sy, -.05, 1.05), t);
    // prédiction ≈ latence caméra + détection (40 ms) : la baguette à l'écran est là où est votre main
    const PRED = .04, px = fx + clamp(fbx.dx * PRED, -.08, .08), py = fy + clamp(fby.dx * PRED, -.08, .08);
    S.tx = px * innerWidth; S.ty = py * innerHeight; S.bx = S.tx; S.by = S.ty; T.vx = fbx.dx; T.vy2 = fby.dx; T.batT = t;
    S.hist.push({ t, x: px * innerWidth / innerHeight, y: py }); while (S.hist.length && t - S.hist[0].t > 1.4) S.hist.shift();
    detectBeat(bp.y / unit, t, bp.src);
  } else if (t - (T.batT || 0) > Math.max(.2, 2.5 / Math.max(1, T.fps || 30))) { fbx.reset(); fby.reset(); T.down = false; }   // une image manquée ne casse pas le geste en cours

  /* --- NUANCE : hauteur du bras/de la main gauche --- */
  let h = null;
  if (body && vis(LW)) h = (body.cy - LW.y) / body.sw;                       // > 0 au-dessus des épaules
  else if (left) h = (.55 - left[9].y) / .18;
  // bras gauche relâché le long du corps (sans main visible) = inactif : la nuance reste où elle est
  if (h !== null && !left && h < -2.1) h = null;
  // la main gauche ne règle la nuance que si elle est OUVERTE et posée (geste lent, volontaire) : un chef
  // qui bat en miroir des deux mains ne fait plus « pomper » le volume à chaque temps
  const lvy = h !== null && T.hPrev != null ? Math.abs(h - T.hPrev) / Math.max(.016, t - (T.hT || t)) : 0;
  T.hPrev = h; T.hT = t;
  T.lvy = (T.lvy || 0) + (lvy - (T.lvy || 0)) * .3;
  const leftShape = left ? handShape(left) : null;
  const leftDyn = h !== null && leftShape === 'ouverte' && T.lvy < 2.2;
  if (leftDyn) {
    const k = clamp((h + 1.7) / 2.9, 0, 1);                                     // hanche ≈ pp · épaules ≈ mf · au-dessus de la tête ≈ ff
    T.dyn = fdyn.f(k, t);
    S.railDb = lerp(-18, 3, T.dyn); S.railHold = t + .8;
  } else { T.dyn = null; fdyn.reset(); }
  // sinon : l'ampleur de VOTRE battue (en largeurs d'épaules) donne la nuance, comme à la souris
  // (mains immobiles, point d'orgue, levée : la nuance ne retombe plus d'elle-même en pianissimo)
  if (bp && !leftDyn && T.amp != null && S.phase === 'playing' && t - T.lastIctus < 2 * T.lastIv + .4) S.dbTarget = lerp(-16, 3, clamp((T.amp - .3) / 1.3, 0, 1));

  /* --- MAIN GAUCHE : de gauche à droite = choix du pupitre, poing fermé = coupure --- */
  T.lstate = left ? leftShape : (h !== null ? 'bras' : 'aucune');
  if (left && T.lstate !== 'poing') T.openT = t;                                  // dernière fois que la main était ouverte
  const raised = h !== null && h > -1.1;                                           // main au moins à hauteur de poitrine
  if (left && T.lstate === 'poing' && raised && t - (T.openT || -9) < 1.2) {       // la main vient de se fermer
    if (!T.fistSince) T.fistSince = t;
    if (t - T.fistSince > .25 && !T.cutDone) { T.cutDone = true; cutoffCb && cutoffCb(); }
  } else if (!left || T.lstate !== 'poing') { T.fistSince = 0; T.cutDone = false; }
  // 1) choix du pupitre : seulement en POINTANT de l'index (geste volontaire), maintenu 0,45 s
  if (h !== null && left && T.lstate === 'index') {
    let c;
    if (body && vis(LW)) c = ((body.cx - LW.x) / body.sw + 2.4) / 3.2;        // bras tendu à gauche = 0 … main passée à droite du buste = 1
    else c = (1 - left[9].x - .5) * 1.4 + .5;
    T.cursor = fcur.f(clamp(c, 0, 1), t);
    let z = clamp(Math.floor(T.cursor * 5), 0, 4);
    if (T.zone != null && T.cursor > T.zone / 5 - .035 && T.cursor < (T.zone + 1) / 5 + .035) z = T.zone;   // hystérésis
    if (z !== T.zone) { T.zone = z; T.zoneSince = t; }
    const sec = ZONES()[z];
    T.zoneProgress = sec === S.section ? 1 : clamp((t - T.zoneSince) / .45, 0, 1);
    if (T.zoneProgress >= 1 && S.section !== sec) emitSection(sec);
  } else { T.cursor = null; T.zoneProgress = 0; }
  S.batLost = !T.bat;
  T.leftPt = left ? { x: 1 - left[9].x, y: left[9].y } : (P && vis(LW) ? { x: 1 - LW.x, y: LW.y } : null);
  T.pose0 = P; if (T.video) draw(hr.landmarks || [], P, right, left, body);
}
let sectionCb = null, cutoffCb = null;
export const onCameraCutoff = fn => { cutoffCb = fn; };
// cinq zones de gauche à droite : deux pupitres, Tutti au centre, deux pupitres
export const ZONES = () => [SECTIONS[0], SECTIONS[1], 'tutti', SECTIONS[2], SECTIONS[3]];
export const onCameraSection = fn => { sectionCb = fn; };
const emitSection = s => sectionCb && sectionCb(s);

// Ictus : point bas du geste (descente puis remontée), seuils relatifs à l'ampleur récente
function refineBottom(tb) {
  const a = T.ys, i = a.findIndex(p => p.t === tb);
  if (i <= 0 || i >= a.length - 1) return tb;
  const [p0, p1, p2] = [a[i - 1], a[i], a[i + 1]], d = (p0.y - 2 * p1.y + p2.y);
  if (Math.abs(d) < 1e-6) return tb;
  const off = .5 * (p0.y - p2.y) / d;                    // sommet de la parabole, en fraction d'image
  return off > 0 ? p1.t + off * (p2.t - p1.t) : p1.t + off * (p1.t - p0.t);
}
function detectBeat(y, t, src) {
  const dt = t - T.tPrev; T.tPrev = t;
  // (jusqu'à 0,6 s entre deux images : sur un PC lent la détection tourne à 2-4 i/s, les gestes doivent encore compter)
  if (dt <= 0 || dt > .6) { T.y = y; T.vy = 0; T.down = false; T.topY = y; T.src = src; return; }
  // la main devient floue au moment le plus rapide du geste : le suivi passe de la main au poignet (ou
  // l'inverse) ; ce saut de position n'est PAS un mouvement → on ne calcule pas de vitesse à travers lui
  if (src !== T.src) { T.src = src; T.y = y; if (T.down) { T.botY = Math.max(T.botY, y); } return; }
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
    if (T.vy < -vOn * .28) {                                                     // rebond : on a passé le point bas
      T.down = false;
      const cool = Math.max(.14, .3 * T.lastIv);
      if (T.botY - T.topY > minDrop && T.botT - T.lastIctus > cool) {
        if (T.lastIctus) T.lastIv = clamp(T.botT - T.lastIctus, .15, 2.5);
        const tb = refineBottom(T.botT), drop = T.botY - T.topY;
        T.amp = T.amp == null ? drop : T.amp + (drop - T.amp) * .5;                   // ampleur du geste (largeurs d'épaules)
        T.lastIctus = tb; ictus(tb);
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
  // bandeau des 5 zones (main gauche)
  const zs = ZONES(); c.font = '600 9px Jost,sans-serif'; c.textAlign = 'center';
  zs.forEach((z, i) => { const x0 = 18 + i * (W - 24) / 5, w = (W - 24) / 5 - 2, on = S.section === z, cur = T.zone === i && T.cursor != null; c.fillStyle = on ? 'rgba(127,209,140,.55)' : cur ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.35)'; c.fillRect(x0, 4, w, 16); if (cur && !on) { c.fillStyle = 'rgba(127,209,140,.7)'; c.fillRect(x0, 18, w * T.zoneProgress, 2); } c.fillStyle = '#fff'; c.fillText((SEC_NAME[z] || z).slice(0, 9), x0 + w / 2, 15); });
  if (T.cursor != null) { c.fillStyle = '#7fd18c'; c.beginPath(); c.arc(18 + T.cursor * (W - 24), 24, 4, 0, 7); c.fill(); }
  c.textAlign = 'left'; c.font = '600 11px Jost,sans-serif';
  const lbl = { poing: L('poing : COUPURE', 'fist: CUT-OFF'), ouverte: L('nuance + pupitre', 'dynamics + section'), mi: L('nuance + pupitre', 'dynamics + section'), index: L('nuance + pupitre', 'dynamics + section'), bras: L('bras gauche', 'left arm'), aucune: L('main gauche absente', 'no left hand') }[T.lstate];
  c.fillText(L('G : ', 'L: ') + lbl, 20, H - 8);
  c.textAlign = 'right'; c.fillText(L('D : ', 'R: ') + (T.bat ? L('battue (', 'beat (') + (T.bat.src === 'main' ? L('main', 'hand') : L('bras', 'arm')) + ')' : L('main droite absente', 'no right hand')), W - 6, H - 8); c.textAlign = 'left';
  if (!body && T.pose) { c.fillStyle = 'rgba(255,200,120,.9)'; c.fillText(L('Reculez : buste et bras dans le cadre', 'Step back: chest and arms in frame'), 20, 40); }
}

/* Bandeau à l'écran (au-dessus des pupitres) : zone visée par la main gauche + nuance */
export function drawCameraHUD(g, W, H) {
  if (S.mode !== 'camera') return;
  const ui = document.getElementById('ui'), base = ui && !document.body.classList.contains('m-salle') ? ui.offsetHeight : 0;
  const zs = ZONES(), bw = Math.min(560, W * .7), x0 = (W - bw) / 2, y0 = H - base - 54, zw = bw / 5;
  g.save(); g.font = '600 12px Jost,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  zs.forEach((z, i) => {
    const on = S.section === z, cur = T.zone === i && T.cursor != null;
    g.fillStyle = on ? 'rgba(63,163,106,.75)' : cur ? 'rgba(255,240,210,.22)' : 'rgba(20,6,10,.55)';
    g.beginPath(); g.roundRect(x0 + i * zw + 2, y0, zw - 4, 26, 8); g.fill();
    if (cur && !on) { g.fillStyle = 'rgba(127,209,140,.9)'; g.fillRect(x0 + i * zw + 8, y0 + 22, (zw - 16) * T.zoneProgress, 3); }
    g.fillStyle = '#fbf1de'; g.fillText(z === 'tutti' ? 'Tutti' : SEC_NAME[z], x0 + i * zw + zw / 2, y0 + 13);
  });
  if (T.cursor != null) { g.fillStyle = '#7fd18c'; g.shadowColor = '#7fd18c'; g.shadowBlur = 10; g.beginPath(); g.arc(x0 + T.cursor * bw, y0 - 8, 6, 0, 7); g.fill(); g.shadowBlur = 0; }
  if (T.lstate === 'poing') { g.fillStyle = '#ffb4a8'; g.font = "italic 700 22px 'Cormorant Garamond',serif"; g.fillText(L('Coupure', 'Cut-off'), W / 2, y0 - 28); }
  g.restore();
}
