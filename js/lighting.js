/* =====================================================================
   ÉCLAIRAGE CINÉMATOGRAPHIQUE
   - Environment map HDRI procédurale (lustres chauds, balcons dorés, fond sombre)
     pré-filtrée par PMREMGenerator → reflets crédibles sur métaux et vernis.
   - Lumière principale à ombres PCF douces 4096², projecteurs de pupitre 1024²
     (normalBias ajusté), faisceaux volumétriques doux + poussière dorée.
   Unités physiques (three r160 : intensités en candela / lux, décroissance ²).
   ===================================================================== */
import * as THREE from 'three';
import { S, SECTIONS, SEC_COLOR, clamp, isMobile, rnd } from './core.js';
import { glowTex } from './textures.js';
import { musicians, C } from './musicians.js';

export const L = { spots: {}, beams: {}, dusts: {}, key: null, chand: null, fill: null, rim: null, screen: null };
// État de la régie lumière (DMX) — piloté localement ou par l'ingénieur lumière à distance
export const DMX = { spots: { violons: true, bois: true, cuivres: true, violoncelles: true, chef: true }, color: '#ffe8c8', master: 1, beams: .6, flash: 0, strobe: false, blackout: false, screenDown: false, img: null, rev: 0 };
const _wash = new THREE.Color(), _base = { fill: new THREE.Color(0xffe2b8), key: new THREE.Color(0xffe6c4) };

export function buildEnvironment(renderer, scene) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.05, .018, .012), side: THREE.BackSide })));
  const add = (geo, color, pos, rot) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); m.position.set(...pos); if (rot) m.rotation.set(...rot); env.add(m); return m; };
  // plafond chaud et lustres très lumineux
  add(new THREE.PlaneGeometry(30, 30), new THREE.Color(.5, .3, .14), [0, 14, -2], [Math.PI / 2, 0, 0]);
  [[0, 10.5, -1], [-6.5, 11, 2], [6.5, 11, 2], [-5.5, 11.6, -4], [5.5, 11.6, -4]].forEach(p => add(new THREE.SphereGeometry(1.1, 16, 12), new THREE.Color(14, 9.5, 5.5), p));
  // galerie dorée en anneau, fenêtres en arc, orgue argenté
  add(new THREE.TorusGeometry(13, .55, 8, 64), new THREE.Color(2.6, 1.7, .7), [0, 8.6, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(new THREE.PlaneGeometry(1.6, 3), new THREE.Color(2.2, 1.4, .7), [Math.sin(a) * 14, 4.5, Math.cos(a) * 14], [0, a + Math.PI, 0]); }
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; add(new THREE.BoxGeometry(.35, 7, .35), new THREE.Color(1.8, 1.1, .45), [Math.sin(a) * 13.6, 3.5, Math.cos(a) * 13.6]); }
  add(new THREE.PlaneGeometry(9, 5), new THREE.Color(1.3, 1.3, 1.4), [0, 10.5, -13]);
  // sol : parquet et tapis bordeaux, rampe lumineuse
  add(new THREE.PlaneGeometry(60, 60), new THREE.Color(.16, .06, .03), [0, -.7, 0], [-Math.PI / 2, 0, 0]);
  add(new THREE.BoxGeometry(24, .15, .15), new THREE.Color(6, 4.5, 2.4), [0, .05, 4.3]);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, .03);
  scene.environment = rt.texture;
  pm.dispose();
  return rt.texture;
}

