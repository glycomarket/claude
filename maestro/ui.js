/* =====================================================================
   INTERFACE MAESTRO — « programme de concert »
   Accueil plein écran posé sur la salle (floutée) : programme du soir,
   choix du rôle, mode de direction, salle à deux, régie sur deux écrans.
   Typographie : Cormorant Garamond (titres, programme), Inter (interface),
   JetBrains Mono (valeurs) — polices déjà chargées par la maquette.
   ===================================================================== */
import { S, PIECE, SECTIONS, SEC_NAME, nowS, toast, on } from '../js/core.js';
import { currentBPM } from '../js/audio.js';
import { drawCameraHUD, TRACK } from '../js/tracking.js';
import { NET } from '../js/network.js';
import HERO from './hero.jpg';
import { meter } from '../js/audio.js';

export const $ = id => document.getElementById(id);
const nuance = db => db < -14 ? 'pp' : db < -9.5 ? 'p' : db < -5 ? 'mp' : db < -1.5 ? 'mf' : db < 1.5 ? 'f' : 'ff';
const ROMAN = ['I', 'II', 'III', 'IV'];

const CSS = `
:root{--m-gold:#e9c77b;--m-gold2:#b8893a;--m-ink:#f4ece1;--m-mute:#a99a88;--m-line:rgba(233,199,123,.22);--m-glass:rgba(12,10,12,.72)}
.mg{background:rgba(12,10,12,.86);border:1px solid var(--m-line);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
#mDock{position:fixed;z-index:40;top:14px;right:14px;display:flex;gap:8px;align-items:stretch;color:var(--m-ink);pointer-events:none;font-family:Inter,system-ui,sans-serif}
#mHud{display:flex;padding:8px 6px}#mHud>div{padding:0 14px;border-left:1px solid var(--m-line);min-width:70px}#mHud>div:first-child{border:0}
#mHud small{display:block;font:600 9.5px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--m-mute);margin-bottom:2px}
#mHud b{font:500 17px 'JetBrains Mono',monospace;color:var(--m-ink);white-space:nowrap}#mHud i{font:italic 600 22px/1 'Cormorant Garamond',serif;color:var(--m-gold)}
#mOpen{pointer-events:auto;cursor:pointer;padding:0 18px;border:1px solid var(--m-gold);border-radius:14px;background:linear-gradient(180deg,rgba(233,199,123,.22),rgba(184,137,58,.12));color:var(--m-gold);font:600 12px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase}
#mOpen:hover{background:linear-gradient(180deg,rgba(233,199,123,.36),rgba(184,137,58,.2))}
#netStatus{pointer-events:auto;padding:0 14px;display:flex;align-items:center;gap:8px;font:500 12px Inter,sans-serif;color:var(--m-ink);background:var(--m-glass);border:1px solid var(--m-line);border-radius:14px}#netStatus span{width:8px;height:8px;border-radius:50%}
#mChips{position:fixed;z-index:39;right:14px;top:84px;display:flex;gap:4px;padding:5px;pointer-events:auto}
#mChips button{min-height:34px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:var(--m-mute);font:500 13px Inter,sans-serif;cursor:pointer;letter-spacing:.02em}
#mChips button.on{background:linear-gradient(180deg,rgba(233,199,123,.3),rgba(184,137,58,.18));color:var(--m-ink);box-shadow:inset 0 0 0 1px var(--m-line)}
#mGuide{position:fixed;inset:0;z-index:38;pointer-events:none;width:100%;height:100%}
#mPad{position:fixed;z-index:38;right:3vw;top:20vh;width:min(32vw,400px);height:48vh;border:1px solid var(--m-line);border-radius:22px;background:radial-gradient(ellipse at 50% 85%,rgba(233,199,123,.12),transparent 70%),rgba(10,8,10,.25);touch-action:none;cursor:crosshair}
#mPad span{position:absolute;left:0;right:0;bottom:14px;text-align:center;font:500 11px Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--m-mute)}
#cam{position:fixed;z-index:41;left:14px;top:14px;width:300px;height:225px;border-radius:14px;overflow:hidden;display:none}#cam.on{display:block}#cam canvas{width:100%;height:100%;display:block}
#mToast{position:fixed;z-index:70;left:50%;bottom:110px;transform:translate(-50%,8px);max-width:min(620px,92vw);padding:12px 20px;opacity:0;transition:.35s;pointer-events:none;text-align:center;font:400 14px/1.45 Inter,sans-serif;color:var(--m-ink)}#mToast.on{opacity:1;transform:translate(-50%,0)}
/* ---------- accueil « programme » ---------- */
#mModal{position:fixed;inset:0;z-index:60;overflow:auto;color:var(--m-ink);font-family:Inter,system-ui,sans-serif;background:radial-gradient(ellipse at 50% 30%,rgba(40,24,14,.55),rgba(4,3,5,.92) 70%);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
#mPage{max-width:1120px;margin:0 auto;padding:clamp(22px,5vh,56px) clamp(18px,4vw,48px) 40px}
.mHead{text-align:center;margin-bottom:clamp(18px,4vh,40px)}
.mHead .over{font:600 11px Inter,sans-serif;letter-spacing:.32em;text-transform:uppercase;color:var(--m-gold)}
.mHead h1{font:500 clamp(56px,9vw,112px)/.95 'Cormorant Garamond',serif;letter-spacing:.02em;margin:.12em 0 .08em;background:linear-gradient(180deg,#fff7e6,#e9c77b 60%,#b8893a);-webkit-background-clip:text;background-clip:text;color:transparent}
.mHead p{font:italic 500 clamp(18px,2.2vw,24px) 'Cormorant Garamond',serif;color:#e6d8c3;margin:0}
.mRule{display:flex;align-items:center;gap:14px;color:var(--m-gold);font:600 10.5px Inter,sans-serif;letter-spacing:.28em;text-transform:uppercase;margin:0 0 14px}.mRule::before,.mRule::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,transparent,var(--m-line),transparent)}
.mCols{display:grid;grid-template-columns:1.05fr 1fr;gap:clamp(18px,3vw,40px)}
.mProg button{display:grid;grid-template-columns:42px 1fr;gap:4px 14px;width:100%;text-align:left;padding:16px 16px 16px 8px;border:0;border-bottom:1px solid var(--m-line);background:none;color:var(--m-ink);cursor:pointer;transition:background .2s}
.mProg button:hover{background:rgba(233,199,123,.05)}.mProg .num{grid-row:span 3;font:500 26px 'Cormorant Garamond',serif;color:var(--m-mute);text-align:center;padding-top:2px}
.mProg .comp{font:600 11px Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--m-mute)}
.mProg .title{font:italic 500 25px/1.15 'Cormorant Garamond',serif;color:var(--m-ink)}.mProg .meta{font:400 12.5px Inter,sans-serif;color:var(--m-mute)}
.mProg button.on .num,.mProg button.on .comp{color:var(--m-gold)}.mProg button.on{background:linear-gradient(90deg,rgba(233,199,123,.1),transparent)}
.mProg button.on .title::after{content:'  ●';font-style:normal;font-size:12px;color:var(--m-gold)}
.mRoles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.mTicket{position:relative;display:block!important;text-align:left;padding:16px 16px 14px;border-radius:14px;border:1px solid var(--m-line);background:linear-gradient(160deg,rgba(255,255,255,.04),rgba(0,0,0,.25));color:var(--m-ink);cursor:pointer;transition:transform .15s,border-color .2s,background .2s;min-height:104px}
.mTicket:hover{transform:translateY(-2px);border-color:rgba(233,199,123,.5)}.mTicket .ic{display:block;width:26px;height:26px;color:var(--m-gold)}.mTicket .ic svg{width:26px;height:26px;stroke:currentColor;fill:none;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}.mTicket b{display:block;font:600 22px/1.1 'Cormorant Garamond',serif;margin:10px 0 4px}.mTicket small{display:block;font:400 12px/1.4 Inter,sans-serif;color:var(--m-mute)}
.mTicket.on{border-color:var(--m-gold);background:linear-gradient(160deg,rgba(233,199,123,.2),rgba(80,50,15,.25));box-shadow:0 0 0 1px rgba(233,199,123,.35),0 10px 30px rgba(0,0,0,.4)}
.mSeg{display:flex;gap:6px;margin-top:12px;padding:4px;border-radius:12px;background:rgba(0,0,0,.35);border:1px solid var(--m-line)}
.mSeg button{display:block!important;flex:1;min-height:40px;border:0;border-radius:9px;background:none;color:var(--m-mute);font:500 13px Inter,sans-serif;cursor:pointer}.mSeg button.on{background:rgba(233,199,123,.2);color:var(--m-ink)}
.mBox{margin-top:14px;padding:14px;border-radius:14px;border:1px solid var(--m-line);background:rgba(0,0,0,.28)}
.mBox label{display:flex;align-items:center;gap:10px;font:400 13px Inter,sans-serif;color:var(--m-ink);cursor:pointer}
.mNetRow{display:flex;gap:6px;flex-wrap:wrap}.mNetRow input{flex:1 1 170px;min-height:44px;font:500 18px 'JetBrains Mono',monospace;letter-spacing:.12em;text-transform:uppercase;padding:0 12px;border-radius:10px;border:1px solid var(--m-line);background:rgba(0,0,0,.45);color:var(--m-gold)}
.mBtn{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid var(--m-line);background:rgba(255,255,255,.05);color:var(--m-ink);font:500 13px Inter,sans-serif;cursor:pointer}.mBtn:hover{border-color:rgba(233,199,123,.55)}
.mNote{font:400 12px/1.5 Inter,sans-serif;color:var(--m-mute);margin:8px 0 0}
.mGo{display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:clamp(20px,4vh,36px)}
.mCTA{min-width:min(420px,100%);min-height:60px;padding:0 34px;border:0;border-radius:999px;background:linear-gradient(180deg,#f3d891,#c79a46 55%,#9c7230);color:#1b1206;font:600 14px Inter,sans-serif;letter-spacing:.22em;text-transform:uppercase;cursor:pointer;box-shadow:0 10px 30px rgba(199,154,70,.35),inset 0 1px 0 rgba(255,255,255,.6)}
.mCTA:hover{filter:brightness(1.06)}.mCTA:active{transform:translateY(1px)}
.mLegend{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:clamp(22px,4vh,38px)}
.mLegend div{text-align:center;padding:12px 8px;border-top:1px solid var(--m-line)}.mLegend b{display:block;font:600 10px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--m-gold);margin-bottom:4px}.mLegend span{font:italic 500 17px 'Cormorant Garamond',serif;color:#e6d8c3}
.mStatus{font:400 12px Inter,sans-serif;color:var(--m-mute);text-align:center}
[hidden]{display:none!important}
/* ---------- interface selon le rôle ---------- */
body.m-cond #console{display:none!important}
body.m-regie #mChips,body.m-regie #mPad{display:none!important}
/* ---------- carte de départ (jeu lancé depuis le site : les choix sont déjà faits) ---------- */
#mStart{position:fixed;inset:0;z-index:62;display:grid;place-items:center;padding:16px;background:radial-gradient(ellipse at 50% 45%,rgba(20,12,8,.35),rgba(4,3,5,.86) 75%);color:var(--m-ink);font-family:Inter,system-ui,sans-serif}
#mStart .card{width:min(560px,100%);padding:30px 30px 24px;text-align:center}
#mStart .over{font:600 10.5px Inter,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:var(--m-gold)}
#mStart .comp{margin-top:16px;font:600 11px Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--m-mute)}
#mStart h2{font:italic 500 clamp(30px,4.6vw,44px)/1.08 'Cormorant Garamond',serif;margin:6px 0 4px;color:#fff7e6}
#mStart .who{font:400 13px Inter,sans-serif;color:var(--m-mute);margin-bottom:18px}
#mStart .mSeg{margin-top:8px}#mStart .mSegLbl{margin-top:12px}
#mStart .mCTA{margin-top:20px;min-width:min(340px,100%)}
#mStart .hint{margin-top:12px;font:400 12px Inter,sans-serif;color:var(--m-mute)}
.mHero{position:relative;margin:0 auto clamp(16px,3vh,28px);height:clamp(150px,26vh,270px);border-radius:18px;overflow:hidden;border:1px solid var(--m-line);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.mHero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 58%;transform:scale(1.04);animation:mKen 28s ease-in-out infinite alternate}
.mHero::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,4,6,.05) 30%,rgba(6,4,6,.82)),radial-gradient(ellipse at 50% 120%,transparent 40%,rgba(0,0,0,.45))}
.mHero .cap{position:absolute;z-index:1;left:22px;right:22px;bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;gap:10px;font:600 10.5px Inter,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#e6d8c3}
.mHero .cap b{font:italic 500 clamp(18px,2.3vw,26px) 'Cormorant Garamond',serif;letter-spacing:.01em;text-transform:none;color:#fff7e6}
@keyframes mKen{from{transform:scale(1.04) translate(0,0)}to{transform:scale(1.12) translate(-1.5%,-2%)}}
.mSegLbl{display:flex;justify-content:space-between;align-items:baseline;margin:16px 2px 0;font:600 10.5px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--m-gold)}.mSegLbl span{font:400 11.5px Inter,sans-serif;letter-spacing:0;text-transform:none;color:var(--m-mute)}
.mSeg button small{display:block;font:400 11px Inter,sans-serif;color:var(--m-mute);margin-top:1px}.mSeg button{padding:6px 4px}
#mHud .clk{cursor:pointer;pointer-events:auto}#mHud .clk:hover b{color:var(--m-gold)}
#mEnd{position:fixed;inset:0;z-index:65;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,rgba(40,24,14,.35),rgba(4,3,5,.85));color:var(--m-ink);font-family:Inter,sans-serif;animation:mFade .8s ease}
#mEnd .card{max-width:min(640px,92vw);padding:34px 34px 28px;text-align:center}
#mEnd h2{font:500 clamp(54px,8vw,92px)/1 'Cormorant Garamond',serif;margin:0;background:linear-gradient(180deg,#fff7e6,#e9c77b 60%,#b8893a);-webkit-background-clip:text;background-clip:text;color:transparent}
#mEnd p{font:italic 500 20px 'Cormorant Garamond',serif;color:#e6d8c3;margin:6px 0 20px}
#mEnd .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:22px}#mEnd .stats div{padding:10px 4px;border-top:1px solid var(--m-line)}#mEnd .stats small{display:block;font:600 9.5px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--m-mute)}#mEnd .stats b{font:500 20px 'JetBrains Mono',monospace}
#mEnd .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
@keyframes mFade{from{opacity:0}to{opacity:1}}
@media (max-width:600px){#mEnd .stats{grid-template-columns:1fr 1fr}}
/* ---------- régie sur deux écrans ---------- */
body.m-salle #ui,body.m-salle #mChips,body.m-salle #mPad{display:none!important}body.m-salle #view{bottom:0!important}body.m-salle .head{opacity:.0}
body.m-console #view,body.m-console .head,body.m-console #mDock,body.m-console #mChips,body.m-console #mGuide,body.m-console #cam{display:none!important}
body.m-console #ui .chips{display:none!important}body.m-console #ui{top:0!important;bottom:0!important;display:flex;flex-direction:column;overflow:auto}body.m-console #console .desk{display:grid!important;max-height:none!important;flex:1}
#mConsoleBar{display:none}body.m-console #mConsoleBar{display:flex;align-items:center;gap:14px;padding:12px 18px;border-bottom:1px solid var(--m-line);background:#07090d;color:var(--m-ink)}
#mConsoleBar b{font:500 26px 'Cormorant Garamond',serif;color:var(--m-gold)}#mConsoleBar span{flex:1;font:400 12px Inter,sans-serif;color:var(--m-mute)}
@media (max-width:860px){.mCols{grid-template-columns:1fr}.mLegend{grid-template-columns:1fr 1fr}#mHud>div:nth-child(n+4){display:none}#cam{width:160px;height:120px}}
`;

