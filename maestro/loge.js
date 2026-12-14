/* =====================================================================
   LA LOGE DU CHEF — décor 3D du menu-scénario (inspiré de la loge de référence fournie)
   Papier peint damassé floqué, parquet en point de Hongrie, tapis persan, lambris à panneaux,
   corniches, appliques, coiffeuse à ampoules (vrai miroir), bureau à tiroirs et pieds tournés,
   chaise, lampe de banquier, roses, carafe, lunettes, montre de gousset, baguette, piano droit,
   tabouret, pendule, portemanteau avec queue-de-pie et souliers vernis, chesterfield et plaid,
   guéridon et plateau, cadres, porte à panneaux et couloir des coulisses.
   Coût maîtrisé : géométries fusionnées par matériau (≈ 60 appels de dessin), textures peintes
   une fois sur canvas (couleur + relief + brillance), 2 ombres (lampe + plafonnier), rendu à la
   demande dans scenario.js. Matériaux PBR uniquement (MeshStandard / MeshPhysical).
   ===================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { L } from '../js/i18n.js';

export const DX = -0.9;                       // axe de la coiffeuse (mur du fond, à gauche)
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const V2 = (a, b) => new THREE.Vector2(a, b);
const SERIF = '"Cormorant Garamond", "Playfair Display", Georgia, serif';
const REDRAW = [];                            // textures à repeindre quand les polices sont chargées

/* ---------- canvas → textures ---------- */
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, srgb = true, rep) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
function paint(w, h, draw, srgb = true, rep) {               // texture repeinte après chargement des polices
  const c = canvas(w, h, draw), t = tex(c, srgb, rep);
  REDRAW.push(() => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; });
  return t;
}
function normalOf(c, strength = 2, rep) {                     // relief (niveaux de gris) → normal map (Sobel, bords bouclés)
  const out = document.createElement('canvas'); out.width = c.width; out.height = c.height; normalInto(c, out, strength); return tex(out, false, rep);
}
function normalInto(c, out, strength) {
  const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data;
  const g = out.getContext('2d'), id = g.createImageData(w, h), d = id.data;
  for (let y = 0; y < h; y++) {
    const y0 = ((y - 1 + h) % h) * w, y1 = y * w, y2 = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const x0 = (x - 1 + w) % w, x2 = (x + 1) % w;
      const dx = (src[(y1 + x2) * 4] - src[(y1 + x0) * 4]) / 255 * strength, dy = (src[(y2 + x) * 4] - src[(y0 + x) * 4]) / 255 * strength;
      const l = Math.hypot(dx, dy, 1), i = (y1 + x) * 4;
      d[i] = (-dx / l * .5 + .5) * 255; d[i + 1] = (dy / l * .5 + .5) * 255; d[i + 2] = (1 / l * .5 + .5) * 255; d[i + 3] = 255;
    }
  }
  g.putImageData(id, 0, 0);
}

/* ---------- papier peint damassé (motif symétrique, couleur + relief du flocage) ---------- */
function damask(g, cx, cy, s, fill, line) {
  g.save(); g.translate(cx, cy); g.scale(s, s);
  for (const side of [1, -1]) {
    g.save(); g.scale(side, 1); g.fillStyle = fill;
    g.beginPath(); g.moveTo(0, -1); g.bezierCurveTo(.18, -.86, .2, -.66, .1, -.56); g.bezierCurveTo(.36, -.62, .56, -.42, .46, -.16);
    g.bezierCurveTo(.62, -.1, .66, .16, .5, .3); g.bezierCurveTo(.44, .56, .2, .7, 0, .94); g.lineTo(0, -1); g.fill();
    g.fillStyle = line;                                                       // évidement intérieur → anneau
    g.beginPath(); g.moveTo(0, -.46); g.bezierCurveTo(.24, -.4, .36, -.16, .3, .06); g.bezierCurveTo(.26, .3, .12, .46, 0, .6); g.lineTo(0, -.46); g.fill();
    g.fillStyle = fill;                                                       // fleur centrale + feuilles en volute
    g.beginPath(); g.ellipse(.11, .02, .07, .17, -.3, 0, 7); g.fill();
    g.beginPath(); g.moveTo(.02, .3); g.bezierCurveTo(.2, .26, .26, .42, .12, .5); g.bezierCurveTo(.08, .42, .05, .36, .02, .3); g.fill();
    g.beginPath(); g.moveTo(.5, .3); g.bezierCurveTo(.72, .44, .78, .7, .56, .8); g.bezierCurveTo(.62, .66, .6, .5, .5, .3); g.fill();
    g.beginPath(); g.moveTo(.46, -.16); g.bezierCurveTo(.7, -.3, .84, -.1, .74, .06); g.bezierCurveTo(.7, -.06, .62, -.12, .46, -.16); g.fill();
    g.beginPath(); g.arc(.78, .06, .045, 0, 7); g.fill(); g.beginPath(); g.arc(.58, .84, .04, 0, 7); g.fill();
    g.restore();
  }
  g.fillStyle = fill; g.beginPath(); g.arc(0, 0, .075, 0, 7); g.fill(); g.beginPath(); g.moveTo(0, -1.12); g.lineTo(.05, -1.02); g.lineTo(0, -.94); g.lineTo(-.05, -1.02); g.fill();
  g.restore();
}
function sprig(g, cx, cy, s, fill) {                                            // petit motif intercalaire
  g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = fill;
  for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.beginPath(); g.ellipse(0, -.32, .1, .26, 0, 0, 7); g.fill(); }
  g.beginPath(); g.arc(0, 0, .1, 0, 7); g.fill(); g.restore();
}
function wallpaperCanvas(mode) {
  return canvas(512, 512, (g, w, h) => {
    if (mode === 'color') {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#4a1119'); gr.addColorStop(.5, '#52141c'); gr.addColorStop(1, '#4a1119'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 4000; k++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,200,170'},${rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 1, 2); }
    } else { g.fillStyle = '#404040'; g.fillRect(0, 0, w, h); }
    const fill = mode === 'color' ? 'rgba(176,104,64,.42)' : '#d8d8d8', hole = mode === 'color' ? 'rgba(74,17,25,.92)' : '#505050';
    for (const [x, y] of [[256, 256], [0, 0], [512, 0], [0, 512], [512, 512]]) damask(g, x, y, 118, fill, hole);
    for (const [x, y] of [[0, 256], [512, 256], [256, 0], [256, 512]]) sprig(g, x, y, 46, fill);
  });
}

/* ---------- parquet en point de Hongrie (pavage exact : période 8 lames) ---------- */
function parquetCanvas(mode) {
  const W = 32, Lp = 128, S = 1024;
  return canvas(S, S, (g) => {
    g.fillStyle = mode === 'color' ? '#2a160b' : '#000'; g.fillRect(0, 0, S, S);
    const plank = (x, y, w, h, vert) => {
      const kx = ((x % S) + S) % S, ky = ((y % S) + S) % S; let s2 = (kx * 73856093 ^ ky * 19349663) >>> 0; const r = () => ((s2 = (s2 * 1103515245 + 12345) >>> 0) / 4294967296);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const X = x + ox, Y = y + oy; if (X > S || Y > S || X + w < 0 || Y + h < 0) continue;
        if (mode === 'color') {
          const t = r(), base = [96 + t * 46, 52 + t * 26, 24 + t * 12]; g.fillStyle = `rgb(${base.map(Math.round)})`; g.fillRect(X + .5, Y + .5, w - 1, h - 1);
          g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip();
          for (let k = 0; k < 9; k++) {                                          // veinage dans le sens de la lame
            g.strokeStyle = `rgba(${r() < .5 ? '40,18,6' : '190,130,80'},${.08 + r() * .14})`; g.lineWidth = .6 + r() * 1.6; g.beginPath();
            if (vert) { let xx = X + r() * w; g.moveTo(xx, Y); for (let yy = Y; yy <= Y + h; yy += 16) { xx += (r() - .5) * 2.4; g.lineTo(xx, yy); } }
            else { let yy = Y + r() * h; g.moveTo(X, yy); for (let xx = X; xx <= X + w; xx += 16) { yy += (r() - .5) * 2.4; g.lineTo(xx, yy); } }
            g.stroke();
          }
          g.restore();
        } else { g.fillStyle = '#e0e0e0'; g.fillRect(X + 1, Y + 1, w - 2, h - 2); }
        r(); r();
      }
    };
    for (let s = -10; s <= 10; s++) for (let k = -34; k <= 34; k++) {
      const x = k * W + s * Lp, y = k * W - s * Lp;
      if (x > S + Lp || y > S + Lp || x < -2 * Lp || y < -2 * Lp) continue;
      plank(x, y, Lp, W, false); plank(x, y + W, W, Lp, true);
    }
  });
}

