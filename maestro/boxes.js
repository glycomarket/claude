/* =====================================================================
   TOURS DE LOGES — détails qui manquaient à la maquette (et qui font « vrai ») :
   main courante en laiton et potelets sur chaque garde-corps, rainures sur la façade des garde-corps,
   spots encastrés sous chaque balcon de loge, fins bandeaux lumineux le long des tours.
   Spots et bandeaux s'éteignent avec la salle (lumière « house » de la console) : pendant le concert,
   les tours restent dans la pénombre, comme dans une vraie salle.
   Coût : 4 maillages fusionnés pour les 24 loges (≈ 30 000 triangles), aucune lumière ajoutée.
   Construit avec les classes Three.js de la maquette elle-même (une géométrie créée avec une autre
   version de Three.js n'est pas dessinée par son moteur de rendu).
   ===================================================================== */
const GT = 5.4, TOWERS_X = [-18.5, -8.2, 2, 12], TOWER_Z = 14 + .3 + 3.6, VT = 6.6, L = 4.6, O = 3.6, RT = 24;

// géométrie brute : boîtes et cylindres déjà placés dans la salle (triangles indépendants)
function Geo() {
  const P = [], N = [];
  const put = (p, n) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); };
  return {
    P, N,
    // boîte (w, h, d) centrée en (x, y, z) locale à la tour, puis transformée (rotation y + translation)
    box(w, h, d, x, y, z, T) {
      const hw = w / 2, hh = h / 2, hd = d / 2;
      for (const [n, u, v] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]]) {
        const sc = q => [q[0] * hw, q[1] * hh, q[2] * hd], cn = sc(n), cu = sc(u), cv = sc(v);
        const c = (a, b) => T.p(x + cn[0] + a * cu[0] + b * cv[0], y + cn[1] + a * cu[1] + b * cv[1], z + cn[2] + a * cu[2] + b * cv[2]), nn = T.n(n);
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) put(c(a, b), nn);
      }
    },
    // cylindre le long de x (main courante) ou de y (potelet, spot)
    cyl(axis, len, r, x, y, z, T, seg = 10) {
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const ring = (a, s) => axis === 'x' ? [x + s * len / 2, y + Math.cos(a) * r, z + Math.sin(a) * r] : [x + Math.cos(a) * r, y + s * len / 2, z + Math.sin(a) * r];
        const nr = a => axis === 'x' ? [0, Math.cos(a), Math.sin(a)] : [Math.cos(a), 0, Math.sin(a)];
        // ordre des sommets : face avant tournée vers l'extérieur (sinon le moteur l'élimine comme face arrière)
        const q = axis === 'x'
          ? [[ring(a0, -1), nr(a0)], [ring(a1, 1), nr(a1)], [ring(a0, 1), nr(a0)], [ring(a0, -1), nr(a0)], [ring(a1, -1), nr(a1)], [ring(a1, 1), nr(a1)]]
          : [[ring(a0, -1), nr(a0)], [ring(a0, 1), nr(a0)], [ring(a1, 1), nr(a1)], [ring(a0, -1), nr(a0)], [ring(a1, 1), nr(a1)], [ring(a1, -1), nr(a1)]];
        for (const [p, n] of q) put(T.p(...p), T.n(n));
        if (axis === 'y') {                                     // fond du spot (vers le bas)
          const b0 = ring(a0, -1), b1 = ring(a1, -1), c = [x, y - len / 2, z];
          for (const p of [c, b0, b1]) put(T.p(...p), T.n([0, -1, 0]));
        }
      }
    }
  };
}
// repère d'une tour (groupe Three.js de la maquette : position (x, 0, ±Us), rotation y légèrement désaxée)
function towerT(side, t) {
  const ry = (side > 0 ? 0 : Math.PI) + (t % 2 ? .035 : -.03), c = Math.cos(ry), s = Math.sin(ry), tx = TOWERS_X[t], tz = side * TOWER_Z;
  return { p: (x, y, z) => [x * c + z * s + tx, y, -x * s + z * c + tz], n: n => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c] };
}

