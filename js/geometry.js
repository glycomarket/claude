/* =====================================================================
   GÉOMÉTRIE — fusion de pièces colorées multi-matériaux.
   Chaque pièce porte une couleur (vertex colors) et une clé de matériau PBR ;
   merge() produit UNE géométrie avec un groupe par matériau → peu d'appels de dessin.
   ===================================================================== */
import * as THREE from 'three';
import { M } from './materials.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

// P(geo, couleur, position, rotation, échelle, matériau)
export function P(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], mat = 'cloth') {
  return { geo, color, mat, m: new THREE.Matrix4().compose(_v.set(...p).clone(), _q.setFromEuler(_e.set(...r)).clone(), _s.set(...s).clone()) };
}
export const withMat = (parts, mat) => parts.map(pt => ({ ...pt, mat }));
export const transformParts = (parts, m4) => parts.map(pt => ({ ...pt, m: m4.clone().multiply(pt.m) }));

export function merge(parts, pre) {
  const byMat = new Map();
  for (const pt of parts) { if (!byMat.has(pt.mat)) byMat.set(pt.mat, []); byMat.get(pt.mat).push(pt); }
  const keys = [...byMat.keys()], list = [];
  for (const k of keys) for (const pt of byMat.get(k)) {
    const g = pt.geo.index ? pt.geo.toNonIndexed() : pt.geo.clone();
    g.applyMatrix4(pt.m); if (pre) g.applyMatrix4(pre);
    list.push([g, pt.color, k]);
  }
  let n = 0; list.forEach(([g]) => n += g.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const out = new THREE.BufferGeometry(); let o = 0, gStart = 0, cur = null, gi = -1;
  const c = new THREE.Color();
  list.forEach(([g, colr, k]) => {
    const cnt = g.attributes.position.count;
    if (k !== cur) { if (cur !== null) out.addGroup(gStart, o - gStart, gi); cur = k; gi++; gStart = o; }
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    const own = colr == null && g.attributes.color;
    if (!own) { if (colr && colr.isColor) c.copy(colr); else c.set(colr ?? 0xffffff); }
    for (let i = 0; i < cnt; i++) {
      const j = (o + i) * 3;
      if (own) { cl[j] = g.attributes.color.getX(i); cl[j + 1] = g.attributes.color.getY(i); cl[j + 2] = g.attributes.color.getZ(i); }
      else { cl[j] = c.r; cl[j + 1] = c.g; cl[j + 2] = c.b; }
    }
    o += cnt; g.dispose();
  });
  if (cur !== null) out.addGroup(gStart, o - gStart, gi);
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  out.userData.mats = keys;
  return out;
}
// Mesh multi-matériaux à partir d'une géométrie fusionnée
export function meshOf(geo, opts = {}) {
  const mats = geo.userData.mats.map(k => { if (!M[k]) throw new Error('Matériau inconnu : ' + k); return M[k]; });
  const m = new THREE.Mesh(geo, mats.length === 1 ? mats[0] : mats);
  m.castShadow = opts.cast ?? true; m.receiveShadow = opts.receive ?? true;
  return m;
}
export const build = (parts, opts) => meshOf(merge(parts), opts);

export function lathe(pts, seg = 20) { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); }
export function ringSector(r0, r1, a0, a1, depth, seg = 64) {
  const sh = new THREE.Shape(), d = Math.PI / 180;
  for (let i = 0; i <= seg; i++) { const a = (a0 + (a1 - a0) * i / seg) * d; const p = [r1 * Math.sin(a), r1 * Math.cos(a)]; i ? sh.lineTo(...p) : sh.moveTo(...p); }
  for (let i = seg; i >= 0; i--) { const a = (a0 + (a1 - a0) * i / seg) * d; sh.lineTo(r0 * Math.sin(a), r0 * Math.cos(a)); }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); return g;
}
export const tube = (pts, r, seg = 24, rs = 6, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed), seg, r, rs, closed);

// Primitives partagées
export const G = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cylT: new THREE.CylinderGeometry(.82, 1, 1, 16),
  sph: new THREE.SphereGeometry(1, 18, 14),
  sphLo: new THREE.SphereGeometry(1, 10, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  cap: new THREE.CapsuleGeometry(1, 1, 3, 8),     // rayon 1, longueur 1 (+2 calottes)
  cone4: new THREE.ConeGeometry(1, 1, 4),
  cone: new THREE.ConeGeometry(1, 1, 12)
};
// Capsule entre deux points (doigts, phalanges)
export function capsuleBetween(a, b, r, color, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  // capsule de rayon 1 et de longueur (L-2r)/r, mise à l'échelle r : longueur totale = L
  const g = new THREE.CapsuleGeometry(1, Math.max(.01, (L - 2 * r) / r), 3, 8);
  return { geo: g, color, mat, m: new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), q, new THREE.Vector3(r, r, r)) };
}
