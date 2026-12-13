/* =====================================================================
   AUDIO & TRANSPORT — 3 sources (enregistrement, orchestre synthétique 4 pistes,
   fichiers de l'utilisateur), solo exclusif, tempo, ictus, point d'orgue.
   (Moteur repris tel quel de la version monolithique : seule l'organisation change.)
   ===================================================================== */
import { asset } from './pieces.js';
import { $, S, VALSE, PIECE, SECTIONS, SEC_NAME, clamp, lerp, rnd, dbToGain, nowS, toast, emit } from './core.js';
import { L } from './i18n.js';

/* Niveaux de difficulté
   - win : fenêtres Parfait / Juste / Presque, en SECONDES réelles (identiques par temps ou à la mesure)
   - corr : part de l'écart de phase rattrapée à chaque geste (plus bas = orchestre plus « posé »)
   - inertia : variation de tempo permise par geste ; med : nb de gestes pour la médiane
   - hold : nb de gestes sans battue avant le point d'orgue ; upbeat : levée exigée avant l'attaque */
export const LEVELS = {
  debutant: { win: [.07, .12, .2], corr: .55, inertia: [.85, 1.18], med: 4, hold: 4.5, upbeat: false },
  musicien: { win: [.045, .085, .15], corr: .85, inertia: [.75, 1.33], med: 3, hold: 2.4, upbeat: true },
  maestro: { win: [.028, .06, .11], corr: .95, inertia: [.65, 1.5], med: 2, hold: 1.8, upbeat: true }
};
export const lvl = () => LEVELS[S.level] || LEVELS.musicien;

export const A = { ctx: null, els: [], gains: [], secs: [], secGain: {}, isStems: false, mode: 'media', meta: PIECE, ready: false };

// Bandes d'isolation (mixage unique) : passe-haut + passe-bas en cascade (24 dB/oct), reste à -24 dB
export function initAudio() {
  if (A.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  const c = A.ctx = new AC();
  const bq = (type, f) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .707; return b; };
  A.bus = c.createGain();
  A.dryG = c.createGain(); A.dryG.gain.value = 1;
  A.hp1 = bq('highpass', 40); A.hp2 = bq('highpass', 40); A.lp1 = bq('lowpass', 12000); A.lp2 = bq('lowpass', 12000);
  A.isoG = c.createGain(); A.isoG.gain.value = 0;
  A.master = c.createGain(); A.master.gain.value = dbToGain(S.db);
  A.fadeG = c.createGain(); A.fadeG.gain.value = 0;
  A.comp = c.createDynamicsCompressor();
  A.comp.threshold.value = -8; A.comp.ratio.value = 5; A.comp.attack.value = .004; A.comp.release.value = .2;
  A.conv = c.createConvolver(); A.conv.buffer = makeImpulse(2.6, 2.4);
  A.wet = c.createGain(); A.wet.gain.value = .16;
  A.analyser = c.createAnalyser(); A.analyser.fftSize = 2048; A.analyser.smoothingTimeConstant = .72;
  A.data = new Uint8Array(A.analyser.frequencyBinCount);
  A.bus.connect(A.dryG); A.dryG.connect(A.master);
  A.bus.connect(A.hp1); A.hp1.connect(A.hp2); A.hp2.connect(A.lp1); A.lp1.connect(A.lp2); A.lp2.connect(A.isoG); A.isoG.connect(A.master);
  A.master.connect(A.fadeG);
  A.fadeG.connect(A.comp); A.fadeG.connect(A.conv); A.conv.connect(A.wet); A.wet.connect(A.comp);
  A.comp.connect(A.analyser); A.analyser.connect(c.destination);
  // gains de pupitre (stems + orchestre synthétique)
  SECTIONS.forEach(s => { const g = c.createGain(); g.connect(A.bus); A.secGain[s] = g; });
  loadMix(PIECE.url, PIECE);
}

function makeImpulse(sec, decay) {
  const c = A.ctx, len = Math.floor(c.sampleRate * sec), buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 300 ? i / 300 : 1);
  }
  return buf;
}

