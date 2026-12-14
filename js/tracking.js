/* =====================================================================
   WEBCAM — contrôleur (réécrit en V27)
   caméra → images → détecteur (worker MediaPipe) → lecture du corps → orchestre

   js/camera/detector.js  MediaPipe dans un worker, préchauffé, relancé s'il se tait
   js/camera/body.js      quelle main bat, repère du corps, forme de la main gauche (pur)
   js/camera/beat.js      temps = point bas du geste, indépendant de la cadence (pur)
   js/camera/link.js      liaison au jeu : ictus, nuance, pupitre, coupure, état en clair
   js/camera/overlay.js   aperçu (jauge de battue, ligne d'état) et bandeau à l'écran

   Ce fichier : ouverture de la caméra (messages clairs selon l'erreur), boucle d'images
   (une seule image « en vol », jamais de file d'attente), cadre de recherche des mains
   autour du buste quand vous êtes loin, cadence du squelette, santé du détecteur.
   API inchangée pour le reste du jeu (TRACK, startCamera, stopCamera, preloadTracking…).
   ===================================================================== */
import { $, S, toast } from './core.js';
import { L } from './i18n.js';
import { MOBILE } from './device.js';
import { loadDetector, resetDetector, detectorState, onDetectorState } from './camera/detector.js';
import { BodyReader } from './camera/body.js';
import { C, feed, resetLink, ZONES, onCameraSection, onCameraCutoff, camStatus, BEAT } from './camera/link.js';
import { drawPreview, drawCameraHUD } from './camera/overlay.js';

export { ZONES, onCameraSection, onCameraCutoff, drawCameraHUD, camStatus };
const QS = new URLSearchParams(location.search);
const ZOOM = QS.get('zoom') !== '0';            // ?zoom=0 : toujours l'image entière (pour comparer)
const reader = new BodyReader();

const T = {
  running: false, opening: false, starting: false, video: null, stream: null, det: null,
  busy: false, busyT: 0, lastVT: -1, nres: 0, fps: 0, cost: 0, latency: 0, camT: 0, lastRes: 0, errN: 0, restarts: 0,
  frameN: 0, poseAge: 9, stats: { f: 0, h: 0, z: 0, p: 0 }, roi: null, roiA: null, roiMissT: 0, roiOffUntil: 0, pose0: null, aspect: 16 / 9, hands: []
};
// champs lus ailleurs (interface, chef animé, répétition, diagnostic, tests)
Object.defineProperties(T, {
  bat: { get: () => C.bat }, batT: { get: () => C.batT }, vx: { get: () => C.vx }, vy2: { get: () => C.vy2 },
  leftPt: { get: () => C.leftPt }, dyn: { get: () => C.dyn }, lstate: { get: () => C.lstate },
  cursor: { get: () => C.cursor }, zone: { get: () => C.zone }, zoneProgress: { get: () => C.zoneProgress },
  cutDone: { get: () => !!C.cutDone }, worker: { get: () => !!(T.det && T.det.kind === 'worker') }, preState: { get: () => detectorState() },
  lastIctus: { get: () => BEAT.lastIctus }, amp: { get: () => BEAT.amp }, status: { get: () => camStatus(T) }
});
export const TRACK = T;

/* ---------- préchargement (pendant le menu) ---------- */
export const preloadTracking = () => loadDetector();
export const onPreload = fn => onDetectorState(fn);

