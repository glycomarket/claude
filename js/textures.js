/* =====================================================================
   TEXTURES PROCÉDURALES — couleur, normal maps (Sobel sur carte de hauteur)
   et roughness maps générées sur canvas, 1024×1024 pour les surfaces
   principales (parquet, velours, dorures, bois de lutherie).
   ===================================================================== */
import * as THREE from 'three';
import { seeded } from './core.js';

export const TEX = { aniso: 8 };
const cache = {};

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function wrap(t, rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); return t; }

export function canvasTex(w, h, draw, srgb = true) {
  const c = mkCanvas(w, h); draw(c.getContext('2d'), w, h);
  return fromCanvas(c, srgb);
}
export function fromCanvas(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = TEX.aniso; return t;
}

// Carte de hauteur (canvas en niveaux de gris) → normal map tangentielle (Sobel, bord périodique)
export function heightToNormal(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = mkCanvas(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * .5 + .5) * 255; d[i + 1] = (ny * .5 + .5) * 255; d[i + 2] = (nz * .5 + .5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return fromCanvas(out, false);
}

// Bruit de valeur périodique + fbm (pour pores, velours, craquelures)
function noiseField(n, seed) {
  const r = seeded(seed), g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const a = g[((yi % n + n) % n) * n + ((xi % n + n) % n)], b = g[((yi % n + n) % n) * n + (((xi + 1) % n + n) % n)];
    const c = g[(((yi + 1) % n + n) % n) * n + ((xi % n + n) % n)], e = g[(((yi + 1) % n + n) % n) * n + (((xi + 1) % n + n) % n)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
  };
}
function fbmCanvas(size, cells, oct, seed, map) {
  const c = mkCanvas(size, size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  const fields = []; for (let o = 0; o < oct; o++) fields.push(noiseField(cells << o, seed + o * 17));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = .5, tot = 0;
    for (let o = 0; o < oct; o++) { const f = (cells << o) / size; v += fields[o](x * f, y * f) * amp; tot += amp; amp *= .5; }
    const g = map(v / tot, x, y), i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return c;
}

/* ---------- Parquet verni de l'estrade ---------- */
export function parquet() {
  if (cache.parquet) return cache.parquet;
  const S = 1024, col = mkCanvas(S, S), hei = mkCanvas(S, S), rou = mkCanvas(S, S);
  const gc = col.getContext('2d'), gh = hei.getContext('2d'), gr = rou.getContext('2d');
  gh.fillStyle = '#b0b0b0'; gh.fillRect(0, 0, S, S); gr.fillStyle = '#4a4a4a'; gr.fillRect(0, 0, S, S);
  const rows = 8, rh = S / rows, r = seeded(77);
  for (let row = 0; row < rows; row++) {
    let x = -r() * 300;
    while (x < S) {
      const L = 280 + r() * 260, y0 = row * rh, tone = .85 + r() * .3;
      gc.fillStyle = `rgb(${118 * tone | 0},${64 * tone | 0},${31 * tone | 0})`; gc.fillRect(x, y0, L, rh);
      // veinage
      for (let k = 0; k < 22; k++) {
        const y = y0 + 3 + r() * (rh - 6), dark = r() < .55;
        gc.strokeStyle = dark ? `rgba(48,20,6,${.08 + r() * .2})` : `rgba(176,108,58,${.06 + r() * .16})`; gc.lineWidth = .8 + r() * 2.2;
        gc.beginPath(); gc.moveTo(x, y); const ph = r() * 6, fq = 40 + r() * 60, am = 1 + r() * 3;
        for (let s = 0; s <= L; s += 16) gc.lineTo(x + s, y + Math.sin(s / fq + ph) * am);
        gc.stroke();
        gh.strokeStyle = `rgba(${dark ? 140 : 200},${dark ? 140 : 200},${dark ? 140 : 200},.25)`; gh.lineWidth = 1; gh.stroke();
      }
      // nœuds du bois
      if (r() < .25) { const kx = x + r() * L, ky = y0 + rh * (.3 + r() * .4), rg = gc.createRadialGradient(kx, ky, 1, kx, ky, 16); rg.addColorStop(0, 'rgba(40,16,4,.8)'); rg.addColorStop(1, 'rgba(40,16,4,0)'); gc.fillStyle = rg; gc.beginPath(); gc.ellipse(kx, ky, 22, 9, 0, 0, 7); gc.fill(); }
      // usure du vernis (roughness)
      const wear = 50 + r() * 50; gr.fillStyle = `rgb(${wear | 0},${wear | 0},${wear | 0})`; gr.fillRect(x + 2, y0 + 2, L - 4, rh - 4);
      // joints
      gc.fillStyle = 'rgba(18,7,2,.9)'; gc.fillRect(x, y0, 3, rh);
      gh.fillStyle = '#202020'; gh.fillRect(x, y0, 3, rh);
      gr.fillStyle = '#c0c0c0'; gr.fillRect(x, y0, 3, rh);
      x += L;
    }
    gc.fillStyle = 'rgba(18,7,2,.9)'; gc.fillRect(0, row * rh, S, 3);
    gh.fillStyle = '#202020'; gh.fillRect(0, row * rh, S, 3);
    gr.fillStyle = '#c0c0c0'; gr.fillRect(0, row * rh, S, 3);
  }
  // micro-rayures du vernis
  for (let i = 0; i < 260; i++) { gr.strokeStyle = `rgba(150,150,150,${.15 + r() * .2})`; gr.lineWidth = .6; gr.beginPath(); const sx = r() * S, sy = r() * S; gr.moveTo(sx, sy); gr.lineTo(sx + (r() - .5) * 90, sy + (r() - .5) * 20); gr.stroke(); }
  return (cache.parquet = { map: fromCanvas(col), normalMap: heightToNormal(hei, 3), roughnessMap: fromCanvas(rou, false) });
}

/* ---------- Velours (fauteuils, robes, tapis) ---------- */
export function velvet() {
  if (cache.velvet) return cache.velvet;
  const h = fbmCanvas(512, 8, 5, 31, v => 120 + (v - .5) * 220);
  const rough = fbmCanvas(512, 6, 3, 41, v => 170 + (v - .5) * 120);
  const color = fbmCanvas(512, 6, 4, 53, v => 205 + (v - .5) * 90);
  return (cache.velvet = { map: wrap(fromCanvas(color)), normalMap: wrap(heightToNormal(h, 1.4)), roughnessMap: wrap(fromCanvas(rough, false)) });
}

/* ---------- Dorures (feuille d'or sur boiseries sculptées) ---------- */
export function gilded() {
  if (cache.gilded) return cache.gilded;
  const S = 1024, hei = mkCanvas(S, S), rou = mkCanvas(S, S), gh = hei.getContext('2d'), gr = rou.getContext('2d');
  gh.fillStyle = '#7a7a7a'; gh.fillRect(0, 0, S, S);
  // rinceaux d'acanthe stylisés : volutes en relief, perles, cannelures
  const cell = 256;
  for (let cy = 0; cy < S; cy += cell) for (let cx = 0; cx < S; cx += cell) {
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1, x0 = cx + cell / 2, y0 = cy + cell / 2;
      for (let w = 0; w < 9; w++) {
        gh.strokeStyle = `rgba(255,255,255,${.12 + w * .02})`; gh.lineWidth = 14 - w * 1.3;
        gh.beginPath();
        for (let t = 0; t < 4.6; t += .05) { const rr = 70 * Math.exp(-t * .38), x = x0 + s * (rr * Math.cos(t * 2) + 20), y = y0 + rr * Math.sin(t * 2) * .8; t ? gh.lineTo(x, y) : gh.moveTo(x, y); }
        gh.stroke();
      }
    }
    for (let i = 0; i < 16; i++) { const x = cx + 8 + i * 15, rg = gh.createRadialGradient(x, cy + 10, 1, x, cy + 10, 7); rg.addColorStop(0, '#fff'); rg.addColorStop(1, 'rgba(122,122,122,0)'); gh.fillStyle = rg; gh.fillRect(x - 7, cy + 3, 14, 14); }
  }
  gh.filter = 'blur(2px)'; gh.drawImage(hei, 0, 0); gh.filter = 'none';
  // feuille d'or : carrés de feuille légèrement décalés, craquelures, patine dans les creux
  const r = seeded(9);
  gr.fillStyle = '#5a5a5a'; gr.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 64) for (let x = 0; x < S; x += 64) { const v = 60 + r() * 50 | 0; gr.fillStyle = `rgb(${v},${v},${v})`; gr.fillRect(x + (r() - .5) * 6, y + (r() - .5) * 6, 64, 64); }
  for (let i = 0; i < 500; i++) { gr.strokeStyle = 'rgba(200,200,200,.35)'; gr.lineWidth = .8; gr.beginPath(); let x = r() * S, y = r() * S; gr.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - .5) * 26; y += (r() - .5) * 26; gr.lineTo(x, y); } gr.stroke(); }
  const color = mkCanvas(S, S), gc = color.getContext('2d');
  gc.fillStyle = '#d8ac55'; gc.fillRect(0, 0, S, S);
  gc.globalCompositeOperation = 'multiply'; gc.globalAlpha = .55; gc.drawImage(hei, 0, 0); gc.globalAlpha = 1; gc.globalCompositeOperation = 'source-over';
  return (cache.gilded = { map: wrap(fromCanvas(color)), normalMap: wrap(heightToNormal(hei, 2.5)), roughnessMap: wrap(fromCanvas(rou, false)) });
}

