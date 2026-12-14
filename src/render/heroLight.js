// Hero lighting rig (RENDER track): makes the knight read in the backlit eclipse scene.
// export function createHeroLight(ctx, { world, character, camera }) -> { update(dt), settings }
//
// Character-only, no extra lights or passes (cheap on mobile): the knight's own materials are
// patched (onBeforeCompile, chained with any existing patch) with two stylised terms added to the
// lit result, the way a cinematic third-person game lights its hero:
//   - RIM / BACK light: warm gold fresnel rim from the black-sun direction. Strongest when the sun is
//     behind the knight (the default follow view looks into the sun), it picks out the plume,
//     helmet, pauldron edges and cape hem. Tinted by the surface (gold stays gold, the dark steel
//     gets a bright sheen) and not shadowed — it is the eclipse corona wrapping around him.
//   - FILL: soft cool key from the camera side (camera-relative, upper left), wrapped Lambert on the
//     albedo plus a broad glint on metals, so the crimson cape, its gold thread emblem and the armor
//     edges read from behind.
// The jade visor is excluded and its emissive is brought into a range where the tonemapper keeps
// its hue; the post composite also keeps cool emissives out of the warm highlight split-tone.
// Deterministic: depends only on camera / sun state.
import * as THREE from 'three';

const PER_MATERIAL = {
  M_Armor: { rim: 1.0, fill: 0.55, spec: 1.6 },
  M_Gold: { rim: 0.9, fill: 0.7, spec: 1.0 },
  M_Cloth: { rim: 0.75, fill: 1.0, spec: 0.2 },
  M_Plume: { rim: 1.1, fill: 0.7, spec: 0.0 },
  M_Visor: null, // emissive only
};
const DEFAULT_AMT = { rim: 0.9, fill: 1.0, spec: 0.6 };

const DEFAULTS = {
  rimColor: [1.0, 0.72, 0.38],
  rimIntensity: 10.0,
  rimPower: 1.9,
  fillColor: [0.72, 0.8, 1.0],
  fillIntensity: 0.38,
  fillDir: [-0.45, 0.55, 0.7],     // view space (x right, y up, +z toward the camera)
  visorEmissive: 3.0,
};

export function createHeroLight(ctx, { world, character, camera }) {
  camera = camera || ctx.camera;
  const settings = { ...DEFAULTS };
  const U = {
    uHeroRimDir: { value: new THREE.Vector3(0, 0, -1) },
    uHeroRimColor: { value: new THREE.Color() },
    uHeroRimPower: { value: settings.rimPower },
    uHeroFillDir: { value: new THREE.Vector3() },
    uHeroFillColor: { value: new THREE.Color() },
  };

  const patched = new Set();
  function patch(m) {
    if (!m || patched.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) return;
    patched.add(m);
    const amt = m.name in PER_MATERIAL ? PER_MATERIAL[m.name] : DEFAULT_AMT;
    if (!amt) {
      if (m.name === 'M_Visor') {
        // Below ~2.5 the ACES shoulder keeps the jade hue; bloom still catches the slit.
        m.emissiveIntensity = settings.visorEmissive;
      }
      return;
    }
    const prevCompile = m.onBeforeCompile;
    const prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
      if (prevCompile) prevCompile.call(m, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', /* glsl */`
uniform vec3 uHeroRimDir;
uniform vec3 uHeroRimColor;
uniform float uHeroRimPower;
uniform vec3 uHeroFillDir;
uniform vec3 uHeroFillColor;
void main() {`)
        .replace('#include <opaque_fragment>', /* glsl */`
{
  vec3 hN = normalize(normal);
  vec3 hV = normalize(vViewPosition);
  float hNdV = clamp(dot(hN, hV), 0.0, 1.0);
  // rim: fresnel × (normal faces the sun side, wrapped) × backlit factor
  float hFres = pow(1.0 - hNdV, uHeroRimPower);
  float hSide = clamp(dot(hN, uHeroRimDir) * 0.6 + 0.55, 0.0, 1.0);
  vec3 hRimAlb = material.diffuseColor + max(material.specularColor, vec3(0.22));
  vec3 hRim = uHeroRimColor * (hFres * hSide * ${amt.rim.toFixed(3)}) * hRimAlb;
  // fill: wrapped Lambert on albedo + broad glint on metals
  float hNL = clamp(dot(hN, uHeroFillDir) * 0.6 + 0.4, 0.0, 1.0);
  vec3 hFill = uHeroFillColor * hNL * (material.diffuseColor + material.specularColor * 0.35) * ${amt.fill.toFixed(3)};
  vec3 hR = reflect(-hV, hN);
  float hSp = pow(clamp(dot(hR, uHeroFillDir), 0.0, 1.0), mix(3.0, 40.0, 1.0 - material.roughness));
  hFill += uHeroFillColor * hSp * material.specularColor * ${(amt.spec * 2.5).toFixed(3)};
  outgoingLight += hRim + hFill;
}
#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|heroLight:' + m.name;
    m.needsUpdate = true;
  }

  const root = character && character.root;
  if (root) root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(patch);
  });

  const sunDir = new THREE.Vector3();
  function update() {
    // world-space direction toward the black sun
    if (world && world.sun) {
      sunDir.copy(world.sun.position);
      if (world.sun.target) sunDir.sub(world.sun.target.position);
    } else if (world && world.sunScreenTarget) {
      sunDir.copy(world.sunScreenTarget);
    } else sunDir.set(0.1, 0.25, -1);
    sunDir.normalize();
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse;
    U.uHeroRimDir.value.copy(sunDir).transformDirection(view);
    // backlit factor: rim is the hero light when the sun is behind him (view-space z < 0)
    const back = THREE.MathUtils.smoothstep(-U.uHeroRimDir.value.z, -0.3, 0.6);
    const rimI = settings.rimIntensity * (0.25 + 0.75 * back);
    U.uHeroRimColor.value.setRGB(settings.rimColor[0], settings.rimColor[1], settings.rimColor[2]).multiplyScalar(rimI);
    U.uHeroRimPower.value = settings.rimPower;
    U.uHeroFillDir.value.set(settings.fillDir[0], settings.fillDir[1], settings.fillDir[2]).normalize();
    U.uHeroFillColor.value.setRGB(settings.fillColor[0], settings.fillColor[1], settings.fillColor[2]).multiplyScalar(settings.fillIntensity);
  }
  update();

  const api = { update, settings, materials: patched };
  ctx.heroLight = api;
  return api;
}
