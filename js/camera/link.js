/* =====================================================================
   CAMÉRA · LIAISON AVEC L'ORCHESTRE
   Une image lue (BodyReader) → actions de jeu :
   - BAGUETTE (main droite) : position à l'écran (calibrée sur l'ampleur de VOS gestes),
     temps (BeatDetector → ictus daté au point bas réel), nuance par l'ampleur du geste ;
   - MAIN GAUCHE ouverte et posée : nuance par la hauteur ; index pointé tenu 0,45 s :
     pupitre ; poing LEVÉ juste après une main ouverte, tenu 0,25 s : coupure ;
   - main droite perdue en plein concert : l'orchestre continue (4 s au plus) au lieu de
     partir en point d'orgue ; au-delà il s'arrête doucement ;
   - ÉTAT pour le joueur : ce qui manque (caméra, détecteur, personne, main, lumière,
     lenteur) et ce qu'il faut faire, affiché en continu dans l'aperçu et en bulle.
   ===================================================================== */
import { S, SECTIONS, clamp, lerp, emit, on } from '../core.js';
import { ictus } from '../audio.js';
import { L } from '../i18n.js';
import { BeatDetector } from './beat.js';

/* ---------- Filtre One-Euro (Casiez et al.) : lisse à l'arrêt, sans retard en mouvement ---------- */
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
const fbx = new OneEuro(2.6, 3.2), fby = new OneEuro(2.6, 3.2), fdyn = new OneEuro(.8, .3), fcur = new OneEuro(1, .5);

export const BEAT = new BeatDetector();
on('beatmode', () => { BEAT.ivs.length = 0; });          // battue par temps ↔ à la mesure : l'écart habituel change
// état partagé (lu par l'interface, l'animation du chef, la répétition et les tests)
export const C = {
  bat: null, batT: 0, vx: 0, vy2: 0, leftPt: null, dyn: null, lstate: 'aucune', cursor: null, zone: null, zoneProgress: 0,
  seenT: 0, bodyT: 0, lostT: 0, beats: 0, lastBeatT: 0, amp: null, light: null, F: null
};
// cinq zones de gauche à droite : deux pupitres, Tutti au centre, deux pupitres
export const ZONES = () => [SECTIONS[0], SECTIONS[1], 'tutti', SECTIONS[2], SECTIONS[3]];
let sectionCb = null, cutoffCb = null;
export const onCameraSection = fn => { sectionCb = fn; };
export const onCameraCutoff = fn => { cutoffCb = fn; };

export function resetLink() {
  fbx.reset(); fby.reset(); fdyn.reset(); fcur.reset(); BEAT.reset(); BEAT.drops.length = 0; BEAT.ivs.length = 0;
  Object.assign(C, { bat: null, batT: 0, leftPt: null, dyn: null, lstate: 'aucune', cursor: null, zone: null, zoneProgress: 0, seenT: 0, bodyT: 0, lostT: 0, env: null, openT: 0, fistSince: 0, cutDone: false, hPrev: null, lvy: 0 });
  S.batLost = false;
}