const SVG = {
  solo: '<svg viewBox="0 0 24 24"><path d="M4 20 18 6"/><circle cx="19.5" cy="4.5" r="1.6"/><path d="M4 20l-1 1"/></svg>',
  chef: '<svg viewBox="0 0 24 24"><circle cx="8" cy="7" r="3"/><circle cx="17" cy="8" r="2.5"/><path d="M2.5 20c.6-4 3-6 5.5-6s4.9 2 5.5 6M13.5 15c1-1.3 2.2-2 3.5-2 2.2 0 4 1.8 4.5 5"/></svg>',
  regie: '<svg viewBox="0 0 24 24"><path d="M9 3h6l-1 6h-4z"/><path d="M12 9v3M5 21l7-9 7 9"/><path d="M8 17h8"/></svg>',
  listen: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>'
};
const ROLE_INFO = {
  solo: { ic: '🎼', t: 'Diriger', d: 'Seul en scène : vous dirigez, la lumière suit la musique toute seule.' },
  chef: { ic: '🤝', t: 'Diriger à deux', d: 'Vous êtes le chef ; un ingénieur lumière vous rejoint depuis un autre PC.' },
  regie: { ic: '💡', t: 'Régie lumière', d: 'Projecteurs, couleurs, effets et écran — sur un ou deux écrans.' },
  listen: { ic: '🎧', t: 'Écouter', d: 'Installez-vous : l’orchestre joue la partition au tempo écrit.' }
};

