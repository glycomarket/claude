/* =====================================================================
   DIAGNOSTIC — quelle carte graphique le navigateur utilise-t-il vraiment ?
   Cause n° 1 des images pauvres et des saccades : le navigateur dessine sans
   la carte graphique (accélération matérielle coupée → rendu logiciel), ou
   avec la puce graphique intégrée d'un portable au lieu de la carte dédiée.
   - au chargement : détection + conseil adapté (une fois) + qualité de départ
   - touche D (ou ?diag=1) : panneau de mesures en direct
   ===================================================================== */
import { S, toast, URLQ } from '../js/core.js';
import { A, outLat } from '../js/audio.js';
import { TRACK } from '../js/tracking.js';
import { L } from '../js/i18n.js';
import { MOBILE } from '../js/device.js';

export function gpuInfo() {
  let name = '', vendor = '';
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      const lose = gl.getExtension('WEBGL_lose_context'); lose && lose.loseContext();
    }
  } catch (_) { }
  const s = `${vendor} ${name}`;
  const kind = !name ? 'inconnue'
    : /SwiftShader|llvmpipe|softpipe|Basic Render|Software|Microsoft Basic/i.test(s) ? 'logiciel'
      : /NVIDIA|GeForce|RTX|GTX|Quadro|Radeon (RX|Pro)|Arc\b/i.test(s) ? 'dediee'
        : /Apple (M\d|GPU)/i.test(s) && !MOBILE ? 'apple'
          : /Intel|UHD|Iris|HD Graphics|Radeon\(TM\)|Radeon Graphics|Vega \d+ Graphics|Mali|Adreno|PowerVR|Apple/i.test(s) ? 'integree' : 'inconnue';
  return { name: name || L('non communiquée par le navigateur', 'not reported by the browser'), kind };
}

const KIND_LABEL = () => ({
  logiciel: L('AUCUNE carte graphique (rendu logiciel)', 'NO graphics card (software rendering)'),
  integree: L('puce graphique intégrée', 'integrated graphics'),
  dediee: L('carte graphique dédiée', 'dedicated graphics card'),
  apple: L('puce Apple', 'Apple chip'),
  inconnue: L('inconnue', 'unknown')
});

export function installDiag(GOVREF) {
  const G = gpuInfo(); window.__gpu = G;
  // conseil au chargement (une seule fois par appareil, sauf rendu logiciel : à chaque fois, c'est bloquant)
  let told = false; try { told = localStorage.getItem('maestro-gpu-told') === G.name; } catch (_) { }
  if (G.kind === 'logiciel') {
    window.__ecoScale = Math.min(window.__ecoScale || .8, .6);
    setTimeout(() => toast(L('Votre navigateur dessine SANS la carte graphique (accélération matérielle désactivée) : c’est pour cela que l’image est pauvre et saccadée. Chrome/Edge : Paramètres › Système › « Utiliser l’accélération graphique » → activer, puis relancer le navigateur.',
      'Your browser is drawing WITHOUT the graphics card (hardware acceleration off): that is why the picture is poor and choppy. Chrome/Edge: Settings › System › “Use graphics acceleration” → on, then restart the browser.'), 15000, 3), 1500);
  } else if (G.kind === 'integree' && !MOBILE && !told && /Intel|UHD|Iris|HD Graphics/i.test(G.name)) {
    setTimeout(() => toast(L('Le navigateur utilise la puce graphique intégrée (' + G.name.replace(/ANGLE \(|\)$/g, '') + '). Si votre PC a aussi une carte NVIDIA ou AMD : Windows › Paramètres › Affichage › Graphiques › Chrome/Edge → « Hautes performances », puis relancez.',
      'The browser is using integrated graphics (' + G.name.replace(/ANGLE \(|\)$/g, '') + '). If your PC also has an NVIDIA or AMD card: Windows › Settings › Display › Graphics › Chrome/Edge → “High performance”, then restart.'), 12000, 2), 1500);
    try { localStorage.setItem('maestro-gpu-told', G.name); } catch (_) { }
  }
  // panneau de mesures (touche D, ou ?diag=1)
  const box = document.createElement('div');
  box.id = 'mDiag'; box.hidden = URLQ.get('diag') !== '1';
  box.style.cssText = 'position:fixed;z-index:80;left:12px;bottom:12px;max-width:min(440px,92vw);padding:12px 14px;border-radius:12px;background:rgba(8,7,9,.9);border:1px solid rgba(233,199,123,.3);color:#f4ece1;font:12px/1.55 "JetBrains Mono",monospace;white-space:pre-wrap;pointer-events:none';
  document.body.appendChild(box);
  let frames = 0, t0 = performance.now(), fps = 0, worst = 0, last = t0;
  const tick = now => {
    requestAnimationFrame(tick);
    frames++; worst = Math.max(worst, now - last); last = now;
    if (now - t0 < 1000) return;
    fps = frames * 1000 / (now - t0); frames = 0; t0 = now;
    if (box.hidden) { worst = 0; return; }
    const q = window.__qLevel || '?', res = (document.getElementById('res') || {}).textContent || '?';
    box.textContent = [
      L('CARTE GRAPHIQUE : ', 'GRAPHICS: ') + KIND_LABEL()[G.kind],
      '  ' + G.name,
      L('Images/s : ', 'Frames/s: ') + fps.toFixed(0) + L('   pire image : ', '   worst frame: ') + worst.toFixed(0) + ' ms' + (window.__fcap ? L('   (plafond 30)', '   (30 cap)') : ''),
      L('Qualité : ', 'Quality: ') + q + (q === 'eco' ? ` ${Math.round((window.__ecoScale || .8) * 100)} %` : '') + L('   rendu : ', '   render: ') + res,
      L('Audio : latence de sortie ', 'Audio: output latency ') + Math.round(outLat() * 1000) + ' ms' + (A.ctx ? ` · ${A.ctx.sampleRate} Hz` : ''),
      S.mode === 'camera' ? L('Caméra : détection ', 'Camera: detection ') + (TRACK.fps ? TRACK.fps.toFixed(0) : '?') + L(' i/s · ', ' fps · ') + (TRACK.cost ? TRACK.cost.toFixed(0) : '?') + ' ms · ' + L('retard ', 'delay ') + (TRACK.latency ? TRACK.latency.toFixed(0) : '?') + ' ms · ' + (TRACK.worker ? 'worker' : L('fil principal', 'main thread')) + (TRACK.roi ? ' · zoom' : '') : L('Caméra : éteinte', 'Camera: off'),
      L('Touche D : masquer', 'D key: hide')
    ].join('\n');
    worst = 0;
  };
  requestAnimationFrame(tick);
  window.__toggleDiag = () => { box.hidden = !box.hidden; };
  addEventListener('keydown', e => { if ((e.key === 'd' || e.key === 'D') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.repeat) box.hidden = !box.hidden; });
  return G;
}
