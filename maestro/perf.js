/* =====================================================================
   OPTIMISATIONS DU RENDU (sans changer l'image)
   Mesures sur la maquette : 6,8 M de triangles, dont 5 M pour les 1 883
   fauteuils (≈ 2 700 triangles chacun), regroupés en « instances » qui
   couvrent toute la salle : la carte graphique les dessinait TOUS, à chaque
   image, dans la vue ET dans l'ombre du projecteur, même hors champ.
   1. Découpage spatial des grands groupes d'instances (fauteuils, garde-corps…)
      en blocs de 12 × 10 × 12 m : chaque bloc hors champ (ou hors du cône du
      projecteur) n'est plus dessiné. Mêmes géométries, mêmes matériaux,
      mêmes positions → image identique.
   2. Précompilation des shaders juste après le chargement : plus de
      « blocage » la première fois qu'une vue ou un effet apparaît.
   ===================================================================== */
export const PERF = { chunked: 0, groups: 0, compiled: false };

export function chunkInstances(scene, { min = 200, cell = (new URLSearchParams(location.search).get('cell') || '12,10,12').split(',').map(Number) } = {}) {
  const list = [];
  scene.traverse(o => { if (o.isInstancedMesh && o.count > min && !o.userData.mChunk && o.parent) list.push(o); });
  for (const im of list) {
    try {
      const m = im.matrixWorld.clone(), p = im.position.clone(), cells = new Map();
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        const k = Math.floor(p.x / cell[0]) + ',' + Math.floor(p.y / cell[1]) + ',' + Math.floor(p.z / cell[2]);
        let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(i);
      }
      if (cells.size < 2) continue;
      const mat0 = Array.isArray(im.material) ? im.material[0] : im.material;
      const col = im.instanceColor && mat0 && mat0.color ? mat0.color.clone() : null;
      for (const idx of cells.values()) {
        const c = new im.constructor(im.geometry, im.material, idx.length);
        c.name = im.name; c.position.copy(im.position); c.quaternion.copy(im.quaternion); c.scale.copy(im.scale);
        c.castShadow = im.castShadow; c.receiveShadow = im.receiveShadow; c.renderOrder = im.renderOrder;
        c.layers.mask = im.layers.mask; c.visible = im.visible; c.userData = { ...im.userData, mChunk: true };
        idx.forEach((i, j) => { im.getMatrixAt(i, m); c.setMatrixAt(j, m); if (col) { im.getColorAt(i, col); c.setColorAt(j, col); } });
        c.instanceMatrix.needsUpdate = true; if (c.instanceColor) c.instanceColor.needsUpdate = true;
        c.computeBoundingSphere(); if (c.computeBoundingBox) c.computeBoundingBox();
        im.parent.add(c); PERF.chunked++;
      }
      im.parent.remove(im); PERF.groups++;            // géométrie et matériau restent partagés (pas de dispose)
    } catch (e) { console.warn('découpage', e); }
  }
  return PERF;
}

export async function precompile(renderer, scene, camera) {
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); PERF.compiled = true; }
  catch (e) { console.warn('précompilation', e); }
}

/* 3. Fusion du décor fixe : les ~1 000 pièces immobiles de la salle (murs, balcons, marches, pupitres…)
      étaient autant d'appels de dessin séparés, répétés à chaque passe (vue, ombre, occlusion).
      Elles sont fusionnées par matériau et par zone de 16 m (le découpage garde l'élimination hors champ).
      Garde-fou : chaque seconde, si la maquette déplace une pièce fusionnée ou masque l'un de ses
      parents, la zone est aussitôt rendue à l'identique (pièces d'origine réaffichées). */
