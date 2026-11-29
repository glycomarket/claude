/* =====================================================================
   INSTRUMENTS DE LUTHERIE & VENTS
   Cordes : table voûtée vernie (érable flammé + clearcoat), ouïes en « f »,
   chevalet en érable clair, touche et cordier en ébène, tendeurs dorés,
   mentonnière, volute sculptée en spirale, chevilles, 4 cordes métalliques.
   Vents : clés argentées, pistons, coulisses, pavillons en laiton.
   Repère des cordes : longueur sur +Y (volute en haut), table vers +Z.
   ===================================================================== */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { P, G, merge, lathe, tube } from './geometry.js';

const cache = {};
const V3 = (...a) => new THREE.Vector3(...a);
// Cylindre entre deux points (rayon r), géométrie unitaire partagée
export function between(a, b, r, color, mat, geo = G.cyl) {
  const A = V3(...a), B = V3(...b), d = B.clone().sub(A), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize());
  return { geo, color, mat, m: new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, V3(r, L, r)) };
}
// Tube à rayon variable (volute, coulisses) : rayon(t) appliqué anneau par anneau
function taperTube(points, r0, r1, seg = 64, rs = 10) {
  const curve = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(curve, seg, 1, rs, false), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), r = r0 + (r1 - r0) * (i / seg);
    for (let j = 0; j <= rs; j++) { const k = i * (rs + 1) + j; p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r); }
  }
  g.computeVertexNormals(); return g;
}

