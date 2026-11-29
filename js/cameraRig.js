/* =====================================================================
   CAMÉRA DYNAMIQUE — plusieurs vues
   - chef     : vous êtes sur l'estrade (1re personne), l'orchestre face à vous,
                la partition sur le pupitre en bas de l'image ;
   - derriere : au-dessus de l'épaule du chef ;
   - balcon   : plan large depuis la galerie ;
   - cinema   : réalisation automatique (plans de pupitre qui s'enchaînent).
   En solo, travelling avant amorti vers le pupitre choisi ; retour en Tutti.
   ===================================================================== */
import * as THREE from 'three';
import { S, SECTIONS, clamp } from './core.js';
import { C, conductor } from './musicians.js';
import { L } from './lighting.js';

export const VIEWS = { chef: 'Chef (1re personne)', derriere: 'Derrière le chef', balcon: 'Balcon', cinema: 'Cinéma' };
const st = { intro: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), vp: new THREE.Vector3(), vl: new THREE.Vector3(), init: false, soloT: 0, cut: 0, shot: 0 };
const tmp = { pos: new THREE.Vector3(), look: new THREE.Vector3(), wide: new THREE.Vector3(), wl: new THREE.Vector3(), c: new THREE.Vector3() };

function damp(cur, vel, target, smoothTime, dt) {
  const w = 2 / smoothTime, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const ch = tmp.c.subVectors(cur, target), t = vel.clone().addScaledVector(ch, w).multiplyScalar(dt);
  vel.sub(t.clone().multiplyScalar(w)).multiplyScalar(e);
  cur.copy(target).add(ch.add(t).multiplyScalar(e));
}
export const skipIntro = () => { st.intro = 1; st.init = false; };
export function cycleView() { const k = Object.keys(VIEWS); S.view = k[(k.indexOf(S.view) + 1) % k.length]; return S.view; }

function framing(portrait, now, dt) {
  const v = S.view, solo = S.section !== 'tutti' && L.spots[S.section];
  const c = solo ? L.spots[S.section].userData.center : null, push = clamp(st.soloT / 6, 0, 1);
  if (v === 'chef') {
    // œil du chef, légère respiration ; en solo on se tourne et on s'avance vers le pupitre
    tmp.pos.set(C.x, portrait ? 2.3 : 2.12, C.z + (portrait ? .9 : .42));
    tmp.look.set(C.x, .95, C.z - 6);
    if (solo) { tmp.look.set(c.x, .9, c.z); tmp.pos.lerp(tmp.c.set(C.x + (c.x - C.x) * .25, 2.0, C.z + (c.z - C.z) * .22), .35 + push * .25); }
    camFov(portrait ? 70 : 58);
  } else if (v === 'derriere') {
    tmp.pos.set(C.x + .9, portrait ? 4.4 : 3.9, C.z + (portrait ? 6.6 : 5.4));
    tmp.look.set(C.x - .2, 1.0, C.z - 4.8);
    if (solo) { tmp.pos.set(C.x + (c.x - C.x) * (.6 + push * .1), (portrait ? 3.7 : 3.0) - push * .25, C.z + 3.2 + (c.z - C.z - 3.2) * (.45 + push * .12) + (portrait ? 1.4 : 0)); tmp.look.set(c.x, .95, c.z - .5); }
    camFov(portrait ? 66 : 48);
  } else if (v === 'balcon') {
    tmp.pos.set(C.x - 5.5, 8.6, C.z + 10.5); tmp.look.set(C.x + .5, .6, C.z - 4.5);
    if (solo) tmp.look.lerp(tmp.c.set(c.x, .9, c.z), .6);
    camFov(portrait ? 62 : 42);
  } else { // cinéma : un plan toutes les ~7 s, sur le pupitre en solo ou en rotation
    st.cut -= dt;
    if (st.cut <= 0) { st.cut = 6 + Math.random() * 3; st.shot = (st.shot + 1) % 6; st.vp.set(0, 0, 0); st.vl.set(0, 0, 0); st.jump = true; }
    const sec = solo ? S.section : SECTIONS[st.shot % 4], cc = L.spots[sec].userData.center;
    const side = st.shot % 2 ? 1 : -1, drift = (6 - st.cut) * .08;
    if (st.shot === 5 && !solo) { tmp.pos.set(C.x + side * 3, 1.6, C.z + 2.4 - drift); tmp.look.set(C.x, 1.6, C.z); }
    else { tmp.pos.set(C.x + (cc.x - C.x) * .55 + side * (1.2 + drift), 1.75 + drift * .3, C.z + (cc.z - C.z) * .45 + 1.2); tmp.look.set(cc.x, 1.05, cc.z); }
    camFov(40);
  }
}
let fovT = 50;
const camFov = f => { fovT = f; };

export function updateCamera(camera, dt, now) {
  const portrait = S.w / S.h < 1;
  if (S.started) st.intro = clamp(st.intro + dt / 3.6, 0, 1);
  const ease = st.intro < .5 ? 4 * st.intro ** 3 : 1 - Math.pow(-2 * st.intro + 2, 3) / 2;
  if (S.section !== 'tutti') st.soloT += dt; else st.soloT = 0;
  framing(portrait, now, dt);
  // orbite d'ouverture (avant de lever la baguette)
  const a = now * .06;
  tmp.wide.set(C.x + Math.sin(a) * 12, 7.5 + Math.sin(a * .7), C.z + 6 + Math.cos(a) * 5);
  tmp.wl.set(C.x, 2.5, C.z - 6);
  tmp.pos.lerpVectors(tmp.wide, tmp.pos, ease); tmp.look.lerpVectors(tmp.wl, tmp.look, ease);
  // flottement discret (caméra épaule)
  const k = S.view === 'chef' ? .015 : .05;
  tmp.pos.x += Math.sin(now * .23) * k; tmp.pos.y += Math.sin(now * .31) * k * .6;
  if (!st.init || st.intro < 1 || st.jump) { st.pos.copy(tmp.pos); st.look.copy(tmp.look); st.vp.set(0, 0, 0); st.vl.set(0, 0, 0); st.init = true; st.jump = false; }
  else { const sm = S.view === 'chef' ? .7 : 1.1; damp(st.pos, st.vp, tmp.pos, sm, dt); damp(st.look, st.vl, tmp.look, sm * .8, dt); }
  camera.fov += (fovT - camera.fov) * clamp(dt * 3, 0, 1);
  if (window.__camOverride) { camera.position.copy(window.__camOverride.pos); camera.lookAt(window.__camOverride.look); if (window.__camOverride.fov) camera.fov = window.__camOverride.fov; }
  else { camera.position.copy(st.pos); camera.lookAt(st.look); }
  camera.aspect = S.w / S.h; camera.updateProjectionMatrix();
  // en vue « chef », on ne voit que ses bras et sa baguette
  if (conductor) {
    const fp = S.view === 'chef' && st.intro > .6 && !window.__camOverride;
    conductor.body.children[0].visible = !fp; conductor.torso.children[0].visible = !fp; conductor.head.visible = !fp;
  }
}
