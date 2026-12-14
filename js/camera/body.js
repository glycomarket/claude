/* =====================================================================
   CAMÉRA · LECTURE DU CORPS — module pur, sans navigateur
   Des points MediaPipe (mains : 21 points, squelette : 33 points, coordonnées de
   l'image NON miroir) aux grandeurs utiles au chef :
   - repère du corps (centre et largeur d'épaules), gardé 2 s si le squelette clignote ;
   - quelle main est la DROITE (baguette) et laquelle est la GAUCHE (expression) :
     poignets du squelette quand les épaules sont vues, sinon continuité d'une image à
     l'autre, sinon côté du corps ; une main seule qui bat est la baguette ;
   - point de la baguette (centre de la paume, ou poignet prolongé si la main est floue) ;
   - main gauche : forme (ouverte / poing / index / mi), hauteur, position latérale.
   Toutes les distances sont corrigées du format de l'image (x × largeur/hauteur).
   ===================================================================== */
const vis = p => !!p && (p.visibility ?? 1) > .5;
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// forme de la main : rapport (bout du doigt → poignet) / (jointure → poignet)
export function handShape(lm) {
  const w = lm[0]; let ext = 0, curl = 0; const exts = [];
  [[8, 5], [12, 9], [16, 13], [20, 17]].forEach(([tip, mcp]) => {
    const r = d2(lm[tip], w) / (d2(lm[mcp], w) + 1e-4); exts.push(r > 1.42); if (r > 1.42) ext++; if (r < 1.15) curl++;
  });
  if (curl >= 4 || (curl >= 3 && !exts[0])) return 'poing';
  if (exts[0] && !exts[1] && !exts[2] && !exts[3]) return 'index';
  if (ext >= 3) return 'ouverte';
  return 'mi';
}
const palm = lm => { let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { x += lm[i].x; y += lm[i].y; } return { x: x / 5, y: y / 5 }; };

