/* =====================================================================
   LA SALLE DORÉE (type Musikverein) DÉCORÉE POUR NOËL
   Parquet verni (normal + roughness maps), gradins, mur à panneaux en relief,
   colonnes et balcon à la feuille d'or, plafond à caissons, grand orgue,
   lustres de cristal, fauteuils de velours avec public, sapins multicouches,
   boules réfléchissantes, guirlandes lumineuses, cadeaux.
   ===================================================================== */
import * as THREE from 'three';
import { isMobile, srnd, spick, rnd } from './core.js';
import { P, G, merge, build, ringSector, tube } from './geometry.js';
import { M, repeated } from './materials.js';
import { canvasTex, heightToNormal, glowTex } from './textures.js';
import { C, arcPos } from './musicians.js';

export const FX = { twinkle: null, snow: null, treeLights: [] };
const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), V = (...a) => new THREE.Vector3(...a);
const sprite = (color, size, pos, op = .85) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op })); s.scale.set(size, size, 1); s.position.copy(pos); return s; };

export function buildHall(scene) {
  const d = Math.PI / 180, R = 12.8;
  // --- Estrade en parquet verni ---
  const stageMat = repeated(M.parquet, .22, .22);
  const sh = new THREE.Shape();
  sh.moveTo(-R * Math.sin(100 * d), -4.2);
  for (let a = -100; a <= 100; a += 2) sh.lineTo(R * Math.sin(a * d), R * Math.cos(a * d));
  sh.lineTo(R * Math.sin(100 * d), -4.2); sh.lineTo(-R * Math.sin(100 * d), -4.2);
  const stageGeo = new THREE.ExtrudeGeometry(sh, { depth: .7, bevelEnabled: false }); stageGeo.rotateX(-Math.PI / 2);
  const stage = new THREE.Mesh(stageGeo, stageMat); stage.position.set(C.x, -.7, C.z); stage.receiveShadow = true; scene.add(stage);
  // Bord de scène doré + rampe lumineuse
  scene.add(build([P(G.box, 0xffffff, [C.x, -.02, C.z + 4.2], [0, 0, 0], [2 * R * Math.sin(100 * d), .12, .12], 'goldPlain'), P(G.box, 0x2a1006, [C.x, -.38, C.z + 4.22], [0, 0, 0], [2 * R * Math.sin(100 * d), .62, .05], 'wood')]));
  const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 1.6) }), 40);
  for (let i = 0; i < 40; i++) { mm.makeTranslation(C.x - 12 + i * 24 / 39, .04, C.z + 4.27); fl.setMatrixAt(i, mm); }
  scene.add(fl);
  // Tapis bordeaux de la salle (velours)
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), repeated(M.velvet, 30, 22)); carpet.material.vertexColors = false; carpet.material.color = new THREE.Color(0x4a0c14);
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, -.7, C.z + 10); carpet.receiveShadow = true; scene.add(carpet);

  // Gradins (praticables en parquet) avec nez de marche dorés
  const riserMat = repeated(M.parquet, .22, .22); riserMat.color = new THREE.Color(0xe0c0a8);
  [[5.0, .3], [6.4, .6], [7.8, .9], [9.3, 1.2]].forEach(([r0, h]) => {
    const m = new THREE.Mesh(ringSector(r0, 12.3, -96, 96, h), riserMat); m.position.set(C.x, 0, C.z); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    const nose = build([P(new THREE.TorusGeometry(r0, .03, 8, 120, 192 * d), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'goldPlain')], { cast: false });
    nose.rotation.x = -Math.PI / 2; nose.rotation.z = -Math.PI / 2 - 96 * d; nose.position.set(C.x, h, C.z); scene.add(nose);
  });

  // Mur courbe : panneaux chauds, fenêtres en arc, pilastres (relief par normal map)
  const wallCanvas = document.createElement('canvas'); wallCanvas.width = 1024; wallCanvas.height = 512;
  const wallTex = canvasTex(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3b1a0c'); gr.addColorStop(.5, '#6a3417'); gr.addColorStop(1, '#2c1208');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const n = 8, cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * cw;
      g.fillStyle = '#c89a4a'; g.fillRect(x, 0, 18, h);
      g.fillStyle = 'rgba(255,220,150,.25)'; g.fillRect(x + 4, 0, 4, h);
      const wx = x + cw * .25, ww = cw * .5, wy = h * .1, wh = h * .38;
      g.fillStyle = '#1b0905'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
      const wg = g.createLinearGradient(0, wy, 0, wy + wh); wg.addColorStop(0, 'rgba(255,210,140,.55)'); wg.addColorStop(1, 'rgba(255,170,90,.12)');
      g.fillStyle = wg; g.beginPath(); g.moveTo(wx + 8, wy + wh - 6); g.lineTo(wx + 8, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2 - 8, Math.PI, 0); g.lineTo(wx + ww - 8, wy + wh - 6); g.fill();
      g.strokeStyle = '#d9ae5c'; g.lineWidth = 6; g.stroke();
      g.strokeStyle = 'rgba(217,174,92,.5)'; g.lineWidth = 3; g.strokeRect(x + cw * .18, h * .62, cw * .64, h * .3);
      g.strokeStyle = 'rgba(217,174,92,.35)'; g.lineWidth = 2; g.strokeRect(x + cw * .22, h * .65, cw * .56, h * .24);
    }
    g.fillStyle = '#c89a4a'; g.fillRect(0, h * .55, w, 10);
    wallCanvas.getContext('2d').drawImage(g.canvas, 0, 0, 1024, 512);
  });
  wallTex.wrapS = THREE.RepeatWrapping; wallTex.repeat.set(3, 1);
  const wallN = heightToNormal(wallCanvas, 3); wallN.wrapS = THREE.RepeatWrapping; wallN.repeat.set(3, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, normalMap: wallN, normalScale: new THREE.Vector2(.8, .8), roughness: .55, metalness: .1, side: THREE.BackSide, emissive: 0x2a1408, emissiveMap: wallTex, emissiveIntensity: .35, envMapIntensity: .8 });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 14.5, 15, 96, 1, true, Math.PI - 1.92, 3.84), wallMat);
  wall.position.set(C.x, 6.8, C.z); wall.receiveShadow = true; scene.add(wall);

  // Colonnes dorées cannelées (feuille d'or, rinceaux en relief)
  const colParts = [P(new THREE.CylinderGeometry(1, 1, 1, 24), 0xffffff, [0, 3.2, 0], [0, 0, 0], [.22, 6.4, .22], 'gold'), P(G.cylT, 0xffffff, [0, 6.55, 0], [Math.PI, 0, 0], [.42, .35, .42], 'gold'), P(G.box, 0xffffff, [0, 6.85, 0], [0, 0, 0], [.85, .2, .85], 'gold'), P(G.cylT, 0xffffff, [0, .2, 0], [0, 0, 0], [.4, .4, .4], 'gold')];
  for (let k = 0; k < 4; k++) colParts.push(P(new THREE.TorusGeometry(1, .35, 10, 24), 0xffffff, [0, 1.4 + k * 1.35, 0], [Math.PI / 2, 0, 0], [.24, .24, .3], 'gold'));
  for (let k = 0; k < 12; k++) { const t = k / 12 * Math.PI * 2; colParts.push(P(G.cyl, 0xb08a40, [Math.cos(t) * .215, 3.2, Math.sin(t) * .215], [0, 0, 0], [.018, 6.0, .018], 'gold')); }
  const colGeo = merge(colParts);
  for (let a = -96; a <= 96; a += 16) { const p = arcPos(14.05, a); const m = new THREE.Mesh(colGeo, M.gold); m.position.set(p.x, 1.2, p.z); m.castShadow = true; scene.add(m); }

  // Galerie haute (balcon) : corps, garde-corps doré, frise à la feuille d'or
  const goldBand = repeated(M.gold, 60, 1); goldBand.vertexColors = false;
  const balc = new THREE.Mesh(ringSector(12.6, 14.4, -98, 98, .35), new THREE.MeshStandardMaterial({ color: 0x4a1a10, roughness: .6 }));
  balc.position.set(C.x, 8.1, C.z); scene.add(balc);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(12.6, .07, 10, 160, 196 * d), goldBand);
  rail.rotation.x = -Math.PI / 2; rail.rotation.z = -Math.PI / 2 - 98 * d; rail.position.set(C.x, 9.15, C.z); scene.add(rail);
  const front = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 12.6, 1.05, 160, 1, true, Math.PI - 98 * d, 196 * d), goldBand);
  front.position.set(C.x, 8.6, C.z); scene.add(front);
  // public du balcon
  const person = merge([P(G.cylT, 0xffffff, [0, .32, 0], [0, 0, 0], [.2, .6, .16]), P(G.sph, 0xffffff, [0, .74, 0], [0, 0, 0], [.11, .13, .11])]);
  const audN = 2 * 46, audMat = new THREE.MeshStandardMaterial({ roughness: .75 });
  const aud = new THREE.InstancedMesh(person, audMat, audN);
  const clothes = [0x1a1a22, 0x6a1020, 0x0f3324, 0x2a2a38, 0x5a3a20, 0x111111, 0x7a6a50];
  let ai = 0;
  for (let row = 0; row < 2; row++) for (let i = 0; i < 46; i++) {
    const a = -94 + i * 188 / 45 + srnd(-.8, .8), p = arcPos(13.0 + row * .7, a);
    q.setFromAxisAngle(V(0, 1, 0), p.rot);
    mm.compose(V(p.x, 8.45 + row * .3, p.z), q, V(1, srnd(.92, 1.08), 1));
    aud.setMatrixAt(ai, mm); aud.setColorAt(ai, new THREE.Color(spick(clothes))); ai++;
  }
  scene.add(aud);
  buildParterre(scene);

  // Plafond à caissons dorés (relief)
  const ceilCanvas = document.createElement('canvas'); ceilCanvas.width = ceilCanvas.height = 1024;
  const ceilTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#4a2410'; g.fillRect(0, 0, w, h);
    const n = 6, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = i * s, y = j * s;
      g.fillStyle = '#b8873c'; g.fillRect(x, y, s, s);
      g.fillStyle = '#5c2c12'; g.fillRect(x + 12, y + 12, s - 24, s - 24);
      g.strokeStyle = '#d9ae5c'; g.lineWidth = 4; g.strokeRect(x + 20, y + 20, s - 40, s - 40);
      const rg = g.createRadialGradient(x + s / 2, y + s / 2, 4, x + s / 2, y + s / 2, s / 2.4);
      rg.addColorStop(0, '#f2d696'); rg.addColorStop(1, '#6a3618'); g.fillStyle = rg;
      g.beginPath(); g.ellipse(x + s / 2, y + s / 2, s / 3.2, s / 3.8, 0, 0, Math.PI * 2); g.fill();
    }
    ceilCanvas.getContext('2d').drawImage(g.canvas, 0, 0);
  });
  ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping; ceilTex.repeat.set(3, 3);
  const ceilN = heightToNormal(ceilCanvas, 4); ceilN.wrapS = ceilN.wrapT = THREE.RepeatWrapping; ceilN.repeat.set(3, 3);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshStandardMaterial({ map: ceilTex, normalMap: ceilN, roughness: .45, metalness: .35, emissive: 0x2a1608, emissiveMap: ceilTex, emissiveIntensity: .5 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(C.x, 14.2, C.z - 3); scene.add(ceil);

  // Grand orgue : buffet sculpté, tuyaux en étain poli
  const organ = new THREE.Group(); const op = arcPos(13.6, 0); organ.position.set(op.x, 9.2, op.z);
  organ.add(build([P(G.box, 0x3a1608, [0, 2.4, 0], [0, 0, 0], [9, 5.4, .8], 'wood'), P(G.box, 0xffffff, [0, 5.2, .05], [0, 0, 0], [9.4, .25, 1], 'gold'), P(G.box, 0xffffff, [0, -.2, .05], [0, 0, 0], [9.4, .2, 1], 'gold')]));
  const pipes = [];
  for (let i = -20; i <= 20; i++) {
    const t = Math.abs(i) / 20, hgt = 4.6 - Math.cos(t * Math.PI * 1.5) * 1.1 - t * 1.2;
    pipes.push(P(new THREE.CylinderGeometry(1, 1, 1, 16), 0xffffff, [i * .2, hgt / 2 + .4, .5], [0, 0, 0], [.075, hgt, .075], 'silver'));
    pipes.push(P(new THREE.ConeGeometry(1, 1, 16), 0xffffff, [i * .2, .25, .5], [Math.PI, 0, 0], [.075, .3, .075], 'silver'));
    pipes.push(P(G.box, 0x050505, [i * .2, .62, .57], [0, 0, 0], [.05, .03, .01], 'plain'));
  }
  organ.add(build(pipes, { cast: false }));
  scene.add(organ);

  // Lustres de cristal : anneaux dorés, pendeloques, bougies
  const chandPos = [[0, 10.6, C.z - 5.5], [-6.5, 11, C.z - 3], [6.5, 11, C.z - 3], [-5.5, 11.6, C.z - 10], [5.5, 11.6, C.z - 10]];
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0xfff6e0, emissive: 0xffe2a8, emissiveIntensity: 1.8, metalness: .1, roughness: .04, clearcoat: 1, envMapIntensity: 2 });
  const crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.07, 0), crystalMat, chandPos.length * 120);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 1.8) }), chandPos.length * 24);
  let ci = 0, bi = 0;
  const chParts = [];
  chandPos.forEach(([x, y, z]) => {
    [1.0, .72, .45].forEach((r, k) => {
      chParts.push(P(new THREE.TorusGeometry(r, .028, 8, 48), 0xffffff, [x, y - k * .38, z], [Math.PI / 2, 0, 0], [1, 1, 1], 'goldPlain'));
      const n = [36, 26, 16][k];
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; mm.compose(V(x + Math.cos(a) * r, y - k * .38 - .14, z + Math.sin(a) * r), q.setFromAxisAngle(V(0, 1, 0), a), V(1, 1.6, 1)); crystals.setMatrixAt(ci++, mm); }
      const nb = [12, 8, 4][k];
      for (let i = 0; i < nb; i++) { const a = (i + .5) / nb * Math.PI * 2; mm.makeTranslation(x + Math.cos(a) * r, y - k * .38 + .1, z + Math.sin(a) * r); bulbs.setMatrixAt(bi++, mm); }
    });
    chParts.push(P(G.cyl, 0xffffff, [x, y + 1.8, z], [0, 0, 0], [.02, 3.5, .02], 'goldPlain'), P(G.sph, 0xffffff, [x, y - 1.05, z], [0, 0, 0], [.16, .22, .16], 'goldPlain'));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; chParts.push(P(tube([[x, y + .2, z], [x + Math.cos(a) * .5, y + .05, z + Math.sin(a) * .5], [x + Math.cos(a) * .95, y, z + Math.sin(a) * .95]], .018, 12, 5), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'goldPlain')); }
    scene.add(sprite(0xffd08a, 4.2, V(x, y - .4, z)));
  });
  scene.add(build(chParts, { cast: false, receive: false }));
  crystals.count = ci; bulbs.count = bi; scene.add(crystals, bulbs);
}

