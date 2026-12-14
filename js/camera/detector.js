/* =====================================================================
   CAMÉRA · DÉTECTEUR (MediaPipe Hands + Pose)
   - Tourne dans un worker (fil séparé) : le dessin de la salle n'est jamais bloqué.
   - Mains et squelette sont deux tâches indépendantes ; le squelette n'est calculé
     qu'une image sur 2 à 4 (le repère du corps bouge peu).
   - Recadrage « zoom » : quand vous êtes loin (épaules étroites dans l'image), les mains
     sont cherchées dans un cadre autour du buste découpé dans l'image en pleine
     définition → mains 1,5 à 2 fois plus grandes pour le détecteur, beaucoup plus
     fiables à 1,5-2,5 m. Sans buste vu, ou si le cadre ne trouve plus rien : image entière.
   - Préchauffage : une image noire passe dans les deux réseaux dès le chargement (la
     compilation des programmes graphiques ne retarde plus le premier geste).
   - Santé : une image sans réponse est abandonnée (jamais de file d'attente) ; worker
     muet ou en échec → relancé une fois sur le processeur, puis repli dans la page.
   ===================================================================== */
const QS = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
export const MP = QS.get('mpbase') || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = QS.get('mpmodels');            // (tests hors ligne : dossier local des modèles)
const HAND_URL = MODELS ? MODELS + '/hand.task' : 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE_URL = MODELS ? MODELS + '/pose_lite.task' : 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
export const HAND_OPTS = { baseOptions: { modelAssetPath: HAND_URL }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .45, minHandPresenceConfidence: .45, minTrackingConfidence: .45 };
export const POSE_OPTS = { baseOptions: { modelAssetPath: POSE_URL }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 };

// Code commun au worker et au repli dans la page : crée les deux tâches, préchauffe, détecte.
// (texte autonome : il est injecté tel quel dans le worker)
const ENGINE = `
function mpEngine(V, FILESET, cfg) {
  var hands = null, pose = null, lastH = 0, lastP = 0;
  function make(Cls, o) {
    var w = function (d) { return Object.assign({}, o, { baseOptions: Object.assign({}, o.baseOptions, { delegate: d }) }); };
    if (cfg.delegate !== 'CPU') return Cls.createFromOptions(FILESET, w('GPU')).catch(function () { return Cls.createFromOptions(FILESET, w('CPU')); });
    return Cls.createFromOptions(FILESET, w('CPU'));
  }
  function blank() {
    try { var c = new OffscreenCanvas(64, 64); c.getContext('2d').fillRect(0, 0, 64, 64); return c; } catch (e) { return null; }
  }
  return {
    init: function () {
      return make(V.HandLandmarker, cfg.hand).then(function (h) { hands = h; return make(V.PoseLandmarker, cfg.pose).then(function (p) { pose = p; }, function () { pose = null; }); })
        .then(function () {
          // préchauffage : compile les programmes graphiques avant la première vraie image
          var b = blank(); if (b) { try { hands.detectForVideo(b, 1); lastH = 1; } catch (e) { } try { pose && pose.detectForVideo(b, 1); lastP = 1; } catch (e) { } }
          return { pose: !!pose };
        });
    },
    detect: function (m) {
      var out = { ts: m.ts, hands: null, pose: null, tH: 0, tP: 0 }, t0 = performance.now();
      var ts = Math.max(m.ts, lastH + 1); lastH = ts;
      var hr = hands.detectForVideo(m.hb, ts);
      out.hands = { landmarks: hr.landmarks || [], handednesses: hr.handednesses || hr.handedness || [] };
      out.tH = performance.now() - t0;
      if (m.pb && pose) {
        var t1 = performance.now(), tp = Math.max(m.ts, lastP + 1); lastP = tp;
        var pr = pose.detectForVideo(m.pb, tp); out.pose = pr.landmarks && pr.landmarks[0] ? pr.landmarks[0] : [];
        out.tP = performance.now() - t1;
      }
      return out;
    },
    close: function () { try { hands && hands.close(); } catch (e) { } try { pose && pose.close(); } catch (e) { } }
  };
}`;
const WORKER_SRC = `
var exports = {}, module = { exports: exports };
(function () {
${ENGINE}
var E = null;
self.onmessage = function (e) {
  var m = e.data;
  if (m.t === 'init') {
    fetch(m.mp + '/vision_bundle.cjs').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (src) {
      // chargé depuis un blob JavaScript : indépendant du type MIME servi par le CDN
      importScripts(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      var V = module.exports && module.exports.FilesetResolver ? module.exports : exports;
      return V.FilesetResolver.forVisionTasks(m.mp + '/wasm').then(function (fs) { E = mpEngine(V, fs, m); return E.init(); });
    }).then(function (info) { postMessage({ t: 'ready', pose: info.pose }); }, function (er) { postMessage({ t: 'fail', err: String(er && er.message || er) }); });
    return;
  }
  if (m.t === 'f') {
    var res;
    try { res = E.detect(m); res.t = 'r'; res.id = m.id; } catch (er) { res = { t: 'r', id: m.id, ts: m.ts, err: String(er && er.message || er) }; }
    try { m.hb.close(); } catch (x) { } try { m.pb && m.pb.close(); } catch (x) { }
    postMessage(res);
  }
  if (m.t === 'close') { E && E.close(); close(); }
};
})();`;

