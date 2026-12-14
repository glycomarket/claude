/* =====================================================================
   CORE — état global partagé, constantes et petits utilitaires.
   Aucun import de Three.js ici : ce module est importé par tous les autres.
   ===================================================================== */
import { pieceFromURL } from './pieces.js';

export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const dbToGain = db => Math.pow(10, db / 20);
export const nowS = () => performance.now() / 1000;
export const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const isMobile = matchMedia('(pointer:coarse)').matches;

// Générateur pseudo-aléatoire déterministe (mulberry32) : l'orchestre est identique à chaque chargement,
// ce qui rend l'inspection visuelle (captures Playwright) reproductible.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const R = seeded(1225);
export const srnd = (a, b) => a + R() * (b - a);
export const spick = arr => arr[Math.floor(R() * arr.length)];
export const schance = p => R() < p;

// Grille rythmique mesurée sur l'enregistrement : valse ♩=180, une mesure ≈ 0,998 s, 1er temps fort à 11,80 s.
export const VALSE = { url: 'valse.mp3', bar: 0.99846, t0: 11.798 };
export const PIECE = pieceFromURL();      // morceau choisi (?piece=valse | pointille)
export const SECTIONS = ['violons', 'bois', 'cuivres', 'violoncelles'];
export const SEC_NAME = { tutti: 'Tutti', ...PIECE.sections };
export const SEC_COLOR = { violons: 0xffb070, bois: 0x9be7a4, cuivres: 0xffd66a, violoncelles: 0xe0a0ff };

const params = new URLSearchParams(location.search);
export const URLQ = params;

export const S = {
  w: innerWidth, h: innerHeight,
  mode: 'touch', pattern: 1, auto: false,
  phase: 'idle',               // idle | playing | fermata | paused | finished
  rate: 1, targetRate: 1, corr: 1, corrT: 0,
  intervals: [], lastIctus: 0, fermataStart: 0, fade: 0,
  db: -7, dbTarget: -7, railHold: 0, railDb: -7,
  section: 'tutti',
  tx: innerWidth * .5, ty: innerHeight * .55, bx: innerWidth * .5, by: innerHeight * .55,
  pny: .55, vy: 0, goingDown: false,
  hist: [], trail: [], lastNode: -1, flash: 0, ringX: 0, ringY: 0,
  level: (() => { const v = params.get('niveau') || params.get('level'); let s = null; try { s = localStorage.getItem('maestro-level'); } catch (_) { } const m = { beginner: 'debutant', musician: 'musicien' }; const x = m[v] || v || s; return ['debutant', 'musicien', 'maestro'].includes(x) ? x : 'musicien'; })(),
  sens: 1, ampScale: 1, smooth: .5, swap: false, beatMode: ['mesure', 'temps'].includes(params.get('battue')) ? params.get('battue') : null,
  musicClock: 0, idleClock: 0, started: false,
  view: params.get('view') || 'chef', showGuide: true, showScore: true,
  quality: params.get('q') || (isMobile ? 'high' : 'high'),
  bands: { violons: 0, bois: 0, cuivres: 0, violoncelles: 0 },
  finishT: 0,
  // jouabilité : précision rythmique et série
  judge: null, judgeT: 0, combo: 0, bestCombo: 0, hits: 0, scored: 0, accSum: 0,
  dbMin: 99, dbMax: -99
};

// Bus d'événements minimal (découplage audio ↔ interface ↔ scène)
const listeners = {};
export const on = (ev, fn) => (listeners[ev] = listeners[ev] || []).push(fn);
export const emit = (ev, ...a) => (listeners[ev] || []).forEach(fn => fn(...a));

// Messages : une seule bulle, mais une FILE — un message n'en écrase plus un autre affiché depuis moins
// d'une seconde et demie, et un conseil (priorité 0) ne recouvre jamais un avertissement (priorité ≥ 1)
const TQ = { cur: null, shownAt: 0, until: 0, q: [] };
export function toast(msg, ms = 4200, prio = 1) {
  const t = $(window.__toastId || 'toast'); if (!t) return;
  const now = performance.now(), busy = TQ.cur && now < TQ.until;
  if (busy && TQ.cur.msg === msg) return;
  if (busy && (TQ.cur.prio > prio || now - TQ.shownAt < 1500)) {
    if (!TQ.q.some(m => m.msg === msg)) { TQ.q.push({ msg, ms, prio }); TQ.q.sort((a, b) => b.prio - a.prio); TQ.q.length = Math.min(TQ.q.length, 3); }
    clearTimeout(toast._n); toast._n = setTimeout(nextToast, Math.max(0, Math.min(TQ.until, TQ.shownAt + 1500) - now) + 50);
    return;
  }
  showToast(t, { msg, ms, prio });
}
function showToast(t, m) {
  t.textContent = m.msg; t.classList.add('on');
  TQ.cur = m; TQ.shownAt = performance.now(); TQ.until = TQ.shownAt + m.ms;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.classList.remove('on'); TQ.cur = null; nextToast(); }, m.ms);
}
function nextToast() {
  const t = $(window.__toastId || 'toast'); if (!t || !TQ.q.length) return;
  if (TQ.cur && performance.now() < TQ.until && TQ.cur.prio > TQ.q[0].prio) return;
  showToast(t, TQ.q.shift());
}
