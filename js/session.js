/* =====================================================================
   SESSION À DEUX — rôles et synchronisation
   - « Pupitre complet » : un seul PC (direction + console lumière au clavier L).
   - « Chef d'orchestre » : dirige ; diffuse tempo, temps, nuance, pupitre,
     coupure ; reçoit et affiche la lumière et l'écran de la régie.
   - « Ingénieur lumière » : entend l'orchestre qui SUIT le chef (horloge
     musicale recalée en continu), pilote poursuites, couleurs, flash,
     stroboscope, blackout, faisceaux et l'écran motorisé (photo compressée).
   ===================================================================== */
import { $, S, PIECE, SECTIONS, SEC_NAME, clamp, nowS, toast, on, URLQ } from './core.js';
import { A, startPlaying, aPause, applySection } from './audio.js';
import { setSection } from './gestures.js';
import { DMX } from './lighting.js';
import { NET, hostRoom, joinRoom, send, onNet, compressPhoto, keepAwake, leaveRoom } from './network.js';

let lastSent = 0;
export function initSession(begin) {
  // ---------- accueil : choix du poste ----------
  const roleBtns = document.querySelectorAll('#roles button');
  const setRole = r => { S.role = r; roleBtns.forEach(b => b.classList.toggle('on', b.dataset.role === r)); $('netBox').hidden = r === 'solo'; $('goTouch').hidden = $('goCam').hidden = r === 'regie'; $('goAuto').textContent = r === 'regie' ? 'Entrer en régie lumière' : 'Écouter le concert (pilote auto)'; };
  roleBtns.forEach(b => b.onclick = () => setRole(b.dataset.role));
  setRole(URLQ.get('role') || 'solo');
  $('roomCode').value = URLQ.get('room') || '';
  $('bCreate').onclick = async () => { keepAwake(); try { const c = await hostRoom(S.role, $('roomCode').value); $('roomCode').value = c; copy(c); } catch (e) { toast(e.message); } };
  $('bJoin').onclick = async () => { keepAwake(); try { await joinRoom(S.role, $('roomCode').value); } catch (e) { toast(e.message); } };
  $('bCopy').onclick = () => copy($('roomCode').value);
  if (URLQ.get('room') && URLQ.get('role') && URLQ.get('role') !== 'solo') (URLQ.get('host') === '1' ? hostRoom : joinRoom)(URLQ.get('role'), URLQ.get('room')).catch(() => { });

  // ---------- console lumière ----------
  buildConsole();
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'l' || e.key === 'L') toggleConsole();
    if (S.role !== 'regie' && $('regie').hidden) return;
    if (e.key === 'f' || e.key === 'F') flash();
    if (e.key === 'x' || e.key === 'X') { DMX.blackout = !DMX.blackout; dmxChanged(); }
  });

  // ---------- réseau : messages ----------
  onNet('open', () => { if (S.role === 'regie') { send({ t: 'dmx', d: dmxState() }); if (DMX.img) send({ t: 'img', data: DMX.img }); } else broadcast(true); });
  onNet('hello', m => { if (S.role === 'regie' && m.piece && m.piece !== PIECE.id) reloadPiece(m.piece); });
  onNet('m', m => follow(m));
  onNet('beat', () => { if (S.role === 'regie') { S.flash = 1; S.beatN = (S.beatN || 0) + 1; } });
  onNet('dmx', m => { Object.assign(DMX, m.d); syncConsole(); });
  onNet('img', m => { DMX.img = m.data || null; syncConsole(); });
  on('ictus', () => { if (S.role === 'chef') send({ t: 'beat', clk: S.musicClock }); });
  on('section', () => broadcast(true));
  on('cutoff', () => broadcast(true));
  setInterval(() => broadcast(false), 50);
  return { setRole };
}
const copy = c => { if (!c) return; Promise.resolve().then(() => navigator.clipboard.writeText(c)).then(() => toast('Code ' + c + ' copié : donnez-le à l’autre PC.', 3500)).catch(() => toast('Code de salle : ' + c + ' — donnez-le à l’autre PC.', 5000)); };
function reloadPiece(id) {
  const u = new URL(location.href); u.searchParams.set('piece', id); u.searchParams.set('role', 'regie'); u.searchParams.set('room', NET.code); u.searchParams.set('host', NET.host ? '1' : '0');
  toast('Le chef dirige un autre morceau : chargement…'); setTimeout(() => location.href = u.toString(), 600);
}

