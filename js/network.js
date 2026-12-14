/* =====================================================================
   MULTIJOUEUR TEMPS RÉEL (PeerJS / WebRTC, sans serveur à soi)
   PC 1 = Chef d'orchestre · PC 2 = Ingénieur lumière (régie DMX).
   - Code de salle court « MAES-4281 », création / connexion en un clic.
   - Canal de données WebRTC direct entre les deux PC (latence typique < 30 ms
     sur le même réseau) ; mesure de latence (ping) affichée en direct.
   - Le chef envoie l'état musical 20×/s + chaque ictus, solo, nuance, coupure ;
     la régie envoie son état DMX à chaque changement + la photo de l'écran
     (compressée en JPEG 640×360 avant envoi).
   - Reconnexion automatique (micro-coupures), aucune exception ne fige le jeu.
   ===================================================================== */
import { S, PIECE, toast } from './core.js';
import { L } from './i18n.js';

const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
// serveur de signalisation : nuage PeerJS public par défaut ; ?peerhost=hôte&peerport=9000 pour un serveur à soi
const Q = new URLSearchParams(location.search);
const OPTS = Q.get('peerhost') ? { host: Q.get('peerhost'), port: +(Q.get('peerport') || 9000), path: '/', secure: false, debug: 0 } : { debug: 0 };
const PREFIX = 'philharmonie-noel-v1-';
export const NET = { role: 'solo', code: null, peer: null, conn: null, status: 'hors ligne', rtt: null, host: false, handlers: {}, retry: 0, closed: false };

export const onNet = (type, fn) => { NET.handlers[type] = fn; };
const ST_EN = { 'connecté': 'connected', 'connexion…': 'connecting…', 'en attente': 'waiting', 'reconnexion…': 'reconnecting…', 'hors ligne': 'offline', 'erreur': 'error' };
const EX_EN = { ' — partagez le code': ' — share the code', ' — code déjà utilisé': ' — code already taken', ' — salle introuvable, nouvel essai': ' — room not found, retrying' };
function setStatus(st, extra = '') {
  NET.status = st;
  const el = document.getElementById('netStatus'); if (!el) return;
  const color = { 'connecté': '#4fd17e', 'connexion…': '#f1c66b', 'en attente': '#f1c66b', 'reconnexion…': '#f1c66b', 'hors ligne': '#e0796f', 'erreur': '#e0796f' }[st] || '#d9c3a3';
  el.innerHTML = `<span style="background:${color}"></span>${NET.code || ''} · ${L(st, ST_EN[st] || st)}${NET.rtt != null && st === 'connecté' ? ' · ' + NET.rtt + ' ms' : ''}${L(extra, EX_EN[extra] ?? extra)}`;
  el.hidden = NET.role === 'solo';
}
export const makeCode = () => 'MAES-' + String(Math.floor(1000 + Math.random() * 9000));
const normCode = c => { c = String(c || '').toUpperCase().replace(/\s/g, ''); if (/^\d{4}$/.test(c)) c = 'MAES-' + c; if (/^MAES\d{4}$/.test(c)) c = 'MAES-' + c.slice(4); return /^MAES-\d{4}$/.test(c) ? c : null; };

let libP = null;
function lib() {
  if (window.peerjs && window.peerjs.Peer) return Promise.resolve(window.peerjs.Peer);
  return libP || (libP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PEERJS; sc.onload = () => window.peerjs ? res(window.peerjs.Peer) : rej(new Error('PeerJS indisponible')); sc.onerror = () => { libP = null; rej(new Error('PeerJS indisponible (connexion Internet requise)')); }; document.head.appendChild(sc); }));
}

