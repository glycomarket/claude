/* =====================================================================
   INTERFACE MAESTRO — « programme de concert »
   Accueil plein écran posé sur la salle (floutée) : programme du soir,
   choix du rôle, mode de direction, salle à deux, régie sur deux écrans.
   Typographie : Cormorant Garamond (titres, programme), Inter (interface),
   JetBrains Mono (valeurs) — polices déjà chargées par la maquette.
   ===================================================================== */
import { S, PIECE, SECTIONS, SEC_NAME, nowS, toast, on } from '../js/core.js';
import { currentBPM, musicPhase, lvl, LEVELS } from '../js/audio.js';
import { L, LANG, setLang } from '../js/i18n.js';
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
#mHud small{display:block;font:600 10.5px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--m-mute);margin-bottom:2px}
#mHud b{font:500 17px 'JetBrains Mono',monospace;color:var(--m-ink);white-space:nowrap}#mHud i{font:italic 600 22px/1 'Cormorant Garamond',serif;color:var(--m-gold)}
#mOpen{pointer-events:auto;cursor:pointer;padding:0 18px;border:1px solid var(--m-gold);border-radius:14px;background:linear-gradient(180deg,rgba(233,199,123,.22),rgba(184,137,58,.12));color:var(--m-gold);font:600 12px Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase}
#mOpen:hover{background:linear-gradient(180deg,rgba(233,199,123,.36),rgba(184,137,58,.2))}
#netStatus{pointer-events:auto;padding:0 14px;display:flex;align-items:center;gap:8px;font:500 12px Inter,sans-serif;color:var(--m-ink);background:var(--m-glass);border:1px solid var(--m-line);border-radius:14px}#netStatus span{width:8px;height:8px;border-radius:50%}
#mChips{position:fixed;z-index:39;right:14px;top:84px;display:flex;gap:4px;padding:5px;pointer-events:auto}
/* spectateur (rôle Écouter) : pas d'outils de chef, seulement tempo, nuance et état de l'orchestre */
body.m-listen #mBeatHud,body.m-listen #mHud>div:nth-child(4),body.m-listen #mHud>div:nth-child(6),body.m-listen #mHud>div:nth-child(7),body.m-listen #mChips,body.m-listen #mPad,body.m-listen #mTiming{display:none!important}
#mChips button{min-height:34px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:var(--m-mute);font:500 13px Inter,sans-serif;cursor:pointer;letter-spacing:.02em}
#mChips button.on{background:linear-gradient(180deg,rgba(233,199,123,.3),rgba(184,137,58,.18));color:var(--m-ink);box-shadow:inset 0 0 0 1px var(--m-line)}
#mGuide{position:fixed;inset:0;z-index:38;pointer-events:none;width:100%;height:100%}
#mPad{position:fixed;z-index:38;right:3vw;top:20vh;width:min(32vw,400px);height:48vh;border:1px solid var(--m-line);border-radius:22px;background:radial-gradient(ellipse at 50% 85%,rgba(233,199,123,.12),transparent 70%),rgba(10,8,10,.25);touch-action:none;cursor:crosshair}
#mPad span{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);white-space:nowrap;padding:4px 10px;border-radius:999px;background:rgba(10,8,10,.62);text-align:center;font:500 11px Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#d8cbb8}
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
/* ---------- langue, niveau, note finale ---------- */
.mLang{position:absolute;right:0;top:0;display:flex;gap:4px}.mLang button{display:block!important;min-width:38px;min-height:30px;border-radius:8px;border:1px solid var(--m-line);background:rgba(0,0,0,.35);color:var(--m-mute);font:600 11px Inter,sans-serif;letter-spacing:.12em;cursor:pointer}.mLang button.on{color:#1b1206;background:var(--m-gold);border-color:var(--m-gold)}
#mPage,.mStartCard{position:relative}
#mEnd .grade{font:500 64px/1 'Cormorant Garamond',serif;color:var(--m-gold);margin:4px 0 2px}#mEnd .rec{font:600 11px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#7fd18c;min-height:14px;margin-bottom:10px}
/* messages en haut tant qu'une carte (départ, menu, fin) occupe le centre : jamais sur le bouton principal */
body:has(#mStart:not([hidden])) #mToast,body:has(#mModal:not([hidden])) #mToast,body:has(#mEnd:not([hidden])) #mToast{bottom:auto;top:16px}
/* ---------- panneau épuré (I : détails), badge qualité, répétition, régie ---------- */
body:not(.m-hudfull) #mHud>div:nth-child(4),body:not(.m-hudfull) #mHud>div:nth-child(5),body:not(.m-hudfull) #mHud>div:nth-child(6){display:none}
#mQual{pointer-events:auto;cursor:pointer;padding:0 12px;border:1px solid var(--m-line);color:var(--m-mute);font:600 10.5px Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;line-height:1.3;text-align:left}#mQual b{display:block;font:500 13px 'JetBrains Mono',monospace;letter-spacing:0;text-transform:none;color:var(--m-ink)}#mQual.warn b{color:#f0a99c}
#mStart .sRow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px}#mStart .sRow .mBtn{min-height:38px}#mStart .sRow .hl{border-color:var(--m-gold);color:var(--m-gold);box-shadow:0 0 0 1px rgba(233,199,123,.3)}
#mStart .sPre{margin:6px 2px 0;font:400 12px Inter,sans-serif;color:var(--m-mute);text-align:left;min-height:16px}#mStart .sPre.ok{color:#9fdcaa}#mStart .sPre.ko{color:#f0a99c}
#mRegieGuide{position:fixed;z-index:63;inset:0;display:grid;place-items:center;background:rgba(4,3,5,.6);padding:16px}#mRegieGuide .card{max-width:520px;padding:24px;color:var(--m-ink);font:400 14px/1.55 Inter,sans-serif}#mRegieGuide h3{margin:0 0 8px;font:500 30px 'Cormorant Garamond',serif;color:var(--m-gold)}#mRegieGuide li{margin:6px 0}#mRegieGuide kbd{font:600 11px 'JetBrains Mono',monospace;border:1px solid var(--m-line);border-radius:4px;padding:1px 5px}
/* ---------- téléphone / tablette ---------- */
#mView,#mRotate{display:none}.mPrio{display:none}body.m-mobile .mPrio{display:block}body.m-mobile #mStart .hint{display:none}
body.m-mobile .head,body.m-mobile #ui{display:none!important}body.m-mobile #view{bottom:0!important}
body.m-mobile #mDock{top:max(6px,env(safe-area-inset-top));right:max(6px,env(safe-area-inset-right));gap:6px}
body.m-mobile #mHud{padding:5px 2px}body.m-mobile #mHud>div{padding:0 8px;min-width:0}body.m-mobile #mHud small{font-size:8px;letter-spacing:.1em}
body.m-mobile #mHud b{font-size:13px}body.m-mobile #mHud i{font-size:17px}
body.m-mobile #mHud>div:nth-child(4),body.m-mobile #mHud>div:nth-child(5),body.m-mobile #mHud>div:nth-child(6){display:none!important}body.m-mobile #mQual{display:none}
body.m-mobile #mOpen{padding:0 12px;font-size:10px}
body.m-mobile #mChips{top:auto;right:auto;left:max(6px,env(safe-area-inset-left));bottom:max(6px,env(safe-area-inset-bottom));max-width:52vw;overflow-x:auto;scrollbar-width:none}
body.m-mobile #mChips button{min-height:36px;padding:0 11px;font-size:12px;white-space:nowrap}
body.m-mobile #mPad{right:max(8px,env(safe-area-inset-right));top:auto;bottom:max(8px,env(safe-area-inset-bottom));width:44vw;height:62vh;border-radius:18px}
body.m-mobile #mView{display:block;position:fixed;z-index:39;left:max(6px,env(safe-area-inset-left));bottom:calc(max(6px,env(safe-area-inset-bottom)) + 50px);min-height:36px;padding:0 14px;border:1px solid var(--m-line);color:var(--m-ink);font:500 12px Inter,sans-serif}
body.m-mobile #cam{width:128px;height:96px;left:max(6px,env(safe-area-inset-left));top:max(6px,env(safe-area-inset-top))}
body.m-mobile #mToast{bottom:auto;top:92px;font-size:13px;padding:9px 14px}
body.m-mobile #mStart{padding:8px;overflow:auto;place-items:start center}body.m-mobile #mStart .card{padding:44px 16px 16px;margin:auto 0}
body.m-mobile #mStart h2{font-size:28px}body.m-mobile #mStart .mSeg button{min-height:34px;font-size:12px}body.m-mobile #mStart .mCTA{margin-top:12px;min-height:50px}
body.m-mobile #mEnd .card{padding:20px 16px}body.m-mobile #mEnd h2{font-size:44px}body.m-mobile #mEnd .grade{font-size:44px}
@media (max-height:500px){body.m-mobile #mStart .card{padding:34px 14px 10px;width:min(640px,100%)}body.m-mobile #mStart .comp,body.m-mobile #mStart .who,body.m-mobile #mStart .mSeg button small,body.m-mobile #mStart .mSegLbl span{display:none}
  body.m-mobile #mStart h2{font-size:22px;margin:4px 0 2px}body.m-mobile #mStart .mSegLbl{margin:6px 2px 0}body.m-mobile #mStart .mSeg{margin-top:4px}body.m-mobile #mStart .mSeg button{min-height:30px;padding:3px}
  body.m-mobile #mStart #sDir,body.m-mobile #mStart .mPrio{display:grid;grid-template-columns:11.5em 1fr;gap:5px 10px;align-items:center;text-align:left}body.m-mobile #mStart #sDir .mSegLbl,body.m-mobile #mStart .mPrio .mSegLbl{margin:0}body.m-mobile #mStart #sDir .mSeg,body.m-mobile #mStart .mPrio .mSeg{margin:0}body.m-mobile #mStart .mPrio{margin-top:5px}body.m-mobile #mStart .mCTA{margin-top:10px;min-height:42px}body.m-mobile #mStart .hint{margin-top:6px}body.m-mobile #mStart .mLang{top:8px;right:8px}body.m-mobile #mStart .mLang button{min-height:24px}}
@media (orientation:portrait){body.m-mobile #mRotate{display:block;position:fixed;z-index:61;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));padding:10px 14px;border-radius:12px;background:rgba(12,10,12,.9);border:1px solid var(--m-line);color:var(--m-gold);font:500 13px Inter,sans-serif;text-align:center}
  body.m-mobile #mPad{width:auto;left:12px;right:12px;height:38vh;bottom:64px}body.m-mobile #mChips{max-width:none;right:6px;bottom:auto;top:58px}body.m-mobile #mView{bottom:auto;top:102px}}
/* ---------- interface selon le rôle ---------- */
body.m-cond #console{display:none!important}
body.m-regie #mChips,body.m-regie #mPad{display:none!important}
/* ---------- carte de départ (jeu lancé depuis le site : les choix sont déjà faits) ---------- */
#mStart{position:fixed;inset:0;z-index:62;display:grid;place-items:center;padding:16px;background:radial-gradient(ellipse at 50% 45%,rgba(20,12,8,.35),rgba(4,3,5,.86) 75%);color:var(--m-ink);font-family:Inter,system-ui,sans-serif}
#mStart .card{position:relative;width:min(600px,100%);padding:54px 30px 24px;text-align:center}#mStart .mLang{right:14px;top:14px}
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
  solo: { ic: '🎼', t: L('Diriger', 'Conduct'), d: L('Seul en scène : vous dirigez, la lumière suit la musique toute seule.', 'Alone on stage: you conduct, the lights follow the music by themselves.') },
  chef: { ic: '🤝', t: L('Diriger à deux', 'Conduct as a duo'), d: L('Vous êtes le chef ; un ingénieur lumière vous rejoint depuis un autre PC.', 'You are the conductor; a lighting engineer joins from another PC.') },
  regie: { ic: '💡', t: L('Régie lumière', 'Lighting desk'), d: L('Projecteurs, couleurs, effets et écran — sur un ou deux écrans.', 'Spotlights, colours, effects and screen — on one or two displays.') },
  listen: { ic: '🎧', t: L('Écouter', 'Listen'), d: L('Installez-vous : l’orchestre joue la partition au tempo écrit.', 'Sit back: the orchestra plays the score at the written tempo.') }
};
const LEVEL_INFO = {
  debutant: [L('Débutant', 'Beginner'), L('l’orchestre vous attend', 'the orchestra waits for you')],
  musicien: [L('Musicien', 'Musician'), L('équilibré', 'balanced')],
  maestro: [L('Maestro', 'Maestro'), L('exigeant, au cordeau', 'demanding, razor-sharp')]
};
const levelSeg = id => `<div class="mSegLbl">${L('Niveau', 'Level')}</div><div class="mSeg" id="${id}">` + Object.entries(LEVEL_INFO).map(([k, [t, d]]) => `<button data-lv="${k}">${t}<small>${d}</small></button>`).join('') + '</div>';
const prioSeg = id => `<div class="mPrio"><div class="mSegLbl">${L('Image', 'Picture')}</div><div class="mSeg" id="${id}"><button data-pr="fluide">${L('Fluidité', 'Smoothness')}<small>${L('60 images/s', '60 fps')}</small></button><button data-pr="nette">${L('Netteté max', 'Max sharpness')}<small>${L('définition de l’écran, 30 images/s', 'screen resolution, 30 fps')}</small></button></div></div>`;
const langSwitch = () => `<div class="mLang"><button data-lang="fr" class="${LANG === 'fr' ? 'on' : ''}" title="Français">FR</button><button data-lang="en" class="${LANG === 'en' ? 'on' : ''}" title="English">EN</button></div>`;
const beatSeg = id => `<div class="mSegLbl">${L('Battue', 'Beating')} <span>${L('touche T pendant le concert', 'T key during the concert')}</span></div>
          <div class="mSeg" id="${id}"><button data-bm="temps">${L('Par temps', 'In beats')}<small>${L('un geste = un temps', 'one gesture = one beat')}</small></button><button data-bm="mesure">${L('À la mesure', 'In bars')}<small>${L(`un geste = une mesure (${meter()} temps)`, `one gesture = one bar (${meter()} beats)`)}</small></button></div>`;

export function buildUI(api) {
  const MOUSE = api.mobile ? L('Doigt · écran tactile', 'Finger · touchscreen') : L('Souris &amp; clavier', 'Mouse &amp; keyboard');
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const box = document.createElement('div');
  box.innerHTML = `
  <div id="mDock"><div id="mHud" class="mg"><div><small>Tempo</small><b id="mTempo">♩ —</b></div><div class="clk" id="mBeatHud" title="${L('Changer de battue (T)', 'Switch beating (T)')}"><small>${L('Battue', 'Beating')}</small><b id="mBeatLbl">—</b></div><div><small>${L('Nuance', 'Dynamics')}</small><i id="mDyn">mf</i></div><div><small>${L('Pupitre', 'Section')}</small><b id="mSec">Tutti</b></div><div><small>${L('Orchestre', 'Orchestra')}</small><b id="mState">—</b></div><div><small>${L('Précision', 'Accuracy')}</small><b id="mAcc">—</b></div><div><small>Score</small><b id="mPts">0</b></div></div>
    <div id="netStatus" hidden></div><button id="mQual" class="mg" title="${L('Qualité d’image — cliquer pour le diagnostic (D)', 'Picture quality — click for diagnostics (D)')}">${L('Image', 'Picture')}<b id="mQualV">—</b></button><button id="mOpen" title="${L('Programme (Échap)', 'Programme (Esc)')}">${L('Programme', 'Programme')}</button></div>
  <div id="mChips" class="mg"></div>
  <canvas id="mGuide"></canvas>
  <div id="mPad" hidden><span>${api.mobile ? L('Battez ici avec le doigt', 'Beat here with your finger') : L('Zone de battue · touche J', 'Beating zone · J key')}</span></div>
  <button id="mView" class="mg" title="${L('Changer de vue', 'Change view')}">${L('Vue', 'View')}</button>
  <div id="mRotate">${L('Tournez le téléphone à l’horizontale pour plus de confort', 'Turn your phone sideways for a better view')}</div>
  <div id="cam" class="mg"><canvas id="camCanvas" width="400" height="300"></canvas></div><button id="bCam" hidden></button>
  <div id="mToast" class="mg"></div>
  <div id="mModal"><div id="mPage">
    ${langSwitch()}<figure class="mHero"><img src="${HERO}" alt="${L('L’orchestre sur la scène du Grand Auditorium', 'The orchestra on the Grand Auditorium stage')}"><figcaption class="cap"><span>${L('Grand Auditorium · ce soir', 'Grand Auditorium · tonight')}</span><b>${PIECE.title}</b></figcaption></figure>
    <header class="mHead"><div class="over">${L('Philharmonie Luxembourg · Grand Auditorium · Saison 2026/27', 'Philharmonie Luxembourg · Grand Auditorium · 2026/27 season')}</div><h1>Maestro</h1><p>${L('Ce soir, l’orchestre est entre vos mains.', 'Tonight, the orchestra is in your hands.')}</p></header>
    <div class="mCols">
      <section><div class="mRule">${L('Programme du soir', 'Tonight’s programme')}</div><div class="mProg" id="mPieces"></div>
        <div class="mBox" id="mStemsBox"><label><span style="flex:1">${L('Pistes séparées par instrument', 'Separate tracks per instrument')} <small style="display:block;color:var(--m-mute)" id="mStemsInfo">${L('Chargez un MP3 par instrument : chaque pupitre devient isolable à 100 %.', 'Load one MP3 per instrument: every section can then be 100 % isolated.')}</small></span><span class="mBtn" style="display:inline-flex;align-items:center">${L('Choisir…', 'Choose…')}</span><input id="mStems" type="file" accept="audio/*" multiple hidden></label></div>
      </section>
      <section><div class="mRule">${L('Votre rôle', 'Your role')}</div><div class="mRoles" id="mRoles"></div>
        <div id="mDirBox"><div class="mSeg" id="mMode"><button data-dm="cam" class="on">${L('Caméra · deux mains', 'Camera · both hands')}</button><button data-dm="mouse">${MOUSE}</button></div>
          ${beatSeg('mBeat')}
          ${levelSeg('mLevel')}
          ${prioSeg('mPrio')}</div>
        <div class="mBox" id="mNet" hidden><div class="mNetRow"><input id="roomCode" placeholder="MAES-4281" maxlength="9" autocomplete="off" spellcheck="false"><button class="mBtn" id="mCreate">${L('Créer la salle', 'Create room')}</button><button class="mBtn" id="mJoin">${L('Rejoindre', 'Join')}</button><button class="mBtn" id="mCopy" title="${L('Copier le code', 'Copy code')}">⧉</button></div>
          <p class="mNote">${L('L’un crée la salle, l’autre la rejoint avec le même code. Le chef dirige ; la régie entend l’orchestre le suivre et éclaire la scène. Chacun voit l’autre en direct.', 'One player creates the room, the other joins with the same code. The conductor conducts; the lighting desk hears the orchestra follow and lights the stage. Each sees the other live.')}</p></div>
        <div class="mBox" id="mTwoBox" hidden><label><input type="checkbox" id="mTwo"> <span><b style="font-weight:600">${L('Régie sur deux écrans', 'Two-screen lighting desk')}</b><small style="display:block;color:var(--m-mute)">${L('La console lumière s’ouvre sur le second écran (HDMI), la salle vue depuis la régie reste sur celui-ci.', 'The lighting console opens on the second (HDMI) screen; the hall seen from the booth stays on this one.')}</small></span></label></div>
      </section>
    </div>
    <div class="mGo"><button class="mCTA" id="mGo">${L('Lever la baguette', 'Raise the baton')}</button><button class="mBtn" id="mReh">${L('Répétition guidée · 1 min', 'Guided rehearsal · 1 min')}</button><div class="mStatus" id="mLoadMsg">${L('Choisissez une œuvre et votre rôle.', 'Choose a piece and your role.')}</div></div>
    <div class="mLegend"><div><b>${L('Main droite', 'Right hand')}</b><span>${L('donne le tempo', 'sets the tempo')}</span></div><div><b>${L('Main gauche · hauteur', 'Left hand · height')}</b><span>${L('règle la nuance', 'sets the dynamics')}</span></div><div><b>${L('Main gauche · côté', 'Left hand · side')}</b><span>${L('choisit le pupitre', 'picks the section')}</span></div><div><b>${L('Poing fermé', 'Closed fist')}</b><span>${L('coupe l’orchestre', 'cuts the orchestra off')}</span></div></div>
  </div></div>
  <div id="mEnd" hidden><div class="card mg"><h2>Bravo !</h2><p>${L('La salle se lève — l’orchestre salue son chef.', 'The audience rises — the orchestra salutes its conductor.')}</p><div class="grade" id="eGrade"></div><div class="rec" id="eRec"></div><div class="stats"><div><small>Score</small><b id="ePts">—</b></div><div><small>${L('Précision', 'Accuracy')}</small><b id="eAcc">—</b></div><div><small>${L('Meilleure série', 'Best streak')}</small><b id="eCombo">—</b></div><div><small>Tempo</small><b id="eTempo">—</b></div></div><div class="row"><button class="mCTA" id="eAgain" style="min-width:220px">${L('Rejouer', 'Play again')}</button><button class="mBtn" id="eProg">${L('Programme', 'Programme')}</button></div></div></div>
  <div id="mStart" hidden><div class="card mg">${langSwitch()}
    <div class="over" id="sOver"></div>
    <div class="comp">${PIECE.composer || ''}</div><h2>${PIECE.title}</h2><div class="who" id="sWho"></div>
    <div id="sDir">${beatSeg('sBeat')}
      <div class="mSegLbl">${L('Direction', 'Conducting with')}</div>
      <div class="mSeg" id="sMode"><button data-dm="cam">${L('Caméra · deux mains', 'Camera · both hands')}</button><button data-dm="mouse">${MOUSE}</button></div>
      <div class="sPre" id="sPre"></div>
      ${levelSeg('sLevel')}</div>
    ${prioSeg('sPrio')}
    <button class="mCTA" id="sGo"></button>
    <div class="sRow"><button class="mBtn" id="sReh">${L('Répétition guidée · 1 min', 'Guided rehearsal · 1 min')}</button><button class="mBtn" id="sDiag">${L('Diagnostic image', 'Picture diagnostics')}</button></div>
    <div class="hint" id="sHint"></div>
  </div></div>
  <div id="mConsoleBar"><b>${L('Régie lumière', 'Lighting desk')}</b><span id="mConsoleInfo">${L('Console reliée à la salle — chaque réglage s’affiche aussitôt sur l’autre écran.', 'Console linked to the hall — every setting shows up instantly on the other screen.')}</span><button class="mBtn" id="mFull">⛶ ${L('Plein écran', 'Full screen')}</button></div>`;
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
  let mode = api.startMode || 'cam';
  document.querySelectorAll('#mMode button').forEach(x => x.classList.toggle('on', x.dataset.dm === mode));
  // téléphone : les vues de la maquette (barre du bas masquée) défilent avec un seul bouton
  const VIEWS = ['chef', 'scene', 'parterre', 'violon', 'cuivres', 'balcon'];
  let vi = 0;
  $('mView').onclick = () => { vi = (vi + 1) % VIEWS.length; const b = document.querySelector(`[data-view="${VIEWS[vi]}"]`); if (b) b.click(); };
  const CTA = { solo: L('Lever la baguette', 'Raise the baton'), chef: L('Lever la baguette', 'Raise the baton'), regie: L('Prendre la régie', 'Take the lighting desk'), listen: L('Entrer dans la salle', 'Enter the hall') };
  const setRole = r => {
    S.role = r; document.querySelectorAll('#mRoles .mTicket').forEach(b => b.classList.toggle('on', b.dataset.role === r));
    $('mNet').hidden = !(r === 'chef' || r === 'regie'); $('mDirBox').hidden = !(r === 'solo' || r === 'chef'); $('mTwoBox').hidden = r !== 'regie'; $('mStemsBox').hidden = r === 'regie';
    $('mGo').textContent = CTA[r];
  };
  document.querySelectorAll('#mRoles .mTicket').forEach(b => b.onclick = () => setRole(b.dataset.role));
  setRole(['solo', 'chef', 'regie', 'listen'].includes(S.role) ? S.role : 'solo');
  document.querySelectorAll('#mMode button').forEach(b => b.onclick = () => { mode = b.dataset.dm; document.querySelectorAll('#mMode button').forEach(x => x.classList.toggle('on', x === b)); if (mode === 'cam' && api.preload) api.preload(); });
  // ---------- salle à deux ----------
  const copy = c => c && Promise.resolve().then(() => navigator.clipboard.writeText(c)).then(() => toast(L('Code ' + c + ' copié — transmettez-le à l’autre poste.', 'Code ' + c + ' copied — send it to the other PC.'))).catch(() => toast(L('Code de salle : ', 'Room code: ') + c));
  $('roomCode').value = new URLSearchParams(location.search).get('room') || '';
  $('mCreate').onclick = async () => { try { const c = await api.hostRoom(S.role, $('roomCode').value); $('roomCode').value = c; copy(c); } catch (e) { toast(e.message); } };
  $('mJoin').onclick = async () => { try { await api.joinRoom(S.role, $('roomCode').value); } catch (e) { toast(e.message); } };
  $('mCopy').onclick = () => copy($('roomCode').value);
  // ---------- pistes séparées ----------
  $('mStems').onchange = e => { const f = [...e.target.files]; if (!f.length) return; import('../js/audio.js').then(m => { m.initAudio(); const l = api.loadStems(f); $('mStemsInfo').textContent = l.length + L(' pistes · ', ' tracks · ') + SECTIONS.map(s => SEC_NAME[s] + ' ' + l.filter(x => x.sec === s).length).join(' · '); }); };
  // ---------- départ ----------
  // ---------- carte de départ / pause (mode intégré au site) ----------
  let sMode = api.startMode || 'cam';
  const syncSMode = () => document.querySelectorAll('#sMode button').forEach(b => b.classList.toggle('on', b.dataset.dm === sMode));
  // préchargement de la détection dès que « Caméra » est choisie : prête au moment de lever la baguette
  const PRE = { loading: L('Détection des mains : chargement…', 'Hand tracking: loading…'), ready: L('Détection des mains prête ✓', 'Hand tracking ready ✓'), fail: L('Détection indisponible (connexion ?) — la souris reste possible', 'Tracking unavailable (connection?) — the mouse still works') };
  const showPre = st => { const el = $('sPre'); if (!el) return; el.textContent = st ? PRE[st] || '' : ''; el.className = 'sPre' + (st === 'ready' ? ' ok' : st === 'fail' ? ' ko' : ''); };
  api.onPreload && api.onPreload(showPre);
  const maybePreload = () => { if (sMode === 'cam' && (S.role === 'solo' || S.role === 'chef') && api.preload) api.preload(); else showPre(null); };
  document.querySelectorAll('#sMode button').forEach(b => b.onclick = () => { sMode = b.dataset.dm; mode = sMode; syncSMode(); maybePreload(); });
  document.querySelectorAll('#sBeat button').forEach(b => b.onclick = () => api.toggleBeatMode(b.dataset.bm));
  syncSMode();
  const WHO = { solo: L('Vous dirigez l’orchestre', 'You conduct the orchestra'), chef: L('Vous dirigez · un ingénieur lumière vous rejoint', 'You conduct · a lighting engineer joins you'), regie: L('Régie lumière · la musique suit le chef', 'Lighting desk · the music follows the conductor'), listen: L('Concert · l’orchestre joue au tempo écrit', 'Concert · the orchestra plays at the written tempo') };
  const fillStart = () => {
    const paused = S.started;
    $('sOver').textContent = paused ? 'Pause' : 'Philharmonie Luxembourg · Grand Auditorium';
    $('sWho').textContent = WHO[S.role] || WHO.solo;
    $('sDir').hidden = !(S.role === 'solo' || S.role === 'chef');
    $('sGo').textContent = paused ? L('Reprendre', 'Resume') : CTA[S.role] || CTA.solo;
    $('sHint').textContent = S.role === 'regie' ? L('Échap : pause', 'Esc: pause') : L('Échap : pause · J : battre au clavier · T : battue · I : détails · D : diagnostic', 'Esc: pause · J: beat with keyboard · T: beating · I: details · D: diagnostics');
    const conductor = S.role === 'solo' || S.role === 'chef';
    $('sReh').hidden = !conductor || paused; $('sReh').classList.toggle('hl', !!(api.firstTime && api.firstTime()));
    if (conductor && !paused && api.firstTime && api.firstTime()) $('sReh').textContent = L('Première fois ? Répétition guidée · 1 min', 'First time? Guided rehearsal · 1 min');
    if (!paused) maybePreload();
  };
  $('sReh').onclick = () => { $('mStart').hidden = true; api.rehearse(sMode); };
  $('sDiag').onclick = () => api.toggleDiag && api.toggleDiag();
  $('mReh').onclick = () => { if (S.role === 'listen' || S.role === 'regie') return; $('mModal').hidden = true; api.rehearse(mode); };
  $('mQual').onclick = () => api.toggleDiag && api.toggleDiag();
  $('sGo').onclick = () => {
    if (S.started && S.role !== 'listen') { const want = sMode; $('mStart').hidden = true; if ((want === 'cam') !== (S.mode === 'camera')) api.begin(want); return; }
    $('mStart').hidden = true;
    if (S.role === 'listen') { S.role = 'solo'; return api.begin('auto'); }
    if (S.role === 'regie') return api.begin('regie', { twoScreens: new URLSearchParams(location.search).get('twoscreens') === '1' });
    api.begin(sMode);
  };
  if (api.embed) { $('mModal').hidden = true; $('mOpen').textContent = 'Pause'; if (!api.scenario) { fillStart(); $('mStart').hidden = false; } }
  // ---------- langue et niveau ----------
  document.querySelectorAll('.mLang button').forEach(b => b.onclick = () => { if (b.dataset.lang !== LANG) setLang(b.dataset.lang); });
  const syncLevel = () => document.querySelectorAll('#mLevel button,#sLevel button').forEach(b => b.classList.toggle('on', b.dataset.lv === S.level));
  document.querySelectorAll('#mLevel button,#sLevel button').forEach(b => b.onclick = () => { S.level = b.dataset.lv; try { localStorage.setItem('maestro-level', S.level); } catch (_) { } syncLevel(); });
  syncLevel();
  const syncPrio = () => document.querySelectorAll('#mPrio button,#sPrio button').forEach(b => b.classList.toggle('on', b.dataset.pr === S.prio));
  document.querySelectorAll('#mPrio button,#sPrio button').forEach(b => b.onclick = () => { api.setPrio(b.dataset.pr); syncPrio(); });
  syncPrio();
  $('mGo').onclick = () => {
    if (S.role === 'listen') { S.role = 'solo'; return api.begin('auto'); }
    if (S.role === 'regie') return api.begin('regie', { twoScreens: $('mTwo').checked });
    api.begin(mode);
  };
  $('mOpen').onclick = () => { if (api.embed) { fillStart(); $('mStart').hidden = false; } else $('mModal').hidden = false; };
  $('eProg').hidden = !!api.embed && !api.scenario;
  document.querySelectorAll('#mBeat button').forEach(b => b.onclick = () => api.toggleBeatMode(b.dataset.bm));
  $('mBeatHud').onclick = () => api.toggleBeatMode();
  $('eAgain').onclick = () => api.replay();
  $('eProg').onclick = () => { if (api.scenario) return location.reload(); $('mEnd').hidden = true; $('mModal').hidden = false; };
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
    regieGuide() {
      try { if (localStorage.getItem('maestro-regie-guide')) return; localStorage.setItem('maestro-regie-guide', '1'); } catch (_) { }
      const d = document.createElement('div'); d.id = 'mRegieGuide';
      d.innerHTML = `<div class="card mg"><h3>${L('Premiers pas en régie', 'Lighting desk: first steps')}</h3><ol>
        <li>${L('<b>Cue list</b> : les ambiances toutes prêtes (touches <kbd>1</kbd>–<kbd>8</kbd> avec Maj). Commencez par là.', '<b>Cue list</b>: ready-made looks (<kbd>Shift</kbd>+<kbd>1</kbd>–<kbd>8</kbd>). Start here.')}</li>
        <li>${L('<b>Couleurs</b> : touches <kbd>6</kbd> à <kbd>0</kbd> ; suivez la nuance de la musique (bleu = piano, blanc = tutti).', '<b>Colours</b>: keys <kbd>6</kbd> to <kbd>0</kbd>; follow the music’s dynamics (blue = piano, white = tutti).')}</li>
        <li>${L('<b>Effets</b> : <kbd>Espace</kbd> flash sur un accent, <kbd>B</kbd> noir sur la coupure, <kbd>P</kbd> pulsation sur le tempo.', '<b>Effects</b>: <kbd>Space</kbd> flash on an accent, <kbd>B</kbd> blackout on the cut-off, <kbd>P</kbd> pulse on the beat.')}</li>
        <li>${L('<b>Poursuites</b> : <kbd>1</kbd>–<kbd>5</kbd> allument les pupitres ; éclairez celui qui a la mélodie.', '<b>Follow spots</b>: <kbd>1</kbd>–<kbd>5</kbd> light the sections; light the one carrying the melody.')}</li></ol>
        <div style="text-align:center;margin-top:12px"><button class="mCTA" style="min-width:200px">${L('Compris', 'Got it')}</button></div></div>`;
      d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d);
    },
    syncPrio() { document.querySelectorAll('#mPrio button,#sPrio button').forEach(b => b.classList.toggle('on', b.dataset.pr === S.prio)); },
    toggleStart() { if ($('mStart').hidden) { fillStart(); $('mStart').hidden = false; } else $('sGo').click(); },
    syncBeatMode() {
      const m = S.beatMode || 'temps';
      document.querySelectorAll('#mBeat button,#sBeat button').forEach(b => b.classList.toggle('on', b.dataset.bm === m));
      $('mBeatLbl').textContent = m === 'mesure' ? L('mesure', 'bars') : L('temps', 'beats');
    },
    showEnd() {
      if (S.auto) { $('mEnd').querySelector('p').textContent = L('La salle applaudit l’orchestre.', 'The audience applauds the orchestra.'); }
      const acc = S.scored ? S.accSum / S.scored : 0, pts = S.points || 0;
      $('eAcc').textContent = S.scored ? Math.round(acc * 100) + ' %' : '—';
      $('eCombo').textContent = S.bestCombo ? S.bestCombo + (S.beatMode === 'mesure' ? L(' mes.', ' bars') : L(' t.', ' beats')) : '—';
      $('eTempo').textContent = S.bpmMax ? Math.round(S.bpmMin) + '–' + Math.round(S.bpmMax) : '—';
      $('ePts').textContent = pts.toLocaleString(LANG === 'en' ? 'en-GB' : 'fr-FR');
      // note et record personnel (par morceau et par niveau, gardé dans ce navigateur)
      $('eGrade').textContent = S.auto || !S.scored ? '' : acc >= .92 ? 'S' : acc >= .82 ? 'A' : acc >= .68 ? 'B' : acc >= .5 ? 'C' : 'D';
      let best = 0; const key = `maestro-best-${PIECE.id}-${S.level}`;
      try { best = +localStorage.getItem(key) || 0; if (pts > best && !S.auto) localStorage.setItem(key, pts); } catch (_) { }
      $('eRec').textContent = S.auto || !S.scored ? '' : pts > best ? L('Nouveau record personnel !', 'New personal best!') : L(`Record : ${best.toLocaleString('fr-FR')} pts`, `Best: ${best.toLocaleString('en-GB')} pts`);
      $('mEnd').hidden = false;
    },
    hideEnd() { $('mEnd').hidden = true; },
    syncSection() { document.querySelectorAll('#mChips button').forEach(b => b.classList.toggle('on', b.dataset.msec === S.section)); },
    draw(now) {
      const W = innerWidth, H = innerHeight;
      const conducting = S.started && !S.auto && S.role !== 'regie' && (S.phase === 'playing' || S.phase === 'fermata');
      const busy = conducting || S.mode === 'camera' || S.flash > .02 || (S.started && !S.auto && (S.phase === 'idle' || S.phase === 'paused')) || (this.attT && now - this.attT < 1) || (S.judge && now - S.judgeT < 1.2);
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
      if (S.subFlash > .02) { g.strokeStyle = `rgba(255,248,230,${S.subFlash * .35})`; g.lineWidth = 1; g.beginPath(); g.arc(S.bx || W / 2, S.by || H * .45, 9 + (1 - S.subFlash) * 16, 0, 7); g.stroke(); }   // temps intermédiaire reconnu (à la mesure)
      if (S.flash > .02) { g.strokeStyle = `rgba(233,199,123,${S.flash})`; g.lineWidth = 1.5; g.beginPath(); g.arc(S.bx || W / 2, S.by || H * .45, 16 + (1 - S.flash) * 60, 0, 7); g.stroke(); }
      g.textAlign = 'center';
      // consigne de départ affichée tant que l'orchestre attend (et non plus 1,4 s) ; « Attaque ! » quand il part
      const waiting = S.started && !S.auto && !S.rehearsal && S.role !== 'regie' && (S.phase === 'idle' || S.phase === 'paused') && $('mStart').hidden && $('mModal').hidden && $('mEnd').hidden;
      if (waiting) {
        const armed = S.prepT && now - S.prepT < 3, up = lvl().upbeat, a = .65 + .35 * Math.sin(now * 4);
        g.fillStyle = `rgba(233,199,123,${armed ? 1 : a})`; g.font = `italic 500 ${Math.min(34, W / 24)}px 'Cormorant Garamond',serif`;
        g.fillText(!up ? L('Premier geste : l’orchestre part avec vous', 'First gesture: the orchestra starts with you') : armed ? L('Levée ✓ — attaque au prochain geste !', 'Upbeat ✓ — downbeat on your next gesture!') : L('Un geste de levée… puis l’attaque', 'One upbeat gesture… then the downbeat'), W / 2, H * .27);
      }
      if (S.phase === 'playing' && this.lastPhase !== 'playing' && !S.auto) this.attT = now;
      this.lastPhase = S.phase;
      if (this.attT && now - this.attT < .9) { const k = (now - this.attT) / .9; g.globalAlpha = 1 - k; g.fillStyle = '#fff7e6'; g.font = `italic 600 ${Math.min(52, W / 16)}px 'Cormorant Garamond',serif`; g.fillText(L('Attaque !', 'Downbeat!'), W / 2, H * .3 - k * 20); g.globalAlpha = 1; }
      if (S.judge && !S.auto && now - S.judgeT < 1.1) { const k = (now - S.judgeT) / 1.1; g.globalAlpha = 1 - k * k; g.fillStyle = S.judge.score >= .75 ? '#f3e2b0' : '#f0a99c'; g.font = "italic 600 30px 'Cormorant Garamond',serif"; g.fillText(S.judge.label + (S.judge.combo >= 3 ? '   ×' + S.judge.combo : ''), W / 2, H * .34 - k * 26); g.globalAlpha = 1; }
      if (conducting) this.timing(now, W, H);
      if (now - hudT >= .1) this.hud(now);
    },
    // Bande de timing : vos 12 derniers gestes, en avance (gauche) ou en retard (droite) sur ce que
    // l'on entend, sur les fenêtres Parfait / Juste / Presque du niveau ; à gauche, la pulsation de
    // l'orchestre (un éclat à chaque temps battu) pour caler le geste
    timing(now, W, H) {
      const ui = document.getElementById('ui'), base = ui && !document.body.classList.contains('m-salle') ? ui.offsetHeight : 0;
      const mob = document.body.classList.contains('m-mobile');
      const bw = Math.min(320, W * (mob ? .42 : .5)), bh = mob ? 24 : 30, x0 = (W - bw) / 2 + (mob ? -W * .06 : 0), y0 = mob ? 58 : H - base - (S.mode === 'camera' ? 104 : 52), cx = x0 + bw / 2, half = bw / 2 - 10, SC = 250;
      g.save();
      g.fillStyle = 'rgba(12,10,12,.72)'; g.beginPath(); g.roundRect(x0 - 40, y0, bw + 40, bh, 10); g.fill();
      const w = lvl().win, band = (ms, col) => { const d = Math.min(1, ms / SC) * half; g.fillStyle = col; g.fillRect(cx - d, y0 + 6, d * 2, bh - 12); };
      band(w[2] * 1000, 'rgba(240,169,156,.16)'); band(w[1] * 1000, 'rgba(233,199,123,.22)'); band(w[0] * 1000, 'rgba(127,209,140,.32)');
      g.fillStyle = 'rgba(255,248,230,.6)'; g.fillRect(cx - .5, y0 + 4, 1, bh - 8);
      const hs = S.errHist || [];
      hs.forEach((e, i) => {
        const age = now - e.t; if (age > 8) return;
        const x = cx + Math.max(-1, Math.min(1, e.ms / SC)) * half, last = i === hs.length - 1;
        g.globalAlpha = Math.max(.15, 1 - age / 8) * (last ? 1 : .7);
        g.fillStyle = g.strokeStyle = e.k === 0 ? '#7fd18c' : e.k === 1 ? '#e9c77b' : e.k === 2 ? '#f0c08c' : '#f0a99c';
        const r = last ? 5.5 : 3.6, cy = y0 + bh / 2; g.beginPath();
        if (e.k === 0) g.arc(x, cy, r, 0, 7);                                                          // ● Parfait
        else if (e.k === 1) { g.moveTo(x, cy - r); g.lineTo(x + r, cy); g.lineTo(x, cy + r); g.lineTo(x - r, cy); g.closePath(); }   // ◆ Juste
        else if (e.k === 2) { g.moveTo(x, cy - r); g.lineTo(x + r, cy + r); g.lineTo(x - r, cy + r); g.closePath(); }               // ▲ Presque
        else { g.lineWidth = 2; g.moveTo(x - r, cy - r); g.lineTo(x + r, cy + r); g.moveTo(x + r, cy - r); g.lineTo(x - r, cy + r); g.stroke(); return; } // ✕ raté
        g.fill();
      });
      g.globalAlpha = 1;
      g.font = '600 11px Inter,sans-serif'; g.fillStyle = 'rgba(169,154,136,.9)'; g.textBaseline = 'middle';
      g.textAlign = 'left'; g.fillText(L('avance', 'early'), x0 + 2, y0 + bh / 2); g.textAlign = 'right'; g.fillText(L('retard', 'late'), x0 + bw - 2, y0 + bh / 2);
      // pulsation de l'orchestre sur chaque temps battu (un éclat qui retombe)
      const ph = S.phase === 'playing' ? musicPhase() : .5, pulse = Math.exp(-ph * 7);
      g.fillStyle = `rgba(233,199,123,${.25 + .75 * pulse})`; g.beginPath(); g.arc(x0 - 20, y0 + bh / 2, 5 + 5 * pulse, 0, 7); g.fill();
      g.restore();
    },
    // Coach : un conseil au plus toutes les 9 s, seulement s'il sert
    coach(now) {
      if (!S.started || S.auto || S.role === 'regie' || now - (this.coachT || 0) < (S.mode === 'camera' && S.phase === 'idle' ? 6 : 9)) return;
      let msg = null;
      const h = (S.errHist || []).filter(e => now - e.t < 8);
      if (S.phase === 'playing' && h.length >= 4) {
        const m = h.slice(-4).reduce((a, e) => a + e.ms, 0) / 4, w = lvl().win[1] * 1000;
        if (m < -w) msg = L('Vous pressez l’orchestre : laissez venir le temps.', 'You are rushing the orchestra: let the beat come to you.');
        else if (m > w) msg = L('Vous traînez : marquez le temps un peu plus tôt.', 'You are dragging: mark the beat a little earlier.');
      }
      // caméra, avant le départ : dire ce qui manque au lieu de laisser attendre en silence
      let camHint = false;
      if (!msg && S.mode === 'camera' && (S.phase === 'idle' || S.phase === 'paused') && !S.rehearsal && performance.now() - (TRACK.camT || 0) > 5000) {
        const T = TRACK, nowP = performance.now() / 1000; camHint = true;
        if (!T.nres) msg = L('La détection des mains démarre… (quelques secondes la première fois)', 'Hand tracking is starting… (a few seconds the first time)');
        else if (!T.bat && nowP - (T.batT || 0) > 2) msg = L('Montrez votre main droite à la caméra, paume vers l’écran, à 1,5-2 m, lumière de face.', 'Show your right hand to the camera, palm facing the screen, 1.5-2 m away, light on your face.');
        else if ((T.fps || 30) < 7) msg = L(`Détection lente (${Math.round(T.fps || 0)} images/s) : fermez les autres onglets ou choisissez la qualité Éco. La souris et la touche J marchent aussi.`, `Slow tracking (${Math.round(T.fps || 0)} fps): close other tabs or pick Eco quality. Mouse and the J key also work.`);
        else if (T.bat && !(S.prepT && nowP - S.prepT < 8)) msg = L('Battez franchement : descente rapide puis petit rebond. 1er geste = levée, le 2e lance l’orchestre (secours : touche J).', 'Beat clearly: quick drop then a small bounce. 1st gesture = upbeat, the 2nd starts the orchestra (fallback: J key).');
      }
      if (!msg && S.mode === 'camera' && (S.phase === 'playing' || S.phase === 'fermata') && now - (TRACK.batT || now) > 1.5)
        msg = L('Main droite introuvable : reculez, bras dans le cadre, lumière de face.', 'Right hand not found: step back, arms in frame, light on your face.');
      if (!msg && S.phase === 'fermata') msg = L('Point d’orgue : reprenez la battue pour relancer l’orchestre.', 'Fermata: start beating again to restart the orchestra.');
      if (msg) { this.coachT = now; toast(msg, camHint ? 5200 : 3800, camHint ? 2 : 0); }   // (conseils caméra : affichés tout de suite, jamais en retard)
    },
    // panneau du haut, 10 fois par seconde, et seulement les valeurs qui ont changé (pas de mise en page inutile)
    hud(now) {
      hudT = now;
      const set = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
      set('mTempo', '♩ ' + Math.round(currentBPM()));
      set('mDyn', nuance(S.db));
      set('mSec', SEC_NAME[S.section] || 'Tutti');
      set('mState', { idle: L('en attente', 'waiting'), playing: L('joue', 'playing'), fermata: L("point d'orgue", 'fermata'), paused: L('coupure', 'cut off'), finished: 'bravo !' }[S.phase]);
      set('mAcc', S.auto ? 'auto' : S.scored ? Math.round(S.accSum / S.scored * 100) + ' %' : '—');
      set('mPts', (S.points || 0).toLocaleString(LANG === 'en' ? 'en-GB' : 'fr-FR'));
      const ql = window.__qLevel, QN = { ultra: 'Ultra', haute: L('Haute', 'High'), fluide: L('Fluide', 'Smooth'), eco: L('Éco', 'Eco') };
      set('mQualV', (QN[ql] || '—') + (ql === 'eco' ? ' ' + Math.round((window.__ecoScale || .8) * 100) + '%' : '') + (window.__fcap ? ' · 30' : ''));
      $('mQual').classList.toggle('warn', (window.__gpu || {}).kind === 'logiciel' || ql === 'eco');
      this.coach(now);
    }
  };
}
