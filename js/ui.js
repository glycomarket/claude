/* =====================================================================
   INTERFACE — modale, panneau de réglages, HUD, raccourcis clavier,
   écran final avec bilan de direction (précision, meilleure série, nuances).
   ===================================================================== */
import { $, S, SECTIONS, SEC_NAME, VALSE, clamp, nowS, toast, on } from './core.js';
import { A, initAudio, loadMix, loadStems, loadSynth, resetMusic, startPlaying, ictus, tuneUp, barLen, resetScore } from './audio.js';
import { setSection, startCamera, nuanceLabel } from './gestures.js';
import { replaceSectionWithGlb } from './musicians.js';

let hooks = { setQuality: () => { } };
export const setUIHooks = h => { hooks = { ...hooks, ...h }; };

export function begin(kind) {
  initAudio();
  if (A.ctx.state === 'suspended') A.ctx.resume();
  // déverrouillage audio (iOS) : on lance puis on met en pause tout de suite, en silence
  const el = A.els[0];
  if (S.phase === 'finished' || kind === 'restart') { resetMusic(); S.phase = 'idle'; resetScore(); }
  if (el) { const p = el.play(); if (p) p.then(() => { if (S.phase !== 'playing') el.pause(); }).catch(() => { }); }
  $('modal').classList.add('hide');
  if (!S.started) { S.started = true; tuneUp(); }
  S.lastIctus = nowS();
  if (kind === 'auto') { setAuto(true); setTimeout(startPlaying, 900); }
  else { setAuto(false); toast(S.pattern === 1 ? 'Battez une mesure par geste (vers le bas, rebond) : le premier temps lance l’orchestre.' : 'Passez par les temps 1, 2, 3 : le premier lance l’orchestre.', 5200); }
  if (kind === 'cam') startCamera();
}
export function setAuto(v) { S.auto = v; $('bAuto').textContent = 'Pilote auto : ' + (v ? 'oui' : 'non'); $('bAuto').classList.toggle('green', v); if (v && S.started && S.phase !== 'playing' && S.phase !== 'finished') startPlaying(); }
function setPattern(n) { S.pattern = n; S.intervals = []; S.lastNode = -1; $('bPat1').classList.toggle('green', n === 1); $('bPat3').classList.toggle('green', n === 3); }

