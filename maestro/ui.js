/* Interface de la couche Maestro, posée par-dessus la maquette (styles préfixés « m »). */
import { S, PIECE, SECTIONS, SEC_NAME, clamp, nowS, toast, on } from '../js/core.js';
import { A, currentBPM, musicPhase } from '../js/audio.js';
import { drawCameraHUD, TRACK } from '../js/tracking.js';
import { NET } from '../js/network.js';

export const $ = id => document.getElementById(id);
const nuance = db => db < -14 ? 'pp' : db < -9.5 ? 'p' : db < -5 ? 'mp' : db < -1.5 ? 'mf' : db < 1.5 ? 'f' : 'ff';

const CSS = `
#mDock{position:fixed;z-index:40;top:12px;right:12px;display:flex;gap:6px;align-items:stretch;font:500 13px Inter,system-ui,sans-serif;color:#f3e9df;pointer-events:none}
.mg{background:rgba(9,13,22,.72);border:1px solid #c9826c55;border-radius:12px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 8px 28px #0008}
#mHud{display:flex;padding:6px 4px}#mHud div{padding:0 10px;border-left:1px solid #ffffff18;min-width:64px}#mHud div:first-child{border:0}
#mHud small{display:block;font-size:10px;color:#d9b89c;letter-spacing:.04em;text-transform:uppercase}#mHud b{font:600 16px 'JetBrains Mono',monospace;color:#fde68a;white-space:nowrap}
#mOpen,#netStatus{pointer-events:auto;cursor:pointer;padding:0 14px;display:flex;align-items:center;gap:7px;font:600 14px Inter,sans-serif;color:#1a0f0b;background:linear-gradient(#fbbf24,#d97706);border:0;border-radius:12px}
#netStatus{background:rgba(9,13,22,.8);color:#f3e9df;font-weight:500;font-size:12px;border:1px solid #c9826c55}#netStatus span{width:9px;height:9px;border-radius:50%}
#mChips{position:fixed;z-index:39;left:50%;transform:translateX(-50%);top:70px;display:flex;gap:6px;padding:5px;pointer-events:auto}
#mChips button{min-height:36px;padding:0 12px;border-radius:18px;border:1px solid #c9826c55;background:#1a1311;color:#e5e7eb;font:500 13px Inter,sans-serif;cursor:pointer}
#mChips button.on{background:#c9826c;color:#1a0f0b;border-color:#c9826c}
#mGuide{position:fixed;inset:0;z-index:38;pointer-events:none;width:100%;height:100%}
#mPad{position:fixed;z-index:38;right:3vw;top:22vh;width:min(34vw,420px);height:46vh;border:1px dashed #fbbf2499;border-radius:20px;background:radial-gradient(ellipse at 50% 80%,#fbbf2418,#0000 70%);touch-action:none;cursor:crosshair}
#mPad span{position:absolute;left:0;right:0;bottom:10px;text-align:center;font:500 12px Inter,sans-serif;color:#fde68acc}
#cam{position:fixed;z-index:41;left:12px;top:86px;width:260px;height:195px;border-radius:12px;overflow:hidden;display:none}#cam.on{display:block}#cam canvas{width:100%;height:100%;display:block}
#mModal{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;background:radial-gradient(ellipse at center,#0006,#000c)}
#mCard{width:min(720px,100%);max-height:94vh;overflow:auto;padding:22px;color:#f3e9df;font:15px/1.45 Inter,sans-serif}
#mCard h1{font:600 clamp(28px,5vw,42px)/1.05 'Cormorant Garamond',serif;margin:0 0 4px;color:#fbbf24}#mCard .k{color:#d9b89c;font-size:13px;margin:0 0 14px}
#mCard h3{font:600 11px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#9ca3af;margin:14px 0 6px}
.mrow{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.mrow2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mopt{text-align:left;padding:10px 12px;border-radius:12px;border:1px solid #2a3342;background:#111827;color:#e5e7eb;cursor:pointer;font:500 14px Inter,sans-serif}
.mopt small{display:block;color:#9ca3af;font-size:12px;margin-top:2px}.mopt.on{border-color:#fbbf24;background:#2a1d0a;box-shadow:0 0 0 1px #fbbf2455}
.mnet{display:flex;gap:6px;flex-wrap:wrap}.mnet input{flex:1 1 180px;font:600 16px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.06em;padding:10px;border-radius:10px;border:1px solid #2a3342;background:#0b0f19;color:#fde68a}
.mbtn{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid #2a3342;background:#111827;color:#e5e7eb;font:600 14px Inter,sans-serif;cursor:pointer}
.mgo{display:grid;gap:8px;margin-top:16px}.mgo .mbtn{min-height:52px;font-size:16px}
.mbtn.gold{background:linear-gradient(#fbbf24,#d97706);color:#1a0f0b;border-color:#fde68a}.mbtn.red{background:linear-gradient(#dc2626,#991b1b);border-color:#ef4444}
#mCard .note{font-size:12px;color:#9ca3af;margin-top:8px}
#mToast{position:fixed;z-index:70;left:50%;top:120px;transform:translate(-50%,-8px);max-width:min(560px,92vw);padding:10px 16px;opacity:0;transition:.3s;pointer-events:none;text-align:center;font:500 14px Inter,sans-serif;color:#f3e9df}#mToast.on{opacity:1;transform:translate(-50%,0)}
[hidden]{display:none!important}
@media (max-width:760px){.mrow{grid-template-columns:1fr}#mHud div:nth-child(n+4){display:none}#cam{width:150px;height:112px}}
`;