export class BodyReader {
  constructor() { this.reset(); }
  reset() { this.frame = null; this.prev = { R: null, L: null }; this.off = null; this.unit = null; this.shapes = []; this.lone = []; this.lastT = 0; this.dtE = 0; }
  /* hands : [{ lm: 21 points, label: 'Left'|'Right' }] ; pose : 33 points ou null ; t : s ; aspect : largeur/hauteur ; swap : gaucher */
  read(hands, pose, t, aspect = 16 / 9, swap = false) {
    const A = p => p ? { x: p.x * aspect, y: p.y, visibility: p.visibility } : p;
    const P = pose ? pose.map(A) : null;
    const H = hands.map((h, i) => { const lm = h.lm.map(A); return { i, lm, label: h.label, c: palm(lm), size: d2(lm[0], lm[9]) }; });
    // squelette dans le sens du joueur (gaucher : rôles des bras échangés)
    const ls = P && P[11], rs = P && P[12], le = P && P[13], re = P && P[14], lw = P && P[15], rw = P && P[16];
    const nose = P && P[0];
    // squelette crédible seulement : épaules visibles, d'une largeur humaine (≥ 7 % de la hauteur d'image, même à 4 m) ET tête au-dessus (un squelette « fantôme » détecté sur une
    // main en gros plan donnait de faux poignets → la main qui bat était prise pour la gauche)
    const shoulders = vis(ls) && vis(rs) && d2(ls, rs) > .07 && vis(nose) && nose.y < (ls.y + rs.y) / 2 - .25 * d2(ls, rs);
    /* --- repère du corps --- */
    if (shoulders) {
      const b = { cx: (ls.x + rs.x) / 2, cy: (ls.y + rs.y) / 2, sw: Math.max(.05, d2(ls, rs)) }, F = this.frame;
      this.frame = F && t - F.t < 2 ? { cx: F.cx + (b.cx - F.cx) * .3, cy: F.cy + (b.cy - F.cy) * .3, sw: F.sw + (b.sw - F.sw) * .1, ls, rs, t, live: true, head: true } : { ...b, ls, rs, t, live: true, head: true };
    } else if (this.frame) { if (t - this.frame.t > 2) this.frame = null; else this.frame.live = false; }
    const body = this.frame;
    /* --- unité de longueur : largeur d'épaules, sinon ≈ 3,5 longueurs de paume --- */
    const u0 = body ? body.sw : H.length ? Math.max(...H.map(h => h.size)) * 3.5 : null;
    if (u0) this.unit = this.unit ? this.unit + (u0 - this.unit) * (body && body.live ? .15 : .05) : u0;
    const unit = this.unit || .3;
    /* --- quelle main est la droite ? --- */
    const wristOK = shoulders && (vis(lw) || vis(rw));
    const W = { R: swap ? lw : rw, L: swap ? rw : lw };
    // (fenêtre de continuité adaptée à la cadence : à 3 images/s, 0,6 s ne couvre même pas deux images)
    if (this.lastT && t > this.lastT) this.dtE = this.dtE ? this.dtE + (Math.min(1, t - this.lastT) - this.dtE) * .2 : Math.min(1, t - this.lastT);
    this.lastT = t;
    const win = Math.max(.6, 2.5 * (this.dtE || 0));
    const recent = k => this.prev[k] && t - this.prev[k].t < win ? this.prev[k] : null;
    const pR = recent('R'), pL = recent('L');
    const cost = (h, k) => {
      let c = 0;
      if (wristOK && vis(W[k])) c += d2(h.lm[0], W[k]) / unit;            // poignet du squelette : le plus sûr
      else if (wristOK) c += 1.2;
      const p = k === 'R' ? pR : pL; if (p) c += .5 * Math.min(1, d2(h.c, p) / unit);   // continuité (plafonnée : jamais de rôles bloqués à l'envers)
      // MediaPipe suppose une image miroir : « Left » = main droite de la personne (inversé pour un gaucher)
      const isR = (h.label === 'Left') !== swap; c += (isR === (k === 'R')) ? 0 : .15;
      // côté du corps (sans miroir, une main droite est à gauche de l'image)
      if (body) { const side = (h.c.x - body.cx) / body.sw * (swap ? -1 : 1); c += k === 'R' ? Math.max(0, side) * .25 : Math.max(0, -side) * .25; }
      return c;
    };
    const pair = (r, l) => cost(r, 'R') + cost(l, 'L') + ((swap ? r.c.x < l.c.x : r.c.x > l.c.x) ? .6 : 0);
    let right = null, left = null;
    if (H.length >= 2) {
      const [a, b] = H.slice(0, 2);
      if (pair(a, b) <= pair(b, a)) { right = a; left = b; } else { right = b; left = a; }
      this.lone = [];
    } else if (H.length === 1) {
      const h = H[0];
      // une seule main qui BAT (ampleur verticale nette sur 1,2 s), sans poignet droit visible : c'est la baguette
      // (main droite mal vue, cadrage serré, gaucher…) ; une main gauche immobile ne prend jamais la baguette
      this.lone.push({ t, y: h.c.y }); while (this.lone.length && t - this.lone[0].t > Math.max(1.2, 4 * (this.dtE || 0))) this.lone.shift();
      let lo = 9, hi = -9; for (const q of this.lone) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
      const beating = this.lone.length >= 3 && hi - lo > .35 * unit;            // (3 images suffisent : détection lente)
      const dR = pR ? d2(h.c, pR) / unit : 9, dL = pL ? d2(h.c, pL) / unit : 9;
      let isR;
      if (wristOK && (vis(W.R) || vis(W.L))) isR = cost(h, 'R') <= cost(h, 'L');   // poignets vus : ils décident
      else if (beating) isR = true;                                                  // la main qui bat est la baguette
      else isR = !(pL && dL < 1 && !(pR && dR <= dL));                               // c'était la main gauche à l'instant : elle le reste
      // (sinon, une main seule est la baguette : si c'est en fait la gauche, l'apparition de la droite remet les rôles
      // en place — ordre dans l'image, étiquettes et côté du corps l'emportent sur la continuité, plafonnée)
      if (isR) right = h; else left = h;
    } else this.lone = [];
    if (right) this.prev.R = { x: right.c.x, y: right.c.y, t };
    if (left) this.prev.L = { x: left.c.x, y: left.c.y, t };
    /* --- point de la baguette --- */
    const RW = W.R, RE = swap ? le : re;
    const armPt = wristOK && vis(RW) ? (() => { const k = vis(RE) ? .35 : 0; return { x: RW.x + (RW.x - (RE ? RE.x : RW.x)) * k, y: RW.y + (RW.y - (RE ? RE.y : RW.y)) * k }; })() : null;
    let baton = null;
    if (right) {
      baton = { x: right.c.x, y: right.c.y, src: 'main' };
      if (armPt) { const ox = baton.x - armPt.x, oy = baton.y - armPt.y; this.off = this.off ? { x: this.off.x * .8 + ox * .2, y: this.off.y * .8 + oy * .2 } : { x: ox, y: oy }; }
    } else if (armPt) baton = { x: armPt.x + (this.off ? this.off.x : 0), y: armPt.y + (this.off ? this.off.y : 0), src: 'bras' };
    /* --- main gauche --- */
    const LW = W.L;
    let lh = null;
    if (body && left) lh = (body.cy - left.c.y) / body.sw;                 // > 0 : au-dessus des épaules
    else if (body && wristOK && vis(LW)) lh = (body.cy - LW.y) / body.sw;
    else if (left) lh = (.55 - left.c.y) / Math.max(.12, unit * .6);
    if (lh !== null && !left && lh < -2.1) lh = null;                       // bras gauche relâché le long du corps
    // forme lissée : la forme la plus fréquente sur 0,25 s (une image mal lue ne change rien)
    let shape = null;
    if (left) {
      this.shapes.push({ t, s: handShape(left.lm) }); while (this.shapes.length && t - this.shapes[0].t > .25) this.shapes.shift();
      const n = {}; this.shapes.forEach(x => { n[x.s] = (n[x.s] || 0) + 1; }); shape = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    } else this.shapes.length = 0;
    // position latérale : bras tendu vers votre gauche = 0 … main passée devant le buste vers la droite = 1
    let lat = null;
    if (left || (wristOK && vis(LW))) {
      const p = left ? left.c : LW;
      lat = body ? ((body.cx - p.x) / body.sw + (swap ? .8 : 2.4)) / 3.2 : (1 - p.x / aspect - .5) * 1.4 + .5;
    }
    return {
      t, unit, body, wristOK, shoulders,
      right, left, baton, armPt,
      leftH: lh, leftShape: shape, leftLat: lat,
      // pour l'affichage et l'animation du chef (image miroir, 0..1)
      mirror: p => ({ x: 1 - p.x / aspect, y: p.y })
    };
  }
}