/* ---------- ouverture / fermeture ---------- */
const setBtn = s => { const b = $('bCam'); if (b) b.textContent = s; };
async function openStream() {
  const want = { width: { ideal: MOBILE ? 640 : 960 }, height: { ideal: MOBILE ? 360 : 540 }, frameRate: { ideal: 30 }, facingMode: 'user' };
  try { return await navigator.mediaDevices.getUserMedia({ video: want, audio: false }); }
  catch (e) {
    // contraintes refusées par la caméra : on reprend sans exigence
    if (e && (e.name === 'OverconstrainedError' || e.name === 'ConstraintNotSatisfiedError')) return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    throw e;
  }
}
export async function startCamera() {
  if (T.running || T.opening) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(L('Ce navigateur ne donne pas accès à la caméra (page non sécurisée ?). Souris, doigt et touche J marchent.', 'This browser gives no camera access (insecure page?). Mouse, touch and the J key work.'), 7000, 2); return; }
  T.opening = true; setBtn(L('Ouverture de la caméra…', 'Opening camera…'));
  loadDetector();                                                  // en parallèle de l'autorisation
  try { T.stream = await openStream(); }
  catch (e) {
    T.opening = false; setBtn(L('Démarrer la caméra', 'Start camera'));
    const n = e && e.name;
    toast(n === 'NotFoundError' || n === 'DevicesNotFoundError' ? L('Aucune caméra trouvée. Branchez-en une, ou dirigez à la souris, au doigt ou avec la touche J.', 'No camera found. Plug one in, or conduct with the mouse, touch or the J key.')
      : n === 'NotReadableError' || n === 'TrackStartError' ? L('La caméra est déjà utilisée par une autre application (visio ?). Fermez-la puis réessayez.', 'The camera is used by another app (video call?). Close it and try again.')
      : L('La caméra est bloquée. Autorisez-la dans la barre d’adresse (icône caméra), puis réessayez ; souris, doigt et clavier marchent partout.', 'The camera is blocked. Allow it in the address bar (camera icon), then try again; mouse, touch and keyboard work everywhere.'), 8000, 2);
    return;
  }
  T.opening = false;
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = T.stream;
  // vidéo présente dans le document (invisible) : le navigateur la décode et rappelle requestVideoFrameCallback
  v.setAttribute('aria-hidden', 'true'); v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(v); T.video = v;
  try { await v.play(); } catch (_) { }
  T.stream.getVideoTracks().forEach(tr => { tr.onended = () => { if (T.running) { stopCamera(); toast(L('La caméra s’est arrêtée (débranchée ou retirée). Souris et touche J restent disponibles.', 'The camera stopped (unplugged or revoked). Mouse and the J key still work.'), 7000, 2); } }; });
  reader.reset(); resetLink();
  Object.assign(T, { running: true, busy: false, nres: 0, fps: 0, errN: 0, restarts: 0, lastRes: 0, camT: performance.now(), roi: null, roiA: null, roiOffUntil: 0, roiBack: 1500, offFound: false, pose0: null, frameN: 0, stats: { f: 0, h: 0, z: 0, p: 0 } });
  S.mode = 'camera'; const box = $('cam'); if (box) box.classList.add('on'); setBtn(L('Arrêter la caméra', 'Stop camera'));
  startPump();
  toast(L('Caméra active — reculez à 1,5-2 m, buste et bras visibles. Main DROITE : battez la mesure (l’ampleur donne la nuance). Main GAUCHE ouverte, montée ou baissée lentement = nuance ; index pointé vers un côté = pupitre (centre = Tutti) ; poing fermé levé = coupure.', 'Camera on — step back 1.5-2 m, chest and arms in view. RIGHT hand: beat time (size = dynamics). LEFT hand open, slowly raised or lowered = dynamics; index pointing to a side = section (centre = Tutti); raised closed fist = cut-off.'), 9000);
  const d = await loadDetector();
  if (!T.running) return;
  if (!d) { stopCamera(); toast(L('La détection des mains n’a pas pu se charger (connexion requise). Souris, doigt et touche J marchent.', 'Hand tracking could not load (connection required). Mouse, touch and the J key work.'), 8000, 2); return; }
  T.det = d; T.camT = performance.now(); T.lastRes = 0;
}
export function stopCamera() {
  T.running = false; T.opening = false; clearInterval(T.pumpI); T.busy = false;
  if (T.video) { try { T.video.pause(); T.video.srcObject = null; T.video.remove(); } catch (_) { } T.video = null; }
  if (T.stream) { T.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); T.stream = null; }
  T.det = null;               // (le détecteur reste chargé : un nouveau départ est immédiat)
  reader.reset(); resetLink();
  S.mode = 'touch'; S.batLost = false; const box = $('cam'); if (box) box.classList.remove('on'); setBtn(L('Démarrer la caméra', 'Start camera'));
}

/* ---------- boucle d'images ----------
   Déclenchée à chaque nouvelle image de la caméra (requestVideoFrameCallback), avec une
   pompe de secours à 30 Hz si ce rappel se tait (onglet, pilote). Une image déjà vue n'est
   jamais renvoyée ; si le détecteur est occupé, l'image est sautée. */