/* ---------- Bois de lutherie : érable flammé sous vernis ambré ---------- */
export function flamedMaple() {
  if (cache.maple) return cache.maple;
  const S = 1024, c = mkCanvas(S, S), g = c.getContext('2d'), hei = mkCanvas(S, S), gh = hei.getContext('2d'), r = seeded(1700);
  const base = g.createLinearGradient(0, 0, S, 0); base.addColorStop(0, '#9b4a17'); base.addColorStop(.5, '#c26a26'); base.addColorStop(1, '#9b4a17');
  g.fillStyle = base; g.fillRect(0, 0, S, S); gh.fillStyle = '#808080'; gh.fillRect(0, 0, S, S);
  // flammes : bandes ondulées perpendiculaires au fil
  for (let i = 0; i < 70; i++) {
    const y = r() * S, th = 6 + r() * 16, ph = r() * 6, a = .1 + r() * .22, light = r() < .5;
    g.fillStyle = light ? `rgba(255,190,110,${a})` : `rgba(70,24,4,${a})`;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin(x / 90 + ph) * 18 + Math.sin(x / 23 + ph * 2) * 4);
    for (let x = S; x >= 0; x -= 16) g.lineTo(x, y + th + Math.sin(x / 90 + ph) * 18 + Math.sin(x / 23 + ph * 2) * 4);
    g.fill();
  }
  // fil du bois (épicéa / érable) : lignes fines dans la longueur
  for (let i = 0; i < 180; i++) {
    const x = r() * S; g.strokeStyle = `rgba(60,22,4,${.05 + r() * .12})`; g.lineWidth = .6 + r() * 1.6;
    g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= S; y += 32) g.lineTo(x + Math.sin(y / 140 + i) * 3, y); g.stroke();
    gh.strokeStyle = 'rgba(40,40,40,.25)'; gh.lineWidth = 1; gh.stroke();
  }
  // vernis plus sombre vers les bords (patine)
  const v = g.createRadialGradient(S / 2, S / 2, S * .2, S / 2, S / 2, S * .72); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(40,10,0,.45)');
  g.fillStyle = v; g.fillRect(0, 0, S, S);
  return (cache.maple = { map: fromCanvas(c), normalMap: heightToNormal(hei, 1.2) });
}

