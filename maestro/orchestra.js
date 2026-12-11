/* =====================================================================
   ORCHESTRE : finition des instruments et qualité des ombres
   - Cordes (violons, altos, violoncelles, contrebasses) : la maquette les teinte en orange uni, vernis mat.
     On leur donne un vrai vernis de luthier (couche de vernis brillante, reflets nets) et une teinte propre à
     chaque instrument, du blond doré au brun-rouge (aucun instrument n'a exactement la même couleur).
   - Cuivres : laiton un peu moins miroir, comme un instrument joué (reflets plus doux).
   - Ombres : la seule lumière à ombres (projecteur principal du plateau) passe à 4096 px en Ultra
     (2048 px sinon), pénombre réglée et biais resserrés ; recalculée seulement au changement de qualité.
   Tout est fait sur les objets de la maquette (aucune géométrie ajoutée).
   ===================================================================== */
const STRING_VERTS = [5808, 2112];      // caisse + manche/volute des cordes (maillages instanciés teintés par instance)
// teintes de vernis (linéaires) : blond doré, ambre, orangé, brun-rouge, acajou
const VARNISH = [[.42, .17, .06], [.36, .13, .045], [.3, .1, .04], [.25, .075, .035], [.2, .06, .03], [.46, .2, .08]];

export function polishInstruments(scene) {
  if (scene.userData.mPolish) return scene.userData.mPolish;
  let strings = 0, brass = 0;
  const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const done = new Set();
  scene.traverse(o => {
    if (!o.isInstancedMesh || o.name === 'mAudience') return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, v = o.geometry.attributes.position.count;
    if (STRING_VERTS.includes(v) && o.instanceColor && m.type === 'MeshPhysicalMaterial') {
      // vernis : couche brillante et transparente sur un bois satiné
      if (!done.has(m)) { m.clearcoat = .85; m.clearcoatRoughness = .14; m.roughness = .36; m.needsUpdate = true; done.add(m); }
      // une teinte par instrument (même tirage pour la caisse et le manche du même instrument)
      for (let i = 0; i < o.count; i++) {
        const h = hash(i), a = VARNISH[Math.floor(h * VARNISH.length)], b = VARNISH[(Math.floor(h * VARNISH.length) + 1) % VARNISH.length], t = hash(i + 17);
        const k = .85 + .3 * hash(i + 41);
        o.instanceColor.setXYZ(i, (a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k, (a[2] + (b[2] - a[2]) * t) * k);
      }
      o.instanceColor.needsUpdate = true; strings += o.count;
    } else if (m && m.type === 'MeshStandardMaterial' && m.metalness >= .99 && m.color && m.color.getHexString() === 'd9a441' && !done.has(m)) {
      m.roughness = .24; m.needsUpdate = true; done.add(m); brass += o.count;
    }
  });
  return (scene.userData.mPolish = { strings, brass });
}

// ombres du projecteur principal selon la qualité (Ultra : 4096 px)
let shadowLight = null, shadowQ = '';
export function updateShadowQuality(scene, q) {
  if (q === shadowQ) return;
  shadowQ = q;
  if (!shadowLight) scene.traverse(o => { if (!shadowLight && o.isSpotLight && o.castShadow) shadowLight = o; });
  const L = shadowLight; if (!L) return;
  const size = q === 'ultra' ? 4096 : 2048;
  if (L.shadow.mapSize.x !== size) {
    L.shadow.mapSize.set(size, size);
    if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; }
  }
  L.shadow.bias = q === 'ultra' ? -1.2e-4 : -2e-4; L.shadow.normalBias = q === 'ultra' ? .02 : .03;
  L.shadow.camera.far = 40; L.shadow.camera.updateProjectionMatrix();
  L.shadow.needsUpdate = true;
  window.__render && window.__render();
}