export function buildUI(api) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const box = document.createElement('div');
  box.innerHTML = `
  <div id="mDock"><div id="mHud" class="mg"><div><small>Tempo</small><b id="mTempo">♩ —</b></div><div><small>Nuance</small><b id="mDyn">mf</b></div><div><small>Pupitre</small><b id="mSec">Tutti</b></div><div><small>Orchestre</small><b id="mState">attend</b></div><div><small>Précision</small><b id="mAcc">—</b></div></div>
    <div id="netStatus" hidden></div><button id="mOpen" title="Maestro (Échap)">🎼 Maestro</button></div>
  <div id="mChips" class="mg"></div>
  <canvas id="mGuide"></canvas>
  <div id="mPad" hidden><span>Zone de battue — levée puis temps (ou touche J)</span></div>
  <div id="cam" class="mg"><canvas id="camCanvas" width="320" height="240"></canvas></div><button id="bCam" hidden></button>
  <div id="mToast" class="mg"></div>
  <div id="mModal"><div id="mCard" class="mg">
    <h1>Maestro · Philharmonie Luxembourg</h1>
    <p class="k">Dirigez l’orchestre du Grand Auditorium : votre main droite donne le tempo, la gauche la nuance (de bas en haut) et le pupitre (de gauche à droite).</p>
    <h3>Poste</h3>
    <div class="mrow" id="mRoles">
      <button class="mopt" data-role="solo"><b>Pupitre complet</b><small>un seul PC : direction + console</small></button>
      <button class="mopt" data-role="chef"><b>Chef d’orchestre</b><small>PC 1 · webcam</small></button>
      <button class="mopt" data-role="regie"><b>Ingénieur lumière</b><small>PC 2 · console DMX</small></button>
    </div>
    <div id="mNet" hidden><h3>Salle à deux</h3><div class="mnet"><input id="roomCode" placeholder="MAES-4281" maxlength="9" autocomplete="off" spellcheck="false"><button class="mbtn" id="mCreate">Créer</button><button class="mbtn" id="mJoin">Rejoindre</button><button class="mbtn" id="mCopy" title="Copier">⧉</button></div>
      <p class="note">Un PC crée la salle, l’autre la rejoint avec le même code. Le chef dirige, la régie entend l’orchestre le suivre et pilote la lumière ; chacun voit l’autre en direct.</p></div>
    <h3>Morceau</h3><div class="mrow2" id="mPieces"></div>
    <div id="mStemsBox"><h3>Pistes séparées (facultatif)</h3><label class="mbtn" style="display:inline-flex;align-items:center;gap:8px">🎚 Charger les pistes…<input id="mStems" type="file" accept="audio/*" multiple hidden></label> <span id="mStemsInfo" class="note">Sans pistes séparées, le solo d’un pupitre se fait par filtrage du mixage.</span></div>
    <div class="mgo" id="mGo">
      <button class="mbtn gold" id="mGoCam">🎥 Diriger à la caméra (deux mains)</button>
      <button class="mbtn" id="mGoMouse">🖱 Diriger à la souris / au clavier</button>
      <button class="mbtn red" id="mGoAuto">Écouter le concert (pilote auto)</button>
      <button class="mbtn gold" id="mGoRegie" hidden>Entrer en régie lumière</button>
    </div>
    <p class="note" id="mLoadMsg">Choisissez votre poste et votre morceau.</p>
  </div></div>`;
  document.body.appendChild(box);
  const g = $('mGuide').getContext('2d');
  const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); $('mGuide').width = innerWidth * d; $('mGuide').height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); };
  fit(); addEventListener('resize', fit);

  // poste
  const setRole = r => {
    S.role = r; document.querySelectorAll('#mRoles .mopt').forEach(b => b.classList.toggle('on', b.dataset.role === r));
    $('mNet').hidden = r === 'solo'; $('mGoRegie').hidden = r !== 'regie'; ['mGoCam', 'mGoMouse', 'mGoAuto'].forEach(id => $(id).hidden = r === 'regie'); $('mStemsBox').hidden = r === 'regie' && false;
  };
  document.querySelectorAll('#mRoles .mopt').forEach(b => b.onclick = () => setRole(b.dataset.role));
  setRole(S.role);
  const copy = c => c && Promise.resolve().then(() => navigator.clipboard.writeText(c)).then(() => toast('Code ' + c + ' copié.')).catch(() => toast('Code de salle : ' + c));
  $('roomCode').value = new URLSearchParams(location.search).get('room') || '';
  $('mCreate').onclick = async () => { try { const c = await api.hostRoom(S.role, $('roomCode').value); $('roomCode').value = c; copy(c); } catch (e) { toast(e.message); } };
  $('mJoin').onclick = async () => { try { await api.joinRoom(S.role, $('roomCode').value); } catch (e) { toast(e.message); } };
  $('mCopy').onclick = () => copy($('roomCode').value);
  // morceaux
  $('mPieces').innerHTML = Object.values(api.PIECES).map(p => `<button class="mopt${p.id === PIECE.id ? ' on' : ''}" data-piece="${p.id}"><b>${p.title}</b><small>${p.subtitle} · ${p.composer}</small></button>`).join('');
  document.querySelectorAll('#mPieces .mopt').forEach(b => b.onclick = () => { if (b.dataset.piece === PIECE.id) return; const u = new URL(location.href); u.searchParams.set('piece', b.dataset.piece); u.searchParams.set('role', S.role); if (NET.code) { u.searchParams.set('room', NET.code); u.searchParams.set('host', NET.host ? '1' : '0'); } location.href = u.toString(); });
  $('mStems').onchange = e => { const f = [...e.target.files]; if (!f.length) return; import('../js/audio.js').then(m => { m.initAudio(); const l = api.loadStems(f); $('mStemsInfo').textContent = l.length + ' pistes : ' + SECTIONS.map(s => SEC_NAME[s] + ' ' + l.filter(x => x.sec === s).length).join(' · '); }); };
  $('mGoCam').onclick = () => api.begin('cam');
  $('mGoMouse').onclick = () => api.begin('mouse');
  $('mGoAuto').onclick = () => api.begin('auto');
  $('mGoRegie').onclick = () => api.begin('regie');
  $('mOpen').onclick = () => { $('mModal').hidden = false; };
  $('mModal').addEventListener('pointerdown', e => { if (e.target.id === 'mModal' && S.started) $('mModal').hidden = true; });
  // pupitres
  $('mChips').innerHTML = `<button data-sec="tutti" class="on">Tutti</button>` + SECTIONS.map(s => `<button data-sec="${s}">${SEC_NAME[s]}</button>`).join('');
  document.querySelectorAll('#mChips button').forEach(b => b.onclick = () => api.setSection(b.dataset.sec));
  // zone de battue (souris / doigt)
  const pad = $('mPad');
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); api.padSample(e.clientY / innerHeight, nowS()); S.bx = e.clientX; S.by = e.clientY; });
  pad.addEventListener('pointermove', e => { api.padSample(e.clientY / innerHeight, nowS()); S.bx = e.clientX; S.by = e.clientY; });
  on('prep', () => { S.prepT = nowS(); });

  let hudT = 0;
  return {
    syncSection() { document.querySelectorAll('#mChips button').forEach(b => b.classList.toggle('on', b.dataset.sec === S.section)); },
    draw(now) {
      const W = innerWidth, H = innerHeight;
      g.clearRect(0, 0, W, H);
      drawCameraHUD(g, W, H);
      // pulsation du temps (coin de la zone de battue / centre) + jugement
      if (S.flash > .02) { g.strokeStyle = `rgba(253,230,138,${S.flash})`; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H * .42, 20 + (1 - S.flash) * 70, 0, 7); g.stroke(); }
      if (S.prepT && now - S.prepT < 1.2 && S.phase !== 'playing') { g.fillStyle = `rgba(253,230,138,${1 - (now - S.prepT) / 1.2})`; g.font = "italic 600 30px 'Cormorant Garamond',serif"; g.textAlign = 'center'; g.fillText('Levée… l’orchestre attaque au prochain temps', W / 2, H * .3); }
      if (S.judge && !S.auto && now - S.judgeT < 1.1) { const k = (now - S.judgeT) / 1.1; g.globalAlpha = 1 - k * k; g.fillStyle = S.judge.score >= .75 ? '#bff0cf' : '#ffb4a8'; g.font = "italic 700 28px 'Cormorant Garamond',serif"; g.textAlign = 'center'; g.fillText(S.judge.label + (S.judge.combo >= 3 ? '  ×' + S.judge.combo : ''), W / 2, H * .36 - k * 30); g.globalAlpha = 1; }
      if (now - hudT < .1) return; hudT = now;
      $('mTempo').textContent = '♩ ' + Math.round(currentBPM());
      $('mDyn').textContent = nuance(S.db);
      $('mSec').textContent = SEC_NAME[S.section] || 'Tutti';
      $('mState').textContent = { idle: 'attend', playing: 'joue', fermata: "point d'orgue", paused: 'coupure', finished: 'bravo !' }[S.phase];
      const acc = S.scored ? Math.round(S.accSum / S.scored * 100) + ' %' : '—'; $('mAcc').textContent = S.auto ? 'auto' : acc;
    }
  };
}
