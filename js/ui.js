/* =====================================================================
   INTERFACE — accueil (choix du morceau, du mode, de la vue), panneau de
   réglages à onglets, HUD, visionneuse de partition synchronisée,
   raccourcis clavier, bilan final.
   ===================================================================== */
import { $, S, PIECE, SECTIONS, SEC_NAME, clamp, nowS, toast, on } from './core.js';
import { PIECES, pageAt, asset } from './pieces.js';
import { A, initAudio, loadMix, loadStems, loadSynth, resetMusic, startPlaying, ictus, tuneUp, currentBPM, resetScore, meter } from './audio.js';
import { setSection, startCamera, nuanceLabel } from './gestures.js';
import { replaceSectionWithGlb, setConductorPage } from './musicians.js';
import { VIEWS, cycleView } from './cameraRig.js';
import { initSession, toggleConsole } from './session.js';
import { keepAwake, NET } from './network.js';

let hooks = { setQuality: () => { } };
export const setUIHooks = h => { hooks = { ...hooks, ...h }; };
const SC = { page: 0, follow: true, shown: -1 };

export function begin(kind) {
  initAudio(); keepAwake();
  if (A.ctx.state === 'suspended') A.ctx.resume();
  if (S.role === 'regie' && kind !== 'restart') kind = 'listen';
  const el = A.els[0];                                     // déverrouillage audio (iOS)
  if (S.phase === 'finished' || kind === 'restart') { resetMusic(); S.phase = 'idle'; resetScore(); }
  if (el) { const p = el.play(); if (p) p.then(() => { if (S.phase !== 'playing') el.pause(); }).catch(() => { }); }
  $('modal').classList.add('hide');
  if (!S.started) { S.started = true; tuneUp(); }
  S.lastIctus = nowS();
  if (kind === 'listen') {   // ingénieur lumière : l'orchestre suit le chef distant
    S.remote = true; S.auto = false; document.body.classList.add('role-regie'); setView('balcon'); toggleConsole(true);
    toast(NET_HINT(), 6000);
  }
  else if (kind === 'auto') { setAuto(true); setTimeout(startPlaying, 900); }
  else { setAuto(false); toast(S.pattern === 1 ? `Un geste vers le bas puis un rebond = ${PIECE.oneUnit > 1 ? 'une mesure' : 'un temps'}. Le premier geste lance l’orchestre ; accélérez ou ralentissez, il vous suit.` : `Passez par les temps 1 à ${meter()} : le premier lance l’orchestre.`, 6000); }
  if (kind === 'cam') startCamera();
}
export function setAuto(v) { S.auto = v; $('bAuto').textContent = 'Pilote auto : ' + (v ? 'oui' : 'non'); $('bAuto').classList.toggle('green', v); if (v && S.started && S.phase !== 'playing' && S.phase !== 'finished') startPlaying(); }
function setPattern(p) {
  S.pattern = p === 'm' ? meter() : 1; S.intervals = []; S.lastNode = -1;
  document.querySelectorAll('#segPattern button').forEach(b => b.classList.toggle('on', (b.dataset.p === 'm') === (S.pattern !== 1)));
}
function setView(v) {
  S.view = v; $('viewName').textContent = VIEWS[v].split(' (')[0];
  document.querySelectorAll('#segView button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('sViewStart').value = v;
}
const NET_HINT = () => 'Régie lumière : projecteurs, couleurs, flash (F), blackout (X) et écran motorisé. La musique suit le chef d’orchestre dès qu’il bat la mesure.';
const switchPiece = id => { if (id === PIECE.id) return; const u = new URL(location.href); u.searchParams.set('piece', id); u.searchParams.set('view', S.view); u.searchParams.set('q', S.quality); if (NET.code) { u.searchParams.set('room', NET.code); u.searchParams.set('role', S.role); u.searchParams.set('host', NET.host ? '1' : '0'); } location.href = u.toString(); };

export function initUI() {
  initSession(begin);
  // --- identité du morceau ---
  $('brandSub').textContent = `${PIECE.title.replace('…', '')} · ${PIECE.meter}/4`;
  document.title = 'Philharmonie de Noël — ' + PIECE.title;
  // cartes de morceaux (accueil) et liste (réglages)
  $('pieces').innerHTML = Object.values(PIECES).map(p => `<button class="piece${p.id === PIECE.id ? ' on' : ''}" data-piece="${p.id}">${p.score ? '<span class="tag">partition</span>' : ''}<b>${p.title}</b><small>${p.subtitle}<br>${p.composer}</small></button>`).join('');
  document.querySelectorAll('.piece').forEach(b => b.onclick = () => switchPiece(b.dataset.piece));
  $('sPiece').innerHTML = Object.values(PIECES).map(p => `<option value="${p.id}"${p.id === PIECE.id ? ' selected' : ''}>${p.title}</option>`).join('');
  $('sPiece').onchange = e => switchPiece(e.target.value);
  // pupitres (libellés propres à l'effectif)
  $('chips').innerHTML = `<button class="chip on" data-sec="tutti">Tutti</button>` + SECTIONS.map(s => `<button class="chip" data-sec="${s}"><span class="sw" style="background:${PIECE.colors[s]}"></span>${SEC_NAME[s]}</button>`).join('');
  $('sGlbSec').innerHTML = SECTIONS.map(s => `<option value="${s}">Pupitre : ${SEC_NAME[s]}</option>`).join('');
  $('unitName').textContent = PIECE.oneUnit > 1 ? 'mesure' : 'temps'; $('meterN').textContent = PIECE.meter;
  if (!PIECE.synth) $('sSource').querySelector('[value=synth]').disabled = true;
  // vues
  $('segView').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button data-v="${k}">${v}</button>`).join('');
  $('sViewStart').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  document.querySelectorAll('#segView button').forEach(b => b.onclick = () => setView(b.dataset.v));
  $('sViewStart').onchange = e => setView(e.target.value);
  $('viewBtn').onclick = () => { setView(cycleView()); toast('Vue : ' + VIEWS[S.view], 1800); };
  setView(VIEWS[S.view] ? S.view : 'chef');
  // onglets
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => { document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t)); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t.dataset.tab)); });

  $('goTouch').onclick = () => begin(S.phase === 'finished' ? 'restart' : 'touch');
  $('goCam').onclick = () => begin(S.phase === 'finished' ? 'restart' : 'cam');
  $('goAuto').onclick = () => begin(S.phase === 'finished' ? 'restart' : S.role === 'regie' ? 'listen' : 'auto');
  $('menuBtn').onclick = () => $('panel').classList.toggle('open');
  $('closePanel').onclick = () => $('panel').classList.remove('open');
  $('bCam').onclick = () => { initAudio(); startCamera(); };
  $('bAuto').onclick = () => setAuto(!S.auto);
  document.querySelectorAll('#segPattern button').forEach(b => b.onclick = () => setPattern(b.dataset.p));
  $('bSwap').onclick = () => { S.swap = !S.swap; $('bSwap').textContent = 'Inverser les mains : ' + (S.swap ? 'oui' : 'non'); };
  $('bRestart').onclick = () => { if (!A.ctx) return; resetMusic(); resetScore(); S.lastIctus = nowS(); if (S.auto) startPlaying(); toast('Retour au début.'); };
  $('bGuide').onclick = () => { S.showGuide = !S.showGuide; $('bGuide').textContent = 'Guide de battue : ' + (S.showGuide ? 'oui' : 'non'); $('bGuide').classList.toggle('green', S.showGuide); };
  $('bScoreT').onclick = toggleScore;
  document.querySelectorAll('.chip').forEach(c => c.onclick = e => { e.stopPropagation(); setSection(c.dataset.sec); });
  const bindRange = (id, out, key) => { $(id).oninput = e => { S[key] = +e.target.value; $(out).textContent = (+e.target.value).toFixed(key === 'smooth' ? 2 : 1); }; };
  bindRange('rSens', 'vSens', 'sens'); bindRange('rAmp', 'vAmp', 'ampScale'); bindRange('rSmooth', 'vSmooth', 'smooth');
  $('sSource').onchange = e => { initAudio(); const v = e.target.value; if (v === 'files') $('fAudio').click(); else if (v === 'synth') loadSynth(); else { loadMix(PIECE.url, PIECE); toast('Source : ' + PIECE.title); } if (S.auto && S.started) setTimeout(startPlaying, 200); };
  $('fAudio').onchange = e => {
    const files = [...e.target.files]; if (!files.length) return; initAudio();
    if (files.length === 1) { loadMix(URL.createObjectURL(files[0]), null); toast('Source : ' + files[0].name); }
    else loadStems(files.slice(0, 4));
  };
  $('fGlb').onchange = e => { const f = e.target.files[0]; if (f) replaceSectionWithGlb($('sGlbSec').value, URL.createObjectURL(f)); };
  $('sQual').value = S.quality; $('sQualStart').value = S.quality;
  $('sQual').onchange = e => { $('sQualStart').value = e.target.value; hooks.setQuality(e.target.value); };
  $('sQualStart').onchange = e => { $('sQual').value = e.target.value; hooks.setQuality(e.target.value, true); };
  ['panel', 'chips', 'menuBtn', 'viewBtn', 'modal', 'cam', 'score'].forEach(id => $(id).addEventListener('pointerdown', e => e.stopPropagation()));

  // --- partition synchronisée ---
  if (PIECE.score) {
    $('scoreTitle').textContent = PIECE.title;
    $('scorePrev').onclick = () => { SC.follow = false; showPage(SC.page - 1); };
    $('scoreNext').onclick = () => { SC.follow = false; showPage(SC.page + 1); };
    $('scoreFollow').onclick = () => { SC.follow = !SC.follow; $('scoreFollow').classList.toggle('on', SC.follow); };
    $('scoreImgWrap').onclick = () => $('score').classList.toggle('big');
    showPage(0); $('score').classList.toggle('on', S.showScore);
  } else { $('bScoreT').disabled = true; $('bScoreT').textContent = 'Partition : —'; }

  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key;
    if (['1', '2', '3', '4'].includes(k)) setSection(SECTIONS[+k - 1]);
    else if (k === '0' || k === ' ') { e.preventDefault(); setSection('tutti'); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); S.railDb = clamp((nowS() < S.railHold ? S.railDb : S.db) + (k === 'ArrowUp' ? 2 : -2), -18, 3); S.railHold = nowS() + 4; }
    else if ((k === 'Enter' || k === 'b' || k === 'B') && S.started) { e.preventDefault(); ictus(nowS()); }
    else if (k === 'Escape') { $('panel').classList.remove('open'); $('score').classList.remove('big'); }
    else if (k === 'm' || k === 'M') $('panel').classList.toggle('open');
    else if (k === 'a' || k === 'A') { if (S.started) setAuto(!S.auto); }
    else if (k === 'v' || k === 'V') { setView(cycleView()); toast('Vue : ' + VIEWS[S.view], 1800); }
    else if (k === 'p' || k === 'P') toggleScore();
  });

  on('ended', () => setTimeout(() => {
    const acc = S.scored ? Math.round(S.accSum / S.scored * 100) : null;
    $('card').querySelector('.kicker').textContent = 'Tonnerre d’applaudissements';
    $('cardTitle').textContent = 'Bravo, Maestro !';
    $('cardText').textContent = acc != null && !S.auto
      ? `Précision de votre battue : ${acc} % · meilleure série : ${S.bestCombo} temps · tempo de ♩ ${Math.round(S.bpmMin)} à ${Math.round(S.bpmMax)} · nuances de ${nuanceLabel(S.dbMin)} à ${nuanceLabel(S.dbMax)}. On remet ça, ou un autre morceau ?`
      : 'La salle est debout. Rejouer, ou choisir un autre morceau ?';
    $('goTouch').textContent = 'Rediriger';
    $('modal').classList.remove('hide');
  }, 3800));
}
function toggleScore() { if (!PIECE.score) return; S.showScore = !S.showScore; $('score').classList.toggle('on', S.showScore); $('bScoreT').textContent = 'Partition : ' + (S.showScore ? 'oui' : 'non'); $('bScoreT').classList.toggle('green', S.showScore); }
function showPage(p) {
  const n = PIECE.score.pages.length; p = clamp(p, 0, n - 1); SC.page = p;
  if (SC.shown !== p) { $('scoreImg').src = asset(PIECE.score.pages[p]); SC.shown = p; }
  $('scorePage').textContent = `${p + 1} / ${n}`;
  setConductorPage(p);
}

let hudT = 0;
export function updateHUD(now) {
  if (S.phase === 'playing') {
    S.dbMin = Math.min(S.dbMin, S.db); S.dbMax = Math.max(S.dbMax, S.db);
    const b = currentBPM(); S.bpmMin = Math.min(S.bpmMin ?? 999, b); S.bpmMax = Math.max(S.bpmMax ?? 0, b);
  }
  if (now - hudT < .1) return; hudT = now;
  const bpm = Math.round(currentBPM());
  $('hTempo').textContent = '♩ = ' + bpm;
  $('hTempo').title = 'Vitesse : ×' + S.rate.toFixed(2);
  $('hDyn').textContent = nuanceLabel(S.db);
  $('hSec').textContent = SEC_NAME[S.section] + (S.section !== 'tutti' ? ' · solo' : '');
  const st = { idle: ['Attend', '#d9c3a3'], playing: ['Joue', '#4fd17e'], fermata: ["Point d'orgue", '#f1c66b'], paused: ['En pause', '#e0796f'], finished: ['Bravo !', '#f1c66b'] }[S.phase];
  $('hState').innerHTML = `<span id="state-dot" style="background:${st[1]}"></span>`; $('hState').append(st[0]);
  const acc = S.scored ? Math.round(S.accSum / S.scored * 100) : null;
  $('hAcc').textContent = S.auto ? 'auto' : acc == null ? '—' : acc + ' %';
  $('hCombo').textContent = !S.auto && S.combo >= 3 ? '×' + S.combo : '';
  const pct = (S.db + 18) / 21 * 100; $('fill').style.height = pct + '%'; $('knob').style.bottom = pct + '%';
  if (PIECE.score) {
    const t = S.musicClock, part = (PIECE.parts || []).filter(p => t >= p[0]).pop();
    $('scorePart').textContent = part ? part[1] : '';
    if (SC.follow && A.mode !== 'stems' && A.meta === PIECE) showPage(pageAt(PIECE, t));
  }
}
