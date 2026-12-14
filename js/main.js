/* =====================================================================
   PHILHARMONIE DE NOËL — point d'entrée
   Assemble la scène, branche les entrées et lance la boucle de rendu.
   ===================================================================== */
import * as THREE from 'three';
import { $, S, isMobile, URLQ, toast } from './core.js';
import { A, buildScore, tempoStep, readBands, ictus, currentBPM } from './audio.js';
import { gestureStep, drawGuide, setPicker, setSection, resizeGuide } from './gestures.js';
import { TEX } from './textures.js';
import { initMaterials } from './materials.js';
import { buildHall, buildChristmas, buildSnow, updateFX } from './hall.js';
import { buildOrchestra, buildConductor, animateOrchestra, pickMusician, musicians, C } from './musicians.js';
import { buildEnvironment, buildLights, buildSectionSpots, updateLights } from './lighting.js';
import { setQuality, renderFrame, resizePost } from './postprocessing.js';
import { updateCamera, skipIntro } from './cameraRig.js';
import { loadVenue, groundAt, VENUE } from './venue.js';
import { loadAvatars } from './avatars.js';
import { processResults, TRACK } from './tracking.js';
import { initUI, updateHUD, setUIHooks, begin } from './ui.js';

let renderer, scene, camera;

async function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: URLQ.has('inspect') });
  renderer.setSize(S.w, S.h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('stage').appendChild(renderer.domElement);
  TEX.aniso = renderer.capabilities.getMaxAnisotropy();
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120406);
  scene.fog = new THREE.FogExp2(0x1c0a08, .012);
  camera = new THREE.PerspectiveCamera(50, S.w / S.h, .1, 140);

  initMaterials();
  buildEnvironment(renderer, scene);
  buildLights(scene);
  // salle de la Philharmonie Luxembourg + avatars réalistes (repli : salle dorée et musiciens procéduraux)
  $('load').textContent = 'Chargement de la Philharmonie Luxembourg et des musiciens…';
  const [venueOk] = await Promise.all([
    URLQ.get('hall') === 'or' ? false : loadVenue(scene, C).then(() => true).catch(e => { console.warn('Salle Luxembourg indisponible', e); return false; }),
    URLQ.get('avatars') === '0' ? false : loadAvatars().catch(e => { console.warn('Avatars indisponibles', e); return false; })
  ]);
  if (venueOk) { scene.background = new THREE.Color(0x07080b); scene.fog = new THREE.FogExp2(0x0b0b0e, .0045); }
  else buildHall(scene);
  buildChristmas(scene, venueOk ? { venue: true, ground: groundAt } : {});
  buildOrchestra(scene);
  buildConductor();
  buildSectionSpots(scene);
  buildSnow(scene);
  applyQuality(S.quality, true);
  onResize();
  setPicker((x, y) => { const sec = pickMusician(x, y, camera); if (sec) setSection(S.section === sec ? 'tutti' : sec); });
}

function applyQuality(q, silent) {
  setQuality(q, renderer, scene, camera);
  $('sQual').value = q;
  if (!silent) toast('Qualité graphique : ' + ({ eco: 'Éco', high: 'Haute', ultra: 'Ultra' })[q]);
}
setUIHooks({ setQuality: (q, silent) => applyQuality(q, silent) });

function onResize() {
  S.w = innerWidth; S.h = innerHeight;
  resizeGuide();
  if (!renderer) return;
  camera.aspect = S.w / S.h; camera.updateProjectionMatrix();
  renderer.setSize(S.w, S.h); resizePost();
}
addEventListener('resize', onResize);

let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsCheck = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  if (window.__hold) { last = ms; return; }   // gel de l'image (captures d'inspection)
  window.__frames = (window.__frames || 0) + 1;
  const now = ms / 1000, dt = Math.min(.05, Math.max(0, (ms - last) / 1000)); last = ms;
  gestureStep(dt, now);
  tempoStep(dt, now);
  if (A.ctx && S.phase !== 'idle') readBands();
  S.flash = Math.max(0, S.flash - dt * 2.8);
  animateOrchestra(dt, now, camera);
  updateCamera(camera, dt, now);
  updateLights(dt, now);
  updateFX(dt, now, S.phase === 'finished');
  renderFrame(renderer, scene, camera, now);
  drawGuide(now);
  updateHUD(now);
  // rétrogradation automatique si l'appareil peine (désactivée pendant l'inspection)
  fpsAcc += dt; fpsN++;
  if (now - fpsCheck > 3) { const avg = fpsAcc / fpsN; fpsAcc = 0; fpsN = 0; fpsCheck = now; if (avg > .045 && S.quality !== 'eco' && S.started && !URLQ.has('inspect')) applyQuality(S.quality === 'ultra' ? 'high' : 'eco'); }
}

initUI();
buildScore();
init().then(() => {
  $('load').textContent = (VENUE.ready ? 'Philharmonie Luxembourg' : 'Salle') + ' prête · ' + musicians.length + ' musiciens en place.';
  requestAnimationFrame(frame);
  window.__ready = true;
}).catch(err => { console.error(err); $('load').textContent = 'Erreur de rendu 3D : ' + err.message; });

// Accès de débogage / inspection visuelle (Playwright)
window.__S = S;
window.__app = {
  begin, setSection, C, musicians, ictus, currentBPM, skipIntro, processResults, TRACK,
  get renderer() { return renderer; }, get camera() { return camera; }, get scene() { return scene; },
  shot(pos, look, fov) { window.__camOverride = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov } : null; },
  info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, isMobile })
};
