/* =====================================================================
   TRADUCTION DE LA MAQUETTE (interface d'origine, inchangée dans le source)
   En anglais, les textes français de la maquette (points de vue, caméra,
   console DMX…) sont remplacés à l'affichage par un dictionnaire ; les
   libellés que la maquette réécrit en direct (cue, écran, retour chef) sont
   suivis par un MutationObserver et retraduits par motifs.
   ===================================================================== */
import { LANG } from '../js/i18n.js';

const D = {
  'Grand Auditorium · 3D temps réel ·': 'Grand Auditorium · real-time 3D ·', 'sièges · rendu': 'seats · render',
  'Salle': 'Hall', 'Parterre': 'Stalls', 'Premier rang': 'Front row', 'Fond de salle': 'Back of hall', 'Loge': 'Box', 'Galerie': 'Gallery',
  'Régie': 'Control booth', 'Passerelle': 'Catwalk', 'Vue d’ensemble': 'Overview', 'Scène': 'Stage', 'Orchestre': 'Orchestra', 'Chef': 'Conductor',
  'Premier violon': 'Concertmaster', 'Cuivres': 'Brass', 'Piano': 'Piano', 'Orgue': 'Organ', 'Caméra': 'Camera', 'Visite cinématique': 'Cinematic tour',
  'Rotation lente': 'Slow orbit', 'Qualité :': 'Quality:', 'Photo 4K': '4K photo', 'Plein écran': 'Full screen', 'Mode TV': 'TV mode',
  'Console DMX': 'DMX console', 'Synergie': 'Synergy', 'Synchro…': 'Sync…', 'Synchro : seule': 'Sync: alone', 'Faders': 'Faders', 'Cue list': 'Cue list', 'Couleurs': 'Colours',
  'Gobos': 'Gobos', 'Écran': 'Screen', 'Masters': 'Masters', 'Grand': 'Grand', 'Master': 'Master', 'Faisceaux': 'Beams', 'Ouverture': 'Opening',
  'Fumée': 'Haze', 'Vitesse': 'Speed', 'Poursuites pupitres': 'Section follow spots', 'Cordes': 'Strings', 'Bois': 'Woodwinds', 'Timbales': 'Timpani',
  'Fondu': 'Fade', 'Ambre · Prisme fond': 'Amber · Prism back', 'Nuit étoilée': 'Starry night', 'Bleu · Étoiles · rotation': 'Blue · Stars · rotation',
  'Forêt enchantée': 'Enchanted forest', 'Vert · Feuillage · balayage': 'Green · Foliage · sweep', 'Cathédrale': 'Cathedral',
  'Ambre · Rosace · faisceaux serrés': 'Amber · Rose window · tight beams', 'Océan': 'Ocean', 'Cyan · Vagues · ballet': 'Cyan · Waves · ballet',
  'Feu': 'Fire', 'Orange · Nuages · rotation rapide': 'Orange · Clouds · fast rotation', 'Galaxie': 'Galaxy', 'Violet · Prisme · ballet': 'Violet · Prism · ballet',
  'Tutti plein feu': 'Full tutti', 'Blanc · sans gobo': 'White · no gobo', 'touches 6 à 0': 'keys 6 to 0', 'Nuit Bleue': 'Blue Night', 'Ambre Doré': 'Golden Amber',
  'Rouge Dramatique': 'Dramatic Red', 'Violet Électrique': 'Electric Violet', 'Blanc Scène': 'Stage White', 'Vert Forêt': 'Forest Green', 'Cyan Océan': 'Ocean Cyan',
  'Rose Magenta': 'Magenta Pink', 'Orange Feu': 'Fire Orange', 'Couleur libre': 'Free colour', 'Gobos & lyres': 'Gobos & moving heads', 'Étoiles': 'Stars',
  'Feuillage': 'Foliage', 'Rosace': 'Rose window', 'Vagues': 'Waves', 'Prisme': 'Prism', 'Nuages': 'Clouds', 'Sol scène': 'Stage floor', 'Orgue / fond': 'Organ / back',
  'Fixe': 'Fixed', 'Balayage': 'Sweep', 'Rotation': 'Rotation', 'Ballet': 'Ballet', 'Écran motorisé': 'Motorised screen', 'Descendre l’écran': 'Lower the screen',
  'Remonter l’écran': 'Raise the screen', 'Charger une photo': 'Load a photo', 'Retirer': 'Remove', 'Entrée': 'Enter', 'Espace': 'Space',
  '◀ ▶ changer de vue · Entrée : scène suivante · H : afficher la console': '◀ ▶ change view · Enter: next scene · H: show console',
  'Appui long (ou clic droit) sur l’image pour l’enregistrer.': 'Long press (or right-click) the image to save it.', 'Fermer': 'Close',
  'Ouverture des portes…': 'Doors opening…', 'Haute': 'High', 'Fluide': 'Smooth', 'Éco': 'Eco', 'Rendu…': 'Rendering…',
  'Points de vue': 'Viewpoints', 'Console lumière': 'Lighting console', 'Ralentir': 'Slower', 'Accélérer': 'Faster', 'Lumière salle': 'House lights',
  'Intensité gobos': 'Gobo intensity', 'Vitesse lyres': 'Moving-head speed', 'Zones projetées': 'Projected areas', 'Mouvement': 'Movement',
  'Qualité ajustée pour rester fluide': 'Quality adjusted to stay smooth', 'Concert en direct — suivez les indications du chef': 'Live concert — follow the conductor’s cues'
};
// libellés réécrits en direct par la maquette
const P = [
  [/^Cue — · Libre$/, 'Cue — · Free'], [/Libre/g, 'Free'], [/^Chef : /, 'Conductor: '], [/^Musique : /, 'Music: '], [/à l’écoute/g, 'listening'], [/concert à l’arrêt/g, 'concert stopped'],
  [/^Écran : /, 'Screen: '], [/déployé/g, 'down'], [/replié/g, 'up'], [/descend/g, 'lowering'], [/remonte/g, 'rising'], [/Photo active/g, 'Photo on'],
  [/Visuel par défaut/g, 'Default visual'], [/^Chef — /, 'Conductor — '], [/^Synchro : /, 'Sync: '], [/seule/g, 'alone'], [/connectée/g, 'connected'],
  [/Nuit étoilée|Forêt enchantée|Cathédrale|Océan|Galaxie|Tutti plein feu|Ouverture|Feu/g, m => D[m] || m]
];
const tr = t => {
  const k = t.trim(); if (!k) return t;
  if (D[k]) return t.replace(k, D[k]);
  let o = k; for (const [re, r] of P) o = o.replace(re, r);
  return o === k ? t : t.replace(k, o);
};
function walk(root) {
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  root.querySelectorAll && root.querySelectorAll('[aria-label],[title],[placeholder]').forEach(el => {
    for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v && D[v]) el.setAttribute(a, D[v]); }
  });
}
export function translateMaquette() {
  if (LANG !== 'en') return;
  const roots = ['.head', '#ui', '#toast', '#shot', '#load'].map(s => document.querySelector(s)).filter(Boolean);
  roots.forEach(walk);
  const mo = new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') { const v = tr(m.target.nodeValue); if (v !== m.target.nodeValue) m.target.nodeValue = v; }
      else m.addedNodes.forEach(n => { if (n.nodeType === 3) { const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } else if (n.nodeType === 1) walk(n); });
    }
  });
  roots.forEach(r => mo.observe(r, { subtree: true, childList: true, characterData: true }));
}
