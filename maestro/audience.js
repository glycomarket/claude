/* =====================================================================
   PUBLIC — la salle n'est plus vide : une silhouette assise dans environ 4 fauteuils sur 5.
   - Deux silhouettes : détaillée (≈ 650 triangles : buste arrondi, membres, mains, cou, tête avec visage,
     oreilles, cheveux courts ou longs) pour les blocs proches de la caméra, simplifiée (≈ 200) au loin.
     Posées dans le repère de chaque fauteuil (dossier en +z local, le public regarde vers −z).
   - Animation dans le shader : respiration, regards, applaudissements à la fin (`updateAudience`).
   - Un seul maillage instancié par bloc de fauteuils (mêmes blocs que l'élimination hors champ de
     perf.js) : un appel de dessin par bloc, invisible = gratuit. Aucune ombre projetée.
   - Tenues variées par instance (instanceColor) ; teinte de peau et couleur de cheveux tirées dans le
     shader d'après le numéro d'instance (attribut « aMask » : 0 peau, 1 vêtement, 2 cheveux, 3 inchangé).
   - Répartition déterministe (mêmes places occupées à chaque chargement).
   Construit avec les classes Three.js de la maquette (une autre version ne serait pas dessinée).
   ===================================================================== */
const SEAT_VERTS = 4176;                     // assise + dossier en tissu des fauteuils de la maquette

