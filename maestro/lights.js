/* =====================================================================
   MISE EN LUMIÈRE AUTOMATIQUE — quand personne n'est à la régie
   (rôle « Diriger » seul, « Écouter », ou chef sans ingénieur lumière connecté)
   La console DMX de la maquette (état `r`) est pilotée par la musique :
   - « looks » (palette + gobos) choisis par la nuance, changés sur un premier
     temps, avec hystérésis (jamais de clignotement de palette) ;
   - respiration continue : intensité, faisceaux et brume suivent la nuance,
     pulsation des projecteurs sur les temps dans les forte ;
   - flash sur l'arrivée d'un fortissimo, noir sec sur la coupure, lumière qui
     retombe pendant le point d'orgue, plein feu + salle rallumée au salut final.
   Dès qu'un ingénieur lumière est connecté, il reprend la main.
   ===================================================================== */
import { S, clamp, nowS, on } from '../js/core.js';
import { NET } from '../js/network.js';

const EP = () => window.__ep;
export const LIGHT = { auto: true, look: null };
// palette de la maquette + gobos (motif, zones, niveau, vitesse, mouvement)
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
// du pianissimo au fortissimo : deux variantes par niveau, alternées toutes les 16 mesures
const LEVELS = [['etoiles', 'ocean'], ['ocean', 'foret'], ['ouverture', 'cathedrale'], ['galaxie', 'feu'], ['tutti', 'feu']];
const levelOf = db => db < -12.5 ? 0 : db < -7.5 ? 1 : db < -2.5 ? 2 : db < 1 ? 3 : 4;

export const lightsActive = () => LIGHT.auto && !(S.role === 'regie') && !(S.role === 'chef' && NET.conn);

let level = -1, want = -1, wantSince = 0, lastLook = 0, barsAtLevel = 0, lastBar = -1e9, cutUntil = 0, finaleT = 0, lastT = 0, ffFlashBar = -99;
function applyLook(name) {
  const ep = EP(), r = ep.S, L = LOOKS[name]; if (!L || LIGHT.look === name) return;
  LIGHT.look = name;
  try { ep.setPalette(L.pal, false); } catch (_) { r.palette = L.pal; }
  Object.assign(r.gobo, { floor: L.gobo.floor, back: L.gobo.back, room: L.gobo.room, mode: L.gobo.mode });
  r.gobo.pat = L.gobo.pat; LIGHT.gobo = L.gobo; LIGHT.width = L.width;
}

// appelé à chaque image par la boucle Maestro ; bar = indice de mesure courant (entier)
export function lightsStep(bar) {
  const ep = EP(); if (!ep || !ep.S || !ep.S.gobo || !lightsActive()) return;
  const r = ep.S, now = nowS(), dt = Math.min(.1, now - lastT || .016); lastT = now;
  const playing = S.phase === 'playing', fermata = S.phase === 'fermata', idle = S.phase === 'idle' || !S.started;
  const dyn = clamp((S.db + 18) / 21, 0, 1);
  r.blackout = false; r.strobe = false;
  // ---- choix du look : sur un premier temps, après 1,2 s de nuance stable ----
  const lv = levelOf(S.db);
  if (lv !== want) { want = lv; wantSince = now; }
  const newBar = bar !== lastBar; if (newBar) { lastBar = bar; barsAtLevel++; }
  if (S.phase === 'finished') { if (LIGHT.look !== 'tutti') { applyLook('tutti'); try { ep.doFlash(false); } catch (_) { } finaleT = now; } }
  else if (idle) { if (!LIGHT.look) applyLook('ouverture'); }
  else if (newBar && (playing || fermata)) {
    if (want !== level && now - wantSince > 1.2 && now - lastLook > 3) {
      const up = want > level; level = want; barsAtLevel = 0; lastLook = now;
      applyLook(LEVELS[level][0]);
      if (up && level === 4 && bar - ffFlashBar > 8) { ffFlashBar = bar; try { ep.doFlash(false); } catch (_) { } }
    } else if (level >= 0 && barsAtLevel >= 16) { barsAtLevel = 0; lastLook = now; applyLook(LEVELS[level][LEVELS[level].indexOf(LIGHT.look) === 0 ? 1 : 0]); }
  }
  // ---- respiration continue ----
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
  const pulse = playing && dyn > .55;             // les projecteurs « respirent » sur chaque temps dans les forte
  if (pulse !== r.pulse) { r.pulse = pulse; moved = 1; }
  // ne redemande une image que si la lumière a réellement changé (pas de rendu inutile à l'arrêt)
  if (moved > 2e-4 && window.__render) window.__render();
}
on('cutoff', () => { cutUntil = nowS() + .9; });
on('ended', () => { level = -1; });
