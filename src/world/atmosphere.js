// Atmosphere: shared GLSL (sun, wind gusts, horizon/fog colour) + a world-space height/aerial fog
// that replaces three's fog chunks for every built-in material (applied in linear space, before tone mapping).
import { SUN_DIR, WIND_DIR, GUST_SPEED, PAL, lin, glslVec3 } from './config.js';
import { GLSL_NOISE } from './noise.js';

export const FOG = {
  cool: lin(0x4e5774, 0.92), // away from the sun: slate lavender
  warm: lin(0xc98f5e, 0.62), // toward the sun: apricot
  hot: lin(PAL.horizonHot, 0.75), // inscatter right around the sun
  density: 0.0014, // aerial perspective (per metre)
  heightDensity: 0.0026, // extra low-lying valley haze
  heightBase: 2.0,
  heightFalloff: 0.06,
  maxAmount: 0.985,
};

export const GLSL_ATMOS = /* glsl */ `
#ifndef WORLD_ATMOS
#define WORLD_ATMOS
const vec3 SUN_DIR = ${glslVec3([SUN_DIR.x, SUN_DIR.y, SUN_DIR.z])};
const vec2 WIND_DIR = vec2(${WIND_DIR.x.toFixed(5)}, ${WIND_DIR.y.toFixed(5)});
const float GUST_SPEED = ${GUST_SPEED.toFixed(3)};
const vec3 FOG_COOL = ${glslVec3(FOG.cool)};
const vec3 FOG_WARM = ${glslVec3(FOG.warm)};
const vec3 FOG_HOT = ${glslVec3(FOG.hot)};
${GLSL_NOISE}
// 0..1 gust strength field that travels with the wind: broad patches + rolling bands.
float windGust(vec2 p, float t){
  vec2 q = p - WIND_DIR * (t * GUST_SPEED);
  float n = wNoise(q * 0.035) * 0.62 + wNoise(q * 0.09 + 5.7) * 0.38;
  float band = 0.5 + 0.5 * sin(dot(q, WIND_DIR) * 0.21 + n * 5.0);
  return smoothstep(0.32, 0.78, n) * (0.35 + 0.65 * band);
}
// Large-scale albedo variation of the crop: darker damp patches and faint furrow rows (shared by the
// stalks and the ground carpet so near and far agree).
float fieldPatch(vec2 p){
  float n = wNoise(p * 0.022 + 3.7) * 0.6 + wNoise(p * 0.061 - 1.3) * 0.4;
  float fur = 0.5 + 0.5 * sin(dot(p, vec2(0.83, 0.55)) * 1.9 + wNoise(p * 0.04) * 4.0);
  return mix(0.74, 1.14, smoothstep(0.28, 0.72, n)) * (0.95 + 0.1 * fur); // mean ~1: value variation, not a darken
}
// Slowly drifting cloud shadows on the ground (0 = shadowed, 1 = sunlit).
float cloudShadow(vec2 p, float t){
  vec2 q = (p + vec2(0.0, 77.0)) * 0.011 - vec2(0.6, -0.35) * t * 0.012; // offset: spawn starts in sunlight
  float n = wNoise(q) * 0.65 + wNoise(q * 2.3 + 4.0) * 0.35;
  return smoothstep(0.38, 0.62, n);
}
// Distant crop seen with the sun behind the viewer sits in the valley's evening shade: it steps down in value
// so field, architecture and woods separate instead of a bright stripe (shared by stalks and ground carpet).
float farFieldDim(vec3 wp, vec3 cam){
  vec2 r = wp.xz - cam.xz;
  float d = length(r);
  float ph = 0.5 + 0.5 * dot(r / max(d, 1e-3), normalize(SUN_DIR.xz));
  return mix(1.0, 0.62, smoothstep(25.0, 140.0, d) * (1.0 - ph * ph));
}
// Colour of the haze / horizon seen along direction d (linear, HDR).
vec3 hazeColor(vec3 d){
  vec2 hz = normalize(d.xz + vec2(1e-5));
  float az = max(dot(hz, normalize(SUN_DIR.xz)), 0.0);
  float s = max(dot(d, SUN_DIR), 0.0);
  vec3 c = mix(FOG_COOL, FOG_WARM, pow(az, 2.2));
  c += FOG_HOT * (pow(s, 40.0) * 0.8 + pow(s, 8.0) * 0.25);
  return c;
}
// Mid-ground haze: cool blue-grey, only faintly warm toward the sun (silhouettes stay dark and layered).
vec3 hazeNearColor(vec3 d){
  vec2 hz = normalize(d.xz + vec2(1e-5));
  float az = max(dot(hz, normalize(SUN_DIR.xz)), 0.0);
  return mix(FOG_COOL, FOG_WARM * 0.75, pow(az, 4.0) * 0.45);
}
#endif
`;

