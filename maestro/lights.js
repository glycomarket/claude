/* =====================================================================
   MISE EN LUMIÈRE AUTOMATIQUE — quand personne n'est à la régie
   (rôle « Diriger » seul, « Écouter », ou chef sans ingénieur lumière connecté)
   Deux styles (touche L) :
   ● CONCERT (par défaut) — comme une vraie salle philharmonique, et calé sur la musique ENTENDUE :
     - avant le concert : salle allumée, plateau chaud ; à la levée du chef, la salle s'éteint en ~4 s ;
     - pendant la musique : lumière blanche/ambrée qui RESPIRE avec le volume réel de l'enregistrement
       (et votre nuance, puisque c'est ce que l'on entend), petite montée sur les grandes attaques,
       faisceaux plus présents dans les tutti, texture douce sur le buffet d'orgue ;
     - couleur choisie par le caractère de la musique (volume + brillance du spectre) : Nuit Bleue dans
       les pianissimo sombres, Ambre dans les passages chantants, Blanc dans les tutti brillants —
       changée seulement sur un premier temps, après 8 mesures, en fondu lent ;
     - poursuites : sur le pupitre qui domine la musique (analyse par bandes) ou sur votre solo ;
     - pas de stroboscope, pas de noir sur la coupure ; au salut final, la salle se rallume.
   ● SPECTACLE — l'ancien jeu de lumières (gobos animés, pulsation, flash) choisi par votre nuance.
   Dès qu'un ingénieur lumière est connecté, il reprend la main.
   ===================================================================== */
import { S, clamp, nowS, on, toast, PIECE } from '../js/core.js';
import { NET } from '../js/network.js';
import { L } from '../js/i18n.js';
import { meter, currentBPM, heardClock, A } from '../js/audio.js';

const EP = () => window.__ep;
export const LIGHT = { auto: true, look: null, style: 'concert' };
try { const st = localStorage.getItem('maestro-light'); if (st === 'spectacle') LIGHT.style = st; } catch (_) { }
export function toggleLightStyle() {
  LIGHT.style = LIGHT.style === 'concert' ? 'spectacle' : 'concert'; LIGHT.look = null; C.pal = null;
  try { localStorage.setItem('maestro-light', LIGHT.style); } catch (_) { }
  toast(LIGHT.style === 'concert' ? L('Lumière « Concert » : réaliste, suit la musique (L pour changer).', 'Lighting “Concert”: realistic, follows the music (L to change).') : L('Lumière « Spectacle » : gobos et effets (L pour changer).', 'Lighting “Show”: gobos and effects (L to change).'), 3200, 2);
}
export const lightsActive = () => LIGHT.auto && !(S.role === 'regie') && !(S.role === 'chef' && NET.conn);

// appelé à chaque image par la boucle Maestro ; bar = indice de mesure courant (entier), spot = pupitres → poursuites
export function lightsStep(bar, spot) {
  const ep = EP(); if (!ep || !ep.S || !ep.S.gobo || !lightsActive()) return;
  if (LIGHT.style === 'concert') concertStep(ep, bar, spot); else showStep(ep, bar, spot);
}

