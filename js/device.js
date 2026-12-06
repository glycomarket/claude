/* =====================================================================
   APPAREIL — téléphone / tablette ou ordinateur
   ?mobile=1 | ?mobile=0 force le profil (tests, préférence) ; sinon :
   écran tactile principal + petit écran, ou système mobile.
   ===================================================================== */
const q = new URLSearchParams(location.search);
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
const small = Math.min(screen.width || innerWidth, screen.height || innerHeight) < 820;
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
export const MOBILE = q.get('mobile') === '1' ? true : q.get('mobile') === '0' ? false
  : (coarse && small) || /Android|iPhone|iPod/i.test(ua) || (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1 && small);
export const TOUCH = coarse || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