export function initUI() {
  $('goTouch').onclick = () => begin(S.phase === 'finished' ? 'restart' : 'touch');
  $('goCam').onclick = () => begin(S.phase === 'finished' ? 'restart' : 'cam');
  $('goAuto').onclick = () => begin(S.phase === 'finished' ? 'restart' : 'auto');
  $('menuBtn').onclick = () => $('panel').classList.toggle('open');
  $('closePanel').onclick = () => $('panel').classList.remove('open');
  $('bCam').onclick = () => { initAudio(); startCamera(); };
  $('bAuto').onclick = () => setAuto(!S.auto);
  $('bPat1').onclick = () => setPattern(1);
  $('bPat3').onclick = () => setPattern(3);
  $('bSwap').onclick = () => { S.swap = !S.swap; $('bSwap').textContent = 'Inverser les mains : ' + (S.swap ? 'oui' : 'non'); };
  $('bRestart').onclick = () => { if (!A.ctx) return; resetMusic(); resetScore(); S.lastIctus = nowS(); if (S.auto) startPlaying(); toast('Retour au début de la valse.'); };
  document.querySelectorAll('.chip').forEach(c => c.onclick = e => { e.stopPropagation(); setSection(c.dataset.sec); });
  const bindRange = (id, out, key) => { $(id).oninput = e => { S[key] = +e.target.value; $(out).textContent = (+e.target.value).toFixed(key === 'smooth' ? 2 : 1); }; };
  bindRange('rSens', 'vSens', 'sens'); bindRange('rAmp', 'vAmp', 'ampScale'); bindRange('rSmooth', 'vSmooth', 'smooth');
  $('sSource').onchange = e => { initAudio(); const v = e.target.value; if (v === 'files') $('fAudio').click(); else if (v === 'synth') loadSynth(); else { loadMix(VALSE.url, VALSE); toast('Source : La Valse de Noël.'); } if (S.auto && S.started) setTimeout(startPlaying, 200); };
  $('fAudio').onchange = e => {
    const files = [...e.target.files]; if (!files.length) return; initAudio();
    if (files.length === 1) { loadMix(URL.createObjectURL(files[0]), null); toast('Source : ' + files[0].name); }
    else loadStems(files.slice(0, 4));
  };
  $('fGlb').onchange = e => { const f = e.target.files[0]; if (f) replaceSectionWithGlb($('sGlbSec').value, URL.createObjectURL(f)); };
  $('sQual').value = S.quality;
  $('sQual').onchange = e => hooks.setQuality(e.target.value);
  ['panel', 'chips', 'menuBtn', 'modal', 'cam'].forEach(id => $(id).addEventListener('pointerdown', e => e.stopPropagation()));

  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key;
    if (['1', '2', '3', '4'].includes(k)) setSection(SECTIONS[+k - 1]);
    else if (k === '0' || k === ' ') { e.preventDefault(); setSection('tutti'); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); S.railDb = clamp((nowS() < S.railHold ? S.railDb : S.db) + (k === 'ArrowUp' ? 2 : -2), -18, 3); S.railHold = nowS() + 4; }
    else if ((k === 'Enter' || k === 'b' || k === 'B') && S.started) { e.preventDefault(); ictus(nowS()); }
    else if (k === 'Escape') $('panel').classList.remove('open');
    else if (k === 'm' || k === 'M') $('panel').classList.toggle('open');
    else if (k === 'a' || k === 'A') { if (S.started) setAuto(!S.auto); }
  });

  on('ended', () => setTimeout(() => {
    const acc = S.scored ? Math.round(S.accSum / S.scored * 100) : null;
    $('card').querySelector('.kicker').textContent = 'Tonnerre d’applaudissements';
    $('card').querySelector('h1').textContent = 'Bravo, Maestro !';
    $('card').querySelector('p').textContent = acc != null && !S.auto
      ? `Précision de votre battue : ${acc} % · meilleure série : ${S.bestCombo} temps · nuances de ${nuanceLabel(S.dbMin)} à ${nuanceLabel(S.dbMax)}. La salle est debout : on remet ça ?`
      : 'La salle est debout. Voulez-vous diriger la Valse de Noël une nouvelle fois ?';
    $('goTouch').textContent = 'Rediriger la valse';
    $('modal').classList.remove('hide');
  }, 3800));
}

let hudT = 0;
export function updateHUD(now) {
  if (S.phase === 'playing') { S.dbMin = Math.min(S.dbMin, S.db); S.dbMax = Math.max(S.dbMax, S.db); }
  if (now - hudT < .1) return; hudT = now;
  const bpm = Math.round(60 * S.rate / barLen() * (S.pattern === 3 ? 3 : 1));
  $('hTempo').textContent = bpm + ' BPM';
  $('hTempo').title = '♩ = ' + Math.round(180 * S.rate);
  $('hDyn').textContent = nuanceLabel(S.db);
  $('hSec').textContent = SEC_NAME[S.section] + (S.section !== 'tutti' ? ' · solo' : '');
  const st = { idle: ['Attend', '#d9c3a3'], playing: ['Joue', '#4fd17e'], fermata: ["Point d'orgue", '#f1c66b'], paused: ['En pause', '#e0796f'], finished: ['Bravo !', '#f1c66b'] }[S.phase];
  $('hState').innerHTML = `<span id="state-dot" style="background:${st[1]}"></span>`; $('hState').append(st[0]);
  const acc = S.scored ? Math.round(S.accSum / S.scored * 100) : null;
  $('hAcc').textContent = S.auto ? 'auto' : acc == null ? '—' : acc + ' %';
  $('hCombo').textContent = !S.auto && S.combo >= 3 ? '×' + S.combo : '';
  const pct = (S.db + 18) / 21 * 100; $('fill').style.height = pct + '%'; $('knob').style.bottom = pct + '%';
}