/* --- Parterre : rangées de fauteuils de velours rouge et public --- */
function buildParterre(scene) {
  const seat = merge([P(G.box, 0x7a1020, [0, .42, 0], [0, 0, 0], [.5, .1, .48], 'velvet'), P(G.box, 0x7a1020, [0, .78, -.22], [-.12, 0, 0], [.5, .62, .1], 'velvet'),
    P(G.box, 0xffffff, [0, 1.1, -.25], [-.12, 0, 0], [.52, .05, .12], 'goldPlain'), ...[-.27, .27].map(x => P(G.box, 0x3a1a0c, [x, .5, -.02], [0, 0, 0], [.05, .36, .5], 'wood')),
    ...[-.27, .27].map(x => P(G.box, 0xffffff, [x, .69, .0], [0, 0, 0], [.07, .025, .42], 'goldPlain'))]);
  const N = [], rows = 9;
  for (let r = 0; r < rows; r++) { const rad = 11.2 + r * .95, n = 22 + r * 2; for (let i = 0; i < n; i++) { const a = -40 + 80 * i / (n - 1); if (Math.abs(a) < 2.5) continue; N.push({ rad, a, y: -.7 + r * .12 }); } }
  const mats = seat.userData.mats.map(k => M[k]);
  const inst = new THREE.InstancedMesh(seat, mats, N.length); inst.receiveShadow = true;
  const body = new THREE.InstancedMesh(merge([P(G.cylT, 0xffffff, [0, .78, 0], [0, 0, 0], [.21, .7, .15]), P(G.sph, 0xffffff, [0, 1.16, 0], [0, 0, 0], [.2, .08, .13])]), new THREE.MeshPhysicalMaterial({ roughness: .75, sheen: .3, sheenColor: new THREE.Color(0x888888) }), N.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(.105, 14, 10), new THREE.MeshPhysicalMaterial({ roughness: .5, sheen: .3, sheenColor: new THREE.Color(0xffbbaa) }), N.length);
  const hairs = new THREE.InstancedMesh(new THREE.SphereGeometry(.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * .55), new THREE.MeshStandardMaterial({ roughness: .5 }), N.length);
  const clothes = [0x14141c, 0x5a0e1a, 0x0e2a1e, 0x22223a, 0x3a2614, 0x0c0c0c, 0x6a5a44], skins = [0xf1cdb2, 0xe2b08a, 0xc68c60, 0x96603e, 0x684028], hc = [0x16100b, 0x35200f, 0x6a4022, 0x9a9a9a, 0xd6d2ca, 0x8a5a2a];
  let k = 0;
  N.forEach(({ rad, a, y }) => {
    const t = a * Math.PI / 180, x = C.x + rad * Math.sin(t), z = C.z + rad * Math.cos(t) - 5.2;
    q.setFromAxisAngle(V(0, 1, 0), Math.PI + t);
    mm.compose(V(x, y, z), q, V(1, 1, 1)); inst.setMatrixAt(k, mm);
    const occ = srnd(0, 1) < .82, s = srnd(.94, 1.06);
    mm.compose(V(x, y, z), q, occ ? V(s, s, s) : V(0, 0, 0)); body.setMatrixAt(k, mm); body.setColorAt(k, new THREE.Color(spick(clothes)));
    mm.compose(V(x, y + 1.32 * s, z + .02), q, occ ? V(1, 1.15, 1) : V(0, 0, 0)); heads.setMatrixAt(k, mm); heads.setColorAt(k, new THREE.Color(spick(skins)));
    mm.compose(V(x, y + 1.335 * s, z + .005), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), .35)), occ ? V(1, 1.1, 1.05) : V(0, 0, 0)); hairs.setMatrixAt(k, mm); hairs.setColorAt(k, new THREE.Color(spick(hc)));
    k++;
  });
  scene.add(inst, body, heads, hairs);
}