const MERGE = { groups: [], merged: 0, members: 0, restored: 0 };
PERF.merge = MERGE;
const OKATTR = ['index', 'normal', 'position', 'uv'];
function mergeable(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || Array.isArray(o.material)) return false;
  const m = o.material; if (!m || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) || m.transparent || m.alphaTest > 0) return false;
  if (o.userData.noAO || o.userData.noMerge || o.morphTargetInfluences || !o.frustumCulled) return false;
  const g = o.geometry, a = g.attributes; if (!a.position || !a.normal || !a.uv || !g.index) return false;
  if (Object.keys(a).length !== 3 || a.position.itemSize !== 3 || a.normal.itemSize !== 3 || a.uv.itemSize !== 2 || a.position.isInterleavedBufferAttribute) return false;
  for (let p = o.parent; p; p = p.parent) if (!p.visible) return false;
  return true;
}
const chain = o => { const c = []; for (let p = o.parent; p; p = p.parent) c.push(p); return c; };
export function mergeStatic(scene, cell = 16) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse(o => {
    if (!mergeable(o)) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
    const k = [o.material.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.renderOrder, Math.floor(c.x / cell), Math.floor(c.y / cell), Math.floor(c.z / cell)].join('|');
    let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(o);
  });
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    try {
      const o0 = members[0];
      let nv = 0, ni = 0; members.forEach(o => { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; });
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni);
      const v = o0.position.clone(), nm = o0.normalMatrix.clone();
      let vo = 0, io = 0;
      for (const o of members) {
        const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ix = g.index;
        nm.getNormalMatrix(o.matrixWorld);
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
          v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
          U[(vo + i) * 2] = ua.getX(i); U[(vo + i) * 2 + 1] = ua.getY(i);
        }
        // pièce en miroir (échelle négative) : three.js inverse ses faces à l'affichage → on inverse l'ordre des triangles
        if (o.matrixWorld.determinant() < 0) for (let i = 0; i + 2 < ix.count; i += 3) { I[io + i] = ix.getX(i) + vo; I[io + i + 1] = ix.getX(i + 2) + vo; I[io + i + 2] = ix.getX(i + 1) + vo; }
        else for (let i = 0; i < ix.count; i++) I[io + i] = ix.getX(i) + vo;
        vo += pa.count; io += ix.count;
      }
      // attributs créés en clonant ceux d'origine puis en remplaçant leurs données (le type du tableau — Uint32 pour
      // l'index, Float32 sinon — décide du type WebGL ; une sous-classe « Float32… » aurait converti l'index en flottants)
      const mk = (tpl, arr, size) => { const a = tpl.clone(); a.array = arr; a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
      const ga = o0.geometry.attributes, geo = new o0.geometry.constructor();
      geo.setAttribute('position', mk(ga.position, P, 3)); geo.setAttribute('normal', mk(ga.normal, N, 3)); geo.setAttribute('uv', mk(ga.uv, U, 2)); geo.setIndex(mk(o0.geometry.index, I, 1));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new o0.constructor(geo, o0.material);
      mesh.castShadow = o0.castShadow; mesh.receiveShadow = o0.receiveShadow; mesh.renderOrder = o0.renderOrder; mesh.userData.mMerged = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      scene.add(mesh);
      const snap = members.map(o => ({ o, m: o.matrixWorld.elements.slice(), anc: chain(o) }));
      members.forEach(o => { o.visible = false; });
      MERGE.groups.push({ mesh, snap, alive: true }); MERGE.merged++; MERGE.members += members.length;
    } catch (e) { console.warn('fusion', e); }
  }
  return MERGE;
}
// garde-fou : une pièce fusionnée a bougé, ou l'un de ses parents a été masqué → la zone redevient d'origine
export function watchMerged() {
  for (const G of MERGE.groups) {
    if (!G.alive) continue;
    let changed = false;
    for (const s of G.snap) {
      const e = s.o.matrixWorld.elements;
      for (let i = 0; i < 16 && !changed; i++) if (Math.abs(e[i] - s.m[i]) > 1e-4) changed = true;
      if (!changed && s.anc.some(p => !p.visible)) changed = true;
      if (!changed && !s.o.parent) changed = true;
      if (changed) break;
    }
    if (changed) {
      G.alive = false; G.mesh.parent && G.mesh.parent.remove(G.mesh); G.mesh.geometry.dispose();
      G.snap.forEach(s => { s.o.visible = true; }); MERGE.restored++;
      window.__render && window.__render();
    }
  }
}
