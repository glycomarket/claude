/* =====================================================================
   MUSICIENS PROCÉDURAUX HD
   Têtes sculptées (arcade, orbites, nez à narines, lèvres, menton, oreilles),
   yeux à cornée vernie (clearcoat 1), coiffures volumétriques anisotropes,
   lunettes dorées / écaille (~20 %), mains à 5 doigts articulés (capsules),
   fracs à queue-de-pie avec revers satinés, plastron plissé, nœud papillon,
   boutons de manchette dorés ; robes longues en velours (sheen .8).
   Animation : IK 2 os + orientation du poignet sur l'archet / le manche,
   vibrato main gauche, respiration des vents, regard partition ↔ chef.
   Compatibilité .glb (Mixamo / Sketchfab) conservée.
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { asset } from './pieces.js';
import { AV, attachAvatar, driveAvatar } from './avatars.js';
import { VENUE, groundAt } from './venue.js';
import { S, PIECE, SECTIONS, SEC_NAME, clamp, lerp, dbToGain, smooth01, srnd, spick, schance, toast } from './core.js';
import { A, musicBars } from './audio.js';
import { P, G, merge, meshOf, build, lathe, transformParts, capsuleBetween } from './geometry.js';
import { M } from './materials.js';
import { instrumentGeo, between } from './instruments.js';
import { sheetTexture, glowTex } from './textures.js';

export const C = { x: 0, z: 6 };                         // centre de l'arc = pupitre du chef
export const tierY = r => r < 5.0 ? 0 : r < 6.4 ? .3 : r < 7.8 ? .6 : r < 9.3 ? .9 : 1.2;
// hauteur du sol : relief réel de la scène de la Philharmonie si chargée, sinon nos gradins
export const floorY = (x, z, r) => (VENUE.ready ? (groundAt(x, z) ?? 0) : tierY(r));
export const arcPos = (r, deg) => { const t = deg * Math.PI / 180; return { x: C.x + r * Math.sin(t), z: C.z - r * Math.cos(t), rot: -t }; };
export const musicians = [], glbMixers = [], lowerMeshes = {};
export let conductor = null;
let scene = null;
const cache = {};

const SKINS = [0xf3d2bb, 0xeec2a2, 0xe2b08a, 0xd09a72, 0xb27c55, 0x8e5d3d, 0x6a432b];
const HAIRS_M = [0x16100b, 0x2a1a0e, 0x4a2c16, 0x6a4022, 0x8a8a8a, 0xbdb8b0, 0x55200f];
const HAIRS_F = [0x140d08, 0x2e1c0e, 0x5a3418, 0x8a5a2a, 0xb08850, 0x55200f, 0x2a1a10];
const IRIS = [0x4a2c14, 0x2e1a0c, 0x3e6a8a, 0x4d6b3a, 0x6b5a3a, 0x5a7a9a];
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return c; };
const gs = (u, s) => Math.exp(-(u * u) / (s * s));

/* ---------- TÊTE SCULPTÉE ---------- */
// Déplacement de la surface d'une sphère unité vers un visage (repère : x droite, y haut, z avant)
function sculpt(x, y, z) {
  if (y < 0) { const t = -y; x *= 1 - .3 * t * t; if (z < 0) z *= 1 - .12 * t; }
  if (z < 0) z *= 1.1;
  const F = smooth01(.2, .65, z), ax = Math.abs(x);
  let d = 0;
  d += .055 * gs(y - .29, .075) * gs(ax - .3, .26);                 // arcade sourcilière
  d -= .09 * gs(ax - .33, .13) * gs(y - .1, .11);                   // orbites creusées
  const ny = clamp((.2 - y) / .48, 0, 1);                           // nez : arête → pointe
  if (y > -.38 && y < .26) d += gs(x, .065 + .05 * ny) * (.03 + .18 * ny * ny) * smooth01(-.38, -.3, y);
  d += .05 * gs(x, .085) * gs(y + .27, .07);                         // bout du nez
  d += .035 * gs(ax - .1, .05) * gs(y + .3, .05);                    // ailes du nez
  d -= .035 * gs(ax - .05, .03) * gs(y + .355, .028);               // narines
  d += .045 * gs(ax - .5, .15) * gs(y + .02, .13);                   // pommettes
  d += .04 * gs(x, .17) * gs(y + .465, .04);                         // lèvre supérieure
  d += .05 * gs(x, .15) * gs(y + .575, .045);                        // lèvre inférieure
  d -= .028 * gs(x, .2) * gs(y + .52, .022);                         // commissure
  d -= .015 * gs(x, .035) * gs(y + .4, .05);                         // philtrum
  d -= .02 * gs(y + .68, .04) * gs(x, .2);                           // sillon mento-labial
  d += .06 * gs(x, .18) * gs(y + .8, .08);                           // menton
  d -= .03 * gs(ax - .78, .12) * gs(y - .25, .15);                   // tempes
  z += d * F;
  return [x * .9 * .1, y * 1.13 * .1 + .1, z * .1];
}
const surf = (xu, yu, out = 0) => { const zu = Math.sqrt(Math.max(0, 1 - xu * xu - yu * yu)); const p = sculpt(xu, yu, zu); return [p[0], p[1], p[2] + out]; };

