// Storm sky dome with drifting fbm clouds, apricot horizon band, god rays in cloud gaps and the black sun
// (pure black disc, thin gold corona, streamers, diamond-ring flare at its lower-right edge).
import * as THREE from 'three';
import { SUN_DIR, SUN_ANG_RADIUS, PAL, lin, glslVec3 } from './config.js';
import { GLSL_ATMOS } from './atmosphere.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
varying vec3 vClip;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vClip = p.xyw;
  gl_Position = p.xyww; // on the far plane: drawn only where nothing else is
}`;

const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uEnvPass; // 1 when rendering the environment map (no dithering, softer sun)
uniform vec3 uSunScr;   // sun position in NDC (xy) + 1 when it is in front of the camera
uniform vec2 uScrK;     // viewport aspect, tan(vfov / 2)
varying vec3 vDir;
varying vec3 vClip;
${GLSL_ATMOS}
const vec3 SKY_TOP = ${glslVec3(lin(PAL.skyTop, 1.25))};
const vec3 STORM = ${glslVec3(lin(PAL.storm, 1.0))};
const vec3 STORM_DARK = ${glslVec3(lin(0x232840, 1.0))};
const vec3 AMBER = ${glslVec3(lin(PAL.horizon, 1.0))};
const vec3 CORONA = ${glslVec3(lin(PAL.corona, 1.0))};
const float SUN_R = ${SUN_ANG_RADIUS.toFixed(5)};

float cloudField(vec2 uv){
  float n = wFbm(uv);
  float d = wFbm(uv * 2.3 + vec2(n * 1.7, -n));
  return n * 0.7 + d * 0.3;
}

void main(){
  vec3 rd = normalize(vDir);
  float y = rd.y;
  float sunCos = dot(rd, SUN_DIR);
  float ang = acos(clamp(sunCos, -1.0, 1.0));

  // tangent frame around the sun (right = screen right when looking at it)
  vec3 sRight = normalize(cross(SUN_DIR, vec3(0.0, 1.0, 0.0)));
  vec3 sUp = cross(sRight, SUN_DIR);
  vec3 tv = rd - SUN_DIR * sunCos;
  float sAz = atan(dot(tv, sUp), dot(tv, sRight));
  // Screen-space sun frame: the disc, corona, streamers and flare are measured on the screen (offset
  // from the sun's projected centre, scaled to the angle it subtends at the view centre), so they stay
  // perfectly round at any FOV, roll or screen position instead of stretching with the perspective.
  vec2 sOff = vec2(dot(tv, sRight), dot(tv, sUp)); // angular offset (radians-ish), for the env pass
  if (uEnvPass < 0.5 && uSunScr.z > 0.5) {
    vec2 ndc = vClip.xy / vClip.z;
    sOff = (ndc - uSunScr.xy) * vec2(uScrK.x, 1.0) * uScrK.y;
    sAz = atan(sOff.y, sOff.x);
    float a2 = atan(length(sOff));
    // far from the disc fall back to the true angle (only the near-sun features need to be round)
    float wS = 1.0 - smoothstep(0.35, 0.6, ang);
    ang = mix(ang, a2, wS);
    sunCos = mix(sunCos, cos(a2), wS);
  }

  // ---- base gradient: amber horizon -> storm -> indigo zenith
  vec3 hz = hazeColor(vec3(rd.x, max(y, 0.0) * 0.2, rd.z));
  float h = clamp(y, 0.0, 1.0);
  float azSun = max(dot(normalize(rd.xz + 1e-5), normalize(SUN_DIR.xz)), 0.0);
  vec3 sky = mix(hz, STORM * 1.1, smoothstep(0.0, 0.16, h));
  sky = mix(sky, SKY_TOP, smoothstep(0.12, 0.6, h));
  // glowing apricot band hugging the horizon, hottest under the sun
  float band = exp(-abs(y - 0.01) * 22.0);
  sky += AMBER * band * (0.12 + 1.1 * pow(azSun, 4.0));
  // opposite the low sun: Earth's-shadow slate under a dusky rose "belt of Venus"
  float azF = dot(normalize(rd.xz + 1e-5), normalize(SUN_DIR.xz));
  float antiK = smoothstep(0.2, -0.8, azF);
  sky += ${glslVec3(lin(0x9a6f7e, 0.42))} * exp(-pow((y - 0.085) / 0.07, 2.0)) * (0.35 + 0.65 * antiK);
  sky += ${glslVec3(lin(0x5a6684, 0.22))} * exp(-max(y, 0.0) / 0.05) * antiK;
  // glow around the sun
  sky += AMBER * 0.35 * pow(max(sunCos, 0.0), 14.0) + CORONA * 0.4 * pow(max(sunCos, 0.0), 120.0);

  // ---- clouds: projected layer, drifting slowly
  float yy = max(y, 0.0);
  vec2 cuv = rd.xz / (yy + 0.09) * 0.5;
  cuv += vec2(0.011, -0.006) * uTime;
  float cf = cloudField(cuv);
  float cover = mix(0.40, 0.47, smoothstep(0.05, 0.6, yy)); // broken near the horizon, heavier overhead
  float clearSun = smoothstep(SUN_R * 1.2, SUN_R * 3.0, ang);
  float cd = smoothstep(cover - 0.06, cover + 0.12, cf) * clearSun;
  cd *= smoothstep(-0.01, 0.03, y);
  // lighting: a sample offset toward the sun gives bright edges on the sun side of each cloud
  vec2 sunUV = normalize(SUN_DIR.xz);
  float cf2 = cloudField(cuv - sunUV * 0.05 * (1.0 + 2.0 * yy));
  float lit = clamp((cf - cf2) * 6.0 + 0.1, 0.0, 1.0);
  float thin = 1.0 - smoothstep(cover, cover + 0.22, cf); // thin cloud edges glow more
  float nearSun = pow(max(sunCos, 0.0), 30.0);
  float sunBroad = pow(max(sunCos, 0.0), 5.0);
  float horiz = 1.0 - smoothstep(0.0, 0.22, yy);
  vec3 cloudDark = mix(STORM_DARK, STORM * 0.9, smoothstep(0.45, 0.9, cf) * 0.6 + 0.2 * lit);
  cloudDark = mix(cloudDark, cloudDark * vec3(1.15, 0.95, 0.9), horiz);
  vec3 rim = mix(AMBER, CORONA, 0.35) * (0.03 + 0.22 * sunBroad + 3.0 * nearSun + 0.8 * horiz * pow(azSun, 3.0)) + ${glslVec3(lin(0x6a6f90, 0.35))} * (1.0 - azSun);
  vec3 cloudCol = cloudDark + rim * pow(lit, 1.5) * (0.3 + 0.7 * thin);
  // front-lit storm clouds behind the viewer: rose-lavender faces, cool shadowed bellies
  float face = smoothstep(0.35, 0.85, cf) * (0.55 + 0.45 * (1.0 - lit));
  cloudCol += mix(${glslVec3(lin(0x6c5a78, 0.5))}, ${glslVec3(lin(0xb88a86, 0.55))}, face) * antiK * (0.25 + 0.75 * face) * (1.0 - 0.6 * smoothstep(0.1, 0.7, yy));
  cloudCol += CORONA * 2.0 * pow(max(sunCos, 0.0), 300.0) * thin; // silver lining next to the disc
  sky = mix(sky, cloudCol, cd);

  // ---- crepuscular rays falling from the cloud gaps below the sun toward the horizon
  float rays = wNoise(vec2(sAz * 11.0, 0.0)) * 0.6 + wNoise(vec2(sAz * 27.0, 3.0)) * 0.4;
  rays = smoothstep(0.5, 0.95, rays);
  float down = smoothstep(-0.2, -0.85, sin(sAz)); // only below the sun
  float rayFall = smoothstep(SUN_R * 2.5, SUN_R * 6.0, ang) * exp(-ang * 2.6);
  sky += ${glslVec3(lin(PAL.horizonHot, 1.0))} * rays * down * rayFall * (1.0 - cd * 0.6) * 0.55 * (1.0 - uEnvPass * 0.5);

  // ---- black sun
  float edge = ang - SUN_R;
  float corona = exp(-pow(edge / 0.0018, 2.0)) * 9.0;
  float innerGlow = exp(-max(edge, 0.0) / 0.007) * 1.4;
  float stream = wNoise(vec2(sAz * 7.0, 1.3)) * 0.55 + wNoise(vec2(sAz * 19.0, 8.1)) * 0.45;
  float streamers = exp(-max(edge, 0.0) / (0.012 + 0.03 * stream)) * (0.12 + 0.6 * stream * stream);
  vec3 sunAdd = CORONA * (corona + innerGlow + streamers * 0.5) * mix(1.0, 0.25, uEnvPass);
  sky += sunAdd * step(0.0, edge);
  float disc = 1.0 - smoothstep(-0.0012, 0.0002, edge);
  // diamond-ring flare at the lower-right rim
  vec2 dv = sOff - vec2(0.62, -0.78) * SUN_R;
  float dd = length(dv);
  float dx = dv.x, dy = dv.y;
  float core = exp(-dd / 0.0016) * 30.0;
  float flare = exp(-dd / 0.007) * 2.5 + exp(-dd / 0.025) * 0.4;
  flare += exp(-abs(dy) / 0.0006) * exp(-abs(dx) / 0.05) * 2.5; // horizontal streak
  flare += exp(-abs(dx) / 0.0006) * exp(-abs(dy) / 0.018) * 1.0;  // vertical spike
  sky = sky * (1.0 - disc) + vec3(1.0, 0.88, 0.62) * (flare * (1.0 - disc) + core) * mix(1.0, 0.15, uEnvPass);

  // below the horizon: haze (normally hidden by terrain/ridges)
  if (y < 0.0) sky = mix(sky, hazeColor(rd) * 0.8, smoothstep(0.0, -0.05, y));

  // dithering against banding
  sky += (wHash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * (1.0 - uEnvPass);
  gl_FragColor = vec4(max(sky, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(ctx) {
  const { renderer, scene } = ctx;
  const uniforms = { uTime: { value: 0 }, uEnvPass: { value: 0 }, uSunScr: { value: new THREE.Vector3() }, uScrK: { value: new THREE.Vector2(16 / 9, 0.5) } };
  const tmp = new THREE.Vector4();
  // project the sun for the camera that renders the dome (called from onBeforeRender as well as update)
  const projectSun = (cam) => {
    const e = cam.projectionMatrix.elements;
    if (!cam.isPerspectiveCamera || !e[0]) return;
    tmp.set(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z, 0).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
    const w = tmp.w;
    uniforms.uSunScr.value.set(w > 1e-4 ? tmp.x / w : 0, w > 1e-4 ? tmp.y / w : 0, w > 1e-4 ? 1 : 0);
    uniforms.uScrK.value.set(e[5] / e[0], 1 / e[5]);
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthWrite: false, side: THREE.BackSide, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = 1000; // after opaques: depth test rejects covered pixels (cheap)
  dome.name = 'sky';
  scene.add(dome);

  // Environment map (PMREM) from the sky so metal armour picks up the storm/amber reflections.
  try {
    const envUniforms = { uTime: { value: 0 }, uEnvPass: { value: 1 }, uSunScr: { value: new THREE.Vector3() }, uScrK: { value: new THREE.Vector2(1, 1) } };
    const envMat = new THREE.ShaderMaterial({ uniforms: envUniforms, vertexShader: SKY_VERT.replace('gl_Position = p.xyww;', 'gl_Position = p;'), fragmentShader: SKY_FRAG, depthWrite: false, side: THREE.BackSide, fog: false, toneMapped: false });
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), envMat));
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 200);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.85;
    pmrem.dispose();
    envMat.dispose();
  } catch (e) {
    console.warn('[world] PMREM env failed', e);
  }

  const sunScreenTarget = SUN_DIR.clone().multiplyScalar(800);
  return {
    dome,
    projectSun,
    sunScreenTarget,
    update(t, camera) {
      uniforms.uTime.value = t;
      dome.position.copy(camera.position);
      sunScreenTarget.copy(camera.position).addScaledVector(SUN_DIR, 800);
      camera.updateMatrixWorld();
      projectSun(camera);
    },
  };
}
