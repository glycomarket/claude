/* =====================================================================
   MAESTRO — couche de direction d'orchestre greffée sur la maquette
   « Philharmonie Luxembourg 3D » (fichier principal, inchangé dans son rendu).
   - Musique : enregistrement ou pistes séparées, grille de temps réelle du morceau.
   - Direction : webcam (mains + bras, js/tracking.js), souris (zone de battue)
     ou clavier (J). Main droite = tempo ; main gauche : bas→haut = nuance,
     gauche→droite = pupitre ; poing = coupure.
   - Pilote la maquette : horloge des temps ($.bpm/$.beat0/$.live → musiciens et
     chef animés), poursuites sur le pupitre en solo, vue « Chef ».
   - À deux PC (PeerJS) : chef ↔ ingénieur lumière ; la console DMX de la maquette
     (BroadcastChannel « philharmonie-dmx ») est relayée telle quelle sur le réseau.
   ===================================================================== */
import { S, PIECE, SECTIONS, SEC_NAME, clamp, lerp, nowS, toast, on, emit, URLQ } from '../js/core.js';
import { installRehearsal } from './rehearsal.js';
import { dressSheets } from './sheets.js';
import { dressBoxes, updateBoxes, dressPodium, dressBalconies } from './boxes.js';
import { dressAudience, updateAudience } from './audience.js';
import { polishInstruments, updateShadowQuality } from './orchestra.js';
import { startScenario } from './scenario.js';
import { L, LANG } from '../js/i18n.js';
import { MOBILE } from '../js/device.js';
import { PIECES, asset } from '../js/pieces.js';
import { heardClock } from '../js/audio.js';
import { A, initAudio, loadMix, loadStems, startPlaying, aPause, ictus, tempoStep, beatIndex, currentBPM, resetMusic, resetScore, applySection, buildScore, musicPhase, meter, barLen, readBands, setBeatMode, beatModeDefault } from '../js/audio.js';
import { lightsStep, lightsActive, LIGHT, toggleLightStyle } from './lights.js';
import { startCamera, stopCamera, preloadTracking, onPreload, TRACK, onCameraSection, onCameraCutoff, drawCameraHUD, processResults } from '../js/tracking.js';
import { cutoff } from '../js/audio.js';
import { NET, hostRoom, joinRoom, send, onNet, keepAwake, compressPhoto } from '../js/network.js';
import { buildUI, $ } from './ui.js';
import { translateMaquette } from './i18n-maquette.js';
import { installDiag } from './diag.js';
import { chunkInstances, mergeStatic, watchMerged, precompile, seatLOD, updateLOD, PERF } from './perf.js';
import { installAnimation } from './animate.js';

const DISPLAY = URLQ.get('display');
const EMBED = URLQ.get('embed') === '1';               // lancé depuis le site en ligne
// menu-scénario 3D (loge → bureau → miroir → coulisses) ; ?menu=classic garde l'ancien menu « programme »
const SCN = URLQ.get('display') !== 'console' && URLQ.get('menu') !== 'classic';

window.__toastId = 'mToast'; window.__loadId = 'mLoadMsg';
const EP = () => window.__ep;                        // moteur de la maquette (exposé par le build)
// pupitres du jeu → poursuites de la maquette (cordes, bois, cuivres, timbales, chef)
const SPOT = PIECE.layout === 'brass'
  ? { violons: 'cuivres', bois: 'cuivres', cuivres: 'cuivres', violoncelles: 'timbales' }
  : { violons: 'cordes', bois: 'bois', cuivres: 'cuivres', violoncelles: 'timbales' };

S.role = URLQ.get('role') || 'solo';
let ui;