export function buildLights(scene) {
  L.fill = new THREE.HemisphereLight(0xffe2b8, 0x1a0804, .75); scene.add(L.fill);
  const key = L.key = new THREE.DirectionalLight(0xffe6c4, 1.9);
  key.position.set(-7, 17, 14); key.target.position.set(0, 0, 0);
  const sc = key.shadow.camera; sc.left = -15; sc.right = 15; sc.top = 14; sc.bottom = -10; sc.near = 4; sc.far = 45;
  key.shadow.bias = -.0002; key.shadow.normalBias = .035; key.shadow.radius = 3;
  scene.add(key, key.target);
  L.chand = new THREE.PointLight(0xffd6a0, 55, 28, 2); L.chand.position.set(0, 9.5, C.z - 5); scene.add(L.chand);
  const organ = new THREE.SpotLight(0xffb35a, 90, 30, .55, .7, 2);
  organ.position.set(0, 1.5, C.z - 6); organ.target.position.set(0, 7, C.z - 14); scene.add(organ, organ.target);
  // contre-jour chaud sur le chef (détache sa silhouette)
  const rim = L.rim = new THREE.SpotLight(0xffd8a8, 60, 16, .35, .8, 2); rim.position.set(C.x, 7, C.z - 6); rim.target.position.set(C.x, 1.3, C.z); scene.add(rim, rim.target);
  buildScreen(scene);
}

// Faisceau volumétrique : cône additif, doux sur les bords (fresnel) et dans la longueur, bruit qui dérive
function beamMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vec4 mv = viewMatrix * w; vV = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float along = smoothstep(0.0, .35, 1.0 - vUv.y) * mix(.35, 1.0, vUv.y);
        float smoke = .65 + .35 * n3(vW * 1.3 + vec3(0., uTime * .15, uTime * .05)) + .2 * n3(vW * 3.1 - uTime * .1);
        gl_FragColor = vec4(uColor * edge * along * smoke * uOpacity, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
}

export function buildSectionSpots(scene) {
  SECTIONS.forEach(sec => {
    const ms = musicians.filter(m => m.sec === sec), c = new THREE.Vector3();
    ms.forEach(m => c.add(m.g.position)); c.divideScalar(ms.length);
    const color = new THREE.Color(SEC_COLOR[sec]).lerp(new THREE.Color(0xffe8c8), .55);
    const sp = new THREE.SpotLight(color, 200, 32, .36, .55, 2);
    const src = new THREE.Vector3(c.x * .55 + C.x * .45, 13, c.z * .5 + (C.z + 2) * .5);
    sp.position.copy(src); sp.target.position.copy(c);
    sp.shadow.mapSize.set(1024, 1024); sp.shadow.bias = -.0012; sp.shadow.normalBias = .07; sp.shadow.radius = 2; sp.shadow.camera.near = 6; sp.shadow.camera.far = 20;
    scene.add(sp, sp.target); L.spots[sec] = sp; sp.userData.center = c;
    const len = src.distanceTo(c), rad = Math.tan(.36) * len;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, len, 48, 1, true), beamMaterial(color.clone().lerp(new THREE.Color(1, 1, 1), .4)));
    cone.position.copy(src.clone().add(c).multiplyScalar(.5)); cone.lookAt(c); cone.rotateX(-Math.PI / 2);
    cone.userData.noAO = true; cone.renderOrder = 5; scene.add(cone); L.beams[sec] = cone;
    const N = isMobile ? 120 : 260, pos = new Float32Array(N * 3), base = [], axis = c.clone().sub(src);
    const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize(), v = axis.clone().cross(u).normalize();
    for (let i = 0; i < N; i++) { const t = rnd(.25, .98), rr = Math.sqrt(Math.random()) * rad * t * .95, an = rnd(0, 6.28); const q = src.clone().addScaledVector(axis, t).addScaledVector(u, Math.cos(an) * rr).addScaledVector(v, Math.sin(an) * rr); base.push(q, rnd(0, 6.28)); pos.set([q.x, q.y, q.z], i * 3); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .04, map: glowTex(), color: 0xffd98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    dust.userData.base = base; scene.add(dust); L.dusts[sec] = dust;
  });
}