function makeEl(url) {
  const el = new Audio();
  el.src = asset(url); el.preload = 'auto';
  el.preservesPitch = true; el.mozPreservesPitch = true; el.webkitPreservesPitch = true;
  return el;
}
function teardown() {
  A.els.forEach(e => { try { e.pause(); e.src = ''; } catch (_) { } });
  A.gains.forEach(g => { try { g.disconnect(); } catch (_) { } });
  A.els = []; A.gains = []; A.secs = [];
  SY.playing = false;
}
function hookEl(el, sec) {
  const src = A.ctx.createMediaElementSource(el), g = A.ctx.createGain();
  src.connect(g); g.connect(sec ? A.secGain[sec] : A.bus);
  A.els.push(el); A.gains.push(g); A.secs.push(sec);
}
export function loadMix(url, meta) {
  teardown();
  const el = makeEl(url); hookEl(el, null);
  A.mode = 'media'; A.isStems = false; A.meta = meta || null;
  el.addEventListener('ended', onEnded);
  el.addEventListener('canplaythrough', () => { A.ready = true; { const l = $(window.__loadId || 'load'); if (l) l.textContent = L('Orchestre prêt.', 'Orchestra ready.'); } }, { once: true });
  el.addEventListener('error', () => toast(L("Le fichier audio n'a pas pu être lu.", 'The audio file could not be read.')));
  resetMusic(); applySection(true);
}
// Pistes séparées : autant de fichiers que l'on veut (un par instrument), rangés par pupitre
// d'après leur nom (règles propres au morceau, puis règles génériques). Elles gardent la
// grille de temps du morceau : le solo d'un pupitre devient 100 % pur.
export function sectionForName(name) {
  const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [sec, re] of Object.entries(PIECE.stemMap || {})) if (re.test(n)) return sec;
  if (/cello|violoncel|contreb|double.?bass|timbal|timpan|perc|glock|cymb|caisse|tambour|cloche|bell/.test(n)) return 'violoncelles';
  if (/violin|violon|viola|alto|string|corde/.test(n)) return 'violons';
  if (/bois|wood|flut|flute|clar|haut|oboe|basson|bassoon|picc/.test(n)) return 'bois';
  if (/cuivre|brass|trump|tromp|\bcor\b|horn|trombon|tuba|euph/.test(n)) return 'cuivres';
  return null;
}
export function loadStems(files, sameGrid = true) {
  teardown();
  const list = [...files].map((f, i) => ({ name: f.name, url: f.url || URL.createObjectURL(f), sec: f.sec || sectionForName(f.name) || SECTIONS[i % 4] }));
  list.forEach(f => hookEl(makeEl(f.url), f.sec));
  A.els[0].addEventListener('ended', onEnded);
  A.els[0].addEventListener('canplaythrough', () => { A.ready = true; }, { once: true });
  A.mode = 'stems'; A.isStems = true; A.meta = sameGrid ? PIECE : null; resetMusic(); applySection(true);
  const count = {}; list.forEach(f => count[f.sec] = (count[f.sec] || 0) + 1);
  toast(list.length + L(' pistes chargées — ', ' tracks loaded — ') + Object.entries(count).map(([s, n]) => SEC_NAME[s] + ' ×' + n).join(' · '));
  return list;
}
export function loadSynth() {
  teardown();
  A.mode = 'synth'; A.isStems = true; A.meta = PIECE; A.ready = true;
  resetMusic(); applySection(true);
  toast(L('Orchestre synthétique : 4 pistes séparées, solo 100 % isolé.', 'Synthetic orchestra: 4 separate tracks, 100 % isolated solos.'));
}

/* ---------- Orchestre synthétique multipiste ----------
   Arrangement reconstruit par analyse de votre enregistrement (accords par mesure,
   mélodie estimée par temps) : approximation, sur la même grille de mesures que l'original. */
const SONG = '6,M,-1.-1.-1;3,7,-1.-1.-1;8,7,-1.-1.-1;8,7,-1.-1.-1;8,7,-1.69.-1;11,M,-1.71.71;6,M,-1.-1.-1;3,7,-1.67.67;0,m,67.67.67;0,m,67.67.67;9,M,69.69.69;2,M,66.69.-1;7,M,71.71.71;4,M,76.76.76;9,M,69.69.69;6,7,70.67.64;11,m,71.71.69;4,m,71.69.74;2,M,69.69.69;2,M,66.69.71;7,M,71.71.71;4,M,68.64.-1;9,M,69.69.69;6,M,70.-1.-1;11,m,62.64.-1;7,M,71.76.-1;2,M,-1.69.69;2,m,65.-1.-1;2,m,-1.-1.-1;9,m,-1.-1.-1;2,m,-1.-1.-1;9,m,-1.-1.64;4,m,-1.-1.71;4,m,71.71.64;4,m,-1.-1.71;7,M,71.71.74;2,m,-1.69.69;9,M,-1.69.69;2,m,69.69.69;9,m,-1.-1.64;4,m,71.71.71;4,m,71.71.71;4,m,71.71.71;7,M,71.71.72;2,m,69.69.69;9,M,69.69.69;2,m,69.69.69;9,m,69.-1.64;4,m,64.64.64;4,m,64.64.64;4,m,64.64.64;4,m,64.64.64;2,m,69.69.69;9,M,-1.69.69;2,m,69.69.69;9,m,69.-1.64;4,m,71.71.67;7,M,71.72.67;4,m,-1.67.67;7,M,-1.67.66;11,m,66.-1.66;11,7,66.66.64;11,m,62.64.64;2,M,66.66.64;9,M,64.66.64;9,M,64.64.64;2,M,66.66.64;7,M,67.67.64;9,M,64.66.64;9,M,64.64.64;2,M,66.66.64;7,M,67.67.64;11,m,62.64.64;11,7,66.66.64;11,m,62.64.64;2,M,66.66.64;9,M,64.66.64;9,M,64.64.64;2,M,66.66.64;7,M,67.67.64;9,M,64.66.64;9,M,64.64.64;2,M,66.66.64;7,M,67.67.67;11,m,62.64.64;11,7,66.66.66;2,M,62.64.64;6,m,66.66.66;6,m,66.69.64;9,M,64.64.64;2,M,66.67.64;7,M,67.67.64;6,m,66.69.64;9,M,64.64.64;2,M,66.66.64;7,7,65.67.67;11,7,63.64.66;6,7,66.67.66;2,M,66.67.69;5,M,69.69.71;11,7,71.69.66;2,M,66.66.66;2,M,66.66.69;2,M,69.69.71;11,7,71.69.66;2,M,66.66.66;2,M,66.64.64;4,M,64.64.64;9,M,64.64.62;9,7,61.62.62;9,7,-1.-1.62;7,m,62.62.62;2,M,62.62.62;2,M,69.-1.64;2,M,66.64.64;2,M,62.64.69';
const SY = { playing: false, pos: 0, last: 0, idx: 0, ev: [], end: 0, T0: VALSE.t0 - 11 * VALSE.bar };

