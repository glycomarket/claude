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
    const accent = Math.exp(-f * 6) * (beatInBar === 0 ? 1 : .45);
    const breathe = Math.sin(now * 1.25 + ph * 3.1) * .006 + Math.sin(now * .37 + ph) * .004;   // respiration et micro-mouvements au repos
    let x = .02 + breathe + .025 * swell * E + .03 * ready + .018 * solo * E - .03 * cutPulse + .012 * gest * E, y = 0, z = 0;
    if (S.phase === 'finished') x -= .02;                                                       // accord final tenu, buste relevé
    if (WIND[H.type]) {
      const phrase = frac(D / (4 * M));                                                         // inspiration avant chaque phrase
      const inhale = phrase > .9 ? ease((phrase - .9) / .1) : phrase < .06 ? 1 - phrase / .06 : 0;
      x += -.045 * inhale * E + .03 * accent * E * amp;                                          // recul pour respirer, appui sur le temps
      y += Math.sin(D * Math.PI / M + ph) * .02 * E;
      z += Math.sin(D * Math.PI * .5 + ph) * .012 * E;
      if (H.type === 'trumpet' || H.type === 'trombone') x -= .035 * E * clamp((S.db + 6) / 9, 0, 1);   // pavillon levé dans les forte
      if (H.type === 'horn' || H.type === 'tuba') z += Math.sin(bar * Math.PI * 2 + ph) * .012 * E;
    } else if (H.type === 'piano' || H.type === 'bass') {
      x += .03 * accent * E; z += Math.sin(bar * Math.PI * 2 + ph) * .025 * E; y += Math.sin(D * .5 + ph) * .015 * E;
    } else {                                                                                   // cordes : le buste suit l'archet
      const stroke = bowPos(D) * E;
      y += stroke * .05 * amp; z += stroke * .03 * amp; x += .03 * accent * E * amp + Math.sin(bar * Math.PI * 2 + ph) * .015 * E;
    }
    return e.set(x, y, z);
  };
  // archet : course réduite (la main de l'avatar est figée dans la pose) et compensée par le buste
  window.__mBow = (H, D0) => { const E = en[SEC[H.type] || 'violons'] ?? .1, D = D0 - .035 * frac((H.phase || 0) * 7.31); return bowPos(D) * .09 * (.35 + .65 * E); };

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
  window.__mCond = (g, fwd, side, up, w, N, live) => {
    // webcam : le chef recopie vos deux mains — lissées et gardées dans des positions de bras plausibles
    // (une détection hésitante ne le fait plus trembler ni partir dans une pose impossible)
    // mains perdues un instant (flou, sortie du cadre) : le chef garde votre dernière position 1,5 s au lieu de
    // basculer sur sa battue automatique puis de revenir d'un coup
    if (S.mode === 'camera' && (TRACK.bat || TRACK.leftPt)) camSeen = nowS();
    if (S.mode === 'camera' && nowS() - camSeen < 1.5) {
      const now = nowS(), dt = clamp(now - lastT || .016, 0, .1); lastT = now;
      const R = TRACK.bat ? { x: S.bx / innerWidth, y: S.by / innerHeight } : null, L0 = TRACK.leftPt;
      const tR = R ? [.42 - Math.max(0, .45 - R.y) * .15, clamp(.16 + (R.x - .62) * 1.0, -.12, .55), clamp(.1 + (.48 - R.y) * 1.0, -.38, .48)] : (sR || [.36, .2, .02]);
      if (L0) cL = cL ? [cL[0] + (L0.x - cL[0]) * .3, cL[1] + (L0.y - cL[1]) * .3] : [L0.x, L0.y];
      const tL = L0 ? [.38, clamp(-.24 + (cL[0] - .38) * .9, -.55, .12), clamp(.02 + (.5 - cL[1]) * 1.0, -.38, .48)] : (sL || [.3, -.2, -.02]);
      const a = 1 - Math.exp(-dt * 22), b = 1 - Math.exp(-dt * 10);
      sR = sR ? sR.map((v, i) => v + (tR[i] - v) * a) : tR.slice();
      sL = sL ? sL.map((v, i) => v + (tL[i] - v) * b) : tL.slice();
      w.copy(g).addScaledVector(fwd, sR[0]).addScaledVector(side, sR[1]).addScaledVector(up, sR[2]);
      N.copy(g).addScaledVector(fwd, sL[0]).addScaledVector(side, sL[1]).addScaledVector(up, sL[2]);
      return;
    }
    if (!S.started) return;
    const now = nowS(), dt = clamp(now - lastT || .016, 0, .1); lastT = now;
    const dyn = clamp((S.db + 18) / 21, 0, 1), Am = .6 + .6 * dyn;          // ampleur du geste = nuance
    const n = unitBeats() > 1 ? 1 : (meter() || 4);                        // à la mesure : battue « à un »
    const B = window.__vb ?? 0;
    // cibles (avant, côté, haut) relatives à la poitrine
    let R, Lh, k = 18;
    const playing = S.phase === 'playing';
    if (playing || (S.phase === 'fermata' && !held)) {
      const bb = n === 1 ? B / (meter() || 4) : B;                         // à un : un temps du schéma = une mesure
      const [sx, sy] = beatHand(bb, n, Am);
      R = [.42, .17 + sx, .12 + sy];
      held = null;
      if (S.section !== 'tutti' && SEC_POS[S.section]) {                   // solo : la main gauche désigne le pupitre
        const [px, pz] = SEC_POS[S.section], dx = px - g.x, dz = pz - g.z, len = Math.hypot(dx, dz) || 1;
        const v = w.clone().set(dx / len, 0, dz / len);                    // direction horizontale vers le pupitre
        const f = v.dot(fwd), s2 = v.dot(side);
        Lh = [.3 + .2 * f, -.1 + .45 * s2, .2 + .06 * Math.sin(now * 2)];
      } else if (dyn > .72) Lh = [R[0], -R[1], R[2]];                       // forte : la main gauche double la droite
      else Lh = [.34, -.24, .02 + .18 * dyn + .1 * clamp(swell, -1, 1)];   // piano : main gauche basse, qui retient ou fait monter
      k = 26;
    } else if (S.phase === 'fermata') {                                     // point d'orgue : les mains restent suspendues
      R = held.R; Lh = held.L; k = 6;
    } else if (S.phase === 'paused' && now - condCut < 1.6) {               // coupure : petite boucle puis les mains se ferment
      const t = clamp((now - condCut) / .45, 0, 1), a = t * Math.PI * 1.6;
      R = [.42, .2 + .1 * Math.cos(a), .2 + .1 * Math.sin(a) - .25 * clamp((now - condCut - .45) / .5, 0, 1)];
      Lh = [.38, -.2 - .1 * Math.cos(a), .2 + .1 * Math.sin(a) - .25 * clamp((now - condCut - .45) / .5, 0, 1)]; k = 14;
    } else if (S.phase === 'finished') {                                    // fin : bras ouverts vers l'orchestre puis repos
      const t = clamp((now - condEnd) / 2.5, 0, 1);
      R = [.3, .45 - .25 * t, .25 - .55 * t]; Lh = [.3, -.45 + .25 * t, .25 - .55 * t]; k = 5;
    } else if (S.prepT && now - S.prepT < 3 && (S.phase === 'idle' || S.phase === 'paused')) {   // levée : les mains montent, prêtes
      const t = clamp((now - S.prepT) / .35, 0, 1);
      R = [.42, .18, .05 + .22 * ease(t)]; Lh = [.38, -.2, .03 + .17 * ease(t)]; k = 16;
    } else {                                                                // attention : mains devant la poitrine, baguette prête
      R = [.36, .2, .02 + .01 * Math.sin(now * 1.3)]; Lh = [.3, -.2, -.02]; k = 6;
    }
    if (playing || S.phase === 'fermata') {
      if (S.phase === 'fermata' && !held) held = { R, L: Lh };
    }
    // lissage (transitions entre états), plus vif pendant la battue pour garder le temps net
    const a = 1 - Math.exp(-dt * k);
    sR = sR ? sR.map((v, i) => v + (R[i] - v) * a) : R.slice();
    sL = sL ? sL.map((v, i) => v + (Lh[i] - v) * a) : Lh.slice();
    w.copy(g).addScaledVector(fwd, sR[0]).addScaledVector(side, sR[1]).addScaledVector(up, sR[2]);
    N.copy(g).addScaledVector(fwd, sL[0]).addScaledVector(side, sL[1]).addScaledVector(up, sL[2]);
  };
}