// Chef → régie : état musical 20×/s (et immédiatement sur un changement)
function broadcast(force) {
  if (S.role !== 'chef' || !NET.conn) return;
  const t = performance.now(); if (!force && t - lastSent < 45) return; lastSent = t;
  send({ t: 'm', clk: S.musicClock, rate: S.rate, ph: S.phase, sec: S.section, db: S.db, piece: PIECE.id, ts: t });
}
// Régie : l'orchestre local suit le chef (vitesse, horloge, phase, pupitre, nuance)
function follow(m) {
  if (S.role !== 'regie') return;
  if (m.piece && m.piece !== PIECE.id) return reloadPiece(m.piece);
  S.remote = true; S.auto = false;
  const lat = (NET.rtt || 40) / 2000;                                 // demi-aller-retour (s)
  const target = m.clk + (m.ph === 'playing' ? lat * m.rate : 0);
  S.targetRate = m.rate;
  if (m.ph === 'playing' && S.phase !== 'playing' && S.started) startPlaying();
  if ((m.ph === 'paused' || m.ph === 'idle') && S.phase === 'playing') { aPause(); S.phase = 'paused'; if (A.fadeG) A.fadeG.gain.setTargetAtTime(0, A.ctx.currentTime, .08); }
  if (m.ph === 'fermata') S.phase = 'fermata';
  const diff = target - S.musicClock;
  if (Math.abs(diff) > .25) { A.els.forEach(e => { try { e.currentTime = Math.max(0, target); } catch (_) { } }); S.musicClock = target; }
  else { S.corr = clamp(1 + diff * .6, .92, 1.08); S.corrT = .3; }
  if (m.sec !== S.section) setSection(m.sec);
  S.railDb = m.db; S.railHold = nowS() + .5;
}

/* ---------- Console DMX ---------- */
const COLORS = [['Ambre', '#ffd08a'], ['Blanc', '#fff4e6'], ['Bleu nuit', '#5a7dff'], ['Rouge Noël', '#ff3b3b'], ['Vert sapin', '#35d07f'], ['Violet', '#b46bff'], ['Or', '#ffbf3c'], ['Rose', '#ff7ab8']];
const dmxState = () => { const { img, ...d } = DMX; return d; };
function dmxChanged() { DMX.rev++; syncConsole(); if (S.role === 'regie' || NET.conn) send({ t: 'dmx', d: dmxState() }); }
function flash() { DMX.flash = 1; dmxChanged(); }
export function toggleConsole(force) { const el = $('regie'); el.hidden = force === undefined ? !el.hidden : !force; }
function buildConsole() {
  const spots = [...SECTIONS, 'chef'];
  $('dmxSpots').innerHTML = spots.map(s => `<button data-spot="${s}" aria-pressed="true">${s === 'chef' ? 'Chef' : SEC_NAME[s]}</button>`).join('');
  $('dmxColors').innerHTML = COLORS.map(([n, c]) => `<button data-col="${c}" title="${n}"><span style="background:${c}"></span>${n}</button>`).join('');
  document.querySelectorAll('#dmxSpots button').forEach(b => b.onclick = () => { DMX.spots[b.dataset.spot] = !DMX.spots[b.dataset.spot]; dmxChanged(); });
  document.querySelectorAll('#dmxColors button').forEach(b => b.onclick = () => { DMX.color = b.dataset.col; dmxChanged(); });
  $('dmxMaster').oninput = e => { DMX.master = +e.target.value; dmxChanged(); };
  $('dmxBeams').oninput = e => { DMX.beams = +e.target.value; dmxChanged(); };
  $('dmxFlash').onpointerdown = flash;
  $('dmxStrobe').onclick = () => { DMX.strobe = !DMX.strobe; dmxChanged(); };
  $('dmxBlack').onclick = () => { DMX.blackout = !DMX.blackout; dmxChanged(); };
  $('dmxScreen').onclick = () => { DMX.screenDown = !DMX.screenDown; dmxChanged(); };
  $('dmxPhoto').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { DMX.img = await compressPhoto(f); DMX.screenDown = true; dmxChanged(); send({ t: 'img', data: DMX.img }); toast('Photo envoyée sur l’écran (' + Math.round(DMX.img.length / 1024) + ' Ko).', 2500); }
    catch (err) { toast('Photo illisible : ' + err.message); }
  };
  $('dmxClose').onclick = () => toggleConsole(false);
  syncConsole();
}
function syncConsole() {
  document.querySelectorAll('#dmxSpots button').forEach(b => b.setAttribute('aria-pressed', DMX.spots[b.dataset.spot] ? 'true' : 'false'));
  document.querySelectorAll('#dmxColors button').forEach(b => b.setAttribute('aria-pressed', DMX.color === b.dataset.col ? 'true' : 'false'));
  $('dmxMaster').value = DMX.master; $('dmxBeams').value = DMX.beams;
  $('dmxStrobe').setAttribute('aria-pressed', DMX.strobe); $('dmxBlack').setAttribute('aria-pressed', DMX.blackout);
  $('dmxScreen').textContent = DMX.screenDown ? '▲ Remonter l’écran' : '▼ Descendre l’écran';
}