export function buildScore() {
  const bars = SONG.split(';').map(s => { const [r, q, n] = s.split(','); return { r: +r, q, mel: n.split('.').map(Number) }; });
  const ev = [], N = bars.length, INTRO = 11;
  const near = (pc, lo) => lo + ((pc - lo % 12) % 12 + 12) % 12;
  const push = (sec, k, q, m, d, v, kind) => ev.push({ sec, k, q, m, d, v, kind });
  let cur = null;
  bars.forEach((b, k) => {
    const iv = b.q === 'm' ? [0, 3, 7] : b.q === '7' ? [0, 4, 7, 10] : [0, 4, 7];
    const ct = iv.map(i => (b.r + i) % 12), intro = k < INTRO, last = k === N - 1;
    const root = 38 + ((b.r - 2 + 12) % 12);
    // VIOLONCELLES (+ contrebasses) : fondamentale sur le 1er temps, quinte un temps sur deux
    if (last) { push('violoncelles', k, 0, root, 6, .9); push('violoncelles', k, 0, root - 12, 6, .6); }
    else {
      push('violoncelles', k, 0, root, intro ? 2.8 : 1.4, intro ? .5 : .9);
      if (!intro) { push('violoncelles', k, 0, root - 12, 1, .55); if (k % 2) push('violoncelles', k, 2, root + 7 > 52 ? root - 5 : root + 7, .9, .5); }
    }
    // CUIVRES : le « pom-pa-pa » de la valse sur les temps 2 et 3 (cors)
    if (!intro && !last) [1, 2].forEach(q => { push('cuivres', k, q, near(ct[1], 55), .5, .55, 'horn'); push('cuivres', k, q, near(ct[2], 59), .5, .5, 'horn'); });
    if (last) ct.slice(0, 3).forEach((pc, i) => push('cuivres', k, 0, near(pc, 55 + i * 3), 6, .7, 'horn'));
    // BOIS : arpèges de célesta dans l'introduction, puis flûte tenue (tierce) au-dessus
    if (intro) { for (let i = 0; i < 6; i++) push('bois', k, i / 2, near(ct[i % ct.length], 74 + (i > 2 ? 5 : 0)), .9, .5, 'celesta'); }
    else push('bois', k, 0, near(ct[1], 76), last ? 6 : 2.85, .42, 'flute');
    // VIOLONS : mélodie (octave supérieure) + seconds violons une tierce dessous
    if (!intro) {
      b.mel.forEach((m0, q) => {
        if (m0 < 0 || (cur && cur.m === m0 + 12 && q !== 0 && cur.d < 6)) { if (cur && cur.k >= k - 2) cur.d += 1; return; }
        const m = m0 + 12;
        cur = { sec: 'violons', k, q, m, d: 1, v: .8 }; ev.push(cur);
        const below = [...Array(10).keys()].map(i => m - 3 - i).find(x => ct.includes(x % 12));
        if (below) push('violons', k, q, below, 1, .45, 'second');
      });
      if (last) push('violons', k, 0, near(ct[0], 74), 6, .7);
    }
  });
  ev.forEach(e => e.t = SY.T0 + (e.k + e.q / 3) * VALSE.bar);
  ev.sort((a, b) => a.t - b.t);
  SY.ev = ev; SY.end = SY.T0 + N * VALSE.bar + 1.5;
}

const PAN = { violons: -.45, bois: -.08, cuivres: .3, violoncelles: .5 };
function synthNote(e, when, dur) {
  const c = A.ctx, f = 440 * Math.pow(2, (e.m - 69) / 12), v = e.v;
  const out = c.createGain(), flt = c.createBiquadFilter(); flt.type = 'lowpass';
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  if (pan) { pan.pan.value = PAN[e.sec] + rnd(-.08, .08); out.connect(pan); pan.connect(A.secGain[e.sec]); } else out.connect(A.secGain[e.sec]);
  flt.connect(out);
  const oscs = [], add = (type, mul, det, g = 1) => { const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = f * mul; o.detune.value = det; og.gain.value = g; o.connect(og); og.connect(flt); oscs.push(o); return o; };
  let atk = .08, rel = .3, peak = .06 * v;
  if (e.sec === 'violons') { [-9, 0, 8].forEach(d => add('sawtooth', 1, d, .55)); flt.frequency.value = e.kind === 'second' ? 2000 : 2900; flt.Q.value = .5; atk = .1; rel = .35; peak = .075 * v; }
  else if (e.sec === 'violoncelles') { add('sawtooth', 1, -5, .6); add('sawtooth', 1, 6, .6); flt.frequency.value = 900; atk = .06; rel = .3; peak = .09 * v; }
  else if (e.sec === 'cuivres') {
    add('sawtooth', 1, -4, .6); add('sawtooth', 1, 5, .6); atk = .03; rel = .18; peak = .06 * v;
    flt.Q.value = 1.4; flt.frequency.setValueAtTime(450, when); flt.frequency.linearRampToValueAtTime(1700, when + .06); flt.frequency.setTargetAtTime(900, when + .08, .12);
  } else if (e.kind === 'celesta') {
    add('sine', 1, 0, 1); add('sine', 4, 0, .18); add('sine', 2, 3, .25); flt.frequency.value = 6000; atk = .004; rel = .9; peak = .07 * v; dur = Math.max(dur, .9);
  } else { add('triangle', 1, 0, 1); add('sine', 2, 4, .15); flt.frequency.value = 3200; atk = .09; rel = .3; peak = .07 * v; }
  // vibrato (cordes, flûte)
  if (e.sec !== 'cuivres' && e.kind !== 'celesta') {
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = rnd(5, 6); lg.gain.setValueAtTime(0, when); lg.gain.linearRampToValueAtTime(e.sec === 'bois' ? 7 : 11, when + .35);
    lfo.connect(lg); oscs.forEach(o => lg.connect(o.detune)); lfo.start(when); lfo.stop(when + dur + rel + .1);
  }
  const g = out.gain;
  g.setValueAtTime(0, when);
  if (e.kind === 'celesta') { g.linearRampToValueAtTime(peak, when + atk); g.setTargetAtTime(0, when + atk, .3); }
  else { g.linearRampToValueAtTime(peak, when + atk); g.setValueAtTime(peak * .85, when + Math.max(atk, dur - .02)); g.linearRampToValueAtTime(0, when + dur + rel); }
  oscs.forEach(o => { o.start(when); o.stop(when + dur + rel + .1); });
}
function synthTick() {
  if (A.mode !== 'synth' || !A.ctx) return;
  const now = A.ctx.currentTime;
  if (!SY.playing) { SY.last = now; return; }
  SY.pos += (now - SY.last) * S.rate * (S.corr || 1); SY.last = now;
  const ahead = SY.pos + .14 * S.rate;
  while (SY.idx < SY.ev.length && SY.ev[SY.idx].t < ahead) {
    const e = SY.ev[SY.idx++];
    if (e.t < SY.pos - .05) continue;
    const q = VALSE.bar / 3;
    synthNote(e, now + Math.max(0, (e.t - SY.pos) / S.rate), Math.max(.12, e.d * q / S.rate * .96));
  }
  if (SY.pos > SY.end && S.phase === 'playing') { SY.playing = false; onEnded(); }
}
setInterval(synthTick, 25);