/* ---------- démarrage ---------- */
function begin(kind, opts = {}) {
  initAudio(); keepAwake();
  // pistes séparées fournies avec le jeu (music/<id>/stems/) : solo 100 % pur
  const st = (window.__STEMS || {})[PIECE.id]; if (st && st.length && A.mode !== 'stems') loadStems(st.map(f => ({ name: f.split('/').pop(), url: asset(f) })));
  if (A.ctx.state === 'suspended') A.ctx.resume();
  A.els.forEach(e => { const p = e.play(); if (p) p.then(() => { if (S.phase !== 'playing') e.pause(); }).catch(() => { }); });
  if (S.phase === 'finished') { resetMusic(); resetScore(); }
  if (!S.beatMode) S.beatMode = beatModeDefault();
  // fluidité : la maquette démarre en « Ultra 4K » (jusqu'à 3× la définition de l'écran) ; pour diriger
  // on passe en « Haute » (même rendu, définition native), et en « Fluide » sur petite machine avec caméra
  // avec la caméra, la détection partage le GPU : départ en « Fluide » (le gouverneur descend en « Éco » si besoin)
  // qualité de départ selon la carte graphique RÉELLE : dédiée → Haute (Fluide avec caméra), intégrée → Fluide,
  // rendu logiciel → Éco (le gouverneur affine ensuite)
  if (DISPLAY !== 'console' && !URLQ.get('q') && !S.started && !MOBILE && !QMAN.manual) { const k = (window.__gpu || {}).kind; try { window.__q && window.__q(k === 'logiciel' ? 'eco' : k === 'integree' || kind === 'cam' ? 'fluide' : 'haute'); } catch (_) { } }
  // téléphone / tablette : plein écran et paysage (là où le navigateur le permet)
  if (MOBILE && !S.started) { try { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen({ navigationUI: 'hide' }); p && p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { })).catch(() => { }); } catch (_) { } }
  S.started = true; if (S.phase !== 'playing') { S.lastIctus = nowS(); S.ignoreGap = true; } S.auto = kind === 'auto'; S.remote = S.role === 'regie';
  $('mModal').hidden = true; ui.hideStart && ui.hideStart();
  applyRoleUI();
  if (kind !== 'cam' && S.mode === 'camera') stopCamera();      // changement de mode : on libère la caméra
  $('mPad').hidden = kind !== 'mouse';
  const listener = kind === 'auto' && S.role !== 'regie';
  document.body.classList.toggle('m-listen', listener);
  goView(S.role === 'regie' ? 'balcon' : listener ? 'parterre' : 'chef');   // le spectateur s'assoit au parterre
  if (kind === 'auto') { S.targetRate = 1; setTimeout(startPlaying, 700); toast(L(`Bon concert ! ${PIECE.title} — ${PIECE.info || PIECE.subtitle}. Changez de place avec les vues de la salle.`, `Enjoy the concert! ${PIECE.title} — ${PIECE.info || PIECE.subtitle}. Change seats with the hall views.`), 7000); }
  else if (kind === 'cam') { if (S.mode !== 'camera' && !TRACK.starting) { TRACK.starting = true; startCamera().finally(() => { TRACK.starting = false; }); } }   // (jamais d'arrêt par un second clic)
  else if (kind === 'mouse') { toast(L(`Battez dans la zone dorée (ou touche J), ${S.beatMode === 'mesure' ? 'un geste par mesure' : 'un geste par temps'} (T pour changer)${S.level === 'debutant' ? ' : l’orchestre part dès le premier geste.' : ' : un premier geste de levée, l’orchestre attaque au suivant.'}`, `Beat in the golden zone (or J key), ${S.beatMode === 'mesure' ? 'one gesture per bar' : 'one gesture per beat'} (T to switch)${S.level === 'debutant' ? ': the orchestra starts on your first gesture.' : ': a first upbeat gesture, the orchestra comes in on the next.'}`), 6500); }
  else if (S.role === 'regie' && opts.solo) {
    window.__noChef = true;
    // INGÉNIEUR LUMIÈRE SEUL : pas de chef, l'orchestre joue l'enregistrement au tempo écrit, la lumière est à vous
    S.remote = false; S.auto = true; S.targetRate = 1; setTimeout(startPlaying, 900);
    ui.regieGuide && ui.regieGuide();
    if (opts.twoScreens) openConsoleScreen();
    toast(L('Régie seule : l’orchestre joue le morceau, la lumière est entièrement à vous (console en bas, cues, palettes, gobos).', 'Solo lighting desk: the orchestra plays the piece, the lighting is all yours (console at the bottom, cues, palettes, gobos).'), 7000);
  }
  else if (S.role === 'regie') {
    ui.regieGuide && ui.regieGuide();
    if (opts.twoScreens) openConsoleScreen();
    else toast(L('Régie lumière : la musique suit le chef d’orchestre. Votre console est en bas de l’écran.', 'Lighting desk: the music follows the conductor. Your console is at the bottom of the screen.'), 6000);
  }
}
// chef / seul / écoute : la console DMX de la maquette (barre « Console DMX · Cue · LIVE · BPM · Synergie »)
// est l'outil de l'ingénieur lumière → masquée ; la régie, elle, n'a pas les pupitres ni la zone de battue
function applyRoleUI() {
  const regie = S.role === 'regie';
  document.body.classList.toggle('m-cond', !regie && DISPLAY !== 'console');
  document.body.classList.toggle('m-regie', regie);
  const con = document.getElementById('console'); if (con) con.classList.toggle('closed', !regie);
}
/* ---------- régie sur deux écrans (HDMI) ---------- */
let consoleWin = null;
async function openConsoleScreen() {
  const u = new URL(location.href); u.searchParams.set('display', 'console'); u.searchParams.delete('room'); u.searchParams.delete('role');
  let feat = 'popup=yes,width=1400,height=900';
  try {   // API Window Management : place la console sur l'autre écran
    if ('getScreenDetails' in window) {
      const sd = await window.getScreenDetails(), other = sd.screens.find(x => x !== sd.currentScreen);
      if (other) feat = `popup=yes,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
    }
  } catch (_) { }
  consoleWin = window.open(u.toString(), 'maestro-console', feat);
  if (!consoleWin) { toast(L('Autorisez les fenêtres pop-up pour ouvrir la console sur le second écran.', 'Allow pop-ups to open the console on the second screen.'), 7000); return; }
  document.body.classList.add('m-salle'); goView('regie');
  try { await document.documentElement.requestFullscreen(); } catch (_) { }
  toast(L('Console ouverte sur le second écran (si elle s’ouvre ici, faites-la glisser sur l’écran HDMI puis « Plein écran »).', 'Console opened on the second screen (if it opens here, drag it to the HDMI screen, then “Full screen”).'), 8000);
}
// file:// : les fenêtres n'ont pas d'origine commune → relais par postMessage entre salle et console
function bridgeWindows(bcLocal) {
  if (location.protocol !== 'file:') return;
  const peer = () => DISPLAY === 'console' ? window.opener : consoleWin;
  let lastFromPeer = 0;
  bcLocal.addEventListener('message', ev => { const m = ev.data; if (!m || !['state', 'flash', 'photo', 'nophoto'].includes(m.t)) return; if (performance.now() - lastFromPeer < 200 && m.t === 'state') return; try { peer() && peer().postMessage({ mdmx: m }, '*'); } catch (_) { } });
  addEventListener('message', ev => { if (ev.data && ev.data.mdmx) { lastFromPeer = performance.now(); bcLocal.postMessage(ev.data.mdmx); } });
}
function goView(v) { const b = document.querySelector(`[data-view="${v}"]`); if (b) b.click(); }

/* ---------- zone de battue à la souris / au doigt ---------- */
const MP = { t: 0, y: 0, vy: 0, down: false, top: 0, bot: 0, botT: 0 };
function padSample(y, t) {
  if (!MP.t || t - MP.t > .4) { MP.t = t; MP.y = y; MP.vy = 0; MP.down = false; MP.top = y; return; }
  const dt = t - MP.t; if (dt < .004) return; MP.t = t;
  MP.vy += ((y - MP.y) / dt - MP.vy) * (1 - Math.exp(-dt * 28)); MP.y = y;
  S.hist.push({ t, x: 0, y }); while (S.hist.length && t - S.hist[0].t > 1.4) S.hist.shift();
  const on = .55 / S.sens, off = .25;
  if (!MP.down) { MP.top = Math.min(MP.top, y); if (MP.vy > on) { MP.down = true; MP.bot = y; MP.botT = t; } if (MP.vy < -off) MP.top = y; }
  else { if (y >= MP.bot) { MP.bot = y; MP.botT = t; } if (MP.vy < -off) { MP.down = false; if (MP.bot - MP.top > .05 / S.sens) ictus(MP.botT); MP.top = y; } }
}

/* ---------- boucle : moteur de tempo → maquette ---------- */
let last = performance.now();
function frame(ms) {
  requestAnimationFrame(frame);
  const now = ms / 1000, dt = Math.min(.05, (ms - last) / 1000); last = ms;
  // menu plein écran ouvert : la salle derrière est floutée et immobile → le rendu 3D est mis en pause
  const modal = !$('mModal').hidden || !$('mStart').hidden || !!document.getElementById('mScn');
  if (modal && window.__musReady && !frame.readyT) frame.readyT = now;
  // optimisation unique, une seconde après le placement de l'orchestre : découpage des fauteuils + précompilation
  if (window.__musReady && window.__three && !frame.perfT) frame.perfT = now;
  if (frame.perfT && !frame.perfDone && now - frame.perfT > 1) {
    frame.perfDone = true;
    try { dressSheets(window.__three.scene, window.__three.renderer); } catch (_) { }
    try { dressBoxes(window.__three.scene); } catch (e) { console.warn('loges', e); }
    try { dressPodium(window.__three.scene); } catch (e) { console.warn('estrade', e); }
    try { polishInstruments(window.__three.scene); } catch (e) { console.warn('instruments', e); }
    if (URLQ.get('bois') !== '0') try { dressBalconies(window.__three.scene); } catch (e) { console.warn('balcons', e); }
    const audience = () => { if (URLQ.get('public') === '0') return; try { const a = dressAudience(window.__three.scene); window.__audience = a ? a.total : 0; } catch (e) { console.warn('public', e); } };
    if (URLQ.get('nochunk') === '1') audience();
    if (URLQ.get('nochunk') !== '1') { const T3 = window.__three; chunkInstances(T3.scene); audience(); if (URLQ.get('nomerge') !== '1') mergeStatic(T3.scene); seatLOD(T3.scene); precompile(T3.renderer, T3.scene, T3.camera).then(() => window.__render && window.__render()); window.__perf = PERF; }
  }
  window.__pause3d = modal && frame.readyT && now - frame.readyT > 1.5;
  if (frame.perfDone && now - (frame.watchT || 0) > 1) { frame.watchT = now; watchMerged(); }
  if (frame.perfDone && window.__three) updateShadowQuality(window.__three.scene, window.__qLevel || 'haute');   // ombres selon la qualité
  if (frame.perfDone && window.__three) { updateAudience.dt = dt; updateAudience(window.__three.camera, now, S.phase === 'finished' && nowS() - (S.finishT || 0) < 9); }   // public : détail, regards, applaudissements
  if (frame.perfDone && window.__three) { updateLOD(window.__three.camera); const ep = EP(); updateBoxes(ep && ep.S ? ep.S.house : 1); }   // fauteuils lointains simplifiés, lumières des loges
  if (!S.started) { if (S.mode === 'camera' && window.__render) window.__render(); ui.draw(now); return; }
  camPriority(dt);
  tempoStep(dt, now);
  if (S.phase === 'playing' || S.phase === 'fermata') { readBands(); const b = currentBPM(); if (S.phase === 'playing' && !S.auto) { S.bpmMin = Math.min(S.bpmMin ?? 999, b); S.bpmMax = Math.max(S.bpmMax ?? 0, b); S.dbMin = Math.min(S.dbMin, S.db); S.dbMax = Math.max(S.dbMax, S.db); } }
  governor(dt);
  // nuance : main gauche / curseur (railDb) sinon ampleur du geste de la souris
  if (S.mode !== 'camera' && S.hist.length > 2 && S.phase === 'playing' && !S.auto) { let y0 = 9, y1 = -9; for (const p of S.hist) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } S.dbTarget = lerp(-18, 3, clamp((y1 - y0 - .05) / .55, 0, 1)); }
  if (now < S.railHold) S.dbTarget = S.railDb;     // main gauche sortie du cadre : la nuance reste où elle était
  const tgt = now < S.railHold ? S.railDb : S.dbTarget; S.db += (tgt - S.db) * clamp(dt * 1.6, 0, 1);
  S.flash = Math.max(0, S.flash - dt * 2.8); S.subFlash = Math.max(0, (S.subFlash || 0) - dt * 4);
  driveHall(ms);
  window.__mCondLive = S.started;   // le chef réagit aussi hors concert (attention, levée, coupure, salut)
  if (S.mode === 'camera' && window.__render) window.__render();
  ui.draw(now);
}
function driveHall(ms) {
  const ep = EP(); if (!ep) return;
  // musiciens et chef calés sur ce que l'on ENTEND (latence de sortie audio déduite)
  const B = beatIndex(heardClock()) - (PIECE.downbeat || 0);
  const playing = S.phase === 'playing' || S.phase === 'fermata';
  const bpm = clamp(currentBPM() || 60, 40, 200);
  // horloge VISUELLE : avance au tempo et rattrape la musique en douceur (≈ 0,25 s) au lieu de sauter
  // quand l'orchestre se recale sur la battue (correction de phase, lecteur audio mis à jour par paquets)
  const V = driveHall.v || (driveHall.v = { b: null, t: 0 }), dtv = V.t ? Math.min(.1, (ms - V.t) / 1000) : 0; V.t = ms;
  if (V.b === null || !playing || Math.abs(B - V.b) > 1.2) V.b = B;
  else V.b += Math.max(0, dtv * bpm / 60 + (B - V.b) * Math.min(1, dtv * 4));
  window.__vb = V.b;
  // horloge des temps de la maquette calée sur la vraie musique : bras du chef et des musiciens au tempo
  ep.beat.live = playing; ep.beat.bpm = bpm; ep.beat.beat0 = ms - V.b * 6e4 / bpm;
  if (ms - (driveHall.t || 0) > 200) { driveHall.t = ms; const el = document.getElementById('bpm'); if (el) el.textContent = Math.round(bpm); const lv = document.getElementById('live'); if (lv) lv.setAttribute('aria-pressed', playing); }
  // le mini-jeu de « cues » de la maquette (« Chef — Cutoff ! ») est réservé à la régie lumière
  if (S.role !== 'regie') { ep.beat.nextCueBeat = 1e12; if (ep.beat.cue) ep.beat.cue = null; }
  // seul (aucun ingénieur lumière) : mise en lumière automatique + poursuite sur le pupitre choisi
  if (lightsActive()) lightsStep(Math.floor(B / meter()), SPOT);   // lumière (style Concert ou Spectacle) + poursuites
}

/* ---------- priorité à la caméra ----------
   La détection des mains partage la machine avec le dessin de la salle. Si elle ralentit (< 12 images/s), les gestes
   ne sont plus vus et l'orchestre attend « le premier geste » indéfiniment : on plafonne alors le dessin de la salle
   (30 puis 20 i/s) pour lui laisser la place ; pendant le démarrage du détecteur, la salle est dessinée à 20 i/s.
   La qualité choisie n'est pas modifiée ; le plafond se lève quand la détection est confortable. */
const CP = { low: 0, ok: 0 };
function camPriority(dt) {
  if (S.mode !== 'camera') { if (window.__camCap) window.__camCap = 0; CP.low = CP.ok = 0; return; }
  if (!TRACK.nres) { window.__camCap = 50; return; }                       // démarrage du détecteur
  const f = TRACK.fps || 30;
  if (f < 12) { CP.low += dt; CP.ok = 0; } else if (f > 20) { CP.ok += dt; CP.low = 0; } else { CP.low = CP.ok = 0; }
  if (CP.low > 2) { CP.low = 0; window.__camCap = f < 6 ? 100 : window.__camCap ? 50 : 1000 / 30 - 2; }   // très lent : salle à 10 i/s le temps que la détection respire
  if (CP.ok > 6 && window.__camCap) { CP.ok = 0; window.__camCap = window.__camCap > 40 ? 1000 / 30 - 2 : 0; }
}

/* ---------- gouverneur de fluidité : descend d'un cran si l'image passe sous ~42 i/s ---------- */
const GOV = { acc: 0, n: 0, t: 0, down: 0, worst: 0 };
const QL = ['ultra', 'haute', 'fluide', 'eco'];
const curQ = () => Math.max(0, QL.indexOf(window.__qLevel || 'haute'));
window.__qLabel = (lv, label) => (QMAN.manual ? '' : 'Auto · ') + L(label, { ultra: 'Ultra', haute: 'High', fluide: 'Smooth', eco: 'Eco' }[lv] || label);
/* ---------- qualité choisie par le joueur : Auto (réglage automatique) ou niveau imposé ----------
   Avant, le bouton « Qualité » changeait bien le niveau… et le gouverneur le redescendait 3 s plus tard :
   « la 4K / la HD ne marchent pas ». Désormais un choix manuel est respecté et mémorisé ; « Auto » laisse
   le gouverneur régler (sans jamais passer sous la définition de l'écran sur ordinateur). */
const QMAN = { manual: false, warned: false };
try { const q = localStorage.getItem('maestro-q'); if (QL.includes(q) && !MOBILE) QMAN.manual = q; } catch (_) { }
function setQualityMode(m) {
  QMAN.manual = m === 'auto' ? false : m; QMAN.warned = false; GOV.acc = GOV.n = GOV.t = 0; GOV.slow = 0;
  try { localStorage.setItem('maestro-q', m); } catch (_) { }
  if (m === 'auto') { window.__fcap = 0; window.__ecoScale = 1; window.__q(startQuality()); } else { window.__fcap = 0; if (m === 'eco') window.__ecoScale = 1; window.__q(m); }
  toast(m === 'auto' ? L('Qualité automatique : la meilleure image que votre PC tient fluide.', 'Automatic quality: the best picture your PC can keep smooth.')
    : L(`Qualité imposée : ${({ ultra: 'Ultra', haute: 'Haute', fluide: 'Fluide', eco: 'Éco' })[m]} (rendu ${(document.getElementById('res') || {}).textContent || ''}).`, `Quality locked: ${({ ultra: 'Ultra', haute: 'High', fluide: 'Smooth', eco: 'Eco' })[m]}.`), 3500, 2);
}
const startQuality = () => MOBILE || GPU.kind === 'logiciel' ? 'eco' : GPU.kind === 'integree' ? 'fluide' : 'haute';
{   // bouton « Qualité » de la maquette : Auto → Ultra → Haute → Fluide → Éco
  const qb = document.getElementById('qbtn');
  if (qb) qb.addEventListener('click', e => {
    e.stopImmediatePropagation(); e.preventDefault();
    const order = ['auto', 'ultra', 'haute', 'fluide', 'eco'], cur = QMAN.manual || 'auto';
    setQualityMode(order[(order.indexOf(cur) + 1) % order.length]);
  }, true);
}
function governor(dt) {
  if (DISPLAY === 'console' || !window.__q || URLQ.get('q') || document.hidden) { GOV.acc = GOV.n = GOV.t = 0; return; }
  GOV.acc += dt; GOV.n++; GOV.t += dt;
  if (GOV.t < 1.5) return;
  const avg = GOV.acc / GOV.n; GOV.acc = GOV.n = GOV.t = 0;
  // qualité imposée par le joueur : on n'y touche pas (un conseil si l'image devient vraiment saccadée)
  if (QMAN.manual) {
    GOV.slow = avg > .036 ? (GOV.slow || 0) + 1 : 0;
    if (GOV.slow >= 4 && !QMAN.warned) { QMAN.warned = true; toast(L('Image saccadée (moins de 28 images/s) avec cette qualité : bouton « Qualité » → Auto ou un niveau plus bas.', 'Choppy picture (under 28 fps) at this quality: “Quality” button → Auto or a lower level.'), 6000, 2); }
    return;
  }
  const lvl = curQ(), budget = MOBILE ? .024 : S.mode === 'camera' ? .021 : .025, t = performance.now();     // ≈ 42 / 48 / 40 images par seconde
  // un seul passage lent ne suffit pas (chargement, rotation de caméra…) : il faut 2 mesures de suite
  GOV.slow = avg > budget ? (GOV.slow || 0) + 1 : 0;
  if (GOV.slow > 0 && GOV.slow < 2) return;
  // « Éco » à définition dynamique : la définition remonte par paliers tant que l'image reste fluide
  // (jamais au-dessus du palier qui a déjà ramé), et redescend si elle ralentit → le plus net possible
  if (lvl === 3) {
    const sc = window.__ecoScale || .8;
    if (MOBILE && S.prio === 'nette') {        // 30 i/s voulus : la définition monte tant que le rythme tient
      if (avg > .021 && sc > .3 && t - GOV.down > 2500) { GOV.cap = sc; window.__ecoScale = +Math.max(.3, sc * .88).toFixed(3); GOV.down = t; window.__q('eco'); }
      else if (avg < .0185 && sc < Math.min(1, (GOV.cap || 9) * .95) && t - GOV.down > 5000) { window.__ecoScale = +Math.min(1, sc * 1.12).toFixed(3); GOV.down = t; window.__q('eco'); }
      return;
    }
    if (window.__fcap) return;                 // déjà plafonné à 30 i/s : rien de plus à régler
    const lo = MOBILE ? .3 : .85;   // sur ordinateur, jamais sous 85 % de la définition de l'écran
    if (avg > budget && sc > lo && t - GOV.down > 3000) { GOV.cap = sc; window.__ecoScale = +Math.max(lo, sc - (MOBILE ? .08 : .1)).toFixed(3); GOV.down = t; window.__q('eco'); }
    else if (MOBILE && avg < .0175 && sc < Math.min(1, (GOV.cap || 9) - .05) && t - GOV.down > 6000) { window.__ecoScale = +Math.min(1, sc + .06).toFixed(3); GOV.down = t; window.__q('eco'); }
    // dernier recours : 30 images par seconde RÉGULIÈRES (bien plus fluide à l'œil que 35-45 irrégulières)
    else if (avg > budget * 1.15 && sc <= lo && t - GOV.down > 3000) { window.__fcap = 1000 / 30 - 2; GOV.down = t; toast(L('Rendu à 30 images/s régulières pour rester fluide.', 'Rendering at a steady 30 fps to stay smooth.'), 2500); }
    else if (avg < .0175 && sc < Math.min(1, (GOV.cap || 1.1) - .1) && t - GOV.down > 6000) { window.__ecoScale = +Math.min(1, sc + .1).toFixed(2); GOV.down = t; window.__q('eco'); }
    return;
  }
  if (avg > budget && lvl < 3 && t - GOV.down > 3000) {
    GOV.down = performance.now(); window.__q(QL[lvl + 1]);
    toast(lvl + 1 === 3 ? L('Rendu « Éco » : priorité à la fluidité.', '“Eco” rendering: smoothness first.') : L('Rendu allégé pour garder l’orchestre fluide.', 'Lighter rendering to keep the orchestra smooth.'), 2500);
  }
}

/* ---------- priorité (téléphone) : fluidité 60 i/s, ou netteté max à 30 i/s régulières ---------- */
// Netteté : 30 images/s parfaitement régulières ; le temps gagné sert à monter la définition jusqu'à celle
// de l'écran (le gouverneur l'ajuste en direct) — l'image la plus fine que le téléphone peut tenir sans à-coups
function applyPrio() {
  if (!MOBILE) return;
  window.__fcap = S.prio === 'nette' ? 1000 / 30 - 2 : 0;
  GOV.cap = 0; GOV.down = performance.now();
}
function setPrio(p) { S.prio = p; try { localStorage.setItem('maestro-prio', p); } catch (_) { } applyPrio(); ui && ui.syncPrio && ui.syncPrio(); }

/* ---------- pupitre (main gauche, boutons, clavier) ---------- */
export function setSection(sec) {
  if (S.section === sec) return;
  S.section = sec; applySection();
  ui && ui.syncSection();
  broadcast(true);
}
onCameraSection(setSection);
onCameraCutoff(() => { emit('fist'); cutoff(); broadcast(true); });

/* ---------- réseau : chef ↔ régie, et relais de la console DMX de la maquette ---------- */
let lastSent = 0;
function broadcast(force) {
  if (S.role !== 'chef' || !NET.conn) return;
  const t = performance.now(); if (!force && t - lastSent < 45) return; lastSent = t;
  send({ t: 'm', clk: S.musicClock, rate: S.rate, ph: S.phase, sec: S.section, db: S.db, piece: PIECE.id, stems: A.mode === 'stems' });
}
setInterval(() => broadcast(false), 50);
on('ictus', () => { if (S.role === 'chef') send({ t: 'beat' }); });
onNet('m', m => {
  if (S.role !== 'regie') return;
  if (m.piece !== PIECE.id) return reloadWith({ piece: m.piece });
  S.remote = true; S.auto = false; S.targetRate = m.rate;
  if (m.ph === 'playing' && S.phase !== 'playing' && S.started) startPlaying();
  if ((m.ph === 'paused' || m.ph === 'idle') && S.phase === 'playing') { aPause(); S.phase = 'paused'; if (A.fadeG) A.fadeG.gain.setTargetAtTime(0, A.ctx.currentTime, .08); }
  const target = m.clk + (m.ph === 'playing' ? (NET.rtt || 40) / 2000 * m.rate : 0), diff = target - S.musicClock;
  if (Math.abs(diff) > .25) { A.els.forEach(e => { try { e.currentTime = Math.max(0, target); } catch (_) { } }); S.musicClock = target; }
  else { S.corr = clamp(1 + diff * .6, .92, 1.08); S.corrT = .3; }
  if (m.sec !== S.section) { S.section = m.sec; applySection(true); ui.syncSection(); }
  S.railDb = m.db; S.railHold = nowS() + .5;
});
onNet('beat', () => { S.flash = 1; });
onNet('hello', m => { if (S.role === 'regie' && m.piece && m.piece !== PIECE.id) reloadWith({ piece: m.piece }); });
function reloadWith(p) {
  const u = new URL(location.href); for (const k in p) u.searchParams.set(k, p[k]);
  if (NET.code) { u.searchParams.set('room', NET.code); u.searchParams.set('role', S.role); u.searchParams.set('host', NET.host ? '1' : '0'); }
  toast(L('Changement de morceau…', 'Changing piece…')); setTimeout(() => location.href = u.toString(), 500);
}
// Console DMX de la maquette : relais BroadcastChannel ⇄ réseau (états, flash, photo de l'écran)
let bc = null, lastIn = 0;
try { bc = new BroadcastChannel('philharmonie-dmx'); } catch (_) { }
if (bc) bc.onmessage = async ev => {
  const m = ev.data || {}; if (!NET.conn || !['state', 'flash', 'photo', 'nophoto'].includes(m.t)) return;
  if (performance.now() - lastIn < 250 && m.t === 'state') return;           // pas d'écho
  try {
    if (m.t === 'photo') { const data = await compressPhoto(m.blob); send({ t: 'dmxbc', m: { t: 'photo', data } }); }
    else send({ t: 'dmxbc', m });
  } catch (e) { console.warn('relais DMX', e); }
};
onNet('dmxbc', async ({ m }) => {
  if (!bc) return; lastIn = performance.now();
  try {
    if (m.t === 'photo') { const blob = await (await fetch(m.data)).blob(); bc.postMessage({ t: 'photo', blob }); }
    else bc.postMessage(m);
  } catch (e) { console.warn('relais DMX', e); }
});
onNet('open', () => { if (S.role === 'regie') bc && bc.postMessage({ t: 'hello', id: 'maestro' }); broadcast(true); });

/* ---------- démarrage de la couche ---------- */
installAnimation();
buildScore();
S.prio = (() => { let p = URLQ.get('prio'); try { p = p || localStorage.getItem('maestro-prio'); } catch (_) { } return p === 'nette' ? 'nette' : 'fluide'; })();
let reh = null;
// caméra uniquement si on l'a demandée (paramètre ?mode=cam ou dernier choix du joueur) : jamais allumée par défaut
const START_MODE = (() => { const q = URLQ.get('mode'); if (q === 'cam' || q === 'mouse') return q; try { return localStorage.getItem('maestro-mode') === 'cam' && !MOBILE ? 'cam' : 'mouse'; } catch (_) { return 'mouse'; } })();
ui = buildUI({ embed: EMBED || SCN, scenario: SCN, mobile: MOBILE, setPrio: p => setPrio(p), preload: () => preloadTracking(), onPreload, rehearse: m => { begin(m); reh && reh.start(m === 'cam'); }, firstTime: () => reh && reh.firstTime(), toggleDiag: () => window.__toggleDiag && window.__toggleDiag(), startMode: START_MODE, /* jamais la caméra par défaut */ begin, setSection, padSample, hostRoom, joinRoom, loadStems, PIECES, toggleBeatMode: m => toggleBeatMode(m), replay: () => replay() });
reh = installRehearsal({ setSection });
if (!S.beatMode) S.beatMode = beatModeDefault(); ui.syncBeatMode(); applyRoleUI();
// téléphone : une petite vibration à chaque temps battu (Android)
on('ictus', () => { if (MOBILE && navigator.vibrate) try { navigator.vibrate(12); } catch (_) { } });
translateMaquette();
const GPU = DISPLAY === 'console' ? { kind: 'inconnue' } : installDiag();
// la maquette s'ouvre en « Ultra 4K » (jusqu'à 3× la définition de l'écran) : « Haute » dès le chargement
// téléphone / tablette : profil allégé d'emblée (Éco à 90 % de définition, ajustée ensuite ; ombres une image sur six)
if (MOBILE) {
  document.body.classList.add('m-mobile'); window.__shadowEvery = 6;
  // la définition peut monter jusqu'à celle de l'écran (×2 à ×3 sur téléphone) ; départ ≈ 1,25 px par point
  window.__ecoMax = Math.min(3, devicePixelRatio || 1); window.__ecoScale = Math.min(1, 1.25 / window.__ecoMax);
  applyPrio();
}
if (DISPLAY !== 'console') { const fq = URLQ.get('q'); try { window.__q && window.__q(QL.includes(fq) ? fq : QMAN.manual || startQuality()); } catch (_) { } }
if (URLQ.get('room') && S.role !== 'solo') (URLQ.get('host') === '1' ? hostRoom : joinRoom)(S.role, URLQ.get('room')).catch(() => { });
addEventListener('keydown', e => {
  // menu-scénario ouvert : ses touches (Entrée, Échap, ← →) d'abord, rien n'atteint la salle ni la console derrière
  if (document.getElementById('mScn')) { if (!e.ctrlKey && !e.metaKey && window.__scnKey) window.__scnKey(e); e.stopImmediatePropagation(); return; }
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return;
  if ((e.key === 'j' || e.key === 'J') && S.started && S.role !== 'regie') { if (!e.repeat) ictus(nowS()); e.stopPropagation(); }
  if ((e.key === 't' || e.key === 'T') && S.role !== 'regie' && !e.repeat) { toggleBeatMode(); e.stopPropagation(); }
  if ((e.key === 'i' || e.key === 'I') && !e.repeat) { document.body.classList.toggle('m-hudfull'); }
  if ((e.key === 'l' || e.key === 'L') && S.role !== 'regie' && DISPLAY !== 'console' && !e.repeat) toggleLightStyle();   // Concert ↔ Spectacle
  if (e.key === 'Escape' && !document.getElementById('mScn')) { if (EMBED || SCN) ui.toggleStart(); else $('mModal').hidden = !$('mModal').hidden; }
  // chef / seul : les raccourcis de la console lumière (chiffres, espace = flash, B = noir, S = stroboscope…)
  // n'agissent pas — ils appartiennent à l'ingénieur lumière
  if (S.role !== 'regie' && DISPLAY !== 'console' && (/^Digit|^Numpad[0-9]/.test(e.code) || e.code === 'Space' || ['Enter', 'Backspace'].includes(e.key) || /^[bseglmp]$/i.test(e.key))) { e.stopImmediatePropagation(); if (e.code === 'Space') e.preventDefault(); }
}, true);
if (URLQ.get('twoscreens') === '1' && $('mTwo')) $('mTwo').checked = true;   // régie deux écrans demandée par l'accueil en ligne
if (bc) bridgeWindows(bc);
if (DISPLAY === 'console') {          // second écran : la console seule, sans 3D ni son
  document.body.classList.add('m-console'); $('mModal').hidden = true;
  const con = document.getElementById('console'); if (con) con.classList.remove('closed');
  try { window.__q && window.__q('fluide'); } catch (_) { }
  document.title = L('Régie lumière — console', 'Lighting desk — console');
}
function toggleBeatMode(m) {
  setBeatMode(m || ((S.beatMode || beatModeDefault()) === 'mesure' ? 'temps' : 'mesure'));
  ui.syncBeatMode();
  if (S.started) toast(S.beatMode === 'mesure' ? L(`Battue à la mesure : un geste par mesure (${meter()} temps).`, `Beating in bars: one gesture per bar (${meter()} beats).`) : L('Battue par temps : un geste par temps.', 'Beating in beats: one gesture per beat.'), 3200);
}
function replay() { resetMusic(); resetScore(); S.lastIctus = nowS(); S.ignoreGap = true; S.rate = S.targetRate = 1; S.corr = 1; S.prepT = 0; LIGHT.look = null; ui.hideEnd(); toast(L('Nouvelle prise : levée, puis attaque.', 'New take: upbeat, then downbeat.')); }
on('ended', () => setTimeout(() => { if (S.phase === 'finished') ui.showEnd(); }, 2200));   // (pas d'écran de fin par-dessus une nouvelle prise lancée entre-temps)
// à la mesure : si le geste dessine aussi les autres temps, on l'explique une fois (ils sont reconnus et ignorés)
on('subbeat', () => { if ((S.subN || 0) === 6 && !S.subTold) { S.subTold = true; toast(L(`À la mesure, seul le premier temps compte : vos temps 2${meter() > 3 ? ', 3 et 4' : ' et 3'} sont reconnus et ignorés.`, `Conducting in bars, only the downbeat counts: your beats 2${meter() > 3 ? ', 3 and 4' : ' and 3'} are recognised and ignored.`), 5000, 0); } });
/* ---------- menu-scénario ---------- */
if (SCN) {
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem('maestro-scn') || 'null'); sessionStorage.removeItem('maestro-scn'); } catch (_) { }
  const invited = URLQ.get('room') && (S.role === 'chef' || S.role === 'regie');
  // lien direct depuis le programme du site (« Écouter le concert » / « Diriger ») : rôle et morceau déjà choisis
  const direct = EMBED && !URLQ.get('room') && URLQ.get('piece') && (S.role === 'listen' || S.role === 'solo');
  startScenario({
    pieces: PIECES, current: PIECE.id, mode: START_MODE, room: URLQ.get('room') || '',
    resumeAt: saved ? saved.step : invited ? 'miroir' : direct ? (S.role === 'listen' ? 'porte' : 'miroir') : null,
    restore: () => (saved && saved.choice) || (direct ? { role: S.role, piece: PIECE.id, mode: START_MODE, beat: S.beatMode, level: S.level, prio: S.prio, room: '', twoScreens: false } : null) || (invited ? { role: S.role, piece: PIECE.id, mode: START_MODE, beat: S.beatMode, level: S.level, prio: S.prio, room: URLQ.get('room'), host: URLQ.get('host') === '1' } : null),
    save: (choice, step) => { try { sessionStorage.setItem('maestro-scn', JSON.stringify({ choice: choice || null, step: step || 'loge' })); } catch (_) { } },
    reloadPiece: id => { const u = new URL(location.href); u.searchParams.set('piece', id); location.href = u.toString(); },
    setBeat: v => { setBeatMode(v); ui.syncBeatMode(); },
    setLevel: v => { S.level = v; try { localStorage.setItem('maestro-level', v); } catch (_) { } },
    setPrio: p => setPrio(p),
    preload: () => preloadTracking(),
    hostRoom: (role, code) => { S.role = role; return hostRoom(role, code); },
    roomInfo: () => (NET.code ? L(`Salle ${NET.code} · `, `Room ${NET.code} · `) + (NET.conn ? L('connectée', 'connected') : L('en attente de l’autre poste', 'waiting for the other PC')) : ''),
    ready: () => !!window.__musReady,
    apply: c => {
      if (c.role === 'solo' || c.role === 'chef') { try { localStorage.setItem('maestro-mode', c.mode); } catch (_) { } }
      S.role = c.role; if (c.beat) setBeatMode(c.beat); if (c.level) S.level = c.level; ui.syncBeatMode(); applyRoleUI();
      if ((c.role === 'chef' || c.role === 'regie') && c.room && !c.host && !NET.code) joinRoom(c.role, c.room).catch(() => { });
    },
    begin: (c, rehearsal) => {
      if (c.role === 'listen') { S.role = 'solo'; begin('auto'); }
      else if (c.role === 'regie') begin('regie', { twoScreens: c.twoScreens, solo: !String(c.room || '').trim() && !NET.code });   // sans code : l'orchestre joue seul
      else if (rehearsal) { begin(c.mode); reh.start(c.mode === 'cam'); }
      else begin(c.mode);
    }
  });
}
requestAnimationFrame(frame);
window.__maestro = { S, ictus, setSection, TRACK, begin, processResults, toggleBeatMode, replay, A, emit, cutoff, barLen };