function startPump() {
  const v = T.video, rvfc = 'requestVideoFrameCallback' in v;
  const chain = (_, meta) => { if (!T.running || T.video !== v) return; T.rvfcT = performance.now(); tick(meta); v.requestVideoFrameCallback(chain); };
  if (rvfc) v.requestVideoFrameCallback(chain);
  clearInterval(T.pumpI);
  T.pumpI = setInterval(() => { if (!T.running) return clearInterval(T.pumpI); if (!rvfc || performance.now() - (T.rvfcT || 0) > 120) tick(null); }, 33);
}
function tick(meta) {
  const v = T.video; if (!v || v.readyState < 2 || !v.videoWidth) return;
  const pn = performance.now();
  if (T.busy) {
    // image sans réponse depuis 2,5 s : abandonnée ; détecteur muet trop longtemps : relancé sur le processeur
    if (pn - T.busyT > 2500) { T.busy = false; T.det && T.det.drop(); }
    const quiet = pn - (T.lastRes || T.camT);
    if (quiet > (T.nres ? 8000 : 20000)) recover(L('La détection ne répondait plus : relance sur le processeur…', 'Tracking stopped responding: restarting on the CPU…'));
    return;
  }
  // détecteur qui ne rend plus rien (worker mort sans erreur) : même relance
  if (T.det && pn - (T.lastRes || T.camT) > (T.nres ? 8000 : 20000)) { recover(L('La détection ne répondait plus : relance sur le processeur…', 'Tracking stopped responding: restarting on the CPU…')); return; }
  if (v.currentTime === T.lastVT) return;
  T.lastVT = v.currentTime; T.aspect = v.videoWidth / v.videoHeight;
  if (!T.det) { drawPreview(T, [], T.pose0, null); return; }            // détecteur en chargement : vous vous voyez déjà
  // instant réel de capture (si le navigateur le donne et qu'il est plausible) : le temps est daté au plus juste
  const ct = meta && meta.captureTime, ts = ct > 0 && ct <= pn && pn - ct < 150 ? ct : pn - 20;
  send(v, ts);
}
function send(v, ts) {
  const vw = v.videoWidth, vh = v.videoHeight, roi = chooseROI(vw, vh);
  // squelette : une image sur 3 (4 si le détecteur peine), à chaque image si la baguette n'est vue que par lui
  T.frameN++;
  const every = !reader.frame || !C.bat ? 2 : C.bat.src === 'bras' ? 1 : T.cost > 60 ? 4 : 3;
  const poseNow = T.poseAge >= every;
  const slow = MOBILE || T.cost > 70, hw = roi ? (slow ? 384 : 512) : (slow ? 448 : 640);
  T.busy = true; T.busyT = performance.now();
  const opt = (w, h) => ({ resizeWidth: w, resizeHeight: Math.max(16, Math.round(h)), resizeQuality: 'low' });
  const hbP = roi ? createImageBitmap(v, roi.sx, roi.sy, roi.sw, roi.sh, opt(hw, hw * roi.sh / roi.sw)) : createImageBitmap(v, opt(hw, hw * vh / vw));
  const pbP = poseNow ? createImageBitmap(v, opt(320, 320 * vh / vw)) : Promise.resolve(null);
  const det = T.det, roiN = T.roi;
  Promise.all([hbP, pbP]).then(([hb, pb]) => {
    if (!T.running || T.det !== det) { hb.close(); pb && pb.close(); T.busy = false; return; }
    T.poseAge = pb ? 1 : T.poseAge + 1;
    return det.send({ ts, hb, pb }).then(r => onResult(r, roiN, ts));
  }).catch(e => { T.busy = false; console.warn('caméra', e); });
}
function onResult(r, roi, ts) {
  T.busy = false;
  if (!r || !T.running) return;
  if (r.err) { T.err = r.err; if (++T.errN > 10) recover(L('La détection échouait : relance sur le processeur…', 'Tracking was failing: restarting on the CPU…')); return; }
  T.errN = 0; T.nres++;
  const n = performance.now();
  if (T.lastRes) T.fps = T.fps ? T.fps + (1000 / Math.max(1, n - T.lastRes) - T.fps) * .2 : 1000 / Math.max(1, n - T.lastRes);
  T.lastRes = n; S.camFps = T.fps; T.latency = n - ts;
  T.cost = T.cost ? T.cost + ((r.tH || 0) + (r.tP || 0) - T.cost) * .1 : (r.tH || 0) + (r.tP || 0);
  // mains : du cadre de recherche à l'image entière
  const hd = r.hands || { landmarks: [], handednesses: [] };
  const hands = (hd.landmarks || []).map((lm, i) => ({
    lm: roi ? lm.map(p => ({ x: roi.x + p.x * roi.w, y: roi.y + p.y * roi.h, z: p.z })) : lm,
    label: (hd.handednesses[i] && hd.handednesses[i][0] && hd.handednesses[i][0].categoryName) || 'Left'
  }));
  // cadre de recherche qui ne trouve plus rien : image entière pendant 1,5 s
  // (si l'image entière trouve des mains là où le cadre n'en trouvait pas, le cadre attend de plus en plus longtemps : 1,5 → 30 s)
  if (roi) { if (hands.length) { T.roiMissT = 0; T.roiBack = Math.max(1500, (T.roiBack || 1500) * .95); } else if (!T.roiMissT) T.roiMissT = n; else if (n - T.roiMissT > Math.max(800, 4000 / Math.max(1, T.fps || 5))) { T.roiBack = T.offFound ? Math.min(30000, (T.roiBack || 1500) * 2) : 1500; T.offFound = false; T.roiOffUntil = n + T.roiBack; T.roiMissT = 0; } }
  else if (hands.length && n < T.roiOffUntil) T.offFound = true;
  let pose = null;
  if (r.pose) { pose = r.pose.length ? r.pose : null; T.pose0 = pose; }
  const st = T.stats; st.f++; if (hands.length) st.h++; if (roi) st.z++; if (pose) st.p++;
  process(hands, pose, ts);
}
function process(hands, pose, tMs) {
  const F = reader.read(hands, pose, tMs / 1000, T.aspect, S.swap);
  T.hands = hands; T.F = F;
  feed(F);
  drawPreview(T, hands.map(h => h.lm), T.pose0, F);
}
// relance : worker muet ou en échec → nouveau détecteur sur le processeur (deux fois au plus)
async function recover(msg) {
  if (T.recovering || !T.running) return;
  if (T.restarts >= 2) { stopCamera(); toast(L('La détection des mains s’est arrêtée. Souris, doigt et touche J restent disponibles.', 'Hand tracking stopped. Mouse, touch and the J key still work.'), 7000, 2); return; }
  T.recovering = true; T.restarts++; T.busy = false; T.det = null;
  toast(msg, 4000, 1);
  resetDetector(true);
  const d = await loadDetector();
  T.recovering = false;
  if (!T.running) return;
  if (!d) { stopCamera(); toast(L('La détection des mains s’est arrêtée. Souris, doigt et touche J restent disponibles.', 'Hand tracking stopped. Mouse, touch and the J key still work.'), 7000, 2); return; }
  T.det = d; T.lastRes = performance.now(); T.nres = T.nres || 0;
}

