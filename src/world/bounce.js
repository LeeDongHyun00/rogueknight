// Warm lamp bounce + near-camera fade for the architecture materials (no real lights).
//  - bounce: a handful of virtual warm sources (lamp-lit rooms behind hanji doors) add a soft wrapped diffuse
//    term, so columns, brackets, dancheong eaves and platforms around lit doors read in warm light instead of
//    as black silhouettes against the eclipse. Sources are registered while the world is built.
//  - fade: any patched surface closer than ~2.5 m to the camera dithers out, so props never fill the
//    gameplay view as black shapes when the follow camera swings past them.
import * as THREE from 'three';

const MAX = 12;
const srcA = Array.from({ length: MAX }, () => new THREE.Vector4(0, -1e4, 0, 1)); // xyz, radius
const srcB = Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0)); // intensity, tint (0 warm .. 1 pale)
let count = 0;
const uniforms = {
  uBncA: { value: srcA },
  uBncB: { value: srcB },
  uBncCol: { value: new THREE.Color(1.0, 0.5, 0.2) },
  uFadeN: { value: new THREE.Vector2(0.9, 2.6) },
};

export function resetBounce() {
  count = 0;
  for (let i = 0; i < MAX; i++) { srcA[i].set(0, -1e4, 0, 1); srcB[i].set(0, 0, 0, 0); }
}
// world-space source; r = reach (m), i = strength, tint 0 = deep amber .. 1 = pale paper light
export function addBounce(x, y, z, r, i, tint = 0.4) {
  if (count >= MAX) return;
  srcA[count].set(x, y, z, r);
  srcB[count].set(i, tint, 0, 0);
  count++;
}

const VERT = /* glsl */ `
#include <project_vertex>
{
  vec4 bw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  bw = instanceMatrix * bw;
  #endif
  vBncW = (modelMatrix * bw).xyz;
}
`;
const PARS = /* glsl */ `
varying vec3 vBncW;
uniform vec4 uBncA[${MAX}]; uniform vec4 uBncB[${MAX}]; uniform vec3 uBncCol; uniform vec2 uFadeN;
`;
const FADE = /* glsl */ `
#include <clipping_planes_fragment>
{
  float fa = smoothstep(uFadeN.x, uFadeN.y, distance(vBncW, cameraPosition));
  if (fa < 0.999) {
    float bn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (bn > fa) discard;
  }
}
`;
const BOUNCE = /* glsl */ `
#include <lights_fragment_end>
#if BN > 0
{
  vec3 nW = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < BN; i++) {
    vec3 d = uBncA[i].xyz - vBncW;
    float r = length(d);
    float f = clamp(1.0 - r / uBncA[i].w, 0.0, 1.0);
    f *= f;
    float w = 0.3 + 0.7 * max(dot(nW, d / max(r, 1e-3)), 0.0);
    acc += uBncB[i].x * f * w * mix(uBncCol, vec3(1.0, 0.78, 0.5), uBncB[i].y);
  }
  reflectedLight.indirectDiffuse += acc * diffuseColor.rgb;
}
#endif
`;

// patch a MeshStandard / MeshLambert material; call before its first render
export function patchArch(mat, { bounce = true, fade = true } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBncW;')
      .replace('#include <project_vertex>', VERT);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\n#define BN ${bounce ? count : 0}\n` + PARS);
    if (fade) f = f.replace('#include <clipping_planes_fragment>', FADE);
    f = f.replace('#include <lights_fragment_end>', BOUNCE);
    sh.fragmentShader = f;
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + `|arch-${bounce ? count : 0}-${fade ? 1 : 0}`;
}
