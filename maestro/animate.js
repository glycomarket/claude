/* =====================================================================
   GESTES DES MUSICIENS ET DU CHEF dans la maquette
   La maquette « cuit » chaque musicien dans une pose fixe (instances) : on ne peut que l'orienter en
   bloc (pivot au bassin) et faire glisser l'archet. On en tire le maximum :
   - horloge VISUELLE lissée (addon.js, window.__vb) : les gestes ne sautent plus quand l'orchestre se
     recale sur votre battue — ils accélèrent ou ralentissent en douceur ;
   - énergie par pupitre : solo, Tutti, silence (pistes séparées), nuance, crescendo ;
   - réaction à VOTRE geste : chaque battue reçue donne une petite impulsion à tout l'orchestre ;
   - cordes : coups d'archet calés sur la mesure (un par mesure en valse rapide, un par temps au tempo
     lent), vitesse d'archet régulière avec un changement de sens net, le buste accompagne l'archet ;
   - vents et cuivres : inspiration avant chaque phrase (4 mesures), appui sur le premier temps,
     pavillon levé dans les forte ; piano et contrebasses : balancement sur la mesure ;
   - chef : vraie battue selon la mesure (2, 3 ou 4 temps, ou « à un » quand vous battez à la mesure),
     main qui accélère vers le temps puis rebondit, ampleur selon la nuance, main gauche expressive
     (désigne le pupitre en solo, double la droite dans les forte, retient dans les piano), attention
     avant le départ, levée, point d'orgue, coupure, salut final. Webcam : le chef recopie vos mains.
   ===================================================================== */
import { S, clamp, nowS, on } from '../js/core.js';
import { A, currentBPM, meter, unitBeats } from '../js/audio.js';
import { TRACK } from '../js/tracking.js';

const SEC = { violin: 'violons', viola: 'violons', cello: 'violoncelles', bass: 'violoncelles', piano: 'violoncelles', flute: 'bois', clarinet: 'bois', horn: 'cuivres', trumpet: 'cuivres', trombone: 'cuivres', tuba: 'cuivres' };
const WIND = { flute: 1, clarinet: 1, horn: 1, trumpet: 1, trombone: 1, tuba: 1 };
const en = {}; let lastE = 0, dbPrev = null, swell = 0, ready = 0, cutPulse = 0, gest = 0;
// énergie lissée de chaque pupitre (0 = immobile, 1 = joue fort) + élan des crescendos + attention du chef
function energies(now) {
  const dt = Math.min(.1, now - lastE || .016); lastE = now;
  const playing = S.phase === 'playing' || S.phase === 'fermata';
  const dyn = clamp((S.db + 18) / 21, 0, 1);
  if (dbPrev === null) dbPrev = S.db;
  const dv = (S.db - dbPrev) / dt; dbPrev = S.db;
  swell += (clamp(dv / 8, -1, 1) - swell) * clamp(dt * 2, 0, 1);
  // la levée du chef : tout l'orchestre se redresse, prêt à attaquer
  const prep = S.prepT && nowS() - S.prepT < 2.2 && !playing;
  ready += ((prep ? 1 : 0) - ready) * clamp(dt * (prep ? 8 : 2), 0, 1);
  cutPulse = Math.max(0, cutPulse - dt * 2.2);
  gest = Math.max(0, gest - dt * 5);
  const fast = S.phase === 'paused' || S.phase === 'finished';
  for (const sec of ['violons', 'bois', 'cuivres', 'violoncelles']) {
    const sel = S.section === 'tutti' || S.section === sec;
    const silent = !sel && A.isStems;
    const band = S.bands && S.bands[sec] != null ? S.bands[sec] : .6;
    const t = playing && !silent ? (.32 + .68 * dyn) * (sel ? 1 : .5) * (.65 + .35 * band) * (S.phase === 'fermata' ? .6 : 1) : .05;
    en[sec] = (en[sec] ?? t) + (t - (en[sec] ?? t)) * clamp(dt * (fast ? 9 : 3), 0, 1);
  }
}
const ease = f => f * f * (3 - 2 * f);
const frac = x => ((x % 1) + 1) % 1;

