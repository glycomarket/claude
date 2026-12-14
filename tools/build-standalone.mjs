// Construit dist/Philharmonie-de-Noel.html : un seul fichier qui s'ouvre par double-clic
// (code groupé par esbuild, musique et partition embarquées en base64 ; Three.js reste sur le CDN).
// Usage : node tools/build-standalone.mjs   (nécessite esbuild : npm i esbuild)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const esbuild = require(process.env.ESBUILD || 'esbuild');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = await esbuild.build({ entryPoints: [path.join(root, 'js/main.js')], bundle: true, format: 'esm', write: false, minify: true, external: ['three', 'three/*'], target: 'es2020' });
const code = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const mime = f => f.endsWith('.mp3') ? 'audio/mpeg' : f.endsWith('.jpg') ? 'image/jpeg' : f.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream';
const walk = dir => fs.readdirSync(path.join(root, dir)).flatMap(d => fs.statSync(path.join(root, dir, d)).isDirectory() ? walk(`${dir}/${d}`) : [`${dir}/${d}`]);
const files = ['valse.mp3', ...walk('music'), ...walk('assets')].filter(f => /\.(mp3|jpg|glb)$/.test(f));
const assets = Object.fromEntries(files.map(f => [f, `data:${mime(f)};base64,` + fs.readFileSync(path.join(root, f)).toString('base64')]));
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace('<script type="module" src="js/main.js"></script>', `<script>window.__ASSETS=${JSON.stringify(assets)};</script>\n<script type="module">\n${code}\n</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/Philharmonie-de-Noel.html'), html);
console.log('dist/Philharmonie-de-Noel.html', (html.length / 1e6).toFixed(1), 'Mo,', files.length, 'fichiers embarqués');