/* ---------- Famille du violon ---------- */
function outline(L) {
  const pts = [], N = 72;
  for (let i = 0; i <= N; i++) {
    const t = -1 + 2 * i / N;
    // bords inférieur/supérieur, échancrures en C
    const w = Math.sqrt(Math.max(0, 1 - t * t)) * (1 - .32 * Math.exp(-(((t - .06) / .17) ** 2))) * (t > .06 ? .83 : 1);
    pts.push([.31 * L * w, t * .5 * L]);
  }
  return pts;
}
export function stringBody(L, depth, tint, opts = {}) {
  const sh = new THREE.Shape(), pts = outline(L);
  pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  for (let i = pts.length - 1; i >= 0; i--) sh.lineTo(-pts[i][0], pts[i][1]);
  const bev = depth * .16;
  let body = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: .012 * L, bevelSegments: 3, curveSegments: 6, steps: 1 });
  body.translate(0, 0, -depth / 2);
  body.deleteAttribute('normal'); body.deleteAttribute('uv'); body = mergeVertices(body, 1e-6);
  // voûte de la table et du fond
  const archH = depth * .55, halfW = .31 * L, halfL = .5 * L;
  const arch = (x, y) => archH * Math.max(0, 1 - (x / halfW) ** 2) ** 1.4 * Math.max(0, 1 - (y / halfL) ** 2) ** .8;
  const p = body.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z > depth * .3) p.setZ(i, z + arch(x, y)); else if (z < -depth * .3) p.setZ(i, z - arch(x, y) * .7);
    uv[i * 2] = x / (.62 * L) + .5; uv[i * 2 + 1] = y / L + .5;
  }
  body.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); body.computeVertexNormals();
  const top = depth / 2 + bev, zTop = (x, y) => top + arch(x, y);
  const parts = [{ geo: body, color: tint, mat: 'varnish', m: new THREE.Matrix4() }];
  const dark = 0x120804;
  // ouïes en « f » : fente en S + deux yeux
  const fy = -.03 * L;
  for (const s of [-1, 1]) {
    const f = [[.1, .13], [.122, .08], [.112, .02], [.098, -.04], [.108, -.1], [.128, -.13]].map(([x, y]) => [s * x * L, fy + y * L]);
    const pts3 = f.map(([x, y]) => V3(x, y, zTop(x, y) - .0035 * L));
    parts.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 24, .0075 * L, 6), color: dark, mat: 'plain', m: new THREE.Matrix4() });
    [f[0], f[f.length - 1]].forEach(([x, y]) => parts.push(P(G.sphLo, dark, [x, y, zTop(x, y) - .002 * L], [0, 0, 0], [.014 * L, .014 * L, .006 * L], 'plain')));
    // nicks du chevalet
    parts.push(P(G.box, dark, [s * .102 * L, fy, zTop(s * .102 * L, fy)], [0, 0, 0], [.012 * L, .003 * L, .003 * L], 'plain'));
  }
  // filet (purfling) : ligne sombre à l'intérieur du bord de la table
  const purf = pts.filter((_, i) => i % 3 === 0).map(([x, y]) => V3(x * .955, y * .97, zTop(x * .955, y * .97) - .0006 * L));
  const purfAll = [...purf, ...purf.slice().reverse().map(v => V3(-v.x, v.y, v.z))];
  parts.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(purfAll, true), 160, .0024 * L, 4, true), color: 0x1a0c04, mat: 'plain', m: new THREE.Matrix4() });

  // chevalet en érable clair (forme découpée, cœur et pieds)
  const bh = .095 * L, bw = .125 * L, bt = .011 * L, bz = zTop(0, fy);
  const bs = new THREE.Shape();
  bs.moveTo(-bw / 2, 0); bs.lineTo(-bw * .33, 0); bs.quadraticCurveTo(-bw * .2, bh * .22, -bw * .12, 0); bs.lineTo(bw * .12, 0); bs.quadraticCurveTo(bw * .2, bh * .22, bw * .33, 0); bs.lineTo(bw / 2, 0);
  bs.quadraticCurveTo(bw * .42, bh * .45, bw * .44, bh * .62); bs.quadraticCurveTo(bw * .32, bh * .72, bw * .4, bh * .86);
  bs.quadraticCurveTo(0, bh * 1.08, -bw * .4, bh * .86); bs.quadraticCurveTo(-bw * .32, bh * .72, -bw * .44, bh * .62); bs.quadraticCurveTo(-bw * .42, bh * .45, -bw / 2, 0);
  const heart = new THREE.Path(); heart.moveTo(0, bh * .38); heart.quadraticCurveTo(bw * .12, bh * .5, 0, bh * .6); heart.quadraticCurveTo(-bw * .12, bh * .5, 0, bh * .38); bs.holes.push(heart);
  const bridge = new THREE.ExtrudeGeometry(bs, { depth: bt, bevelEnabled: false, curveSegments: 6 });
  bridge.translate(0, 0, -bt / 2); bridge.rotateX(Math.PI / 2);
  parts.push({ geo: bridge, color: 0xe9cf9c, mat: 'maple', m: new THREE.Matrix4().makeTranslation(0, fy, bz - .002 * L) });
  const bridgeTop = bz + bh * 1.0;
  // manche, touche, cheviller, volute
  const nutY = .9 * L, fbEnd = .17 * L, nutZ = top + .03 * L;
  const fbLow = bridgeTop - .03 * L, fbRise = nutZ + .012 * L;
  const fbLen = nutY - fbEnd, fbAng = Math.atan2(fbRise - fbLow, fbLen);
  parts.push(P(G.box, 0x0b0b0d, [0, (nutY + fbEnd) / 2, (fbLow + fbRise) / 2 - .008 * L], [-fbAng, 0, 0], [.075 * L, fbLen, .016 * L], 'ebony'));
  parts.push(P(G.box, tint, [0, (.5 * L + nutY) / 2, nutZ - .028 * L], [0, 0, 0], [.06 * L, nutY - .5 * L, .05 * L], 'varnish'));
  parts.push(P(G.sph, tint, [0, .5 * L, top - .005 * L], [0, 0, 0], [.05 * L, .04 * L, .035 * L], 'varnish'));
  parts.push(P(G.box, 0xefe6d0, [0, nutY, nutZ + .006 * L], [0, 0, 0], [.075 * L, .006 * L, .012 * L], 'maple')); // sillet
  const pbY0 = nutY + .005 * L, pbY1 = nutY + .2 * L;
  for (const s of [-1, 1]) parts.push(P(G.box, tint, [s * .027 * L, (pbY0 + pbY1) / 2, nutZ - .028 * L], [0, 0, 0], [.012 * L, pbY1 - pbY0, .06 * L], 'varnish'));
  parts.push(P(G.box, 0x1a0c06, [0, (pbY0 + pbY1) / 2, nutZ - .03 * L], [0, 0, 0], [.042 * L, pbY1 - pbY0, .05 * L], 'plain'));
  // volute : spirale effilée, deux turbans
  const sc = V3(0, pbY1 + .04 * L, nutZ - .03 * L), spiral = [];
  for (let i = 0; i <= 40; i++) { const th = -Math.PI / 2 + i / 40 * Math.PI * 3.6, r = .052 * L * Math.exp(-i / 40 * 1.5); spiral.push(V3(0, sc.y + r * Math.sin(th) * -1, sc.z + r * Math.cos(th))); }
  const scroll = taperTube(spiral, .028 * L, .009 * L, 80, 10); scroll.scale(1.35, 1, 1);
  parts.push({ geo: scroll, color: tint, mat: 'varnish', m: new THREE.Matrix4() });
  // chevilles en ébène
  for (let i = 0; i < 4; i++) {
    const y = pbY0 + (.03 + i * .045) * L, s = i % 2 ? 1 : -1;
    parts.push(between([-s * .03 * L, y, nutZ - .03 * L], [s * .08 * L, y, nutZ - .03 * L], .007 * L, 0x0b0b0d, 'ebony'));
    parts.push(P(G.sph, 0x0b0b0d, [s * .088 * L, y, nutZ - .03 * L], [0, 0, 0], [.012 * L, .022 * L, .026 * L], 'ebony'));
  }
  // cordier en ébène + tendeurs dorés
  const tpTop = -.17 * L, tpBot = -.47 * L, tz = zTop(0, -.3 * L) + .018 * L;
  const ts = new THREE.Shape(); ts.moveTo(-.055 * L, 0); ts.lineTo(.055 * L, 0); ts.quadraticCurveTo(.03 * L, -(tpTop - tpBot) * .7, .02 * L, -(tpTop - tpBot)); ts.lineTo(-.02 * L, -(tpTop - tpBot)); ts.quadraticCurveTo(-.03 * L, -(tpTop - tpBot) * .7, -.055 * L, 0);
  const tail = new THREE.ExtrudeGeometry(ts, { depth: .012 * L, bevelEnabled: true, bevelThickness: .004 * L, bevelSize: .004 * L, bevelSegments: 2 });
  parts.push({ geo: tail, color: 0x0b0b0d, mat: 'ebony', m: new THREE.Matrix4().makeTranslation(0, tpTop, tz - .006 * L) });
  const sx = i => (-1.5 + i) * .026 * L, sxNut = i => (-1.5 + i) * .014 * L, bX = i => (-1.5 + i) * .03 * L;
  for (let i = 0; i < 4; i++) {
    parts.push(P(G.cyl, 0xffffff, [sx(i) * .9, tpTop - .02 * L, tz + .016 * L], [0, 0, 0], [.006 * L, .02 * L, .006 * L], 'goldPlain'));
    parts.push(P(G.sph, 0xffffff, [sx(i) * .9, tpTop - .035 * L, tz + .02 * L], [0, 0, 0], [.007 * L, .007 * L, .007 * L], 'goldPlain'));
  }
  parts.push(P(G.sph, 0x0b0b0d, [0, -.5 * L, 0], [0, 0, 0], [.018 * L, .018 * L, .018 * L], 'ebony')); // bouton
  // cordes métalliques : cordier → chevalet → sillet → cheviller
  const sr = Math.max(.0011, .0028 * L * (opts.thick || 1));
  for (let i = 0; i < 4; i++) {
    const A = [sx(i) * .9, tpTop - .01 * L, tz + .014 * L], B = [bX(i), fy, bridgeTop - Math.abs(-1.5 + i) * .006 * L], C = [sxNut(i), nutY, nutZ + .012 * L], D = [0, nutY + .06 * L, nutZ - .01 * L];
    parts.push(between(A, B, sr * (1 + (3 - i) * .12), 0xffffff, 'string'), between(B, C, sr * (1 + (3 - i) * .12), 0xffffff, 'string'), between(C, D, sr, 0xffffff, 'string'));
  }
  // mentonnière (violon & alto)
  if (opts.chinrest) parts.push(P(G.sph, 0x0b0b0d, [-.15 * L, -.4 * L, zTop(-.15 * L, -.4 * L) + .014 * L], [0, 0, .5], [.1 * L, .07 * L, .02 * L], 'ebony'));
  // pique (violoncelle, contrebasse)
  if (opts.endpin) parts.push(between([0, -.5 * L, 0], [0, -.5 * L - opts.endpin, 0], .006, 0xffffff, 'silver'), P(G.cyl, 0x0b0b0d, [0, -.5 * L - .012, 0], [0, 0, 0], [.014, .03, .014], 'ebony'));
  const bowY = (fy + fbEnd) / 2 - .015 * L, stringZ = y => bridgeTop + (y - fy) / (nutY - fy) * (nutZ + .012 * L - bridgeTop);
  return { parts, meta: { L, top, bridgeTop, bridgeY: fy, nutY, nutZ, bowY, bowZ: stringZ(bowY), neckZ: nutZ + .012 * L } };
}

