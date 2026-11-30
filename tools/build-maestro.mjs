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
// 2) couche Maestro
const out = await esbuild.build({ entryPoints: [path.join(root, 'maestro/addon.js')], bundle: true, format: 'esm', write: false, minify: true, target: 'es2020' });
const code = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// 3) musiques (et pistes séparées si présentes dans music/<id>/stems/)
const walk = d => fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).flatMap(f => fs.statSync(path.join(root, d, f)).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]) : [];
const files = ['valse.mp3', ...walk('music')].filter(f => /\.mp3$/i.test(f));
const assets = Object.fromEntries(files.map(f => [f, 'data:audio/mpeg;base64,' + fs.readFileSync(path.join(root, f)).toString('base64')]));
const stems = {}; files.filter(f => /\/stems\//.test(f)).forEach(f => { const id = f.split('/')[1]; (stems[id] = stems[id] || []).push(f); });
html = html.replace(/<\/body>\s*<\/html>\s*$/i, '') + `\n<script>window.__ASSETS=${JSON.stringify(assets)};window.__STEMS=${JSON.stringify(stems)};</script>\n<script type="module">\n${code}\n</script>\n</body></html>\n`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', (html.length / 1e6).toFixed(1), 'Mo ·', files.length, 'musiques ·', Object.values(stems).flat().length, 'pistes séparées');
