/* =====================================================================
   CAMÉRA DYNAMIQUE
   Ouverture : plan large en orbite → plan du chef. En solo, travelling
   avant fluide (ressort amorti) vers le pupitre choisi, avec une légère
   orientation ; retour au plan large du chef en Tutti. Micro-flottement
   « caméra épaule » très discret.
   ===================================================================== */
import * as THREE from 'three';
import { S, clamp } from './core.js';
import { C } from './musicians.js';
import { L } from './lighting.js';

const st = { intro: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), vp: new THREE.Vector3(), vl: new THREE.Vector3(), init: false, solo: 0, soloT: 0 };
const tmp = { pos: new THREE.Vector3(), look: new THREE.Vector3(), wide: new THREE.Vector3(), wl: new THREE.Vector3(), c: new THREE.Vector3() };

// Ressort critique (smoothDamp) : pas de dépassement, mouvement de grue fluide
function damp(cur, vel, target, smoothTime, dt) {
  const w = 2 / smoothTime, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const ch = tmp.c.subVectors(cur, target), t = vel.clone().addScaledVector(ch, w).multiplyScalar(dt);
  vel.sub(t.clone().multiplyScalar(w)).multiplyScalar(e);
  cur.copy(target).add(ch.add(t).multiplyScalar(e));
}

export function updateCamera(camera, dt, now) {
  const portrait = S.w / S.h < 1;
  camera.fov = portrait ? 66 : 50;
  if (S.started) st.intro = clamp(st.intro + dt / 3.8, 0, 1);
  const ease = st.intro < .5 ? 4 * st.intro ** 3 : 1 - Math.pow(-2 * st.intro + 2, 3) / 2;
  // plan du chef (au-dessus de l'épaule)
  tmp.pos.set(C.x + .25, portrait ? 4.2 : 3.55, C.z + (portrait ? 6.8 : 5.1));
  tmp.look.set(C.x, portrait ? .9 : 1.05, C.z - 5.5);
  // travelling vers le pupitre en solo
  const solo = S.section !== 'tutti';
  if (solo) st.soloT += dt; else st.soloT = 0;
  if (solo && L.spots[S.section]) {
    const c = L.spots[S.section].userData.center, push = clamp(st.soloT / 6, 0, 1) * .6; // lente poussée continue
    tmp.pos.set(C.x + (c.x - C.x) * (.62 + push * .1), (portrait ? 3.7 : 3.0) - push * .25, C.z + 3.2 + (c.z - C.z - 3.2) * (.45 + push * .12) + (portrait ? 1.4 : 0));
    tmp.look.set(c.x, .95, c.z - .5);
  }
  // orbite d'ouverture
  const a = now * .06;
  tmp.wide.set(C.x + Math.sin(a) * 12, 7.5 + Math.sin(a * .7), C.z + 6 + Math.cos(a) * 5);
  tmp.wl.set(C.x, 2.5, C.z - 6);
  tmp.pos.lerpVectors(tmp.wide, tmp.pos, ease); tmp.look.lerpVectors(tmp.wl, tmp.look, ease);
  // flottement discret
  tmp.pos.x += Math.sin(now * .23) * .06; tmp.pos.y += Math.sin(now * .31) * .035;
  if (!st.init || st.intro < 1) { st.pos.copy(tmp.pos); st.look.copy(tmp.look); st.vp.set(0, 0, 0); st.vl.set(0, 0, 0); st.init = true; }
  else { damp(st.pos, st.vp, tmp.pos, solo ? 1.25 : 1.05, dt); damp(st.look, st.vl, tmp.look, solo ? .95 : .85, dt); }
  if (window.__camOverride) { camera.position.copy(window.__camOverride.pos); camera.lookAt(window.__camOverride.look); if (window.__camOverride.fov) camera.fov = window.__camOverride.fov; }
  else { camera.position.copy(st.pos); camera.lookAt(st.look); }
  camera.aspect = S.w / S.h; camera.updateProjectionMatrix();
}