/* --- Noël : sapins multicouches, boules réfléchissantes, guirlandes, cadeaux --- */
export function buildChristmas(scene, opt = {}) {
  const lightG = new THREE.SphereGeometry(.04, 8, 6);
  const N = 220;
  FX.twinkle = new THREE.InstancedMesh(lightG, new THREE.MeshBasicMaterial({ color: 0xffffff }), N * 2);
  FX.twinkle.userData.base = [];
  const frondGeo = merge([P(new THREE.ConeGeometry(1, 1, 7), 0xffffff, [0, -.5, 0], [0, 0, 0], [1, 1, 1], 'needles')]);
  const fronds = new THREE.InstancedMesh(frondGeo, M.needles, 2 * 420); fronds.castShadow = true; fronds.receiveShadow = true;
  const baubleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: .07, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 2.2 });
  const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 20, 14), baubleMat, 2 * 64);
  let li = 0, bi = 0, fi = 0;
  const decor = [];
  [-1, 1].forEach(side => {
    const p = opt.venue ? arcPos(10.6, side * 48) : arcPos(11.4, side * 70), base = V(p.x, opt.ground ? (opt.ground(p.x, p.z) ?? 0) : 0, p.z), H = 5.6;
    decor.push(P(G.cyl, 0x3a1e0e, [base.x, base.y + .45, base.z], [0, 0, 0], [.16, .9, .16], 'wood'), P(G.cylT, 0x8a1418, [base.x, base.y + .16, base.z], [0, 0, 0], [.62, .32, .62], 'velvet'), P(new THREE.TorusGeometry(.6, .03, 8, 32), 0xffffff, [base.x, base.y + .3, base.z], [Math.PI / 2, 0, 0], [1, 1, 1], 'goldPlain'));
    // noyau sombre (profondeur entre les branches)
    for (let k = 0; k < 6; k++) { const r = 1.6 - k * .27, y = .8 + k * .85; decor.push(P(new THREE.ConeGeometry(1, 1, 14), 0x0a2414, [base.x, base.y + y + .7, base.z], [0, k * .4, 0], [r * .78, 1.5, r * .78], 'needles')); }
    // branches : étagées, inclinées vers le bas et vers l'extérieur
    for (let k = 0; k < 14; k++) {
      const t = k / 13, y = .95 + t * (H - .9), rr = 1.85 * (1 - t * .9) + .12, n = Math.round(10 + (1 - t) * 22);
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + k * .7 + srnd(-.1, .1), len = rr * srnd(.85, 1.1), droop = .55 + srnd(-.15, .15);
        const dir = V(Math.cos(a) * Math.cos(droop), -Math.sin(droop) * .55, Math.sin(a) * Math.cos(droop)).normalize();
        q.setFromUnitVectors(V(0, -1, 0), dir);
        mm.compose(V(base.x, base.y + y + .15, base.z), q, V(.22 * (1 - t * .5), len, .09));
        fronds.setMatrixAt(fi, mm); fronds.setColorAt(fi, new THREE.Color().setHSL(.38 + srnd(-.03, .03), .55, .2 + srnd(0, .12))); fi++;
      }
    }
    // étoile
    const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? .14 : .34; const v = [Math.cos(a) * r, Math.sin(a) * r]; i ? st.lineTo(...v) : st.moveTo(...v); }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(st, { depth: .07, bevelEnabled: true, bevelSize: .02, bevelThickness: .02 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.2) }));
    star.position.set(base.x, base.y + H + 1.1, base.z); star.rotation.y = p.rot; scene.add(star);
    scene.add(sprite(0xffd070, 2.2, star.position, 1));
    // guirlande lumineuse en spirale + ruban doré
    const ribbon = [];
    for (let i = 0; i < N; i++) {
      const t = i / N, y = .9 + t * (H - .5), r = (1.85 * (1 - t * .9)) + .1, a = t * Math.PI * 2 * 8;
      mm.makeTranslation(base.x + Math.cos(a) * r, base.y + y, base.z + Math.sin(a) * r); FX.twinkle.setMatrixAt(li, mm);
      FX.twinkle.userData.base.push([spick([[3, 2.2, 1], [3, 2.6, 1.6], [2.6, .6, .5], [1.2, 2.4, 1.2], [3.2, 2.4, 1.1]]), srnd(0, 6.28), srnd(1.5, 4)]); li++;
    }
    for (let i = 0; i <= 90; i++) { const t = i / 90, y = 1 + t * (H - 1.2), r = 1.9 * (1 - t * .9) + .14, a = t * Math.PI * 2 * 4 + 1.3; ribbon.push([base.x + Math.cos(a) * r, base.y + y - .2, base.z + Math.sin(a) * r]); }
    decor.push(P(tube(ribbon, .025, 260, 5), 0xffffff, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'goldPlain'));
    for (let i = 0; i < 64; i++) {
      const t = srnd(0, .88), y = 1 + t * (H - 1), r = 1.8 * (1 - t * .9) + .1, a = srnd(0, 6.28), s = srnd(.75, 1.25);
      mm.compose(V(base.x + Math.cos(a) * r, base.y + y, base.z + Math.sin(a) * r), q.identity(), V(s, s, s)); baubles.setMatrixAt(bi, mm);
      baubles.setColorAt(bi, new THREE.Color(spick([0xb3121b, 0xd9a441, 0xe8e8f0, 0x8a0e14, 0x1a4a8a, 0xd9a441]))); bi++;
    }
    // cadeaux au pied du sapin
    for (let i = 0; i < 4; i++) {
      const a = side * 70 * Math.PI / 180 + (i - 1.5) * .12, rr = 10.6 + (i % 2) * .5, x = C.x + rr * Math.sin(a), z = C.z - rr * Math.cos(a), s = srnd(.3, .5);
      const col = spick([0x8a1418, 0x0e3a24, 0x1a2a5a, 0xe8e0d0]);
      decor.push(P(G.box, col, [x, s / 2 + ((opt.venue ? base.y : tierAt(rr))), z], [0, srnd(0, 3), 0], [s, s, s], 'satin'), P(G.box, 0xffffff, [x, s / 2 + (opt.venue ? base.y : tierAt(rr)), z], [0, 0, 0], [s * 1.02, s * 1.02, s * .18], 'goldPlain'), P(G.box, 0xffffff, [x, s / 2 + (opt.venue ? base.y : tierAt(rr)), z], [0, 0, 0], [s * .18, s * 1.02, s * 1.02], 'goldPlain'));
    }
    const tl = new THREE.PointLight(0xffb060, 9, 7, 2); tl.position.set(base.x, base.y + 2.6, base.z); scene.add(tl); FX.treeLights.push(tl);
  });
  fronds.count = fi; baubles.count = bi;
  scene.add(FX.twinkle, fronds, baubles, build(decor));
  if (opt.venue) { scene.add(FX.twinkle, fronds, baubles); const dg = build(decor); dg.position.y = 0; scene.add(dg); return; }
  // Guirlande de sapin sous le balcon, avec lumières et nœuds rouges
  const pts = []; for (let a = -96; a <= 96; a += 1) { const p = arcPos(12.55, a); const sag = Math.abs(Math.sin((a + 96) / 16 * Math.PI)) * .5; pts.push([p.x, 8.05 - sag, p.z]); }
  const garland = build([P(tube(pts, .13, 600, 7), 0x1a5a30, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'needles')], { cast: false });
  scene.add(garland);
  const curve = new THREE.CatmullRomCurve3(pts.map(p => V(...p)));
  const gl = new THREE.InstancedMesh(lightG, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.2) }), 160);
  for (let i = 0; i < 160; i++) { const v = curve.getPoint(i / 159); mm.makeTranslation(v.x, v.y - .12, v.z + .02); gl.setMatrixAt(i, mm); }
  scene.add(gl);
  const bows = [];
  for (let a = -96; a <= 96; a += 16) { const p = arcPos(12.6, a); bows.push(P(new THREE.TorusKnotGeometry(.16, .05, 48, 8, 2, 3), 0xb3121b, [p.x, 7.75, p.z], [0, 0, 0], [1, 1, 1], 'satin')); }
  scene.add(build(bows, { cast: false }));
}
const tierAt = r => r < 5.0 ? 0 : r < 6.4 ? .3 : r < 7.8 ? .6 : r < 9.3 ? .9 : 1.2;