export function aPlay() {
  if (A.mode === 'synth') { SY.playing = true; SY.last = A.ctx.currentTime; return; }
  A.els.forEach(e => { e.playbackRate = S.rate; const p = e.play(); if (p) p.catch(() => { }); });
}
export function aPause() { if (A.mode === 'synth') SY.playing = false; A.els.forEach(e => e.pause()); }
let rateT = 0;
function aRate(r) {
  if (A.mode === 'synth' || !A.els.length) return;
  const t = performance.now(), m = A.els[0].currentTime;
  if (t - rateT < 35) return;
  A.els.forEach((e, i) => {
    let want = r;
    if (i && A.mode === 'stems') { const d = m - e.currentTime; if (Math.abs(d) > .015) want = r * (1 + clamp(d * 1.5, -.06, .06)); }
    if (Math.abs(e.playbackRate - want) / want > .008) { e.playbackRate = clamp(want, .25, 4); rateT = t; }
  });
}
export function resetMusic() {
  aPause(); A.els.forEach(e => { try { e.currentTime = 0; } catch (_) { } });
  SY.pos = 0; SY.idx = 0; S.musicClock = 0; S.phase = 'idle'; S.intervals = [];
}
function syncStems() {
  if (A.mode !== 'stems' || A.els.length < 2) return;
  const m = A.els[0].currentTime;
  for (let i = 1; i < A.els.length; i++) if (Math.abs(A.els[i].currentTime - m) > .2) A.els[i].currentTime = m;
}

// SOLO EXCLUSIF : pistes séparées → les autres pupitres à 0 (fondu 80 ms) ; mixage unique → isolation par bande à -24 dB
export function applySection(quiet) {
  if (!A.ctx) return;
  const t = A.ctx.currentTime, solo = S.section !== 'tutti';
  if (A.isStems) {
    SECTIONS.forEach(s => A.secGain[s].gain.setTargetAtTime(!solo || s === S.section ? 1 : 0, t, .08));
    A.dryG.gain.setTargetAtTime(1, t, .08); A.isoG.gain.setTargetAtTime(0, t, .08);
  } else {
    SECTIONS.forEach(s => A.secGain[s].gain.setTargetAtTime(1, t, .08));
    if (solo) {
      const [lo, hi] = (PIECE.iso || ISO)[S.section];
      [A.hp1, A.hp2].forEach(f => f.frequency.setTargetAtTime(lo, t, .05));
      [A.lp1, A.lp2].forEach(f => f.frequency.setTargetAtTime(hi, t, .05));
      A.dryG.gain.setTargetAtTime(dbToGain(-24), t, .08); A.isoG.gain.setTargetAtTime(1.25, t, .08);
      if (!quiet && !applySection.told) { applySection.told = true; toast(L('Le pupitre est mis en avant par filtrage de l’enregistrement (le reste à -24 dB). Pour un solo 100 % pur, chargez un fichier par pupitre.', 'The section is brought forward by filtering the recording (the rest at -24 dB). For a 100 % pure solo, load one file per section.'), 6500); }
    } else { A.dryG.gain.setTargetAtTime(1, t, .08); A.isoG.gain.setTargetAtTime(0, t, .08); }
  }
}

export function readBands() {
  if (!A.analyser) return;
  A.analyser.getByteFrequencyData(A.data);
  const hz = A.ctx.sampleRate / A.analyser.fftSize;
  const R = { violoncelles: [40, 260], cuivres: [260, 780], bois: [780, 2300], violons: [2300, 7500] };
  for (const k in R) {
    const a = Math.floor(R[k][0] / hz), b = Math.ceil(R[k][1] / hz);
    let s = 0; for (let i = a; i < b; i++) s += A.data[i];
    const v = s / (b - a) / 255;
    readBands.max[k] = Math.max(v, readBands.max[k] * .9995);
    S.bands[k] = lerp(S.bands[k], clamp(v / (readBands.max[k] + 1e-4), 0, 1), .25);
  }
  if (A.isStems && S.section !== 'tutti') SECTIONS.forEach(s => { if (s !== S.section) S.bands[s] *= .5; });
  // caractère de la musique ENTENDUE (pour la lumière) : volume relatif au passage le plus fort récent,
  // attaques (montée brusque du volume), brillance (centre de gravité du spectre, 250 Hz → 3,5 kHz)
  const top = Math.min(A.data.length, Math.ceil(8000 / hz)); let tot = 0, ws = 0;
  for (let i = 2; i < top; i++) { tot += A.data[i]; ws += A.data[i] * i; }
  const loud = tot / ((top - 2) * 255);
  readBands.lmax = Math.max(loud, readBands.lmax * .9993);
  const ln = clamp(loud / (readBands.lmax + 1e-4), 0, 1), flux = Math.max(0, ln - (S.loud ?? ln));
  S.loud = lerp(S.loud ?? ln, ln, .2);
  S.onset = Math.max((S.onset || 0) * .85, clamp(flux * 6, 0, 1));
  const cHz = tot ? ws / tot * hz : 500;
  S.bright = lerp(S.bright ?? .5, clamp(Math.log2(cHz / 250) / Math.log2(3500 / 250), 0, 1), .05);
}
readBands.max = { violons: .2, bois: .2, cuivres: .2, violoncelles: .2 };
readBands.lmax = .15;