let MATS = null;
export function dressBoxes(scene) {
  if (scene.userData.mBoxes) return null;
  // classes de la maquette : maillage, géométrie, attribut, matériau standard
  let meshC = null, geoC = null, attrTpl = null, stdC = null;
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (!meshC) meshC = o.constructor;
    const g = o.geometry; if (!geoC && g && g.type === 'BufferGeometry') geoC = g.constructor;
    if (!attrTpl && g && g.attributes.position && !g.attributes.position.isInterleavedBufferAttribute) attrTpl = g.attributes.position;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!stdC && m && m.type === 'MeshStandardMaterial') stdC = m.constructor;
  });
  if (!meshC || !geoC || !attrTpl || !stdC) return null;
  const rail = Geo(), groove = Geo(), spots = Geo(), strips = Geo();
  for (const side of [-1, 1]) for (let t = 0; t < 4; t++) {
    const T = towerT(side, t), s0 = GT + 2.4 + (t % 2) * .6, a = Math.min(s0 + 3 * O + 1.4, RT - 1);
    for (let u = 0; u < 3; u++) {
      const f = s0 + u * O, p = .5 + (u % 2) * .25, zf = -p + .08;
      rail.cyl('x', VT - 1.25, .03, 0, f + 1.13, zf, T, 12);                         // main courante en laiton
      for (let x = -2.5; x <= 2.51; x += 1.25) rail.cyl('y', .2, .011, x, f + 1.03, zf, T, 8);   // potelets
      for (const y of [f + .36, f + .62]) groove.box(VT - 1.3, .014, .012, 0, y, -p - .004, T); // rainures du garde-corps
      for (const x of [-1.8, -.6, .6, 1.8]) spots.cyl('y', .03, .07, x, f - .19, -p + .4, T, 12);   // spots encastrés sous le balcon
    }
    for (const x of [-VT / 2 + .35, VT / 2 - .35]) strips.box(.05, a - GT - .4, .015, x, (a + GT) / 2, -.01, T);   // bandeaux lumineux
  }
  const mk = (arr, size) => { const a = attrTpl.clone(); a.array = new Float32Array(arr); a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
  MATS = {
    rail: new stdC({ color: 0xc9a45c, metalness: 1, roughness: .28 }),
    groove: new stdC({ color: 0x6f5040, roughness: .85 }),
    spots: new stdC({ color: 0x111111, emissive: 0xffe2b8, emissiveIntensity: 1.2, roughness: .4 }),
    strips: new stdC({ color: 0x1a1410, emissive: 0xffc98a, emissiveIntensity: .8, roughness: .6 })
  };
  const out = [];
  for (const [k, G] of [['rail', rail], ['groove', groove], ['spots', spots], ['strips', strips]]) {
    const geo = new geoC(); geo.setAttribute('position', mk(G.P, 3)); geo.setAttribute('normal', mk(G.N, 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new meshC(geo, MATS[k]); m.name = 'mBoxes-' + k; m.matrixAutoUpdate = false; m.updateMatrix();
    m.castShadow = k === 'rail'; m.receiveShadow = k !== 'spots' && k !== 'strips';
    if (k === 'spots' || k === 'strips') m.userData.noAO = true;
    scene.add(m); out.push(m);
  }
  scene.userData.mBoxes = out;
  return out;
}
// spots et bandeaux suivent la lumière de salle : allumés avant le concert et au salut, presque éteints pendant
export function updateBoxes(house) {
  if (!MATS) return;
  const h = Math.max(0, Math.min(1, house ?? 1));
  MATS.spots.emissiveIntensity = .12 + 1.5 * h;
  MATS.strips.emissiveIntensity = .06 + .9 * h;
}
