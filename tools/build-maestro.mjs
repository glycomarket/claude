// Construit index.html = maquette « Philharmonie Luxembourg 3D » (src/, inchangée dans son rendu)
// + couche Maestro (maestro/*.js groupée par esbuild) + musiques embarquées (un seul fichier).
// Usage : node tools/build-maestro.mjs   (ESBUILD=chemin/vers/esbuild si non installé globalement)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const esbuild = require(process.env.ESBUILD || 'esbuild');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let html = fs.readFileSync(path.join(root, 'src/Philharmonie_Luxembourg_3D.html'), 'utf8');
// 1) seul point d'accroche dans la maquette : on expose son moteur (horloge des temps + console)
const hook = 'return{update:nt,S:r,';
if (!html.includes(hook)) throw new Error('Point d’accroche introuvable dans la maquette');
html = html.replace(hook, 'return window.__ep={beat:$,sections:s,update:nt,S:r,');
// 2 bis) gestes des musiciens et bras du chef : crochets optionnels (comportement d'origine si absents)
const PATCHES = [
  ['we.set(.035*Ve*H.amp*Xe+.02,.03*ut*H.amp*Xe,.02*ut*H.amp*Xe)', '(window.__mAnim?window.__mAnim(we,H,D):we.set(.035*Ve*H.amp*Xe+.02,.03*ut*H.amp*Xe,.02*ut*H.amp*Xe))'],
  // musiciens qui disparaissaient selon la vue : la sphère englobante de chaque groupe d'instances était
  // calculée au premier rendu, quand les avatars étaient encore tous empilés à l'origine → recalcul une
  // fois l'orchestre placé ; le chef (squelette animé par vos mains) n'est jamais masqué
  ['window.__musReady=T.length;', 'Oe.forEach(Z=>{Z.im.boundingSphere=null,Z.im.boundingBox=null}),window.__musReady=T.length;'],
  ['Ue.position.set(-11.5,mt+.25,0),Ue.rotation.y=-Math.PI/2,St.add(Ue)', 'Ue.position.set(-11.5,mt+.25,0),Ue.rotation.y=-Math.PI/2,Ue.traverse(o=>{o.isMesh&&(o.frustumCulled=!1)}),St.add(Ue)'],
  // fluidité : niveau « Éco » (définition ×0,8, ombres 512 recalculées une image sur deux), rendu 3D en
  // pause sous le menu plein écran (window.__pause3d), bouton Qualité qui parcourt les 4 niveaux
  ['fluide:{label:"Fluide",pr:()=>Math.min(devicePixelRatio,1.25),ao:!1,shadow:1024}}', 'fluide:{label:"Fluide",pr:()=>Math.min(devicePixelRatio,1.25),ao:!1,shadow:1024},eco:{label:"Éco",pr:()=>Math.min(devicePixelRatio,window.__ecoMax||1.25)*(window.__ecoScale||.8),ao:!1,shadow:1024,sharp:.55}}'],
  ['Al=["ultra","haute","fluide"]', 'Al=["ultra","haute","fluide","eco"]'],
  // fluidité (tous appareils, surtout portables et puces graphiques intégrées) : pas de conservation forcée de
  // chaque image (la photo 4K lit l'image juste après l'avoir dessinée), MSAA 2× sur téléphone/tablette
  ['Kt=new Ua({antialias:!1,powerPreference:"high-performance",preserveDrawingBuffer:!0})', 'Kt=new Ua({antialias:!1,powerPreference:"high-performance",preserveDrawingBuffer:!1})'],
  ['rM=new en(Fn(),Bn(),{type:gn,samples:4})', 'rM=new en(Fn(),Bn(),{type:gn,samples:Xu?2:4})'],
  // passe finale : renforcement de netteté adaptatif (le rendu Éco, calculé en définition réduite puis agrandi
  // par le navigateur, retrouve son piqué) ; niveau courant exposé (window.__qLevel) et libellé traduisible
  ['uniforms:{tDiffuse:{value:null},time:{value:0},grain:{value:.022}}', 'uniforms:{tDiffuse:{value:null},time:{value:0},grain:{value:.022},sharp:{value:0}}'],
  ['uniform sampler2D tDiffuse; uniform float time; uniform float grain;', 'uniform sampler2D tDiffuse; uniform float time; uniform float grain; uniform float sharp;'],
  ['vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);',
   'vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);\n      if (sharp > 0.0) { vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0)); vec3 nb = 0.25 * (texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb); vec3 dlt = c - nb; float amt = sharp * (1.0 - smoothstep(0.08, 0.35, max(max(abs(dlt.r), abs(dlt.g)), abs(dlt.b)))); c = clamp(c + dlt * amt * 2.0, 0.0, 1.0); }'],
  ['function Fs(i){Os=i;let e=sM[i],t=e.pr();', 'function Fs(i){Os=i;window.__qLevel=i;let e=sM[i],t=e.pr();try{Or.updateGtaoMaterial({samples:i==="ultra"?16:8}),Or.updatePdMaterial({samples:i==="ultra"?16:8})}catch(_){}wl.uniforms.sharp&&(wl.uniforms.sharp.value=(e.sharp||0)*(window.__sharpOff?0:1)*(t<devicePixelRatio*.95?1:.35));'],
  ['document.getElementById("qual").textContent=e.label', 'document.getElementById("qual").textContent=window.__qLabel?window.__qLabel(i,e.label):e.label'],
  ['++El>25&&Os!=="fluide"&&', '++El>25&&Os!=="eco"&&'],
  ['Fs(Al[(Al.indexOf(Os)+1)%3])', 'Fs(Al[(Al.indexOf(Os)+1)%4])'],
  ['!(Gn<=0)&&(Gn--,', '!(Gn<=0||window.__pause3d||window.__fcap&&i-(window.__lr||0)<window.__fcap)&&(window.__lr=i,Gn--,'],
  ['wl.uniforms.time.value=i%1e3/1e3,di.render()', 'wl.uniforms.time.value=i%1e3/1e3,Kt.shadowMap.autoUpdate=Os!=="eco",Os==="eco"&&(Kt.shadowMap.needsUpdate=(window.__sf=(window.__sf|0)+1)%(window.__shadowEvery||3)===0),di.render()'],
  // moteur exposé à la couche Maestro (diagnostic, optimisations du rendu)
  ['window.__goTo=Fo;', 'window.__goTo=Fo;window.__three={renderer:Kt,scene:cn,camera:nn,composer:di,ao:Or,bloom:oM,grade:wl,rt:rM};'],
  ['let tt=Math.sin(D*Math.PI+H.phase*.3)*.2;', 'let tt=window.__mBow?window.__mBow(H,D):Math.sin(D*Math.PI+H.phase*.3)*.2;'],
  ['if(!mn&&vn===-2)return;', 'if(!mn&&vn===-2&&!window.__mCondLive)return;'],
  ['for(let[ue,pe]of[["r",w],["l",N]])', 'window.__mCond&&window.__mCond(g,Xe,tt,Gt,w,N,mn);for(let[ue,pe]of[["r",w],["l",N]])']
];
for (const [a, b] of PATCHES) { if (html.split(a).length !== 2) throw new Error('Crochet introuvable : ' + a.slice(0, 40)); html = html.replace(a, b); }
// 2) couche Maestro
const out = await esbuild.build({ entryPoints: [path.join(root, 'maestro/addon.js')], bundle: true, format: 'esm', write: false, minify: true, target: 'es2020', loader: { '.jpg': 'dataurl' } });
const code = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// 3) musiques (et pistes séparées si présentes dans music/<id>/stems/)
const walk = d => fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).flatMap(f => fs.statSync(path.join(root, d, f)).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]) : [];
const files = ['valse.mp3', ...walk('music')].filter(f => /\.mp3$/i.test(f));
const assets = Object.fromEntries(files.map(f => [f, 'data:audio/mpeg;base64,' + fs.readFileSync(path.join(root, f)).toString('base64')]));
const stems = {}; files.filter(f => /\/stems\//.test(f)).forEach(f => { const id = f.split('/')[1]; (stems[id] = stems[id] || []).push(f); });
html = html.replace(/<\/body>\s*<\/html>\s*$/i, '') + `\n<script>window.__ASSETS=${JSON.stringify(assets)};window.__STEMS=${JSON.stringify(stems)};</script>\n<script type="module">\n${code}\n</script>\n</body></html>\n`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', (html.length / 1e6).toFixed(1), 'Mo ·', files.length, 'musiques ·', Object.values(stems).flat().length, 'pistes séparées');