export function tuneUp() {
  const c = A.ctx, t = c.currentTime;
  const out = c.createGain(); out.gain.value = .9; out.connect(A.comp); out.connect(A.conv);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.connect(out);
  const voice = (f, type, t0, t1, vol, det) => {
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .35); g.gain.setValueAtTime(vol, t1 - .5); g.gain.linearRampToValueAtTime(0, t1);
    o.connect(g); g.connect(lp); o.start(t0); o.stop(t1 + .05);
  };
  voice(440, 'triangle', t, t + 1.6, .05, 0);
  [220, 440, 440, 880, 110, 330, 660, 440].forEach((f, i) => voice(f, i % 2 ? 'sawtooth' : 'triangle', t + .7 + i * .08, t + 3.0, .012, rnd(-14, 14)));
}

export function applause() {
  if (!A.ctx) return;
  const c = A.ctx, dur = 7.5, sr = c.sampleRate, buf = c.createBuffer(2, Math.floor(dur * sr), sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let n = 0; n < 2600; n++) {
      const t = Math.random() * dur;
      const env = Math.min(1, t / .9) * (t > 4.5 ? Math.exp(-(t - 4.5) * 1.1) : 1);
      if (Math.random() > env) continue;
      const i0 = Math.floor(t * sr), L = Math.floor(.025 * sr), amp = rnd(.25, 1), tau = rnd(.003, .007) * sr;
      for (let k = 0; k < L && i0 + k < d.length; k++) d[i0 + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / tau);
    }
  }
  const s = c.createBufferSource(); s.buffer = buf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = .5;
  const g = c.createGain(); g.gain.value = .22;
  s.connect(bp); bp.connect(g); g.connect(A.comp); g.connect(A.conv); s.start();
}
/* ---------- Grille de temps : l'orchestre suit la baguette à tout tempo ----------
   Chaque morceau fournit les instants de ses temps (beats). Le tempo cible est le
   rapport entre la durée nominale du geste (à l'endroit où l'on est dans la
   partition) et l'intervalle réel entre vos gestes : aucune limite à 100 BPM. */
export const RATE_MIN = .35, RATE_MAX = 2.6;
const grid = () => (A.meta && A.meta.beats ? A.meta : null);
const clock = () => (S.phase === 'idle' ? S.idleClock : S.musicClock);
export function beatIndex(t) {
  const g = grid(); if (!g) return t;
  const b = g.beats, n = b.length;
  if (t <= b[0]) return (t - b[0]) / (b[1] - b[0]);
  if (t >= b[n - 1]) return n - 1 + (t - b[n - 1]) / (b[n - 1] - b[n - 2]);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; }
  return lo + (t - b[lo]) / (b[hi] - b[lo]);
}
export function beatLen(t = clock()) {
  const g = grid(); if (!g) return 1;
  const b = g.beats, i = clamp(Math.floor(beatIndex(t)), 0, b.length - 2);
  return b[i + 1] - b[i];
}
export const meter = () => (grid() ? grid().meter : 4);
// battue « par temps » (un geste = un temps) ou « à la mesure » (un geste = une mesure) — choix du joueur
export const beatModeDefault = () => ((grid() ? grid().oneUnit : 1) > 1 ? 'mesure' : 'temps');
export const unitBeats = () => (S.pattern !== 1 ? 1 : (S.beatMode || beatModeDefault()) === 'mesure' ? meter() : 1);
export function setBeatMode(m) {
  if (m === S.beatMode) return;
  S.beatMode = m; S.intervals = []; S.ignoreGap = true; emit('beatmode');
}
// durée nominale d'un geste (à tempo 1), à l'endroit courant de la musique
// = durée réelle, dans l'enregistrement, d'un geste centré sur la position courante (le rubato de
// l'enregistrement est pris en compte : une mesure n'est pas « 4 × le temps en cours »)
export function barLen() {
  const g = grid(), u = unitBeats(); if (!g) return u;
  const bi = beatIndex(clock()); return Math.max(.05, beatTime(bi + u / 2) - beatTime(bi - u / 2));
}
export function ictusFactor() { return S.pattern === 1 ? 1 : meter(); }
export const musicBars = clk => (beatIndex(clk) - (grid() ? grid().downbeat : 0)) / meter();
const mod1 = x => ((x % 1) + 1) % 1;
// Latence de sortie audio : ce que l'on ENTEND a ce retard sur la position du lecteur.
// Toute la synchro (phase, jugement, musiciens à l'écran) se fait sur l'horloge entendue.
export const outLat = () => (A.ctx ? clamp((A.ctx.outputLatency || 0) + (A.ctx.baseLatency || 0), 0, .25) : 0);
export const heardClock = () => {
  if (S.phase === 'idle') return S.idleClock;
  const eff = S.rate * (S.corr || 1);
  // position prolongée jusqu'à l'instant présent (un geste arrive souvent entre deux images)
  const ahead = S.phase === 'playing' && S.clockT ? clamp(nowS() - S.clockT, 0, .1) * eff : 0;
  return Math.max(0, S.musicClock + ahead - outLat() * eff);
};
// instant (s) du temps d'indice i (fractionnaire), grille prolongée avant le premier et après le dernier temps
export function beatTime(i) {
  const g = grid(); if (!g) return i;
  const b = g.beats, n = b.length;
  if (i <= 0) return b[0] + i * (b[1] - b[0]);
  if (i >= n - 1) return b[n - 1] + (i - n + 1) * (b[n - 1] - b[n - 2]);
  const k = Math.floor(i); return b[k] + (i - k) * (b[k + 1] - b[k]);
}
// place le lecteur (attaque sur un temps) ; pré-roulement de 15 ms pour ne pas manger l'attaque
function seekMusic(t) {
  if (A.mode === 'synth' || !A.els.length) return;
  t = Math.max(0, t - .015); S.musicClock = t;
  A.els.forEach(e => { try { e.currentTime = t; } catch (_) { } });
}
// temps du geste le plus proche (par temps : n'importe quel temps ; à la mesure : un premier temps)
function alignedBeat(bi, mode) {
  const g = grid(); if (!g) return bi;
  const u = unitBeats(), d = g.downbeat || 0;
  return d + (mode === 'first' ? Math.ceil((bi - d) / u - 1e-6) : Math.round((bi - d) / u)) * u;
}
export function musicPhase() {
  const bi = beatIndex(heardClock()) - (grid() ? grid().downbeat : 0);
  return S.pattern === 1 ? mod1(bi / unitBeats()) : mod1(bi / meter());
}
// tempo musical courant affiché : ♩ = 60 / durée du temps × vitesse
export const currentBPM = () => 60 / beatLen() * S.rate;

