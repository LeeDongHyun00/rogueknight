// Shader patches for the boss's glTF materials + a private warm environment map so the
// gold reads as gold regardless of the world's lighting setup.
import * as THREE from 'three';

const NOISE = /* glsl */`
  float bossHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float bossNoise(vec3 x){
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bossHash(i + vec3(0,0,0)), bossHash(i + vec3(1,0,0)), f.x),
                   mix(bossHash(i + vec3(0,1,0)), bossHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(bossHash(i + vec3(0,0,1)), bossHash(i + vec3(1,0,1)), f.x),
                   mix(bossHash(i + vec3(0,1,1)), bossHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

export function makeBossUniforms() {
  return {
    uBossTime: { value: 0 },
    uDissolve: { value: 0 },
    uHit: { value: 0 },
    uGlow: { value: 0 },
    uShimmer: { value: 0.6 },
  };
}

// The dissolve / shimmer fields are defined on the rest-pose model-space position (metres, +Y up).
// The glb is meshopt-quantized (KHR_mesh_quantization): `position` holds normalized integers and the
// dequantization lives in the inverse bind matrices, so it cannot be used directly. Skin every vertex once
// at the rest pose (the pose the glTF is loaded in) and store the result as the `bossRest` attribute.
function addRestPositions(model) {
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  model.traverse((o) => {
    if (!o.isMesh || o.geometry.getAttribute('bossRest')) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    m.multiplyMatrices(toModel, o.matrixWorld);
    const n = o.geometry.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, v).applyMatrix4(m);
      a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z;
    }
    o.geometry.setAttribute('bossRest', new THREE.BufferAttribute(a, 3));
  });
}

export function patchBossMaterials(model, U, envMap) {
  addRestPositions(model);
  const mats = new Map();
  model.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.set(m.uuid, m));
  });
  for (const m of mats.values()) {
    const feather = /Feather/.test(m.name);
    const kind = /Gold|Feather/.test(m.name) ? 'gold' : /Glow/.test(m.name) ? 'glow' : 'base';
    if (envMap) {
      m.envMap = envMap;
      m.envMapIntensity = feather ? 1.0 : kind === 'gold' ? 1.1 : kind === 'glow' ? 0.3 : /Armor/.test(m.name) ? 0.9 : 0.9;
    }
    if (kind === 'glow') {
      m.userData.baseEmissive = m.emissiveIntensity;
      for (const t of [m.map, m.emissiveMap]) {
        if (!t) continue;
        t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
      }
    }
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 bossRest;\nvarying vec3 vBossP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBossP = bossRest;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vBossP;
          uniform float uBossTime, uDissolve, uHit, uGlow, uShimmer;
          ${NOISE}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float bossH = clamp(vBossP.y / 10.5, 0.0, 1.0);
          float bossN = bossNoise(vBossP * 1.6) * 0.65 + bossNoise(vBossP * 5.0) * 0.2;
          float bossD = 0.06 + bossN * 0.6 + (1.0 - bossH) * 0.5 - uDissolve * 1.35;
          if (uDissolve > 0.0 && bossD < 0.0) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${kind === 'gold' ? `
            float bossSw = pow(max(0.0, sin(dot(vBossP, vec3(0.33, 0.21, 0.07)) * 2.3 - uBossTime * 1.8)), 16.0);
            bossSw += pow(max(0.0, sin(dot(vBossP, vec3(-0.27, 0.3, 0.0)) * 1.7 - uBossTime * 1.1 + 1.7)), 22.0) * 0.6;
            // a travelling glint, not a flat glow: the metal's look comes from the env/backlight specular
            totalEmissiveRadiance += diffuseColor.rgb * bossSw * uShimmer * ${feather ? '0.06' : '0.14'};` : ''}
          ${kind === 'glow' ? `float bossVoid = 1.0 - step(0.004, dot(totalEmissiveRadiance, vec3(1.0)));
          // attack tells only pump the red chest rim; the halo corona line stays thin so bloom never floods the void
          float bossRed = step(totalEmissiveRadiance.g * 3.0, totalEmissiveRadiance.r);
          totalEmissiveRadiance *= 1.0 + uGlow * 2.2 * bossRed;` : ''}
          totalEmissiveRadiance += vec3(1.0, 0.5, 0.2) * uHit * 0.35;
          if (uDissolve > 0.0) totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * 9.0 * (1.0 - smoothstep(0.0, 0.07, bossD));`);
      // eclipse voids (black swatch): absorb all light (no diffuse/specular/env) so they stay pure black
      if (kind === 'glow') sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n          gl_FragColor.rgb *= 1.0 - bossVoid;');
    };
    m.customProgramCacheKey = () => 'boss-' + kind + (feather ? '-f' : '');
    m.needsUpdate = true;
  }
  return [...mats.values()];
}

const envCache = new WeakMap();
export function getBossEnv(renderer) {
  if (!renderer) return null;
  if (envCache.has(renderer)) return envCache.get(renderer);
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 sky = mix(vec3(0.22, 0.24, 0.33), vec3(0.16, 0.15, 0.17), smoothstep(0.0, 0.85, y));
        vec3 hor = vec3(1.0, 0.6, 0.28) * 1.5 * exp(-abs(y - 0.04) * 9.0);
        vec3 gnd = vec3(0.13, 0.1, 0.08);
        vec3 c = (y > 0.0 ? sky : gnd) + hor * (y > 0.0 ? 1.0 : 0.45);
        c += vec3(1.0, 0.8, 0.5) * pow(max(dot(d, normalize(vec3(0.0, 1.0, 0.25))), 0.0), 3.0) * 0.9;
        c += vec3(1.0, 0.82, 0.55) * pow(max(dot(d, normalize(vec3(0.6, 0.55, 0.75))), 0.0), 18.0) * 3.2;
        c += vec3(1.0, 0.82, 0.55) * pow(max(dot(d, normalize(vec3(-0.6, 0.55, 0.75))), 0.0), 18.0) * 3.2;
        c += vec3(0.6, 0.68, 0.95) * pow(max(dot(d, normalize(vec3(-0.7, 0.4, -0.6))), 0.0), 10.0) * 1.6;
        c += vec3(1.0, 0.7, 0.45) * pow(max(dot(d, normalize(vec3(0.7, 0.4, -0.6))), 0.0), 10.0) * 1.6;
        // eclipse corona behind the boss: a bright, near-white rim source for strong grazing gold specular
        c += vec3(1.0, 0.86, 0.62) * pow(max(dot(d, normalize(vec3(0.0, 0.45, -1.0))), 0.0), 24.0) * 2.6;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.0, 0.1, 50).texture;
  pm.dispose(); mat.dispose();
  envCache.set(renderer, tex);
  return tex;
}
