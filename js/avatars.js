/* =====================================================================
   AVATARS RÉALISTES (6 personnages riggés MakeHuman : 3 hommes, 3 femmes)
   Chaque musicien procédural garde son « rig » invisible (buste, tête, bras,
   instrument, ancres d'IK). L'avatar est piloté par ce rig à chaque image :
   - colonne (3 vertèbres) et tête recopient le balancement et le regard ;
   - bras : IK deux os sur la VRAIE longueur des bras de l'avatar, vers les
     ancres de l'instrument (archet, manche, pistons, clés…), coude orienté ;
   - poignet : orienté sur l'instrument (repère de main), doigts recourbés,
     doigts de la main gauche qui frappent la touche ;
   - jambes : position assise (cuisses à l'horizontale, pieds à plat) ou debout.
   Squelette au repos en T, sans rotation : tout se calcule en directions.
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { asset } from './pieces.js';
import { spick, srnd } from './core.js';

export const AV = { ready: false, templates: [] };
const KEYS = ['m1', 'm2', 'm3', 'w2', 'w3'];   // (w1 n'a pas de tenue : écarté)

export async function loadAvatars() {
  const loader = new GLTFLoader();
  const res = await Promise.allSettled(KEYS.map(k => loader.loadAsync(asset(`assets/avatars/${k}.glb`))));
  res.forEach((r, i) => { if (r.status === 'fulfilled') AV.templates.push({ key: KEYS[i], woman: KEYS[i][0] === 'w', scene: r.value.scene }); });
  AV.templates.forEach(t => t.scene.traverse(o => {
    if (o.isMesh) {
      o.frustumCulled = false;
      const n = o.material.name || '';
      o.castShadow = /body|suit/.test(n); o.receiveShadow = true;
      if (o.material.isMeshStandardMaterial) {
        o.material.envMapIntensity = /suit/.test(n) ? .5 : .6;
        if (/body/.test(n)) o.material.roughness = .5;
        if (/suit/.test(n)) { o.material.color.setHex(0x3a3a44); o.material.roughness = .7; }   // tenue de concert noire
        if (/shoe|boot/.test(n)) o.material.color.setHex(0x2a2a2e);
      }
    }
  }));
  AV.ready = AV.templates.length > 0;
  return AV.ready;
}

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = Q(), _q2 = Q(), _q3 = Q();
// main : axes de l'avatar (doigts ±X, paume −Y) → axes de la main du rig (doigts −Y, paume +Z)
const HAND_FIX = {
  l: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().set(0, -1, 0), V().set(0, 0, -1), V().set(1, 0, 0))),
  r: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().set(0, 1, 0), V().set(0, 0, -1), V().set(-1, 0, 0)))
};

export function attachAvatar(m, { female, standing, hip, key }) {
  const pool = AV.templates.filter(t => t.woman === female);
  const tpl = key ? AV.templates.find(t => t.key === key) : spick(pool.length ? pool : AV.templates);
  const root = SkeletonUtils.clone(tpl.scene);
  const bones = {}; root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  // échelle : tête–bassin ≈ 0,62 m (comme le rig) avec une petite variation de stature
  root.updateMatrixWorld(true);
  const hy = bones.head.getWorldPosition(V()).y, py = bones.pelvis.getWorldPosition(V()).y;
  const s = .62 / Math.max(.4, hy - py) * srnd(.96, 1.04);
  root.scale.setScalar(s);
  root.position.set(0, hip - py * s, 0);
  m.g.add(root);
  // directions de repos (os → enfant), en repère local de l'os
  const rest = {};
  const child = { upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', thigh_l: 'calf_l', calf_l: 'foot_l', thigh_r: 'calf_r', calf_r: 'foot_r', foot_l: 'ball_l', foot_r: 'ball_r' };
  for (const k in child) if (bones[k] && bones[child[k]]) rest[k] = bones[child[k]].position.clone().normalize();
  const len = side => ({ a: bones['lowerarm_' + side].position.length() * s, b: bones['hand_' + side].position.length() * s });
  m.av = { root, bones, rest, s, standing, hip, L: len('l'), R: len('r'), fingers: {
    l: ['index', 'middle', 'ring', 'pinky'].map(f => [1, 2, 3].map(i => bones[`${f}_0${i}_l`]).filter(Boolean)),
    r: ['index', 'middle', 'ring', 'pinky'].map(f => [1, 2, 3].map(i => bones[`${f}_0${i}_r`]).filter(Boolean)),
    tl: [1, 2, 3].map(i => bones[`thumb_0${i}_l`]).filter(Boolean), tr: [1, 2, 3].map(i => bones[`thumb_0${i}_r`]).filter(Boolean) } };
  // le corps procédural devient un rig invisible (on garde instruments, archet, baguette)
  m.tm && (m.tm.visible = false);
  m.head && m.head.children.forEach(c => { if (c.isMesh) c.visible = false; });
  for (const arm of [m.L, m.R]) if (arm) { arm.sh.children.forEach(c => { if (c.isMesh) c.visible = false; }); arm.el.children.forEach(c => { if (c.isMesh) c.visible = false; }); arm.wr.children.forEach(c => { if (c.isMesh && !c.userData.keep) c.visible = false; }); if (arm.fingers) arm.fingers.visible = false; }
  if (!standing) seatLegs(m.av);
  return m.av;
}

// oriente un os pour que sa direction de repos pointe vers dirWorld
function aim(bone, restDir, dirWorld) {
  bone.parent.getWorldQuaternion(_q).invert();
  _e.copy(dirWorld).applyQuaternion(_q).normalize();
  bone.quaternion.setFromUnitVectors(restDir, _e);
  bone.updateMatrixWorld(true);
}
function seatLegs(av) {
  const B = av.bones; av.root.updateMatrixWorld(true);
  const fwd = V().set(0, 0, 1).applyQuaternion(av.root.parent.getWorldQuaternion(Q()));
  for (const sd of ['l', 'r']) {
    const spread = sd === 'l' ? .12 : -.12, f = fwd.clone(), side = V().set(1, 0, 0).applyQuaternion(av.root.parent.getWorldQuaternion(Q()));
    aim(B['thigh_' + sd], av.rest['thigh_' + sd], f.clone().addScaledVector(side, spread).add(V().set(0, -.08, 0)));
    aim(B['calf_' + sd], av.rest['calf_' + sd], V().set(0, -1, 0).addScaledVector(f, .12));
    if (B['foot_' + sd] && av.rest['foot_' + sd]) aim(B['foot_' + sd], av.rest['foot_' + sd], f.clone().add(V().set(0, -.25, 0)));
  }
}

// IK deux os sur l'avatar (épaule → coude → poignet), pôle en monde
function armIK(av, sd, target, pole) {
  const B = av.bones, up = B['upperarm_' + sd], lo = B['lowerarm_' + sd], { a, b } = av[sd === 'l' ? 'L' : 'R'];
  const S0 = up.getWorldPosition(_a), d = _b.subVectors(target, S0);
  const L = Math.min(Math.max(d.length(), .05), (a + b) * .999); d.normalize();
  const p = _c.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const cosA = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * L))), sinA = Math.sqrt(1 - cosA * cosA);
  const E = _d.copy(S0).addScaledVector(d, a * cosA).addScaledVector(p, a * sinA);
  aim(up, av.rest['upperarm_' + sd], _e.subVectors(E, S0).clone());
  const T = V().copy(S0).addScaledVector(d, L);
  aim(lo, av.rest['lowerarm_' + sd], T.sub(lo.getWorldPosition(V())));
}

const _ex = new THREE.Euler();
/* Pilotage d'un musicien : rig procédural → squelette de l'avatar */
export function driveAvatar(m, now, energy) {
  const av = m.av; if (!av) return;
  const B = av.bones;
  // colonne : on répartit la rotation du buste sur les 3 vertèbres (+ respiration)
  const r = m.torso.rotation, br = m.tm ? (m.tm.scale.z - 1) : 0;
  for (const [k, w] of [['spine_01', .3], ['spine_02', .35], ['spine_03', .35]]) if (B[k]) B[k].quaternion.setFromEuler(_ex.set(r.x * w - br * .6 * w, r.y * w, r.z * w));
  // tête et cou
  const h = m.head.rotation;
  if (B.neck_01) B.neck_01.quaternion.setFromEuler(_ex.set(h.x * .35, h.y * .4, h.z * .35));
  if (B.head) B.head.quaternion.setFromEuler(_ex.set(h.x * .65, h.y * .6, h.z * .65));
  av.root.updateMatrixWorld(true);
  // bras : cible = poignet du rig (lui-même placé par l'IK du rig sur l'instrument)
  const tq = m.torso.getWorldQuaternion(_q3);
  for (const [sd, arm, frame, pole] of [['l', m.L, m.extra.hL, [1, -.8, -.5]], ['r', m.R, m.extra.hR, [-1, -.8, -.5]]]) {
    if (!arm) continue;
    const T = arm.wr.getWorldPosition(V());
    armIK(av, sd, T, V().set(...pole).normalize().applyQuaternion(tq));
    const hand = B['hand_' + sd];
    // poignet : orientation du repère de main de l'instrument, sinon celle de l'avant-bras du rig
    const want = (frame || arm.wr).getWorldQuaternion(_q2).multiply(HAND_FIX[sd]);
    hand.parent.getWorldQuaternion(_q).invert();
    const local = _q.multiply(want);
    hand.quaternion.identity().slerp(local, frame ? .85 : .6);
    hand.updateMatrixWorld(true);
    // doigts : recourbés autour de l'instrument ; main gauche des cordes : frappe + vibrato
    const curlBase = m.type === 'violin' || m.type === 'viola' || m.type === 'cello' || m.type === 'bass' ? (sd === 'l' ? .55 : .7) : m.ik ? .5 : .35;
    const tap = arm.fingers ? -arm.fingers.rotation.x : 0;
    av.fingers[sd].forEach((chain, fi) => chain.forEach((bn, j) => { const c = curlBase * (j === 0 ? .7 : 1) + (sd === 'l' ? tap * (fi === (Math.floor(now * 3 + m.seed) % 3) ? 1.6 : .3) : tap * .5); bn.rotation.set(0, 0, (sd === 'l' ? -1 : 1) * c); }));
    av.fingers['t' + sd].forEach((bn, j) => bn.rotation.set(0, (sd === 'l' ? -1 : 1) * .25 * (j + 1) * curlBase, 0));
  }
}