/* ---------- tapis persan ---------- */
function rugCanvas() {
  return canvas(1024, 684, (g, w, h) => {
    const red = '#7d1d1f', navy = '#1c2645', cream = '#e6d6b4', gold = '#b8893a', teal = '#2d4f52';
    g.fillStyle = red; g.fillRect(0, 0, w, h);
    const band = (m, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(m, m, w - 2 * m, h - 2 * m); };
    g.fillStyle = navy; g.fillRect(14, 14, w - 28, h - 28); g.fillStyle = red; g.fillRect(84, 84, w - 168, h - 168);
    band(20, cream, 3); band(78, cream, 3); band(90, gold, 2);
    for (let x = 40; x < w - 30; x += 36) for (const y of [48, h - 48]) { g.fillStyle = x % 72 ? cream : gold; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 12, y); g.lineTo(x, y + 14); g.lineTo(x - 12, y); g.fill(); g.fillStyle = red; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    for (let y = 76; y < h - 60; y += 36) for (const x of [48, w - 48]) { g.fillStyle = y % 72 ? cream : gold; g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + 14, y); g.lineTo(x, y + 12); g.lineTo(x - 14, y); g.fill(); g.fillStyle = red; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    for (let k = 0; k < 160; k++) { const x = 110 + rnd() * (w - 220), y = 110 + rnd() * (h - 220); g.fillStyle = [cream, navy, gold, teal][k % 4]; g.globalAlpha = .55; g.beginPath(); for (let a = 0; a < 8; a++) g.ellipse(x, y, 7, 2.4, a * Math.PI / 4, 0, 7); g.fill(); g.globalAlpha = 1; }
    const med = (rx, ry, col) => { g.fillStyle = col; g.beginPath(); for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2, r = 1 + .12 * Math.cos(t * 8); g.lineTo(w / 2 + Math.cos(t) * rx * r, h / 2 + Math.sin(t) * ry * r); } g.fill(); };
    med(230, 150, navy); med(200, 128, cream); med(176, 110, red); med(120, 76, teal); med(84, 52, cream); med(52, 32, navy);
    g.fillStyle = gold; for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; g.beginPath(); g.ellipse(w / 2 + Math.cos(t) * 150, h / 2 + Math.sin(t) * 94, 10, 4, t, 0, 7); g.fill(); }
    for (const [cx, cy, sx, sy] of [[96, 96, 1, 1], [w - 96, 96, -1, 1], [96, h - 96, 1, -1], [w - 96, h - 96, -1, -1]]) {   // écoinçons
      g.fillStyle = navy; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + sx * 170, cy); g.quadraticCurveTo(cx + sx * 120, cy + sy * 40, cx + sx * 110, cy + sy * 110); g.quadraticCurveTo(cx + sx * 40, cy + sy * 120, cx, cy + sy * 170); g.fill();
      g.fillStyle = cream; g.beginPath(); g.arc(cx + sx * 50, cy + sy * 50, 16, 0, 7); g.fill();
    }
    for (let k = 0; k < 26000; k++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,240,220'},${rnd() * .07})`; g.fillRect(rnd() * w, rnd() * h, 1, 1); }  // laine
  });
}