/* ---------- Un détecteur = { kind, ready, send(frame) → Promise<résultat>, close() } ---------- */
function workerDetector(delegate) {
  let w; try { w = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }))); } catch (_) { return null; }
  const pending = new Map(); let id = 0, dead = false;
  const D = {
    kind: 'worker', delegate, pose: false,
    ready: new Promise(res => {
      const timer = setTimeout(() => { fail('délai'); }, 60000);
      const fail = err => { clearTimeout(timer); dead = true; try { w.terminate(); } catch (_) { } console.warn('MediaPipe (worker)', err); res(false); };
      w.onerror = e => fail(e && e.message || 'erreur');
      w.onmessage = e => {
        const m = e.data;
        if (m.t === 'ready') { clearTimeout(timer); D.pose = m.pose; w.onmessage = onMsg; w.onerror = () => { dead = true; pending.forEach(p => p(null)); pending.clear(); }; res(true); }
        else if (m.t === 'fail') fail(m.err);
      };
      w.postMessage({ t: 'init', mp: MP_BASE(), hand: HAND_OPTS, pose: POSE_OPTS, delegate });
    }),
    send(f) {
      if (dead) return Promise.resolve(null);
      return new Promise(res => {
        const k = ++id; pending.set(k, res);
        const tr = [f.hb]; if (f.pb) tr.push(f.pb);
        try { w.postMessage({ t: 'f', id: k, ts: f.ts, hb: f.hb, pb: f.pb }, tr); } catch (_) { pending.delete(k); res(null); }
      });
    },
    drop() { pending.forEach(p => p(null)); pending.clear(); },
    get dead() { return dead; },
    close() { dead = true; D.drop(); try { w.postMessage({ t: 'close' }); } catch (_) { } setTimeout(() => { try { w.terminate(); } catch (_) { } }, 50); }
  };
  function onMsg(e) { const m = e.data; if (m.t !== 'r') return; const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m); } }
  return D;
}
// Repli : même moteur, dans la page (navigateurs sans WebGL dans les workers)
function pageDetector() {
  let E = null, dead = false;
  const D = {
    kind: 'page', delegate: 'GPU', pose: false,
    ready: (async () => {
      try {
        const V = await import(/* @vite-ignore */ `${MP_BASE()}/vision_bundle.mjs`);
        const fs = await V.FilesetResolver.forVisionTasks(`${MP_BASE()}/wasm`);
        const mk = new Function('return ' + ENGINE + ';')();
        E = mk(V, fs, { hand: HAND_OPTS, pose: POSE_OPTS, delegate: 'GPU' });
        const info = await E.init(); D.pose = info.pose; return true;
      } catch (er) { console.warn('MediaPipe (page)', er); dead = true; return false; }
    })(),
    send(f) {
      if (dead || !E) return Promise.resolve(null);
      try { const r = E.detect(f); return Promise.resolve(r); }
      catch (er) { return Promise.resolve({ ts: f.ts, err: String(er && er.message || er) }); }
      finally { try { f.hb.close(); } catch (_) { } try { f.pb && f.pb.close(); } catch (_) { } }
    },
    drop() { },
    get dead() { return dead; },
    close() { dead = true; E && E.close(); }
  };
  return D;
}
const MP_BASE = () => MP;

/* ---------- Chargement (préchargé pendant le menu) ---------- */
const DS = { p: null, state: null, cb: null, cpu: QS.get('mpdelegate') === 'cpu' };
export const detectorState = () => DS.state;
export const onDetectorState = fn => { DS.cb = fn; };
const setState = s => { DS.state = s; DS.cb && DS.cb(s); };
export function loadDetector() {
  if (DS.p) return DS.p;
  setState('loading');
  DS.p = (async () => {
    let d = workerDetector(DS.cpu ? 'CPU' : 'GPU');
    if (d && !(await d.ready)) d = null;
    if (!d && !DS.cpu) { d = workerDetector('CPU'); if (d && !(await d.ready)) d = null; }
    if (!d) { d = pageDetector(); if (!(await d.ready)) d = null; }
    setState(d ? 'ready' : 'fail');
    return d;
  })();
  return DS.p;
}
// détecteur en panne (worker muet) : on oublie l'instance, le prochain chargement repart sur le processeur
export function resetDetector(toCPU) {
  if (DS.p) DS.p.then(d => d && d.close());
  DS.p = null; if (toCPU) DS.cpu = true; DS.state = null;
}
