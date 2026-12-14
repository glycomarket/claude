/* =====================================================================
   POST-PROCESSING & QUALITÉ
   RenderPass (MSAA WebGL2 ×4, HalfFloat) → SSAOPass subtil (Ultra)
   → UnrealBloomPass calibré sur les hautes lumières → OutputPass
   (ACES + sRGB) → vignettage cinématographique + grain fin.
   Éco : rendu direct (antialias natif), sans ombres ni post.
   ===================================================================== */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { S, isMobile } from './core.js';
import { L } from './lighting.js';

export const PP = { composer: null, bloom: null, ssao: null, grade: null };

// L'occlusion ne doit pas « voir » les effets additifs (faisceaux, halos, poussière, neige)
class SceneSSAOPass extends SSAOPass {
  overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse(o => { cache.set(o, o.visible); if (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || (o.material && o.material.transparent)) o.visible = false; });
  }
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: .32 }, uGrain: { value: .028 }, uTime: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVignette, uGrain, uTime, uAspect; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - .5) * vec2(uAspect, 1.);
      float v = smoothstep(1.05, .25, length(d) * 1.05);
      c.rgb *= mix(1. - uVignette, 1., v);
      // légère chaleur dans les ombres, ivoire dans les hautes lumières
      float l = dot(c.rgb, vec3(.299,.587,.114));
      c.rgb = mix(c.rgb * vec3(1.03, .99, .95), c.rgb, smoothstep(.0, .6, l));
      c.rgb += (hash(vUv * 1000.) - .5) * uGrain;
      gl_FragColor = c;
    }`
};

export function setQuality(q, renderer, scene, camera) {
  S.quality = q;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(q === 'eco' ? Math.min(dpr, 1) : q === 'high' ? Math.min(dpr, isMobile ? 1.5 : 1.5) : Math.min(dpr, 2));
  const shadows = q !== 'eco';
  renderer.shadowMap.enabled = shadows;
  L.key.castShadow = shadows;
  const ks = q === 'ultra' ? 4096 : 2048;
  L.key.shadow.mapSize.set(ks, ks);
  if (L.key.shadow.map) { L.key.shadow.map.dispose(); L.key.shadow.map = null; }
  Object.values(L.spots).forEach(s => { s.castShadow = q === 'ultra'; if (s.shadow.map) { s.shadow.map.dispose(); s.shadow.map = null; } });
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  if (PP.composer) { PP.composer.renderTarget1.dispose(); PP.composer.renderTarget2.dispose(); }
  PP.composer = PP.bloom = PP.ssao = PP.grade = null;
  if (q === 'eco') return;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const comp = PP.composer = new EffectComposer(renderer, rt);
  comp.addPass(new RenderPass(scene, camera));
  if (q === 'ultra') {
    const ss = PP.ssao = new SceneSSAOPass(scene, camera, S.w, S.h, 24);
    ss.kernelRadius = .32; ss.minDistance = .0008; ss.maxDistance = .035;
    comp.addPass(ss);
  }
  PP.bloom = new UnrealBloomPass(new THREE.Vector2(S.w, S.h), q === 'ultra' ? .5 : .42, .55, 1.0);
  comp.addPass(PP.bloom);
  comp.addPass(new OutputPass());
  PP.grade = new ShaderPass(GradeShader);
  comp.addPass(PP.grade);
  comp.setSize(S.w, S.h);
}

export function renderFrame(renderer, scene, camera, now) {
  if (PP.composer) { PP.grade.uniforms.uTime.value = now % 10; PP.grade.uniforms.uAspect.value = S.w / S.h; PP.composer.render(); }
  else renderer.render(scene, camera);
}
export function resizePost() { if (PP.composer) PP.composer.setSize(S.w, S.h); }
