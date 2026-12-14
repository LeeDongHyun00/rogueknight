// GLSL for the post pipeline (RENDER track). All passes draw a fullscreen triangle.
// Colour convention: scene/bloom/rays targets are linear HDR (half float); the composite
// pass tonemaps + grades and writes display-referred sRGB into an 8-bit target; AA and the
// final pass operate on that sRGB image.
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export const fsVert = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const fsVertRaw = /* glsl */`
varying vec2 vUvRaw;
void main() { vUvRaw = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const common = /* glsl */`
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Interleaved gradient noise (Jimenez) — deterministic per pixel.
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float viewDist(float d, float n, float f) { return (n * f) / (f - d * (f - n)); }
`;

// ---------------------------------------------------------------- bloom (dual filter)
export const bloomPrefilterFrag = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float threshold;
uniform float knee;
varying vec2 vUv;
${common}
vec3 tap(vec2 o, out float w) {
  vec3 c = texture2D(tSrc, vUv + o * texel).rgb;
  c = clamp(c, 0.0, 512.0);
  w = 1.0 / (1.0 + luma(c));          // Karis average: kills single-pixel fireflies
  return c * w;
}
void main() {
  float w0, w1, w2, w3;
  vec3 c = tap(vec2(-1.0, -1.0), w0) + tap(vec2(1.0, -1.0), w1) + tap(vec2(-1.0, 1.0), w2) + tap(vec2(1.0, 1.0), w3);
  c /= (w0 + w1 + w2 + w3);
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float contrib = max(soft, br - threshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * contrib, 1.0);
}
`;

export const bloomDownFrag = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 texel;
varying vec2 vUv;
vec3 T(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * texel).rgb; }
void main() {
  vec3 a = T(-2.0, 2.0), b = T(0.0, 2.0), c = T(2.0, 2.0);
  vec3 d = T(-2.0, 0.0), e = T(0.0, 0.0), f = T(2.0, 0.0);
  vec3 g = T(-2.0, -2.0), h = T(0.0, -2.0), i = T(2.0, -2.0);
  vec3 j = T(-1.0, 1.0), k = T(1.0, 1.0), l = T(-1.0, -1.0), m = T(1.0, -1.0);
  vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(r, 1.0);
}
`;

export const bloomUpFrag = /* glsl */`
uniform sampler2D tLow;   // coarser level (already upsampled chain)
uniform sampler2D tHigh;  // this level's downsample
uniform vec2 texel;       // texel of tLow
uniform float scatter;
varying vec2 vUv;
vec3 T(float x, float y) { return texture2D(tLow, vUv + vec2(x, y) * texel).rgb; }
void main() {
  vec3 s = T(0.0, 0.0) * 4.0
         + (T(-1.0, 0.0) + T(1.0, 0.0) + T(0.0, -1.0) + T(0.0, 1.0)) * 2.0
         + (T(-1.0, -1.0) + T(1.0, -1.0) + T(-1.0, 1.0) + T(1.0, 1.0));
  s *= 1.0 / 16.0;
  gl_FragColor = vec4(mix(texture2D(tHigh, vUv).rgb, s, scatter), 1.0);
}
`;

// ---------------------------------------------------------------- AO denoise (depth-aware, separable)
export const aoBlurFrag = /* glsl */`
uniform sampler2D tAO;
uniform highp sampler2D tDepth;
uniform vec2 dir;          // texel step in AO texture
uniform float cameraNear;
uniform float cameraFar;
uniform vec2 fade;         // AO fades out between these view distances (x>=y: off)
varying vec2 vUv;
${common}
void main() {
  float z0 = viewDist(texture2D(tDepth, vUv).r, cameraNear, cameraFar);
  float sum = 0.0, wsum = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec2 uv = vUv + dir * float(i);
    float z = viewDist(texture2D(tDepth, uv).r, cameraNear, cameraFar);
    float w = exp(-abs(z - z0) / (0.04 * z0 + 0.05));
    sum += texture2D(tAO, uv).r * w;
    wsum += w;
  }
  float ao = sum / max(wsum, 1e-4);
  if (fade.y > fade.x) ao = mix(ao, 1.0, smoothstep(fade.x, fade.y, z0));
  gl_FragColor = vec4(vec3(ao), 1.0);
}
`;

// ---------------------------------------------------------------- god rays
export const raysMaskFrag = /* glsl */`
uniform sampler2D tScene;
uniform highp sampler2D tDepth;
uniform vec2 sunUv;
uniform float aspect;
uniform float cameraNear;
uniform float cameraFar;
uniform float threshold;
uniform float radius;
varying vec2 vUv;
${common}
void main() {
  float d = texture2D(tDepth, vUv).r;
  float dist = viewDist(d, cameraNear, cameraFar);
  // Only sky (cleared depth or very distant) emits; everything nearer occludes.
  float sky = d >= 0.99999 ? 1.0 : smoothstep(0.5 * cameraFar, 0.92 * cameraFar, dist);
  vec3 c = clamp(texture2D(tScene, vUv).rgb, 0.0, 64.0);
  float l = luma(c);
  vec2 dv = (vUv - sunUv) * vec2(aspect, 1.0);
  float fall = exp(-dot(dv, dv) / (radius * radius));
  float e = max(l - threshold, 0.0);
  e = e / (1.0 + e * 0.35);            // compress hot spots (corona flare) so they don't streak
  vec3 m = c * (e / max(l, 1e-4)) * sky * fall;
  gl_FragColor = vec4(m, 1.0);
}
`;

export const raysBlurFrag = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 sunUv;
uniform float ratio;   // per-sample geometric step toward the sun: uv_k = sun + (p - sun) * ratio^k
uniform float decay;
uniform float seed;
uniform float aspect;
uniform float falloff;  // >0: attenuate with distance from the sun (screen-height units)
varying vec2 vUv;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  // Geometric (log-radial) sampling: two passes with ratio r and r^(1/N) tile each other
  // exactly, giving N² taps without the ring banding of linear steps.
  vec2 d = vUv - sunUv;
  d *= pow(ratio, hash12(gl_FragCoord.xy + seed) * JITTER);
  vec3 acc = vec3(0.0);
  float w = 1.0, wsum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    vec2 uv = sunUv + d;
    vec2 inb = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    acc += texture2D(tSrc, uv).rgb * (w * inb.x * inb.y);
    wsum += w;
    w *= decay;
    d *= ratio;
  }
  acc /= wsum;
  if (falloff > 0.0) {
    vec2 dv = (vUv - sunUv) * vec2(aspect, 1.0);
    acc *= 1.0 / (1.0 + dot(dv, dv) / (falloff * falloff));
  }
  gl_FragColor = vec4(acc, 1.0);
}
`;