export function startPlaying() {
  if (!A.ctx) return;
  if (A.ctx.state === 'suspended') A.ctx.resume();
  if (S.phase === 'finished') return;
  S.phase = 'playing';
  aPlay();
  // attaque franche : fondu d'entrée de quelques millisecondes seulement (anti-clic)
  A.fadeG.gain.cancelScheduledValues(A.ctx.currentTime);
  A.fadeG.gain.setTargetAtTime(1, A.ctx.currentTime, .012); tempoStep.lf = 1;
}

export function ictus(now) {
  if (S.phase === 'finished' || !S.started) return;
  // répétition guidée : les gestes sont comptés, l'orchestre ne démarre pas
  if (S.rehearsal) { if (now - (S.rLast || 0) < .2) return; S.rLast = now; S.flash = 1; S.ringX = S.bx; S.ringY = S.by; emit('ictus'); emit('rbeat'); return; }
  if (S.cutT && nowS() - S.cutT < .7) return;        // repos après une coupure
  S.lastGestT = now;                                       // tout geste reçu (même un temps intermédiaire ignoré)
  const gap = now - S.lastIctus, factor = ictusFactor(), nominal = barLen();
  // période réfractaire indexée sur le tempo réel : 35 % de la durée d'un geste
  // (à la mesure, avant le départ, la levée peut ne durer qu'un temps : réfractaire calée sur le temps)
  const preStart = S.phase !== 'playing' && S.phase !== 'fermata';
  // (avant le départ, le tempo de référence est celui visé, jamais une vitesse écroulée par un point d'orgue)
  const refractory = Math.max(.11, .35 * nominal / (preStart ? Math.max(.8, S.targetRate || 1) : S.rate) / (preStart && unitBeats() > 1 ? unitBeats() : 1));
  if (gap < refractory) return;
  // BATTUE À LA MESURE : seul le premier temps de chaque mesure fait avancer l'orchestre. Si votre geste
  // dessine aussi les autres temps (schéma à 3 ou 4 temps, que la webcam voit comme autant de points bas),
  // ces temps intermédiaires sont reconnus à leur place dans la mesure et ignorés au lieu d'emballer le tempo.
  const perBar = unitBeats() > 1 && !S.auto && !S.remote;
  let gapUsed = gap, slowed = false;
  if (perBar && S.phase === 'playing') {
    // 1) écart depuis votre dernier premier temps (robuste même si le son a démarré en retard) ;
    // 2) en cas de doute, position du geste dans la mesure jouée par l'orchestre
    const n = unitBeats(), lagB = Math.max(0, nowS() - now) * S.rate * (S.corr || 1) / nominal;
    const ph = mod1(musicPhase() - lagB), nearest = Math.round(ph * n) % n;
    const r = gap / (nominal / Math.max(.35, S.rate));
    // avant (n−1)/n de mesure c'est forcément un temps intermédiaire ; juste après, on regarde où en est l'orchestre
    const hard = (n - 1) / n + .06, soft = Math.max(hard + .08, .84);
    const isSub = r < hard || (r < soft && nearest !== 0) || (r > 1.25 && nearest !== 0 && Math.abs(r - Math.round(r)) > .18);
    S.lastClass = { r: +r.toFixed(2), ph: +ph.toFixed(2), nearest, sub: isSub, gap: +gap.toFixed(3), exp: +(nominal / Math.max(.35, S.rate)).toFixed(3) };
    if (isSub) {
      const prev = S.subT, expect = nominal / Math.max(.35, S.rate), sg = prev ? now - prev : gap, prevSg = S.subGap || 0;
      S.subT = now; S.subGap = sg;
      // deux gestes « hors du premier temps » espacés d'environ une mesure : c'est vous qui pressez → on suit ;
      // deux gestes réguliers PLUS LENTS qu'une mesure : c'est un vrai ralenti (avant : jusqu'à 8 premiers temps
      // ignorés de suite, et l'orchestre partait en point d'orgue alors que vous battiez)
      const pressing = prev && sg > .62 * expect && sg < 1.05 * expect;
      const slowing = prev && sg > 1.05 * expect && prevSg > .62 * expect && Math.abs(sg - prevSg) / prevSg < .15;
      if (!pressing && !slowing) { S.subN = (S.subN || 0) + 1; S.subFlash = 1; emit('subbeat'); return; }
      gapUsed = sg; slowed = slowing;
    } else if (S.subT && S.subGap > 1.05 * nominal / Math.max(.35, S.rate) && Math.abs((now - S.subT) - S.subGap) / S.subGap < .15) {
      // le geste ignoré juste avant était déjà plus lent qu'une mesure, et l'écart se répète : vrai ralenti
      // (sans cela l'écart depuis le dernier geste compté passait pour « un geste oublié » et était divisé)
      gapUsed = now - S.subT; slowed = true;
    }
  }
  S.subT = 0; S.subGap = 0;
  // geste oublié : un intervalle de 2 (ou 3) gestes réguliers n'est pas un ralenti de moitié
  if (!slowed && S.phase === 'playing' && S.intervals.length) {
    const expect = nominal / Math.max(.35, S.rate), k = Math.round(gapUsed / expect);
    if (k >= 2 && k <= 3 && Math.abs(gapUsed / k - expect) < .18 * expect) gapUsed /= k;
  }
  // (le premier geste après un lancement ou un changement de battue ne compte pas comme intervalle)
  const plausible = !S.ignoreGap && gap < Math.max(2.6, 3 * nominal / Math.max(.35, S.rate)); S.ignoreGap = false;
  if (plausible) { S.intervals.push(gapUsed); if (S.intervals.length > 4) S.intervals.shift(); } else S.intervals = [];
  S.lastIctus = now; S.flash = 1; S.ringX = S.bx; S.ringY = S.by; S.beatN = (S.beatN || 0) + 1; emit('ictus');
  if (S.phase === 'fermata' && !S.auto && !S.remote) {
    S.phase = 'playing'; S.intervals = []; S.corr = 1; startPlaying(); emit('resume'); return;
  }
  const playing = S.phase === 'playing';
  // DÉPART RÉALISTE : le premier geste est la levée (préparation) ; l'orchestre attaque au geste
  // suivant, au tempo que cette levée a donné (comme un vrai orchestre).
  if (!playing && !S.auto && !S.remote) {
    const first = !plausible || S.intervals.length < 1;
    if (first && lvl().upbeat) { S.prep = now; emit('prep'); return; }
    // à la mesure, la levée peut durer une mesure (battue « à un ») ou un seul temps (le dernier temps du
    // schéma, comme un chef qui prépare son premier temps) : on reconnaît les deux
    let prepGap = gap;
    if (perBar && !first && gap < nominal / Math.sqrt(unitBeats())) { prepGap = gap * unitBeats(); S.intervals[S.intervals.length - 1] = prepGap; }
    S.targetRate = S.rate = first ? (S.phase === 'idle' ? 1 : clamp(S.targetRate || 1, .6, 1.6)) : clamp(nominal / prepGap, RATE_MIN, RATE_MAX);
    // l'orchestre attaque SUR un temps : premier temps du morceau au départ, temps le plus proche après une coupure
    if (A.meta && A.meta.beats) {
      const bi = S.phase === 'idle' ? alignedBeat(0, 'first') : Math.max(0, alignedBeat(beatIndex(S.musicClock), 'round'));
      seekMusic(beatTime(bi));
    }
    S.corr = 1; S.corrT = 0; startPlaying(); return;
  }
  if (!S.auto && S.intervals.length >= 1 && playing) {
    // médiane des 3 derniers intervalles (un geste isolé raté n'affole pas l'orchestre)…
    const rec = S.intervals.slice(-lvl().med), iv = [...rec].sort((x, y) => x - y), med = iv[iv.length >> 1];
    const last = S.intervals[S.intervals.length - 1], prev = S.intervals[S.intervals.length - 2];
    // … mais deux gestes consécutifs dans le même sens = vrai accelerando / ritardando
    const trend = prev && Math.abs(last - prev) / prev < .15 && Math.abs(last - med) / med > .1;
    const est = trend ? (last + prev) / 2 : med;
    // inertie d'un orchestre réel, mais réactive : au plus −25 % / +33 % de tempo par geste
    const want = clamp(nominal / est, RATE_MIN, RATE_MAX);
    S.targetRate = clamp(want, S.targetRate * lvl().inertia[0], S.targetRate * lvl().inertia[1]);
  }
  if (!S.auto && A.meta && playing) {
    // phase au moment RÉEL du geste (ictus daté dans le passé), sur l'horloge ENTENDUE
    const lag = Math.max(0, nowS() - now) * S.rate * (S.corr || 1) / nominal;
    const ph = (((musicPhase() * factor - lag) % 1) + 1) % 1, err = ph > .5 ? ph - 1 : ph;   // > 0 : orchestre en avance
    // rattrapage net de 85 % de l'écart en un demi-geste : l'orchestre retombe sur votre temps suivant
    if (Math.abs(err) > .02) {
      const T = clamp(.5 * nominal / S.rate, .12, .8);
      S.corr = clamp(1 - lvl().corr * err * nominal / (S.rate * T), .7, 1.4); S.corrT = T;
    }
    judge(err * nominal / Math.max(.2, S.rate));          // écart en secondes réelles
  }
  if (!playing) startPlaying();
}