function headBase() {
  if (cache.head) return cache.head;
  const g = new THREE.SphereGeometry(1, 72, 56), p = g.attributes.position, n = p.count;
  const lipW = new Float32Array(n), rosy = new Float32Array(n), lidW = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), F = smooth01(.3, .7, z), ax = Math.abs(x);
    lipW[i] = F * Math.max(gs(x, .17) * gs(y + .465, .035), gs(x, .15) * gs(y + .575, .04));
    rosy[i] = F * gs(ax - .45, .16) * gs(y + .12, .14) + F * gs(x, .08) * gs(y + .25, .06) * .5;
    lidW[i] = F * gs(ax - .33, .15) * gs(y - .12, .1);
    const s = sculpt(x, y, z); p.setXYZ(i, s[0], s[1], s[2]);
  }
  g.computeVertexNormals();
  return (cache.head = { g, lipW, rosy, lidW });
}
function skinHead(skin) {
  const k = 'hs' + skin; if (cache[k]) return cache[k];
  const { g, lipW, rosy, lidW } = headBase(), geo = g.clone(), n = geo.attributes.position.count, col = new Float32Array(n * 3);
  const base = new THREE.Color(skin), lip = new THREE.Color(skin).lerp(new THREE.Color(0xa0453c), .45), rose = new THREE.Color(skin).lerp(new THREE.Color(0xd06a5a), .25), lid = shade(skin, .8), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.copy(base).lerp(rose, rosy[i]).lerp(lid, lidW[i] * .55).lerp(lip, Math.min(1, lipW[i] * 1.4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return (cache[k] = geo);
}
function eyeParts(irisHex, skin) {
  const out = [], lidC = shade(skin, .88);
  for (const s of [-1, 1]) {
    const c = surf(s * .33, .1, -.0034), ec = [c[0], c[1], c[2]];
    out.push(P(G.sph, 0xf2ece4, ec, [0, 0, 0], [.0118, .0118, .0118], 'eye'));
    out.push(P(G.sph, irisHex, [ec[0], ec[1], ec[2] + .0108], [0, 0, 0], [.0062, .0062, .0022], 'eye'));
    out.push(P(G.sph, 0x030303, [ec[0], ec[1], ec[2] + .0122], [0, 0, 0], [.0027, .0027, .0012], 'eye'));
    // paupières (calottes de peau) + cils
    out.push(P(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI * .4), lidC, ec, [.62, 0, 0], [.0127, .0127, .0127], 'skin'));
    out.push(P(new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI * .22), lidC, ec, [Math.PI - .75, 0, 0], [.0124, .0124, .0124], 'skin'));
    out.push(P(G.box, 0x0a0705, [ec[0], ec[1] + .0072, ec[2] + .0097], [-.5, 0, 0], [.021, .0012, .003], 'hair'));
  }
  return out;
}
function earParts(skin) {
  const out = [], dk = shade(skin, .82);
  for (const s of [-1, 1]) {
    const x = s * .088, y = .1, z = -.008;
    out.push(P(new THREE.TorusGeometry(.019, .0055, 6, 20, Math.PI * 1.65), skin, [x, y + .003, z], [0, s * Math.PI / 2 + s * .3, -Math.PI * .35], [1, 1.25, 1], 'skin'));
    out.push(P(G.sph, dk, [x - s * .002, y, z], [0, s * .3, 0], [.004, .017, .013], 'skin'));
    out.push(P(G.sph, skin, [x, y - .024, z + .002], [0, 0, 0], [.005, .008, .007], 'skin'));
  }
  return out;
}
function browParts(hair) {
  const out = [];
  for (const s of [-1, 1]) {
    const pts = [[.12, .2], [.25, .235], [.4, .23], [.52, .19]].map(([x, y]) => surf(s * x, y, .0018));
    out.push(P(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 10, .0028, 5), shade(hair, .9), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'hair'));
  }
  return out;
}
// Mèche : ellipsoïde orienté le long du cuir chevelu
const _up = new THREE.Vector3(0, 1, 0);
function lock(pos, dir, len, wid, thick, color) {
  const q = new THREE.Quaternion().setFromUnitVectors(_up, new THREE.Vector3(...dir).normalize());
  return { geo: G.sph, color, mat: 'hair', m: new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(wid, len, thick)) };
}
function hairParts(hair, style) {
  const out = [], hc = n => shade(hair, .85 + (n * 7919 % 100) / 330);
  const capR = [.096, .108, .104], capC = [0, .112, -.01];
  if (style === 'bald') {
    out.push(P(new THREE.SphereGeometry(1, 28, 10, Math.PI * .55, Math.PI * .9, Math.PI * .42, Math.PI * .24), hair, [0, .1, -.004], [0, Math.PI, 0], [.101, .112, .109], 'hair'));
    return out;
  }
  out.push(P(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * .56), hair, capC, [-.32, 0, 0], capR, 'hair'));
  // couronne de mèches qui suivent la forme du crâne (du sommet vers l'avant/les côtés)
  const N = style === 'short' ? 22 : 30, part = style === 'part' ? .35 : 0;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, el = .5 + (i % 3) * .13;
    const dir = [Math.sin(a), -.25 - (i % 3) * .2, Math.cos(a)];
    const nx = Math.sin(a) * Math.sin(el), ny = Math.cos(el), nz = Math.cos(a) * Math.sin(el);
    if (nz > .55 && ny < .72) continue; // pas de mèche sur le front
    const wave = style === 'wavy' ? Math.sin(i * 1.7) * .006 : 0;
    const pos = [capC[0] + nx * capR[0] * 1.0 + wave + (Math.sin(a) > 0 ? part * .01 : 0), capC[1] + ny * capR[1] * .98, capC[2] + nz * capR[2] * .98];
    out.push(lock(pos, dir, style === 'short' ? .03 : .042, .024, .011, hc(i)));
  }
  // frange / mèche du dessus
  if (style === 'part') out.push(lock([.03, .205, .045], [-1, -.15, .45], .06, .028, .014, hc(3)), lock([-.02, .208, .05], [-1, -.3, .3], .05, .024, .012, hc(5)));
  else if (style === 'wavy') for (let i = 0; i < 5; i++) out.push(lock([-.05 + i * .025, .2 - Math.abs(i - 2) * .006, .05], [Math.sin(i * 2) * .5, -.4, 1], .04, .02, .012, hc(i + 9)));
  else out.push(lock([0, .207, .04], [0, -.25, 1], .055, .07, .016, hc(2)));
  if (style === 'bun' || style === 'chignon') {
    const y = style === 'bun' ? .19 : .1, z = style === 'bun' ? -.09 : -.105;
    out.push(P(G.sph, hc(4), [0, y, z], [0, 0, 0], [.047, .044, .044], 'hair'), P(new THREE.TorusGeometry(1, .3, 8, 18), shade(hair, .78), [0, y, z], [.8, 0, 0], [.036, .036, .036], 'hair'));
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; out.push(lock([Math.sin(a) * .085, .12 + Math.cos(a) * .02, -.03 + Math.cos(a) * .03], [-Math.sin(a) * .5, .3, -1], .05, .02, .01, hc(i + 20))); }
  }
  if (style === 'long') {
    out.push(P(G.sph, hc(7), [0, .02, -.06], [.18, 0, 0], [.105, .17, .07], 'hair'));
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) out.push(lock([s * (.078 + k * .006), .04 - k * .03, .015 - k * .02], [s * .1, -1, -.15], .1, .028, .02, hc(k * 3 + (s > 0 ? 1 : 2))));
  }
  if (style === 'bob') { out.push(P(G.sph, hc(6), [0, .07, -.014], [0, 0, 0], [.11, .078, .11], 'hair')); for (const s of [-1, 1]) out.push(lock([s * .085, .055, .02], [s * .2, -1, .1], .05, .03, .022, hc(s > 0 ? 3 : 8))); }
  return out;
}
function glassesParts(kind) {
  const out = [], mat = kind === 2 ? 'goldPlain' : 'tortoise', col = kind === 2 ? 0xffffff : 0x4a200a;
  const c = surf(.33, .1, .0045);
  for (const s of [-1, 1]) {
    out.push(P(new THREE.TorusGeometry(.0165, kind === 2 ? .0011 : .0019, 6, 28), col, [s * c[0], c[1], c[2] + .006], [0, 0, 0], [1, .82, 1], mat));
    out.push(between([s * .047, c[1] + .003, c[2] + .004], [s * .089, c[1] + .006, -.02], kind === 2 ? .0009 : .0015, col, mat));
  }
  out.push(P(new THREE.TorusGeometry(.007, kind === 2 ? .001 : .0016, 5, 12, Math.PI), col, [0, c[1] + .004, c[2] + .009], [0, 0, 0], [1, 1, 1], mat));
  return out;
}
export function headGeo(o) {
  const k = 'h' + JSON.stringify(o); if (cache[k]) return cache[k];
  const { skin, hair, style, glasses, iris, beard, earrings } = o;
  const parts = [{ geo: skinHead(skin), color: null, mat: 'skin', m: new THREE.Matrix4() }, ...eyeParts(iris, skin), ...earParts(skin), ...browParts(hair), ...hairParts(hair, style)];
  if (beard) {
    for (let i = 0; i < 9; i++) { const a = -1 + i * .25, p = surf(a * .55, -.62 - (1 - a * a) * .2, .003); parts.push(lock(p, [a * .3, -1, .4], .025, .02, .012, shade(hair, .9))); }
    const m1 = surf(-.1, -.41, .003), m2 = surf(.1, -.41, .003);
    parts.push(lock(m1, [-1, -.4, .1], .02, .009, .007, hair), lock(m2, [1, -.4, .1], .02, .009, .007, hair));
  }
  if (glasses) parts.push(...glassesParts(glasses));
  if (earrings) for (const s of [-1, 1]) parts.push(P(G.sph, 0xffffff, [s * .088, .07, -.006], [0, 0, 0], [.004, .004, .004], 'goldPlain'));
  return (cache[k] = merge(parts));
}

