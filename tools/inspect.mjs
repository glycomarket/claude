// Inspection visuelle headless (Playwright) — usage :
//   node tools/inspect.mjs [url] [dossier_sortie] [qualité]
//   ex. node tools/inspect.mjs http://localhost:8765/ shots ultra
// Variables : THREE_LOCAL=/chemin/vers/node_modules/three → sert Three.js en local
// (utile si le CDN jsDelivr est inaccessible) ; W, H (défaut 1920×1080).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
// require() accepte aussi une installation globale de Playwright (npm i -g playwright)
const { chromium } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] || 'http://localhost:8765/';
const out = process.argv[3] || 'shots';
const q = process.argv[4] || 'ultra';
const piece = process.env.PIECE || 'valse';
const W = +(process.env.W || 1920), H = +(process.env.H || 1080);
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.setDefaultTimeout(900000); // le rendu logiciel (SwiftShader) en Ultra 1080p peut prendre plusieurs secondes par image
const logs = [];
page.on('console', m => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
if (process.env.THREE_LOCAL) {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/**', r => {
    const rel = r.request().url().split('three@0.160.0/')[1];
    const f = path.join(process.env.THREE_LOCAL, rel);
    fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript' }) : r.abort();
  });
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('https://fonts.gstatic.com/**', r => r.abort());
}
const sep = url.includes('?') ? '&' : '?';
const t0 = Date.now();
await page.goto(`${url}${sep}inspect=1&q=${q}&piece=${piece}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true || /Erreur/.test(document.getElementById('load').textContent), null, { timeout: 180000 });
console.log('Scène prête en', ((Date.now() - t0) / 1000).toFixed(1), 's —', await page.evaluate(() => document.getElementById('load').textContent));
// « Écouter le concert » (clic DOM : le rendu logiciel headless peut être trop lent pour l'attente d'actionnabilité)
await page.evaluate(() => document.getElementById('goAuto').click());
const frames = async n => { const f0 = await page.evaluate(() => window.__frames || 0); await page.waitForFunction(f => (window.__frames || 0) >= f, f0 + n, { timeout: 600000 }); };
const SHOTS = [
  ['1-salle-et-chef', null],
  ['2-violons-gros-plan', [[-1.15, 1.32, 4.75], [-2.2, .95, 3.92], 42]],
  ['3-cuivres-eclairage', [[-2.15, 3.3, .35], [-2.6, 1.45, -1.9], 48]]
];
await page.evaluate(() => { window.__app.shot(null); });
await frames(4);
for (const [name, cam] of SHOTS) {
  if (cam) await page.evaluate(c => window.__app.shot(...c), cam);
  else await page.evaluate(() => { const C = window.__app.C; window.__app.shot([C.x + .25, 3.55, C.z + 5.1], [C.x, 1.05, C.z - 5.5], 50); });
  const tf = Date.now(); await frames(3); console.log('  3 images en', ((Date.now() - tf) / 1000).toFixed(1), 's');
  await page.evaluate(() => { window.__hold = true; });
  await page.screenshot({ path: path.join(out, name + '.png'), timeout: 180000 });
  await page.evaluate(() => { window.__hold = false; });
  console.log('capture', name);
}
console.log('Rendu :', JSON.stringify(await page.evaluate(() => window.__app.info())));
console.log(logs.length ? 'Console :\n' + logs.join('\n') : 'Console : aucune erreur ni avertissement.');
await browser.close();