export function buildSnow(scene) {
  const N = isMobile ? 600 : 1200, pos = new Float32Array(N * 3), sp = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = rnd(-16, 16); pos[i * 3 + 1] = rnd(0, 14); pos[i * 3 + 2] = rnd(C.z - 14, C.z + 6); sp[i] = rnd(.25, .7); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  FX.snow = new THREE.Points(g, new THREE.PointsMaterial({ size: .07, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff6ea, opacity: .55 }));
  FX.snow.userData.sp = sp; scene.add(FX.snow);
}
export function updateFX(dt, now, finished) {
  const base = FX.twinkle.userData.base, c = new THREE.Color();
  for (let i = 0; i < base.length; i++) { const [rgb, ph, sp] = base[i], k = .35 + .65 * Math.pow(.5 + .5 * Math.sin(now * sp + ph), 2); c.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k); FX.twinkle.setColorAt(i, c); }
  FX.twinkle.instanceColor.needsUpdate = true;
  FX.treeLights.forEach((l, i) => l.intensity = 8 + Math.sin(now * 2.3 + i) * 1.2);
  const p = FX.snow.geometry.attributes.position, sp = FX.snow.userData.sp, fall = finished ? 2.5 : 1;
  for (let i = 0; i < sp.length; i++) {
    let y = p.array[i * 3 + 1] - sp[i] * dt * fall;
    if (y < 0) { y = 14; p.array[i * 3] = rnd(-16, 16); }
    p.array[i * 3 + 1] = y; p.array[i * 3] += Math.sin(now * .6 + i) * dt * .12;
  }
  p.needsUpdate = true;
}