/* ---------- BUSTE : frac ou robe ---------- */
const PROF_M = [[0, 0], [.18, 0], [.2, .12], [.19, .3], [.215, .46], [.17, .53], [.07, .58], [0, .585]];
const PROF_F = [[0, 0], [.19, 0], [.195, .14], [.163, .32], [.188, .45], [.152, .52], [.06, .57], [0, .58]];
const profR = (prof, y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i]; return r0 + (r1 - r0) * (y - y0) / Math.max(1e-6, y1 - y0); } return 0; };
// Place une pièce plate sur la surface du buste (avant), avec un décalage
function conform(geo, prof, off) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = profR(prof, y); p.setZ(i, .72 * Math.sqrt(Math.max(0, r * r - x * x)) + off + p.getZ(i)); }
  g.computeVertexNormals(); return g;
}
const shapeGeo = (pts, depth = .004) => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 2, steps: 1 }); };
function torsoBody(prof, color, mat, folds = .025) {
  const body = lathe(prof, 28), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x); const f = 1 + folds * Math.sin(a * 9 + y * 14) * Math.min(1, y * 3); p.setX(i, x * f); p.setZ(i, z * f); }
  body.computeVertexNormals();
  return P(body, color, [0, 0, 0], [0, 0, 0], [1, 1, .72], mat);
}
export function torsoGeo(o) {
  const { female, dress, skin = 0xe2b08a, standing, pearls } = o;
  const k = 'torso' + JSON.stringify(o); if (cache[k]) return cache[k];
  const parts = [];
  if (!female) {
    parts.push(torsoBody(PROF_M, 0x0e0e14, 'cloth'));
    // plastron plissé blanc
    parts.push({ geo: conform(shapeGeo([[-.042, .24], [.042, .24], [.05, .545], [-.05, .545]], .003), PROF_M, .004), color: 0xf6f6f2, mat: 'shirt', m: new THREE.Matrix4() });
    for (const x of [-.026, -.013, .013, .026]) parts.push({ geo: conform(new THREE.BoxGeometry(.0035, .24, .002).translate(x, .385, 0), PROF_M, .0075), color: 0xe8e8e2, mat: 'shirt', m: new THREE.Matrix4() });
    [.33, .4, .47].forEach(y => parts.push({ geo: conform(new THREE.SphereGeometry(.0045, 8, 6).translate(0, y, 0), PROF_M, .007), color: 0xffffff, mat: 'goldPlain', m: new THREE.Matrix4() }));
    // revers en satin (cran pointu)
    for (const s of [-1, 1]) {
      const pts = [[.014, .235], [.072, .24], [.118, .49], [.098, .505], [.112, .535], [.07, .56], [.044, .545]].map(([x, y]) => [s * x, y]);
      if (s < 0) pts.reverse();
      parts.push({ geo: conform(shapeGeo(pts, .004), PROF_M, .006), color: 0x0a0a0e, mat: 'satin', m: new THREE.Matrix4() });
    }
    // nœud papillon satiné, col cassé blanc
    const bz = .72 * profR(PROF_M, .535) * .62 + .02;
    for (const s of [-1, 1]) parts.push(P(G.cone4, 0x07070a, [s * .022, .538, bz], [0, 0, s * Math.PI / 2], [.016, .036, .009], 'satin'));
    parts.push(P(G.sph, 0x07070a, [0, .538, bz + .003], [0, 0, 0], [.009, .009, .007], 'satin'));
    for (const s of [-1, 1]) parts.push(P(G.box, 0xf8f8f4, [s * .028, .565, bz - .006], [-.2, s * .5, s * .3], [.03, .026, .003], 'shirt'));
    // pochette
    parts.push({ geo: conform(shapeGeo([[.09, .42], [.13, .42], [.115, .445], [.1, .44]], .003), PROF_M, .006), color: 0xfafafa, mat: 'shirt', m: new THREE.Matrix4() });
    // queue-de-pie (debout) ou basques reposant sur la chaise (assis)
    if (standing) for (const s of [-1, 1]) {
      const tail = shapeGeo([[-.055, 0], [.055, 0], [.045, -.56], [.0, -.6], [-.04, -.55]], .012);
      parts.push(P(tail, 0x0e0e14, [s * .062, .1, -.118], [-.08, s * -.05, s * .03], [1, 1, 1], 'cloth'));
    }
    else for (const s of [-1, 1]) parts.push(P(G.box, 0x0e0e14, [s * .07, .03, -.15], [.9, 0, 0], [.11, .16, .012], 'cloth'));
    parts.push(P(G.cyl, 0xf6f6f2, [0, .575, 0], [0, 0, 0], [.051, .03, .051], 'shirt'));
  } else {
    const bod = PROF_F.filter(([, y]) => y <= .47).concat([[.178, .47], [0, .47]]);
    parts.push(torsoBody(bod, dress, 'velvet', .018));
    const top = [[.001, .44], [.183, .44], [.188, .45], [.152, .52], [.06, .57], [0, .58]];
    parts.push(torsoBody(top, skin, 'skin', 0));
    // drapé croisé du corsage
    for (const s of [-1, 1]) parts.push({ geo: conform(shapeGeo((s > 0 ? [[.17, .47], [.02, .3], [.045, .3], [.175, .43]] : [[-.175, .43], [-.045, .3], [-.02, .3], [-.17, .47]]), .004), PROF_F, .004), color: shade(dress, 1.25), mat: 'velvet', m: new THREE.Matrix4() });
    if (pearls) for (let i = 0; i < 15; i++) { const a = -1 + i / 7, x = a * .06, y = .535 - (1 - a * a) * .03; parts.push({ geo: conform(new THREE.SphereGeometry(.0052, 8, 6).translate(x, y, 0), PROF_F, .004), color: 0xf6f0ea, mat: 'eye', m: new THREE.Matrix4() }); }
  }
  parts.push(P(G.cyl, skin, [0, .61, 0], [0, 0, 0], [.044, .09, .044], 'skin'));
  return (cache[k] = merge(parts));
}
const upperGeo = (c, mat) => cache['up' + c + mat] || (cache['up' + c + mat] = merge([P(G.cylT, c, [0, -.145, 0], [Math.PI, 0, 0], [.05, .29, .05], mat), P(G.sph, c, [0, 0, 0], [0, 0, 0], [.062, .06, .058], mat), P(G.sph, c, [0, -.29, 0], [0, 0, 0], [.044, .044, .044], mat)]));
function foreGeo(c, mat, cuff, female) {
  const k = 'fo' + c + mat + cuff + female; if (cache[k]) return cache[k];
  const p = [P(G.cylT, c, [0, -.115, 0], [0, 0, 0], [.04, .23, .04], mat)];
  if (!female) { p.push(P(G.cyl, cuff, [0, -.245, 0], [0, 0, 0], [.037, .03, .037], 'shirt')); for (const s of [-1, 1]) p.push(P(G.cyl, 0xffffff, [s * .037, -.245, 0], [0, 0, Math.PI / 2], [.006, .004, .006], 'goldPlain')); }
  else p.push(P(G.cyl, c, [0, -.235, 0], [0, 0, 0], [.036, .02, .036], mat));
  return (cache[k] = merge(p));
}

/* ---------- MAINS : paume, pouce, 4 doigts articulés ---------- */
function fingerParts(skin, curl, side, spread = 0) {
  const parts = [], len = [.031, .035, .033, .026], rad = [.0076, .0078, .0074, .0064], nail = shade(skin, 1.12);
  for (let i = 0; i < 4; i++) {
    let px = (.024 - i * .016) * side * (1 + spread), py = 0, pz = 0, a = 0;
    const tilt = (i - 1.5) * .06 * side * (1 + spread * 2);
    for (let s = 0; s < 3; s++) {
      a += curl * [.55, .75, .55][s];
      const L = len[i] * [1, .68, .52][s], r = rad[i] * [1, .9, .8][s];
      const nx = px + Math.sin(tilt) * L, ny = py - Math.cos(a) * L, nz = pz + Math.sin(a) * L;
      parts.push(capsuleBetween([px, py, pz], [nx, ny, nz], r, skin, 'skin'));
      if (s === 2) parts.push(P(G.sph, nail, [nx, ny + Math.cos(a) * r * .9, nz - Math.sin(a) * r * .3 - r * .45], [-a, 0, 0], [r * .8, r * 1.1, r * .4], 'skin'));
      px = nx; py = ny; pz = nz;
    }
  }
  return parts;
}
function palmParts(skin, curl, side) {
  const t0 = [side * .03, -.022, .01], t1 = [side * (.045 - curl * .012), -.046, .026 + curl * .006], t2 = [side * (.046 - curl * .03), -.064, .036 + curl * .01];
  return [P(G.sph, skin, [0, -.042, 0], [0, 0, 0], [.037, .044, .015], 'skin'), P(G.sph, skin, [side * .022, -.03, .006], [0, 0, side * .3], [.017, .026, .013], 'skin'),
    P(G.sph, skin, [0, -.075, -.002], [0, 0, 0], [.036, .01, .012], 'skin'),
    capsuleBetween(t0, t1, .0095, skin, 'skin'), capsuleBetween(t1, t2, .0085, skin, 'skin')];
}
const handGeo = (skin, curl, side) => cache['hd' + skin + curl + side] || (cache['hd' + skin + curl + side] = merge([...palmParts(skin, curl, side), ...transformParts(fingerParts(skin, curl, side), new THREE.Matrix4().makeTranslation(0, -.076, 0))]));
const palmGeo = (skin, curl, side) => cache['pa' + skin + curl + side] || (cache['pa' + skin + curl + side] = merge(palmParts(skin, curl, side)));
const fingersGeo = (skin, curl, side) => cache['fi' + skin + curl + side] || (cache['fi' + skin + curl + side] = merge(fingerParts(skin, curl, side)));

/* ---------- JAMBES, CHAISES, PUPITRES ---------- */
function lowerParts(standing, hip, female, dress) {
  const p = [], trou = 0x0e0e14;
  if (standing) {
    if (AV.ready) return p;
    [-.1, .1].forEach(x => { p.push(P(G.cylT, female ? dress : trou, [x, hip / 2, 0], [0, 0, 0], [.072, hip, .072], female ? 'velvet' : 'cloth'), P(G.sph, 0x050505, [x, .045, .07], [0, 0, 0], [.05, .045, .12], 'patent')); });
    if (female) p.push(P(lathe([[.3, .008], [.26, hip * .5], [.2, hip], [0, hip]], 24), dress, [0, 0, 0], [0, 0, 0], [1, 1, .9], 'velvet'));
    return p;
  }
  const seatH = hip - .04;
  p.push(P(G.box, 0x6e1020, [0, seatH - .03, -.02], [0, 0, 0], [.48, .07, .45], 'velvet'), P(G.box, 0x6e1020, [0, seatH + .27, -.235], [-.1, 0, 0], [.42, .34, .06], 'velvet'));
  p.push(P(G.box, 0x2a140a, [0, seatH - .075, -.02], [0, 0, 0], [.5, .025, .47], 'wood'), P(G.box, 0x2a140a, [0, seatH + .45, -.255], [-.1, 0, 0], [.46, .04, .05], 'wood'));
  [[-.22, -.22], [.22, -.22], [-.22, .19], [.22, .19]].forEach(([x, z]) => p.push(P(G.cyl, 0x2a140a, [x, (seatH - .08) / 2, z], [0, 0, 0], [.018, seatH - .08, .018], 'wood')));
  for (const x of [-.22, .22]) p.push(P(G.cyl, 0x2a140a, [x, seatH + .2, -.25], [-.1, 0, 0], [.016, .48, .016], 'wood'));
  if (AV.ready && !female) return p;      // avatars : seule la chaise est procédurale (+ robe longue)
  if (female) {
    if (!AV.ready) for (const x of [-.09, .09]) p.push(capsuleBetween([x, hip + .02, -.02], [x * 1.1, hip + .03, .36], .085, dress, 'velvet'));
    else p.push(P(G.box, dress, [0, hip + .04, .16], [0, 0, 0], [.4, .14, .46], 'velvet'));
    const skirt = lathe([[.2, hip + .06], [.25, hip * .6], [.31, .05], [.33, .008]], 28), sp = skirt.attributes.position;
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), a = Math.atan2(z, x), f = 1 + .06 * Math.sin(a * 11) * (1 - y / (hip + .06)); sp.setX(i, x * f); sp.setZ(i, z * f); }
    skirt.computeVertexNormals();
    p.push(P(skirt, dress, [0, 0, .3], [0, 0, 0], [1, 1, .85], 'velvet'));
    if (!AV.ready) [-.08, .08].forEach(x => p.push(P(G.sph, 0x050505, [x, .035, .55], [0, 0, 0], [.04, .035, .08], 'patent')));
  } else [-.1, .1].forEach(x => {
    p.push(capsuleBetween([x, hip + .02, -.02], [x, hip + .01, .4], .07, trou, 'cloth'));
    p.push(capsuleBetween([x, hip, .4], [x, .1, .42], .058, trou, 'cloth'));
    p.push(P(G.sph, 0x050505, [x, .045, .47], [0, 0, 0], [.05, .045, .12], 'patent'));
  });
  return p;
}
function standParts(h = 1) {
  return {
    stand: [P(G.cyl, 0xffffff, [0, .45 * h, 0], [0, 0, 0], [.011, .9 * h, .011], 'metalBlack'), ...[0, 1, 2].map(i => P(G.cyl, 0xffffff, [Math.sin(i * 2.09) * .13, .06, Math.cos(i * 2.09) * .13], [Math.cos(i * 2.09) * .9, 0, -Math.sin(i * 2.09) * .9], [.008, .32, .008], 'metalBlack')),
      P(G.box, 0xffffff, [0, .95 * h, .006], [.55, 0, 0], [.42, .28, .01], 'metalBlack'), P(G.box, 0xffffff, [0, .95 * h - .14 * Math.cos(.55) + .004, .006 + .14 * Math.sin(.55) + .012], [.55, 0, 0], [.42, .012, .03], 'metalBlack'),
      P(G.cyl, 0xffffff, [0, .95 * h + .16, -.02], [.9, 0, 0], [.004, .14, .004], 'goldPlain'), P(G.cyl, 0xffffff, [0, .95 * h + .2, -.095], [Math.PI / 2 + .55, 0, 0], [.014, .13, .014], 'metalBlack')],
    lamp: [P(G.box, 0xffffff, [0, .95 * h + .195, -.09], [.55, 0, 0], [.12, .008, .022], 'lamp')]
  };
}