/* ---------- Tissus : laine peignée des fracs, plissé ---------- */
export function wool() {
  if (cache.wool) return cache.wool;
  const S = 256, h = mkCanvas(S, S), g = h.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { const up = ((x + y) / 4) % 2; g.fillStyle = up ? '#a0a0a0' : '#606060'; g.fillRect(x, y, 4, 2); }
  return (cache.wool = { normalMap: wrap(heightToNormal(h, .8), [6, 6]) });
}
export function hairStrands() {
  if (cache.hair) return cache.hair;
  const S = 256, h = mkCanvas(S, S), g = h.getContext('2d'), r = seeded(5);
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 520; i++) { const x = r() * S, v = 60 + r() * 140 | 0; g.strokeStyle = `rgba(${v},${v},${v},.6)`; g.lineWidth = .7 + r() * 1.4; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - .5) * 8, S * .33, x + (r() - .5) * 8, S * .66, x + (r() - .5) * 4, S); g.stroke(); }
  return (cache.hair = { normalMap: wrap(heightToNormal(h, 2.2)) });
}
export function skinPores() {
  if (cache.skin) return cache.skin;
  const h = fbmCanvas(256, 32, 2, 88, v => 128 + (v - .5) * 120);
  return (cache.skin = { normalMap: wrap(heightToNormal(h, .6), [3, 3]) });
}
export function needles() {
  if (cache.needles) return cache.needles;
  const S = 512, c = mkCanvas(S, S), g = c.getContext('2d'), h = mkCanvas(S, S), gh = h.getContext('2d'), r = seeded(24);
  g.fillStyle = '#0d2e1a'; g.fillRect(0, 0, S, S); gh.fillStyle = '#404040'; gh.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, a = -Math.PI / 2 + (r() - .5) * 1.4, L = 10 + r() * 16, t = r();
    const cl = t < .3 ? '#1f5c34' : t < .7 ? '#174a2a' : '#2c6e3e';
    g.strokeStyle = cl; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    gh.strokeStyle = `rgba(230,230,230,${.4 + r() * .5})`; gh.lineWidth = 1.6; gh.stroke();
  }
  return (cache.needles = { map: wrap(fromCanvas(c)), normalMap: wrap(heightToNormal(h, 2.5)) });
}

