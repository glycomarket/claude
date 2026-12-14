/* =====================================================================
   CAMÉRA · AFFICHAGE
   - Aperçu (coin de l'écran) : image miroir, bras du squelette, mains, point de la
     baguette, cadre de recherche des mains (zoom), jauge de nuance, bandeau des
     pupitres, JAUGE DE BATTUE (hauteur de la main, éclair à chaque temps reconnu)
     et ligne d'état « ce qu'il faut faire ».
   - Bandeau à l'écran (au-dessus des pupitres) : zone visée par la main gauche.
   - Lumière : luminosité moyenne de l'image, mesurée une fois par seconde.
   ===================================================================== */
import { S, SEC_NAME } from '../core.js';
import { L } from '../i18n.js';
import { C, ZONES, BEAT, camStatus } from './link.js';

const ARM = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24]];
const HC = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const vis = p => !!p && (p.visibility ?? 1) > .5;
let lumC = null, lumT = 0;
function measureLight(video, now) {
  if (now - lumT < 1 || !video || !video.videoWidth) return; lumT = now;
  try {
    lumC = lumC || Object.assign(document.createElement('canvas'), { width: 16, height: 12 });
    const c = lumC.getContext('2d', { willReadFrequently: true }); c.drawImage(video, 0, 0, 16, 12);
    const d = c.getImageData(0, 0, 16, 12).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
    C.light = s / (d.length / 4) / 255;
  } catch (_) { C.light = null; }
}