// Archet : baguette en pernambouc cambrée, hausse en ébène et nacre, crin blanc, tête ivoire
function bowParts(len) {
  const h = len / 2, parts = [];
  const stick = []; for (let i = 0; i <= 12; i++) { const t = i / 12; stick.push(V3(-h + t * len, .004 + Math.sin(t * Math.PI) * -.006 + t * .004, 0)); }
  const st = taperTube(stick, .0042, .0028, 40, 8);
  parts.push({ geo: st, color: 0x4a1e0a, mat: 'wood', m: new THREE.Matrix4() });
  parts.push(P(G.box, 0xf6efe0, [.01, -.016, 0], [0, 0, 0], [len * .93, .0016, .011], 'bowhair'));
  parts.push(P(G.box, 0x0b0b0d, [-h + .035, -.008, 0], [0, 0, 0], [.045, .02, .014], 'ebony'));
  parts.push(P(G.cyl, 0xffffff, [-h + .058, -.012, 0], [0, 0, Math.PI / 2], [.006, .004, .006], 'silver'));
  parts.push(P(G.sph, 0xf5f0ff, [-h + .035, -.008, .0072], [0, 0, 0], [.004, .004, .0012], 'eye'));
  parts.push(P(G.cyl, 0xffffff, [-h - .006, .004, 0], [0, 0, Math.PI / 2], [.0055, .014, .0055], 'silver'));
  parts.push(P(G.box, 0xf3ead6, [h - .006, -.005, 0], [0, 0, .5], [.014, .024, .009], 'maple'));
  return parts;
}

