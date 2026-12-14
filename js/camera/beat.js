/* =====================================================================
   CAMÉRA · DÉTECTEUR DE TEMPS (ictus) — module pur, sans navigateur
   Principe « zigzag » : on suit le point le plus bas pendant la descente ; dès que la
   main est remontée d'un seuil (fraction de l'ampleur de VOS gestes récents), le point
   bas est confirmé et daté au moment réel où il a eu lieu (sommet de parabole sur les
   images voisines). Le calcul n'utilise que des positions, jamais une vitesse : il marche
   pareil à 8 ou à 60 images par seconde et une image floue isolée ne crée pas de faux temps.
   Unité des positions : largeur d'épaules (indépendant de la distance à la caméra).
   ===================================================================== */
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

export class BeatDetector {
  constructor(o = {}) {
    this.minTh = o.minTh ?? .1;          // remontée minimale pour confirmer un point bas (≈ 4 cm)
    this.relTh = o.relTh ?? .22;         // … ou 22 % de l'ampleur habituelle
    this.minDrop = o.minDrop ?? .16;     // descente minimale d'un vrai temps (≈ 6 cm)
    this.relDrop = o.relDrop ?? .3;      // … ou 30 % de l'ampleur habituelle
    this.maxGap = o.maxGap ?? .7;        // au-delà (main perdue), le geste repart de zéro
    this.drops = []; this.ivs = []; this.lastIctus = 0; this.amp = null; this.sens = 1;
    this.reset();
  }
  reset() { this.mode = 'up'; this.ext = null; this.extT = 0; this.topY = null; this.lastT = 0; this.lastY = 0; this.buf = []; this.src = null; }
  // ampleur de référence : médiane des dernières descentes, qui se relâche si vous ne battez plus
  ref(t) {
    const r = this.drops.length ? median(this.drops) : .6;
    const idle = this.lastIctus ? Math.max(0, t - this.lastIctus - 1.5) : 0;
    return Math.max(.2, r * Math.pow(.5, idle / 1.5));
  }
  // y : position verticale (vers le bas positive), t : secondes, src : 'main' | 'bras'
  // renvoie { t, drop } si un temps vient d'être confirmé, sinon null
  push(y, t, src = 'main') {
    if (!(t > this.lastT)) return null;
    const gap = this.lastT ? t - this.lastT : 9;
    // la main passe de la détection fine au poignet du squelette (flou de bougé) : un grand saut n'est pas un geste
    if (src !== this.src && this.ext !== null && Math.abs(y - this.lastY) > .45) { const d = y - this.lastY; this.ext += d; if (this.topY !== null) this.topY += d; this.buf.forEach(p => { p.y += d; }); }
    this.src = src;
    this.lastT = t; this.lastY = y;
    if (gap > this.maxGap || this.ext === null) { this.mode = 'up'; this.ext = y; this.extT = t; this.topY = y; this.buf = [{ t, y }]; return null; }
    this.buf.push({ t, y }); while (this.buf.length > 3 && t - this.buf[0].t > 1.2) this.buf.shift();
    const ref = this.ref(t), th = Math.max(this.minTh, this.relTh * ref) / this.sens;
    if (this.mode === 'down') {
      if (y >= this.ext) { this.ext = y; this.extT = t; return null; }
      if (this.ext - y < th) return null;
      // point bas confirmé : la main est remontée nettement
      const bottom = this.ext, bt = this.extT, drop = bottom - (this.topY ?? bottom);
      this.mode = 'up'; this.ext = y; this.extT = t;
      const minDrop = Math.max(this.minDrop, this.relDrop * ref) / this.sens;
      const iv = this.ivs.length ? median(this.ivs) : .6, cool = Math.max(.12, .3 * iv);
      if (drop < minDrop || bt - this.lastIctus < cool) return null;
      const tb = this.refine(bt);
      if (this.lastIctus && tb - this.lastIctus < 3) { this.ivs.push(tb - this.lastIctus); if (this.ivs.length > 5) this.ivs.shift(); }
      this.drops.push(drop); if (this.drops.length > 5) this.drops.shift();
      this.amp = this.amp == null ? drop : this.amp + (drop - this.amp) * .5;
      this.lastIctus = tb;
      return { t: tb, drop };
    }
    // montée : on suit le point haut ; une descente nette arme le détecteur
    if (y <= this.ext) { this.ext = y; this.extT = t; return null; }
    if (y - this.ext >= th) { this.topY = this.ext; this.mode = 'down'; this.ext = y; this.extT = t; }
    return null;
  }
  // instant du point bas affiné par une parabole sur l'image précédente et la suivante
  refine(tb) {
    const a = this.buf, i = a.findIndex(p => p.t === tb);
    if (i <= 0 || i >= a.length - 1) return tb;
    const p0 = a[i - 1], p1 = a[i], p2 = a[i + 1];
    const h0 = p1.t - p0.t, h1 = p2.t - p1.t;
    if (h0 <= 0 || h1 <= 0) return tb;
    // dérivées à gauche et à droite → sommet de la parabole passant par les trois points
    const d0 = (p1.y - p0.y) / h0, d1 = (p2.y - p1.y) / h1, c = (d1 - d0) / ((h0 + h1) / 2);
    if (c >= 0) return tb;
    const vMid = (d0 + d1) / 2 + c * (h0 - h1) / 4;    // pente au point p1
    return clampT(p1.t - vMid / c, p0.t, p2.t);
  }
}
const clampT = (v, a, b) => Math.max(a, Math.min(b, v));
