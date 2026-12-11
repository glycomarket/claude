/* Partitions sur les pupitres de l'orchestre : la maquette pose une simple feuille unie (plan 0,42 × 0,30,
   instancié sur tous les pupitres) ; on lui donne une double page de musique gravée. Une seule texture
   partagée (mip-maps + anisotropie), aucun coût de géométrie. Les autres usages du même matériau
   (peaux de timbales, baguette, pupitre du piano) gardent l'ancien matériau. */
import * as THREE from 'three';

function sheetCanvas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 732; const g = c.getContext('2d'), w = c.width, h = c.height;
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, w, h);
  const sh = g.createLinearGradient(w / 2 - 40, 0, w / 2 + 40, 0); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(.5, 'rgba(90,70,40,.28)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(w / 2 - 40, 0, 80, h);
  for (const x0 of [44, w / 2 + 30]) {
    const pw = w / 2 - 74;
    for (let k = 0; k < 9; k++) {
      const y0 = 60 + k * 72; g.strokeStyle = 'rgba(25,20,15,.85)'; g.lineWidth = 1.6;
      for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(x0, y0 + l * 7); g.lineTo(x0 + pw, y0 + l * 7); g.stroke(); }
      g.fillStyle = 'rgba(20,16,12,.9)';
      for (let b = 1; b < 4; b++) g.fillRect(x0 + b * pw / 4, y0, 2, 28);
      for (let n = 0; n < 15; n++) { const nx = x0 + 18 + n * (pw - 26) / 15, ny = y0 - 7 + Math.round(r() * 9) * 3.5; g.beginPath(); g.ellipse(nx, ny, 5, 3.6, -.4, 0, 7); g.fill(); g.fillRect(nx + 4, ny - 24, 1.8, 24); if (n % 2 === 0) g.fillRect(nx + 4, ny - 24, (pw - 26) / 15, 3); }
    }
  }
  return c;
}
export function dressSheets(scene, renderer) {
  let mat = null, n = 0;
  scene.traverse(o => {
    if (!o.isInstancedMesh || o.count < 10 || !o.material || !o.material.color || o.geometry.type !== 'PlaneGeometry') return;
    const c = o.material.color, ref = new THREE.Color(0x8a857a);   // papier de la maquette (tolérance : conversion de couleur)
    if (Math.abs(c.r - ref.r) + Math.abs(c.g - ref.g) + Math.abs(c.b - ref.b) > .02) return;
    if (!mat) {
      const t = new THREE.CanvasTexture(sheetCanvas()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      mat = o.material.clone(); mat.map = t; mat.color.setHex(0x9a9488); mat.side = THREE.DoubleSide; mat.needsUpdate = true;
    }
    o.material = mat; n++;
  });
  return n;
}