// hands / pose : coordonnées normalisées de l'image (non miroir) ; roi : cadre de recherche des mains
export function drawPreview(T, hands, pose, F) {
  const cc = document.getElementById('camCanvas'); if (!cc || !T.video) return;
  const c = cc.getContext('2d'), W = cc.width, H = cc.height, now = performance.now() / 1000;
  measureLight(T.video, now);
  c.save(); c.translate(W, 0); c.scale(-1, 1); try { c.drawImage(T.video, 0, 0, W, H); } catch (_) { } c.restore();
  c.fillStyle = 'rgba(20,4,8,.3)'; c.fillRect(0, 0, W, H);
  const X = p => (1 - p.x) * W, Y = p => p.y * H;
  if (T.roi) { c.strokeStyle = 'rgba(255,255,255,.18)'; c.setLineDash([4, 4]); c.lineWidth = 1; c.strokeRect((1 - T.roi.x - T.roi.w) * W, T.roi.y * H, T.roi.w * W, T.roi.h * H); c.setLineDash([]); }
  if (pose) {
    c.lineWidth = 4; c.lineCap = 'round';
    ARM.forEach(([a, b]) => {
      if (!vis(pose[a]) || !vis(pose[b])) return;
      const rightSide = [12, 14, 16].includes(a) || [12, 14, 16].includes(b);
      c.strokeStyle = (rightSide !== S.swap) ? 'rgba(241,198,107,.9)' : 'rgba(127,209,140,.9)';
      c.beginPath(); c.moveTo(X(pose[a]), Y(pose[a])); c.lineTo(X(pose[b]), Y(pose[b])); c.stroke();
    });
  }
  // mains : la baguette en or, l'autre en vert (rôles décidés par BodyReader)
  const rh = F && F.right && hands[F.right.i], lh = F && F.left && hands[F.left.i];
  const hand = (lm, col) => { c.strokeStyle = col; c.lineWidth = 1.5; HC.forEach(([a, b]) => { c.beginPath(); c.moveTo(X(lm[a]), Y(lm[a])); c.lineTo(X(lm[b]), Y(lm[b])); c.stroke(); }); };
  if (rh) hand(rh, '#f1c66b'); if (lh) hand(lh, '#7fd18c');
  if (F && F.baton) { const m = F.mirror(F.baton); c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 10; c.beginPath(); c.arc(m.x * W, m.y * H, 6, 0, 7); c.fill(); c.shadowBlur = 0; }
  // jauge de nuance (main gauche), à gauche
  c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(6, 26, 8, H - 60);
  if (C.dyn !== null) { const hh = (H - 60) * C.dyn, g = c.createLinearGradient(0, H - 34, 0, 26); g.addColorStop(0, '#8fb8ff'); g.addColorStop(.5, '#f1c66b'); g.addColorStop(1, '#ff5a4a'); c.fillStyle = g; c.fillRect(6, H - 34 - hh, 8, hh); }
  // jauge de battue, à droite : hauteur de la baguette, éclair à chaque temps reconnu
  const flash = Math.max(0, 1 - (now - (C.lastBeatT || -9)) / .35);
  c.fillStyle = `rgba(${Math.round(60 + 180 * flash)},${Math.round(40 + 160 * flash)},20,.55)`; c.fillRect(W - 14, 26, 8, H - 60);
  if (C.bat && F) { const yy = 26 + (H - 60) * Math.max(0, Math.min(1, F.mirror(C.bat).y)); c.fillStyle = BEAT.mode === 'down' ? '#ffe7a8' : '#fff'; c.fillRect(W - 17, yy - 2, 14, 4); }
  // bandeau des 5 zones (main gauche)
  const zs = ZONES(); c.font = '600 9px Jost,sans-serif'; c.textAlign = 'center';
  zs.forEach((z, i) => {
    const x0 = 18 + i * (W - 36) / 5, w = (W - 36) / 5 - 2, on = S.section === z, cur = C.zone === i && C.cursor != null;
    c.fillStyle = on ? 'rgba(127,209,140,.55)' : cur ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.35)'; c.fillRect(x0, 4, w, 16);
    if (cur && !on) { c.fillStyle = 'rgba(127,209,140,.7)'; c.fillRect(x0, 18, w * C.zoneProgress, 2); }
    c.fillStyle = '#fff'; c.fillText((SEC_NAME[z] || z).slice(0, 9), x0 + w / 2, 15);
  });
  if (C.cursor != null) { c.fillStyle = '#7fd18c'; c.beginPath(); c.arc(18 + C.cursor * (W - 36), 24, 4, 0, 7); c.fill(); }
  // ligne d'état : ce qu'il faut faire (sur fond, lisible)
  const st = camStatus(T, now);
  c.textAlign = 'left'; c.font = '600 11px Jost,sans-serif';
  const lbl = { poing: L('poing : COUPURE', 'fist: CUT-OFF'), ouverte: L('ouverte : nuance', 'open: dynamics'), mi: L('main gauche', 'left hand'), index: L('index : pupitre', 'index: section'), bras: L('bras gauche', 'left arm'), aucune: L('—', '—') }[C.lstate] || '';
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, H - 30, W, 30);
  c.fillStyle = '#7fd18c'; c.fillText(L('G : ', 'L: ') + lbl, 20, H - 18);
  c.textAlign = 'right'; c.fillStyle = '#f1c66b';
  c.fillText(C.bat ? L('D : battue', 'R: beat') + (C.bat.src === 'main' ? '' : L(' (bras)', ' (arm)')) + (C.beats ? ' · ' + C.beats : '') : L('D : —', 'R: —'), W - 20, H - 18);
  if (st.msg) {
    c.textAlign = 'center'; c.font = '600 10px Jost,sans-serif'; c.fillStyle = st.level >= 2 ? '#ffc8a0' : '#fff7e6';
    c.fillText(fit(c, st.msg, W - 12), W / 2, H - 5);
  }
}
const fit = (c, s, w) => { if (c.measureText(s).width <= w) return s; while (s.length > 4 && c.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };

/* Bandeau à l'écran (au-dessus des pupitres) : zone visée par la main gauche + coupure */
export function drawCameraHUD(g, W, H) {
  if (S.mode !== 'camera') return;
  const ui = document.getElementById('ui'), base = ui && !document.body.classList.contains('m-salle') ? ui.offsetHeight : 0;
  const zs = ZONES(), bw = Math.min(560, W * .7), x0 = (W - bw) / 2, y0 = H - base - 54, zw = bw / 5;
  g.save(); g.font = '600 12px Jost,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  zs.forEach((z, i) => {
    const on = S.section === z, cur = C.zone === i && C.cursor != null;
    g.fillStyle = on ? 'rgba(63,163,106,.75)' : cur ? 'rgba(255,240,210,.22)' : 'rgba(20,6,10,.55)';
    g.beginPath(); g.roundRect(x0 + i * zw + 2, y0, zw - 4, 26, 8); g.fill();
    if (cur && !on) { g.fillStyle = 'rgba(127,209,140,.9)'; g.fillRect(x0 + i * zw + 8, y0 + 22, (zw - 16) * C.zoneProgress, 3); }
    g.fillStyle = '#fbf1de'; g.fillText(z === 'tutti' ? 'Tutti' : SEC_NAME[z], x0 + i * zw + zw / 2, y0 + 13);
  });
  if (C.cursor != null) { g.fillStyle = '#7fd18c'; g.shadowColor = '#7fd18c'; g.shadowBlur = 10; g.beginPath(); g.arc(x0 + C.cursor * bw, y0 - 8, 6, 0, 7); g.fill(); g.shadowBlur = 0; }
  if (C.lstate === 'poing') { g.fillStyle = '#ffb4a8'; g.font = "italic 700 22px 'Cormorant Garamond',serif"; g.fillText(L('Coupure', 'Cut-off'), W / 2, y0 - 28); }
  g.restore();
}