export const glowTex = () => cache.glow || (cache.glow = canvasTex(128, 128, (g, w) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.22, 'rgba(255,236,190,.55)'); r.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
}, false));

/* ---------- Partitions : portées, clés de sol/fa, croches ligaturées,
   numéros de mesure, nuances et annotations au crayon ---------- */
export function sheetTexture(clefKind = 'treble', title = 'Violino I') {
  const key = 'sheet' + clefKind + title; if (cache[key]) return cache[key];
  const W = 2048, H = 1280, c = mkCanvas(W, H), g = c.getContext('2d'), r = seeded(title.length * 97 + clefKind.length);
  // papier ivoire, grain et pliure centrale
  g.fillStyle = '#f7eed8'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(120,90,40,${r() * .05})`; g.fillRect(r() * W, r() * H, 2, 2); }
  const fold = g.createLinearGradient(W / 2 - 70, 0, W / 2 + 70, 0); fold.addColorStop(0, 'rgba(0,0,0,0)'); fold.addColorStop(.5, 'rgba(110,70,20,.26)'); fold.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fold; g.fillRect(W / 2 - 70, 0, 140, H);
  const ink = '#1a1209';
  g.fillStyle = ink; g.textAlign = 'center';
  g.font = 'italic 600 50px Georgia,serif'; g.fillText('La Valse de Noël', W * .25, 84);
  g.font = 'italic 30px Georgia,serif'; g.fillText('Tempo di valse   ♩. = 60', W * .25, 126);
  g.textAlign = 'left'; g.font = 'bold 30px Georgia,serif'; g.fillText(title, 64, 84);
  const treble = (x, y, sp) => { // clé de sol
    g.save(); g.strokeStyle = ink; g.lineWidth = sp * .32; g.lineCap = 'round'; g.beginPath();
    g.moveTo(x + sp * .9, y + sp * 5.2); g.bezierCurveTo(x + sp * .2, y + sp * 5.6, x - sp * .1, y + sp * 4.6, x + sp * .6, y + sp * 4.2);
    g.lineTo(x + sp * 1.1, y - sp * 1.6); g.bezierCurveTo(x + sp * 1.4, y - sp * 2.6, x + sp * 2.2, y - sp * 1.2, x + sp * 1.2, y + sp * .4);
    g.bezierCurveTo(x - sp * .2, y + sp * 1.6, x - sp * .4, y + sp * 3.4, x + sp * 1.1, y + sp * 3.5);
    g.bezierCurveTo(x + sp * 2.2, y + sp * 3.5, x + sp * 2.2, y + sp * 2, x + sp * 1.1, y + sp * 2.1);
    g.bezierCurveTo(x + sp * .5, y + sp * 2.2, x + sp * .5, y + sp * 2.9, x + sp * 1, y + sp * 3);
    g.stroke(); g.beginPath(); g.arc(x + sp * .7, y + sp * 5.1, sp * .35, 0, 7); g.fillStyle = ink; g.fill(); g.restore();
  };
  const bass = (x, y, sp) => { // clé de fa
    g.save(); g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = sp * .35; g.lineCap = 'round';
    g.beginPath(); g.arc(x + sp * .55, y + sp * 1.05, sp * .42, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x + sp * .3, y + sp * .9); g.bezierCurveTo(x + sp * .6, y - sp * .3, x + sp * 2.6, y - sp * .2, x + sp * 2.3, y + sp * 1.4); g.bezierCurveTo(x + sp * 2.1, y + sp * 2.6, x + sp * 1.2, y + sp * 3.2, x + sp * .2, y + sp * 3.7); g.stroke();
    g.beginPath(); g.arc(x + sp * 3.0, y + sp * .5, sp * .2, 0, 7); g.fill(); g.beginPath(); g.arc(x + sp * 3.0, y + sp * 1.5, sp * .2, 0, 7); g.fill(); g.restore();
  };
  let bar = 1;
  for (let pg = 0; pg < 2; pg++) {
    const x0 = pg * W / 2 + 64, x1 = x0 + W / 2 - 128;
    for (let row = 0; row < 7; row++) {
      const sp = 15, y = (pg ? 110 : 200) + row * (pg ? 160 : 148);
      g.strokeStyle = '#2a2016'; g.lineWidth = 1.8;
      for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0, y + l * sp); g.lineTo(x1, y + l * sp); g.stroke(); }
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x0, y + 4 * sp); g.stroke();
      clefKind === 'bass' ? bass(x0 + 10, y, sp) : treble(x0 + 10, y, sp);
      let x = x0 + 74;
      // armure : deux dièses (ré majeur)
      g.font = 'bold 34px Georgia,serif'; g.fillStyle = ink;
      [[0, clefKind === 'bass' ? 1.5 : 0], [16, clefKind === 'bass' ? 3 : 1.5]].forEach(([dx, st]) => g.fillText('♯', x + dx, y + st * sp + 12));
      x += 40;
      if (row === 0 && !pg) { g.font = 'bold 32px Georgia,serif'; g.fillText('3', x, y + 28); g.fillText('4', x, y + 58); x += 30; }
      g.font = 'italic 20px Georgia,serif'; g.fillStyle = '#3a2a18'; g.fillText(String(bar), x0, y - 16);
      const bars = 4, bw = (x1 - x) / bars;
      for (let b = 0; b < bars; b++, bar++) {
        const bx = x + b * bw; g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(bx + bw, y); g.lineTo(bx + bw, y + 4 * sp); g.stroke();
        const kind = r(); // blanche pointée, noire + croches ligaturées, ou trois noires
        const notes = kind < .25 ? [[0, 3, 'dh']] : kind < .6 ? [[0, 1, 'q'], [1, .5, 'e'], [1.5, .5, 'e'], [2, 1, 'q']].slice(0, 4) : [[0, 1, 'q'], [1, 1, 'q'], [2, 1, 'q']];
        let beam = null;
        notes.forEach(([beat, , typ]) => {
          const nx = bx + 22 + beat * (bw - 40) / 3, step = Math.floor(r() * 9) - 1, ny = y + 4 * sp - step * sp / 2, up = step < 4;
          g.save(); g.translate(nx, ny); g.rotate(-.35); g.beginPath(); g.ellipse(0, 0, sp * .68, sp * .48, 0, 0, 7);
          g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 2.4;
          if (typ === 'dh') { g.stroke(); } else g.fill(); g.restore();
          if (typ === 'dh') { g.beginPath(); g.arc(nx + sp * 1.1, ny - (step % 2 ? 0 : sp * .5), 3, 0, 7); g.fill(); }
          const sx = nx + (up ? sp * .62 : -sp * .62), sy1 = ny + (up ? -sp * 3.4 : sp * 3.4);
          g.lineWidth = 2; g.beginPath(); g.moveTo(sx, ny); g.lineTo(sx, sy1); g.stroke();
          for (let l = step; l < 0; l += 2) { const ly = y + 4 * sp + (Math.floor((-l + 1) / 2)) * sp; g.beginPath(); g.moveTo(nx - sp, ly); g.lineTo(nx + sp, ly); g.stroke(); }
          for (let l = step; l > 9; l -= 2) { const ly = y - (Math.floor((l - 9) / 2)) * sp; g.beginPath(); g.moveTo(nx - sp, ly); g.lineTo(nx + sp, ly); g.stroke(); }
          if (typ === 'e') { if (!beam) beam = [sx, sy1]; else { g.lineWidth = 6; g.beginPath(); g.moveTo(beam[0], beam[1]); g.lineTo(sx, sy1); g.stroke(); beam = null; } }
        });
        // liaisons
        if (r() < .3) { g.lineWidth = 2; g.beginPath(); g.moveTo(bx + 20, y + 5 * sp + 6); g.quadraticCurveTo(bx + bw / 2, y + 7 * sp, bx + bw - 20, y + 5 * sp + 6); g.stroke(); }
      }
      g.fillStyle = ink;
      if (r() < .5) { g.font = 'italic bold 30px Georgia,serif'; g.fillText(['p', 'mf', 'f', 'pp', 'mp'][Math.floor(r() * 5)], x0 + 90 + r() * 500, y + 4 * sp + 50); }
      if (r() < .35) { g.font = 'italic 26px Georgia,serif'; g.fillText(['cresc.', 'dolce', 'rit.', 'a tempo', 'espress.'][Math.floor(r() * 5)], x0 + 120 + r() * 520, y + 4 * sp + 52); }
      // annotations au crayon (graphite gris, légèrement tremblées)
      g.strokeStyle = 'rgba(80,80,86,.62)'; g.fillStyle = 'rgba(70,70,76,.7)';
      if (r() < .45) { g.lineWidth = 2.2; const cx = x0 + 160 + r() * 600, cy = y + 2 * sp; g.beginPath(); g.ellipse(cx, cy, 34, 24, .2, 0, 6.1); g.stroke(); }
      if (r() < .6) { g.font = 'italic 26px "Segoe Script","Bradley Hand","Comic Sans MS",cursive'; g.fillText(['V', '⊓', '1', '2', '4', 'respirer', 'regarder le chef !', 'souple', '♩ avec la harpe'][Math.floor(r() * 9)], x0 + 100 + r() * 640, y - 20); }
      if (r() < .3) { g.lineWidth = 2; g.beginPath(); const ax = x0 + 200 + r() * 500; g.moveTo(ax, y - 34); g.lineTo(ax + 40, y - 34); g.lineTo(ax + 30, y - 42); g.stroke(); }
    }
  }
  g.fillStyle = 'rgba(80,60,30,.55)'; g.font = '22px Georgia,serif'; g.textAlign = 'center'; g.fillText('— 2 —', W * .25, H - 30); g.fillText('— 3 —', W * .75, H - 30);
  const map = fromCanvas(c);
  // éclairage de la lampe de pupitre « cuit » dans l'émissif : plus fort en haut, cône doux
  const e = mkCanvas(512, 320), ge = e.getContext('2d');
  ge.drawImage(c, 0, 0, 512, 320);
  ge.globalCompositeOperation = 'multiply';
  const lg = ge.createRadialGradient(256, -60, 40, 256, -60, 440); lg.addColorStop(0, '#fff'); lg.addColorStop(.6, '#a08a70'); lg.addColorStop(1, '#2a2018');
  ge.fillStyle = lg; ge.fillRect(0, 0, 512, 320);
  const emissiveMap = fromCanvas(e);
  return (cache[key] = { map, emissiveMap });
}