/* ---------- POSES & TYPES ---------- */
const POSES = {
  timpani: { L: [-.6, 0, .3, -1.2], R: [-.6, 0, -.3, -1.2] },
  glock: { L: [-.6, 0, .25, -1.2], R: [-.6, 0, -.25, -1.2] },
  cymbals: { L: [-.5, 0, .7, -1.3], R: [-.5, 0, -.7, -1.3] },
  harp: { L: [-.9, .3, .35, -1.2], R: [-.9, -.3, -.2, -1.0] },
  piano: { L: [-.55, 0, .15, -1.1], R: [-.55, 0, -.15, -1.1] },
  snare: { L: [-.6, 0, .25, -1.25], R: [-.6, 0, -.25, -1.25] }
};
const IKTYPES = ['violin', 'viola', 'cello', 'bass', 'flute', 'oboe', 'clarinet', 'bassoon', 'trumpet', 'trombone', 'horn', 'tuba', 'euphonium'];
const STRINGS = ['violin', 'viola', 'cello', 'bass'];
const lowerBuckets = {}, standBuckets = { stand: [], lamp: [] }, sheetMats = { treble: [], bass: [] };
const BASS_CLEF = ['cello', 'bass', 'bassoon', 'tuba', 'trombone'];

// Repère d'orientation de main (axes du repère local de la main exprimés dans le parent)
function handFrame(parent, pos, fingerDir, palmDir) {
  const o = new THREE.Object3D(); o.position.set(...pos);
  const y = new THREE.Vector3(...fingerDir).normalize().negate(), z = new THREE.Vector3(...palmDir); z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); parent.add(o); return o;
}

function addMusician(spec) {
  const { r, a, type, sec } = spec;
  const p = arcPos(r, a), y = floorY(p.x, p.z, r);
  const standing = ['timpani', 'glock', 'cymbals', 'snare'].includes(type);
  const hip = standing ? .92 : (type === 'bass' ? .74 : .5);
  const female = schance(.45), skin = spick(SKINS);
  const hair = female ? spick(HAIRS_F) : spick(HAIRS_M);
  const dress = female ? (schance(.35) ? spick([0x3a0818, 0x08301e, 0x141238, 0x2a0a2a]) : 0x0c0c11) : 0x0e0e14;
  const g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.y = p.rot; scene.add(g);
  const wm = new THREE.Matrix4().compose(g.position, g.quaternion, new THREE.Vector3(1, 1, 1));
  (lowerBuckets[sec] = lowerBuckets[sec] || []).push(...transformParts(lowerParts(standing, hip, female, dress), wm));
  if (!standing && !['harp', 'piano'].includes(type)) {
    const h = type === 'bass' ? 1.25 : 1, sp = standParts(h), sm = wm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, .74));
    for (const k in sp) standBuckets[k].push(...transformParts(sp[k], sm));
    (BASS_CLEF.includes(type) ? sheetMats.bass : sheetMats.treble).push(sm.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, .95 * h + .008, -.002), new THREE.Quaternion().setFromEuler(new THREE.Euler(-.55, Math.PI, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))));
  }
  const fb = new THREE.Group(); g.add(fb);
  const torso = new THREE.Group(); torso.position.y = hip; fb.add(torso);
  const tm = meshOf(torsoGeo({ female, dress, skin, standing, pearls: female && schance(.5) })); torso.add(tm);
  const head = new THREE.Group(); head.position.y = .62; torso.add(head);
  const style = female ? spick(['bun', 'long', 'bob', 'chignon', 'wavy', 'bun']) : spick(['short', 'part', 'short', 'bald', 'part', 'wavy']);
  const hm = meshOf(headGeo({ skin, hair, style, glasses: schance(.2) ? (schance(.5) ? 2 : 1) : 0, iris: spick(IRIS), beard: !female && schance(.14), earrings: female && schance(.6) }));
  head.add(hm);
  const sleeve = female ? dress : 0x0e0e14, sleeveMat = female ? 'velvet' : 'cloth';
  const fingerAnim = ['violin', 'viola', 'cello', 'bass', 'trumpet', 'flute', 'clarinet', 'oboe'].includes(type);
  const arm = (s, curl, animF) => {
    const sh = new THREE.Group(); sh.position.set(.2 * s, .5, 0); torso.add(sh);
    sh.add(meshOf(upperGeo(sleeve, sleeveMat)));
    const el = new THREE.Group(); el.position.y = -.29; sh.add(el);
    el.add(meshOf(foreGeo(sleeve, sleeveMat, 0xf6f6f2, female)));
    const wr = new THREE.Group(); wr.position.y = -.255; el.add(wr);
    let fingers = null;
    if (animF) { wr.add(meshOf(palmGeo(skin, curl, s), { cast: false })); fingers = new THREE.Group(); fingers.position.y = -.076; wr.add(fingers); fingers.add(meshOf(fingersGeo(skin, curl, s), { cast: false })); }
    else wr.add(meshOf(handGeo(skin, curl, s), { cast: false }));
    return { sh, el, wr, fingers };
  };
  const L = arm(1, .9, fingerAnim), R = arm(-1, type === 'trumpet' ? .6 : 1.0, fingerAnim && type === 'trumpet');
  const m = { g, fb, torso, tm, head, L, R, type, sec, phase: srnd(0, .08), seed: srnd(0, 100), energy: .3, extra: {}, ik: IKTYPES.includes(type), wind: ['flute', 'oboe', 'clarinet', 'bassoon', 'trumpet', 'trombone', 'horn', 'tuba', 'euphonium'].includes(type), female };
  const mesh = (t, parent, pos, rot, cast = true) => { const ig = instrumentGeo(t); const o = meshOf(ig.geo, { cast }); if (pos) o.position.set(...pos); if (rot) o.rotation.set(...rot); parent.add(o); return o; };
  const anchor = (parent, pos) => { const o = new THREE.Object3D(); o.position.set(...pos); parent.add(o); return o; };
  const ex = m.extra;
  if (type === 'violin' || type === 'viola') {
    const ig = instrumentGeo(type), mt = ig.meta;
    const inst = new THREE.Group(); inst.position.set(.1, AV.ready ? .55 : .5, AV.ready ? .12 : .14); inst.rotation.set(.18, .62, -.55); torso.add(inst);
    mesh(type, inst);
    // repère violon (après AXIS_Z) : x = -x_orig, y = hauteur (z_orig), z = longueur (y_orig)
    ex.bow = mesh('bow', inst, [-.12, mt.bowZ + .0165, mt.bowY], null, false); ex.bowBase = -.12; ex.bowRange = .19;
    ex.aL = anchor(inst, [0, mt.neckZ - .028, mt.nutY - .07 * mt.L]); ex.aR = anchor(ex.bow, [-.31, .012, 0]);
    ex.hL = handFrame(inst, [0, 0, 0], [-1, .5, 0], [0, -.2, -1]); ex.hR = handFrame(ex.bow, [0, 0, 0], [.25, -.55, -.8], [0, -.8, .55]);
  } else if (type === 'cello' || type === 'bass') {
    const big = type === 'bass', ig = instrumentGeo(type), mt = ig.meta;
    const inst = new THREE.Group(); inst.position.set(big ? .12 : .05, big ? -.12 : -.16, .3); inst.rotation.set(-.26, big ? .25 : .1, big ? -.1 : -.2); torso.add(inst);
    mesh(type, inst);
    ex.bow = mesh('bowBig', inst, [-.14, mt.bowY, mt.bowZ + .0165], null, false); ex.bowBase = -.14; ex.bowRange = big ? .2 : .19;
    ex.aL = anchor(inst, [.03, big ? mt.nutY - .3 : mt.nutY - .17, mt.neckZ - .03]); ex.aR = anchor(ex.bow, [-.28, .012, 0]);
    ex.hL = handFrame(inst, [0, 0, 0], [-1, 0, .6], [0, .1, 1]); ex.hR = handFrame(ex.bow, [0, 0, 0], [.25, -.55, .8], [0, -.8, -.55]);
  } else if (type === 'flute') { const f = mesh('flute', head, [.05, .06, .1], [0, .25, -.12]); ex.aL = anchor(f, [-.13, -.01, .015]); ex.aR = anchor(f, [-.42, -.01, .015]); ex.hL = handFrame(f, [0, 0, 0], [0, 1, -.3], [0, -1, .2]); ex.hR = handFrame(f, [0, 0, 0], [0, 1, .3], [0, -1, -.2]); }
  else if (type === 'oboe' || type === 'clarinet') { const o = mesh(type, head, [0, .04, .12], [-.75, 0, 0]); ex.aL = anchor(o, [0, -.2, .02]); ex.aR = anchor(o, [0, -.42, .02]); ex.hL = handFrame(o, [0, 0, 0], [-1, 0, -.4], [0, 0, -1]); ex.hR = handFrame(o, [0, 0, 0], [1, 0, -.4], [0, 0, -1]); }
  else if (type === 'bassoon') { const o = mesh('bassoon', torso, [-.16, .32, .2], [-.12, 0, .15]); ex.aL = anchor(o, [.02, .1, .04]); ex.aR = anchor(o, [.02, -.2, .04]); }
  else if (type === 'trumpet') { const o = mesh('trumpet', head, [0, .05, .14], [.08, 0, 0]); ex.aR = anchor(o, [0, .055, .2]); ex.aL = anchor(o, [0, -.02, .27]); ex.hR = handFrame(o, [0, 0, 0], [.2, -1, 0], [-1, 0, 0]); }
  else if (type === 'trombone') { const o = mesh('trombone', head, [.06, .04, .12], [.05, 0, 0]); ex.slide = mesh('slide', head, [-.04, -.05, .22], [.05, 0, 0]); ex.aL = anchor(o, [-.04, -.03, .12]); ex.aR = anchor(ex.slide, [0, -.02, .6]); }
  else if (type === 'horn') { const o = mesh('horn', torso, [-.2, .12, .14], [0, 0, .2]); ex.aL = anchor(o, [0, .13, .03]); ex.aR = anchor(o, [0, -.16, -.16]); }
  else if (type === 'tuba') { const o = mesh('tuba', torso, [0, -.25, .24], [-.15, 0, 0]); ex.aL = anchor(o, [.12, .45, .05]); ex.aR = anchor(o, [-.1, .4, .14]); }
  else if (type === 'euphonium') { const o = mesh('euphonium', torso, [.02, -.06, .22], [-.2, 0, .1]); ex.aL = anchor(o, [.1, .3, .04]); ex.aR = anchor(o, [-.07, .27, .1]); }
  else if (type === 'timpani' || type === 'glock' || type === 'snare') { ex.mL = mesh('mallet', L.wr, [0, -.04, .02], [-1.3, 0, 0], false); ex.mR = mesh('mallet', R.wr, [0, -.04, .02], [-1.3, 0, 0], false); }
  else if (type === 'cymbals') { ex.cL = mesh('cymbal', L.wr, [0, -.06, .02], [0, 0, -1.4]); ex.cR = mesh('cymbal', R.wr, [0, -.06, .02], [0, 0, 1.4]); }
  if (AV.ready) attachAvatar(m, { female, standing, hip });
  musicians.push(m);
  return m;
}

