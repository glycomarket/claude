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
    if (!G.P.length) continue;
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

/* ---------- estrade du chef : rambarde en U à l'arrière et dessus en feutre (comme dans les vraies salles) ----------
   Estrade de la maquette : boîte 1,1 × 0,25 × 1,1 m centrée en (−11,5 ; 1,23 ; 0), le chef regarde vers −x. */
export function dressPodium(scene) {
  if (scene.userData.mPodium) return null;
  let meshC = null, geoC = null, attrTpl = null, stdC = null, podium = null;
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (!meshC) meshC = o.constructor;
    const g = o.geometry; if (!geoC && g && g.type === 'BufferGeometry') geoC = g.constructor;
    if (!attrTpl && g && g.attributes.position && !g.attributes.position.isInterleavedBufferAttribute) attrTpl = g.attributes.position;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!stdC && m && m.type === 'MeshStandardMaterial') stdC = m.constructor;
    if (!podium && g && g.type === 'BoxGeometry' && g.parameters && Math.abs(g.parameters.width - 1.1) < .02 && Math.abs(g.parameters.height - .25) < .02) podium = o;
  });
  if (!meshC || !geoC || !attrTpl || !stdC || !podium) return null;
  const c = podium.getWorldPosition(podium.position.clone()), top = c.y + .125, x0 = c.x, z0 = c.z;
  const I = { p: (x, y, z) => [x + x0, y, z + z0], n: n => n };
  const rail = Geo(), felt = Geo();
  const H = .95, back = .5, front = .18, half = .5, t = .026;
  for (const z of [-half, half]) {
    rail.box(t, H, t, back, top + H / 2, z, I);                                   // montants arrière
    rail.box(t, H, t, front, top + H / 2, z, I);                                  // montants avant
    rail.box(back - front, t, t, (back + front) / 2, top + H, z, I);              // mains courantes latérales
    rail.box(back - front, t * .7, t * .7, (back + front) / 2, top + H * .5, z, I); // lisses intermédiaires
  }
  rail.box(t, t, half * 2 + t, back, top + H, 0, I);                              // main courante arrière
  rail.box(t * .7, t * .7, half * 2, back, top + H * .5, 0, I);
  felt.box(1.08, .012, 1.08, 0, top + .006, 0, I);                                // feutre du dessus
  const mk = (arr, size) => { const a = attrTpl.clone(); a.array = new Float32Array(arr); a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
  const mats = { rail: new stdC({ color: 0x1b1b1e, metalness: .85, roughness: .32 }), felt: new stdC({ color: 0x3a0d12, roughness: .96 }) };
  const out = [];
  for (const [k, G] of [['rail', rail], ['felt', felt]]) {
    const geo = new geoC(); geo.setAttribute('position', mk(G.P, 3)); geo.setAttribute('normal', mk(G.N, 3)); geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new meshC(geo, mats[k]); m.name = 'mPodium-' + k; m.matrixAutoUpdate = false; m.updateMatrix();
    m.castShadow = k === 'rail'; m.receiveShadow = true; scene.add(m); out.push(m);
  }
  scene.userData.mPodium = out;
  return out;
}

/* ---------- garde-corps des loges habillés de bois ----------
   La maquette dessine chaque garde-corps comme une boîte unie (texture unique étirée sur toutes les tailles).
   On pose devant chaque façade de garde-corps un habillage en merisier à la vraie échelle : fond en lames,
   4 panneaux moulurés en relief (cadres + plates-bandes), lisse haute saillante, plinthe. Textures peintes sur
   canvas (couleur, relief, rugosité). ≈ 6 000 triangles pour les 24 loges, aucune lumière ajoutée. */