// constructeur de silhouette : chaque sommet porte une couleur, un masque de teinte (aMask : 0 peau, 1 vêtement,
// 2 cheveux, 3 inchangé) et une partie du corps (aPart : 0 corps, 1 tête, 2 avant-bras gauche, 3 droit, 4 cheveux longs)
function Builder() {
  const P = [], N = [], C = [], K = [], Q = [];
  const put = (p, n, c, k, q) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); K.push(k); Q.push(q); };
  const quad = (a, b, c, d, na, nb, nc, nd, col, k, q) => { put(a, na, col, k, q); put(c, nc, col, k, q); put(b, nb, col, k, q); put(a, na, col, k, q); put(d, nd, col, k, q); put(c, nc, col, k, q); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  return {
    P, N, C, K, Q,
    // boîte effilée (largeur du haut wt) centrée en (x, y, z)
    box(w, h, d, x, y, z, col, k, q, wt = w) {
      const v = (sx, sy, sz) => [x + sx * (sy > 0 ? wt : w) / 2, y + sy * h / 2, z + sz * d / 2];
      const F = [[[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
        [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
        [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
      for (const [n, f] of F) for (const i of [0, 1, 2, 0, 2, 3]) put(v(...f[i]), n, col, k, q);
    },
    // tronc de cône entre deux points (membres), fermé à ses extrémités
    tube(a, b, r0, r1, seg, col, k, q) {
      const ax = norm(sub(b, a)), t = Math.abs(ax[1]) < .9 ? [0, 1, 0] : [1, 0, 0], u = norm(cross(ax, t)), w = cross(ax, u);
      const ring = (c, r, i) => { const th = i / seg * Math.PI * 2, n = [u[0] * Math.cos(th) + w[0] * Math.sin(th), u[1] * Math.cos(th) + w[1] * Math.sin(th), u[2] * Math.cos(th) + w[2] * Math.sin(th)]; return [[c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n]; };
      for (let i = 0; i < seg; i++) {
        const [p0, n0] = ring(a, r0, i), [p1, n1] = ring(a, r0, i + 1), [p2, n2] = ring(b, r1, i + 1), [p3, n3] = ring(b, r1, i);
        quad(p1, p0, p3, p2, n1, n0, n3, n2, col, k, q);                                        // faces avant vers l'extérieur
        put(b, ax, col, k, q); put(p3, ax, col, k, q); put(p2, ax, col, k, q);                     // bout arrondi par le suivant
        const nb = [-ax[0], -ax[1], -ax[2]]; put(a, nb, col, k, q); put(p1, nb, col, k, q); put(p0, nb, col, k, q);
      }
    },
    // volume de révolution elliptique autour de l'axe vertical : anneaux [y, rx, rz, zc]
    lathe(rings, seg, col, k, q) {
      const pt = (r, i) => { const th = i / seg * Math.PI * 2; return [[Math.cos(th) * r[1], r[0], r[3] + Math.sin(th) * r[2]], norm([Math.cos(th) / r[1], 0, Math.sin(th) / r[2]])]; };
      for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
        const [a, na] = pt(rings[j], i), [b, nb] = pt(rings[j], i + 1), [c, nc] = pt(rings[j + 1], i + 1), [d, nd] = pt(rings[j + 1], i);
        const tilt = (n, r0, r1) => norm([n[0], (Math.hypot(r0[1], r0[2]) - Math.hypot(r1[1], r1[2])) / Math.max(.02, r1[0] - r0[0]) * .7, n[2]]);
        quad(a, b, c, d, tilt(na, rings[j], rings[j + 1]), tilt(nb, rings[j], rings[j + 1]), tilt(nc, rings[j], rings[j + 1]), tilt(nd, rings[j], rings[j + 1]), col, k, q);
      }
    },
    // ellipsoïde ; top < 1 : calotte seulement ; colorAt(n) : couleur selon la normale (zone du visage)
    ell(cx, cy, cz, rx, ry, rz, W, H, colorAt, k, q, top = 1) {
      const pt = (i, j) => { const th = j / H * Math.PI, ph = i / W * Math.PI * 2, n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; return [[cx + n[0] * rx, cy + n[1] * ry, cz + n[2] * rz], norm([n[0] / rx, n[1] / ry, n[2] / rz])]; };
      for (let j = 0; j < H; j++) {
        if (j / H >= top) continue;
        for (let i = 0; i < W; i++) {
          const [a, na] = pt(i, j), [b, nb] = pt(i + 1, j), [c, nc] = pt(i + 1, j + 1), [d, nd] = pt(i, j + 1);
          for (const [p, n] of [[a, na], [b, nb], [c, nc], [a, na], [c, nc], [d, nd]]) put(p, n, colorAt(n), k, q);   // faces avant vers l'extérieur
        }
      }
    }
  };
}
const WHITE = [1, 1, 1], SHIRT = [.92, .9, .86];
// visage : orbites et dessous du nez un peu plus sombres, lèvres plus rouges (le public regarde vers −z)
const face = () => WHITE;              // (traits du visage dessinés dans le shader, voir FACE)

// silhouette détaillée (≈ 650 triangles), pour les rangs proches de la caméra
function personHigh() {
  const B = Builder();
  const zc = y => .1 + (y - .52) * .09;                                         // buste légèrement adossé
  B.lathe([[.52, .165, .12], [.66, .15, .11], [.84, .18, .118], [.95, .2, .108], [1.0, .17, .09], [1.035, .09, .06], [1.05, .05, .045]].map(r => [r[0], r[1], r[2], zc(r[0])]), 10, WHITE, 1, 0);
  B.box(.11, .14, .015, 0, .97, zc(.97) - .112, SHIRT, 3, 0, .05);              // plastron de chemise
  for (const sx of [-1, 1]) {
    B.tube([sx * .085, .57, .08], [sx * .1, .59, -.33], .078, .062, 6, WHITE, 1, 0);           // cuisse (les jambes sont cachées par le rang de devant)
    B.tube([sx * .195, .975, zc(.975)], [sx * .225, .71, .1], .05, .042, 6, WHITE, 1, 0);       // bras
    const q = sx < 0 ? 2 : 3;
    B.tube([sx * .225, .7, .1], [sx * .13, .63, -.17], .042, .033, 6, WHITE, 1, q);              // avant-bras
    B.ell(sx * .12, .62, -.21, .036, .022, .052, 5, 3, () => WHITE, 0, q);                      // main
  }
  B.tube([0, 1.03, .135], [0, 1.12, .12], .043, .04, 6, WHITE, 0, 1);                           // cou
  B.ell(0, 1.19, .105, .088, .113, .1, 9, 7, face, 0, 1);                                      // tête
  B.ell(.087, 1.19, .115, .012, .025, .018, 3, 3, () => WHITE, 0, 1); B.ell(-.087, 1.19, .115, .012, .025, .018, 3, 3, () => WHITE, 0, 1);   // oreilles
  B.ell(0, 1.21, .118, .094, .116, .104, 10, 8, () => WHITE, 2, 1, .5);                        // cheveux courts (calotte)
  B.ell(0, 1.175, .142, .088, .1, .082, 8, 5, () => WHITE, 2, 1);                             // cheveux de l'arrière du crâne (nuque)
  B.tube([0, 1.22, .15], [0, .99, .17], .098, .085, 7, WHITE, 2, 4);                            // cheveux longs (une personne sur deux)
  return B;
}
// silhouette simplifiée (≈ 200 triangles), pour les rangs lointains — mêmes parties, mêmes masques
function personLow() {
  const B = Builder();
  B.box(.36, .13, .44, 0, .58, -.1, WHITE, 1, 0);
  B.box(.34, .3, .22, 0, .73, .13, WHITE, 1, 0, .38);
  B.box(.42, .2, .24, 0, .95, .14, WHITE, 1, 0, .44);
  B.box(.12, .12, .02, 0, .97, .015, SHIRT, 3, 0, .08);
  B.box(.1, .3, .11, -.25, .8, .1, WHITE, 1, 0); B.box(.1, .3, .11, .25, .8, .1, WHITE, 1, 0);
  B.box(.09, .09, .3, -.2, .64, -.04, WHITE, 1, 2); B.box(.09, .09, .3, .2, .64, -.04, WHITE, 1, 3);
  B.box(.09, .08, .09, 0, 1.08, .13, WHITE, 0, 1);
  B.ell(0, 1.19, .105, .09, .115, .1, 7, 5, face, 0, 1);
  B.ell(0, 1.21, .118, .096, .118, .104, 7, 5, () => WHITE, 2, 1, .5);
  B.ell(0, 1.175, .142, .09, .1, .082, 5, 4, () => WHITE, 2, 1);
  B.box(.17, .22, .05, 0, 1.11, .19, WHITE, 2, 4, .19);
  return B;
}

// teintes de vêtements de concert (linéaires) : beaucoup de sombre, quelques couleurs
const CLOTHES = [[.02, .02, .025], [.03, .03, .05], [.015, .02, .045], [.06, .015, .02], [.02, .035, .025], [.08, .08, .085], [.12, .1, .08], [.03, .025, .02], [.18, .02, .03], [.2, .17, .13]];
const HAIR = [[.025, .018, .014], [.06, .038, .024], [.035, .024, .018], [.11, .07, .04], [.02, .016, .014], [.16, .15, .145], [.2, .12, .055], [.05, .032, .022]];   // surtout bruns et noirs, quelques gris, châtains, roux
const SKINS = [[.78, .58, .46], [.66, .46, .34], [.45, .3, .2], [.86, .68, .56], [.3, .19, .13]];

// animation dans le shader (gratuit pour le processeur) : respiration, tête qui bouge un peu, applaudissements
const U = { uTime: { value: 0 }, uClap: { value: 0 } };
const ANIM = `
uniform float uTime; uniform float uClap;
attribute float aMask; attribute float aPart;
float mHash( float s ) { return fract( sin( float( gl_InstanceID ) * 12.9898 + s ) * 43758.5453 ); }
vec3 mRotX( vec3 p, float a ) { float c = cos( a ), s = sin( a ); return vec3( p.x, c * p.y - s * p.z, s * p.y + c * p.z ); }
vec3 mRotY( vec3 p, float a ) { float c = cos( a ), s = sin( a ); return vec3( c * p.x + s * p.z, p.y, -s * p.x + c * p.z ); }
void maestroAnim( inout vec3 p, inout vec3 n ) {
  float h = mHash( 78.233 );
  // cheveux longs : une personne sur deux
  if ( aPart > 3.5 && mHash( 3.1 ) > .5 ) { p = vec3( 0.0, 1.1, .15 ); return; }
  // tête : regarde un peu autour (certains plus que d'autres), hoche la tête en applaudissant
  if ( aPart > .5 && aPart < 1.5 || aPart > 3.5 ) {
    vec3 piv = vec3( 0.0, 1.06, .13 );
    float yaw = .2 * sin( uTime * .19 + h * 40.0 ) * step( .6, mHash( 5.3 ) ) + .05 * sin( uTime * .53 + h * 21.0 );
    float pitch = .04 * sin( uTime * .41 + h * 13.0 ) - .1 * uClap * ( .5 + .5 * sin( uTime * 3.0 + h * 9.0 ) );
    p = mRotY( mRotX( p - piv, pitch ), yaw ) + piv; n = mRotY( mRotX( n, pitch ), yaw );
  }
  // respiration : le haut du buste monte et descend à peine
  if ( aPart < 1.5 || aPart > 3.5 ) p.y += .005 * sin( uTime * 1.45 + h * 30.0 ) * smoothstep( .75, 1.05, p.y );
  // applaudissements : avant-bras levés vers l'avant, mains qui se rejoignent au centre
  if ( aPart > 1.5 && aPart < 3.5 && uClap > .001 ) {
    float side = aPart < 2.5 ? -1.0 : 1.0, k = uClap * ( .75 + .25 * h );
    float beat = .5 + .5 * sin( uTime * ( 22.0 + 7.0 * h ) + h * 6.28 );
    vec3 elbow = vec3( side * .22, .7, .1 );
    float a = 1.0 * k, b = side * ( .28 + .18 * beat ) * k;
    p = mRotY( mRotX( p - elbow, a ), b ) + elbow; n = mRotY( mRotX( n, a ), b );
  }
}
`;
const FACE = `varying vec3 vAud; varying float vAPart; varying float vAMask;
float mEll( vec2 p, vec2 c, vec2 r ) { vec2 d = ( p - c ) / r; return 1.0 - smoothstep( .55, 1.0, dot( d, d ) ); }
`;
const LOD_D = { ultra: 18, haute: 12, fluide: 8, eco: 0 };   // distance (m) jusqu'à laquelle les silhouettes sont détaillées
let BLOCKS = [], CLAP = 0, MAT = null;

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

  const mk = (arr, size) => { const a = attrTpl.clone(); a.array = new Float32Array(arr); a.itemSize = size; a.count = arr.length / size; a.normalized = false; a.needsUpdate = true; return a; };
  const geoOf = B => {
    const g = new geoC();
    g.setAttribute('position', mk(B.P, 3)); g.setAttribute('normal', mk(B.N, 3)); g.setAttribute('color', mk(B.C, 3));
    g.setAttribute('aMask', mk(B.K, 1)); g.setAttribute('aPart', mk(B.Q, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  };
  const HI = geoOf(personHigh()), LO = geoOf(personLow());
  const mat = MAT = new stdC({ vertexColors: true, roughness: .78, metalness: 0 });
  const v3 = c => `vec3(${c.map(x => x.toFixed(3)).join(',')})`;
  const pickGLSL = (arr, h) => arr.map((c, i) => i < arr.length - 1 ? `${h} < ${((i + 1) / arr.length).toFixed(3)} ? ${v3(c)} : ` : v3(c)).join('');
  // (les #include ne sont pas encore développés ici : on remplace les directives elles-mêmes)
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uClap = U.uClap;
    sh.vertexShader = ANIM + sh.vertexShader
      .replace('#include <color_vertex>', `vColor = vec3( 1.0 ); vColor *= color;
        { float hA = mHash( 78.233 ), hB = fract( hA * 7.31 + .17 );
          vec3 skinC = ${pickGLSL(SKINS, 'hA')}; vec3 hairC = ${pickGLSL(HAIR, 'hB')};
          vColor *= aMask > 2.5 ? ( mHash( 9.7 ) < .55 ? vec3( 1.0 ) : instanceColor.xyz ) : aMask > 1.5 ? hairC : aMask > .5 ? instanceColor.xyz : skinC; }`)   // chemise blanche ou haut de la même couleur (robe, pull)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 mPos = position; maestroAnim( mPos, objectNormal );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = mPos; vAud = position; vAPart = aPart; vAMask = aMask;');
    sh.vertexShader = 'varying vec3 vAud; varying float vAPart; varying float vAMask;\n' + sh.vertexShader;
    // visage dessiné au pixel (yeux, sourcils, ombre du nez, bouche) dans le repère de la tête : aucun triangle en plus
    sh.fragmentShader = FACE + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if ( vAMask < .5 && vAPart > .5 && vAPart < 1.5 && vAud.y > 1.12 ) {
        vec3 q = vAud - vec3( 0.0, 1.19, .105 );
        if ( q.z < -.045 ) {
          vec2 p = vec2( abs( q.x ), q.y );
          float eye = mEll( p, vec2( .031, .012 ), vec2( .0115, .0062 ) ), brow = mEll( p, vec2( .034, .033 ), vec2( .018, .0034 ) );
          float nose = mEll( vec2( q.x, q.y ), vec2( 0.0, -.022 ), vec2( .009, .014 ) ), mouth = mEll( vec2( q.x, q.y ), vec2( 0.0, -.053 ), vec2( .02, .0042 ) );
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( .14, .1, .09 ), eye * .9 );
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( .4, .3, .24 ), brow * .75 );
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( .82, .76, .74 ), nose * .5 );
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( .78, .46, .44 ), mouth * .8 );
        }
      }`);
  };
  mat.customProgramCacheKey = () => 'maestro-audience-3';

  let seed = 20241225;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const M4 = seats[0].matrixWorld.constructor, IM = seats[0].constructor;
  const IBA = seats[0].instanceMatrix.constructor;
  const m = new M4(), v = new M4(), out = [];
  let total = 0;
  BLOCKS = [];
  for (const s of seats) {
    // places occupées de ce bloc : environ 4 sur 5
    const list = [];
    for (let i = 0; i < s.count; i++) if (rnd() < .8) list.push(i);
    if (!list.length) continue;
    const im = new IM(LO, mat, list.length);
    im.instanceColor = new IBA(new Float32Array(list.length * 3), 3);
    list.forEach((i, j) => {
      s.getMatrixAt(i, m);
      // petites différences de taille et d'orientation : personne n'est assis exactement pareil
      const sc = .92 + rnd() * .14, yaw = (rnd() - .5) * .22, wf = .9 + rnd() * .22;          // taille, orientation, carrure
      v.makeRotationY(yaw); v.scale({ x: sc * wf, y: sc * (.96 + rnd() * .08), z: sc * (.95 + .1 * wf) }); v.setPosition((rnd() - .5) * .04, 0, (rnd() - .5) * .04);
      m.multiply(v); im.setMatrixAt(j, m);
      const c = CLOTHES[Math.floor(rnd() * CLOTHES.length)], k = .8 + rnd() * .4;
      im.instanceColor.setXYZ(j, c[0] * k, c[1] * k, c[2] * k);
    });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    im.name = 'mAudience'; im.castShadow = false; im.receiveShadow = false;
    im.matrixAutoUpdate = false; im.matrix.copy(s.matrix); im.matrixWorldNeedsUpdate = true;   // même repère que le bloc de fauteuils
    im.computeBoundingSphere && im.computeBoundingSphere();
    (s.parent || scene).add(im); out.push(im); total += list.length;
    im.updateMatrixWorld(true);
    const bs = im.boundingSphere;
    BLOCKS.push({ mesh: im, hi: HI, lo: LO, c: bs ? bs.center.clone().applyMatrix4(im.matrixWorld) : null, r: bs ? bs.radius : 0 });
  }
  scene.userData.mAudience = out;
  out.total = total;
  return out;
}

// à chaque image : détail selon la distance (comme les fauteuils), temps de l'animation, applaudissements
let _cp = null;
export function updateAudience(camera, now, clapWanted) {
  if (!BLOCKS.length || !camera) return;
  U.uTime.value = now % 1000;
  const want = clapWanted ? 1 : 0;
  CLAP += (want - CLAP) * Math.min(1, (want ? 2.5 : 1.2) * (updateAudience.dt || .016));
  U.uClap.value = CLAP < .002 ? 0 : CLAP;
  if (CLAP > .002 && window.__render) window.__render();          // la salle applaudit : on redessine même sans musique
  _cp = _cp || camera.position.clone(); camera.getWorldPosition(_cp);
  const d0 = LOD_D[window.__qLevel] ?? 17;
  for (const b of BLOCKS) {
    const g = b.c && _cp.distanceTo(b.c) - b.r < d0 ? b.hi : b.lo;
    if (b.mesh.geometry !== g) b.mesh.geometry = g;
  }
}