// Cinématique inverse à deux os (épaule-coude), dans l'espace du buste
const _ik = { d: new THREE.Vector3(), p: new THREE.Vector3(), e: new THREE.Vector3(), t: new THREE.Vector3(), f: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion() };
const DOWN = new THREE.Vector3(0, -1, 0), UA = .29, FA = .33;
function solveArm(arm, target, pole) {
  const S0 = arm.sh.position, d = _ik.d.subVectors(target, S0);
  const len = clamp(d.length(), .1, (UA + FA) * .995); d.normalize();
  const p = _ik.p.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const cosA = clamp((UA * UA + len * len - FA * FA) / (2 * UA * len), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const E = _ik.e.copy(S0).addScaledVector(d, UA * cosA).addScaledVector(p, UA * sinA);
  arm.sh.quaternion.setFromUnitVectors(DOWN, _ik.f.subVectors(E, S0).normalize());
  const T = _ik.t.copy(S0).addScaledVector(d, len);
  const fd = _ik.f.subVectors(T, E).normalize().applyQuaternion(_ik.q.copy(arm.sh.quaternion).invert());
  arm.el.quaternion.setFromUnitVectors(DOWN, fd);
}
// Flexion naturelle du poignet : la main s'oriente vers le repère cible (archet, manche, clés)
function orientWrist(arm, frame, amount) {
  arm.el.updateWorldMatrix(true, false);
  arm.el.getWorldQuaternion(_ik.q2).invert();
  frame.getWorldQuaternion(_ik.q3);
  _ik.q2.multiply(_ik.q3);
  arm.wr.quaternion.identity().slerp(_ik.q2, amount);
}
const POLE_L = new THREE.Vector3(1, -.7, -.6).normalize(), POLE_R = new THREE.Vector3(-1, -.7, -.6).normalize(), _tv = new THREE.Vector3();

/* ---------- ACCESSOIRES : harpes, piano, timbales, percussions ---------- */
function addProp(type, r, a) {
  const p = arcPos(r, a), y = floorY(p.x, p.z, r);
  const g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.y = p.rot; scene.add(g);
  const add = (parts, pos, rot) => { const o = build(parts); if (pos) o.position.set(...pos); if (rot) o.rotation.set(...rot); g.add(o); return o; };
  if (type === 'timpani') {
    [[-.42, .72, .36], [.42, .72, .32]].forEach(([x, z, rr]) => {
      const parts = [P(lathe([[.02, .1], [rr * .7, .22], [rr, .5], [rr, .78], [rr * 1.03, .8], [rr * 1.03, .83]], 40), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'copper'),
        P(G.cyl, 0xf2ead6, [0, .815, 0], [0, 0, 0], [rr * .99, .012, rr * .99], 'plain'), P(new THREE.TorusGeometry(rr * 1.02, .012, 8, 40), 0xffffff, [0, .825, 0], [Math.PI / 2, 0, 0], [1, 1, 1], 'silver')];
      for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2; parts.push(between([Math.cos(t) * rr * 1.06, .3, Math.sin(t) * rr * 1.06], [Math.cos(t) * rr * 1.06, .82, Math.sin(t) * rr * 1.06], .007, 0xffffff, 'silver')); }
      for (let k = 0; k < 3; k++) { const t = k / 3 * Math.PI * 2 + .5; parts.push(between([Math.cos(t) * rr * .3, .12, Math.sin(t) * rr * .3], [Math.cos(t) * rr * .9, 0, Math.sin(t) * rr * .9], .012, 0xffffff, 'silver')); }
      add(parts, [x, 0, z]);
    });
  } else if (type === 'glock') {
    const bars = []; for (let i = 0; i < 16; i++) bars.push(P(G.box, 0xffffff, [-.5 + i * .066, .84, .55 - Math.abs(i - 8) * .004], [-.25, 0, 0], [.05, .015, .26 - i * .007], 'silver'));
    bars.push(P(G.box, 0x2a1208, [0, .42, .55], [0, 0, 0], [1.1, .78, .3], 'wood'));
    for (let i = 0; i < 9; i++) bars.push(P(G.cyl, 0xffffff, [.95 + i * .07, 1.1 - i * .04, .2], [0, 0, 0], [.018, 1.6 - i * .08, .018], 'goldPlain'));
    bars.push(P(G.box, 0x2a1208, [1.23, 1.95, .2], [0, 0, 0], [.75, .05, .05], 'wood'), P(G.cyl, 0x111111, [.95, .95, .2], [0, 0, 0], [.02, 1.9, .02], 'metalBlack'), P(G.cyl, 0x111111, [1.55, .95, .2], [0, 0, 0], [.02, 1.9, .02], 'metalBlack'));
    add(bars);
  } else if (type === 'snare') {
    add([P(G.cyl, 0xf2ead8, [0, .8, .5], [0, 0, 0], [.19, .15, .19], 'plain'), P(new THREE.CylinderGeometry(.195, .195, .13, 32, 1, true), 0xffffff, [0, .8, .5], [0, 0, 0], [1, 1, 1], 'silver'),
      ...[-1, 1].map(s => P(new THREE.TorusGeometry(.195, .01, 8, 32), 0xffffff, [0, .8 + s * .075, .5], [Math.PI / 2, 0, 0], [1, 1, 1], 'silver')),
      P(G.cyl, 0x222222, [0, .36, .5], [0, 0, 0], [.015, .72, .015], 'metalBlack'), ...[0, 1, 2].map(i => between([0, .05, .5], [Math.sin(i * 2.09) * .22, 0, .5 + Math.cos(i * 2.09) * .22], .01, 0x222222, 'metalBlack')),
      // tubulaires
      ...Array.from({ length: 8 }, (_, i) => P(G.cyl, 0xffffff, [.7 + i * .07, 1.15 - i * .04, .1], [0, 0, 0], [.02, 1.5 - i * .07, .02], 'goldPlain')),
      P(G.box, 0x2a1208, [.95, 1.95, .1], [0, 0, 0], [.7, .05, .05], 'wood')]);
  } else if (type === 'bassdrum') {
    add([P(G.cyl, 0xf2ead8, [0, 0, 0], [0, 0, 0], [.48, .38, .48], 'plain'), P(new THREE.CylinderGeometry(.5, .5, .3, 32, 1, true), 0x6a1416, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'wood'),
      ...[-1, 1].map(s => P(new THREE.TorusGeometry(.49, .015, 8, 36), 0xffffff, [0, s * .19, 0], [Math.PI / 2, 0, 0], [1, 1, 1], 'silver'))], [.8, .62, .3], [0, .5, Math.PI / 2]);
    add([P(G.cyl, 0xffffff, [0, 0, 0], [0, 0, 0], [.55, .012, .55], 'goldPlain'), P(G.sph, 0xffffff, [0, .01, 0], [0, 0, 0], [.12, .03, .12], 'goldPlain')], [-.9, 1.45, -.1], [Math.PI / 2, 0, 0]);
    add([P(new THREE.TorusGeometry(.7, .03, 6, 4, Math.PI), 0x1a1a1a, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'metalBlack')], [-.9, 1.4, -.1]);
  } else if (type === 'harp') {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.12, 0); sh.quadraticCurveTo(.7, 1.0, .62, 1.75); sh.quadraticCurveTo(.4, 1.95, .05, 1.85); sh.lineTo(-.04, 1.8); sh.lineTo(-.04, 0);
    const hole = new THREE.Path(); hole.moveTo(.1, .2); hole.quadraticCurveTo(.5, 1.0, .52, 1.62); hole.quadraticCurveTo(.35, 1.75, .1, 1.7); hole.lineTo(.1, .2); sh.holes.push(hole);
    const parts = [P(new THREE.ExtrudeGeometry(sh, { depth: .08, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 3 }), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'gold')];
    for (let i = 0; i < 26; i++) { const t = i / 25, x = .12 + t * .42, hh = .25 + t * 1.3; parts.push(P(G.cyl6, i % 7 === 0 ? 0xc03020 : 0xf8f0e0, [x, .25 + hh / 2, .04], [0, 0, 0], [.0022, hh, .0022], 'string')); }
    add(parts, [.15, .05, .55], [0, -Math.PI / 2 + .3, 0]);
  } else if (type === 'piano') {
    const sh = new THREE.Shape(); sh.moveTo(-.75, 0); sh.lineTo(.75, 0); sh.lineTo(.75, 1.2); sh.bezierCurveTo(.75, 2.0, .2, 1.6, -.1, 2.3); sh.lineTo(-.75, 2.3); sh.lineTo(-.75, 0);
    add([P(new THREE.ExtrudeGeometry(sh, { depth: .35, bevelEnabled: true, bevelSize: .02, bevelThickness: .02 }), 0x08080a, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'ebony')], [0, .62, .55], [-Math.PI / 2, 0, 0]);
    add([P(new THREE.ExtrudeGeometry(sh, { depth: .02, bevelEnabled: false }), 0x08080a, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'ebony')], [.75, 1.0, .55], [-Math.PI / 2, -.75, 0]);
    const keys = [P(G.box, 0xf4f0e6, [0, .96, .48], [0, 0, 0], [1.45, .04, .16], 'eye')]; for (let i = 0; i < 36; i++) if (i % 7 !== 2 && i % 7 !== 6) keys.push(P(G.box, 0x050505, [-.7 + i * .04, .985, .45], [0, 0, 0], [.022, .02, .1], 'ebony'));
    add(keys);
    add([[-.6, .7], [.6, .7], [0, -1.6]].map(([x, z]) => P(G.cyl, 0x08080a, [x, .31, .55 - z], [0, 0, 0], [.06, .62, .06], 'ebony')));
    add([P(G.box, 0x08080a, [0, .5, .1], [0, 0, 0], [.7, .06, .36], 'ebony'), P(G.box, 0x5a0c14, [0, .54, .1], [0, 0, 0], [.66, .03, .32], 'velvet')]);
  }
  return g;
}

