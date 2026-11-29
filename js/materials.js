/* =====================================================================
   MATÉRIAUX PBR — uniquement MeshStandardMaterial / MeshPhysicalMaterial
   (MeshBasicMaterial réservé aux sources lumineuses émissives).
   Toutes les pièces fusionnées utilisent les vertex colors comme teinte.
   ===================================================================== */
import * as THREE from 'three';
import { parquet, velvet, gilded, flamedMaple, wool, hairStrands, skinPores, needles } from './textures.js';

export const M = {};

export function initMaterials() {
  const V = { vertexColors: true };
  const vel = velvet(), gil = gilded(), map = flamedMaple(), wo = wool(), hs = hairStrands(), sk = skinPores(), nd = needles();

  // --- Textiles ---
  M.cloth = new THREE.MeshPhysicalMaterial({ ...V, roughness: .74, metalness: 0, sheen: .35, sheenRoughness: .55, sheenColor: new THREE.Color(0x8a8aa0), normalMap: wo.normalMap, normalScale: new THREE.Vector2(.35, .35), envMapIntensity: .35 });
  M.satin = new THREE.MeshPhysicalMaterial({ ...V, roughness: .25, metalness: 0, sheen: .45, sheenRoughness: .3, sheenColor: new THREE.Color(0xb8b8c8), clearcoat: .2, clearcoatRoughness: .25, envMapIntensity: .9 });
  M.shirt = new THREE.MeshPhysicalMaterial({ ...V, roughness: .6, metalness: 0, sheen: .25, sheenColor: new THREE.Color(0xffffff), normalMap: wo.normalMap, normalScale: new THREE.Vector2(.15, .15), envMapIntensity: .35 });
  M.velvet = new THREE.MeshPhysicalMaterial({ ...V, map: vel.map, normalMap: vel.normalMap, normalScale: new THREE.Vector2(.5, .5), roughnessMap: vel.roughnessMap, roughness: .85, metalness: 0, sheen: .8, sheenRoughness: .32, sheenColor: new THREE.Color(0xffc8d8), envMapIntensity: .25 });
  // --- Corps ---
  M.skin = new THREE.MeshPhysicalMaterial({ ...V, roughness: .48, metalness: 0, sheen: .35, sheenColor: new THREE.Color(0xffbbaa), sheenRoughness: .5, normalMap: sk.normalMap, normalScale: new THREE.Vector2(.22, .22), specularIntensity: .55, envMapIntensity: .45 });
  M.eye = new THREE.MeshPhysicalMaterial({ ...V, roughness: .3, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.1 });
  M.hair = new THREE.MeshPhysicalMaterial({ ...V, roughness: .4, metalness: 0, anisotropy: .85, anisotropyRotation: Math.PI / 2, sheen: .25, sheenColor: new THREE.Color(0x705030), normalMap: hs.normalMap, normalScale: new THREE.Vector2(.8, .8), envMapIntensity: .6 });
  M.patent = new THREE.MeshPhysicalMaterial({ ...V, roughness: .22, metalness: 0, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1 });
  // --- Métaux ---
  M.gold = new THREE.MeshPhysicalMaterial({ ...V, color: 0xffffff, map: gil.map, normalMap: gil.normalMap, normalScale: new THREE.Vector2(.9, .9), roughnessMap: gil.roughnessMap, roughness: .55, metalness: 1, envMapIntensity: 1.5 });
  M.goldPlain = new THREE.MeshStandardMaterial({ ...V, color: 0xd9a94e, roughness: .2, metalness: 1, envMapIntensity: 1.6 });
  M.brass = new THREE.MeshPhysicalMaterial({ ...V, color: 0xe3ad4c, roughness: .14, metalness: 1, clearcoat: .55, clearcoatRoughness: .05, envMapIntensity: 1.8 });
  M.silver = new THREE.MeshStandardMaterial({ ...V, color: 0xe8ecf1, roughness: .12, metalness: 1, envMapIntensity: 1.8 });
  M.copper = new THREE.MeshPhysicalMaterial({ ...V, color: 0xc56b35, roughness: .22, metalness: 1, clearcoat: .4, envMapIntensity: 1.5 });
  M.string = new THREE.MeshStandardMaterial({ ...V, color: 0xdedede, roughness: .25, metalness: 1, envMapIntensity: 1.4 });
  M.metalBlack = new THREE.MeshStandardMaterial({ ...V, color: 0x2a2a2e, roughness: .42, metalness: .75, envMapIntensity: .8 });
  // --- Bois & lutherie ---
  M.varnish = new THREE.MeshPhysicalMaterial({ ...V, map: map.map, normalMap: map.normalMap, normalScale: new THREE.Vector2(.25, .25), roughness: .32, metalness: .02, clearcoat: .9, clearcoatRoughness: .12, envMapIntensity: 1.3 });
  M.ebony = new THREE.MeshPhysicalMaterial({ ...V, color: 0xffffff, roughness: .2, metalness: 0, clearcoat: .6, clearcoatRoughness: .1, envMapIntensity: 1.0 });
  M.maple = new THREE.MeshStandardMaterial({ ...V, roughness: .58, metalness: 0, envMapIntensity: .5 });
  M.wood = new THREE.MeshPhysicalMaterial({ ...V, map: map.map, roughness: .42, metalness: 0, clearcoat: .45, clearcoatRoughness: .2, envMapIntensity: .8 });
  M.bowhair = new THREE.MeshStandardMaterial({ ...V, roughness: .55, metalness: 0, envMapIntensity: .4 });
  M.tortoise = new THREE.MeshPhysicalMaterial({ ...V, roughness: .28, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1 });
  M.plain = new THREE.MeshStandardMaterial({ ...V, roughness: .65, metalness: 0, envMapIntensity: .4 });
  M.paper = new THREE.MeshStandardMaterial({ ...V, roughness: .85, metalness: 0, envMapIntensity: .2 });
  M.needles = new THREE.MeshStandardMaterial({ ...V, map: nd.map, normalMap: nd.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: .78, metalness: 0, envMapIntensity: .3 });
  // --- Sources lumineuses (seule exception autorisée au PBR) ---
  M.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, .75), toneMapped: true });
  M.bulb = new THREE.MeshBasicMaterial({ ...V, toneMapped: true });

  const pq = parquet();
  M.parquet = new THREE.MeshPhysicalMaterial({ map: pq.map, normalMap: pq.normalMap, normalScale: new THREE.Vector2(.6, .6), roughnessMap: pq.roughnessMap, roughness: 1, metalness: 0, clearcoat: .55, clearcoatRoughness: .14, envMapIntensity: 1 });
  M.gilded = M.gold;
  return M;
}
// Texture répétée : clone avec répétition propre (les maps partagées restent intactes)
export function repeated(mat, rx, ry) {
  const m = mat.clone();
  ['map', 'normalMap', 'roughnessMap'].forEach(k => { if (m[k]) { m[k] = m[k].clone(); m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; m[k].repeat.set(rx, ry); m[k].needsUpdate = true; } });
  return m;
}