/* ------------------------------------------------------------------ style CONCERT */
const C = { loud: .5, bright: .5, acc: 0, lastAcc: 0, pal: null, palSince: 0, palBar: -99, want: null, wantT: 0, lastBar: -1e9, lastT: 0, endT: 0, sec: {} };
function concertStep(ep, bar, spot) {
  const r = ep.S, now = nowS(), dt = Math.min(.25, now - C.lastT || .016); C.lastT = now;
  const playing = S.phase === 'playing', fermata = S.phase === 'fermata', finished = S.phase === 'finished';
  const idle = !S.started || S.phase === 'idle';
  const prepping = S.prepT && now - S.prepT < 6 && !playing;
  r.blackout = false; r.strobe = false; r.pulse = false; r.fade = 2500;            // fondus, aucun effet de discothèque
  // salle plongée dans le noir pendant la musique (contraste scène / salle d'un vrai concert) : projecteurs
  // d'architecture presque éteints, lumière d'ambiance de la salle réduite ; tout revient au salut
  const dark = (playing || S.phase === 'fermata' || S.phase === 'paused') ? 1 : 0;
  C.dark = (C.dark ?? 0) + (dark - (C.dark ?? 0)) * clamp(dt * (dark ? .6 : .35), 0, 1);
  window.__arch = .28 - .22 * C.dark; window.__archTint = .35;
  const sc = window.__three && window.__three.scene;
  if (sc && sc.environment) { if (C.env0 == null) C.env0 = sc.environmentIntensity ?? 1; sc.environmentIntensity = C.env0 * (1 - .5 * C.dark); }
  // ---- ce que l'on entend : volume relatif, brillance, attaques ----
  const loudNow = S.loud ?? clamp((S.db + 18) / 21, 0, 1), brightNow = S.bright ?? .5;
  if (playing || fermata) {
    C.loud += (loudNow - C.loud) * clamp(dt / 1.1, 0, 1);          // ≈ 1 s : la lumière respire avec les phrases, pas avec chaque note
    C.bright += (brightNow - C.bright) * clamp(dt / 3, 0, 1);
    if ((S.onset || 0) > .55 && C.loud > .55 && now - C.lastAcc > .45) { C.acc = 1; C.lastAcc = now; }
  }
  C.acc *= Math.exp(-dt * 2.4);
  // ---- couleur : selon le caractère de la musique, sur un premier temps, au plus toutes les 8 mesures ----
  const newBar = bar !== C.lastBar; if (newBar) C.lastBar = bar;
  // partie écrite en cours (ex. « Pointillé » : la rencontre / les pointillés / le nouveau point) et finale du morceau
  const tMus = heardClock(), parts = PIECE.parts || null;
  let part = -1; if (parts) for (let i = 0; i < parts.length; i++) if (tMus >= parts[i][0]) part = i;
  const dur = A.els && A.els[0] && isFinite(A.els[0].duration) ? A.els[0].duration : 0;
  const finale = playing && dur > 20 && dur - tMus < 6;
  let want = C.pal || 'ambre';
  if (finished) want = 'blanc';
  else if (idle) want = 'ambre';
  else if (playing) {
    // famille de couleurs selon le caractère, alternée à chaque phrase de 8 mesures (la lumière « change »)
    const fam = C.loud < .26 ? (C.bright < .5 ? ['nuit', 'cyan'] : ['cyan', 'nuit'])
      : C.loud > .7 ? (C.bright > .45 ? ['blanc', 'ambre'] : ['rouge', 'feu'])
      : C.bright > .55 ? ['ambre', 'rose'] : ['ambre', 'violet'];
    want = fam[Math.floor(Math.max(0, bar) / 8) % 2];
    // morceau en plusieurs parties écrites : chaque partie a son ambiance (la musique raconte une histoire)
    if (part >= 0) {
      const P3 = [C.loud > .7 ? ['ambre', 'rouge'] : ['ambre', 'rose'], C.loud > .7 ? ['violet', 'rouge'] : ['cyan', 'violet'], C.loud > .55 ? ['blanc', 'ambre'] : ['ambre', 'blanc']];
      const f = P3[part % 3]; want = f[Math.floor(Math.max(0, bar) / 8) % 2];
    }
    if (finale) want = 'blanc';                                     // dernières secondes : la lumière monte vers le blanc
  }
  if (want !== C.want) { C.want = want; C.wantT = now; }
  const stable = now - C.wantT > 1.2, longEnough = bar - C.palBar >= 4 || !C.pal || finished || idle;
  if (C.want !== C.pal && stable && longEnough && (newBar || !playing)) {
    C.pal = C.want; C.palBar = bar;
    try { ep.setPalette(C.pal, false); } catch (_) { r.palette = C.pal; }
  }
  // gobos : seulement une texture douce et fixe sur le buffet d'orgue (« breakup » de théâtre)
  const live = playing || fermata;
  const bpmF = clamp((currentBPM() || 100) / 100, .5, 2);
  Object.assign(r.gobo, live ? {
    back: true, floor: C.loud > .4, room: false,                  // (pas de motifs projetés sur le public)
    mode: part === 1 ? 'balayage' : C.loud < .35 ? 'rotation' : C.loud < .7 ? 'balayage' : 'ballet',
    pat: part >= 0 ? [4, 2, 1][part % 3] : [1, 2, 4, 3][Math.floor(Math.max(0, bar) / 16) % 4]
  } : { floor: false, room: false, back: true, mode: 'fixe', pat: 1 });
  // ---- niveaux cibles ----
  let tm, tb, th, thz, tw, tg, kh = 1.2;
  if (finished) {                                                    // accord final tenu, puis la salle se rallume pour les applaudissements
    if (!C.endT) C.endT = now;
    const k = clamp((now - C.endT - 2.5) / 4, 0, 1);
    tm = .9; tb = .2; th = .08 + .55 * k; thz = .25; tw = .7; tg = .15; kh = .6;
  } else if (playing || fermata || S.phase === 'paused') {
    C.endT = 0;
    const L0 = C.loud, A0 = C.acc;
    const M = meter() || 4, vb = window.__vb ?? 0, barF = ((vb / M) % 1 + 1) % 1, down = Math.exp(-barF * M * 2.2) * L0;
    tm = .66 + .28 * L0 + .07 * A0 + .06 * down + .1 * (C.dark ?? 0);  // le plateau respire avec la musique, appui sur le 1er temps (+ compense la salle éteinte)
    tb = .14 + .4 * L0 + .1 * A0 + .14 * down + (fermata ? .06 : 0);  // faisceaux plus présents dans les tutti
    thz = .25 + .25 * L0; tw = .45 + .25 * L0 + .08 * Math.sin(vb / M * Math.PI / 2); tg = .14 + .4 * L0; th = .03;
    if (S.phase === 'paused') { tm = .78; tb = .12; }                 // coupure : la lumière reste, le son s'arrête
    if (fermata) { tm = .6; tb = .08; tg = .08; }                       // point d'orgue : tout se suspend, la lumière se resserre sur le chef
    if (finale) { tm = Math.max(tm, .96); tb = Math.max(tb, .5); tw = .85; }   // finale : plein feu
  } else if (prepping || (S.started && idle)) {                     // le chef est en place : la salle s'éteint doucement
    tm = .86; tb = .16; th = prepping ? .03 : .18; thz = .22; tw = .55; tg = .12; kh = .45;
  } else {                                                           // avant le concert : salle allumée, plateau chaud
    tm = .72; tb = .1; th = .55; thz = .18; tw = .6; tg = .1;
  }
  let moved = 0;
  const ease = (o, key, v, kk) => { const d = (v - o[key]) * clamp(dt * kk, 0, 1); o[key] += d; moved += Math.abs(d); };
  ease(r, 'master', tm, 1.4); ease(r, 'beam', tb, 1.2); ease(r, 'house', th, kh); ease(r, 'haze', thz, .5); ease(r, 'width', tw, .8);
  ease(r.gobo, 'lvl', tg, .8); r.gobo.speed += ((live ? (.08 + .5 * C.loud) * bpmF : .05) - r.gobo.speed) * .1;
  r.pulse = live && C.loud > .82;                                     // apogée : les projecteurs respirent sur les temps
  // ---- poursuites : le pupitre qui domine la musique (ou votre solo), le chef toujours éclairé ----
  if (r.sec) {
    const sel = S.section !== 'tutti' && spot ? spot[S.section] : null, B = S.bands || {};
    const share = { cordes: Math.max(B.violons ?? .5, B.violoncelles ?? .5), bois: B.bois ?? .5, cuivres: B.cuivres ?? .5, timbales: (B.violoncelles ?? .5) * .7 };
    if (spot && spot.violons === 'cuivres') share.cuivres = Math.max(B.violons ?? .5, B.bois ?? .5, B.cuivres ?? .5);   // brass band : un seul pupitre de cuivres
    for (const id of Object.keys(r.sec)) {
      const s = r.sec[id]; s.on = true;
      const ids = ['cordes', 'bois', 'cuivres', 'timbales'], i = ids.indexOf(id), M = meter() || 4, vb = window.__vb ?? 0;
      const wave = i < 0 || !live ? 0 : Math.pow(Math.max(0, Math.cos(2 * Math.PI * ((vb / M) - i / ids.length))), 3) * C.loud;   // balayage d'un pupitre à l'autre
      let target = id === 'chef' ? .6 : sel ? (id === sel ? 1 : .2) : !live ? .4 : .26 + .45 * clamp(share[id] ?? .5, 0, 1) * (.6 + .4 * C.loud) + .35 * wave;
      if (fermata || prepping) target = id === 'chef' ? 1 : .18;        // levée, point d'orgue : tous les regards sur le chef
      ease(s, 'lvl', target, live ? 5 : 1.6);
    }
  }
  if (moved > 2e-4 && window.__render) window.__render();
}