/* ---------- ORCHESTRE ---------- */
export function buildOrchestra(sc) {
  scene = sc;
  const L = [];
  const row = (r, a0, a1, n, type, sec) => { for (let i = 0; i < n; i++) L.push({ r, a: n === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * i / (n - 1), type, sec }); };
  if (PIECE.layout === 'brass') buildBrassBand(row, L);
  else buildSymphonic(row, L);
  for (const k in lowerBuckets) { const mesh = build(lowerBuckets[k]); scene.add(mesh); lowerMeshes[k] = mesh; }
  finishOrchestra();
}
// Brass band (effectif de « Une heureuse histoire écrite en pointillé… »)
function buildBrassBand(row, L) {
  row(3.0, -80, -40, 4, 'trumpet', 'violons');          // trompette piccolo + 3 trompettes en si♭
  row(3.0, -18, 18, 3, 'horn', 'bois');                  // 3 cors en fa
  row(3.0, 42, 72, 2, 'euphonium', 'cuivres');           // 2 euphoniums
  row(4.55, -50, 4, 4, 'trombone', 'cuivres');           // 3 trombones + trombone basse
  row(4.55, 34, 34, 1, 'tuba', 'violoncelles');
  L.forEach(addMusician);
  addProp('timpani', 7.4, 24); addMusician({ r: 7.0, a: 24, type: 'timpani', sec: 'violoncelles' });
  addProp('glock', 7.4, -44); addMusician({ r: 7.0, a: -44, type: 'glock', sec: 'violoncelles' });
  addProp('snare', 7.3, -6); addMusician({ r: 6.95, a: -6, type: 'snare', sec: 'violoncelles' });
  addProp('bassdrum', 7.6, 52); addMusician({ r: 7.15, a: 49, type: 'cymbals', sec: 'violoncelles' });
}
function buildSymphonic(row, L) {
  row(3.0, -80, -30, 4, 'violin', 'violons'); row(3.0, -16, 16, 3, 'viola', 'violons'); row(3.0, 30, 80, 4, 'cello', 'violoncelles');
  row(4.35, -84, -54, 3, 'violin', 'violons'); row(4.35, -45, -20, 3, 'violin', 'violons'); row(4.35, -9, 9, 2, 'viola', 'violons'); row(4.35, 22, 52, 3, 'cello', 'violoncelles'); row(4.5, 64, 88, 3, 'bass', 'violoncelles');
  row(5.7, -86, -58, 4, 'violin', 'violons'); row(5.7, -26, -8, 2, 'flute', 'bois'); row(5.7, 8, 26, 2, 'oboe', 'bois'); row(5.9, 46, 76, 4, 'horn', 'cuivres');
  row(7.1, -28, -10, 2, 'clarinet', 'bois'); row(7.1, 10, 28, 2, 'bassoon', 'bois');
  row(8.55, -36, -18, 3, 'trumpet', 'cuivres'); row(8.55, -8, 14, 3, 'trombone', 'cuivres'); row(8.6, 26, 26, 1, 'tuba', 'cuivres');
  L.forEach(addMusician);
  addProp('harp', 7.1, -74); addMusician({ r: 6.75, a: -77, type: 'harp', sec: 'autres' });
  addProp('harp', 7.1, -63); addMusician({ r: 6.75, a: -66, type: 'harp', sec: 'autres' });
  if (VENUE.ready) { addProp('piano', 7.8, -72); addMusician({ r: 7.8, a: -67, type: 'piano', sec: 'autres' }); }
  else { addProp('piano', 8.4, -84); addMusician({ r: 8.4, a: -79, type: 'piano', sec: 'autres' }); }
  addProp('glock', 10.0, -38); addMusician({ r: 9.6, a: -38, type: 'glock', sec: 'autres' });
  addProp('timpani', 10.0, 6); addMusician({ r: 9.6, a: 6, type: 'timpani', sec: 'autres' });
  addProp('timpani', 10.0, 40); addMusician({ r: 9.6, a: 40, type: 'timpani', sec: 'autres' });
  addProp('bassdrum', 10.2, 62); addMusician({ r: 9.7, a: 58, type: 'cymbals', sec: 'autres' });
}
function finishOrchestra() {
  scene.add(build(standBuckets.stand));
  scene.add(build(standBuckets.lamp, { cast: false, receive: false }));
  // partitions : clé de sol / clé de fa, éclairées par la lampe du pupitre (émissif cuit + lumière réelle)
  for (const kind of ['treble', 'bass']) {
    const list = sheetMats[kind]; if (!list.length) continue;
    const t = PIECE.score ? scoreSpread(0) : sheetTexture(kind, kind === 'bass' ? 'Violoncello' : 'Violino I');
    const mat = new THREE.MeshStandardMaterial({ map: t.map, emissive: 0xffe2b0, emissiveMap: t.emissiveMap, emissiveIntensity: .55, roughness: .85, metalness: 0, envMapIntensity: .2 });
    const sheets = new THREE.InstancedMesh(new THREE.PlaneGeometry(.37, .231), mat, list.length);
    list.forEach((mx, i) => sheets.setMatrixAt(i, mx)); sheets.receiveShadow = true; scene.add(sheets);
  }
  // halos des lampes de pupitre
  const lampGlow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), color: new THREE.Color(1, .82, .55), transparent: true, opacity: .1, depthWrite: false, blending: THREE.AdditiveBlending }), sheetMats.treble.length + sheetMats.bass.length);
  lampGlow.userData.noAO = true;
  [...sheetMats.treble, ...sheetMats.bass].forEach((mx, i) => lampGlow.setMatrixAt(i, mx.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, .02, .01), new THREE.Quaternion(), new THREE.Vector3(.42, .26, 1)))));
  scene.add(lampGlow);
}

