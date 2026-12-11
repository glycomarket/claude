/* =====================================================================
   MENU-SCÉNARIO 3D — « des loges à la scène »
   1. La loge du chef : miroir à ampoules, affiche du soir, porte étoilée → le rôle
   2. Le bureau du chef : les partitions posées sur le bureau → l'œuvre (clic sur une couverture)
   3. Devant le miroir : battue, direction, niveau (+ salle à deux, deux écrans)
   4. La porte des coulisses : on la franchit, lumière de scène → le concert commence
   Scène légère : ~40 objets, matériaux PBR (MeshStandard/Physical), une seule ombre (1024),
   reflets par environnement préfiltré, AUCUN post-traitement, rendu à la demande
   (uniquement pendant les mouvements de caméra et les survols) → coût GPU quasi nul à l'arrêt.
   La salle 3D de la maquette se charge pendant ce temps (rendu en pause).
   ===================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { buildLoge, DX } from './loge.js';
import { S, PIECE } from '../js/core.js';
import { L, LANG, setLang } from '../js/i18n.js';
import { meter } from '../js/audio.js';
import AFFICHE from './affiche-salle.jpg';
import AFFICHE2 from './affiche-scene.jpg';

const CSS = `
#mScn{position:fixed;inset:0;z-index:66;background:#07050a;color:var(--m-ink,#f4ece1);font-family:Inter,system-ui,sans-serif;overflow:hidden}
#mScn canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#mScn .vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 45%,rgba(0,0,0,.55) 100%)}
#mScn .fade{position:absolute;inset:0;pointer-events:none;background:#fff6e0;opacity:0;transition:opacity .7s ease}
#mScn .top{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:flex-start;padding:max(14px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) 0 max(18px,env(safe-area-inset-left));pointer-events:none}
#mScn .brand{pointer-events:none}#mScn .brand small{display:block;font:600 10.5px Inter,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#e9c77b}
#mScn .brand b{display:block;font:500 clamp(30px,4vw,46px)/1 'Cormorant Garamond',serif;background:linear-gradient(180deg,#fff7e6,#e9c77b 60%,#b8893a);-webkit-background-clip:text;background-clip:text;color:transparent}
#mScn .steps{display:flex;gap:6px;pointer-events:auto}#mScn .steps i{width:28px;height:4px;border-radius:2px;background:rgba(233,199,123,.22)}#mScn .steps i.on{background:#e9c77b}
#mScn .lang{display:flex;gap:4px;pointer-events:auto;margin-top:10px;justify-content:flex-end}#mScn .lang button{min-width:36px;min-height:28px;border-radius:8px;border:1px solid rgba(233,199,123,.3);background:rgba(0,0,0,.4);color:#a99a88;font:600 11px Inter,sans-serif;cursor:pointer}#mScn .lang button.on{background:#e9c77b;color:#1b1206}
#mScn .panel{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(880px,94vw);padding:18px 20px 16px;border-radius:18px;background:rgba(12,9,10,.78);border:1px solid rgba(233,199,123,.25);box-shadow:0 20px 60px rgba(0,0,0,.6);transition:opacity .35s,transform .35s}
#mScn .panel.hide{opacity:0;transform:translate(-50%,14px);pointer-events:none}
#mScn .kick{font:600 10.5px Inter,sans-serif;letter-spacing:.26em;text-transform:uppercase;color:#e9c77b}
#mScn h2{margin:4px 0 12px;font:italic 500 clamp(24px,3.2vw,34px)/1.15 'Cormorant Garamond',serif;color:#fff7e6}
#mScn .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
#mScn .card{display:block!important;text-align:left;padding:12px 12px 11px;border-radius:12px;border:1px solid rgba(233,199,123,.22);background:linear-gradient(160deg,rgba(255,255,255,.05),rgba(0,0,0,.25));color:inherit;cursor:pointer;transition:transform .15s,border-color .2s,background .2s;min-height:92px}
#mScn .card:hover,#mScn .card:focus-visible{transform:translateY(-2px);border-color:rgba(233,199,123,.6)}#mScn .card.on{border-color:#e9c77b;background:linear-gradient(160deg,rgba(233,199,123,.2),rgba(80,50,15,.25))}
#mScn .card b{display:block;font:600 20px/1.1 'Cormorant Garamond',serif;margin-bottom:4px}#mScn .card small{display:block;font:400 12px/1.4 Inter,sans-serif;color:#a99a88}
#mScn .row{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;flex-wrap:wrap}
#mScn .btn{min-height:44px;padding:0 18px;border-radius:999px;border:1px solid rgba(233,199,123,.35);background:rgba(255,255,255,.04);color:#f4ece1;font:500 13px Inter,sans-serif;cursor:pointer}
#mScn .cta{min-height:50px;padding:0 30px;border:0;border-radius:999px;background:linear-gradient(180deg,#f3d891,#c79a46 55%,#9c7230);color:#1b1206;font:600 13px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;cursor:pointer;box-shadow:0 10px 30px rgba(199,154,70,.35)}
#mScn .cta[disabled]{filter:grayscale(.6) brightness(.7);cursor:wait}
#mScn .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px}
#mScn .lbl{font:600 10.5px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#e9c77b;margin:2px 2px 6px}
#mScn .seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(0,0,0,.35);border:1px solid rgba(233,199,123,.2)}
#mScn .seg button{display:block!important;flex:1;min-height:40px;border:0;border-radius:9px;background:none;color:#a99a88;font:500 13px Inter,sans-serif;cursor:pointer;padding:4px}#mScn .seg button small{display:block;font:400 11px Inter,sans-serif;color:#8d8073}#mScn .seg button.on{background:rgba(233,199,123,.2);color:#f4ece1}
#mScn input{min-height:42px;padding:0 12px;border-radius:10px;border:1px solid rgba(233,199,123,.3);background:rgba(0,0,0,.45);color:#e9c77b;font:500 16px 'JetBrains Mono',monospace;letter-spacing:.12em;text-transform:uppercase;width:150px}
#mScn .tags{position:absolute;inset:0;pointer-events:none}
#mScn .tag{position:absolute;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;padding:8px 12px;border-radius:10px;background:rgba(12,9,10,.8);border:1px solid rgba(233,199,123,.35);text-align:center;white-space:nowrap;transition:border-color .2s,background .2s}
#mScn .tag b{display:block;font:italic 500 18px 'Cormorant Garamond',serif;color:#fff7e6}#mScn .tag small{display:block;font:400 11px Inter,sans-serif;color:#a99a88}#mScn .tag.on{border-color:#e9c77b;background:rgba(60,40,15,.85)}
#mScn .note{font:400 12px Inter,sans-serif;color:#a99a88}
body:has(#mScn) #mToast{bottom:auto!important;top:max(70px,env(safe-area-inset-top))!important}
@media (max-width:760px){#mScn .cards{grid-template-columns:1fr 1fr}#mScn .grid2{grid-template-columns:1fr}#mScn .panel{padding:12px 12px 10px}#mScn h2{margin-bottom:8px}#mScn .card{min-height:0}#mScn .card small{display:none}}
@media (max-height:520px){#mScn .card small,#mScn .seg button small{display:none}#mScn .panel{padding:10px 14px}#mScn h2{font-size:22px;margin:2px 0 6px}#mScn .grid2{grid-template-columns:1fr 1fr 1fr}}
@media (max-height:520px) and (min-aspect-ratio:13/10){#mScn .panel{left:auto;right:max(10px,env(safe-area-inset-right));transform:none;top:62px;bottom:max(8px,env(safe-area-inset-bottom));width:min(430px,50vw);overflow-y:auto;display:flex;flex-direction:column}#mScn .panel.hide{transform:translateX(14px)}#mScn .panel .row:last-child{margin-top:auto;padding:10px 0 2px;position:sticky;bottom:-10px;background:linear-gradient(180deg,rgba(12,9,10,0),rgba(12,9,10,.95) 30%)}#mScn .cards{grid-template-columns:1fr 1fr}#mScn .grid2{grid-template-columns:1fr}#mScn .card{min-height:0;padding:9px 10px}#mScn .cta{min-height:44px;padding:0 20px}}
@media (max-width:560px){#mScn .tag{padding:5px 8px}#mScn .tag b{font-size:14px}#mScn .tag small{display:none}}
`;

/* ---------- caméra : plans du scénario ---------- */
const SHOTS = {
  loge: { p: [-2.35, 1.64, 2.55], t: [1.0, 1.18, -1.7], fov: 60 },
  logeP: { p: [-1.2, 1.7, 2.4], t: [.2, 1.35, -2.6], fov: 52 },
  bureauP: { p: [DX + .08, 1.55, -1.55], t: [DX + .02, .78, -2.5], fov: 34 },
  bureau: { p: [DX + .1, 1.45, -1.3], t: [DX + .02, .8, -2.48], fov: 40 },
  miroir: { p: [DX - .35, 1.66, -.55], t: [DX + .05, 1.42, -2.95], fov: 50 },
  porte: { p: [-0.6, 1.58, 1.1], t: [3, 1.25, -.1], fov: 54 },
  sortie: { p: [3.4, 1.55, 0], t: [6, 1.4, 0], fov: 60 }
};
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function startScenario(api) {
  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const root = document.createElement('div'); root.id = 'mScn';
  root.innerHTML = `<div class="vig"></div><div class="tags"></div>
    <div class="top"><div class="brand"><small>${L('Philharmonie Luxembourg · ce soir', 'Philharmonie Luxembourg · tonight')}</small><b>Maestro</b></div>
      <div><div class="steps"><i></i><i></i><i></i><i></i></div><div class="lang"><button data-l="fr" class="${LANG === 'fr' ? 'on' : ''}">FR</button><button data-l="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div></div></div>
    <div class="panel"></div><div class="fade"></div>`;
  document.body.appendChild(root);
  root.querySelectorAll('.lang button').forEach(b => b.onclick = () => { if (b.dataset.l !== LANG) { api.save(choice, step === 'porte' ? 'miroir' : step); setLang(b.dataset.l); } });
  const panel = root.querySelector('.panel'), tags = root.querySelector('.tags'), fade = root.querySelector('.fade');

  // ---------- moteur 3D léger ----------
  const mobile = document.body.classList.contains('m-mobile');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // rendu à la demande : l'ombre n'est calculée qu'aux images réellement dessinées
  root.prepend(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x07050a);
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;   // ombres recalculées seulement quand un objet bouge (porte, livres)
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(renderer), .04).texture; scene.environmentIntensity = .3; pm.dispose();
  const cam = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .05, 40);
  const R = buildLoge(scene, { pieces: api.pieces, mobile, AFFICHE, AFFICHE2 });
  // ---------- post-traitement de la loge (ordinateur avec vraie carte graphique) ----------
  // occlusion ambiante (ombres de contact sous les meubles, dans les angles et les moulures), halo des ampoules,
  // vignettage. Rendu à la demande : coûte seulement aux images dessinées ; abandonné si les images deviennent lentes.
  let composer = null, slow = 0, lastDraw = 0;
  {
    let soft = false, qPref = '';
    try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); soft = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); } catch (_) { }
    try { qPref = localStorage.getItem('maestro-q') || ''; } catch (_) { }
    const off = /[?&]nopost=1/.test(location.search) || (!/[?&]post=1/.test(location.search) && (mobile || soft || qPref === 'eco' || qPref === 'fluide'));
    if (!off) {
      try {
        const pr = renderer.getPixelRatio(), rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: 4 });
        composer = new EffectComposer(renderer, rt);
        composer.addPass(new RenderPass(scene, cam));
        const ao = new GTAOPass(scene, cam, innerWidth, innerHeight); ao.blendIntensity = .9;
        ao.updateGtaoMaterial({ radius: .18, distanceExponent: 1.4, thickness: .6, scale: 1, samples: 12 });
        // les lueurs (sprites additifs) et objets transparents ne doivent pas assombrir l'occlusion
        const ov = ao.overrideVisibility.bind(ao);
        ao.overrideVisibility = function () { ov(); this.scene.traverse(o => { const m = o.material; if (o.isSprite || o.userData.noAO || (m && !Array.isArray(m) && m.transparent && !m.depthWrite)) o.visible = false; }); };
        composer.addPass(ao);
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .24, .35, 1.15));
        composer.addPass(new OutputPass());
        const vig = new ShaderPass(VignetteShader); vig.uniforms.offset.value = .92; vig.uniforms.darkness.value = 1.1; composer.addPass(vig);
      } catch (e) { console.warn('loge : post-traitement indisponible', e); composer = null; }
    }
  }
  const draw = now => {
    if (composer) {
      // garde-fou : 8 images de suite à plus de 55 ms en mouvement → retour au rendu direct
      if (lastDraw && now - lastDraw < 120) { slow = now - lastDraw > 55 ? slow + 1 : 0; if (slow > 8) { composer.dispose(); composer = null; } }
      lastDraw = now;
    }
    composer ? composer.render() : renderer.render(scene, cam);
  };
  try {   // couvertures et cartels repeints dès que les polices du site sont prêtes
    Promise.all([`italic 600 70px "Cormorant Garamond"`, `500 30px "Cormorant Garamond"`, `600 20px Inter`].map(f => document.fonts.load(f))).then(() => { if (alive) { R.fontsReady(); need = 3; } }).catch(() => { });
  } catch (_) { }
  const tgt = new THREE.Vector3(), base = new THREE.Vector3(), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // cadrage selon l'écran : champ horizontal conservé (écrans étroits), et en portrait l'image remonte au-dessus du panneau
  let rawFov = 52;
  function frameCam() {
    const w = innerWidth, h = innerHeight, portrait = w / h < .9, side = !portrait && h < 520 && w / h > 1.3;   // téléphone à l'horizontale : panneau à droite, image à gauche
    const fullH = portrait ? h * 1.45 : h, fullW = side ? w * 1.35 : w, ref = 16 / 9;
    cam.aspect = fullW / fullH; let f = rawFov;
    if (cam.aspect < ref) { const hf = 2 * Math.atan(Math.tan(f * Math.PI / 360) * ref); f = Math.min(portrait ? 96 : 80, 2 * Math.atan(Math.tan(hf / 2) / cam.aspect) * 180 / Math.PI * (portrait ? .82 : 1)); }
    cam.fov = f; if (portrait || side) cam.setViewOffset(fullW, fullH, fullW - w, fullH - h, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix();
  }
  const shot = name => (innerWidth / innerHeight < .9 && SHOTS[name + 'P']) || SHOTS[name];
  const setShot = s => { cam.position.set(...s.p); tgt.set(...s.t); rawFov = s.fov; frameCam(); cam.lookAt(tgt); base.copy(cam.position); };
  setShot(shot('loge'));
  let need = 3, anim = null, raf = 0, alive = true, lastIdle = 0;
  const go = (name, ms = 1400, then) => {
    const a = { p: base.clone(), t: tgt.clone(), fov: rawFov }, b = shot(name);
    anim = { t0: performance.now(), ms, a, b, then };
  };
  const doorAnim = { v: 0, to: 0 };
  function loop(now) {
    if (!alive) return; raf = requestAnimationFrame(loop);
    let moving = false;
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / anim.ms), e = ease(k);
      cam.position.lerpVectors(anim.a.p, new THREE.Vector3(...anim.b.p), e); tgt.lerpVectors(anim.a.t, new THREE.Vector3(...anim.b.t), e);
      rawFov = anim.a.fov + (anim.b.fov - anim.a.fov) * e; frameCam(); cam.lookAt(tgt); moving = true;
      if (k >= 1) { const th = anim.then; anim = null; base.copy(cam.position); th && th(); }
    }
    let shadows = false;
    if (Math.abs(doorAnim.v - doorAnim.to) > .001) { doorAnim.v += (doorAnim.to - doorAnim.v) * .08; R.leaf.rotation.y = doorAnim.v; R.stageLight.intensity = 30 * Math.abs(doorAnim.v) / 1.6; moving = shadows = true; }
    R.books.forEach(g => {
      const u = g.userData, want = u.base + (u.hover || u.on ? .035 : 0);
      if (Math.abs(g.position.y - want) > .0005) { g.position.y += (want - g.position.y) * .2; moving = shadows = true; }
      const ow = u.open ? 2.85 : 0; if (Math.abs(u.pivot.rotation.z - ow) > .002) { u.pivot.rotation.z += (ow - u.pivot.rotation.z) * .14; moving = shadows = true; }
    });
    if (!anim && !mobile && !reduced && now - lastIdle > 33) {   // souffle de la caméra au repos (30 i/s, ordinateur seulement)
      lastIdle = now; const k = now / 1000; cam.position.set(base.x + Math.sin(k * .37) * .012, base.y + Math.sin(k * .51) * .008, base.z); cam.lookAt(tgt); moving = true;
    }
    if (shadows) renderer.shadowMap.needsUpdate = true;
    if (moving || need > 0) { if (need > 0) need--; draw(now); placeTags(); }
  }
  raf = requestAnimationFrame(loop);
  addEventListener('resize', onResize);
  function onResize() { renderer.setSize(innerWidth, innerHeight); composer && composer.setSize(innerWidth, innerHeight); frameCam(); need = 2; }

  // ---------- interaction avec les partitions (clic sur une couverture) ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const pick = e => { const r = renderer.domElement.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ptr, cam); const hit = ray.intersectObjects(R.books, true)[0]; let o = hit && hit.object; while (o && !o.userData.piece) o = o.parent; return o; };
  renderer.domElement.addEventListener('pointermove', e => { if (step !== 'bureau') return; const o = pick(e); R.books.forEach(g => g.userData.hover = g === o); renderer.domElement.style.cursor = o ? 'pointer' : ''; need = 1; });
  renderer.domElement.addEventListener('click', e => { if (step !== 'bureau') return; const o = pick(e); if (o) choosePiece(o.userData.piece); });
  const proj = new THREE.Vector3();
  function placeTags() {
    if (step !== 'bureau') { tags.innerHTML = ''; return; }
    if (!tags.children.length) tags.innerHTML = R.books.map(g => { const p = api.pieces[g.userData.piece]; return `<div class="tag" data-p="${p.id}"><b>${p.title.length > 30 ? p.title.slice(0, 28) + '…' : p.title}</b><small>${p.subtitle}</small>${p.info ? `<small>${p.info}</small>` : ''}</div>`; }).join('');
    R.books.forEach((g, i) => { const el = tags.children[i]; proj.set(g.position.x, g.position.y + .06, g.position.z - .2).project(cam); el.style.left = (proj.x * .5 + .5) * innerWidth + 'px'; el.style.top = (-proj.y * .5 + .5) * innerHeight + 'px'; el.classList.toggle('on', g.userData.piece === choice.piece); el.onclick = () => choosePiece(g.userData.piece); });
  }

  // ---------- étapes ----------
  const choice = api.restore() || { role: S.role || 'solo', piece: api.current, mode: api.mode, beat: S.beatMode, level: S.level, prio: S.prio, room: api.room || '', twoScreens: false };
  choice.piece = api.current;
  let step = 'loge';
  const ORDER = ['loge', 'bureau', 'miroir', 'porte'];
  const dots = () => root.querySelectorAll('.steps i').forEach((d, i) => d.classList.toggle('on', i <= ORDER.indexOf(step)));
  const ROLES = [
    ['solo', L('Diriger', 'Conduct'), L('Seul en scène ; la lumière suit la musique.', 'Alone on stage; the lights follow the music.')],
    ['chef', L('Diriger à deux', 'Conduct as a duo'), L('Un ingénieur lumière vous rejoint (autre PC).', 'A lighting engineer joins (another PC).')],
    ['regie', L('Régie lumière', 'Lighting desk'), L('Projecteurs, couleurs, effets — seul sur la musique, ou avec un chef.', 'Spotlights, colours, effects — alone with the music, or with a conductor.')],
    ['listen', L('Écouter', 'Listen'), L('L’orchestre joue seul, installez-vous.', 'The orchestra plays on its own.')]
  ];
  const back = fn => { const el = panel.querySelector('#scBack'); if (el) el.onclick = fn; };
  function showLoge() {
    step = 'loge'; dots(); closeBooks(); go('loge', 1200);
    panel.classList.remove('hide');
    panel.innerHTML = `<div class="kick">${L('Acte I · La loge du chef', 'Act I · The conductor’s dressing room')}</div><h2>${L('Ce soir, qui êtes-vous ?', 'Tonight, who are you?')}</h2>
      <div class="cards">${ROLES.map(([k, t, d]) => `<button class="card${choice.role === k ? ' on' : ''}" data-r="${k}"><b>${t}</b><small>${d}</small></button>`).join('')}</div>
      <div class="row"><span class="note" id="scNote1">${nextNote()}</span><button class="cta" id="scNext1">${nextLabel()} →</button></div>`;
    panel.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      choice.role = b.dataset.r; panel.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b));
      panel.querySelector('#scNext1').textContent = nextLabel() + ' →'; panel.querySelector('#scNote1').textContent = nextNote();
    });
    panel.querySelector('#scNext1').onclick = () => showBureau();
  }
  // la régie choisit aussi l'œuvre (régie seule) ; avec un chef connecté, c'est la sienne qui est jouée
  function nextLabel() { return L('Au bureau', 'To the desk'); }
  function nextNote() { return choice.role === 'regie' ? L('Choisissez le morceau à éclairer ; avec un chef connecté, c’est le sien qui compte.', 'Pick the piece to light; with a conductor connected, theirs is used.') : L('Choisissez, puis passez au bureau.', 'Choose, then go to the desk.'); }
  function closeBooks() { R.books.forEach(g => { g.userData.open = 0; g.userData.hover = false; }); }
  function showBureau() {
    step = 'bureau'; dots(); panel.classList.add('hide'); tags.innerHTML = ''; closeBooks();
    R.books.forEach(g => g.userData.on = g.userData.piece === choice.piece);
    go('bureau', 1500, () => {
      if (step !== 'bureau') return;
      panel.classList.remove('hide');
      panel.innerHTML = `<div class="kick">${L('Acte II · Le bureau du chef', 'Act II · The conductor’s desk')}</div><h2>${L('Quelle partition ouvrez-vous ?', 'Which score do you open?')}</h2>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button><span class="note">${mobile ? L('Touchez une couverture, puis ouvrez-la.', 'Tap a cover, then open it.') : L('Choisissez une couverture (clic ou ← →), puis ouvrez-la.', 'Pick a cover (click or ← →), then open it.')}</span><button class="cta" id="scNext2">${L('Ouvrir la partition', 'Open the score')} →</button></div>`;
      back(showLoge);
      panel.querySelector('#scNext2').onclick = () => choosePiece(choice.piece, true);
      need = 2;
    });
  }
  let opening = false;
  function choosePiece(id, confirm) {
    if (opening) return;
    if (!confirm && id === choice.piece && step === 'bureau' && !panel.classList.contains('hide')) confirm = true;   // second clic sur la partition choisie : on l'ouvre
    choice.piece = id; R.books.forEach(g => g.userData.on = g.userData.piece === id); need = 2; placeTags();
    if (!confirm) return;
    opening = true; panel.classList.add('hide'); tags.innerHTML = '';
    R.books.forEach(g => { if (g.userData.piece === id) g.userData.open = 1; });            // la couverture s'ouvre sur la page de titre
    setTimeout(() => {
      opening = false;
      if (!alive) return;
      if (id !== api.current) { api.save(choice, choice.role === 'listen' ? 'porte' : 'miroir'); api.reloadPiece(id); return; }   // autre œuvre : la salle se reconstruit
      choice.role === 'listen' ? showPorte() : showMiroir();
    }, 900);
  }
  function seg(id, items, cur) { return `<div class="seg" id="${id}">${items.map(([v, t, s]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${t}${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>`; }
  function showMiroir() {
    step = 'miroir'; dots(); panel.classList.add('hide'); tags.innerHTML = ''; doorAnim.to = 0;
    go('miroir', 1400, () => {
      if (step !== 'miroir') return;
      panel.classList.remove('hide');
      const conductor = choice.role === 'solo' || choice.role === 'chef', duo = choice.role === 'chef' || choice.role === 'regie';
      const M = meter();
      panel.innerHTML = `<div class="kick">${L('Acte III · Devant le miroir', 'Act III · In front of the mirror')}</div><h2>${conductor ? L('Derniers réglages avant d’entrer', 'Final touches before going on') : choice.role === 'regie' ? L('La régie se prépare', 'The lighting desk gets ready') : L('Le concert va commencer', 'The concert is about to begin')}</h2>
        <div class="grid2">
          ${conductor ? `<div><div class="lbl">${L('Battue', 'Beating')}</div>${seg('scBeat', [['temps', L('Par temps', 'In beats'), L('un geste = un temps', 'one gesture = one beat')], ['mesure', L('À la mesure', 'In bars'), L(`un geste = une mesure (${M})`, `one gesture = one bar (${M})`)]], choice.beat)}</div>
          <div><div class="lbl">${L('Direction', 'Conducting with')}</div>${seg('scMode', [['cam', L('Caméra', 'Camera'), L('deux mains', 'both hands')], ['mouse', mobile ? L('Doigt', 'Finger') : L('Souris', 'Mouse'), mobile ? L('écran tactile', 'touchscreen') : L('et clavier (J)', 'and keyboard (J)')]], choice.mode)}</div>
          <div><div class="lbl">${L('Niveau', 'Level')}</div>${seg('scLevel', [['debutant', L('Débutant', 'Beginner')], ['musicien', L('Musicien', 'Musician')], ['maestro', 'Maestro']], choice.level)}</div>` : ''}
          ${mobile && conductor ? `<div><div class="lbl">${L('Image', 'Picture')}</div>${seg('scPrio', [['fluide', L('Fluidité', 'Smoothness')], ['nette', L('Netteté max', 'Max sharpness')]], choice.prio)}</div>` : ''}
          ${duo ? `<div><div class="lbl">${L('Salle à deux', 'Two-player room')}</div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input id="scRoom" placeholder="MAES-4281" maxlength="9" value="${choice.room || ''}"><button class="btn" id="scCreate">${L('Créer', 'Create')}</button><span class="note" id="scRoomNote">${api.roomInfo && api.roomInfo() ? api.roomInfo() : choice.role === 'regie' ? L('Sans code : l’orchestre joue seul, la lumière est à vous.', 'No code: the orchestra plays alone, the lighting is yours.') : L('L’un crée, l’autre saisit le même code.', 'One creates, the other enters the same code.')}</span></div></div>` : ''}
          ${choice.role === 'regie' ? `<div><div class="lbl">${L('Écrans', 'Screens')}</div>${seg('scTwo', [['0', L('Un écran', 'One screen')], ['1', L('Deux écrans', 'Two screens'), L('console sur l’écran HDMI', 'console on the HDMI screen')]], choice.twoScreens ? '1' : '0')}</div>` : ''}
        </div>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button>${conductor ? `<button class="btn" id="scReh">${L('Répétition guidée · 1 min', 'Guided rehearsal · 1 min')}</button>` : ''}<button class="cta" id="scNext3">${L('Vers la scène', 'To the stage')} →</button></div>`;
      const bindSeg = (id, key, fn) => { const el = panel.querySelector('#' + id); if (!el) return; el.querySelectorAll('button').forEach(b => b.onclick = () => { choice[key] = b.dataset.v; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn && fn(b.dataset.v); }); };
      bindSeg('scBeat', 'beat', v => api.setBeat(v)); bindSeg('scMode', 'mode', v => v === 'cam' && api.preload()); bindSeg('scLevel', 'level', v => api.setLevel(v)); bindSeg('scPrio', 'prio', v => api.setPrio(v));
      bindSeg('scTwo', 'twoScreens', v => { choice.twoScreens = v === '1'; });
      if (choice.mode === 'cam' && conductor) api.preload();
      const rc = panel.querySelector('#scCreate');
      if (rc) rc.onclick = async () => { try { const c = await api.hostRoom(choice.role, panel.querySelector('#scRoom').value); panel.querySelector('#scRoom').value = c; choice.room = c; choice.host = true; panel.querySelector('#scRoomNote').textContent = L('Code créé — donnez-le à l’autre poste.', 'Code created — give it to the other PC.'); } catch (e) { panel.querySelector('#scRoomNote').textContent = e.message; } };
      const ri = panel.querySelector('#scRoom'); if (ri) ri.oninput = () => { const v = ri.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (v !== ri.value) ri.value = v; choice.room = v; choice.host = false; };
      back(() => showBureau());
      const rh = panel.querySelector('#scReh'); if (rh) rh.onclick = () => enter(true);
      panel.querySelector('#scNext3').onclick = () => {
        if (choice.role === 'chef' && !String(choice.room || '').trim() && !api.roomInfo()) {   // diriger à deux : il faut un code de salle commun
          const n = panel.querySelector('#scRoomNote'); n.textContent = L('Créez un code, ou saisissez celui de l’autre poste.', 'Create a code, or enter the other PC’s code.'); n.style.color = '#f3c46b';
          const inp = panel.querySelector('#scRoom'); inp.focus(); inp.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
          return;
        }
        showPorte();
      };
    });
  }
  function showPorte() {
    step = 'porte'; dots(); panel.classList.add('hide'); tags.innerHTML = '';
    go('porte', 1300, () => {
      if (step !== 'porte') return;
      doorAnim.to = 1.6;   // la porte s'ouvre, la lumière de scène entre dans la loge
      panel.classList.remove('hide');
      const ready = api.ready();
      panel.innerHTML = `<div class="kick">${L('Acte IV · Les coulisses', 'Act IV · Backstage')}</div><h2>${L('La salle est pleine. On vous attend.', 'The hall is full. They are waiting for you.')}</h2>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button><span class="note" id="scWait">${ready ? '' : L('La salle se prépare…', 'The hall is getting ready…')}</span>
        <button class="cta" id="scGo" ${ready ? '' : 'disabled'}>${choice.role === 'regie' ? L('Prendre la régie', 'Take the desk') : choice.role === 'listen' ? L('Entrer dans la salle', 'Enter the hall') : L('Entrer en scène', 'Walk on stage')}</button></div>`;
      back(() => { doorAnim.to = 0; choice.role === 'listen' ? showBureau() : showMiroir(); });
      const goBtn = panel.querySelector('#scGo');
      if (!ready) { const iv = setInterval(() => { if (!alive) return clearInterval(iv); if (api.ready()) { clearInterval(iv); goBtn.disabled = false; const w = panel.querySelector('#scWait'); if (w) w.textContent = ''; } }, 300); }
      goBtn.onclick = () => enter(false);
    });
  }
  // ---------- entrée en scène : on franchit la porte, éclat de lumière, la salle apparaît ----------
  let entering = false;
  function enter(rehearsal) {
    if (entering) return; entering = true; step = 'sortie';
    panel.classList.add('hide'); tags.innerHTML = '';
    doorAnim.to = 1.6;
    api.apply(choice);                         // rôle, battue, niveau, salle… (avant le clic qui débloque le son)
    api.begin(choice, rehearsal);              // dans le geste utilisateur : son + caméra autorisés
    go('sortie', 1000);
    setTimeout(() => { fade.style.opacity = 1; }, 350);
    setTimeout(() => { root.style.transition = 'opacity .6s'; root.style.opacity = 0; }, 1100);
    setTimeout(dispose, 1800);
  }
  function dispose() {
    alive = false; cancelAnimationFrame(raf); removeEventListener('resize', onResize); window.__scnKey = null;
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); }); });
    try { composer && composer.dispose(); } catch (_) { }
    renderer.dispose(); try { renderer.forceContextLoss(); } catch (_) { } root.remove(); st0.remove();
    api.done && api.done();
  }
  // reprise après rechargement (changement d'œuvre) ou invitation : on reprend à l'étape demandée
  const from = api.resumeAt;
  if (from === 'miroir') { setShot(shot('bureau')); showMiroir(); }
  else if (from === 'porte') { setShot(shot('bureau')); showPorte(); }
  else if (from === 'bureau') showBureau();
  else showLoge();
  // ---------- clavier : Entrée = suivant, Échap = retour, ← → = choix ----------
  function onKey(e) {
    if (!alive || e.target.tagName === 'INPUT' && e.key !== 'Enter') return;
    if (e.key === 'Enter') { const c = panel.classList.contains('hide') ? null : panel.querySelector('.cta:not([disabled])'); if (c) { e.preventDefault(); c.click(); } }
    else if (e.key === 'Escape') { const b = panel.querySelector('#scBack'); if (b && !panel.classList.contains('hide')) { e.preventDefault(); b.click(); } }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const d = e.key === 'ArrowRight' ? 1 : -1;
      if (step === 'bureau') { const ids = R.books.map(g => g.userData.piece), i = ids.indexOf(choice.piece); choosePiece(ids[(i + d + ids.length) % ids.length]); e.preventDefault(); }
      else if (step === 'loge') { const cards = [...panel.querySelectorAll('[data-r]')], i = cards.findIndex(c => c.dataset.r === choice.role); cards[(i + d + cards.length) % cards.length].click(); e.preventDefault(); }
    }
  }
  window.__scnKey = onKey;
  return { dispose };
}