/* ---------- bois (veinage), capitonnage, divers ---------- */
const woodCanvas = () => canvas(512, 512, (g, w, h) => {
  g.fillStyle = '#c09068'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) {
    const x = rnd() * w, a = .05 + rnd() * .14; g.strokeStyle = `rgba(${rnd() < .55 ? '70,30,10' : '240,200,150'},${a})`; g.lineWidth = .5 + rnd() * 2.4;
    g.beginPath(); let xx = x; g.moveTo(xx, 0); for (let y = 0; y <= h; y += 16) { xx += Math.sin(y * .02 + x) * 1.2 + (rnd() - .5) * 1.5; g.lineTo(xx, y); } g.stroke();
  }
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(40,16,6,${rnd() * .3})`; g.fillRect(rnd() * w, rnd() * h, 1, 2 + rnd() * 5); }
});
const tuftCanvas = () => canvas(256, 256, (g, w, h) => {        // capitonnage : losanges et boutons (relief)
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h);
  const pts = [[0, 0], [128, 0], [256, 0], [64, 128], [192, 128], [0, 256], [128, 256], [256, 256]];
  for (const [x, y] of pts) { const gr = g.createRadialGradient(x, y, 2, x, y, 70); gr.addColorStop(0, '#202020'); gr.addColorStop(.25, '#6a6a6a'); gr.addColorStop(1, 'rgba(154,154,154,0)'); g.fillStyle = gr; g.fillRect(x - 80, y - 80, 160, 160); }
  g.strokeStyle = 'rgba(40,40,40,.6)'; g.lineWidth = 3;
  for (const [a, b] of [[[0, 0], [64, 128]], [[64, 128], [128, 0]], [[128, 0], [192, 128]], [[192, 128], [256, 0]], [[0, 256], [64, 128]], [[64, 128], [128, 256]], [[128, 256], [192, 128]], [[192, 128], [256, 256]]]) { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  for (const [x, y] of pts) { g.fillStyle = '#d0d0d0'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
});
const blobCanvas = () => canvas(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(.55, '#888'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
const glowCanvas = () => canvas(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(.22, 'rgba(255,210,140,.45)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
const plaidCanvas = () => canvas(256, 256, (g, w, h) => {
  g.fillStyle = '#a8957a'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 4) { g.fillStyle = `rgba(120,100,80,${x % 32 < 4 ? .25 : .06})`; g.fillRect(x, 0, 2, h); }
  for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(120,100,80,${y % 32 < 4 ? .25 : .06})`; g.fillRect(0, y, w, 2); }
});
const clockCanvas = () => canvas(256, 256, (g, w) => {
  g.fillStyle = '#f1e8d2'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); g.strokeStyle = '#8a6a32'; g.lineWidth = 6; g.stroke();
  g.fillStyle = '#1b1510'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 26px ${SERIF}`;
  ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(t, 128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96); });
  g.strokeStyle = '#1b1510'; g.lineCap = 'round'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 44, 128 - 30); g.stroke();   // 19 h 55 : avant le concert
  g.lineWidth = 3.5; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 - 44, 128 - 62); g.stroke();
  g.fillStyle = '#8a6a32'; g.beginPath(); g.arc(128, 128, 7, 0, 7); g.fill();
});
function staves(g, x, y, w, h, n, ink = 'rgba(30,24,18,.8)') {   // portées + notes (partitions ouvertes)
  const gap = h / n;
  for (let s = 0; s < n; s++) {
    const y0 = y + s * gap + gap * .25; g.strokeStyle = ink; g.lineWidth = 1;
    for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x, y0 + l * gap * .09); g.lineTo(x + w, y0 + l * gap * .09); g.stroke(); }
    g.fillStyle = ink;
    for (let k = 0; k < 14; k++) { const nx = x + 30 + k * (w - 40) / 14 + rnd() * 6, ny = y0 + Math.round(rnd() * 8) * gap * .045; g.beginPath(); g.ellipse(nx, ny, gap * .05, gap * .036, -.4, 0, 7); g.fill(); g.fillRect(nx + gap * .045, ny - gap * .3, 1.4, gap * .3); }
    for (let k = 1; k < 4; k++) g.fillRect(x + k * w / 4, y0, 1.2, gap * .36);
  }
}

/* ---------- couverture de partition : cuir, dorure au fer, titre gaufré ---------- */
function fleuron(g, x, y, r, s) {
  g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s);
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(30, -4, 46, 14, 34, 28); g.bezierCurveTo(26, 36, 14, 28, 20, 20); g.moveTo(0, 0); g.bezierCurveTo(-4, 30, 14, 46, 28, 34); g.bezierCurveTo(36, 26, 28, 14, 20, 20); g.stroke();
  g.beginPath(); g.arc(20, 20, 4, 0, 7); g.fill(); g.beginPath(); g.ellipse(48, 4, 9, 3.5, .1, 0, 7); g.ellipse(4, 48, 3.5, 9, -.1, 0, 7); g.fill();
  g.restore();
}
function wrapText(g, text, maxW) { const words = text.split(' '), lines = []; let line = ''; for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t; } lines.push(line); return lines; }
function coverDraw(p, pal, mode) {
  return (g, w, h) => {
    const GOLD = mode === 'color' ? (() => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f6dc94'); gr.addColorStop(.45, '#c9963f'); gr.addColorStop(.6, '#f0d28a'); gr.addColorStop(1, '#a97a2e'); return gr; })() : mode === 'mask' ? '#fff' : mode === 'rough' ? '#5a5a5a' : '#3a3a3a';
    if (mode === 'color') {
      g.fillStyle = pal[0]; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 9000; k++) { const v = rnd(); g.fillStyle = `rgba(${v < .5 ? '0,0,0' : '255,230,200'},${rnd() * .07})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, .6 + rnd() * 1.8, 0, 7); g.fill(); }   // grain du cuir
      const vg = g.createRadialGradient(w / 2, h / 2, w * .2, w / 2, h / 2, w * .85); vg.addColorStop(0, 'rgba(255,255,255,.06)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
      g.fillStyle = pal[1]; g.fillRect(0, 0, 46, h);                                                       // dos en toile
    } else { g.fillStyle = mode === 'mask' ? '#000' : mode === 'rough' ? '#fff' : '#808080'; g.fillRect(0, 0, w, h); if (mode === 'height') { g.fillStyle = '#6a6a6a'; g.fillRect(44, 0, 4, h); } }
    g.strokeStyle = GOLD; g.fillStyle = GOLD;
    g.lineWidth = 5; g.strokeRect(80, 40, w - 120, h - 80); g.lineWidth = 2; g.strokeRect(94, 54, w - 148, h - 108);
    g.lineWidth = 2.5; for (const [x, y, r] of [[94, 54, 0], [w - 54, 54, Math.PI / 2], [w - 54, h - 54, Math.PI], [94, h - 54, -Math.PI / 2]]) fleuron(g, x, y, r, 1.35);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const cx = (w + 46) / 2;
    g.font = `600 22px Inter, sans-serif`; const comp = (p.composer || 'Philharmonie Luxembourg').toUpperCase(); g.fillText(comp.split('').join(' ').slice(0, 60), cx, 190);
    g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 150, 222); g.lineTo(cx - 14, 222); g.moveTo(cx + 14, 222); g.lineTo(cx + 150, 222); g.stroke(); g.beginPath(); g.moveTo(cx, 212); g.lineTo(cx + 10, 222); g.lineTo(cx, 232); g.lineTo(cx - 10, 222); g.fill();
    const ty = 300, th = 340; g.lineWidth = 3; g.beginPath(); g.roundRect ? g.roundRect(cx - 250, ty, 500, th, 26) : g.rect(cx - 250, ty, 500, th); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.roundRect ? g.roundRect(cx - 238, ty + 12, 476, th - 24, 20) : g.rect(cx - 238, ty + 12, 476, th - 24); g.stroke();
    let fs = 70; g.font = `italic 600 ${fs}px ${SERIF}`; let lines = wrapText(g, p.title, 420);
    while (lines.length > 3 && fs > 40) { fs -= 6; g.font = `italic 600 ${fs}px ${SERIF}`; lines = wrapText(g, p.title, 420); }
    const y0 = ty + th / 2 - (lines.length - 1) * fs * .55 + fs * .32;
    lines.slice(0, 4).forEach((l, k) => {
      if (mode === 'color') { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(l, cx + 2, y0 + k * fs * 1.1 + 3); g.fillStyle = GOLD; }
      g.fillText(l, cx, y0 + k * fs * 1.1);
    });
    g.font = `italic 500 30px ${SERIF}`; g.fillText(p.subtitle || '', cx, ty + th + 70);
    // lyre stylisée
    const ly = h - 290; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 34, ly + 60); g.bezierCurveTo(cx - 70, ly + 10, cx - 30, ly - 40, cx - 26, ly - 60); g.moveTo(cx + 34, ly + 60); g.bezierCurveTo(cx + 70, ly + 10, cx + 30, ly - 40, cx + 26, ly - 60); g.moveTo(cx - 34, ly + 60); g.lineTo(cx + 34, ly + 60); g.stroke();
    g.lineWidth = 1.5; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(cx + k * 9, ly - 30); g.lineTo(cx + k * 9, ly + 58); g.stroke(); } g.beginPath(); g.arc(cx, ly + 76, 8, 0, 7); g.fill();
    g.font = `600 20px Inter, sans-serif`; g.fillText(L('PARTITION D’ORCHESTRE', 'FULL ORCHESTRAL SCORE').split('').join(' '), cx, h - 140);
    g.font = `italic 500 24px ${SERIF}`; g.fillText('Philharmonie Luxembourg · ' + L('Concert de Noël', 'Christmas Concert'), cx, h - 100);
  };
}
function coverMaterial(p, i) {
  const pal = [['#16233f', '#0d1426'], ['#4a1218', '#2a0a0d'], ['#1d3a2a', '#0f2016']][i % 3];
  const W = 768, H = 1024;
  const color = paint(W, H, coverDraw(p, pal, 'color')), mask = paint(W, H, coverDraw(p, pal, 'mask'), false), rough = paint(W, H, coverDraw(p, pal, 'rough'), false);
  const hc = canvas(W, H, coverDraw(p, pal, 'height')), normal = normalOf(hc, 3.2);
  REDRAW.push(() => { const g = hc.getContext('2d'); g.clearRect(0, 0, W, H); coverDraw(p, pal, 'height')(g, W, H); normalInto(hc, normal.image, 3.2); normal.needsUpdate = true; });
  return new THREE.MeshPhysicalMaterial({ map: color, metalnessMap: mask, metalness: 1, roughnessMap: rough, roughness: .8, specularIntensity: .45, normalMap: normal, normalScale: new THREE.Vector2(.9, .9), sheen: .12, sheenColor: new THREE.Color(0x6a4a3a), sheenRoughness: .6, envMapIntensity: 1.2 });
}
const titlePage = p => paint(512, 700, (g, w, h) => {
  g.fillStyle = '#d9cdb0'; g.fillRect(0, 0, w, h); for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(120,90,50,${rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.fillStyle = '#21180f'; g.textAlign = 'center'; g.font = `600 13px Inter, sans-serif`; g.fillText((p.composer || '').toUpperCase(), w / 2, 70);
  g.font = `italic 600 34px ${SERIF}`; wrapText(g, p.title, 400).slice(0, 3).forEach((l, k) => g.fillText(l, w / 2, 130 + k * 38));
  g.font = `italic 500 16px ${SERIF}`; g.fillText(p.subtitle || '', w / 2, 260);
  staves(g, 50, 300, w - 100, 360, 4);
});
const marbled = () => canvas(256, 256, (g, w, h) => {
  g.fillStyle = '#1b2438'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 90; k++) { g.strokeStyle = ['#b8893a', '#7d1d1f', '#e6d6b4', '#2d4f52'][k % 4]; g.globalAlpha = .35; g.lineWidth = 1 + rnd() * 3; g.beginPath(); let x = rnd() * w, y = 0; g.moveTo(x, y); while (y < h) { y += 8; x += Math.sin(y * .05 + k) * 6; g.lineTo(x, y); } g.stroke(); }
  g.globalAlpha = 1;
});
const edgeCanvas = () => canvas(64, 256, (g, w, h) => { g.fillStyle = '#efe6d0'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(110,90,60,${.1 + rnd() * .15})`; g.fillRect(0, y, w, 1); } });

/* ---------- affiche / programme encadrés ---------- */
const programme = (pieces) => paint(420, 580, (g, w, h) => {
  g.fillStyle = '#efe4c8'; g.fillRect(0, 0, w, h); for (let k = 0; k < 3000; k++) { g.fillStyle = `rgba(120,80,40,${rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.strokeStyle = '#3a2a18'; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36); g.lineWidth = 1; g.strokeRect(26, 26, w - 52, h - 52);
  g.fillStyle = '#2a1c10'; g.textAlign = 'center'; g.font = `600 13px Inter, sans-serif`; g.fillText('PHILHARMONIE  LUXEMBOURG', w / 2, 70);
  g.font = `italic 600 40px ${SERIF}`; g.fillText(L('Concert de Noël', 'Christmas Concert'), w / 2, 126);
  g.font = `500 15px ${SERIF}`; g.fillText(L('Grand Auditorium · 20 heures', 'Grand Auditorium · 8 pm'), w / 2, 156);
  g.beginPath(); g.moveTo(80, 180); g.lineTo(w - 80, 180); g.stroke();
  g.font = `600 12px Inter, sans-serif`; g.fillText(L('AU PROGRAMME', 'PROGRAMME'), w / 2, 214);
  Object.values(pieces).forEach((p, i) => { g.font = `italic 600 22px ${SERIF}`; wrapText(g, p.title, w - 90).slice(0, 2).forEach((l, k) => g.fillText(l, w / 2, 256 + i * 96 + k * 24)); g.font = `500 13px ${SERIF}`; g.fillText(p.subtitle || '', w / 2, 256 + i * 96 + 52); });
  g.font = `italic 500 18px ${SERIF}`; g.fillText(L('Direction : vous', 'Conductor: you'), w / 2, h - 70);
});

/* ---------- utilitaires de construction ---------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function T(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  _s.set(...(typeof s === 'number' ? [s, s, s] : s)); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
  return geo.applyMatrix4(_m);
}
const B = (w, h, d, x, y, z, rx, ry, rz) => T(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const RB = (w, h, d, r, x, y, z, rx, ry, rz) => T(new RoundedBoxGeometry(w, h, d, 3, r), x, y, z, rx, ry, rz);
const C = (rt, rb, h, x, y, z, rx, ry, rz, seg = 20) => T(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz);
const LA = (pts, x, y, z, seg = 24, s = 1) => T(new THREE.LatheGeometry(pts.map(([a, b]) => V2(Math.max(a, .0005), b)), seg), x, y, z, 0, 0, 0, s);
function mesh(geos, mat, parent, cast = true, recv = true) {
  let list = Array.isArray(geos) ? geos : [geos];
  if (list.length > 1 && list.some(g => !g.index)) list = list.map(g => (g.index ? g.toNonIndexed() : g));   // RoundedBox n'est pas indexée
  list.forEach(g => { if (g.morphAttributes && Object.keys(g.morphAttributes).length) g.morphAttributes = {}; });
  const m = new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], mat); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m;
}
const turned = (h, r) => [[.55, 0], [.8, .015], [.8, .05], [.5, .08], [.45, .22], [.85, .3], [1, .34], [.7, .4], [.55, .62], [.6, .8], [.85, .86], [.9, .93], [.75, .97], [.75, 1]].map(([a, b]) => [a * r, b * h]);

/* =====================================================================
   CONSTRUCTION DE LA LOGE
   ===================================================================== */
export function buildLoge(scene, { pieces, mobile, AFFICHE, AFFICHE2 }) {
  REDRAW.length = 0;
  const loader = new THREE.TextureLoader();
  const photo = url => { const t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const woodTex = tex(woodCanvas(), true, [1, 1]); woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  const wpC = wallpaperCanvas('color'), wpH = wallpaperCanvas('height');
  const pqC = parquetCanvas('color'), pqH = parquetCanvas('height');
  const M = {
    wall: new THREE.MeshStandardMaterial({ map: tex(wpC, true, [17, 6]), normalMap: normalOf(wpH, 1.6, [17, 6]), normalScale: new THREE.Vector2(.7, .7), roughness: .78 }),
    floor: new THREE.MeshPhysicalMaterial({ map: tex(pqC, true, [2.7, 2.7]), normalMap: normalOf(pqH, 2.5, [2.7, 2.7]), roughness: .48, clearcoat: .35, clearcoatRoughness: .3 }),
    rug: new THREE.MeshPhysicalMaterial({ map: tex(rugCanvas()), roughness: .95, sheen: 1, sheenColor: new THREE.Color(0x7a4a3a), sheenRoughness: .7 }),
    mahogany: new THREE.MeshPhysicalMaterial({ map: woodTex, color: 0x6e321c, roughness: .4, clearcoat: .6, clearcoatRoughness: .22 }),
    panel: new THREE.MeshPhysicalMaterial({ map: woodTex, color: 0x6a3420, roughness: .48, clearcoat: .35, clearcoatRoughness: .3 }),
    dark: new THREE.MeshPhysicalMaterial({ map: woodTex, color: 0x3a1c10, roughness: .45, clearcoat: .45 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xb8a690, roughness: .92 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd9b26a, metalness: 1, roughness: .26 }),
    brassDull: new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 1, roughness: .42 }),
    bulb: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 3.4, roughness: .3 }),
    shade: new THREE.MeshStandardMaterial({ color: 0xf2e2c4, emissive: 0xffc98a, emissiveIntensity: .55, roughness: .8, side: THREE.DoubleSide }),
    velvet: new THREE.MeshPhysicalMaterial({ color: 0x5e0c16, roughness: .85, sheen: 1, sheenColor: new THREE.Color(0xb03848), sheenRoughness: .42, normalMap: (() => { const t = normalOf(tuftCanvas(), 4); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 2); return t; })() }),
    velvetPlain: new THREE.MeshPhysicalMaterial({ color: 0x5e0c16, roughness: .85, sheen: 1, sheenColor: new THREE.Color(0xb03848), sheenRoughness: .42 }),
    beige: new THREE.MeshPhysicalMaterial({ color: 0x9a7552, roughness: .85, sheen: .8, sheenColor: new THREE.Color(0xe8c8a0) }),
    plaid: new THREE.MeshPhysicalMaterial({ map: tex(plaidCanvas(), true, [2, 2]), roughness: .95, sheen: .6, sheenColor: new THREE.Color(0xd8c8b0), sheenRoughness: .6, side: THREE.DoubleSide }),
    cloth: new THREE.MeshPhysicalMaterial({ color: 0x0b0b0f, roughness: .78, sheen: 1, sheenColor: new THREE.Color(0x3a3a48), sheenRoughness: .5 }),
    satin: new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: .25, sheen: 1, sheenColor: new THREE.Color(0x707080), sheenRoughness: .2 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: .55 }),
    patent: new THREE.MeshPhysicalMaterial({ color: 0x040404, roughness: .25, clearcoat: 1, clearcoatRoughness: .05 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .04, metalness: 0, transparent: true, opacity: .22, envMapIntensity: 2.2, depthWrite: false, side: THREE.DoubleSide }),
    water: new THREE.MeshPhysicalMaterial({ color: 0xdfeef0, roughness: .02, transparent: true, opacity: .25, depthWrite: false }),
    rose: new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: .65, side: THREE.DoubleSide }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x2e4a24, roughness: .6 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xefe5cc, roughness: .9 }),
    ivory: new THREE.MeshStandardMaterial({ color: 0xf3eee2, roughness: .32 }),
    ebony: new THREE.MeshPhysicalMaterial({ color: 0x0b0b0b, roughness: .3, clearcoat: .8 }),
    blob: new THREE.MeshStandardMaterial({ color: 0x000000, alphaMap: tex(blobCanvas(), false), transparent: true, opacity: .55, depthWrite: false }),
    case: new THREE.MeshPhysicalMaterial({ color: 0x14141a, roughness: .35, clearcoat: .8 }),
    alu: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: .35 }),
    curtain: new THREE.MeshPhysicalMaterial({ color: 0x2a0508, roughness: .85, sheen: 1, sheenColor: new THREE.Color(0xa04048), sheenRoughness: .45, side: THREE.DoubleSide }),
    stage: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#5a3a20'; g.fillRect(0, 0, w, h); const gr = g.createRadialGradient(w * .55, h * .4, 4, w * .55, h * .4, w * .8); gr.addColorStop(0, '#fff6dc'); gr.addColorStop(.35, '#ffd690'); gr.addColorStop(1, '#3a2410'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let k = 0; k < 18; k++) { const x = rnd() * w, y = rnd() * h * .5, r = 6 + rnd() * 18, b = g.createRadialGradient(x, y, 0, x, y, r); b.addColorStop(0, 'rgba(255,240,200,.9)'); b.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = b; g.fillRect(x - r, y - r, 2 * r, 2 * r); } })), emissiveIntensity: 2.2 })
  };
  const room = new THREE.Group(); scene.add(room);
  const add = (geo, mat, x, y, z, ry = 0, cast = false, parent = room) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const blob = (x, z, w, d, op = .55, ry = 0) => { const m = add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M.blob, x, .006, z, ry); m.material = op === .55 ? M.blob : Object.assign(M.blob.clone(), { opacity: op }); m.renderOrder = 1; return m; };

  /* --- pièce 6 × 3,2 × 6 m : sol, plafond, murs tendus de damas --- */
  add(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), M.floor, 0, 0, 0);
  add(new THREE.PlaneGeometry(6, 6).rotateX(Math.PI / 2), M.ceiling, 0, 3.2, 0);
  {   // plafond mouluré : double cadre en staff, rosettes d'angle et rosace autour du plafonnier
    const staff = new THREE.MeshStandardMaterial({ color: 0xc8b8a0, roughness: .86, side: THREE.DoubleSide });
    const fr = [];
    for (const [inset, w, h] of [[.55, .075, .032], [.72, .036, .02]]) {
      const L = 6 - 2 * inset, y = 3.2 - h / 2;
      fr.push(B(L, h, w, 0, y, -3 + inset), B(L, h, w, 0, y, 3 - inset), B(w, h, L, -3 + inset, y, 0), B(w, h, L, 3 - inset, y, 0));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fr.push(C(.055, .065, .022, sx * 2.28, 3.189, sz * 2.28, 0, 0, 0, 16));
    fr.push(LA([[.0, -.062], [.12, -.06], [.14, -.05], [.2, -.046], [.22, -.031], [.28, -.03], [.3, -.015], [.34, -.012], [.37, 0]], .2, 3.2, -.2, 40));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; fr.push(B(.05, .014, .02, .2 + Math.cos(a) * .25, 3.17, -.2 + Math.sin(a) * .25, 0, -a, 0)); }   // feuilles de la rosace
    mesh(fr, staff, room, false, true);
  }
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, 0, 2.15, -3);
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, -3, 2.15, 0, Math.PI / 2);
  add(new THREE.PlaneGeometry(6, 2.1), M.wall, 0, 2.15, 3, Math.PI);
  {                                                                                    // mur droit percé pour la porte
    const sh = new THREE.Shape([[-3, -1.05], [-.62, -1.05], [-.62, .17], [.62, .17], [.62, -1.05], [3, -1.05], [3, 1.05], [-3, 1.05]].map(([x, y]) => V2(x, y)));
    const g = new THREE.ShapeGeometry(sh), pa = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < pa.count; k++) uv.setXY(k, (pa.getX(k) + 3) / 6, (pa.getY(k) + 1.05) / 2.1);
    add(g, M.wall, 3, 2.15, 0, -Math.PI / 2);
  }
  /* --- lambris à panneaux, cimaise, plinthe, corniche (fusionnés par mur) --- */
  const wainscot = (len, cx, cz, ry, skip) => {                        // skip : [début, fin] de l'ouverture (porte)
    const geos = [], frames = [];
    const segs = skip ? [[-len / 2, skip[0]], [skip[1], len / 2]] : [[-len / 2, len / 2]];
    for (const [a, b] of segs) {
      const w = b - a, mid = (a + b) / 2;
      geos.push(B(w, 1.1, .025, mid, .55, .012), B(w, .05, .05, mid, 1.1, .025), B(w, .02, .035, mid, 1.06, .02), B(w, .13, .04, mid, .065, .02));
      const n = Math.max(1, Math.round(w / .78)), pw = w / n;
      for (let k = 0; k < n; k++) { const x = a + pw * (k + .5), fw = pw - .14, fh = .7, y = .6; frames.push(B(fw, .025, .018, x, y + fh / 2, .03), B(fw, .025, .018, x, y - fh / 2, .03), B(.025, fh, .018, x - fw / 2, y, .03), B(.025, fh, .018, x + fw / 2, y, .03), B(fw - .06, fh - .06, .012, x, y, .028)); }
    }
    for (const [a, b] of [[-len / 2, len / 2]]) { const w = b - a, mid = (a + b) / 2; geos.push(B(w, .06, .06, mid, 3.17, .03), B(w, .05, .1, mid, 3.115, .05), B(w, .035, .14, mid, 3.07, .07), B(w, .03, .03, mid, 2.98, .015)); }
    const grp = new THREE.Group(); grp.position.set(cx, 0, cz); grp.rotation.y = ry; room.add(grp);
    mesh(geos, M.panel, grp, false); mesh(frames, M.dark, grp, false);
  };
  wainscot(6, 0, -3, 0); wainscot(6, -3, 0, Math.PI / 2); wainscot(6, 0, 3, Math.PI); wainscot(6, 3, 0, -Math.PI / 2, [-.62, .62]);

  /* --- tapis persan --- */
  add(new THREE.BoxGeometry(3, .008, 2), M.rug, .35, .004, -.15).receiveShadow = true;

  /* --- coiffeuse : bureau à tiroirs, pieds tournés, miroir à ampoules --- */
  const desk = new THREE.Group(); desk.position.set(DX, 0, -2.55); room.add(desk);
  {
    const g = [B(2.0, .045, .78, 0, .785, 0), B(2.04, .02, .82, 0, .755, 0), B(1.86, .15, .66, 0, .67, 0)];
    for (const x of [-.92, .92]) for (const z of [-.33, .33]) g.push(LA(turned(.6, .035), x, 0, z, 16));
    mesh(g, M.mahogany, desk);
    const fronts = []; for (const x of [-.6, 0, .6]) fronts.push(B(.52, .11, .015, x, .67, .335));
    mesh(fronts, M.panel, desk);
    const pulls = []; for (const x of [-.6, 0, .6]) { pulls.push(T(new THREE.TorusGeometry(.03, .006, 8, 16, Math.PI), x, .675, .35, 0, 0, Math.PI)); pulls.push(C(.008, .008, .012, x - .03, .682, .345, Math.PI / 2), C(.008, .008, .012, x + .03, .682, .345, Math.PI / 2)); }
    mesh(pulls, M.brass, desk);
    blob(DX, -2.55, 2.4, 1.1, .5);
  }
  const mob = mobile;
  const MX = DX, MY = 1.62, MZ = -2.935;
  const mir = new Reflector(new THREE.PlaneGeometry(1.7, 1.08), { textureWidth: mob ? 512 : 1024, textureHeight: mob ? 324 : 648, color: 0xb9b2a8, clipBias: .003 });
  mir.position.set(MX, MY, MZ); room.add(mir);
  mesh([B(1.98, .1, .05, MX, MY + .59, -2.955), B(1.98, .1, .05, MX, MY - .59, -2.955), B(.1, 1.28, .05, MX - .94, MY, -2.955), B(.1, 1.28, .05, MX + .94, MY, -2.955), B(1.74, 1.12, .02, MX, MY, -2.975)], M.mahogany, room, false);
  mesh([B(1.76, .015, .012, MX, MY + .545, -2.928), B(1.76, .015, .012, MX, MY - .545, -2.928), B(.015, 1.1, .012, MX - .855, MY, -2.928), B(.015, 1.1, .012, MX + .855, MY, -2.928)], M.brass, room, false);
  {
    const bulbs = [], halo = new THREE.SpriteMaterial({ map: tex(glowCanvas()), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .5 });
    for (let k = 0; k < 9; k++) bulbs.push([MX - .8 + k * .2, MY + .59]); for (let k = 0; k < 6; k++) { bulbs.push([MX - .94, MY - .5 + k * .2]); bulbs.push([MX + .94, MY - .5 + k * .2]); }
    const bg = [], sock = [];
    bulbs.forEach(([x, y]) => { bg.push(T(new THREE.SphereGeometry(.038, 16, 12), x, y, -2.9)); sock.push(C(.022, .022, .03, x, y, -2.925, Math.PI / 2, 0, 0, 12)); const s = new THREE.Sprite(halo); s.scale.setScalar(.28); s.position.set(x, y, -2.88); s.userData.noAO = true; room.add(s); });
    mesh(bg, M.bulb, room, false, false); mesh(sock, M.brass, room, false);
  }
  const warm = new THREE.PointLight(0xffd7a0, 7, 6, 2); warm.position.set(MX, 1.75, -2.45); scene.add(warm);

  /* --- objets du bureau --- */
  const top = .808;
  const lamp = new THREE.Group(); lamp.position.set(DX - .78, top, -2.68); room.add(lamp);          // lampe de banquier à bras
  mesh([LA([[.0, 0], [.09, 0], [.09, .012], [.06, .02], [.02, .03], [.012, .05]], 0, 0, 0, 32), C(.008, .008, .4, 0, .24, 0), T(new THREE.SphereGeometry(.014, 12, 8), 0, .44, 0), C(.007, .007, .26, .06, .52, .06, .72, 0, -.72)], M.brass, lamp);
  const shadeG = new THREE.Group(); shadeG.position.set(.15, .56, .15); shadeG.rotation.set(-.45, 0, .55); lamp.add(shadeG);
  mesh([T(new THREE.SphereGeometry(.1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0, 0, 0, 0, 0, [1, .8, 1]), T(new THREE.TorusGeometry(.1, .005, 6, 32), 0, 0, 0, Math.PI / 2), C(.012, .012, .03, 0, .085, 0, 0, 0, 0, 10)], M.brass, shadeG);
  mesh(T(new THREE.SphereGeometry(.096, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, -.002, 0, 0, 0, 0, [1, .78, 1]), M.shade, shadeG, false, false);
  const spot = new THREE.SpotLight(0xffe1b0, 5, 4, .75, .6, 2); spot.position.set(DX - .58, top + .5, -2.58); spot.target.position.set(DX + .05, top, -2.38);
  spot.castShadow = true; spot.shadow.mapSize.set(mob ? 512 : 1024, mob ? 512 : 1024); spot.shadow.bias = -.0004; spot.shadow.normalBias = .02; scene.add(spot, spot.target);
  // vase de roses blanches, carafe et verres, lunettes, montre de gousset, baguette, cahier
  {
    const vx = DX + .7, vz = -2.78;
    mesh(LA([[.0, 0], [.04, 0], [.05, .03], [.035, .12], [.03, .16], [.045, .2], [.047, .205]], vx, top, vz, 28), M.glass, room, false, false);
    mesh(LA([[.0, 0], [.036, 0], [.044, .03], [.032, .11]], vx, top + .004, vz, 20), M.water, room, false, false);
    const petals = [], leaves = [], stems = [];
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2 + rnd(), r = k ? .05 + rnd() * .04 : 0, x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r, y = top + .27 + rnd() * .08 - r * .5;
      stems.push(C(.003, .003, y - top - .02, (x + vx) / 2, (y + top + .02) / 2, (z + vz) / 2, (z - vz) * 2, 0, -(x - vx) * 2, 6));
      for (let p = 0; p < 4; p++) petals.push(T(new THREE.SphereGeometry(.03 - p * .005, 10, 6, 0, Math.PI * 2, Math.PI - (1.6 - p * .12), 1.6 - p * .12), x, y - .006 * p, z, (rnd() - .5) * .5, rnd() * 6, (rnd() - .5) * .5, [1, .75, 1]));
      leaves.push(T(new THREE.SphereGeometry(.022, 8, 6), x + (rnd() - .5) * .05, y - .07, z + (rnd() - .5) * .05, rnd(), rnd() * 6, .6, [1, .18, .45]));
    }
    mesh(petals, M.rose, room); mesh(leaves.concat(stems), M.leaf, room);
    const cx = DX + .5, cz = -2.8;                                                    // carafe + verres
    mesh(LA([[.0, 0], [.045, 0], [.055, .04], [.05, .12], [.022, .18], [.02, .23], [.026, .245]], cx, top, cz, 28), M.glass, room, false, false);
    mesh(LA([[.0, 0], [.048, 0], [.054, .04], [.048, .11]], cx, top + .003, cz, 20), M.water, room, false, false);
    for (const [gx, gz] of [[cx + .13, cz + .05], [DX + .88, -2.5]]) mesh(LA([[0, 0], [.03, 0], [.034, .09], [.035, .092]], gx, top, gz, 20), M.glass, room, false, false);
    const sp = [T(new THREE.TorusGeometry(.022, .0018, 6, 24), DX + .6, top + .004, -2.6, Math.PI / 2), T(new THREE.TorusGeometry(.022, .0018, 6, 24), DX + .65, top + .004, -2.6, Math.PI / 2), T(new THREE.TorusGeometry(.008, .0015, 6, 10, Math.PI), DX + .625, top + .006, -2.6, 0, 0, 0)];
    sp.push(C(.0015, .0015, .12, DX + .58, top + .004, -2.54, Math.PI / 2, 0, .3, 6), C(.0015, .0015, .12, DX + .67, top + .004, -2.54, Math.PI / 2, 0, -.3, 6));
    mesh(sp, M.brass, room, false);
    mesh([C(.026, .026, .008, DX - .5, top + .004, -2.24, 0, 0, 0, 28), T(new THREE.TorusGeometry(.007, .0018, 6, 12), DX - .5, top + .006, -2.208, Math.PI / 2), T(new THREE.TorusGeometry(.012, .0015, 5, 14), DX - .47, top + .003, -2.18, Math.PI / 2)], M.brass, room);
    const face = new THREE.Mesh(new THREE.CircleGeometry(.022, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(clockCanvas()), roughness: .3 })); face.position.set(DX - .5, top + .0085, -2.24); room.add(face);
    const baton = new THREE.Group(); baton.position.set(DX + .42, top + .006, -2.24); baton.rotation.set(0, .5, -Math.PI / 2); room.add(baton);
    mesh(C(.0022, .004, .38, 0, .21, 0, 0, 0, 0, 10), M.white, baton); mesh(C(.009, .007, .06, 0, 0, 0, 0, 0, 0, 14), new THREE.MeshStandardMaterial({ color: 0x9b7650, roughness: .8 }), baton);
  }
  // chaise tapissée
  {
    const ch = new THREE.Group(); ch.position.set(DX + .55, 0, -1.85); ch.rotation.y = .35; room.add(ch);
    const legs = []; for (const x of [-.21, .21]) for (const z of [-.2, .2]) legs.push(LA(turned(.45, .022), x, 0, z, 12));
    legs.push(B(.44, .07, .03, 0, .41, -.21), B(.44, .07, .03, 0, .41, .21), B(.03, .07, .42, -.21, .41, 0), B(.03, .07, .42, .21, .41, 0));
    legs.push(C(.02, .018, .5, -.2, .7, .22, -.1, 0, 0, 10), C(.02, .018, .5, .2, .7, .22, -.1, 0, 0, 10), RB(.44, .07, .035, .015, 0, .94, .24, -.1, 0, 0), B(.36, .03, .02, 0, .62, .23, -.1));
    mesh(legs, M.mahogany, ch);
    mesh([RB(.46, .07, .46, .03, 0, .475, 0), RB(.34, .26, .03, .015, 0, .78, .21, -.1, 0, 0)], M.beige, ch);
    blob(DX + .55, -1.85, .7, .7, .45);
  }

  /* --- piano droit, tabouret, pendule, partition ouverte --- */
  {
    const pn = new THREE.Group(); pn.position.set(1.95, 0, -2.66); room.add(pn);
    const g = [B(1.46, .08, .6, 0, .04, 0), B(1.46, .64, .3, 0, .4, -.13), B(1.46, .56, .3, 0, 1.0, -.13), RB(1.52, .04, .36, .015, 0, 1.3, -.12), B(.06, .7, .6, -.7, .42, 0), B(.06, .7, .6, .7, .42, 0), B(1.4, .05, .32, 0, .7, .14), B(1.4, .11, .03, 0, .79, .02, -.25)];
    g.push(C(.035, .03, .62, -.66, .37, .25, 0, 0, 0, 14), C(.035, .03, .62, .66, .37, .25, 0, 0, 0, 14), B(.2, .02, .04, 0, .1, .02));
    g.push(B(.42, .02, .26, 0, .93, .07, -1.3), B(.42, .025, .02, 0, .835, .12));   // pupitre
    for (let k = 0; k < 3; k++) g.push(B(.38, .3, .012, -.45 + k * .45, .42, .023));      // panneaux bas
    mesh(g, M.mahogany, pn);
    const wk = [], bk = [];
    for (let i = 0; i < 52; i++) { const x = -.6 + i * .02308; wk.push(B(.0222, .018, .14, x, .735, .2)); if ([0, 2, 3, 5, 6].includes(i % 7) && i < 51) bk.push(B(.012, .016, .09, x + .0115, .75, .165)); }
    mesh(wk, M.ivory, pn); mesh(bk, M.ebony, pn);
    mesh([C(.012, .012, .06, -.06, .05, .12, Math.PI / 2, 0, 0, 8), C(.012, .012, .06, 0, .05, .12, Math.PI / 2, 0, 0, 8), C(.012, .012, .06, .06, .05, .12, Math.PI / 2, 0, 0, 8), T(new THREE.TorusGeometry(.03, .006, 6, 16, Math.PI), -.4, .79, .2, 0, 0, Math.PI), T(new THREE.TorusGeometry(.03, .006, 6, 16, Math.PI), .4, .79, .2, 0, 0, Math.PI)], M.brass, pn);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(.5, .32), new THREE.MeshStandardMaterial({ map: paint(512, 330, (g2, w, h) => { g2.fillStyle = '#eee4cb'; g2.fillRect(0, 0, w, h); g2.fillStyle = 'rgba(90,70,40,.25)'; g2.fillRect(w / 2 - 1, 0, 2, h); staves(g2, 16, 12, w / 2 - 30, h - 20, 5); staves(g2, w / 2 + 14, 12, w / 2 - 30, h - 20, 5); }), roughness: .9, side: THREE.DoubleSide }));
    sheet.position.set(0, .98, .085); sheet.rotation.x = -.27; pn.add(sheet);
    blob(1.95, -2.55, 1.9, .9, .55);
    // pendule (dessus du piano)
    const ck = new THREE.Group(); ck.position.set(1.45, 1.32, -2.72); room.add(ck);
    mesh([B(.22, .2, .1, 0, .1, 0), C(.11, .11, .1, 0, .2, 0, Math.PI / 2, 0, 0, 24), B(.26, .02, .12, 0, .01, 0)], M.dark, ck);
    mesh([T(new THREE.TorusGeometry(.068, .008, 8, 28), 0, .17, .052), C(.01, .01, .02, -.1, .01, .05, 0, 0, 0, 8), C(.01, .01, .02, .1, .01, .05, 0, 0, 0, 8)], M.brass, ck);
    const f = new THREE.Mesh(new THREE.CircleGeometry(.064, 32), new THREE.MeshStandardMaterial({ map: tex(clockCanvas()), roughness: .3 })); f.position.set(0, .17, .051); ck.add(f);
    // tabouret
    const st = new THREE.Group(); st.position.set(1.95, 0, -1.95); room.add(st);
    const sl = []; for (const x of [-.2, .2]) for (const z of [-.15, .15]) sl.push(LA(turned(.42, .02), x, 0, z, 12)); sl.push(B(.44, .05, .34, 0, .42, 0));
    mesh(sl, M.mahogany, st); mesh(RB(.46, .08, .36, .035, 0, .48, 0), M.velvetPlain, st);
    blob(1.95, -1.95, .7, .6, .45);
  }

  /* --- portemanteau : queue-de-pie, chemise, nœud papillon, souliers vernis --- */
  {
    const cs = new THREE.Group(); cs.position.set(.55, 0, -2.5); room.add(cs);
    const w = [LA([[.0, 0], [.03, 0], [.03, .02], [.018, .05], [.016, 1.7], [.022, 1.74], [.012, 1.82], [.0, 1.84]], 0, 0, 0, 16)];
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .4; w.push(C(.012, .016, .36, Math.cos(a) * .16, .07, Math.sin(a) * .16, 0, -a, Math.PI / 2 - .35, 8)); w.push(T(new THREE.TorusGeometry(.05, .008, 6, 12, Math.PI * 1.2), Math.cos(a) * .06, 1.72, Math.sin(a) * .06, 0, -a, Math.PI * .4)); }
    mesh(w, M.mahogany, cs);
    mesh([C(.008, .008, .42, 0, 1.6, .06, 0, 0, Math.PI / 2, 8), T(new THREE.TorusGeometry(.02, .004, 6, 12, Math.PI), 0, 1.64, .06)], M.brassDull, cs);   // cintre
    const coat = new THREE.Group(); coat.position.set(0, 0, .08); cs.add(coat);
    const torso = new THREE.LatheGeometry([[.2, 1.02], [.19, 1.06], [.18, 1.15], [.2, 1.3], [.22, 1.5], [.19, 1.57], [.04, 1.6]].map(([a, b]) => V2(a, b)), 28, -Math.PI * .82, Math.PI * 1.64); T(torso, 0, 0, 0, 0, 0, 0, [1, 1, .55]);
    const sleeves = [C(.055, .075, .5, -.21, 1.33, -.02, 0, 0, .06, 14), C(.055, .075, .5, .21, 1.33, -.02, 0, 0, -.06, 14)];
    const tails = [RB(.15, .58, .025, .01, -.08, .8, -.07, .05, 0, .04), RB(.15, .58, .025, .01, .08, .8, -.07, .05, 0, -.04)];
    mesh([torso, ...sleeves, ...tails], M.cloth, coat);
    mesh([B(.06, .26, .01, -.07, 1.42, .118, -.05, .35, .25), B(.06, .26, .01, .07, 1.42, .118, -.05, -.35, -.25)], M.satin, coat);
    mesh([B(.11, .42, .012, 0, 1.33, .113, -.05), C(.03, .03, .05, 0, 1.585, .04, 0, 0, 0, 12)], M.white, coat);
    mesh([T(new THREE.ConeGeometry(.022, .045, 4), -.024, 1.555, .125, 0, 0, Math.PI / 2), T(new THREE.ConeGeometry(.022, .045, 4), .024, 1.555, .125, 0, 0, -Math.PI / 2), T(new THREE.SphereGeometry(.009, 8, 6), 0, 1.555, .13)], M.white, coat);
    mesh([T(new THREE.SphereGeometry(.006, 6, 4), 0, 1.36, .122), T(new THREE.SphereGeometry(.006, 6, 4), 0, 1.28, .122), T(new THREE.SphereGeometry(.006, 6, 4), 0, 1.2, .122)], M.brass, coat);
    const sh = []; for (const x of [-.07, .07]) { sh.push(T(new THREE.SphereGeometry(.05, 16, 10), x, .035, .2, 0, 0, 0, [.75, .55, 2.1]), T(new THREE.SphereGeometry(.045, 12, 8), x, .06, .13, 0, 0, 0, [.8, .7, .9])); }
    mesh(sh, M.patent, cs);
    blob(.55, -2.45, .7, .7, .4);
  }

  /* --- chesterfield capitonné, plaid, guéridon et plateau --- */
  {
    const so = new THREE.Group(); so.position.set(2.45, 0, 1.72); so.rotation.y = -Math.PI / 2; room.add(so);
    const v = [RB(1.74, .3, .86, .04, 0, .22, 0), RB(1.38, .14, .64, .05, 0, .44, .06), RB(1.74, .46, .22, .07, 0, .6, -.32), RB(.22, .42, .86, .06, -.76, .5, 0), RB(.22, .42, .86, .06, .76, .5, 0)];
    v.push(C(.12, .12, .86, -.8, .72, 0, Math.PI / 2, 0, 0, 20), C(.12, .12, .86, .8, .72, 0, Math.PI / 2, 0, 0, 20), C(.12, .12, 1.74, 0, .84, -.32, 0, 0, Math.PI / 2, 20));
    mesh(v, M.velvet, so);
    const ft = []; for (const x of [-.78, .78]) for (const z of [-.34, .34]) ft.push(LA([[.03, 0], [.04, .02], [.035, .07]], x, 0, z, 10)); mesh(ft, M.dark, so);
    // plaid jeté sur l'accoudoir
    const pts = [[.25, .52], [.45, .53], [.58, .6], [.66, .78], [.76, .86], [.86, .84], [.93, .7], [.94, .5], [.93, .3]], seg = 10, geo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
    pts.forEach(([x, y], i) => { for (let j = 0; j <= seg; j++) { const z = -.28 + j * .056; pos.push(x - .02 * Math.sin(j * 1.3 + i), y + .015 * Math.sin(j * 2.1 + i * .7) + .005, z); uv.push(i / (pts.length - 1), j / seg); } });
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const pl = new THREE.Mesh(geo, M.plaid); pl.castShadow = pl.receiveShadow = true; so.add(pl);
    blob(2.45, 1.72, 1.1, 2.0, .6);
    const tb = new THREE.Group(); tb.position.set(1.45, 0, 2.15); room.add(tb);
    mesh([C(.3, .3, .03, 0, .56, 0, 0, 0, 0, 40), C(.31, .29, .025, 0, .535, 0, 0, 0, 0, 40), LA(turned(.5, .04), 0, .03, 0, 16)], M.mahogany, tb);
    const tl = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; tl.push(C(.015, .02, .3, Math.cos(a) * .13, .06, Math.sin(a) * .13, 0, -a, Math.PI / 2 - .25, 8)); } mesh(tl, M.mahogany, tb);
    mesh(LA([[.0, 0], [.18, 0], [.2, .01], [.205, .018], [.2, .02]], 0, .575, 0, 40), M.brass, tb);
    blob(1.45, 2.15, .8, .8, .45);
  }

  /* --- étui de violoncelle --- */
  {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(.22, 0, .25, .25, .18, .42); s.bezierCurveTo(.15, .5, .2, .62, .16, .78); s.bezierCurveTo(.12, 1.05, .06, 1.25, 0, 1.3); s.bezierCurveTo(-.06, 1.25, -.12, 1.05, -.16, .78); s.bezierCurveTo(-.2, .62, -.15, .5, -.18, .42); s.bezierCurveTo(-.25, .25, -.22, 0, 0, 0);
    const cs = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .22, bevelEnabled: true, bevelThickness: .04, bevelSize: .03, bevelSegments: 4, curveSegments: 24 }), new THREE.MeshPhysicalMaterial({ color: 0x1a1612, roughness: .6, clearcoat: .25, clearcoatRoughness: .4 }));
    cs.position.set(-2.55, .04, -2.86); cs.rotation.set(-.1, .15, 0); cs.castShadow = true; room.add(cs);
    blob(-2.55, -2.72, .6, .5, .4);
  }

  /* --- cadres : affiche du soir, photo de l'orchestre, programme, certificat --- */
  const frame = (map, w, h, x, y, z, ry, matte = .05) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
    mesh([B(w + matte * 2 + .08, .04, .035, 0, (h + matte * 2) / 2 + .02, 0), B(w + matte * 2 + .08, .04, .035, 0, -(h + matte * 2) / 2 - .02, 0), B(.04, h + matte * 2 + .08, .035, -(w + matte * 2) / 2 - .02, 0, 0), B(.04, h + matte * 2 + .08, .035, (w + matte * 2) / 2 + .02, 0, 0)], M.brassDull, g, false);
    if (matte) add(new THREE.PlaneGeometry(w + matte * 2, h + matte * 2), M.paper, 0, 0, .002, 0, false, g);
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: .5 }), 0, 0, .004, 0, false, g);
    const gl = add(new THREE.PlaneGeometry(w + matte * 2, h + matte * 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .06, roughness: .02, depthWrite: false }), 0, 0, .012, 0, false, g); gl.userData.noAO = true;
    return g;
  };
  frame(photo(AFFICHE), 1.7, .65, -2.97, 1.95, -.15, Math.PI / 2, .06);
  frame(photo(AFFICHE2), .78, .34, 1.95, 2.0, -2.97, 0, .05);
  frame(programme(pieces), .36, .5, -2.4, 1.85, -2.97, 0, .04);
  frame(programme(pieces), .3, .42, 2.97, 1.95, 1.72, -Math.PI / 2, .04);

  /* --- appliques murales (2 lumières sans ombre) --- */
  const sconce = (x, y, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
    mesh([C(.045, .045, .015, 0, 0, .008, Math.PI / 2, 0, 0, 24), C(.006, .006, .15, 0, .05, .05, .78, 0, 0, 8), C(.014, .018, .04, 0, .1, .1, 0, 0, 0, 12)], M.brass, g, false);
    mesh(LA([[.085, 0], [.06, .07], [.04, .13]], 0, .09, .1, 28), M.shade, g, false, false);
    const l = new THREE.PointLight(0xffc98a, 6, 5, 2); l.position.set(0, .16, .16); g.add(l);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(glowCanvas()), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .25 })); s.scale.setScalar(.42); s.position.set(0, .15, .12); g.add(s);
    return g;
  };
  sconce(.2, 1.95, -2.99, 0); sconce(2.75, 1.95, -2.99, 0);

  /* --- plafonnier : lumière générale qui pose les ombres de contact --- */
  const ceil = new THREE.SpotLight(0xffe2c0, 13, 9, 1.15, .9, 2); ceil.position.set(.2, 3.15, -.2); ceil.target.position.set(.2, 0, -.6);
  ceil.castShadow = true; ceil.shadow.mapSize.set(mob ? 512 : 1024, mob ? 512 : 1024); ceil.shadow.bias = -.0005; ceil.shadow.normalBias = .03; ceil.shadow.radius = 4; scene.add(ceil, ceil.target);
  mesh([LA([[.12, -.03], [.14, -.01], [.14, 0]], .2, 3.2, -.2, 32), C(.012, .012, .1, .2, 3.15, -.2, 0, 0, 0, 8)], M.brass, room, false);
  mesh(T(new THREE.SphereGeometry(.2, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), .2, 3.1, -.2, 0, 0, 0, [1, .5, 1]), new THREE.MeshStandardMaterial({ color: 0xf6ead6, emissive: 0xffdcae, emissiveIntensity: .9, roughness: .6 }), room, false, false);

  /* --- porte des coulisses (mur droit) : vantail à panneaux, poignée, plaque, couloir --- */
  const door = new THREE.Group(); door.position.set(2.97, 0, 0); room.add(door);
  mesh([B(.14, 2.36, .1, 0, 1.18, -.66), B(.14, 2.36, .1, 0, 1.18, .66), B(.14, .12, 1.42, 0, 2.36, 0), B(.04, .1, 1.46, -.08, 2.43, 0)], M.mahogany, door);
  const leaf = new THREE.Group(); leaf.position.set(0, 0, .58); door.add(leaf);
  {
    const lg = [B(.05, 2.26, 1.14, 0, 1.13, -.58)], fr = [];
    for (const [cy, h] of [[1.7, .9], [.6, .8]]) for (const cz of [-.85, -.31]) { for (const sd of [-.03, .03]) { fr.push(B(.02, h, .03, sd, cy, cz - .2), B(.02, h, .03, sd, cy, cz + .2), B(.02, .03, .43, sd, cy + h / 2, cz), B(.02, .03, .43, sd, cy - h / 2, cz)); } }
    mesh(lg, M.mahogany, leaf); mesh(fr, M.dark, leaf);
    mesh([C(.03, .03, .012, -.035, 1.05, -1.04, 0, 0, Math.PI / 2, 16), C(.008, .008, .12, -.06, 1.05, -.99, Math.PI / 2, 0, 0, 8), C(.03, .03, .012, .035, 1.05, -1.04, 0, 0, Math.PI / 2, 16), C(.008, .008, .12, .06, 1.05, -.99, Math.PI / 2, 0, 0, 8)], M.brass, leaf);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(.3, .12), new THREE.MeshStandardMaterial({ map: paint(256, 102, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f3d891'); gr.addColorStop(.5, '#b8893a'); gr.addColorStop(1, '#f0d08a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = '#6a4a18'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#2a1a08'; g.textAlign = 'center'; g.font = `italic 600 40px ${SERIF}`; g.fillText('★ Maestro', w / 2, 64); }), metalness: .7, roughness: .3 }));
    pl.position.set(-.03, 1.62, -.58); pl.rotation.y = -Math.PI / 2; leaf.add(pl);
  }
  // couloir des coulisses : rideau de velours, flight-case, lumière de la scène au bout
  add(new THREE.PlaneGeometry(1.6, 1.24).rotateX(-Math.PI / 2), M.floor, 3.8, .001, 0);
  add(new THREE.PlaneGeometry(1.6, 1.24).rotateX(Math.PI / 2), M.dark, 3.8, 2.32, 0);
  add(new THREE.PlaneGeometry(1.6, 2.32), M.dark, 3.8, 1.16, -.62); add(new THREE.PlaneGeometry(1.6, 2.32), M.dark, 3.8, 1.16, .62, Math.PI);
  {
    const cg = new THREE.PlaneGeometry(.6, 2.3, 40, 1), p = cg.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 42) * .03); cg.computeVertexNormals();
    add(cg, M.curtain, 4.45, 1.15, -.32, -Math.PI / 2);
    mesh([RB(.5, .45, .4, .02, 3.95, .225, .32)], M.case, room); mesh([B(.52, .02, .42, 3.95, .45, .32), B(.52, .02, .42, 3.95, .01, .32)], M.alu, room);
  }
  const beyond = add(new THREE.PlaneGeometry(1.24, 2.32), M.stage, 4.58, 1.16, 0, -Math.PI / 2);
  const stageLight = new THREE.PointLight(0xffd9a0, 0, 6, 2); stageLight.position.set(4.2, 1.7, 0); scene.add(stageLight);
  scene.add(new THREE.HemisphereLight(0xffe7c8, 0x2a1410, .16));

  /* --- partitions sur le bureau : livres reliés cuir qui s'ouvrent --- */
  const books = [], edge = tex(edgeCanvas()), endpaper = tex(marbled());
  Object.values(pieces).forEach((p, i) => {
    const n = Object.keys(pieces).length, x = DX - .25 * (n - 1) + i * .5 - .02;
    const g = new THREE.Group(); g.position.set(x, top, -2.47 + (i % 2) * .03); g.rotation.y = (i % 2 ? -.07 : .09); room.add(g);
    const cover = coverMaterial(p, i), plain = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(['#16233f', '#4a1218', '#1d3a2a'][i % 3]), roughness: .7, sheen: .35, sheenColor: new THREE.Color(0x6a4a3a) });
    const pagesM = new THREE.MeshStandardMaterial({ map: edge, roughness: .9 }), endM = new THREE.MeshStandardMaterial({ map: endpaper, roughness: .8 });
    const bot = new THREE.Mesh(new THREE.BoxGeometry(.3, .005, .4), plain); bot.position.y = .0025; bot.castShadow = bot.receiveShadow = true; g.add(bot);
    const blk = new THREE.Mesh(new THREE.BoxGeometry(.288, .026, .39), [pagesM, pagesM, M.paper, M.paper, pagesM, pagesM]); blk.position.set(.004, .018, 0); blk.castShadow = blk.receiveShadow = true; g.add(blk);
    const tp = new THREE.Mesh(new THREE.PlaneGeometry(.27, .37).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: titlePage(p), roughness: .9 })); tp.position.set(.006, .0312, 0); g.add(tp);
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(.019, .019, .4, 16, 1, false, Math.PI, Math.PI), plain); spine.rotation.x = Math.PI / 2; spine.position.set(-.15, .019, 0); spine.castShadow = true; g.add(spine);
    const pivot = new THREE.Group(); pivot.position.set(-.15, .0335, 0); g.add(pivot);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(.3, .005, .4), [plain, plain, cover, endM, plain, plain]); lid.position.x = .15; lid.castShadow = lid.receiveShadow = true; pivot.add(lid);
    g.userData = { piece: p.id, base: top, pivot, open: 0 }; books.push(g);
    blob(x, -2.47, .42, .52, .5, g.rotation.y);
  });

  const fontsReady = () => REDRAW.forEach(f => f());
  return { books, leaf, stageLight, fontsReady, M };
}