// ---------------------------------------------------------------- composite: MB + AO + bloom + rays + tonemap + grade
export const compositeFrag = /* glsl */`
uniform sampler2D tScene;
uniform highp sampler2D tDepth;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform sampler2D tRays;
uniform float aoStrength;
uniform float bloomStrength;
uniform float raysStrength;
uniform vec3 raysTint;
uniform float raysAirDist;
uniform float cameraNear;
uniform float cameraFar;
uniform float exposure;
uniform float hueProtect;
uniform vec3 whiteBalance;
uniform vec3 lift;
uniform vec3 gammaAdj;
uniform vec3 gain;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float splitStrength;
uniform float saturation;
uniform float contrast;
uniform float highlightSat;
uniform mat4 reproj;       // prevViewProj * inverse(curViewProj)
uniform float mbAmount;
uniform float mbMax;
// scene integration (field grade, contact shadows, depth haze)
uniform mat4 invViewProj;
uniform vec4 casters[MAX_CASTERS];   // xyz = foot position (world), w = radius (0 = unused)
uniform vec2 casterOffset;           // unit xz direction away from the sun (shadow direction)
uniform float contactStrength;
uniform float fieldDesat;
uniform float fieldDarken;
uniform float fieldHi;
uniform vec3 hazeColor;
uniform float hazeAmount;
uniform vec2 hazeRange;
uniform float heroLift;
uniform float nightDarken;
uniform float nightKnee;
uniform vec3 heroRim;                // silhouette rim colour × strength × backlit factor (0 = off)
uniform vec3 heroRimSun;             // xy: sun position (uv), z: how directional the rim is (0..1)
uniform vec2 heroRimTexel;           // tap radius in uv (x, y)
varying vec2 vUv;
${common}

// ACES fitted (Stephen Hill), same curve as THREE.ACESFilmicToneMapping.
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 acesFilmic(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6);
  c = RRTAndODTFit(c);
  return clamp(OUT * c, 0.0, 1.0);
}
// AgX (Troy Sobotka / Blender), as in three.js.
vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 c) {
  const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 AgXInsetMatrix = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 AgXOutsetMatrix = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float AgxMinEv = -12.47393, AgxMaxEv = 4.026069;
  c = LINEAR_SRGB_TO_LINEAR_REC2020 * c;
  c = AgXInsetMatrix * c;
  c = max(c, 1e-10);
  c = log2(c);
  c = (c - AgxMinEv) / (AgxMaxEv - AgxMinEv);
  c = clamp(c, 0.0, 1.0);
  c = agxContrast(c);
  c = AgXOutsetMatrix * c;
  c = pow(max(vec3(0.0), c), vec3(2.2));
  c = LINEAR_REC2020_TO_LINEAR_SRGB * c;
  return clamp(c, 0.0, 1.0);
}
vec3 srgbEncode(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec3 col;
#if MOTION_BLUR
  vec3 base = texture2D(tScene, vUv).rgb;
  if (mbAmount > 0.0) {
    float d = texture2D(tDepth, vUv).r;
    vec4 prev = reproj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec2 vel = (vUv - (prev.xy / prev.w * 0.5 + 0.5)) * mbAmount;
    float vl = length(vel);
    if (vl > mbMax) vel *= mbMax / vl;
    float j = ign(gl_FragCoord.xy) - 0.5;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < MB_SAMPLES; i++) {
      float t = (float(i) + 0.5 + j) / float(MB_SAMPLES) - 0.5;
      acc += texture2D(tScene, vUv + vel * t).rgb;
    }
    col = mix(base, acc / float(MB_SAMPLES), smoothstep(0.0005, 0.002, vl));
  } else {
    col = base;
  }
#else
  col = texture2D(tScene, vUv).rgb;
#endif
  col = clamp(col, 0.0, 512.0);  // NaN / inf guard for half-float input

#if USE_AO
  float ao = texture2D(tAO, vUv).r;
  col *= mix(1.0, ao, aoStrength);
#endif
#if SCENE_INTEGRATION
  {
    // grade mask in the scene target alpha (see gradeMask.js): 1 graded, 0.5 exempt (boss), 0 hero
    float ga = clamp(texture2D(tScene, vUv).a, 0.0, 1.0);
    float hero = clamp(1.0 - 2.0 * ga, 0.0, 1.0);
    float exempt = clamp(2.0 - 2.0 * ga, 0.0, 1.0);
    float sd = texture2D(tDepth, vUv).r;
    float sky = step(0.99999, sd);
    float dist = viewDist(sd, cameraNear, cameraFar);
    vec4 wp4 = invViewProj * vec4(vUv * 2.0 - 1.0, sd * 2.0 - 1.0, 1.0);
    vec3 wp = wp4.xyz / wp4.w;
    // contact shadows: soft blobs on whatever is around the characters' feet (barley bases, ground)
    float cs = 1.0;
    for (int i = 0; i < MAX_CASTERS; i++) {
      vec4 c = casters[i];
      if (c.w <= 0.0) continue;
      // ellipse stretched away from the low sun (a short cast shadow) + round contact core
      vec2 dxz = wp.xz - c.xz;
      float along = dot(dxz, casterOffset);
      float across = dot(dxz, vec2(-casterOffset.y, casterOffset.x));
      float de = length(vec2(across, (along - 1.2 * c.w) / 2.8));
      float h = wp.y - c.y;
      float vert = (1.0 - smoothstep(0.3 * c.w, 2.2 * c.w, h)) * step(-0.6, h);
      float blob = max(1.0 - smoothstep(0.1 * c.w, c.w, de), 0.8 * (1.0 - smoothstep(0.2 * c.w, 0.9 * c.w, length(dxz)))) * vert;
      cs *= 1.0 - contactStrength * blob;
    }
    col *= mix(cs, 1.0, min(exempt * 0.85 + sky, 1.0));
    // field grade: hot orange/gold surfaces (the barley wall) are desaturated and their mid values
    // compressed, while bright sheen (blades facing the corona) is kept. Crimson, steel, stone, sky
    // and the knight are untouched, so the hero becomes the high-contrast subject.
    float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
    float sat = (mx - mn) / max(mx, 1e-4);
    float orange = smoothstep(0.12, 0.45, (col.g - col.b) / max(mx, 1e-4)) * smoothstep(0.3, 0.6, (col.r - col.b) / max(mx, 1e-4));
    float w = (1.0 - exempt) * (1.0 - sky) * orange * smoothstep(0.25, 0.6, sat);
    float L = luma(col);
    col = mix(col, vec3(L), fieldDesat * w);
    float keep = smoothstep(fieldHi * 0.6, fieldHi * 1.6, L);
    col *= mix(1.0, fieldDarken, w * (1.0 - keep));
    // depth haze: mid-ground props and field recede into a cool slate haze
    float hz = hazeAmount * smoothstep(hazeRange.x, hazeRange.y, dist) * (1.0 - sky) * (1.0 - exempt);
    col = mix(col, hazeColor * max(luma(col), 0.25 * luma(hazeColor) + 0.02) / max(luma(hazeColor), 1e-4), hz * 0.5);
    col = mix(col, hazeColor, hz * 0.5);
    // night: whatever the corona / lanterns do not light sinks toward deep shadow
    col *= mix(1.0, mix(nightDarken, 1.0, smoothstep(0.0, nightKnee, luma(col))), (1.0 - exempt) * (1.0 - sky));
    col *= 1.0 + heroLift * hero;
#if HERO_RIM
    // screen-space corona rim: knight pixels whose neighbours are background *behind* him (not a
    // blade in front) get a thin gold-white edge, strongest on the side facing the black sun. Traces
    // helmet, plume, pauldrons and cape outline whatever their normals; only runs on hero pixels.
    if (hero > 0.02 && heroRim.r > 0.0) {
      vec2 toSun = (heroRimSun.xy - vUv) * vec2(heroRimTexel.y / heroRimTexel.x, 1.0);
      toSun /= max(length(toSun), 1e-4);
      float acc = 0.0, wsum = 0.0;
      for (int i = 0; i < 8; i++) {
        float an = float(i) * 0.7853982 + 0.3926991;
        vec2 o = vec2(cos(an), sin(an));
        vec2 uv2 = vUv + o * heroRimTexel;
        float bgA = smoothstep(0.3, 0.8, texture2D(tScene, uv2).a);
        float behind = step(dist + 0.35, viewDist(texture2D(tDepth, uv2).r, cameraNear, cameraFar));
        float wgt = mix(1.0, 0.15 + 1.7 * max(dot(o, toSun), 0.0), heroRimSun.z);
        acc += bgA * behind * wgt;
        wsum += wgt;
      }
      float rimE = smoothstep(0.05, 0.55, acc / wsum) * hero;
      col += heroRim * rimE * (0.6 + 0.4 * min(luma(col) * 4.0, 1.0));
    }
#endif
  }
#endif
#if DEBUG_VIEW == 4
  gl_FragColor = vec4(vec3(1.0 - clamp(texture2D(tScene, vUv).a, 0.0, 1.0)), 1.0); return;  // white hero, grey exempt
#elif DEBUG_VIEW == 5
  gl_FragColor = vec4(vec3(luma(col) / 4.0), 1.0); return;
#endif
#if USE_BLOOM
  col += texture2D(tBloom, vUv).rgb * bloomStrength;
#endif
#if USE_RAYS
  {
    // In-scattering grows with the amount of air in front of a surface: near props stay
    // crisp, distant terrain and sky receive the full shafts.
    float rd = viewDist(texture2D(tDepth, vUv).r, cameraNear, cameraFar);
    float air = 1.0 - exp(-rd / raysAirDist);
    col += texture2D(tRays, vUv).rgb * raysTint * (raysStrength * air);
  }
#endif

  col *= exposure * whiteBalance;

  // Hue-preserving path for bright cool-saturated light (jade visor, jade pendant): per-channel
  // ACES bleaches them to white; blend toward a max-RGB tonemap that keeps the hue. Warm
  // highlights (barley, fire, corona) keep the usual per-channel look.
  float hpMax = max(col.r, max(col.g, col.b));
  float hpCool = clamp((max(col.g, col.b) - col.r) / max(hpMax, 1e-4), 0.0, 1.0);
  float hpW = hueProtect * smoothstep(0.35, 0.75, hpCool) * smoothstep(0.6, 1.6, hpMax);
#if TONEMAP == 1
  vec3 tmPC = agx(col);
  vec3 tmHP = col * (agx(vec3(hpMax)).g / max(hpMax, 1e-4));
#else
  vec3 tmPC = acesFilmic(col);
  vec3 tmHP = col * (acesFilmic(vec3(hpMax)).g / max(hpMax, 1e-4));
#endif
  col = mix(tmPC, tmHP, hpW);

  // ---- grade in display space (sRGB-encoded) ----
  col = srgbEncode(col);
  // lift / gamma / gain (ASC-CDL-ish)
  col = col * gain + lift * (1.0 - col);
  col = pow(max(col, 0.0), 1.0 / gammaAdj);
  // split tone: cool shadows, warm highlights
  float L = luma(col);
  float sw = 1.0 - smoothstep(0.05, 0.5, L);
  // cool emissives (jade visor) stay out of the amber highlight tint
  float cool = clamp((col.g + col.b) * 0.5 - col.r, 0.0, 1.0);
  float hw = smoothstep(0.45, 0.95, L) * (1.0 - smoothstep(0.05, 0.25, cool));
  col *= mix(vec3(1.0), shadowTint, sw * splitStrength);
  col *= mix(vec3(1.0), highlightTint, hw * splitStrength);
  // saturation (rolled off in highlights so the sky glow does not neon)
  L = luma(col);
  float sat = mix(saturation, highlightSat, smoothstep(0.6, 1.0, L));
  col = mix(vec3(L), col, sat);
  // contrast S-curve around mid grey
  col = clamp(col, 0.0, 1.0);
  vec3 sc = col * col * (3.0 - 2.0 * col);
  col = mix(col, sc, contrast);
  col = clamp(col, 0.0, 1.0);
#if DEBUG_VIEW == 1 && USE_AO
  col = vec3(texture2D(tAO, vUv).r);
#elif DEBUG_VIEW == 2 && USE_BLOOM
  col = srgbEncode(clamp(texture2D(tBloom, vUv).rgb * bloomStrength, 0.0, 1.0));
#elif DEBUG_VIEW == 3 && USE_RAYS
  col = srgbEncode(clamp(texture2D(tRays, vUv).rgb * raysTint * raysStrength, 0.0, 1.0));
#endif
  gl_FragColor = vec4(col, luma(col));
}
`;

