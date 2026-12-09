/* =====================================================================
   MENU-SCÉNARIO 3D — « des loges à la scène »
   1. La loge du chef : miroir à ampoules, affiche du soir, porte étoilée → le rôle
   2. Le bureau du chef : les partitions posées sur le bureau → l'œuvre (clic sur une couverture)
   3. Devant le miroir : battue, direction, niveau (+ salle à deux, deux écrans)
   4. La porte des coulisses : on la franchit, lumière de scène → le concert commence
   Scène légère : ~40 objets, matériaux PBR (MeshStandard/Physical), une seule ombre (1024),
   reflets par environnement préfiltré, AUCUN post-traitement, rendu à la demande
   (uniquement pendant les mouvements de caméra et les survols) → coût GPU quasi nul à l'arrêt.
   La salle 3D de la maquette se charge pendant ce temps (rendu en pause).
   ===================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { S, PIECE } from '../js/core.js';
import { L, LANG, setLang } from '../js/i18n.js';
import { meter } from '../js/audio.js';
import AFFICHE from './affiche-salle.jpg';
import AFFICHE2 from './affiche-scene.jpg';

const CSS = `
#mScn{position:fixed;inset:0;z-index:66;background:#07050a;color:var(--m-ink,#f4ece1);font-family:Inter,system-ui,sans-serif;overflow:hidden}
#mScn canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#mScn .vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 45%,rgba(0,0,0,.55) 100%)}
#mScn .fade{position:absolute;inset:0;pointer-events:none;background:#fff6e0;opacity:0;transition:opacity .7s ease}
#mScn .top{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:flex-start;padding:max(14px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) 0 max(18px,env(safe-area-inset-left));pointer-events:none}
#mScn .brand{pointer-events:none}#mScn .brand small{display:block;font:600 10.5px Inter,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#e9c77b}
#mScn .brand b{display:block;font:500 clamp(30px,4vw,46px)/1 'Cormorant Garamond',serif;background:linear-gradient(180deg,#fff7e6,#e9c77b 60%,#b8893a);-webkit-background-clip:text;background-clip:text;color:transparent}
#mScn .steps{display:flex;gap:6px;pointer-events:auto}#mScn .steps i{width:28px;height:4px;border-radius:2px;background:rgba(233,199,123,.22)}#mScn .steps i.on{background:#e9c77b}
#mScn .lang{display:flex;gap:4px;pointer-events:auto;margin-top:10px;justify-content:flex-end}#mScn .lang button{min-width:36px;min-height:28px;border-radius:8px;border:1px solid rgba(233,199,123,.3);background:rgba(0,0,0,.4);color:#a99a88;font:600 11px Inter,sans-serif;cursor:pointer}#mScn .lang button.on{background:#e9c77b;color:#1b1206}
#mScn .panel{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(880px,94vw);padding:18px 20px 16px;border-radius:18px;background:rgba(12,9,10,.78);border:1px solid rgba(233,199,123,.25);box-shadow:0 20px 60px rgba(0,0,0,.6);transition:opacity .35s,transform .35s}
#mScn .panel.hide{opacity:0;transform:translate(-50%,14px);pointer-events:none}
#mScn .kick{font:600 10.5px Inter,sans-serif;letter-spacing:.26em;text-transform:uppercase;color:#e9c77b}
#mScn h2{margin:4px 0 12px;font:italic 500 clamp(24px,3.2vw,34px)/1.15 'Cormorant Garamond',serif;color:#fff7e6}
#mScn .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
#mScn .card{display:block!important;text-align:left;padding:12px 12px 11px;border-radius:12px;border:1px solid rgba(233,199,123,.22);background:linear-gradient(160deg,rgba(255,255,255,.05),rgba(0,0,0,.25));color:inherit;cursor:pointer;transition:transform .15s,border-color .2s,background .2s;min-height:92px}
#mScn .card:hover,#mScn .card:focus-visible{transform:translateY(-2px);border-color:rgba(233,199,123,.6)}#mScn .card.on{border-color:#e9c77b;background:linear-gradient(160deg,rgba(233,199,123,.2),rgba(80,50,15,.25))}
#mScn .card b{display:block;font:600 20px/1.1 'Cormorant Garamond',serif;margin-bottom:4px}#mScn .card small{display:block;font:400 12px/1.4 Inter,sans-serif;color:#a99a88}
#mScn .row{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;flex-wrap:wrap}
#mScn .btn{min-height:44px;padding:0 18px;border-radius:999px;border:1px solid rgba(233,199,123,.35);background:rgba(255,255,255,.04);color:#f4ece1;font:500 13px Inter,sans-serif;cursor:pointer}
#mScn .cta{min-height:50px;padding:0 30px;border:0;border-radius:999px;background:linear-gradient(180deg,#f3d891,#c79a46 55%,#9c7230);color:#1b1206;font:600 13px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;cursor:pointer;box-shadow:0 10px 30px rgba(199,154,70,.35)}
#mScn .cta[disabled]{filter:grayscale(.6) brightness(.7);cursor:wait}
#mScn .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px}
#mScn .lbl{font:600 10.5px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#e9c77b;margin:2px 2px 6px}
#mScn .seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(0,0,0,.35);border:1px solid rgba(233,199,123,.2)}
#mScn .seg button{display:block!important;flex:1;min-height:40px;border:0;border-radius:9px;background:none;color:#a99a88;font:500 13px Inter,sans-serif;cursor:pointer;padding:4px}#mScn .seg button small{display:block;font:400 11px Inter,sans-serif;color:#8d8073}#mScn .seg button.on{background:rgba(233,199,123,.2);color:#f4ece1}
#mScn input{min-height:42px;padding:0 12px;border-radius:10px;border:1px solid rgba(233,199,123,.3);background:rgba(0,0,0,.45);color:#e9c77b;font:500 16px 'JetBrains Mono',monospace;letter-spacing:.12em;text-transform:uppercase;width:150px}
#mScn .tags{position:absolute;inset:0;pointer-events:none}
#mScn .tag{position:absolute;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;padding:8px 12px;border-radius:10px;background:rgba(12,9,10,.8);border:1px solid rgba(233,199,123,.35);text-align:center;white-space:nowrap;transition:border-color .2s,background .2s}
#mScn .tag b{display:block;font:italic 500 18px 'Cormorant Garamond',serif;color:#fff7e6}#mScn .tag small{font:400 11px Inter,sans-serif;color:#a99a88}#mScn .tag.on{border-color:#e9c77b;background:rgba(60,40,15,.85)}
#mScn .note{font:400 12px Inter,sans-serif;color:#a99a88}
body:has(#mScn) #mToast{bottom:auto!important;top:max(70px,env(safe-area-inset-top))!important}
@media (max-width:760px){#mScn .cards{grid-template-columns:1fr 1fr}#mScn .grid2{grid-template-columns:1fr}#mScn .panel{padding:12px 12px 10px}#mScn h2{margin-bottom:8px}#mScn .card{min-height:0}#mScn .card small{display:none}}
@media (max-height:520px){#mScn .card small,#mScn .seg button small{display:none}#mScn .panel{padding:10px 14px}#mScn h2{font-size:22px;margin:2px 0 6px}#mScn .grid2{grid-template-columns:1fr 1fr 1fr}}
`;

/* ---------- textures peintes (canvas) ---------- */
function cv(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const parquet = () => cv(512, 512, (g, w, h) => {
  g.fillStyle = '#5b3a22'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) for (let x = -64; x < w; x += 128) {
    const o = (y / 32) % 2 ? 64 : 0, tone = 70 + rnd() * 40;
    g.fillStyle = `rgb(${tone + 40},${tone * .62 + 10},${tone * .36})`; g.fillRect(x + o, y, 126, 30);
    g.strokeStyle = 'rgba(30,15,5,.35)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x + o, y + 3 + k * 5 + rnd() * 2); g.bezierCurveTo(x + o + 40, y + rnd() * 30, x + o + 80, y + rnd() * 30, x + o + 126, y + 3 + k * 5); g.stroke(); }
  }
});
const wallpaper = () => cv(256, 256, (g, w, h) => {
  g.fillStyle = '#3e1016'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(200,120,90,.09)';
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const cx = x * 128 + (y % 2) * 64 + 32, cy = y * 128 + 64; g.beginPath(); g.ellipse(cx, cy, 22, 40, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx, cy - 46, 8, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx, cy + 46, 8, 12, 0, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);
});
const woodPanel = () => cv(256, 512, (g, w, h) => {
  g.fillStyle = '#3a2214'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 3) { g.strokeStyle = `rgba(${90 + rnd() * 40},${50 + rnd() * 20},${20 + rnd() * 10},.35)`; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rnd() * 8 - 4, h * .3, x + rnd() * 8 - 4, h * .7, x, h); g.stroke(); }
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
});
function scoreCover(p, i) {
  const pal = i === 0 ? ['#1f2a44', '#e9c77b'] : ['#3a1418', '#e9c77b'];
  return cv(512, 680, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, pal[0]); gr.addColorStop(1, '#0d0a10'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 1800; k++) { g.fillStyle = `rgba(255,255,255,${rnd() * .03})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }   // grain du toilé
    g.strokeStyle = pal[1]; g.lineWidth = 4; g.strokeRect(28, 28, w - 56, h - 56); g.lineWidth = 1.5; g.strokeRect(40, 40, w - 80, h - 80);
    g.fillStyle = pal[1]; g.textAlign = 'center';
    g.font = '600 18px Inter, sans-serif'; g.fillText((p.composer || '').toUpperCase().slice(0, 34), w / 2, 120);
    g.font = 'italic 500 50px "Cormorant Garamond", Georgia, serif';
    const words = p.title.split(' '); let line = '', y = 250; const lines = [];
    for (const wd of words) { if (g.measureText(line + wd).width > w - 120) { lines.push(line.trim()); line = ''; } line += wd + ' '; } lines.push(line.trim());
    lines.slice(0, 4).forEach((l, k) => g.fillText(l, w / 2, y + k * 58));
    g.font = '500 16px Inter, sans-serif'; g.fillText(L('PARTITION D’ORCHESTRE', 'FULL SCORE'), w / 2, h - 110);
    g.beginPath(); g.arc(w / 2, h - 170, 18, 0, 7); g.stroke(); g.font = '600 18px "Cormorant Garamond", serif'; g.fillText('♪', w / 2, h - 163);
  });
}
const posterTex = img => { const t = new THREE.TextureLoader().load(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const plaque = () => cv(256, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f3d891'); gr.addColorStop(.5, '#b8893a'); gr.addColorStop(1, '#f0d08a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a1a08'; g.textAlign = 'center'; g.font = 'italic 600 44px "Cormorant Garamond", serif'; g.fillText('★ Maestro', w / 2, 80);
});
const glow = () => cv(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(.25, 'rgba(255,210,140,.5)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

/* ---------- la loge ---------- */
function buildRoom(scene) {
  const M = {
    floor: new THREE.MeshStandardMaterial({ map: parquet(), roughness: .55, metalness: 0 }),
    wall: new THREE.MeshStandardMaterial({ map: wallpaper(), roughness: .85 }),
    panel: new THREE.MeshStandardMaterial({ map: woodPanel(), roughness: .45, metalness: 0 }),
    wood: new THREE.MeshPhysicalMaterial({ color: 0x4a2a16, roughness: .32, clearcoat: .6, clearcoatRoughness: .25 }),
    darkwood: new THREE.MeshPhysicalMaterial({ color: 0x24140b, roughness: .35, clearcoat: .5 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9b26a, metalness: 1, roughness: .28 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xbfc6cc, metalness: 1, roughness: .04, envMapIntensity: 1.4 }),
    bulb: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 3.2, roughness: .3 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0x1a1214, roughness: .9 }),
    cloth: new THREE.MeshPhysicalMaterial({ color: 0x0c0c10, roughness: .8, sheen: 1, sheenColor: new THREE.Color(0x404050), sheenRoughness: .5 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: .35 }),
    cork: new THREE.MeshStandardMaterial({ color: 0x9b7650, roughness: .8 }),
    pages: new THREE.MeshStandardMaterial({ color: 0xece3cf, roughness: .9 }),
    stage: new THREE.MeshStandardMaterial({ color: 0xffefd0, emissive: 0xffd9a0, emissiveIntensity: 2.6 })
  };
  M.floor.map.wrapS = M.floor.map.wrapT = THREE.RepeatWrapping; M.floor.map.repeat.set(3, 3);
  M.wall.map.wrapS = M.wall.map.wrapT = THREE.RepeatWrapping; M.wall.map.repeat.set(12, 4.5);
  const add = (geo, mat, x, y, z, ry = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  // pièce : 6 × 3,2 × 6 m
  add(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), M.floor, 0, 0, 0, 0, false);
  add(new THREE.PlaneGeometry(6, 6).rotateX(Math.PI / 2), M.ceiling, 0, 3.2, 0, 0, false);
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, 0, 2.15, -3, 0, false);                         // fond
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, -3, 2.15, 0, Math.PI / 2, false);               // gauche
  {                                                                                            // droite : percé pour la porte
    const sh = new THREE.Shape([[-3, -1.05], [-.6, -1.05], [-.6, .15], [.6, .15], [.6, -1.05], [3, -1.05], [3, 1.05], [-3, 1.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ShapeGeometry(sh), pa = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < pa.count; k++) uv.setXY(k, (pa.getX(k) + 3) / 6, (pa.getY(k) + 1.05) / 2.1);
    add(g, M.wall, 3, 2.15, 0, -Math.PI / 2, false);
  }
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, 0, 2.15, 3, Math.PI, false);
  // lambris bas + cimaise dorée
  for (const [x, z, ry] of [[0, -2.99, 0], [-2.99, 0, Math.PI / 2], [0, 2.99, Math.PI]]) {
    add(new THREE.BoxGeometry(6, 1.1, .04), M.panel, x, .55, z, ry, false);
    add(new THREE.BoxGeometry(6, .05, .06), M.gold, x, 1.12, z, ry, false);
  }
  add(new THREE.BoxGeometry(.04, 1.1, 2.3), M.panel, 2.99, .55, -1.85, 0, false); add(new THREE.BoxGeometry(.04, 1.1, 2.3), M.panel, 2.99, .55, 1.85, 0, false);
  // coiffeuse + miroir à ampoules (mur du fond)
  const desk = new THREE.Group(); scene.add(desk);
  const dk = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; desk.add(o); return o; };
  dk(new THREE.BoxGeometry(2.4, .06, .8), M.wood, 0, .78, -2.55);
  dk(new THREE.BoxGeometry(.6, .72, .74), M.darkwood, -.85, .39, -2.56); dk(new THREE.BoxGeometry(.6, .72, .74), M.darkwood, .85, .39, -2.56);
  for (const x of [-.85, .85]) for (const y of [.2, .48]) dk(new THREE.BoxGeometry(.04, .02, .02), M.gold, x, y, -2.18);
  const mob = document.body.classList.contains('m-mobile');
  const mir = new Reflector(new THREE.PlaneGeometry(1.9, 1.15), { textureWidth: mob ? 512 : 1024, textureHeight: mob ? 310 : 620, color: 0xb9b2a8, clipBias: .003 });
  mir.position.set(0, 1.55, -2.935); desk.add(mir);
  dk(new THREE.BoxGeometry(1.94, 1.19, .03), M.darkwood, 0, 1.55, -2.96);
  dk(new THREE.BoxGeometry(2.06, .06, .06), M.gold, 0, 2.15, -2.94); dk(new THREE.BoxGeometry(2.06, .06, .06), M.gold, 0, .95, -2.94);
  dk(new THREE.BoxGeometry(.06, 1.26, .06), M.gold, -1.0, 1.55, -2.94); dk(new THREE.BoxGeometry(.06, 1.26, .06), M.gold, 1.0, 1.55, -2.94);
  const bulbG = new THREE.SphereGeometry(.045, 16, 12), halo = new THREE.SpriteMaterial({ map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .55 });
  const bulbs = [];
  for (let k = 0; k < 7; k++) bulbs.push([-0.9 + k * .3, 2.2]); for (let k = 0; k < 4; k++) { bulbs.push([-1.06, 1.0 + k * .36]); bulbs.push([1.06, 1.0 + k * .36]); }
  bulbs.forEach(([x, y]) => { const b = new THREE.Mesh(bulbG, M.bulb); b.position.set(x, y, -2.9); desk.add(b); const s = new THREE.Sprite(halo); s.scale.setScalar(.32); s.position.set(x, y, -2.86); desk.add(s); });
  const warm = new THREE.PointLight(0xffd7a0, 18, 7, 2); warm.position.set(0, 1.7, -2.4); scene.add(warm);
  // partitions sur le bureau (cliquables)
  const books = [];
  // baguette du chef
  const baton = new THREE.Group(); baton.position.set(.55, .825, -2.35); baton.rotation.set(0, -.6, Math.PI / 2); scene.add(baton);
  const st = new THREE.Mesh(new THREE.CylinderGeometry(.0022, .004, .38, 10), M.white); st.position.y = .21; st.castShadow = true; baton.add(st);
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(.009, .007, .06, 14), M.cork); hd.castShadow = true; baton.add(hd);
  // lampe de bureau (seule ombre)
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, .03, 24), M.gold); lampBase.position.set(-.8, .825, -2.7); scene.add(lampBase);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .45, 8), M.gold); arm.position.set(-.8, 1.05, -2.7); scene.add(arm);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.12, .12, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1d3a2a, roughness: .5, metalness: .3, side: THREE.DoubleSide })); shade.position.set(-.72, 1.26, -2.62); shade.rotation.z = -.5; scene.add(shade);
  const spot = new THREE.SpotLight(0xffe1b0, 9, 4, .7, .65, 2); spot.position.set(-.68, 1.22, -2.58); spot.target.position.set(-.1, .8, -2.35); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0004; spot.shadow.normalBias = .02; scene.add(spot, spot.target);
  // affiche du concert (mur gauche) + seconde affiche (mur du fond, à droite)
  const frame = (tex, w, h, x, y, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
    const f = new THREE.Mesh(new THREE.BoxGeometry(w + .1, h + .1, .04), M.gold); g.add(f);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: .55 })); p.position.z = .022; g.add(p);
    return g;
  };
  frame(posterTex(AFFICHE), 1.9, .73, -2.95, 1.85, -.2, Math.PI / 2);
  frame(posterTex(AFFICHE2), .95, .42, 2.0, 1.95, -2.95, 0);
  // portant avec queue-de-pie
  const rack = new THREE.Group(); rack.position.set(-2.3, 0, 1.6); scene.add(rack);
  [[-.45], [.45]].forEach(([x]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1.75, 10), M.gold); p.position.set(x, .875, 0); rack.add(p); });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .95, 10).rotateZ(Math.PI / 2), M.gold); bar.position.y = 1.74; rack.add(bar);
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(.2, .27, 1.05, 24, 1, true, 0, Math.PI * 1.75), M.cloth); coat.position.set(0, 1.18, 0); coat.rotation.y = Math.PI * .6; coat.castShadow = true; rack.add(coat);
  const tails = new THREE.Mesh(new THREE.BoxGeometry(.28, .45, .02), M.cloth); tails.position.set(0, .48, -.18); tails.rotation.x = .08; rack.add(tails);
  const shirt = new THREE.Mesh(new THREE.PlaneGeometry(.16, .42), M.white); shirt.position.set(0, 1.32, .205); rack.add(shirt);
  // étui de violoncelle
  const caseShape = new THREE.Shape(); caseShape.moveTo(0, 0); caseShape.bezierCurveTo(.22, 0, .25, .25, .18, .42); caseShape.bezierCurveTo(.15, .5, .2, .62, .16, .78); caseShape.bezierCurveTo(.12, 1.05, .06, 1.25, 0, 1.3); caseShape.bezierCurveTo(-.06, 1.25, -.12, 1.05, -.16, .78); caseShape.bezierCurveTo(-.2, .62, -.15, .5, -.18, .42); caseShape.bezierCurveTo(-.25, .25, -.22, 0, 0, 0);
  const cs = new THREE.Mesh(new THREE.ExtrudeGeometry(caseShape, { depth: .22, bevelEnabled: true, bevelThickness: .04, bevelSize: .03, bevelSegments: 4, curveSegments: 24 }), new THREE.MeshPhysicalMaterial({ color: 0x14141a, roughness: .35, clearcoat: .8 }));
  cs.position.set(-2.75, .05, -1.7); cs.rotation.set(-.12, Math.PI / 2, 0); cs.castShadow = true; scene.add(cs);
  // porte des coulisses (mur droit) + plaque, et la scène derrière
  const door = new THREE.Group(); door.position.set(2.97, 0, 0); scene.add(door);
  const jamb = (w, h, x, y) => { const j = new THREE.Mesh(new THREE.BoxGeometry(.12, h, w), M.darkwood); j.position.set(0, y, x); door.add(j); };
  jamb(.1, 2.3, -.6, 1.15); jamb(.1, 2.3, .6, 1.15); jamb(1.3, .1, 0, 2.3);
  const leaf = new THREE.Group(); leaf.position.set(0, 0, .55); door.add(leaf);                 // charnière
  const lf = new THREE.Mesh(new THREE.BoxGeometry(.05, 2.2, 1.08), M.wood); lf.position.set(0, 1.1, -.54); lf.castShadow = true; leaf.add(lf);
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(.34, .17), new THREE.MeshStandardMaterial({ map: plaque(), metalness: .7, roughness: .3 })); pl.position.set(-.03, 1.6, -.54); pl.rotation.y = -Math.PI / 2; leaf.add(pl);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 16, 12), M.gold); knob.position.set(-.06, 1.02, -.95); leaf.add(knob);
  // couloir des coulisses : sol, murs sombres, plafond, et la lumière de la scène au bout
  add(new THREE.PlaneGeometry(1.5, 1.2).rotateX(-Math.PI / 2), M.floor, 3.75, .001, 0, 0, false);
  add(new THREE.PlaneGeometry(1.5, 1.2).rotateX(Math.PI / 2), M.darkwood, 3.75, 2.3, 0, 0, false);
  add(new THREE.PlaneGeometry(1.5, 2.3), M.darkwood, 3.75, 1.15, -.6, 0, false);
  add(new THREE.PlaneGeometry(1.5, 2.3), M.darkwood, 3.75, 1.15, .6, Math.PI, false);
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.3), M.stage); beyond.position.set(4.49, 1.15, 0); beyond.rotation.y = -Math.PI / 2; scene.add(beyond);
  const stageLight = new THREE.PointLight(0xffd9a0, 0, 6, 2); stageLight.position.set(4.1, 1.6, 0); scene.add(stageLight);
  const hemi = new THREE.HemisphereLight(0xffe7c8, 0x2a1410, .35); scene.add(hemi);
  return { books, M, leaf, stageLight, add };
}
function addBooks(scene, R, pieces, current) {
  const list = Object.values(pieces);
  list.forEach((p, i) => {
    const g = new THREE.Group(); g.position.set(-.32 + i * .5, .815, -2.45); g.rotation.y = (i ? -.08 : .1); scene.add(g);
    const mats = [R.M.pages, R.M.pages, new THREE.MeshPhysicalMaterial({ map: scoreCover(p, i), roughness: .6, sheen: .6, sheenColor: new THREE.Color(0x553322) }), R.M.darkwood, R.M.pages, R.M.pages];
    const b = new THREE.Mesh(new THREE.BoxGeometry(.3, .03, .4), mats); b.position.y = .015; b.castShadow = b.receiveShadow = true; g.add(b);
    g.userData = { piece: p.id, base: g.position.y }; R.books.push(g);
  });
}

/* ---------- caméra : plans du scénario ---------- */
const SHOTS = {
  loge: { p: [0.2, 1.62, 2.4], t: [-.2, 1.35, -2.2], fov: 52 },
  bureau: { p: [0.05, 1.5, -1.15], t: [0.05, .8, -2.45], fov: 42 },
  miroir: { p: [-1.3, 1.6, -.4], t: [-.4, 1.45, -2.9], fov: 46 },
  porte: { p: [-0.6, 1.58, 1.1], t: [3, 1.25, -.1], fov: 54 },
  sortie: { p: [3.4, 1.55, 0], t: [6, 1.4, 0], fov: 60 }
};
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function startScenario(api) {
  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const root = document.createElement('div'); root.id = 'mScn';
  root.innerHTML = `<div class="vig"></div><div class="tags"></div>
    <div class="top"><div class="brand"><small>${L('Philharmonie Luxembourg · ce soir', 'Philharmonie Luxembourg · tonight')}</small><b>Maestro</b></div>
      <div><div class="steps"><i></i><i></i><i></i><i></i></div><div class="lang"><button data-l="fr" class="${LANG === 'fr' ? 'on' : ''}">FR</button><button data-l="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div></div></div>
    <div class="panel"></div><div class="fade"></div>`;
  document.body.appendChild(root);
  root.querySelectorAll('.lang button').forEach(b => b.onclick = () => { if (b.dataset.l !== LANG) { api.save(); setLang(b.dataset.l); } });
  const panel = root.querySelector('.panel'), tags = root.querySelector('.tags'), fade = root.querySelector('.fade');

  // ---------- moteur 3D léger ----------
  const mobile = document.body.classList.contains('m-mobile');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // rendu à la demande : l'ombre n'est calculée qu'aux images réellement dessinées
  root.prepend(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x07050a);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(renderer), .04).texture; scene.environmentIntensity = .35; pm.dispose();
  const cam = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .05, 40);
  const R = buildRoom(scene); addBooks(scene, R, api.pieces, api.current);
  const tgt = new THREE.Vector3();
  const setShot = s => { cam.position.set(...s.p); tgt.set(...s.t); cam.fov = s.fov; cam.updateProjectionMatrix(); cam.lookAt(tgt); };
  setShot(SHOTS.loge);
  let need = 3, anim = null, raf = 0, alive = true;
  const go = (name, ms = 1400, then) => {
    const a = { p: cam.position.clone(), t: tgt.clone(), fov: cam.fov }, b = SHOTS[name];
    anim = { t0: performance.now(), ms, a, b, then };
  };
  const doorAnim = { v: 0, to: 0 };
  function loop(now) {
    if (!alive) return; raf = requestAnimationFrame(loop);
    let moving = false;
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / anim.ms), e = ease(k);
      cam.position.lerpVectors(anim.a.p, new THREE.Vector3(...anim.b.p), e); tgt.lerpVectors(anim.a.t, new THREE.Vector3(...anim.b.t), e);
      cam.fov = anim.a.fov + (anim.b.fov - anim.a.fov) * e; cam.updateProjectionMatrix(); cam.lookAt(tgt); moving = true;
      if (k >= 1) { const th = anim.then; anim = null; th && th(); }
    }
    if (Math.abs(doorAnim.v - doorAnim.to) > .001) { doorAnim.v += (doorAnim.to - doorAnim.v) * .08; R.leaf.rotation.y = doorAnim.v; R.stageLight.intensity = 30 * Math.abs(doorAnim.v) / 1.6; moving = true; }
    R.books.forEach(g => { const want = g.userData.base + (g.userData.hover || g.userData.on ? .05 : 0); if (Math.abs(g.position.y - want) > .0005) { g.position.y += (want - g.position.y) * .2; moving = true; } });
    if (moving || need > 0) { if (need > 0) need--; renderer.render(scene, cam); placeTags(); }
  }
  raf = requestAnimationFrame(loop);
  addEventListener('resize', onResize);
  function onResize() { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); need = 2; }

  // ---------- interaction avec les partitions (clic sur une couverture) ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const pick = e => { const r = renderer.domElement.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ptr, cam); const hit = ray.intersectObjects(R.books, true)[0]; let o = hit && hit.object; while (o && !o.userData.piece) o = o.parent; return o; };
  renderer.domElement.addEventListener('pointermove', e => { if (step !== 'bureau') return; const o = pick(e); R.books.forEach(g => g.userData.hover = g === o); renderer.domElement.style.cursor = o ? 'pointer' : ''; need = 1; });
  renderer.domElement.addEventListener('click', e => { if (step !== 'bureau') return; const o = pick(e); if (o) choosePiece(o.userData.piece); });
  const proj = new THREE.Vector3();
  function placeTags() {
    if (step !== 'bureau') { tags.innerHTML = ''; return; }
    if (!tags.children.length) tags.innerHTML = R.books.map(g => { const p = api.pieces[g.userData.piece]; return `<div class="tag" data-p="${p.id}"><b>${p.title.length > 30 ? p.title.slice(0, 28) + '…' : p.title}</b><small>${p.subtitle}</small></div>`; }).join('');
    R.books.forEach((g, i) => { const el = tags.children[i]; proj.set(g.position.x, g.position.y + .05, g.position.z - .22).project(cam); el.style.left = (proj.x * .5 + .5) * innerWidth + 'px'; el.style.top = (-proj.y * .5 + .5) * innerHeight + 'px'; el.classList.toggle('on', g.userData.piece === choice.piece); el.onclick = () => choosePiece(g.userData.piece); });
  }

  // ---------- étapes ----------
  const choice = api.restore() || { role: S.role || 'solo', piece: api.current, mode: api.mode, beat: S.beatMode, level: S.level, prio: S.prio, room: api.room || '', twoScreens: false };
  choice.piece = api.current;
  let step = 'loge';
  const ORDER = ['loge', 'bureau', 'miroir', 'porte'];
  const dots = () => root.querySelectorAll('.steps i').forEach((d, i) => d.classList.toggle('on', i <= ORDER.indexOf(step)));
  const ROLES = [
    ['solo', L('Diriger', 'Conduct'), L('Seul en scène ; la lumière suit la musique.', 'Alone on stage; the lights follow the music.')],
    ['chef', L('Diriger à deux', 'Conduct as a duo'), L('Un ingénieur lumière vous rejoint (autre PC).', 'A lighting engineer joins (another PC).')],
    ['regie', L('Régie lumière', 'Lighting desk'), L('Projecteurs, couleurs, effets — pour le chef.', 'Spotlights, colours, effects — for the conductor.')],
    ['listen', L('Écouter', 'Listen'), L('L’orchestre joue seul, installez-vous.', 'The orchestra plays on its own.')]
  ];
  function showLoge() {
    step = 'loge'; dots(); go('loge', 1200);
    panel.innerHTML = `<div class="kick">${L('Acte I · La loge du chef', 'Act I · The conductor’s dressing room')}</div><h2>${L('Ce soir, qui êtes-vous ?', 'Tonight, who are you?')}</h2>
      <div class="cards">${ROLES.map(([k, t, d]) => `<button class="card${choice.role === k ? ' on' : ''}" data-r="${k}"><b>${t}</b><small>${d}</small></button>`).join('')}</div>
      <div class="row"><span class="note">${L('Choisissez, puis passez au bureau.', 'Choose, then go to the desk.')}</span><button class="cta" id="scNext1">${L('Au bureau', 'To the desk')} →</button></div>`;
    panel.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { choice.role = b.dataset.r; panel.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b)); });
    panel.querySelector('#scNext1').onclick = () => (choice.role === 'regie' ? showMiroir() : showBureau());
  }
  function showBureau() {
    step = 'bureau'; dots(); panel.classList.add('hide'); tags.innerHTML = '';
    R.books.forEach(g => g.userData.on = g.userData.piece === choice.piece);
    go('bureau', 1500, () => {
      panel.classList.remove('hide');
      panel.innerHTML = `<div class="kick">${L('Acte II · Le bureau du chef', 'Act II · The conductor’s desk')}</div><h2>${L('Quelle partition ouvrez-vous ?', 'Which score do you open?')}</h2>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button><span class="note">${L('Cliquez sur une couverture.', 'Click a cover.')}</span><button class="cta" id="scNext2">${L('Ouvrir cette partition', 'Open this score')} →</button></div>`;
      panel.querySelector('#scBack').onclick = showLoge;
      panel.querySelector('#scNext2').onclick = () => choosePiece(choice.piece, true);
      need = 2;
    });
  }
  function choosePiece(id, confirm) {
    choice.piece = id; R.books.forEach(g => g.userData.on = g.userData.piece === id); need = 2; placeTags();
    if (!confirm) return;
    if (id !== api.current) { api.save(choice, 'miroir'); api.reloadPiece(id); return; }   // autre œuvre : la salle se reconstruit
    showMiroir();
  }
  function seg(id, items, cur) { return `<div class="seg" id="${id}">${items.map(([v, t, s]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${t}${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>`; }
  function showMiroir() {
    step = 'miroir'; dots(); panel.classList.add('hide');
    go('miroir', 1400, () => {
      panel.classList.remove('hide');
      const conductor = choice.role === 'solo' || choice.role === 'chef', duo = choice.role === 'chef' || choice.role === 'regie';
      const M = meter();
      panel.innerHTML = `<div class="kick">${L('Acte III · Devant le miroir', 'Act III · In front of the mirror')}</div><h2>${conductor ? L('Derniers réglages avant d’entrer', 'Final touches before going on') : choice.role === 'regie' ? L('La régie se prépare', 'The lighting desk gets ready') : L('Le concert va commencer', 'The concert is about to begin')}</h2>
        <div class="grid2">
          ${conductor ? `<div><div class="lbl">${L('Battue', 'Beating')}</div>${seg('scBeat', [['temps', L('Par temps', 'In beats'), L('un geste = un temps', 'one gesture = one beat')], ['mesure', L('À la mesure', 'In bars'), L(`un geste = une mesure (${M})`, `one gesture = one bar (${M})`)]], choice.beat)}</div>
          <div><div class="lbl">${L('Direction', 'Conducting with')}</div>${seg('scMode', [['cam', L('Caméra', 'Camera'), L('deux mains', 'both hands')], ['mouse', mobile ? L('Doigt', 'Finger') : L('Souris', 'Mouse'), mobile ? L('écran tactile', 'touchscreen') : L('et clavier (J)', 'and keyboard (J)')]], choice.mode)}</div>
          <div><div class="lbl">${L('Niveau', 'Level')}</div>${seg('scLevel', [['debutant', L('Débutant', 'Beginner')], ['musicien', L('Musicien', 'Musician')], ['maestro', 'Maestro']], choice.level)}</div>` : ''}
          ${mobile && conductor ? `<div><div class="lbl">${L('Image', 'Picture')}</div>${seg('scPrio', [['fluide', L('Fluidité', 'Smoothness')], ['nette', L('Netteté max', 'Max sharpness')]], choice.prio)}</div>` : ''}
          ${duo ? `<div><div class="lbl">${L('Salle à deux', 'Two-player room')}</div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input id="scRoom" placeholder="MAES-4281" maxlength="9" value="${choice.room || ''}"><button class="btn" id="scCreate">${L('Créer', 'Create')}</button><span class="note" id="scRoomNote">${api.roomInfo ? api.roomInfo() : L('L’un crée, l’autre saisit le même code.', 'One creates, the other enters the same code.')}</span></div></div>` : ''}
          ${choice.role === 'regie' ? `<div><div class="lbl">${L('Écrans', 'Screens')}</div>${seg('scTwo', [['0', L('Un écran', 'One screen')], ['1', L('Deux écrans', 'Two screens'), L('console sur l’écran HDMI', 'console on the HDMI screen')]], choice.twoScreens ? '1' : '0')}</div>` : ''}
        </div>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button>${conductor ? `<button class="btn" id="scReh">${L('Répétition guidée · 1 min', 'Guided rehearsal · 1 min')}</button>` : ''}<button class="cta" id="scNext3">${L('Vers la scène', 'To the stage')} →</button></div>`;
      const bindSeg = (id, key, fn) => { const el = panel.querySelector('#' + id); if (!el) return; el.querySelectorAll('button').forEach(b => b.onclick = () => { choice[key] = b.dataset.v; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn && fn(b.dataset.v); }); };
      bindSeg('scBeat', 'beat', v => api.setBeat(v)); bindSeg('scMode', 'mode', v => v === 'cam' && api.preload()); bindSeg('scLevel', 'level', v => api.setLevel(v)); bindSeg('scPrio', 'prio', v => api.setPrio(v));
      bindSeg('scTwo', 'twoScreens', v => { choice.twoScreens = v === '1'; });
      if (choice.mode === 'cam' && conductor) api.preload();
      const rc = panel.querySelector('#scCreate');
      if (rc) rc.onclick = async () => { try { const c = await api.hostRoom(choice.role, panel.querySelector('#scRoom').value); panel.querySelector('#scRoom').value = c; choice.room = c; choice.host = true; panel.querySelector('#scRoomNote').textContent = L('Code créé — donnez-le à l’autre poste.', 'Code created — give it to the other PC.'); } catch (e) { panel.querySelector('#scRoomNote').textContent = e.message; } };
      const ri = panel.querySelector('#scRoom'); if (ri) ri.oninput = () => { choice.room = ri.value; choice.host = false; };
      panel.querySelector('#scBack').onclick = () => (choice.role === 'regie' ? showLoge() : showBureau());
      const rh = panel.querySelector('#scReh'); if (rh) rh.onclick = () => enter(true);
      panel.querySelector('#scNext3').onclick = showPorte;
    });
  }
  function showPorte() {
    step = 'porte'; dots(); panel.classList.add('hide');
    go('porte', 1300, () => {
      doorAnim.to = 1.6;   // la porte s'ouvre, la lumière de scène entre dans la loge
      panel.classList.remove('hide');
      const ready = api.ready();
      panel.innerHTML = `<div class="kick">${L('Acte IV · Les coulisses', 'Act IV · Backstage')}</div><h2>${L('La salle est pleine. On vous attend.', 'The hall is full. They are waiting for you.')}</h2>
        <div class="row"><button class="btn" id="scBack">← ${L('Retour', 'Back')}</button><span class="note" id="scWait">${ready ? '' : L('La salle se prépare…', 'The hall is getting ready…')}</span>
        <button class="cta" id="scGo" ${ready ? '' : 'disabled'}>${choice.role === 'regie' ? L('Prendre la régie', 'Take the desk') : choice.role === 'listen' ? L('Entrer dans la salle', 'Enter the hall') : L('Entrer en scène', 'Walk on stage')}</button></div>`;
      panel.querySelector('#scBack').onclick = () => { doorAnim.to = 0; showMiroir(); };
      const goBtn = panel.querySelector('#scGo');
      if (!ready) { const iv = setInterval(() => { if (!alive) return clearInterval(iv); if (api.ready()) { clearInterval(iv); goBtn.disabled = false; const w = panel.querySelector('#scWait'); if (w) w.textContent = ''; } }, 300); }
      goBtn.onclick = () => enter(false);
    });
  }
  // ---------- entrée en scène : on franchit la porte, éclat de lumière, la salle apparaît ----------
  function enter(rehearsal) {
    panel.classList.add('hide'); tags.innerHTML = '';
    doorAnim.to = 1.6;
    api.apply(choice);                         // rôle, battue, niveau, salle… (avant le clic qui débloque le son)
    api.begin(choice, rehearsal);              // dans le geste utilisateur : son + caméra autorisés
    go('sortie', 900);
    setTimeout(() => { fade.style.opacity = 1; }, 350);
    setTimeout(() => { root.style.transition = 'opacity .6s'; root.style.opacity = 0; }, 1100);
    setTimeout(dispose, 1800);
  }
  function dispose() {
    alive = false; cancelAnimationFrame(raf); removeEventListener('resize', onResize);
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); }); });
    renderer.dispose(); try { renderer.forceContextLoss(); } catch (_) { } root.remove(); st0.remove();
    api.done && api.done();
  }
  // reprise après rechargement (changement d'œuvre) ou invitation : on reprend à l'étape demandée
  const from = api.resumeAt;
  if (from === 'miroir') { setShot(SHOTS.bureau); showMiroir(); } else showLoge();
  return { dispose };
}