const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
varying float vFogDepth;
varying vec3 vFogWorldPos;
#endif
`;
const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
vFogDepth = - mvPosition.z;
vFogWorldPos = cameraPosition + transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz );
#endif
`;
const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
uniform vec3 fogColor;
varying float vFogDepth;
varying vec3 vFogWorldPos;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear;
uniform float fogFar;
#endif
${GLSL_ATMOS}
float worldFogAmount(vec3 wp){
  vec3 r = wp - cameraPosition;
  float dist = length(r);
  float ry = r.y * ${FOG.heightFalloff.toFixed(4)};
  float hf = ${FOG.heightDensity.toFixed(5)} * exp(-(cameraPosition.y - ${FOG.heightBase.toFixed(2)}) * ${FOG.heightFalloff.toFixed(4)});
  float heightTerm = hf * dist * (abs(ry) > 1e-3 ? (1.0 - exp(-ry)) / ry : 1.0);
  #ifdef FOG_EXP2
  float dens = fogDensity;
  #else
  float dens = 1.0 / max(fogFar, 1.0);
  #endif
  float amt = min(1.0 - exp(-(dens * dist + heightTerm)), ${FOG.maxAmount.toFixed(3)});
  // layered mist: three soft steps of low-lying haze (field -> architecture -> woods -> mountains), each
  // hugging the valley floor so a layer's base is veiled while its top stands out against the next
  {
    float hA = max(wp.y - 1.0, 0.0);
    float bands = 0.12 * smoothstep(14.0, 34.0, dist) * exp(-hA / 2.2) // ground mist under the mid-ground buildings
                + 0.2 * smoothstep(40.0, 72.0, dist) * exp(-hA / 6.0)
                + 0.24 * smoothstep(88.0, 135.0, dist) * exp(-hA / 15.0)
                + 0.26 * smoothstep(185.0, 280.0, dist) * exp(-hA / 40.0);
    amt = 1.0 - (1.0 - amt) * (1.0 - bands);
  }
  // phase: haze reads strongest looking into the sun, thinner with the sun behind the viewer
  vec2 hz = normalize(r.xz + vec2(1e-5));
  float ph = 0.5 + 0.5 * dot(hz, normalize(SUN_DIR.xz));
  amt *= mix(0.72, 1.0, ph * ph);
  #ifdef FOG_SCALE
  amt *= FOG_SCALE;
  #endif
  #ifdef FOG_EXTRA
  amt = clamp(amt + FOG_EXTRA, 0.0, ${FOG.maxAmount.toFixed(3)});
  #endif
  return amt;
}
vec3 applyWorldFog(vec3 col){
  vec3 r = vFogWorldPos - cameraPosition;
  vec3 d = normalize(r);
  // fogColor (scene.fog.color) acts as an overall brightness scale relative to the authored cool tone.
  float k = fogColor.g / ${FOG.cool[1].toFixed(5)};
  vec3 hc = mix(hazeNearColor(d), hazeColor(d), smoothstep(60.0, 520.0, length(r)));
  return mix(col, hc * k, worldFogAmount(vFogWorldPos));
}
#endif
`;

let installed = false;
export function installFog(THREE, scene) {
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...FOG.cool), FOG.density);
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = FOG_PARS_VERTEX;
  C.fog_vertex = FOG_VERTEX;
  C.fog_pars_fragment = FOG_PARS_FRAGMENT;
  // Fog is applied in linear HDR (inside opaque_fragment, before tone mapping), not after it.
  C.fog_fragment = '';
  C.opaque_fragment = C.opaque_fragment + `
#ifdef USE_FOG
gl_FragColor.rgb = applyWorldFog( gl_FragColor.rgb );
#endif
`;
}
