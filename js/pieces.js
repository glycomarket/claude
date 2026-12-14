/* =====================================================================
   RÉPERTOIRE — chaque morceau décrit son enregistrement, sa grille de temps
   (instants des temps en secondes), sa mesure, ses pupitres et son effectif.
   La grille de temps est ce qui permet à l'orchestre de suivre la baguette
   à n'importe quel tempo, y compris quand le morceau change de tempo.
   ===================================================================== */
import POINTILLE_BEATS from '../music/pointille/beats.js';
import { L } from './i18n.js';

function regularBeats(t0, beat, n, back = 0) { const out = []; for (let i = -back; i < n; i++) out.push(+(t0 + i * beat).toFixed(4)); return out; }

export const PIECES = {
  valse: {
    id: 'valse', title: 'La Valse de Noël', subtitle: L('Valse · 3/4 · ♩ = 180', 'Waltz · 3/4 · ♩ = 180'), composer: L('Enregistrement de l’orchestre', 'Orchestra recording'),
    info: L('Orchestre symphonique · env. 2 min', 'Symphony orchestra · approx. 2 min'),
    url: 'valse.mp3', meter: 3, oneUnit: 3,            // « battue à 1 temps » = une mesure par geste
    // grille mesurée : 1er temps fort à 11,798 s, mesure = 0,99846 s
    beats: regularBeats(11.798, 0.99846 / 3, 3 * 125, 33), downbeat: 33,
    synth: true, layout: 'symphonic',
    sections: { violons: L('Violons', 'Violins'), bois: L('Bois', 'Woodwinds'), cuivres: L('Cuivres', 'Brass'), violoncelles: L('Violoncelles', 'Cellos') },
    colors: { violons: '#f2a65a', bois: '#7fd18c', cuivres: '#ffd35c', violoncelles: '#d98cff' },
    iso: { violons: [650, 7000], bois: [480, 3200], cuivres: [170, 1100], violoncelles: [35, 330] }
  },
  pointille: {
    id: 'pointille', title: 'Une heureuse histoire écrite en pointillé…', subtitle: 'Brass band · 4/4 · ♩ ≈ 110 → 88 → 80', composer: L('Dorian Bedu — à Zoé', 'Dorian Bedu — for Zoé'),
    info: L('Dorian Bedu · en 3 parties · env. 5 min', 'Dorian Bedu · in 3 parts · approx. 5 min'),
    url: 'music/pointille/pointille.mp3', meter: 4, oneUnit: 1,  // un geste par temps
    beats: POINTILLE_BEATS, downbeat: 2, synth: false, layout: 'brass',   // intro en 2/4 (14 temps) puis 4/4
    sections: { violons: L('Trompettes', 'Trumpets'), bois: L('Cors', 'Horns'), cuivres: 'Trombones', violoncelles: L('Tuba & percus.', 'Tuba & perc.') },
    // pistes séparées → pupitres (noms de fichiers des instruments de la partition)
    stemMap: { violoncelles: /tuba|timbal|timpan|glock|tubular|cloche|caisse|snare|cymb|perc/, bois: /\bcor\b|cors|horn|\bcor[ _-]?en|cor ?\d/, cuivres: /trombon|euph|baryton/, violons: /tromp|trump|cornet|picc/ },
    colors: { violons: '#ffd35c', bois: '#f2a65a', cuivres: '#e8b552', violoncelles: '#d98cff' },
    iso: { violons: [700, 6000], bois: [300, 1500], cuivres: [150, 900], violoncelles: [30, 260] },
    parts: [[0, L('Partie 1 — la rencontre', 'Part 1 — the meeting')], [109.6, L('Partie 2 — les pointillés', 'Part 2 — the dotted lines')], [203, L('Partie 3 — le nouveau point', 'Part 3 — the new point')]],
    // partition : pages (images) et repères mesure → page / temps
    score: {
      pages: Array.from({ length: 18 }, (_, i) => `music/pointille/page-${String(i + 4).padStart(2, '0')}.jpg`),
      firstBar: [1, 11, 18, 26, 36, 42, 47, 57, 70, 78, 83, 87, 89, 91, 94, 97, 100, 105],
      anchors: [[1, 0.75], [52, 109.6], [86, 203], [109, 286.6]]
    }
  }
};

// Fichiers embarqués (version autonome « double-clic ») : chemin → URL blob ; sinon chemin tel quel
const blobs = {};
export function asset(p) {
  const A = window.__ASSETS; if (!A || !A[p]) return p;
  if (!blobs[p]) { const [head, b64] = A[p].split(','), bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); blobs[p] = URL.createObjectURL(new Blob([u], { type: head.slice(5, head.indexOf(';')) })); }
  return blobs[p];
}

// Chargement d'un GLB, avec repli sur une copie base64 « chemin.glb.json » (hébergements qui refusent le .glb)
export async function loadGLB(loader, p) {
  try { return await loader.loadAsync(asset(p)); }
  catch (e) {
    const r = await fetch(p + '.json'); if (!r.ok) throw e;
    const { b64 } = await r.json(), bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return loader.parseAsync(u.buffer, '');
  }
}

export function pieceFromURL() {
  const id = new URLSearchParams(location.search).get('piece');
  return PIECES[id] || PIECES.valse;
}

// Temps (s) → page de partition, par interpolation des repères mesure/temps
export function pageAt(piece, t) {
  const sc = piece.score; if (!sc) return -1;
  const a = sc.anchors; let bar = a[0][0];
  if (t >= a[a.length - 1][1]) bar = a[a.length - 1][0];
  else for (let i = 1; i < a.length; i++) if (t < a[i][1]) { const [b0, t0] = a[i - 1], [b1, t1] = a[i]; bar = b0 + (b1 - b0) * Math.max(0, t - t0) / (t1 - t0); break; }
  let p = 0; sc.firstBar.forEach((fb, i) => { if (bar >= fb) p = i; });
  return p;
}
