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

// rim: rim strength; sheen: neutral rim floor (metals only, scaled by metalness);
// fill: diffuse fill; wrap: fill wrap (0 = Lambert, 1 = flat); spec: fill glint; shade: plume self-shadow;
// tint: runtime albedo override (plume brought to off-white so it never clips);
// trans: thin-material back-light transmission (hair / cloth glowing warm when the sun is behind).
// edge: neutral gold-white silhouette line (thin fresnel, independent of albedo) so dark steel and
// crimson cloth still get a corona outline; rimMax: soft ceiling on the rim's brightest channel (keeps
// grazing cloth panels from blowing out to white).
const PER_MATERIAL = {
  M_Armor: { rim: 1.4, sheen: 0.22, edge: 0.12, rimMax: 1.6, fill: 0.22, wrap: 0.15, spec: 1.6, shade: 0, trans: 0 },
  M_Gold: { rim: 1.2, sheen: 0.0, edge: 0.06, rimMax: 2.4, fill: 0.35, wrap: 0.2, spec: 1.2, shade: 0, trans: 0 },
  M_Cloth: { rim: 1.3, sheen: 0.0, edge: 0.07, rimMax: 0.6, fill: 0.95, wrap: 0.1, spec: 0.0, shade: 0, trans: 0.05 },
  M_Plume: { rim: 0.3, sheen: 0.0, edge: 0.02, rimMax: 0.6, fill: 0.35, wrap: 0.35, spec: 0.0, shade: 1, tint: 0.62, trans: 0.1 },
  M_Visor: null, // emissive only
};
const DEFAULT_AMT = { rim: 0.9, sheen: 0.05, edge: 0.05, rimMax: 1.5, fill: 0.6, wrap: 0.3, spec: 0.6, shade: 0, trans: 0 };

const DEFAULTS = {
  rimColor: [1.0, 0.84, 0.6],      // gold-white corona light
  rimIntensity: 11.0,
  rimPower: 2.5,
  fillColor: [0.74, 0.8, 1.0],
  fillIntensity: 0.4,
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
    uHeroBack: { value: 0 },
    uHeroFillDir: { value: new THREE.Vector3() },
    uHeroFillColor: { value: new THREE.Color() },
    // ?herodbg=1 rim only, 2 fill only, 3 base lighting only (no hero terms)
    uHeroDbg: { value: Number(ctx.params && ctx.params.get && ctx.params.get('herodbg')) || 0 },
  };

  const patched = new Set();
  function patch(m) {
    if (!m || patched.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) return;
    patched.add(m);
    m.userData.gradeMask = 0; // hero mask (alpha 0), see gradeMask.js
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
    if (amt.tint && m.color) m.color.setScalar(amt.tint);
    const F = (x) => Number(x).toFixed(3);
    m.onBeforeCompile = (sh, r) => {
      if (prevCompile) prevCompile.call(m, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', /* glsl */`
uniform vec3 uHeroRimDir;
uniform vec3 uHeroRimColor;
uniform float uHeroRimPower;
uniform float uHeroBack;
uniform vec3 uHeroFillDir;
uniform vec3 uHeroFillColor;
uniform float uHeroDbg;
void main() {`)
        .replace('#include <opaque_fragment>', /* glsl */`
{
  vec3 hN = normalize(normal);
  vec3 hV = normalize(vViewPosition);
  // abs: some cloth faces carry normals pointing away from their winding (N·V < 0 on a visible
  // face); a clamp would give them fresnel = 1 everywhere and a flat white rim panel
  float hNdV = min(abs(dot(hN, hV)), 1.0);
  // RIM: fresnel × how much the normal leans toward the sun. Hue-preserving (tinted by albedo /
  // F0, so crimson cloth gets a red-gold edge, not a grey/salmon wash) plus a neutral sheen on metal.
  // With the sun behind him (uHeroBack) every silhouette edge catches the corona, not only the
  // edges leaning toward the sun; a thin neutral EDGE term traces the outline on dark materials.
  float hFres = pow(1.0 - hNdV, uHeroRimPower);
  float hEdge = pow(1.0 - hNdV, 3.0);
  float hSide = clamp(dot(hN, uHeroRimDir) * 0.7 + 0.3, 0.0, 1.0);
  float hSideE = clamp(hSide + uHeroBack * 0.6, 0.0, 1.0);
  vec3 hRimAlb = material.diffuseColor * 1.5 + material.specularColor + vec3(${F(amt.sheen)} * metalnessFactor);
  vec3 hRim = uHeroRimColor * (hFres * hSide * ${F(amt.rim)} * hRimAlb + vec3(hEdge * hSideE * ${F(amt.edge)}));
  // soft ceiling on the rim's brightest channel (a luminance cap would let a red cloth rim reach
  // R >> 1 and clip to white): linear for a thin rim, asymptotic to rimMax on broad grazing panels
  float hRL = max(hRim.r, max(hRim.g, hRim.b)) / ${F(amt.rimMax)};
  hRim *= inversesqrt(1.0 + hRL * hRL);
  // FILL: soft camera-side key, mostly Lambert so cloth folds and plate facets shade
  float hNL = clamp(dot(hN, uHeroFillDir) * (1.0 - ${F(amt.wrap)}) + ${F(amt.wrap)}, 0.0, 1.0);
  vec3 hFill = uHeroFillColor * hNL * material.diffuseColor * ${F(amt.fill)};
  // tight, energy-normalised glint on metal (dark steel stays dark, edges catch light)
  vec3 hR = reflect(-hV, hN);
  float hPow = mix(6.0, 140.0, pow(1.0 - material.roughness, 2.0));
  float hSp = pow(clamp(dot(hR, uHeroFillDir), 0.0, 1.0), hPow) * (hPow + 2.0) / 8.0;
  vec3 hSpec = uHeroFillColor * min(hSp, 6.0) * material.specularColor * ${F(amt.spec)};
#if ${amt.shade ? 1 : 0}
  // plume: soft self-shadow — undersides and strands facing away from the light sit darker
  vec3 hNw = inverseTransformDirection(hN, viewMatrix);
  outgoingLight *= mix(0.55, 1.0, clamp(hNw.y * 0.5 + 0.55, 0.0, 1.0));
#endif
  // TRANSMISSION: thin strands / cloth glow warm when looking toward the sun through them
  float hBack = pow(clamp(dot(-hV, uHeroRimDir), 0.0, 1.0), 3.0);
  vec3 hTrans = uHeroRimColor * hBack * material.diffuseColor * ${F(amt.trans)} * (0.4 + 0.6 * hFres);
  vec3 hAdd = hRim + hFill + hSpec + hTrans;
  if (uHeroDbg > 0.5) outgoingLight = uHeroDbg < 1.5 ? hRim + hTrans : uHeroDbg < 2.5 ? hFill + hSpec : outgoingLight;
  else outgoingLight += hAdd;
}
#include <opaque_fragment>`)
        // hero mask for the post composite (scene target alpha 0 = knight)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;');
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
    U.uHeroBack.value = back;
    U.uHeroFillDir.value.set(settings.fillDir[0], settings.fillDir[1], settings.fillDir[2]).normalize();
    U.uHeroFillColor.value.setRGB(settings.fillColor[0], settings.fillColor[1], settings.fillColor[2]).multiplyScalar(settings.fillIntensity);
  }
  update();

  const api = { update, settings, materials: patched };
  ctx.heroLight = api;
  return api;
}