/* ---------- Bois & cuivres ---------- */
const AXIS_Z = new THREE.Matrix4().makeBasis(V3(-1, 0, 0), V3(0, 0, 1), V3(0, 1, 0));
function bellPts(len, r0, r1, n = 18) { const a = []; for (let i = 0; i <= n; i++) { const t = i / n; a.push([r0 + (r1 - r0) * Math.pow(t, 4.2), t * len]); } a.push([r1 * 1.03, len], [r1 * .97, len - .004]); return a; }
const keyRow = (n, x0, dx, y, z, r, mat = 'silver', axis = 'x') => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = x0 + i * dx, pos = axis === 'x' ? [t, y, z] : [y, t, z];
    out.push(P(G.cyl, 0xffffff, pos, axis === 'x' ? [0, 0, 0] : [Math.PI / 2, 0, 0], [r, .004, r], mat));
    out.push(P(new THREE.TorusGeometry(1, .18, 5, 14), 0xffffff, axis === 'x' ? [t, y + .003, z] : [y, t, z + .003], axis === 'x' ? [Math.PI / 2, 0, 0] : [0, 0, 0], [r * 1.05, r * 1.05, r * 1.05], mat));
  }
  return out;
};

export function instrumentGeo(type) {
  if (cache[type]) return cache[type];
  let g = null;
  const mk = (parts, pre, meta = {}) => ({ geo: merge(parts, pre), meta });
  if (type === 'violin' || type === 'viola') {
    const L = type === 'violin' ? .36 : .41, b = stringBody(L, type === 'violin' ? .032 : .036, type === 'violin' ? 0xd07a3a : 0xb8642c, { chinrest: true });
    g = mk(b.parts, AXIS_Z, b.meta);
  }
  if (type === 'cello') { const b = stringBody(.76, .1, 0xc06a30, { endpin: .32, thick: .7 }); g = mk(b.parts, null, b.meta); }
  if (type === 'bass') { const b = stringBody(1.12, .16, 0x8a4418, { endpin: .2, thick: .6 }); g = mk(b.parts, null, b.meta); }
  if (type === 'bow') g = mk(bowParts(.7));
  if (type === 'bowBig') g = mk(bowParts(.64));
  if (type === 'flute') {
    const p = [P(G.cyl, 0xffffff, [-.3, 0, 0], [0, 0, Math.PI / 2], [.0095, .64, .0095], 'silver'),
      P(G.cyl, 0xffffff, [.025, 0, 0], [0, 0, Math.PI / 2], [.011, .012, .011], 'silver'),
      P(G.box, 0xffffff, [-.035, .009, .002], [0, 0, 0], [.03, .002, .016], 'silver'),
      P(G.sph, 0x111111, [-.035, .0105, .003], [0, 0, 0], [.004, .001, .003], 'plain')];
    p.push(...keyRow(8, -.13, -.045, .009, 0, .0072));
    p.push(...keyRow(4, -.52, -.03, .008, .003, .006));
    p.push(P(G.cyl, 0xffffff, [-.33, .006, -.011], [0, 0, Math.PI / 2], [.0018, .42, .0018], 'silver'));
    g = mk(p);
  }
  if (type === 'oboe' || type === 'clarinet') {
    const ob = type === 'oboe', p = [];
    if (ob) p.push(P(lathe(bellPts(.6, .009, .026), 18), 0x1a1214, [0, 0, 0], [Math.PI, 0, 0], [1, 1, 1], 'ebony'), P(G.cyl, 0xd8b88a, [0, .03, 0], [0, 0, 0], [.003, .05, .0015], 'maple'), P(G.cyl, 0x8a3a20, [0, .005, 0], [0, 0, 0], [.004, .012, .004], 'plain'));
    else p.push(P(lathe([[.0125, 0], [.0125, .52], [.016, .56], [.028, .63], [.04, .68], [.037, .68]], 20), 0x141012, [0, 0, 0], [Math.PI, 0, 0], [1, 1, 1], 'ebony'),
      P(G.cylT, 0x0b0b0b, [0, .035, 0], [0, 0, 0], [.012, .07, .009], 'ebony'), P(G.cyl, 0xffffff, [0, .02, 0], [0, 0, 0], [.0135, .012, .0135], 'silver'),
      P(G.cyl, 0x141012, [0, -.03, 0], [0, 0, 0], [.016, .06, .016], 'ebony'));
    [-.06, -.27, -.5].forEach(y => p.push(P(G.cyl, 0xffffff, [0, y, 0], [0, 0, 0], [ob ? .013 : .0155, .008, ob ? .013 : .0155], 'silver')));
    p.push(...keyRow(7, -.1, -.06, 0, ob ? .011 : .0135, .0055, 'silver', 'y'));
    p.push(between([.006, -.08, .016], [.006, -.48, .016], .0015, 0xffffff, 'silver'));
    for (let i = 0; i < 4; i++) p.push(P(G.box, 0xffffff, [-.007, -.15 - i * .07, .015], [0, 0, .3], [.004, .022, .003], 'silver'));
    g = mk(p);
  }
  if (type === 'bassoon') {
    g = mk([P(G.cyl, 0x8a3a18, [0, 0, 0], [0, 0, 0], [.03, 1.25, .03], 'wood'), P(G.cyl, 0x8a3a18, [.065, -.35, 0], [0, 0, 0], [.028, .55, .028], 'wood'),
      P(G.box, 0x8a3a18, [.032, -.62, 0], [0, 0, 0], [.1, .08, .05], 'wood'), P(G.cylT, 0xead9b0, [0, .64, 0], [0, 0, 0], [.036, .04, .036], 'maple'),
      ...[-.5, -.1, .3].map(y => P(G.cyl, 0xffffff, [0, y, 0], [0, 0, 0], [.032, .01, .032], 'silver')),
      P(tube([[.065, -.08, 0], [.07, .02, .03], [.02, .1, .1], [-.06, .1, .14]], .004, 20, 6), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'silver'),
      ...keyRow(6, -.15, -.07, 0, .03, .006, 'silver', 'y'), between([-.02, .25, .02], [-.06, .02, .07], .003, 0xffffff, 'silver')]);
  }
  if (type === 'trumpet') {
    const p = [P(lathe(bellPts(.46, .0065, .062), 24), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'brass'),
      P(G.cyl, 0xffffff, [0, .04, -.07], [0, 0, 0], [.0065, .44, .0065], 'brass'),
      P(new THREE.TorusGeometry(.035, .0065, 8, 18, Math.PI), 0xffffff, [0, -.18, -.035], [0, Math.PI / 2, Math.PI], [1, 1, 1], 'brass'),
      P(new THREE.TorusGeometry(.035, .0065, 8, 18, Math.PI), 0xffffff, [0, .26, -.035], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'),
      P(G.cylT, 0xffffff, [0, -.215, -.07], [Math.PI, 0, 0], [.009, .04, .009], 'silver')];
    for (let i = 0; i < 3; i++) {
      const y = .16 + i * .028;
      p.push(P(G.cyl, 0xffffff, [0, y, -.035], [Math.PI / 2, 0, 0], [.0115, .09, .0115], 'brass'));
      p.push(P(G.cyl, 0xffffff, [0, y, .018], [Math.PI / 2, 0, 0], [.003, .025, .003], 'silver'));
      p.push(P(G.cyl, 0xf6f2ff, [0, y, .032], [Math.PI / 2, 0, 0], [.008, .004, .008], 'eye'));
      p.push(P(new THREE.TorusGeometry(.02, .004, 6, 14, Math.PI), 0xffffff, [0, y, -.09], [0, 0, Math.PI / 2], [1, 1, 1], 'brass'));
    }
    g = mk(p, AXIS_Z);
  }
  if (type === 'trombone') g = mk([P(lathe(bellPts(.55, .009, .1), 24), 0xffffff, [.07, -.05, 0], [0, 0, 0], [1, 1, 1], 'brass'), P(G.cyl, 0xffffff, [0, -.15, 0], [0, 0, 0], [.008, .65, .008], 'brass'),
    P(new THREE.TorusGeometry(.035, .008, 8, 14, Math.PI), 0xffffff, [.035, -.47, 0], [0, 0, Math.PI], [1, 1, 1], 'brass'), P(G.cylT, 0xffffff, [0, .18, 0], [0, 0, 0], [.01, .04, .01], 'silver'),
    between([0, .05, 0], [.07, .05, 0], .004, 0xffffff, 'brass')], AXIS_Z);
  if (type === 'slide') g = mk([P(G.cyl, 0xffffff, [-.035, .35, 0], [0, 0, 0], [.0095, .7, .0095], 'silver'), P(G.cyl, 0xffffff, [.035, .35, 0], [0, 0, 0], [.0095, .7, .0095], 'silver'), P(new THREE.TorusGeometry(.035, .0095, 8, 14, Math.PI), 0xffffff, [0, .7, 0], [0, 0, 0], [1, 1, 1], 'brass'), between([-.035, .4, 0], [.035, .4, 0], .003, 0xffffff, 'brass')], AXIS_Z);
  if (type === 'horn') g = mk([P(new THREE.TorusGeometry(.14, .015, 10, 36), 0xffffff, [0, 0, 0], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'), P(new THREE.TorusGeometry(.105, .011, 8, 30), 0xffffff, [0, 0, 0], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'), P(new THREE.TorusGeometry(.075, .009, 8, 24), 0xffffff, [0, .01, 0], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'),
    P(lathe(bellPts(.34, .018, .15), 26), 0xffffff, [0, -.08, -.12], [-2.2, 0, 0], [1, 1, 1], 'brass'),
    ...[0, 1, 2].map(i => P(G.cyl, 0xffffff, [0, .09 - i * .032, .1], [0, 0, Math.PI / 2], [.014, .03, .014], 'brass')), ...[0, 1, 2].map(i => P(G.box, 0xffffff, [.022, .09 - i * .032, .118], [0, 0, 0], [.006, .012, .03], 'silver'))]);
  if (type === 'tuba') g = mk([P(lathe([[.06, 0], [.12, .1], [.13, .4], [.11, .62], [.16, .78], [.26, .9], [.27, .905], [.25, .9]], 28), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'brass'), P(new THREE.TorusGeometry(.14, .025, 10, 26), 0xffffff, [0, .35, .08], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'),
    ...[0, 1, 2, 3].map(i => P(G.cyl, 0xffffff, [-.04 + i * .03, .42, .16], [0, 0, 0], [.014, .12, .014], 'brass')), ...[0, 1, 2, 3].map(i => P(G.cyl, 0xf6f2ff, [-.04 + i * .03, .49, .16], [0, 0, 0], [.011, .006, .011], 'eye'))]);
  if (type === 'euphonium') g = mk([P(lathe([[.04, 0], [.08, .08], [.085, .3], [.07, .44], [.11, .56], [.17, .64], [.18, .645], [.165, .64]], 26), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'brass'), P(new THREE.TorusGeometry(.09, .02, 10, 24), 0xffffff, [0, .24, .06], [0, Math.PI / 2, 0], [1, 1, 1], 'brass'),
    ...[0, 1, 2, 3].map(i => P(G.cyl, 0xffffff, [-.03 + i * .022, .29, .11], [0, 0, 0], [.01, .08, .01], 'brass')), ...[0, 1, 2, 3].map(i => P(G.cyl, 0xf6f2ff, [-.03 + i * .022, .335, .11], [0, 0, 0], [.008, .005, .008], 'eye')), P(G.cylT, 0xffffff, [-.05, .5, .1], [.6, 0, 0], [.008, .05, .008], 'silver')]);
  if (type === 'mallet') g = mk([P(G.cyl, 0xd8c8a8, [0, -.18, 0], [0, 0, 0], [.006, .36, .006], 'maple'), P(G.sph, 0xf0ece0, [0, -.37, 0], [0, 0, 0], [.03, .03, .03], 'plain')]);
  if (type === 'cymbal') g = mk([P(lathe([[0, .02], [.05, .02], [.07, 0], [.24, -.03], [.24, -.035], [0, -.01]], 32), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'goldPlain')]);
  return (cache[type] = g);
}