// coups d'archet : longueur d'un coup en temps, calée sur la mesure (jamais à cheval sur une barre)
function bowSpan() {
  const M = meter() || 4, bpm = currentBPM();
  if (bpm > 140 && M === 3) return 3;               // valse rapide : un coup par mesure
  if (bpm > 100 || S.db < -11) return M % 2 ? 1 : 2; // tempo vif ou piano : archet long
  return 1;
}
// sens et position de l'archet (-1 → 1) : vitesse régulière, changement de sens bref et net
function bowPos(D) {
  const span = bowSpan(), k = Math.floor(D / span), f = D / span - k, dir = k % 2 ? 1 : -1;
  const lin = f < .08 ? ease(f / .08) * .08 : f > .92 ? 1 - ease((1 - f) / .08) * .08 : f;   // départ et arrivée arrondis
  return dir * (lin * 2 - 1);
}

export function installAnimation() {
  let frameT = 0;
  on('cutoff', () => { cutPulse = 1; condCut = nowS(); });
  on('ictus', () => { gest = 1; });
  on('ended', () => { condEnd = nowS(); });
  window.__mAnim = (e, H, D0) => {
    const now = performance.now() / 1000; if (now - frameT > .008) { frameT = now; energies(now); }
    const sec = SEC[H.type] || 'violons', E = en[sec] ?? .1, amp = H.amp || 1, ph = H.phase || 0;
    // chaque musicien a son propre micro-retard (jamais un unisson de robots)
    const D = D0 - .035 * frac(ph * 7.31);
    const M = meter() || 4, f = frac(D), bar = frac(D / M), beatInBar = Math.floor(((D % M) + M) % M);
    const solo = S.section === sec ? 1 : 0;
    const dynG = clamp((S.db + 18) / 21, 0, 1), indiv = .7 + .6 * frac(ph * 5.17);             // nuance, tempérament de chaque musicien
    const phraseF = frac(D / (4 * M)), arc = Math.sin(phraseF * Math.PI);                        // arc de la phrase de 4 mesures
    const accent = Math.exp(-f * 6) * (beatInBar === 0 ? 1 : .45);
    const breathe = Math.sin(now * 1.25 + ph * 3.1) * .006 + Math.sin(now * .37 + ph) * .004;   // respiration et micro-mouvements au repos
    let x = .02 + breathe + .025 * swell * E + .03 * ready + .03 * solo * E - .03 * cutPulse + .012 * gest * E, y = 0, z = 0;
    x += .016 * arc * E * (.6 + .4 * dynG) * indiv;                                              // on se penche vers le sommet de la phrase
    if (S.phase === 'finished') {                                                               // accord final tenu, buste relevé…
      const t = now - condEnd; x -= .02;
      if (t > 3.9 && t < 5.8) x += .07 * Math.sin(Math.PI * (t - 3.9) / 1.9) * (.7 + .3 * frac(ph * 3.7));   // … puis l'orchestre salue avec le chef
    }
    if (WIND[H.type]) {
      const phrase = frac(D / (4 * M));                                                         // inspiration avant chaque phrase
      const inhale = phrase > .9 ? ease((phrase - .9) / .1) : phrase < .06 ? 1 - phrase / .06 : 0;
      x += -.045 * inhale * E + .03 * accent * E * amp;                                          // recul pour respirer, appui sur le temps
      y += Math.sin(D * Math.PI / M + ph) * .02 * E;
      z += Math.sin(D * Math.PI * .5 + ph) * .012 * E;
      if (H.type === 'trumpet' || H.type === 'trombone') x -= .035 * E * clamp((S.db + 6) / 9, 0, 1);   // pavillon levé dans les forte
      if (H.type !== 'flute' && H.type !== 'clarinet') x += .022 * Math.exp(-bar * M * 4) * E * clamp((S.db + 8) / 10, 0, 1);   // cuivres : appui sur le 1er temps dans les forte
      else z += Math.sin(phraseF * Math.PI * 2 + ph) * .01 * E * indiv;                          // bois : le corps dessine la phrase
      if (H.type === 'horn' || H.type === 'tuba') z += Math.sin(bar * Math.PI * 2 + ph) * .012 * E;
    } else if (H.type === 'piano' || H.type === 'bass') {
      x += .03 * accent * E; z += Math.sin(bar * Math.PI * 2 + ph) * .025 * E * (.7 + .6 * dynG); y += Math.sin(D * .5 + ph) * .015 * E;
    } else {                                                                                   // cordes : le buste suit l'archet
      const stroke = bowPos(D) * E;
      y += stroke * (.04 + .025 * dynG) * amp * indiv; z += stroke * .03 * amp; x += .03 * accent * E * amp + Math.sin(bar * Math.PI * 2 + ph) * .015 * E * indiv;
    }
    return e.set(x, y, z);
  };
  // archet : course réduite (la main de l'avatar est figée dans la pose) et compensée par le buste
  // longueur d'archet selon la nuance : coups larges dans les forte, archet serré dans les piano
  window.__mBow = (H, D0) => { const E = en[SEC[H.type] || 'violons'] ?? .1, D = D0 - .035 * frac((H.phase || 0) * 7.31), dyn = clamp((S.db + 18) / 21, 0, 1); return bowPos(D) * (.06 + .055 * dyn) * (.35 + .65 * E); };

  /* ---------------- le chef ---------------- */
  // points des temps (côté, hauteur) pour la main droite : côté > 0 = sa droite (schémas classiques)
  const PAT = {
    2: [[0, -.15], [.06, .13]],
    3: [[0, -.15], [.3, -.05], [.07, .13]],
    4: [[0, -.15], [-.28, -.06], [.3, -.06], [.07, .13]]
  };
  // position de la main droite à l'instant b (en temps), schéma à n temps (n = 1 : battue « à un »)
  function beatHand(b, n, A) {
    const k = Math.floor(b), f = b - k;
    if (n === 1) {                                   // à un : chute vers le temps, grand rebond, préparation
      const up = Math.pow(Math.sin(Math.PI * Math.min(1, f * 1.08)), 1.25);
      return [.05 * Math.sin(Math.PI * 2 * f) * A, (-.15 + .4 * up) * A];
    }
    const P = PAT[n] || PAT[4], a = P[((k % n) + n) % n], c = P[(((k + 1) % n) + n) % n];
    // déplacement latéral régulier ; vertical : rebond rapide après le temps puis chute accélérée vers le suivant
    const s = ease(f), reb = Math.pow(Math.sin(Math.PI * f), 1.4) * (k % n === n - 1 ? .05 : .11);
    return [(a[0] + (c[0] - a[0]) * s) * A, (a[1] + (c[1] - a[1]) * f * f + reb) * A];
  }
  // centre approximatif de chaque pupitre sur le plateau (pour que la main gauche le désigne)
  const SEC_POS = { violons: [-13.6, -2.8], violoncelles: [-14, 3.2], bois: [-17.8, 0], cuivres: [-19.6, -3.6] };
  let condCut = 0, condEnd = 0, sR = null, sL = null, cL = null, lastT = 0, held = null, camSeen = -9;
  // corps du chef (os du squelette de la maquette, rotations dans le repère du monde via sa fonction Ge) :
  // buste qui accompagne le temps, engagement dans les forte, regard et buste vers le pupitre en solo,
  // inspiration à la levée, demi-tour et salut au public à la fin
  const BODY = { lean: 0, twist: 0, nod: 0, hy: 0, turn: 0 };
  let qC = null;
  const frac1 = x => x - Math.floor(x);
  function bodyTargets(now, playing, dyn, bb, secDir) {
    const T = { lean: 0, twist: .05 * Math.sin(now * .37), nod: 0, hy: .07 * Math.sin(now * .23), turn: 0 };
    if (playing) {
      const acc = Math.exp(-frac1(bb) * 5);                                     // appui sur chaque temps
      T.lean = -(.03 + .06 * dyn) - .045 * acc * (.5 + dyn);
      T.nod = -.05 * acc;
    } else if (S.phase === 'fermata') T.lean = .02;
    else if (S.prepT && now - S.prepT < 1.2 && S.phase !== 'finished') T.lean = .05;   // levée : on inspire
    else if (S.phase === 'paused' && now - condCut < 1) T.lean = -.07 * Math.exp(-(now - condCut) * 3);
    if (secDir && S.phase !== 'finished') { const a = Math.atan2(secDir[1], secDir[0]); T.twist = clamp(-a * .35, -.38, .38); T.hy = clamp(-a * .3, -.35, .35); }
    if (S.phase === 'finished') {                                               // salut : bras ouverts, demi-tour, révérence
      const t = now - condEnd;
      T.turn = t < 2.4 ? 0 : Math.PI * ease(clamp((t - 2.4) / 1.3, 0, 1));
      const bow = t > 3.8 && t < 5.6 ? Math.sin(Math.PI * (t - 3.8) / 1.8) : 0;
      T.lean = -.6 * bow; T.nod = -.25 * bow; T.twist = 0; T.hy = 0;
    }
    return T;
  }
  function applyBody(K, G, side, up, T, dt) {
    if (!K || !G || !K.spine_02 || !K.spine_03 || !K.head) return 0;
    if (!qC) qC = K.head.quaternion.clone();
    if (window.__bodyTest) T = Object.assign({}, T, window.__bodyTest);           // (vérification visuelle des poses)
    for (const k in BODY) BODY[k] += (T[k] - BODY[k]) * (k === 'turn' ? (S.phase === 'finished' ? 1 : 1 - Math.exp(-dt * 2)) : 1 - Math.exp(-dt * 7));
    const sideN = side.clone().applyAxisAngle(up, BODY.turn);
    if (Math.abs(BODY.turn) > 1e-3 && K.pelvis) G(K.pelvis, qC.setFromAxisAngle(up, BODY.turn));
    G(K.spine_02, qC.setFromAxisAngle(sideN, BODY.lean * .45));               // négatif = penché vers l'avant
    G(K.spine_03, qC.setFromAxisAngle(sideN, BODY.lean * .55));
    if (Math.abs(BODY.twist) > 1e-4) G(K.spine_03, qC.setFromAxisAngle(up, BODY.twist));
    G(K.head, qC.setFromAxisAngle(up, BODY.hy)); G(K.head, qC.setFromAxisAngle(sideN, BODY.nod));
    return BODY.turn;
  }
  // direction (avant, côté) du pupitre en solo, vue du chef
  function sectionDir(g, fwd, side, w) {
    if (S.section === 'tutti' || !SEC_POS[S.section]) return null;
    const [px, pz] = SEC_POS[S.section], dx = px - g.x, dz = pz - g.z, len = Math.hypot(dx, dz) || 1;
    const v = w.clone().set(dx / len, 0, dz / len);
    return [v.dot(fwd), v.dot(side)];
  }
  window.__mCond = (g, fwd, side, up, w, N, live, K, G) => {
    const now = nowS(), dt = clamp(now - lastT || .016, 0, .1); lastT = now;
    const dyn = clamp((S.db + 18) / 21, 0, 1), secDir = sectionDir(g, fwd, side, w);
    // place les mains (cibles relatives à la poitrine, dans le repère du chef éventuellement retourné)
    const place = turn => {
      const g2 = K && K.spine_03 ? K.spine_03.getWorldPosition(g.clone()) : g;
      const f2 = turn ? fwd.clone().applyAxisAngle(up, turn) : fwd, s2 = turn ? side.clone().applyAxisAngle(up, turn) : side;
      w.copy(g2).addScaledVector(f2, sR[0]).addScaledVector(s2, sR[1]).addScaledVector(up, sR[2]);
      N.copy(g2).addScaledVector(f2, sL[0]).addScaledVector(s2, sL[1]).addScaledVector(up, sL[2]);
    };
    // webcam : le chef recopie vos deux mains — lissées et gardées dans des positions de bras plausibles ;
    // mains perdues un instant (flou, sortie du cadre) : il garde votre dernière position 1,5 s
    if (S.mode === 'camera' && (TRACK.bat || TRACK.leftPt)) camSeen = now;
    if (S.mode === 'camera' && now - camSeen < 1.5) {
      const R = TRACK.bat ? { x: S.bx / innerWidth, y: S.by / innerHeight } : null, L0 = TRACK.leftPt;
      const tR = R ? [.42 - Math.max(0, .45 - R.y) * .15, clamp(.16 + (R.x - .62) * 1.0, -.12, .55), clamp(.1 + (.48 - R.y) * 1.0, -.38, .48)] : (sR || [.36, .2, .02]);
      if (L0) cL = cL ? [cL[0] + (L0.x - cL[0]) * .3, cL[1] + (L0.y - cL[1]) * .3] : [L0.x, L0.y];
      const tL = L0 ? [.38, clamp(-.24 + (cL[0] - .38) * .9, -.55, .12), clamp(.02 + (.5 - cL[1]) * 1.0, -.38, .48)] : (sL || [.3, -.2, -.02]);
      const a = 1 - Math.exp(-dt * 22), b = 1 - Math.exp(-dt * 10);
      sR = sR ? sR.map((v, i) => v + (tR[i] - v) * a) : tR.slice();
      sL = sL ? sL.map((v, i) => v + (tL[i] - v) * b) : tL.slice();
      // buste : suit la hauteur de votre main droite et s'incline à chaque temps donné
      const T = bodyTargets(now, false, dyn, 0, secDir);
      if (S.phase === 'playing') { T.lean = -(.03 + .05 * dyn) - .05 * gest; T.nod = -.05 * gest; }
      place(applyBody(K, G, side, up, T, dt));
      return;
    }
    if (!S.started) { if (K && G) applyBody(K, G, side, up, bodyTargets(now, false, dyn, 0, null), dt); if (sR) place(BODY.turn); return; }
    const Am = .6 + .6 * dyn;                                               // ampleur du geste = nuance
    const n = unitBeats() > 1 ? 1 : (meter() || 4);                        // à la mesure : battue « à un »
    const B = window.__vb ?? 0;
    // cibles (avant, côté, haut) relatives à la poitrine
    let R, Lh, k = 18;
    const playing = S.phase === 'playing';
    const bb = n === 1 ? B / (meter() || 4) : B;                            // à un : un temps du schéma = une mesure
    if (playing || (S.phase === 'fermata' && !held)) {
      const [sx, sy] = beatHand(bb, n, Am);
      R = [.42, .17 + sx, .12 + sy];
      held = null;
      if (secDir) Lh = [.3 + .2 * secDir[0], -.1 + .45 * secDir[1], .2 + .06 * Math.sin(now * 2)];   // solo : la main gauche désigne le pupitre
      else if (dyn > .72) Lh = [R[0], -R[1], R[2]];                         // forte : la main gauche double la droite
      else Lh = [.34, -.24, .02 + .18 * dyn + .1 * clamp(swell, -1, 1)];   // piano : main gauche basse, qui retient ou fait monter
      k = 26;
    } else if (S.phase === 'fermata') {                                     // point d'orgue : les mains restent suspendues
      R = held.R; Lh = held.L; k = 6;
    } else if (S.phase === 'paused' && now - condCut < 1.6) {               // coupure : petite boucle puis les mains se ferment
      const t = clamp((now - condCut) / .45, 0, 1), a = t * Math.PI * 1.6;
      R = [.42, .2 + .1 * Math.cos(a), .2 + .1 * Math.sin(a) - .25 * clamp((now - condCut - .45) / .5, 0, 1)];
      Lh = [.38, -.2 - .1 * Math.cos(a), .2 + .1 * Math.sin(a) - .25 * clamp((now - condCut - .45) / .5, 0, 1)]; k = 14;
    } else if (S.phase === 'finished') {                                    // fin : bras ouverts vers l'orchestre, puis le long du corps pour saluer
      const t = now - condEnd;
      if (t < 2.4) { const u = clamp(t / 2.4, 0, 1); R = [.3, .45 - .2 * u, .25 - .3 * u]; Lh = [.3, -.45 + .2 * u, .25 - .3 * u]; k = 5; }
      else { R = [.08, .22, -.48]; Lh = [.08, -.22, -.48]; k = 6; }
    } else if (S.prepT && now - S.prepT < 3 && (S.phase === 'idle' || S.phase === 'paused')) {   // levée : les mains montent, prêtes
      const t = clamp((now - S.prepT) / .35, 0, 1);
      R = [.42, .18, .05 + .22 * ease(t)]; Lh = [.38, -.2, .03 + .17 * ease(t)]; k = 16;
    } else {                                                                // attention : mains devant la poitrine, baguette prête
      R = [.36, .2, .02 + .01 * Math.sin(now * 1.3)]; Lh = [.3, -.2, -.02]; k = 6;
    }
    if (S.phase === 'fermata' && !held) held = { R, L: Lh };
    // lissage (transitions entre états), plus vif pendant la battue pour garder le temps net
    const a = 1 - Math.exp(-dt * k);
    sR = sR ? sR.map((v, i) => v + (R[i] - v) * a) : R.slice();
    sL = sL ? sL.map((v, i) => v + (Lh[i] - v) * a) : Lh.slice();
    place(applyBody(K, G, side, up, bodyTargets(now, playing, dyn, bb, secDir), dt));
  };
}
