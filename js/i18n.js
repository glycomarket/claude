/* =====================================================================
   LANGUE — français / anglais
   ?lang=fr|en (le site en ligne le transmet), sinon le dernier choix du joueur,
   sinon la langue du navigateur (anglais si elle n'est pas le français).
   Usage : L('Texte français', 'English text') — les deux langues côte à côte,
   au plus près du code qui les affiche.
   ===================================================================== */
const q = new URLSearchParams(location.search);
let saved = null;
try { saved = localStorage.getItem('maestro-lang'); } catch (_) { }
const nav = ((typeof navigator !== 'undefined' && navigator.language) || 'fr').slice(0, 2).toLowerCase();
const pick = q.get('lang') || saved || (nav === 'fr' ? 'fr' : nav === 'en' ? 'en' : 'fr');
export const LANG = pick === 'en' ? 'en' : 'fr';
export const L = (fr, en) => (LANG === 'en' ? en : fr);
// changement de langue : mémorisé, puis rechargement (la scène 3D reste en cache)
export function setLang(l) {
  try { localStorage.setItem('maestro-lang', l); } catch (_) { }
  const u = new URL(location.href); u.searchParams.set('lang', l); location.href = u.toString();
}
try { document.documentElement.lang = LANG; } catch (_) { }