/* ---------- CHEF D'ORCHESTRE ---------- */
export function buildConductor() {
  const g = new THREE.Group(); g.position.set(C.x, 0, C.z); scene.add(g);
  const pod = build([P(G.box, 0x2a1006, [0, .16, 0], [0, 0, 0], [1.5, .32, 1.3], 'wood'), P(G.box, 0x7a1018, [0, .335, 0], [0, 0, 0], [1.38, .03, 1.18], 'velvet'), P(new THREE.TorusGeometry(.62, .022, 8, 40, Math.PI), 0xffffff, [0, 1.25, .1], [-Math.PI / 2, 0, 0], [1, 1, 1], 'goldPlain'),
    ...[-.62, .62].map(x => P(G.cyl, 0xffffff, [x, .79, .1], [0, 0, 0], [.02, .92, .02], 'goldPlain'))]);
  g.add(pod);
  const st = build([P(G.cyl, 0x1a0a04, [0, .55, 0], [0, 0, 0], [.025, 1.1, .025], 'wood'), P(G.box, 0x2a1006, [0, 1.18, 0], [-.55, 0, 0], [.8, .5, .03], 'wood')]); st.position.set(0, .32, -.75); g.add(st);
  const t = PIECE.score ? scoreSpread(0) : sheetTexture('treble', 'Partition du chef');
  const score = new THREE.Mesh(new THREE.PlaneGeometry(.74, .44), new THREE.MeshStandardMaterial({ map: t.map, emissive: 0xffe2b0, emissiveMap: t.emissiveMap, emissiveIntensity: .06, roughness: .9, color: 0x8c8478 }));
  score.position.set(0, 1.515, -.728); score.rotation.set(-.55, 0, 0); g.add(score);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.4, .03, .04), M.lamp); lamp.position.set(0, 1.74, -.62); g.add(lamp);
  const body = new THREE.Group(); body.position.y = .32; body.rotation.y = Math.PI; g.add(body);
  body.add(build(lowerParts(true, .95, false, 0x0e0e14)));
  const torso = new THREE.Group(); torso.position.y = .95; body.add(torso);
  torso.add(meshOf(torsoGeo({ female: false, dress: 0x0e0e14, skin: 0xe2b08a, standing: true })));
  const head = new THREE.Group(); head.position.y = .62; torso.add(head);
  head.add(meshOf(headGeo({ skin: 0xe2b08a, hair: 0xc8c4bc, style: 'wavy', glasses: 0, iris: 0x3e6a8a, beard: false })));
  const arm = (s, curl) => { const sh = new THREE.Group(); sh.position.set(.2 * s, .5, 0); torso.add(sh); sh.add(meshOf(upperGeo(0x0e0e14, 'cloth'))); const el = new THREE.Group(); el.position.y = -.29; sh.add(el); el.add(meshOf(foreGeo(0x0e0e14, 'cloth', 0xf6f6f2, false))); const wr = new THREE.Group(); wr.position.y = -.255; el.add(wr); wr.add(meshOf(handGeo(0xe2b08a, curl, s))); return { sh, el, wr }; };
  const L = arm(1, .3), R = arm(-1, 1);
  const baton = new THREE.Mesh(new THREE.CylinderGeometry(.003, .008, .42, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35, emissive: 0xffffff, emissiveIntensity: .8 }));
  baton.position.set(0, -.08, .2); baton.rotation.x = 1.25; R.wr.add(baton);
  const grip = build([P(G.sph, 0x3a1a0a, [0, 0, 0], [0, 0, 0], [.014, .014, .014], 'wood')]); grip.position.set(0, -.07, .02); R.wr.add(grip);
  const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  tip.scale.set(.35, .35, 1); tip.position.set(0, -.16, .4); R.wr.add(tip);
  // traînée lumineuse 3D de la baguette
  const TN = 28, tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TN * 2 * 3), 3));
  tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TN * 2 * 3), 3));
  const idx = []; for (let i = 0; i < TN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } tg.setIndex(idx);
  const trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  trail.frustumCulled = false; trail.userData.noAO = true; scene.add(trail);
  baton.userData.keep = true; grip.userData.keep = true;
  conductor = { g, body, torso, head, L, R, tip, trail, pts: [], TN, score, page: 0, tm: torso.children[0], extra: {}, type: 'conductor' };
  if (AV.ready) { attachAvatar(conductor, { female: false, standing: true, hip: .95, key: AV.templates.some(t => t.key === 'm3') ? 'm3' : undefined }); body.children[0].visible = false; }
}

