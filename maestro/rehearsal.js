/* =====================================================================
   RÉPÉTITION GUIDÉE (≈ 1 minute) — apprendre les gestes avant le concert
   Chaque étape se valide toute seule quand le geste est vu ; l'orchestre ne
   joue pas pendant la répétition. Proposée au premier lancement, puis à la
   demande depuis la carte de départ.
   ===================================================================== */
import { S, on, emit, toast } from '../js/core.js';
import { TRACK } from '../js/tracking.js';
import { L } from '../js/i18n.js';

const CSS = `#mReh{position:fixed;z-index:55;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);width:min(560px,94vw);padding:16px 18px 14px;color:var(--m-ink);font-family:Inter,sans-serif}
#mReh h3{margin:0 0 2px;font:600 11px Inter,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:var(--m-gold)}
#mReh .now{font:italic 500 24px/1.2 'Cormorant Garamond',serif;margin:4px 0 10px;color:#fff7e6}
#mReh ol{list-style:none;margin:0;padding:0;display:grid;gap:4px}#mReh li{font:400 13px Inter,sans-serif;color:var(--m-mute);display:flex;gap:8px;align-items:center}
#mReh li b{width:18px;height:18px;border-radius:50%;border:1px solid var(--m-line);display:inline-grid;place-items:center;font:600 10px Inter,sans-serif;flex:none}
#mReh li.ok{color:#9fdcaa}#mReh li.ok b{background:#3fa36a;border-color:#3fa36a;color:#fff}#mReh li.cur{color:var(--m-ink)}#mReh li.cur b{border-color:var(--m-gold);color:var(--m-gold)}
#mReh .row{display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:10px}#mReh .bar{flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.08);overflow:hidden}#mReh .bar i{display:block;height:100%;background:var(--m-gold);width:0;transition:width .3s}
body.m-mobile #mReh{top:52px;padding:10px 12px}body.m-mobile #mReh .now{font-size:18px}body.m-mobile #mReh ol{display:none}`;

function steps(cam) {
  const st = { beats: 0, dynLo: 9, dynHi: -9, sec0: S.section, secMoved: false, fist: false, big: false, small: false, seen: 0, bat: 0 };
  const list = cam ? [
    { t: L('Placez-vous à 1,5-2 m : buste et bras dans le cadre', 'Stand 1.5-2 m away: chest and arms in frame'), ok: () => ((TRACK.pose0 && TRACK.pose0[11]) || TRACK.bat) && (st.seen += 1) > 15 },   // (cadrage serré sans squelette : la main suffit)
    { t: L('Levez la main droite : la baguette dorée la suit', 'Raise your right hand: the golden baton follows it'), ok: () => TRACK.bat && (st.bat += 1) > 20 },
    { t: S.beatMode === 'mesure' ? L('Battez 4 mesures : un grand geste par mesure (bas → rebond)', 'Beat 4 bars: one big gesture per bar (down → bounce)') : L('Battez 4 temps réguliers (bas → rebond)', 'Beat 4 steady beats (down → bounce)'), ok: () => st.beats >= 4 },
    { t: L('Main gauche OUVERTE : montez-la lentement (forte) puis baissez-la (piano)', 'Left hand OPEN: raise it slowly (forte), then lower it (piano)'), ok: () => { if (TRACK.dyn != null) { st.dynLo = Math.min(st.dynLo, TRACK.dyn); st.dynHi = Math.max(st.dynHi, TRACK.dyn); } return st.dynHi - st.dynLo > .5; } },
    { t: L('Pointez l’index gauche vers un côté : choisissez un pupitre', 'Point your left index to one side: pick a section'), ok: () => st.secMoved },
    { t: L('Main gauche levée, fermez le poing : c’est la coupure', 'Left hand raised, close your fist: that is the cut-off'), ok: () => st.fist }
  ] : [
    { t: S.beatMode === 'mesure' ? L('Battez 4 mesures régulières dans la zone dorée (un geste par mesure, ou touche J)', 'Beat 4 steady bars in the golden zone (one gesture per bar, or J key)') : L('Battez 4 temps réguliers dans la zone dorée (ou touche J)', 'Beat 4 steady beats in the golden zone (or J key)'), ok: () => st.beats >= 4 },
    { t: L('Faites un GRAND geste : forte', 'Make a BIG gesture: forte'), ok: () => st.big },
    { t: L('Puis un petit geste : piano', 'Then a small gesture: piano'), ok: () => st.small },
    { t: L('Choisissez un pupitre (boutons en haut à droite)', 'Pick a section (buttons top right)'), ok: () => st.secMoved }
  ];
  return { st, list };
}