export function tempoStep(dt, now) {
  let mul = 1;
  if (S.phase === 'playing' && !S.auto && !S.remote && !(S.mode === 'camera' && S.batLost)) {
    // à la mesure, un geste oublié (une mesure sans battue) ne doit jamais arrêter l'orchestre
    const hold = unitBeats() > 1 ? Math.max(lvl().hold, 2.6) : lvl().hold;
    // (webcam lente : une partie des gestes n'est pas vue → l'orchestre attend un peu plus avant le point d'orgue)
    const camSlack = S.mode === 'camera' && S.camFps ? clamp(3 / S.camFps, 0, 1.5) : 0;
    const lim = Math.max(1.6, hold * barLen() / S.rate) + camSlack;
    // (un geste ignoré comme temps intermédiaire prouve que vous battez : jamais de point d'orgue pendant que vous dirigez)
    if (now - Math.max(S.lastIctus, Math.min(now, (S.lastGestT || 0) + barLen() / Math.max(.35, S.rate))) > lim) { S.phase = 'fermata'; S.fermataStart = now; }
  }
  let fadeT = S.phase === 'playing' ? 1 : 0;
  if (S.phase === 'fermata') {
    const k = clamp((now - S.fermataStart) / 1.8, 0, 1);
    mul = 1 - .45 * k; fadeT = 1 - k;
    if (k >= 1) { aPause(); S.phase = 'paused'; S.ignoreGap = true; }   // orchestre arrêté : reprise par une levée
  }
  if (S.auto && !S.remote) S.targetRate = 1;
  // tempo (lissé) et correction de phase (nette, limitée dans le temps) sont séparés :
  // la correction n'est plus « bavée » par le lissage → l'orchestre se recale tout de suite
  S.clockT = now;
  S.corrT -= dt; if (S.corrT <= 0) S.corr = 1;
  S.rate += (S.targetRate * mul - S.rate) * clamp(dt * 6, 0, 1);
  const eff = S.rate * S.corr;
  if (S.phase === 'playing' || S.phase === 'fermata') {
    aRate(eff);
    if (A.mode === 'synth') { synthTick(); S.musicClock = SY.pos; }
    else {
      // horloge musicale = position RÉELLE du lecteur, prolongée entre deux mises à jour de currentTime
      // (le lecteur n'actualise sa position que par paquets) : aucune dérive entre ce que l'on calcule
      // et ce que l'on entend, donc pas de retard qui s'installe
      const el = A.els[0];
      if (el && !el.paused && !el.seeking) {
        if (el.currentTime !== A.elSeen) { A.elSeen = el.currentTime; A.elSeenT = now; }
        const est = A.elSeen + (now - A.elSeenT) * el.playbackRate;
        S.musicClock = Math.abs(est - S.musicClock) > .3 || est > S.musicClock ? est : S.musicClock + (est - S.musicClock) * clamp(dt * 8, 0, 1);
      } else S.musicClock += dt * eff;
      syncStems();
    }
  } else S.idleClock += dt;
  if (A.ctx) {
    const t = A.ctx.currentTime;
    if (Math.abs(fadeT - (tempoStep.lf ?? -1)) > .01) { A.fadeG.gain.setTargetAtTime(fadeT, t, fadeT > (tempoStep.lf ?? 0) ? .012 : .15); tempoStep.lf = fadeT; }
    if (Math.abs(S.db - (tempoStep.ld ?? 99)) > .25) { A.master.gain.setTargetAtTime(dbToGain(S.db), t, .08); tempoStep.ld = S.db; }
  }
}