export function updateLights(dt, now) {
  const playing = S.phase === 'playing' || S.phase === 'fermata';
  // régie : master, flash (décroissance), stroboscope, blackout
  DMX.flash = Math.max(0, DMX.flash - dt * 3.5);
  const strobe = DMX.strobe ? (Math.floor(now * 12) % 2 ? 1 : .05) : 1;
  const master = DMX.blackout ? 0 : DMX.master * strobe, boost = 1 + DMX.flash * 3;
  _wash.set(DMX.color);
  L.fill.color.copy(_base.fill).lerp(_wash, .55); L.fill.intensity = (.75 * master + .04) * (1 + DMX.flash);
  L.key.color.copy(_base.key).lerp(_wash, .35); L.key.intensity = 1.9 * master * boost;
  L.rim.intensity = (DMX.spots.chef ? 60 : 0) * master * boost;
  SECTIONS.forEach(sec => {
    const on = S.section === sec, tutti = S.section === 'tutti', sp = L.spots[sec];
    const target = (on ? 700 : tutti ? (playing ? 260 + S.bands[sec] * 180 : 220) : 40) * (S.phase === 'finished' ? 1.5 : 1) * (DMX.spots[sec] ? 1 : .08) * master * boost;
    sp.intensity += (target - sp.intensity) * clamp(dt * (DMX.flash > .05 || DMX.strobe || DMX.blackout ? 30 : 5), 0, 1);
    sp.color.copy(sp.userData.baseColor || (sp.userData.baseColor = sp.color.clone())).lerp(_wash, .5);
    const b = L.beams[sec].material.uniforms; b.uOpacity.value = clamp(sp.intensity / 620, 0, 1) * .27 * DMX.beams; b.uTime.value = now; b.uColor.value.copy(sp.color);
    const d = L.dusts[sec], pa = d.geometry.attributes.position, base = d.userData.base;
    d.material.opacity = clamp(sp.intensity / 400, 0, .95) * (.75 + .25 * Math.sin(now * 3.1));
    for (let i = 0; i < base.length / 2; i++) { const q = base[i * 2], s = base[i * 2 + 1]; pa.setXYZ(i, q.x + Math.sin(now * .3 + s) * .25, q.y + Math.sin(now * .21 + s * 2) * .3, q.z + Math.cos(now * .27 + s) * .25); }
    pa.needsUpdate = true;
  });
  L.chand.intensity = (45 + (S.db + 18) / 21 * 25) * master;
  updateScreen(dt);
}

/* ---------- Écran motorisé (descend sur scène, affiche la photo envoyée par la régie) ---------- */
function buildScreen(scene) {
  const g = new THREE.Group(), W = 6.4, H = 3.6;
  const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveIntensity: 0, roughness: .9, metalness: 0 });
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W + .2, .16, .16), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: .5, metalness: .6 }));
  frame.position.y = H / 2 + .08;
  const cables = [-1, 1].map(s => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1, 6), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: .8, roughness: .3 })); c.position.x = s * (W / 2 - .2); return c; });
  g.add(canvas, frame, ...cables);
  g.position.set(C.x, 16, C.z - 9.5); g.userData = { y: 16, W, H, cables, mat };
  g.visible = false; scene.add(g); L.screen = g;
}
let shownImg = null;
function updateScreen(dt) {
  const g = L.screen; if (!g) return;
  const target = DMX.screenDown ? 5.2 : 16;
  g.userData.y += (target - g.userData.y) * Math.min(1, dt * .9);
  g.position.y = g.userData.y; g.visible = g.userData.y < 15.6;
  g.userData.cables.forEach(c => { const l = Math.max(.1, 18 - g.position.y - g.userData.H / 2); c.scale.y = l; c.position.y = g.userData.H / 2 + l / 2; });
  if (DMX.img !== shownImg) {
    shownImg = DMX.img; const m = g.userData.mat;
    if (shownImg) { new THREE.TextureLoader().load(shownImg, t => { t.colorSpace = THREE.SRGBColorSpace; m.map = t; m.emissiveMap = t; m.color.set(0xffffff); m.emissiveIntensity = .9; m.needsUpdate = true; }); }
    else { m.map = null; m.emissiveMap = null; m.color.set(0x111111); m.emissiveIntensity = 0; m.needsUpdate = true; }
  }
}