/* ---------- ANIMATION ---------- */
function setArm(arm, p, dx = 0, dz = 0, de = 0, dy = 0) { arm.sh.rotation.set(p[0] + dx, p[1] + dy, p[2] + dz); arm.el.rotation.set(p[3] + de, 0, 0); }
const _cd = new THREE.Vector3(), _seg = new THREE.Vector3(), _side = new THREE.Vector3();
export function animateOrchestra(dt, now, camera) {
  const playing = S.phase === 'playing' || S.phase === 'fermata';
  const clk = playing ? S.musicClock : S.idleClock;
  const bars = musicBars(clk), M3 = A.meta && A.meta.meter ? A.meta.meter : 3;
  const fin = S.phase === 'finished' ? clamp((now - S.finishT) / 1.2, 0, 1) : 0;
  for (const m of musicians) {
    const sec = m.sec, band = sec === 'autres' ? (S.bands.violoncelles + S.bands.cuivres) * .5 : S.bands[sec] ?? .5;
    const sel = S.section === 'tutti' || S.section === sec;
    const silent = S.section !== 'tutti' && !sel && (A.isStems || sec === 'autres');
    const target = playing && !silent ? (.25 + .75 * band) * (sel ? 1 : .5) * (.55 + .45 * dbToGain(S.db) / dbToGain(3)) : .05;
    m.energy += (target - m.energy) * clamp(dt * 4, 0, 1);
    const e = m.energy, b = bars + m.phase, ph = b - Math.floor(b);
    // balancement de valse + respiration
    const sway = Math.sin(b * Math.PI) * .05 * e + Math.sin(now * .7 + m.seed) * .01;
    m.torso.rotation.set(-.05 * e * Math.max(0, Math.cos(ph * Math.PI * 2)) - fin * .5, 0, sway);
    let breath = .5 + .5 * Math.sin(now * 1.4 + m.seed);
    if (m.wind) { const c4 = ((bars / 4) % 1 + 1) % 1; breath = smooth01(.8, .97, c4) * (1 - smooth01(.97, 1, c4)) + breath * .2; m.torso.rotation.x -= breath * .06; }
    m.tm.scale.set(1 + breath * .015, 1 + breath * .01, 1 + breath * (m.wind ? .055 : .02));
    // regard : la partition la plupart du temps, le chef de temps en temps (et sur les temps forts en solo)
    const look = smooth01(.55, .85, Math.sin(now * .21 + m.seed * 3)) + (S.flash > .6 && sel && S.section !== 'tutti' ? .6 : 0);
    const stringHead = m.type === 'violin' || m.type === 'viola';
    m.head.rotation.set(lerp(.2, -.06, clamp(look, 0, 1)) + .06 * e * Math.pow(1 - ph, 3), stringHead ? .3 : Math.sin(now * .3 + m.seed) * .06, stringHead ? .22 : 0);
    const ex = m.extra;
    if (STRINGS.includes(m.type)) {
      // un coup d'archet par mesure (tiré/poussé), strictement perpendiculaire aux cordes, au chevalet
      const k = Math.floor(b), u = b - k, dir = k % 2 ? 1 : -1;
      const pos = dir * Math.sin((u - .5) * Math.PI) * (.35 + .65 * e);
      ex.bow.position.x = ex.bowBase + pos * ex.bowRange;
      m.torso.rotation.y = pos * .05;
    } else if (m.type === 'trombone') {
      ex.slide.position.z = .22 + (Math.sin(b * Math.PI * 2 / 3) * .5 + .5) * .18 * (.3 + e);
    }
    if (m.ik) {
      m.g.updateMatrixWorld(true);
      _tv.setFromMatrixPosition(ex.aL.matrixWorld); m.torso.worldToLocal(_tv); solveArm(m.L, _tv, POLE_L);
      _tv.setFromMatrixPosition(ex.aR.matrixWorld); m.torso.worldToLocal(_tv); solveArm(m.R, _tv, POLE_R);
      if (ex.hL) orientWrist(m.L, ex.hL, .75); else m.L.wr.rotation.set(-.2, 0, .3);
      if (ex.hR) orientWrist(m.R, ex.hR, .8); else m.R.wr.rotation.set(-.15, 0, -.2);
      // main gauche : doigts qui frappent la touche + vibrato rapide sur les notes tenues
      if (m.L.fingers) {
        const q = bars * M3 + m.phase * 7, qq = q - Math.floor(q), held = qq > .35;
        m.L.fingers.rotation.x = -Math.pow(1 - qq, 3) * .35 * e - (held ? Math.sin(now * 34 + m.seed) * .045 * e : 0);
        if (held && STRINGS.includes(m.type)) m.L.wr.rotateX(Math.sin(now * 34 + m.seed) * .03 * e);
      }
      if (m.R.fingers) { const q = bars * M3, qq = q - Math.floor(q); m.R.fingers.rotation.x = -Math.pow(1 - qq, 4) * .4 * e; }
    } else {
      const P0 = POSES[m.type];
      if (m.type === 'timpani' || m.type === 'glock' || m.type === 'snare') {
        const q = bars * M3 + m.phase * 3, qq = q - Math.floor(q), left = Math.floor(q) % 2, stroke = Math.pow(1 - qq, 4) * e * 1.2;
        setArm(m.L, P0.L, left ? stroke * -.5 + .3 * e : .2 * e, 0, left ? stroke * .5 : 0);
        setArm(m.R, P0.R, !left ? stroke * -.5 + .3 * e : .2 * e, 0, !left ? stroke * .5 : 0);
        m.L.wr.rotation.x = left ? -stroke * .6 : 0; m.R.wr.rotation.x = !left ? -stroke * .6 : 0;
      } else if (m.type === 'cymbals') {
        const crash = Math.pow(1 - ((bars / 4) % 1 + 1) % 1, 6) * e;
        setArm(m.L, P0.L, -.3 * crash, -.4 * crash); setArm(m.R, P0.R, -.3 * crash, .4 * crash);
      } else if (m.type === 'harp') {
        const f = Math.sin(now * 7 + m.seed) * .12 * e;
        setArm(m.L, P0.L, f, 0, -f); setArm(m.R, P0.R, -f, 0, f);
      } else if (m.type === 'piano') {
        setArm(m.L, P0.L, 0, Math.sin(now * 3 + m.seed) * .12 * e, Math.abs(Math.sin(now * 9)) * .1 * e);
        setArm(m.R, P0.R, 0, Math.sin(now * 2.3 + m.seed) * .14 * e, Math.abs(Math.sin(now * 11)) * .1 * e);
      }
    }
  }
  glbMixers.forEach(x => x.mixer.update(dt * (playing ? S.rate : .2)));
  if (AV.ready) for (const m of musicians) { if (!m.av || !m.fb.visible) continue; m.g.updateMatrixWorld(true); driveAvatar(m, now, m.energy); }
  if (conductor) {
    const nx = (S.bx / S.w) * 2 - 1, ny = (S.by / S.h) * 2 - 1;
    setArm(conductor.R, [-1.0 + ny * .75, 0, -(.25 + nx * .55), -.55 - (1 - Math.abs(nx)) * .2]);
    conductor.R.wr.rotation.x = -.2 - ny * .25;
    const dynN = (S.db + 18) / 21, secIdx = SECTIONS.indexOf(S.section), lx = secIdx < 0 ? 0 : (secIdx - 1.5) / 1.5;
    setArm(conductor.L, [-.35 - dynN * 1.1 - (secIdx < 0 ? 0 : .35), 0, .25 - lx * .45, -.6]);
    conductor.L.wr.rotation.x = secIdx < 0 ? .3 : -.9;
    conductor.torso.rotation.y = -nx * .12 + (secIdx < 0 ? 0 : -lx * .08);
    conductor.head.rotation.y = secIdx < 0 ? -nx * .1 : -lx * .35;
    if (conductor.av && conductor.body.visible) { conductor.g.updateMatrixWorld(true); driveAvatar(conductor, now, 1); }
    conductor.tip.material.opacity = .7 + S.flash * .3;
    conductor.tip.scale.setScalar(.12 + S.flash * .18);
    // ruban lumineux : face à la caméra
    conductor.g.updateMatrixWorld(true);
    const tp = new THREE.Vector3().setFromMatrixPosition(conductor.tip.matrixWorld);
    const pts = conductor.pts; pts.unshift(tp); if (pts.length > conductor.TN) pts.pop();
    const pa = conductor.trail.geometry.attributes.position, ca = conductor.trail.geometry.attributes.color;
    for (let i = 0; i < conductor.TN; i++) {
      const p0 = pts[Math.min(i, pts.length - 1)], p1 = pts[Math.min(i + 1, pts.length - 1)];
      _seg.subVectors(p0, p1); if (_seg.lengthSq() < 1e-8) _seg.set(0, 1, 0);
      _cd.subVectors(camera.position, p0).normalize();
      _side.crossVectors(_seg, _cd).normalize().multiplyScalar(.018 * (1 - i / conductor.TN) * (1 + S.flash));
      pa.setXYZ(i * 2, p0.x + _side.x, p0.y + _side.y, p0.z + _side.z); pa.setXYZ(i * 2 + 1, p0.x - _side.x, p0.y - _side.y, p0.z - _side.z);
      const k = Math.pow(1 - i / conductor.TN, 1.6) * (1.4 + S.flash);
      ca.setXYZ(i * 2, k, k * .95, k * .8); ca.setXYZ(i * 2 + 1, k, k * .95, k * .8);
    }
    pa.needsUpdate = true; ca.needsUpdate = true;
  }
}

/* ---------- SÉLECTION AU CLIC ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
export function pickMusician(x, y, camera) {
  ndc.set(x / S.w * 2 - 1, -(y / S.h) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(musicians.map(m => m.fb), true);
  if (!hits.length) return null;
  let o = hits[0].object; while (o && !musicians.find(m => m.fb === o)) o = o.parent;
  const m = musicians.find(mm => mm.fb === o);
  return m && SECTIONS.includes(m.sec) ? m.sec : null;
}

/* ---------- MODÈLES .GLB (Mixamo / Sketchfab) ---------- */
export async function replaceSectionWithGlb(sec, url) {
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3());
    const scale = 1.35 / Math.max(size.y, 1e-3);
    musicians.filter(m => m.sec === sec).forEach(m => {
      m.fb.visible = false;
      const o = SkeletonUtils.clone(gltf.scene);
      o.scale.setScalar(scale); o.position.y = -box.min.y * scale;
      o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; if (n.material && 'envMapIntensity' in n.material) n.material.envMapIntensity = 1; } });
      m.g.add(o);
      if (gltf.animations.length) {
        const mixer = new THREE.AnimationMixer(o), act = mixer.clipAction(gltf.animations[0]);
        act.play(); act.time = Math.random() * gltf.animations[0].duration * .1; // léger déphasage
        glbMixers.push({ mixer, sec });
      }
    });
    if (lowerMeshes[sec]) lowerMeshes[sec].visible = false;
    toast(`Modèle chargé pour le pupitre : ${SEC_NAME[sec]}.`);
  } catch (err) { console.warn(err); toast('Ce fichier .glb n’a pas pu être chargé.'); }
}

/* ---------- Vraie partition sur les pupitres (morceaux avec partition) ---------- */
const pageImgs = [];
function loadPage(i) {
  if (!pageImgs[i]) { const im = new Image(); im.src = asset(PIECE.score.pages[i]); pageImgs[i] = im; }
  return pageImgs[i];
}
// Double page (page i à gauche, i+1 à droite) sur papier ivoire, dessinée quand les images arrivent
export function scoreSpread(i) {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 990;
  const g = c.getContext('2d');
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const em = new THREE.CanvasTexture(c); em.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    g.fillStyle = '#f6efdc'; g.fillRect(0, 0, 1400, 990);
    [i, i + 1].forEach((k, j) => { const im = PIECE.score.pages[k] && loadPage(k); if (im && im.complete && im.naturalWidth) { g.globalCompositeOperation = 'multiply'; g.drawImage(im, j * 700 + 10, 0, 680, 990); g.globalCompositeOperation = 'source-over'; } });
    const fold = g.createLinearGradient(640, 0, 760, 0); fold.addColorStop(0, 'rgba(0,0,0,0)'); fold.addColorStop(.5, 'rgba(110,70,20,.25)'); fold.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fold; g.fillRect(640, 0, 120, 990);
    map.needsUpdate = true; em.needsUpdate = true;
  };
  [i, i + 1].forEach(k => { if (PIECE.score.pages[k]) loadPage(k).addEventListener('load', draw); });
  draw();
  return { map, emissiveMap: em, draw };
}
// La partition du chef tourne ses pages avec la musique
export function setConductorPage(p) {
  if (!conductor || !PIECE.score || conductor.page === p) return;
  conductor.page = p; const sp = scoreSpread(p - (p % 2));
  const m = conductor.score.material; m.map = sp.map; m.emissiveMap = sp.emissiveMap; m.needsUpdate = true;
}
