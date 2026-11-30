/* =====================================================================
   GESTES DES MUSICIENS ET DU CHEF dans la maquette
   La maquette « cuit » chaque musicien dans une pose fixe (instances) : on ne
   peut que l'orienter en bloc et faire glisser l'archet. On en tire le maximum :
   - énergie par pupitre : solo, Tutti, silence (pistes séparées), nuance ;
   - cordes : archet en coups tirés/poussés calés sur les temps (un par temps au
     tempo lent, un pour deux au tempo vif), longueur selon la nuance, corps qui
     accompagne l'archet ;
   - vents et cuivres : inspiration avant chaque phrase (4 mesures), appui sur le
     premier temps, instrument qui se lève dans les forte ;
   - piano, contrebasses : balancement sur la mesure ;
   - chef : ses deux bras recopient VOS mains vues par la webcam.
   ===================================================================== */
import { S, clamp, dbToGain } from '../js/core.js';
import { A, currentBPM, meter } from '../js/audio.js';
import { TRACK } from '../js/tracking.js';

const SEC = { violin: 'violons', viola: 'violons', cello: 'violoncelles', bass: 'violoncelles', piano: 'violoncelles', flute: 'bois', clarinet: 'bois', horn: 'cuivres', trumpet: 'cuivres', trombone: 'cuivres', tuba: 'cuivres' };
const WIND = { flute: 1, clarinet: 1, horn: 1, trumpet: 1, trombone: 1, tuba: 1 };
const en = {}; let lastE = 0;
// énergie lissée de chaque pupitre (0 = immobile, 1 = joue fort)
function energies(now) {
  const dt = Math.min(.1, now - lastE); lastE = now;
  const playing = S.phase === 'playing' || S.phase === 'fermata';
  const dyn = clamp((S.db + 18) / 21, 0, 1);
  for (const sec of ['violons', 'bois', 'cuivres', 'violoncelles']) {
    const sel = S.section === 'tutti' || S.section === sec;
    const silent = !sel && A.isStems;
    const band = S.bands && S.bands[sec] != null ? S.bands[sec] : .6;
    const t = playing && !silent ? (.35 + .65 * dyn) * (sel ? 1 : .55) * (.7 + .3 * band) : .06;
    en[sec] = (en[sec] ?? t) + (t - (en[sec] ?? t)) * clamp(dt * 3, 0, 1);
  }
}
const ease = f => f * f * (3 - 2 * f);

export function installAnimation() {
  let frameT = 0;
  window.__mAnim = (e, H, D) => {
    const now = performance.now() / 1000; if (now - frameT > .008) { frameT = now; energies(now); }
    const sec = SEC[H.type] || 'violons', E = en[sec] ?? .1, amp = H.amp || 1, ph = H.phase || 0;
    const M = meter() || 4, f = D - Math.floor(D), bar = ((D / M) % 1 + 1) % 1, beatInBar = Math.floor(((D % M) + M) % M);
    const accent = Math.exp(-f * 6) * (beatInBar === 0 ? 1 : .45);
    const breathe = Math.sin(now * 1.3 + ph) * .006;                      // respiration au repos
    let x = .02 + breathe, y = 0, z = 0;
    if (WIND[H.type]) {
      const phrase = ((D / (4 * M)) % 1 + 1) % 1;                        // inspiration avant chaque phrase
      const inhale = phrase > .9 ? ease((phrase - .9) / .1) : phrase < .06 ? 1 - phrase / .06 : 0;
      x += -.045 * inhale * E + .03 * accent * E * amp;                   // recul pour respirer, appui sur le temps
      y += Math.sin(D * Math.PI / M + ph) * .02 * E;
      z += Math.sin(D * Math.PI * .5 + ph) * .012 * E;
      if (H.type === 'trumpet' || H.type === 'trombone') x -= .03 * E * clamp((S.db + 6) / 9, 0, 1);   // pavillon levé dans les forte
    } else if (H.type === 'piano' || H.type === 'bass') {
      x += .03 * accent * E; z += Math.sin(bar * Math.PI * 2 + ph) * .025 * E; y += Math.sin(D * .5 + ph) * .015 * E;
    } else {                                                             // cordes : le corps suit l'archet
      const stroke = bowDir(D, H) * E;
      z += stroke * .035 * amp; y += stroke * .02; x += .035 * accent * E * amp + Math.sin(bar * Math.PI * 2 + ph) * .015 * E;
    }
    return e.set(x, y, z);
  };
  // archet : coups tirés / poussés sur les temps, amplitude selon nuance et énergie
  function bowDir(D, H) {
    const fast = currentBPM() > 100, span = fast ? 2 : 1;
    const k = Math.floor(D / span), f = D / span - k, dir = k % 2 ? 1 : -1;
    return dir * (ease(f) * 2 - 1);
  }
  window.__mBow = (H, D) => { const E = en[SEC[H.type] || 'violons'] ?? .1; return bowDir(D, H) * .2 * (.35 + .65 * E); };
  // bras du chef = vos mains (webcam) ; repère : g = poitrine, fwd vers l'orchestre, side = sa droite, up
  window.__mCond = (g, fwd, side, up, w, N) => {
    if (S.mode !== 'camera') return;
    const R = TRACK.bat ? { x: S.bx / innerWidth, y: S.by / innerHeight } : null, L = TRACK.leftPt;
    if (R) w.copy(g).addScaledVector(fwd, .42 - Math.max(0, .45 - R.y) * .15).addScaledVector(side, .16 + (R.x - .62) * 1.0).addScaledVector(up, .1 + (.48 - R.y) * 1.0);
    if (L) N.copy(g).addScaledVector(fwd, .38).addScaledVector(side, -.24 + (L.x - .38) * .9).addScaledVector(up, .02 + (.5 - L.y) * 1.0);
  };
}