// ---------------------------------------------------------------- final: (FXAA) + CA + vignette + grain, upscale to canvas
const finalBody = /* glsl */`
uniform vec2 screenSize;
uniform float caAmount;
uniform float vignette;
uniform float grainAmount;
uniform float grainSeed;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 fetchAA(vec2 uv) {
#if USE_FXAA
  return ApplyFXAA(tDiffuse, resolution.xy, uv).rgb;
#else
  return texture2D(tDiffuse, uv).rgb;
#endif
}
void main() {
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  vec3 col;
#if USE_CA
  float r2 = dot(d, d);
  vec2 off = d * r2 * caAmount;
  col = vec3(texture2D(tDiffuse, uv - off).r, fetchAA(uv).g, texture2D(tDiffuse, uv + off).b);
#else
  col = fetchAA(uv);
#endif
  // vignette (aspect-aware, soft)
  vec2 vd = d * vec2(screenSize.x / screenSize.y, 1.0) * 0.9;
  float v = 1.0 - vignette * smoothstep(0.25, 0.95, dot(vd, vd) * 1.6);
  col *= v;
#if USE_GRAIN
  // luminance-weighted film grain, seeded by simulation time (deterministic)
  vec2 gp = floor(gl_FragCoord.xy);
  float n = hash12(gp + grainSeed * 917.0) + hash12(gp * 1.37 + grainSeed * 131.0) - 1.0;
  float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += n * grainAmount * (0.35 + 0.65 * (1.0 - abs(L * 2.0 - 1.0)));
#endif
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Reuse three's FXAA (Catlike-coding FXAA 3.11 style); swap in our own main().
const fxaaSrc = FXAAShader.fragmentShader;
const fxaaLib = fxaaSrc.slice(0, fxaaSrc.lastIndexOf('void main()'));
export const finalFrag = fxaaLib + finalBody;