/* ---------- une image lue → jeu ---------- */
export function feed(F) {
  const t = F.t; C.F = F;
  if (F.body || F.right || F.left) C.seenT = t;
  if (F.body && F.body.live) C.bodyT = t;
  BEAT.sens = S.sens || 1;
  const bp = F.baton;
  C.bat = bp;
  /* --- BAGUETTE --- */
  if (bp) {
    const unit = F.unit, b = F.body, RS = b ? (S.swap ? b.ls : b.rs) : null;
    let sx, sy;
    if (b && RS) {
      // calibration automatique : l'enveloppe de VOS gestes récents occupe l'écran (petits ou grands gestes)
      const u = -(bp.x - RS.x) / unit, v = (bp.y - RS.y) / unit;
      const E = C.env || (C.env = { u0: u - 1, u1: u + 1, v0: v - 1, v1: v + 1 }), k = .004;
      E.u0 = Math.min(u, E.u0 + k); E.u1 = Math.max(u, E.u1 - k); E.v0 = Math.min(v, E.v0 + k); E.v1 = Math.max(v, E.v1 - k);
      const su = Math.max(1.6, E.u1 - E.u0), sv = Math.max(1.4, E.v1 - E.v0);
      sx = .12 + .76 * (u - (E.u0 + E.u1) / 2 + su / 2) / su; sy = .14 + .72 * (v - (E.v0 + E.v1) / 2 + sv / 2) / sv;
    } else { const m = F.mirror(bp); sx = (m.x - .5) * 1.35 + .5; sy = (m.y - .5) * 1.35 + .5; }
    const fx = fbx.f(clamp(sx, -.05, 1.05), t), fy = fby.f(clamp(sy, -.05, 1.05), t);
    // prédiction ≈ latence caméra + détection (40 ms) : la baguette à l'écran est là où est votre main
    const PRED = .04, px = fx + clamp(fbx.dx * PRED, -.08, .08), py = fy + clamp(fby.dx * PRED, -.08, .08);
    S.tx = px * innerWidth; S.ty = py * innerHeight; S.bx = S.tx; S.by = S.ty; C.vx = fbx.dx; C.vy2 = fby.dx; C.batT = t; C.lostT = 0;
    S.hist.push({ t, x: px * innerWidth / innerHeight, y: py }); while (S.hist.length && t - S.hist[0].t > 1.4) S.hist.shift();
    // TEMPS : point bas du geste, en largeurs d'épaules
    const hit = BEAT.push(bp.y / unit, t, bp.src);
    if (hit) { C.beats++; C.lastBeatT = hit.t; C.amp = BEAT.amp; ictus(hit.t); emit('cambeat', hit); }
  } else {
    if (!C.lostT) C.lostT = t;
    if (t - (C.batT || 0) > .4) { fbx.reset(); fby.reset(); }
  }
  // main perdue en plein concert : l'orchestre garde son tempo 4 s (pas de point d'orgue au moindre raté de la caméra)
  const lost = C.lostT ? t - C.lostT : 0;
  S.batLost = S.phase === 'playing' && lost > .35 && lost < 4;

  /* --- NUANCE --- */
  const h = F.leftH;
  const lvy = h !== null && C.hPrev != null ? Math.abs(h - C.hPrev) / Math.max(.016, t - (C.hT || t)) : 0;
  C.hPrev = h; C.hT = t; C.lvy = (C.lvy || 0) + (lvy - (C.lvy || 0)) * .3;
  // la main gauche ne règle la nuance que OUVERTE et posée (geste lent, volontaire) : une battue en miroir
  // des deux mains ne fait pas « pomper » le volume à chaque temps
  const leftDyn = h !== null && F.leftShape === 'ouverte' && C.lvy < 2.2;
  if (leftDyn) {
    C.dyn = fdyn.f(clamp((h + 1.7) / 2.9, 0, 1), t);                            // hanche ≈ pp · épaules ≈ mf · au-dessus de la tête ≈ ff
    S.railDb = lerp(-18, 3, C.dyn); S.railHold = t + .8;
  } else { C.dyn = null; fdyn.reset(); }
  // sinon : l'ampleur de la battue (en largeurs d'épaules), seulement pendant que vous battez
  if (bp && !leftDyn && BEAT.amp != null && S.phase === 'playing' && t - BEAT.lastIctus < 2 * (BEAT.ivs.length ? BEAT.ivs[BEAT.ivs.length - 1] : .6) + .4)
    S.dbTarget = lerp(-16, 3, clamp((BEAT.amp - .3) / 1.3, 0, 1));

  /* --- COUPURE : poing levé juste après une main ouverte --- */
  const shape = F.left ? F.leftShape : null;
  C.lstate = F.left ? shape : (h !== null ? 'bras' : 'aucune');
  if (F.left && shape !== 'poing') C.openT = t;
  const raised = h !== null && h > -1.1;
  if (F.left && shape === 'poing' && raised && t - (C.openT || -9) < 1.2) {
    if (!C.fistSince) C.fistSince = t;
    if (t - C.fistSince > .25 && !C.cutDone) { C.cutDone = true; cutoffCb && cutoffCb(); }
  } else if (!F.left || shape !== 'poing') { C.fistSince = 0; C.cutDone = false; }

  /* --- PUPITRE : index pointé, tenu 0,45 s dans une zone --- */
  if (F.left && shape === 'index' && F.leftLat !== null) {
    C.cursor = fcur.f(clamp(F.leftLat, 0, 1), t);
    let z = clamp(Math.floor(C.cursor * 5), 0, 4);
    if (C.zone != null && C.cursor > C.zone / 5 - .035 && C.cursor < (C.zone + 1) / 5 + .035) z = C.zone;   // hystérésis
    if (z !== C.zone) { C.zone = z; C.zoneSince = t; }
    const sec = ZONES()[z];
    C.zoneProgress = sec === S.section ? 1 : clamp((t - C.zoneSince) / .45, 0, 1);
    if (C.zoneProgress >= 1 && S.section !== sec) sectionCb && sectionCb(sec);
  } else { C.cursor = null; C.zoneProgress = 0; fcur.reset(); }

  C.leftPt = F.left ? F.mirror(F.left.c) : null;
}