export function buildUI(api) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const box = document.createElement('div');
  box.innerHTML = `
  <div id="mDock"><div id="mHud" class="mg"><div><small>Tempo</small><b id="mTempo">♩ —</b></div><div class="clk" id="mBeatHud" title="Changer de battue (T)"><small>Battue</small><b id="mBeatLbl">temps</b></div><div><small>Nuance</small><i id="mDyn">mf</i></div><div><small>Pupitre</small><b id="mSec">Tutti</b></div><div><small>Orchestre</small><b id="mState">en attente</b></div><div><small>Précision</small><b id="mAcc">—</b></div></div>
    <div id="netStatus" hidden></div><button id="mOpen" title="Programme (Échap)">Programme</button></div>
  <div id="mChips" class="mg"></div>
  <canvas id="mGuide"></canvas>
  <div id="mPad" hidden><span>Zone de battue · touche J</span></div>
  <div id="cam" class="mg"><canvas id="camCanvas" width="400" height="300"></canvas></div><button id="bCam" hidden></button>
  <div id="mToast" class="mg"></div>
  <div id="mModal"><div id="mPage">
    <figure class="mHero"><img src="${HERO}" alt="L’orchestre sur la scène du Grand Auditorium"><figcaption class="cap"><span>Grand Auditorium · ce soir</span><b>${PIECE.title}</b></figcaption></figure>
    <header class="mHead"><div class="over">Philharmonie Luxembourg · Grand Auditorium · Saison 2026/27</div><h1>Maestro</h1><p>Ce soir, l’orchestre est entre vos mains.</p></header>
    <div class="mCols">
      <section><div class="mRule">Programme du soir</div><div class="mProg" id="mPieces"></div>
        <div class="mBox" id="mStemsBox"><label><span style="flex:1">Pistes séparées par instrument <small style="display:block;color:var(--m-mute)" id="mStemsInfo">Chargez un MP3 par instrument : chaque pupitre devient isolable à 100 %.</small></span><span class="mBtn" style="display:inline-flex;align-items:center">Choisir…</span><input id="mStems" type="file" accept="audio/*" multiple hidden></label></div>
      </section>
      <section><div class="mRule">Votre rôle</div><div class="mRoles" id="mRoles"></div>
        <div id="mDirBox"><div class="mSeg" id="mMode"><button data-dm="cam" class="on">Caméra · deux mains</button><button data-dm="mouse">Souris &amp; clavier</button></div>
          <div class="mSegLbl">Battue <span>touche T pendant le concert</span></div>
          <div class="mSeg" id="mBeat"><button data-bm="temps">Par temps<small>un geste = un temps</small></button><button data-bm="mesure">À la mesure<small>un geste = une mesure (${meter()} temps)</small></button></div></div>
        <div class="mBox" id="mNet" hidden><div class="mNetRow"><input id="roomCode" placeholder="MAES-4281" maxlength="9" autocomplete="off" spellcheck="false"><button class="mBtn" id="mCreate">Créer la salle</button><button class="mBtn" id="mJoin">Rejoindre</button><button class="mBtn" id="mCopy" title="Copier le code">⧉</button></div>
          <p class="mNote">L’un crée la salle, l’autre la rejoint avec le même code. Le chef dirige ; la régie entend l’orchestre le suivre et éclaire la scène. Chacun voit l’autre en direct.</p></div>
        <div class="mBox" id="mTwoBox" hidden><label><input type="checkbox" id="mTwo"> <span><b style="font-weight:600">Régie sur deux écrans</b><small style="display:block;color:var(--m-mute)">La console lumière s’ouvre sur le second écran (HDMI), la salle vue depuis la régie reste sur celui-ci.</small></span></label></div>
      </section>
    </div>
    <div class="mGo"><button class="mCTA" id="mGo">Lever la baguette</button><div class="mStatus" id="mLoadMsg">Choisissez une œuvre et votre rôle.</div></div>
    <div class="mLegend"><div><b>Main droite</b><span>donne le tempo</span></div><div><b>Main gauche · hauteur</b><span>règle la nuance</span></div><div><b>Main gauche · côté</b><span>choisit le pupitre</span></div><div><b>Poing fermé</b><span>coupe l’orchestre</span></div></div>
  </div></div>
  <div id="mEnd" hidden><div class="card mg"><h2>Bravo !</h2><p>La salle se lève — l’orchestre salue son chef.</p><div class="stats"><div><small>Précision</small><b id="eAcc">—</b></div><div><small>Meilleure série</small><b id="eCombo">—</b></div><div><small>Tempo</small><b id="eTempo">—</b></div><div><small>Nuances</small><b id="eDyn">—</b></div></div><div class="row"><button class="mCTA" id="eAgain" style="min-width:220px">Rejouer</button><button class="mBtn" id="eProg">Programme</button></div></div></div>
  <div id="mStart" hidden><div class="card mg">
    <div class="over" id="sOver">Philharmonie Luxembourg · Grand Auditorium</div>
    <div class="comp">${PIECE.composer || ''}</div><h2>${PIECE.title}</h2><div class="who" id="sWho"></div>
    <div id="sDir"><div class="mSegLbl">Battue <span>touche T pendant le concert</span></div>
      <div class="mSeg" id="sBeat"><button data-bm="temps">Par temps<small>un geste = un temps</small></button><button data-bm="mesure">À la mesure<small>un geste = une mesure (${meter()} temps)</small></button></div>
      <div class="mSegLbl">Direction</div>
      <div class="mSeg" id="sMode"><button data-dm="cam">Caméra · deux mains</button><button data-dm="mouse">Souris &amp; clavier</button></div></div>
    <button class="mCTA" id="sGo">Lever la baguette</button>
    <div class="hint" id="sHint">Échap : pause · J : battre au clavier</div>
  </div></div>
  <div id="mConsoleBar"><b>Régie lumière</b><span id="mConsoleInfo">Console reliée à la salle — chaque réglage s’affiche aussitôt sur l’autre écran.</span><button class="mBtn" id="mFull">⛶ Plein écran</button></div>`;
  document.body.appendChild(box);
  const ui = document.getElementById('ui'); if (ui) ui.prepend($('mConsoleBar'));
  const g = $('mGuide').getContext('2d');
  const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); $('mGuide').width = innerWidth * d; $('mGuide').height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); };
  fit(); addEventListener('resize', fit);

  // ---------- programme ----------
  $('mPieces').innerHTML = Object.values(api.PIECES).map((p, i) => `<button data-piece="${p.id}" class="${p.id === PIECE.id ? 'on' : ''}"><span class="num">${ROMAN[i]}</span><span class="comp">${p.composer}</span><span class="title">${p.title}</span><span class="meta">${p.subtitle}</span></button>`).join('');
  document.querySelectorAll('#mPieces button').forEach(b => b.onclick = () => { if (b.dataset.piece === PIECE.id) return; const u = new URL(location.href); u.searchParams.set('piece', b.dataset.piece); u.searchParams.set('role', S.role); if (NET.code) { u.searchParams.set('room', NET.code); u.searchParams.set('host', NET.host ? '1' : '0'); } location.href = u.toString(); });
  // ---------- rôles ----------
  $('mRoles').innerHTML = Object.entries(ROLE_INFO).map(([k, r]) => `<button class="mTicket" data-role="${k}"><span class="ic">${SVG[k]}</span><b>${r.t}</b><small>${r.d}</small></button>`).join('');
  let mode = 'cam';
  const CTA = { solo: 'Lever la baguette', chef: 'Lever la baguette', regie: 'Prendre la régie', listen: 'Entrer dans la salle' };
  const setRole = r => {
    S.role = r; document.querySelectorAll('#mRoles .mTicket').forEach(b => b.classList.toggle('on', b.dataset.role === r));
    $('mNet').hidden = !(r === 'chef' || r === 'regie'); $('mDirBox').hidden = !(r === 'solo' || r === 'chef'); $('mTwoBox').hidden = r !== 'regie'; $('mStemsBox').hidden = r === 'regie';
    $('mGo').textContent = CTA[r];
  };
  document.querySelectorAll('#mRoles .mTicket').forEach(b => b.onclick = () => setRole(b.dataset.role));
  setRole(['solo', 'chef', 'regie', 'listen'].includes(S.role) ? S.role : 'solo');
  document.querySelectorAll('#mMode button').forEach(b => b.onclick = () => { mode = b.dataset.dm; document.querySelectorAll('#mMode button').forEach(x => x.classList.toggle('on', x === b)); });
  // ---------- salle à deux ----------
  const copy = c => c && Promise.resolve().then(() => navigator.clipboard.writeText(c)).then(() => toast('Code ' + c + ' copié — transmettez-le à l’autre poste.')).catch(() => toast('Code de salle : ' + c));
  $('roomCode').value = new URLSearchParams(location.search).get('room') || '';
  $('mCreate').onclick = async () => { try { const c = await api.hostRoom(S.role, $('roomCode').value); $('roomCode').value = c; copy(c); } catch (e) { toast(e.message); } };
  $('mJoin').onclick = async () => { try { await api.joinRoom(S.role, $('roomCode').value); } catch (e) { toast(e.message); } };
  $('mCopy').onclick = () => copy($('roomCode').value);
  // ---------- pistes séparées ----------
  $('mStems').onchange = e => { const f = [...e.target.files]; if (!f.length) return; import('../js/audio.js').then(m => { m.initAudio(); const l = api.loadStems(f); $('mStemsInfo').textContent = l.length + ' pistes · ' + SECTIONS.map(s => SEC_NAME[s] + ' ' + l.filter(x => x.sec === s).length).join(' · '); }); };
  // ---------- départ ----------
  // ---------- carte de départ / pause (mode intégré au site) ----------
  let sMode = api.startMode || 'cam';
  const syncSMode = () => document.querySelectorAll('#sMode button').forEach(b => b.classList.toggle('on', b.dataset.dm === sMode));
  document.querySelectorAll('#sMode button').forEach(b => b.onclick = () => { sMode = b.dataset.dm; mode = sMode; syncSMode(); });
  document.querySelectorAll('#sBeat button').forEach(b => b.onclick = () => api.toggleBeatMode(b.dataset.bm));
  syncSMode();
  const WHO = { solo: 'Vous dirigez l’orchestre', chef: 'Vous dirigez · un ingénieur lumière vous rejoint', regie: 'Régie lumière · la musique suit le chef', listen: 'Concert · l’orchestre joue au tempo écrit' };
  const fillStart = () => {
    const paused = S.started;
    $('sOver').textContent = paused ? 'Pause' : 'Philharmonie Luxembourg · Grand Auditorium';
    $('sWho').textContent = WHO[S.role] || WHO.solo;
    $('sDir').hidden = !(S.role === 'solo' || S.role === 'chef');
    $('sGo').textContent = paused ? 'Reprendre' : CTA[S.role] || CTA.solo;
    $('sHint').textContent = S.role === 'regie' ? 'Échap : pause' : 'Échap : pause · J : battre au clavier · T : changer de battue';
  };
  $('sGo').onclick = () => {
    if (S.started && S.role !== 'listen') { const want = sMode; $('mStart').hidden = true; if ((want === 'cam') !== (S.mode === 'camera')) api.begin(want); return; }
    $('mStart').hidden = true;
    if (S.role === 'listen') { S.role = 'solo'; return api.begin('auto'); }
    if (S.role === 'regie') return api.begin('regie', { twoScreens: new URLSearchParams(location.search).get('twoscreens') === '1' });
    api.begin(sMode);
  };
  if (api.embed) { $('mModal').hidden = true; fillStart(); $('mStart').hidden = false; $('mOpen').textContent = 'Pause'; }
  $('mGo').onclick = () => {
    if (S.role === 'listen') { S.role = 'solo'; return api.begin('auto'); }
    if (S.role === 'regie') return api.begin('regie', { twoScreens: $('mTwo').checked });
    api.begin(mode);
  };
  $('mOpen').onclick = () => { if (api.embed) { fillStart(); $('mStart').hidden = false; } else $('mModal').hidden = false; };
  $('eProg').hidden = !!api.embed;
  document.querySelectorAll('#mBeat button').forEach(b => b.onclick = () => api.toggleBeatMode(b.dataset.bm));
  $('mBeatHud').onclick = () => api.toggleBeatMode();
  $('eAgain').onclick = () => api.replay();
  $('eProg').onclick = () => { $('mEnd').hidden = true; $('mModal').hidden = false; };
  $('mFull').onclick = () => { try { document.documentElement.requestFullscreen(); } catch (_) { } };
  // ---------- pupitres ----------
  $('mChips').innerHTML = `<button data-msec="tutti" class="on">Tutti</button>` + SECTIONS.map(s => `<button data-msec="${s}">${SEC_NAME[s]}</button>`).join('');
  document.querySelectorAll('#mChips button').forEach(b => b.onclick = () => api.setSection(b.dataset.msec));
  // ---------- zone de battue (souris / doigt) ----------
  const pad = $('mPad');
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); api.padSample(e.clientY / innerHeight, nowS()); S.bx = e.clientX; S.by = e.clientY; });
  pad.addEventListener('pointermove', e => { api.padSample(e.clientY / innerHeight, nowS()); S.bx = e.clientX; S.by = e.clientY; });
  on('prep', () => { S.prepT = nowS(); });

  let hudT = 0;
  return {
    hideStart() { $('mStart').hidden = true; },
    toggleStart() { if ($('mStart').hidden) { fillStart(); $('mStart').hidden = false; } else $('sGo').click(); },
    syncBeatMode() {
      const m = S.beatMode || 'temps';
      document.querySelectorAll('#mBeat button,#sBeat button').forEach(b => b.classList.toggle('on', b.dataset.bm === m));
      $('mBeatLbl').textContent = m === 'mesure' ? 'mesure' : 'temps';
    },
    showEnd() {
      if (S.auto) { $('mEnd').querySelector('p').textContent = 'La salle applaudit l’orchestre.'; }
      $('eAcc').textContent = S.scored ? Math.round(S.accSum / S.scored * 100) + ' %' : '—';
      $('eCombo').textContent = S.bestCombo ? S.bestCombo + (S.beatMode === 'mesure' ? ' mes.' : ' t.') : '—';
      $('eTempo').textContent = S.bpmMax ? Math.round(S.bpmMin) + '–' + Math.round(S.bpmMax) : '—';
      $('eDyn').textContent = S.dbMax > -99 ? nuance(S.dbMin) + '→' + nuance(S.dbMax) : '—';
      $('mEnd').hidden = false;
    },
    hideEnd() { $('mEnd').hidden = true; },
    syncSection() { document.querySelectorAll('#mChips button').forEach(b => b.classList.toggle('on', b.dataset.msec === S.section)); },
    draw(now) {
      const W = innerWidth, H = innerHeight;
      const busy = S.mode === 'camera' || S.flash > .02 || (S.prepT && now - S.prepT < 1.5) || (S.judge && now - S.judgeT < 1.2);
      if (!busy && !this.drawn) { if (now - hudT >= .1) this.hud(now); return; }
      this.drawn = busy;
      g.clearRect(0, 0, W, H);
      drawCameraHUD(g, W, H);
      // baguette (caméra / souris) : traînée dorée + anneau d'ictus
      if (S.mode === 'camera' && TRACK.bat) {
        // entre deux images de la caméra (30 i/s), la baguette continue sur sa lancée (≤ 45 ms) : tracé à 60 i/s sans à-coups
        const ah = Math.min(.045, Math.max(0, now - (TRACK.batT || now))), x = S.bx + (TRACK.vx || 0) * ah * W, y = S.by + (TRACK.vy2 || 0) * ah * H;
        const r = 7 + S.flash * 14, gr = g.createRadialGradient(x, y, 1, x, y, r * 2.2); gr.addColorStop(0, 'rgba(255,248,230,.95)'); gr.addColorStop(1, 'rgba(233,199,123,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill();
        // traînée : les 0,35 dernières secondes du geste
        const hs = S.hist; if (hs.length > 3) { g.lineCap = 'round'; for (let i = 1; i < hs.length; i++) { const a = 1 - (now - hs[i].t) / .35; if (a <= 0) continue; g.strokeStyle = `rgba(233,199,123,${a * .55})`; g.lineWidth = 1 + a * 3; g.beginPath(); g.moveTo(hs[i - 1].x * H, hs[i - 1].y * H); g.lineTo(hs[i].x * H, hs[i].y * H); g.stroke(); } }
      }
      if (S.flash > .02) { g.strokeStyle = `rgba(233,199,123,${S.flash})`; g.lineWidth = 1.5; g.beginPath(); g.arc(S.bx || W / 2, S.by || H * .45, 16 + (1 - S.flash) * 60, 0, 7); g.stroke(); }
      g.textAlign = 'center';
      if (S.prepT && now - S.prepT < 1.4 && S.phase !== 'playing') { g.fillStyle = `rgba(233,199,123,${1 - (now - S.prepT) / 1.4})`; g.font = "italic 500 32px 'Cormorant Garamond',serif"; g.fillText('Levée… l’orchestre attaque au prochain temps', W / 2, H * .28); }
      if (S.judge && !S.auto && now - S.judgeT < 1.1) { const k = (now - S.judgeT) / 1.1; g.globalAlpha = 1 - k * k; g.fillStyle = S.judge.score >= .75 ? '#f3e2b0' : '#f0a99c'; g.font = "italic 600 30px 'Cormorant Garamond',serif"; g.fillText(S.judge.label + (S.judge.combo >= 3 ? '   ×' + S.judge.combo : ''), W / 2, H * .34 - k * 26); g.globalAlpha = 1; }
      if (now - hudT >= .1) this.hud(now);
    },
    // panneau du haut, 10 fois par seconde, et seulement les valeurs qui ont changé (pas de mise en page inutile)
    hud(now) {
      hudT = now;
      const set = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
      set('mTempo', '♩ ' + Math.round(currentBPM()));
      set('mDyn', nuance(S.db));
      set('mSec', SEC_NAME[S.section] || 'Tutti');
      set('mState', { idle: 'en attente', playing: 'joue', fermata: "point d'orgue", paused: 'coupure', finished: 'bravo !' }[S.phase]);
      set('mAcc', S.auto ? 'auto' : S.scored ? Math.round(S.accSum / S.scored * 100) + ' %' : '—');
    }
  };
}