function woodCanvases() {
  const W = 1024, H = 512, mkc = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const col = mkc(), hgt = mkc(), g = col.getContext('2d'), h = hgt.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#8f5b3b'; g.fillRect(0, 0, W, H); h.fillStyle = '#808080'; h.fillRect(0, 0, W, H);
  // lames horizontales de 128 px (≈ 12 cm), teinte légèrement différente chacune
  for (let y = 0; y < H; y += 128) {
    const k = .9 + rnd() * .2; g.fillStyle = `rgba(${Math.round(150 * k)},${Math.round(95 * k)},${Math.round(60 * k)},.55)`; g.fillRect(0, y, W, 128);
    // veinage : lignes ondulées le long de la lame
    for (let i = 0; i < 46; i++) {
      const y0 = y + rnd() * 128, a = 2 + rnd() * 6, f = .004 + rnd() * .01, ph = rnd() * 7, dark = rnd() < .5;
      g.strokeStyle = dark ? `rgba(70,38,20,${.1 + rnd() * .25})` : `rgba(190,130,85,${.08 + rnd() * .15})`; g.lineWidth = .6 + rnd() * 1.8;
      h.strokeStyle = dark ? `rgba(60,60,60,${.2 + rnd() * .3})` : `rgba(170,170,170,${.15 + rnd() * .2})`; h.lineWidth = g.lineWidth;
      g.beginPath(); h.beginPath();
      for (let x = 0; x <= W; x += 8) { const yy = y0 + Math.sin(x * f + ph) * a + Math.sin(x * f * 3.1 + ph) * a * .3; x ? (g.lineTo(x, yy), h.lineTo(x, yy)) : (g.moveTo(x, yy), h.moveTo(x, yy)); }
      g.stroke(); h.stroke();
    }
    // nœuds discrets
    for (let n = 0; n < 2; n++) { const x = rnd() * W, yy = y + 20 + rnd() * 88, r = 4 + rnd() * 7; const gr = g.createRadialGradient(x, yy, 0, x, yy, r * 2.2); gr.addColorStop(0, 'rgba(60,30,15,.55)'); gr.addColorStop(1, 'rgba(60,30,15,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, yy, r * 2.4, r, 0, 0, 7); g.fill(); }
    // joint entre lames
    g.fillStyle = 'rgba(40,20,10,.7)'; g.fillRect(0, y, W, 2); h.fillStyle = '#202020'; h.fillRect(0, y, W, 3);
  }
  // relief → normal map (Sobel)
  const src = h.getImageData(0, 0, W, H).data, nrm = mkc(), nc = nrm.getContext('2d'), out = nc.createImageData(W, H), o = out.data;
  const at = (x, y) => src[(((y + H) % H) * W + ((x + W) % W)) * 4] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4;
    o[i] = (-dx / l * .5 + .5) * 255; o[i + 1] = (dy / l * .5 + .5) * 255; o[i + 2] = (1 / l * .5 + .5) * 255; o[i + 3] = 255;
  }
  nc.putImageData(out, 0, 0);
  // rugosité : vernis satiné, veines un peu plus mates
  const rgh = mkc(), rc = rgh.getContext('2d'); rc.drawImage(hgt, 0, 0); rc.globalCompositeOperation = 'multiply'; rc.fillStyle = '#9a9a9a'; rc.fillRect(0, 0, W, H);
  return { col, nrm, rgh };
}
function woodGeo() {
  const P = [], N = [], U = [], C = [];
  return {
    P, N, U, C,
    // boîte placée dans le repère d'une tour ; UV planaires à l'échelle réelle (1 m = 0,83 de texture)
    box(w, h, d, x, y, z, T, tint = [1, 1, 1]) {
      const hw = w / 2, hh = h / 2, hd = d / 2;
      for (const [n, u, v] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]]) {
        const sc = q => [q[0] * hw, q[1] * hh, q[2] * hd], cn = sc(n), cu = sc(u), cv = sc(v), nn = T.n(n);
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          const lx = x + cn[0] + a * cu[0] + b * cv[0], ly = y + cn[1] + a * cu[1] + b * cv[1], lz = z + cn[2] + a * cu[2] + b * cv[2];
          P.push(...T.p(lx, ly, lz)); N.push(...nn); C.push(...tint);
          U.push((Math.abs(n[0]) > .5 ? lz : lx) / 1.2, (Math.abs(n[1]) > .5 ? lz : ly) / 1.2);
        }
      }
    }
  };
}
export function dressBalconies(scene) {
  if (scene.userData.mBalc) return null;
  let meshC = null, geoC = null, attrTpl = null, stdC = null, texC = null, mapRef = null, nrmRef = null;
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (!meshC) meshC = o.constructor;
    const g = o.geometry; if (!geoC && g && g.type === 'BufferGeometry') geoC = g.constructor;
    if (!attrTpl && g && g.attributes.position && !g.attributes.position.isInterleavedBufferAttribute) attrTpl = g.attributes.position;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!stdC && m && m.type === 'MeshStandardMaterial') stdC = m.constructor;
    if (!mapRef && m && m.map && m.normalMap && m.map.image) { mapRef = m.map; nrmRef = m.normalMap; texC = m.map.constructor; }
  });
  if (!meshC || !geoC || !attrTpl || !stdC || !texC) return null;
  const panel = woodGeo(), trim = woodGeo(), TR = [.78, .72, .7];
  for (const side of [-1, 1]) for (let t = 0; t < 4; t++) {
    const T = towerT(side, t), s0 = GT + 2.4 + (t % 2) * .6;
    for (let u = 0; u < 3; u++) {
      const f = s0 + u * O, p = .5 + (u % 2) * .25, z0 = -p, Wd = VT - 1.3, x0 = -Wd / 2;
      panel.box(Wd, 1.0, .012, 0, f + .54, z0 - .007, T);                                     // fond en lames
      trim.box(Wd + .1, .055, .1, 0, f + 1.065, z0 - .035, T, TR);                            // lisse haute saillante
      trim.box(Wd + .06, .09, .035, 0, f + .07, z0 - .02, T, TR);                             // plinthe
      const n = 4, pw = Wd / n;
      for (let i = 0; i < n; i++) {                                                          // panneaux moulurés
        const cx = x0 + pw * (i + .5), w = pw - .14, y0 = f + .2, y1 = f + .95, cy = (y0 + y1) / 2, hh = y1 - y0;
        trim.box(w + .08, .04, .028, cx, y1, z0 - .02, T, TR); trim.box(w + .08, .04, .028, cx, y0, z0 - .02, T, TR);   // traverses
        trim.box(.04, hh + .04, .028, cx - w / 2 - .02, cy, z0 - .02, T, TR); trim.box(.04, hh + .04, .028, cx + w / 2 + .02, cy, z0 - .02, T, TR);   // montants
        panel.box(w - .03, hh - .05, .02, cx, cy, z0 - .016, T, [1.06, 1.02, 1]);            // plate-bande en relief
      }
    }
  }
  const { col, nrm, rgh } = woodCanvases();
  const tex = (cv, srgb) => { const t = new texC(cv); t.wrapS = t.wrapT = 1000; t.anisotropy = 4; t.colorSpace = srgb ? mapRef.colorSpace : nrmRef.colorSpace; t.needsUpdate = true; return t; };
  const map = tex(col, true), nmap = tex(nrm, false), rmap = tex(rgh, false);
  const mk = (arr, size) => { const a = attrTpl.clone(); a.array = new Float32Array(arr); a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
  const mat = new stdC({ map, normalMap: nmap, roughnessMap: rmap, roughness: .72, metalness: 0, vertexColors: true, envMapIntensity: .8 });
  mat.normalScale.set(.6, .6);
  const out = [];
  for (const [k, G] of [['panneaux', panel], ['moulures', trim]]) {
    const geo = new geoC(); geo.setAttribute('position', mk(G.P, 3)); geo.setAttribute('normal', mk(G.N, 3)); geo.setAttribute('uv', mk(G.U, 2)); geo.setAttribute('color', mk(G.C, 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new meshC(geo, mat); m.name = 'mBalc-' + k; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = false; m.receiveShadow = true;
    scene.add(m); out.push(m);
  }
  scene.userData.mBalc = out;
  return out;
}