/* ---------- cadre de recherche des mains (« zoom ») ----------
   Quand le buste occupe moins des 3/4 de l'image, les mains sont cherchées dans un cadre
   autour du buste (et des mains déjà suivies), découpé dans l'image en pleine définition.
   Le cadre ne bouge que s'il doit vraiment bouger (le suivi d'une image à l'autre reste stable). */
function chooseROI(vw, vh) {
  const b = reader.frame, now = performance.now(), asp = vw / vh;
  if (!ZOOM || !b || !b.head || now < T.roiOffUntil) { T.roi = null; T.roiA = null; return null; }        // (repère du corps gardé 2 s par BodyReader)
  let x0 = b.cx - 2.3 * b.sw, x1 = b.cx + 2.3 * b.sw, y0 = b.cy - 1.9 * b.sw, y1 = b.cy + 2 * b.sw;
  const inc = (p, m) => { if (!p) return; x0 = Math.min(x0, p.x - m); x1 = Math.max(x1, p.x + m); y0 = Math.min(y0, p.y - m); y1 = Math.max(y1, p.y + m); };
  if (C.F && now / 1000 - C.F.t < .5) { inc(C.F.right && C.F.right.c, .7 * b.sw); inc(C.F.left && C.F.left.c, .7 * b.sw); }
  let w = x1 - x0, h = y1 - y0;
  if (w > .74 * asp || h > .8) { T.roi = null; T.roiA = null; return null; }     // vous êtes près : l'image entière suffit
  // proportions de l'image (le détecteur travaille sur un carré) et bornes de l'image
  if (w / h < asp * .75) { const c = (x0 + x1) / 2; w = h * asp * .75; x0 = c - w / 2; }
  x0 = Math.max(0, Math.min(asp - w, x0)); y0 = Math.max(0, Math.min(1 - h, y0));
  const P = T.roiA;
  if (P && Math.abs(P.x0 - x0) < .12 * w && Math.abs(P.y0 - y0) < .12 * h && Math.abs(P.w - w) < .15 * w && Math.abs(P.h - h) < .15 * h) ({ x0, y0, w, h } = P);
  else T.roiA = { x0, y0, w, h };
  T.roi = { x: x0 / asp, y: y0, w: w / asp, h };
  return { sx: Math.round(T.roi.x * vw), sy: Math.round(y0 * vh), sw: Math.max(32, Math.round(T.roi.w * vw)), sh: Math.max(32, Math.round(h * vh)) };
}

/* ---------- entrée de test : résultats MediaPipe simulés (coordonnées de l'image) ---------- */
export function processResults(hr, pr, nowMs) {
  const hands = (hr.landmarks || []).map((lm, i) => ({ lm, label: hr.handednesses?.[i]?.[0]?.categoryName || hr.handedness?.[i]?.[0]?.categoryName || 'Left' }));
  const pose = pr && pr.landmarks && pr.landmarks[0] || null;
  if (pose) T.pose0 = pose;
  if (!T.video) T.aspect = 1;
  T.nres = T.nres || 1;
  process(hands, pose, nowMs);
}
