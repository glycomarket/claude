/* =====================================================================
   PUBLIC — la salle n'est plus vide : une silhouette assise dans environ 4 fauteuils sur 5.
   - Silhouette simplifiée (≈ 250 triangles : cuisses, buste, épaules, bras, cou, tête, cheveux),
     posée dans le repère de chaque fauteuil (le dossier est en +z local, le public regarde vers −z).
   - Un seul maillage instancié par bloc de fauteuils (mêmes blocs que l'élimination hors champ de
     perf.js) : un appel de dessin par bloc, invisible = gratuit. Aucune ombre projetée.
   - Tenues variées par instance (instanceColor) ; teinte de peau et couleur de cheveux tirées dans le
     shader d'après le numéro d'instance (attribut « aMask » : 0 peau, 1 vêtement, 2 cheveux, 3 inchangé).
   - Répartition déterministe (mêmes places occupées à chaque chargement).
   Construit avec les classes Three.js de la maquette (une autre version ne serait pas dessinée).
   ===================================================================== */
const SEAT_VERTS = 4176;                     // assise + dossier en tissu des fauteuils de la maquette

function person() {
  const P = [], N = [], C = [], K = [];
  const put = (p, n, c, k) => { P.push(...p); N.push(...n); C.push(...c); K.push(k); };
  const CLOTH = [1, 1, 1], SHIRT = [.92, .9, .86], SKIN = [1, 1, 1];
  // boîte légèrement effilée (largeur du haut wt), centrée en (x, y, z)
  const box = (w, h, d, x, y, z, col, k, wt = w) => {
    const v = (sx, sy, sz) => [x + sx * (sy > 0 ? wt : w) / 2, y + sy * h / 2, z + sz * d / 2];
    const F = [[[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
      [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
      [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
    for (const [n, q] of F) for (const i of [0, 1, 2, 0, 2, 3]) put(v(...q[i]), n, col, k);
  };
  // sphère basse définition (tête, chignon), aplatie au besoin ; part = 'all' | 'top' (calotte de cheveux)
  const sphere = (r, x, y, z, col, k, sy = 1, top = 0) => {
    const W = 8, H = 6;
    const pt = (i, j) => { const th = j / H * Math.PI, ph = i / W * Math.PI * 2; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
    for (let j = 0; j < H; j++) {
      if (top && j / H > top) continue;
      for (let i = 0; i < W; i++) {
        const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
        for (const q of [a, c, b, a, d, c]) put([x + q[0] * r, y + q[1] * r * sy, z + q[2] * r], q, col, k);
      }
    }
  };
  box(.36, .13, .44, 0, .58, -.1, CLOTH, 1);                       // cuisses (sur l'assise, vers l'avant)
  box(.34, .3, .22, 0, .73, .13, CLOTH, 1, .38);                   // ventre
  box(.42, .2, .24, 0, .95, .14, CLOTH, 1, .44);                   // poitrine et épaules
  box(.12, .12, .02, 0, .97, .015, SHIRT, 3, .08);                 // plastron de chemise / col (non teinté)
  box(.1, .3, .11, -.25, .8, .1, CLOTH, 1); box(.1, .3, .11, .25, .8, .1, CLOTH, 1);       // bras
  box(.09, .09, .3, -.22, .64, -.04, CLOTH, 1); box(.09, .09, .3, .22, .64, -.04, CLOTH, 1); // avant-bras posés
  box(.09, .08, .09, 0, 1.08, .13, SKIN, 0);                       // cou
  sphere(.105, 0, 1.2, .11, SKIN, 0, 1.15);                        // tête
  sphere(.112, 0, 1.215, .125, [1, 1, 1], 2, 1.12, .5);            // cheveux
  return { P, N, C, K };
}

// teintes de vêtements de concert (linéaires) : beaucoup de sombre, quelques couleurs
const CLOTHES = [[.02, .02, .025], [.03, .03, .05], [.015, .02, .045], [.06, .015, .02], [.02, .035, .025], [.08, .08, .085], [.12, .1, .08], [.03, .025, .02], [.18, .02, .03], [.2, .17, .13]];
const HAIR = [[.03, .02, .015], [.08, .05, .03], [.25, .2, .14], [.35, .34, .33], [.05, .035, .03], [.5, .32, .16]];
const SKINS = [[.78, .58, .46], [.66, .46, .34], [.45, .3, .2], [.86, .68, .56], [.3, .19, .13]];

export function dressAudience(scene) {
  if (scene.userData.mAudience) return scene.userData.mAudience;
  const seats = [];
  scene.updateMatrixWorld(true);
  let geoC = null, attrTpl = null, stdC = null;
  scene.traverse(o => {
    if (o.isInstancedMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count === SEAT_VERTS && o.count > 0) seats.push(o);
    if (!o.isMesh || o.isInstancedMesh) return;
    const g = o.geometry; if (!geoC && g && g.type === 'BufferGeometry') geoC = g.constructor;
    if (!attrTpl && g && g.attributes.position && !g.attributes.position.isInterleavedBufferAttribute) attrTpl = g.attributes.position;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!stdC && m && m.type === 'MeshStandardMaterial') stdC = m.constructor;
  });
  if (!seats.length || !geoC || !attrTpl || !stdC) return null;

  // une seule géométrie ; aMask : 0 = peau, 1 = vêtement (teinte par instance), 2 = cheveux, 3 = inchangé.
  // Peau et cheveux sont choisis dans le shader d'après le numéro d'instance : un seul appel de dessin par bloc.
  const base = person();
  const mk = (arr, size) => { const a = attrTpl.clone(); a.array = new Float32Array(arr); a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
  const geo = new geoC();
  geo.setAttribute('position', mk(base.P, 3)); geo.setAttribute('normal', mk(base.N, 3)); geo.setAttribute('color', mk(base.C, 3)); geo.setAttribute('aMask', mk(base.K, 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  const mat = new stdC({ vertexColors: true, roughness: .82, metalness: 0 });
  const v3 = c => `vec3(${c.map(x => x.toFixed(3)).join(',')})`;
  const pickGLSL = (arr, h) => arr.map((c, i) => i < arr.length - 1 ? `${h} < ${((i + 1) / arr.length).toFixed(3)} ? ${v3(c)} : ` : v3(c)).join('');
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aMask;\n' + sh.vertexShader.replace('vColor.xyz *= instanceColor.xyz;',
      `float hA = fract( sin( float( gl_InstanceID ) * 12.9898 + 78.233 ) * 43758.5453 ), hB = fract( hA * 7.31 + .17 );
      vec3 skinC = ${pickGLSL(SKINS, 'hA')}; vec3 hairC = ${pickGLSL(HAIR, 'hB')};
      vColor.xyz *= aMask > 2.5 ? vec3( 1.0 ) : aMask > 1.5 ? hairC : aMask > .5 ? instanceColor.xyz : skinC;`);
  };
  mat.customProgramCacheKey = () => 'maestro-audience';

  let seed = 20241225;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const M4 = seats[0].matrixWorld.constructor, IM = seats[0].constructor;
  const IBA = seats[0].instanceMatrix.constructor;
  const m = new M4(), v = new M4(), out = [];
  let total = 0;
  for (const s of seats) {
    // places occupées de ce bloc : environ 4 sur 5
    const list = [];
    for (let i = 0; i < s.count; i++) if (rnd() < .8) list.push(i);
    if (!list.length) continue;
    const im = new IM(geo, mat, list.length);
    im.instanceColor = new IBA(new Float32Array(list.length * 3), 3);
    list.forEach((i, j) => {
      s.getMatrixAt(i, m);
      // petites différences de taille et d'orientation : personne n'est assis exactement pareil
      const sc = .92 + rnd() * .14, yaw = (rnd() - .5) * .22;
      v.makeRotationY(yaw); v.scale({ x: sc, y: sc * (.96 + rnd() * .08), z: sc }); v.setPosition((rnd() - .5) * .04, 0, (rnd() - .5) * .04);
      m.multiply(v); im.setMatrixAt(j, m);
      const c = CLOTHES[Math.floor(rnd() * CLOTHES.length)], k = .8 + rnd() * .4;
      im.instanceColor.setXYZ(j, c[0] * k, c[1] * k, c[2] * k);
    });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    im.name = 'mAudience'; im.castShadow = false; im.receiveShadow = false;
    im.matrixAutoUpdate = false; im.matrix.copy(s.matrix); im.matrixWorldNeedsUpdate = true;   // même repère que le bloc de fauteuils
    im.computeBoundingSphere && im.computeBoundingSphere();
    (s.parent || scene).add(im); out.push(im); total += list.length;
  }
  scene.userData.mAudience = out;
  out.total = total;
  return out;
}