// Le premier PC « crée » la salle (hôte) ; le second la « rejoint ».
export async function hostRoom(role, code) {
  NET.role = role; NET.host = true; NET.code = normCode(code) || makeCode(); NET.closed = false;
  setStatus('connexion…');
  const Peer = await lib();
  const open = () => {
    try {
      NET.peer = new Peer(PREFIX + NET.code, OPTS);
      NET.peer.on('open', () => setStatus('en attente', ' — partagez le code'));
      NET.peer.on('connection', c => attach(c));
      NET.peer.on('disconnected', () => { if (!NET.closed) { setStatus('reconnexion…'); try { NET.peer.reconnect(); } catch (_) { } } });
      NET.peer.on('error', e => {
        if (e.type === 'unavailable-id') { setStatus('erreur', ' — code déjà utilisé'); toast(L('Ce code de salle est déjà pris : choisissez « Créer » à nouveau pour un autre code.', 'This room code is taken: press “Create” again for another code.')); return; }
        setStatus('reconnexion…'); scheduleRetry(open);
      });
    } catch (e) { setStatus('erreur'); scheduleRetry(open); }
  };
  open();
  return NET.code;
}
export async function joinRoom(role, code) {
  const c = normCode(code); if (!c) { toast(L('Code de salle invalide (ex. MAES-4281).', 'Invalid room code (e.g. MAES-4281).')); return null; }
  NET.role = role; NET.host = false; NET.code = c; NET.closed = false;
  setStatus('connexion…');
  const Peer = await lib();
  const open = () => {
    try {
      if (!NET.peer || NET.peer.destroyed) {
        NET.peer = new Peer(undefined, OPTS);
        NET.peer.on('error', e => { setStatus('reconnexion…', e.type === 'peer-unavailable' ? ' — salle introuvable, nouvel essai' : ''); scheduleRetry(connect); });
        NET.peer.on('disconnected', () => { if (!NET.closed) try { NET.peer.reconnect(); } catch (_) { } });
        NET.peer.on('open', connect);
      } else connect();
    } catch (e) { setStatus('erreur'); scheduleRetry(open); }
  };
  const connect = () => { try { attach(NET.peer.connect(PREFIX + NET.code, { reliable: true, serialization: 'json' })); } catch (e) { scheduleRetry(connect); } };
  open();
  return c;
}
function scheduleRetry(fn) { if (NET.closed) return; clearTimeout(NET._rt); NET._rt = setTimeout(() => { try { fn(); } catch (_) { } }, Math.min(5000, 800 * ++NET.retry)); }

function attach(conn) {
  if (NET.conn && NET.conn !== conn && NET.conn.open) { try { NET.conn.close(); } catch (_) { } }
  NET.conn = conn;
  conn.on('open', () => {
    NET.retry = 0; setStatus('connecté');
    toast(NET.role === 'regie' ? L('Régie connectée au chef d’orchestre.', 'Lighting desk connected to the conductor.') : L('Ingénieur lumière connecté : ses projecteurs et son écran s’affichent chez vous.', 'Lighting engineer connected: their spotlights and screen appear on your side.'), 4000);
    send({ t: 'hello', role: NET.role, piece: PIECE.id });
    (NET.handlers.open || (() => { }))();
  });
  conn.on('data', msg => {
    try {
      if (msg.t === 'ping') return send({ t: 'pong', ts: msg.ts });
      if (msg.t === 'pong') { NET.rtt = Math.round(performance.now() - msg.ts); setStatus('connecté'); return; }
      const h = NET.handlers[msg.t]; if (h) h(msg);
    } catch (e) { console.warn('message réseau', e); }
  });
  conn.on('close', () => { if (NET.closed) return; setStatus('reconnexion…'); if (!NET.host) scheduleRetry(() => joinRoom(NET.role, NET.code)); });
  conn.on('error', () => { setStatus('reconnexion…'); });
}
export function send(msg) { try { if (NET.conn && NET.conn.open) { NET.conn.send(msg); return true; } } catch (_) { } return false; }
export function leaveRoom() { NET.closed = true; try { NET.conn && NET.conn.close(); NET.peer && NET.peer.destroy(); } catch (_) { } NET.conn = NET.peer = null; NET.role = 'solo'; setStatus('hors ligne'); }
setInterval(() => { if (NET.conn && NET.conn.open) send({ t: 'ping', ts: performance.now() }); }, 2000);

// Compression d'une photo avant envoi : 640×360 (cadrage « cover »), JPEG
export function compressPhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
        const k = Math.max(640 / img.width, 360 / img.height), w = img.width * k, h = img.height * k;
        g.fillStyle = '#000'; g.fillRect(0, 0, 640, 360); g.drawImage(img, (640 - w) / 2, (360 - h) / 2, w, h);
        let q = .8, d = c.toDataURL('image/jpeg', q); while (d.length > 90000 && q > .35) { q -= .1; d = c.toDataURL('image/jpeg', q); }
        URL.revokeObjectURL(url); res(d);
      } catch (e) { rej(e); }
    };
    img.onerror = () => rej(new Error('Image illisible'));
    img.src = url;
  });
}

// Garde l'écran allumé (Wake Lock), renouvelé au retour sur l'onglet
let wake = null;
export async function keepAwake() {
  try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (_) { }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.started) keepAwake(); });