export function installRehearsal(api) {
  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const box = document.createElement('div'); box.id = 'mReh'; box.className = 'mg'; box.hidden = true; document.body.appendChild(box);
  let R = null, timer = 0;
  on('rbeat', () => { if (R) R.st.beats++; });
  on('fist', () => { if (R) R.st.fist = true; });
  const render = () => {
    const i = R.list.findIndex((s, k) => !s.done);
    box.innerHTML = `<h3>${L('Répétition', 'Rehearsal')} · ${Math.min(i < 0 ? R.list.length : i + 1, R.list.length)}/${R.list.length}</h3>
      <div class="now">${i < 0 ? L('Prêt ! Au concert : un geste de levée, puis l’attaque.', 'Ready! In the concert: one upbeat gesture, then the downbeat.') : R.list[i].t}</div>
      <ol>${R.list.map((s, k) => `<li class="${s.done ? 'ok' : k === i ? 'cur' : ''}"><b>${s.done ? '✓' : k + 1}</b>${s.t}</li>`).join('')}</ol>
      <div class="row"><div class="bar"><i style="width:${R.list.filter(s => s.done).length / R.list.length * 100}%"></i></div><button class="mBtn" id="mRehSkip">${i < 0 ? L('Commencer le concert', 'Start the concert') : L('Passer', 'Skip')}</button></div>`;
    box.querySelector('#mRehSkip').onclick = () => stop(i < 0);
  };
  const tick = () => {
    if (!R) return;
    const hs = S.hist;
    if (hs.length > 6) { let y0 = 9, y1 = -9; for (const p of hs.slice(-30)) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } const amp = y1 - y0; if (amp > .3) R.st.big = true; if (R.st.big && amp < .14 && R.st.beats >= 2) R.st.small = true; }
    if (S.section !== R.st.sec0) R.st.secMoved = true;
    let changed = false;
    for (const s of R.list) { if (s.done) continue; if (s.ok()) { s.done = true; changed = true; } break; }   // dans l'ordre
    if (changed) { render(); if (R.list.every(s => s.done)) { try { localStorage.setItem('maestro-rehearsed', '1'); } catch (_) { } } }
  };
  function start(cam) {
    R = steps(cam); S.rehearsal = true; box.hidden = false; render();
    clearInterval(timer); timer = setInterval(tick, 100);
  }
  function stop(done) {
    S.rehearsal = false; R = null; box.hidden = true; clearInterval(timer);
    try { localStorage.setItem('maestro-rehearsed', '1'); } catch (_) { }
    S.lastIctus = performance.now() / 1000; S.ignoreGap = true; S.section !== 'tutti' && api.setSection('tutti');
    toast(done ? L('À vous : un geste de levée, puis l’attaque !', 'Your turn: one upbeat, then the downbeat!') : L('Répétition passée — un geste de levée, puis l’attaque.', 'Rehearsal skipped — one upbeat, then the downbeat.'), 4500, 2);
  }
  return { start, stop, active: () => !!R, firstTime: () => { try { return !localStorage.getItem('maestro-rehearsed'); } catch (_) { return true; } } };
}