// Coupure (cutoff) : l'orchestre s'arrête net (fondu de 0,2 s) ; le prochain temps le relance
export function cutoff() {
  if (!A.ctx || S.phase !== 'playing') return;
  A.fadeG.gain.setTargetAtTime(0, A.ctx.currentTime, .06);
  S.phase = 'paused'; S.intervals = []; tempoStep.lf = 0; S.cutT = nowS();
  S.ignoreGap = true;      // reprise : le premier geste est une levée (avant : le silence donnait le tempo → ×0,35)
  setTimeout(() => { if (S.phase === 'paused') aPause(); }, 260);
  emit('cutoff');
}

function onEnded() {
  if (S.phase === 'finished') return;
  S.phase = 'finished'; S.finishT = nowS();
  applause();
  emit('ended');
}

// Jouabilité : jugement de chaque ictus par rapport à la grille de l'enregistrement
// (err = écart de phase en fraction de temps battu, négatif = en avance).
const LABELS = () => [L('Parfait', 'Perfect'), L('Juste', 'Good'), L('Presque', 'Close')];
const SCORE = [1, .75, .4], POINTS = [100, 70, 40];
// errS : écart en secondes (négatif = geste en avance sur la musique entendue)
function judge(errS) {
  const a = Math.abs(errS), w = lvl().win, k = w.findIndex(x => a < x);
  const label = k >= 0 ? LABELS()[k] : errS < 0 ? L('En avance', 'Early') : L('En retard', 'Late');
  const score = k >= 0 ? SCORE[k] : 0;
  S.scored++; S.accSum += score;
  if (score >= .75) { S.combo++; S.bestCombo = Math.max(S.bestCombo, S.combo); } else S.combo = 0;
  S.points = (S.points || 0) + (k >= 0 ? Math.round(POINTS[k] * (1 + Math.min(S.combo, 20) * .05)) : 0);
  (S.errHist || (S.errHist = [])).push({ ms: errS * 1000, k, t: nowS() }); if (S.errHist.length > 16) S.errHist.shift();
  S.judge = { label, score, err: errS, combo: S.combo, k }; S.judgeT = nowS();
  emit('judge');
}
export function resetScore() { S.points = 0; S.errHist = []; S.combo = 0; S.bestCombo = 0; S.scored = 0; S.accSum = 0; S.judge = null; S.dbMin = 99; S.dbMax = -99; S.bpmMin = 999; S.bpmMax = 0; }