/* ------------------------------------------------------------------ style SPECTACLE (ancien jeu de lumières) */
const LOOKS = {
  etoiles: { pal: 'nuit', gobo: { pat: 0, floor: true, back: true, room: true, lvl: .85, speed: .15, mode: 'rotation' }, width: .75 },
  ocean: { pal: 'cyan', gobo: { pat: 3, floor: true, back: true, room: false, lvl: .6, speed: .2, mode: 'ballet' }, width: .7 },
  foret: { pal: 'vert', gobo: { pat: 1, floor: true, back: true, room: false, lvl: .55, speed: .2, mode: 'balayage' }, width: .65 },
  ouverture: { pal: 'ambre', gobo: { pat: 4, floor: false, back: true, room: false, lvl: .45, speed: .2, mode: 'fixe' }, width: .5 },
  cathedrale: { pal: 'ambre', gobo: { pat: 2, floor: true, back: true, room: false, lvl: .7, speed: .1, mode: 'fixe' }, width: .3 },
  galaxie: { pal: 'violet', gobo: { pat: 3, floor: true, back: true, room: true, lvl: .8, speed: .35, mode: 'ballet' }, width: .8 },
  feu: { pal: 'feu', gobo: { pat: 5, floor: true, back: true, room: true, lvl: .85, speed: .6, mode: 'rotation' }, width: .55 },
  tutti: { pal: 'blanc', gobo: { pat: 4, floor: true, back: true, room: true, lvl: .35, speed: .3, mode: 'fixe' }, width: .9 }
};
const LEVELS = [['etoiles', 'ocean'], ['ocean', 'foret'], ['ouverture', 'cathedrale'], ['galaxie', 'feu'], ['tutti', 'feu']];
const levelOf = db => db < -12.5 ? 0 : db < -7.5 ? 1 : db < -2.5 ? 2 : db < 1 ? 3 : 4;
let level = -1, want = -1, wantSince = 0, lastLook = 0, barsAtLevel = 0, lastBar = -1e9, cutUntil = 0, finaleT = 0, lastT = 0, ffFlashBar = -99;
function applyLook(ep, name) {
  const r = ep.S, Lk = LOOKS[name]; if (!Lk || LIGHT.look === name) return;
  LIGHT.look = name;
  try { ep.setPalette(Lk.pal, false); } catch (_) { r.palette = Lk.pal; }
  Object.assign(r.gobo, { floor: Lk.gobo.floor, back: Lk.gobo.back, room: Lk.gobo.room, mode: Lk.gobo.mode });
  r.gobo.pat = Lk.gobo.pat; LIGHT.gobo = Lk.gobo; LIGHT.width = Lk.width;
}
function showStep(ep, bar, spot) {
  window.__arch = .55; window.__archTint = 1;
  { const sc = window.__three && window.__three.scene; if (sc && C.env0 != null) sc.environmentIntensity = C.env0; C.dark = 0; }   // style Spectacle : ambiance normale
  const r = ep.S, now = nowS(), dt = Math.min(.1, now - lastT || .016); lastT = now;
  const playing = S.phase === 'playing', fermata = S.phase === 'fermata', idle = S.phase === 'idle' || !S.started;
  const dyn = clamp((S.db + 18) / 21, 0, 1);
  r.blackout = false; r.strobe = false; r.fade = 1000;
  const lv = levelOf(S.db);
  if (lv !== want) { want = lv; wantSince = now; }
  const newBar = bar !== lastBar; if (newBar) { lastBar = bar; barsAtLevel++; }
  if (S.phase === 'finished') { if (LIGHT.look !== 'tutti') { applyLook(ep, 'tutti'); try { ep.doFlash(false); } catch (_) { } finaleT = now; } }
  else if (idle) { if (!LIGHT.look) applyLook(ep, 'ouverture'); }
  else if (newBar && (playing || fermata)) {
    if (want !== level && now - wantSince > 1.2 && now - lastLook > 3) {
      const up = want > level; level = want; barsAtLevel = 0; lastLook = now;
      applyLook(ep, LEVELS[level][0]);
      if (up && level === 4 && bar - ffFlashBar > 8) { ffFlashBar = bar; try { ep.doFlash(false); } catch (_) { } }
    } else if (level >= 0 && barsAtLevel >= 16) { barsAtLevel = 0; lastLook = now; applyLook(ep, LEVELS[level][LEVELS[level].indexOf(LIGHT.look) === 0 ? 1 : 0]); }
  }
  let tm, tb, th, thz, tg;
  if (S.phase === 'finished') { const k = clamp((now - finaleT - 2.5) / 4, 0, 1); tm = 1; tb = .7; th = .1 + .5 * k; thz = .5; tg = .3; }
  else if (idle) { tm = .8; tb = .35; th = .5; thz = .3; tg = .35; }
  else if (now < cutUntil || S.phase === 'paused') { tm = .1; tb = .15; th = .02; thz = .4; tg = .1; }
  else { tm = (fermata ? .5 : .62) + .38 * dyn; tb = .3 + .65 * dyn; th = .03; thz = .35 + .55 * dyn; tg = (LIGHT.gobo ? LIGHT.gobo.lvl : .5) * (.55 + .45 * dyn); }
  let moved = 0;
  const k = clamp(dt * (now < cutUntil ? 14 : 1.8), 0, 1), ease = (key, v) => { const d = (v - r[key]) * k; r[key] += d; moved += Math.abs(d); };
  ease('master', tm); ease('beam', tb); ease('house', th); ease('haze', thz); ease('width', LIGHT.width ?? .5);
  const gl = (tg - r.gobo.lvl) * k; r.gobo.lvl += gl; moved += Math.abs(gl);
  r.gobo.speed += ((LIGHT.gobo ? LIGHT.gobo.speed : .2) * (.6 + .8 * dyn) - r.gobo.speed) * k;
  const pulse = playing && dyn > .55;
  if (pulse !== r.pulse) { r.pulse = pulse; moved = 1; }
  if (r.sec) {                                                       // poursuite sur le pupitre choisi
    const sel = S.section !== 'tutti' && spot ? spot[S.section] : null;
    for (const id of Object.keys(r.sec)) { const s = r.sec[id]; s.on = true; const w = id === 'chef' ? .55 + .25 * (S.flash || 0) : !sel ? (id === 'timbales' ? .45 : .55 + .3 * dyn) : id === sel ? 1 : .12; s.lvl += (w - s.lvl) * .08; }
  }
  if (moved > 2e-4 && window.__render) window.__render();
}
on('cutoff', () => { cutUntil = nowS() + .9; });
on('ended', () => { level = -1; });
