/* =====================================================================
   SALLE : GRAND AUDITORIUM DE LA PHILHARMONIE LUXEMBOURG
   Géométrie exportée de la maquette « Philharmonie_Luxembourg_3D » (sans
   musiciens ni effets), alignée sur notre repère : l'estrade du chef au point
   C, l'orchestre vers −Z, la salle vers +Z.
   - Relevé du relief de la scène (lancer de rayons) → groundAt(x, z) pour poser
     chaque musicien, chaise et pupitre exactement sur le plancher / les praticables.
   - Fusion des pièces par matériau (≈ 40 appels de dessin au lieu de ~1 000).
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { asset } from './pieces.js';

export const VENUE = { ready: false, root: null, grid: null };
// repère de la maquette : chef en (-11.5, scène, 0), orchestre vers −X
const SRC_CONDUCTOR = new THREE.Vector3(-11.5, 0, 0);

export async function loadVenue(scene, C) {
  const gltf = await new GLTFLoader().loadAsync(asset('assets/hall/luxembourg.glb'));
  const src = gltf.scene; src.updateMatrixWorld(true);
  // hauteur du plancher de scène sous le chef
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), meshes = [];
  src.traverse(o => { if (o.isMesh && !o.isInstancedMesh) meshes.push(o); });
  const floorAt = (x, z) => { ray.set(new THREE.Vector3(x, 6, z), down); ray.far = 9; const h = ray.intersectObjects(meshes, false).find(i => i.point.y < 4.5); return h ? h.point.y : null; };
  const stageY = floorAt(-12.2, 0.6) ?? floorAt(-13, 0) ?? 1.1;
  // transformation : rotation −90° (−X → −Z), chef en C, plancher de scène à y = 0
  const root = new THREE.Group();
  root.rotation.y = -Math.PI / 2;
  // x' = −z ; z' = x  →  (−11.5, 0) ↦ (0, −11.5) ; on décale pour arriver en C
  root.position.set(C.x, -stageY, C.z + 11.5);
  root.updateMatrixWorld(true);
  // relevé du relief de la scène dans NOTRE repère (grille 0,5 m)
  const inv = root.matrixWorld.clone().invert(), p = new THREE.Vector3();
  const G = { x0: -12, z0: C.z - 13, step: .5, nx: 49, nz: 33, h: [] };
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    p.set(G.x0 + i * G.step, 0, G.z0 + j * G.step).applyMatrix4(inv);
    const y = floorAt(p.x, p.z); G.h.push(y === null ? null : y - stageY);
  }
  VENUE.grid = G;
  // fusion par matériau des maillages statiques (les instances restent telles quelles)
  const groups = new Map(), keep = [];
  src.traverse(o => {
    if (!o.isMesh) return;
    if (o.isInstancedMesh) { keep.push(o); return; }
    const mat = o.material; if (!groups.has(mat)) groups.set(mat, []); groups.get(mat).push(o);
  });
  for (const [mat, list] of groups) {
    const geos = list.map(o => {
      let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      return g;
    });
    const anyNonIdx = geos.some(g => !g.index);
    let merged = null;
    try { merged = mergeGeometries(anyNonIdx ? geos.map(g => g.index ? g.toNonIndexed() : g) : geos, false); } catch (_) { merged = null; }
    if (!merged) { list.forEach(o => { const c = o.clone(); c.applyMatrix4(o.matrixWorld); root.add(c); }); continue; }
    const m = new THREE.Mesh(merged, mat);
    m.receiveShadow = true; m.castShadow = merged.attributes.position.count < 400000;
    root.add(m);
  }
  keep.forEach(o => { const w = o.matrixWorld.clone(); o.parent.remove(o); o.matrix.copy(w); o.matrix.decompose(o.position, o.quaternion, o.scale); o.receiveShadow = true; o.castShadow = false; root.add(o); });
  // matériaux : réglages PBR cohérents avec notre éclairage (reflets de l'HDRI procédurale)
  root.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(mt => { if (mt.isMeshStandardMaterial) mt.envMapIntensity = mt.metalness > .5 ? 1.2 : .55; }); });
  scene.add(root);
  VENUE.root = root; VENUE.ready = true;
  return VENUE;
}

// Hauteur du plancher (scène / praticables) en (x, z), interpolée ; null hors relevé
export function groundAt(x, z) {
  const G = VENUE.grid; if (!G) return null;
  const fx = (x - G.x0) / G.step, fz = (z - G.z0) / G.step;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= G.nx - 1 || j >= G.nz - 1) return null;
  const v = (a, b) => G.h[b * G.nx + a];
  const c = [v(i, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)];
  if (c.some(h => h === null)) return c.find(h => h !== null) ?? null;
  // marche (praticable) : on prend le plus haut des 4 voisins si l'écart est franc, sinon on interpole
  const mx = Math.max(...c), mn = Math.min(...c);
  if (mx - mn > .12) return mx;
  const u = fx - i, w = fz - j;
  return (c[0] * (1 - u) + c[1] * u) * (1 - w) + (c[2] * (1 - u) + c[3] * u) * w;
}