/* ---------- état de la caméra, en clair ----------
   k : clé stable (pour l'interface), msg : quoi faire, level : 0 info · 1 conseil · 2 bloquant */
export function camStatus(T, now = performance.now() / 1000) {
  if (!T.running) return T.opening ? { k: 'opening', level: 1, msg: L('Autorisez la caméra dans la fenêtre du navigateur…', 'Allow the camera in the browser prompt…') } : { k: 'off', level: 0, msg: '' };
  if (!T.det) return { k: 'loading', level: 1, msg: L('Chargement de la détection des mains (≈ 15 Mo, une seule fois)…', 'Loading hand tracking (≈ 15 MB, once)…') };
  if (!T.nres) return { k: 'warming', level: 1, msg: L('La détection démarre…', 'Tracking is starting…') };
  const since = now - (T.camT || 0) / 1000;
  if (since > 3 && (T.fps || 30) < 6) return { k: 'slow', level: 2, msg: L(`Détection lente (${Math.round(T.fps || 0)} images/s) : fermez les autres onglets, qualité Éco. Souris et touche J marchent aussi.`, `Slow tracking (${Math.round(T.fps || 0)} fps): close other tabs, Eco quality. Mouse and the J key also work.`) };
  if (C.light != null && C.light < .16 && since > 2) return { k: 'dark', level: 2, msg: L('Image trop sombre : allumez une lumière face à vous.', 'Picture too dark: turn on a light facing you.') };
  if (now - (C.seenT || 0) > 1.2) return { k: 'noone', level: 2, msg: L('Personne n’est vu : face à la caméra, à 1,5-2 m, buste et bras dans le cadre.', 'Nobody in view: face the camera, 1.5-2 m away, chest and arms in frame.') };
  if (!C.bat || now - (C.batT || 0) > .8) return { k: 'nohand', level: 2, msg: C.F && C.F.left ? L('Main gauche vue — levez aussi la main DROITE, paume vers l’écran : c’est elle qui bat.', 'Left hand seen — raise your RIGHT hand too, palm to the screen: it beats time.') : L('Levez la main droite, paume vers l’écran : elle bat la mesure.', 'Raise your right hand, palm to the screen: it beats time.') };
  if (S.phase === 'playing') return { k: 'ok', level: 0, msg: '' };
  if (S.prepT && now - S.prepT < 3) return { k: 'prep', level: 0, msg: L('Levée ✓ — l’orchestre attaque au geste suivant.', 'Upbeat ✓ — the orchestra comes in on the next gesture.') };
  if (C.beats && now - C.lastBeatT < 3) return { k: 'beating', level: 0, msg: L('Temps vu ✓ — continuez, régulièrement.', 'Beat seen ✓ — keep going, steadily.') };
  return { k: 'ready', level: 0, msg: L('Prêt : descendez franchement la main droite puis petit rebond.', 'Ready: bring your right hand down clearly, then a small bounce.') };
}
