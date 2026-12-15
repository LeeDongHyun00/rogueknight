// Rolling heightfield with a flat-ish main valley. heightAt() reproduces the mesh's own triangle
// interpolation, so it matches the rendered surface exactly. Also builds the GPU height texture
// (exact same interpolation in the barley vertex shader) and the field mask (barley / path / plaza).
import * as THREE from 'three';
import { compoundRect } from './compound.js';
import { templePads, templeClear } from './temple.js';
import { TERRAIN_SIZE, SPAWN, SITES, PLAZA, TERRACE, STEPS, PAVILION, PATH_Z0, PATH_Z1, PATH_HALF, pathX, PAL, lin, glslVec3 } from './config.js';
import { fbm, ridged, smoothstep, lerp } from './noise.js';
import { GLSL_ATMOS } from './atmosphere.js';

const PLAZA_H = 0.35;

function distToPath(x, z) {
  if (z > PATH_Z0) return Math.hypot(x - pathX(PATH_Z0), z - PATH_Z0);
  if (z < PATH_Z1) return Math.hypot(x - pathX(PATH_Z1), z - PATH_Z1);
  return Math.abs(x - pathX(z));
}

let PADS = null;
function rawHeight(x, z) {
  let h = rawHeight0(x, z);
  // level pad for the hillside 정자
  const J = SITES.jeongja;
  const dj = Math.hypot(x - J.x, z - J.z);
  if (dj < J.r + 12) h = lerp(h, rawHeight0(J.x, J.z) + 0.3, 1 - smoothstep(J.r, J.r + 12, dj));
  // level pads under the walled compounds (flat well past the walls, so coarse terrain tiers stay flat too)
  for (const S of [SITES.hallB]) {
    const r = compoundRect(S);
    const d = Math.hypot(Math.max(Math.abs(x - r.x) - r.hx, 0), Math.max(Math.abs(z - r.z) - r.hz, 0));
    if (d < 24) h = lerp(h, rawHeight0(S.x, S.z) + 0.15, 1 - smoothstep(8, 24, d));
  }
  // level pads under the temple halls and the gate (platform footprints stay flat, blending out over ~12 m)
  PADS ||= templePads().map((r) => ({ ...r, c: Math.cos(r.yaw), s: Math.sin(r.yaw), h: rawHeight0(r.x, r.z) + 0.05 }));
  for (const r of PADS) {
    const dx = x - r.x, dz = z - r.z;
    const lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c;
    const d = Math.hypot(Math.max(Math.abs(lx) - r.hx, 0), Math.max(Math.abs(lz) - r.hz, 0));
    if (d < 14) h = lerp(h, r.h, 1 - smoothstep(1.5, 14, d));
  }
  return h;
}

function rawHeight0(x, z) {
  const side = Math.abs(x - pathX(Math.max(Math.min(z, PATH_Z0), PATH_Z1)) * 0.6);
  // gentle valley rolls (kept small near the path)
  const valley = 0.35 + 0.65 * smoothstep(12, 70, side);
  let h = (fbm(x * 0.011 + 3.1, z * 0.011 - 1.7, 4) - 0.5) * 7.0 * valley;
  h += Math.sin(x * 0.027 + 1.3) * 0.5 + Math.sin(z * 0.021 + 0.4) * 0.7;
  // valley walls: rocky hills to the sides
  const wall = Math.pow(smoothstep(70, 250, side), 1.4);
  h += wall * (22 + 30 * fbm(x * 0.007, z * 0.007 + 9.0, 3)) + wall * Math.pow(ridged(x * 0.018, z * 0.018, 4), 1.5) * 26;
  // low wooded hill behind the pavilion and rise behind the spawn
  h += smoothstep(-125, -230, z) * (7 + 9 * fbm(x * 0.012, z * 0.012, 3)) * (1 - 0.6 * smoothstep(80, 10, Math.abs(x + 25)));
  h += smoothstep(80, 260, z) * (24 + 10 * fbm(x * 0.012 + 4.0, z * 0.012, 3));
  // flatten the plaza and terrace precinct
  const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z);
  const tx = Math.max(TERRACE.x0 - 6 - x, 0, x - TERRACE.x1 - 6);
  const tz = Math.max(TERRACE.z0 - 6 - z, 0, z - (PLAZA.z + 6));
  const dt = Math.hypot(tx, tz);
  const flat = Math.max(1 - smoothstep(PLAZA.paveR + 1, PLAZA.paveR + 14, dp), 1 - smoothstep(0, 12, dt));
  h = lerp(h, PLAZA_H, flat);
  // path bed slightly smoothed/sunk
  const dpath = distToPath(x, z);
  h -= 0.12 * (1 - smoothstep(PATH_HALF, PATH_HALF + 2.5, dpath));
  return h;
}

export function createTerrain(ctx) {
  const { scene, quality } = ctx;
  const cells = quality.tier === 'high' ? 200 : quality.tier === 'med' ? 120 : 96;
  const N = cells + 1;
  const half = TERRAIN_SIZE / 2;
  const step = TERRAIN_SIZE / cells;
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = rawHeight(-half + i * step, -half + j * step);

  // Triangulation per cell (i,j): a=(i,j) b=(i,j+1) c=(i+1,j+1) d=(i+1,j); tris (a,b,d) and (b,c,d).
  function terrainHeight(x, z) {
    let fx = (x + half) / step, fz = (z + half) / step;
    fx = Math.min(Math.max(fx, 0), cells - 1e-6); fz = Math.min(Math.max(fz, 0), cells - 1e-6);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const a = H[j * N + i], b = H[(j + 1) * N + i], c = H[(j + 1) * N + i + 1], d = H[j * N + i + 1];
    if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
    return c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }

  // Terrace + steps are walkable surfaces too.
  const terraceTop = PLAZA_H + TERRACE.h;
  function heightAt(x, z) {
    let h = terrainHeight(x, z);
    if (x >= TERRACE.x0 && x <= TERRACE.x1 && z >= TERRACE.z0 && z <= TERRACE.z1) {
      h = Math.max(h, terraceTop);
      // the pavilion's stone floor slab (전돌 바닥) on the terrace is walkable
      if (Math.abs(x - PAVILION.cx) <= PAVILION.hx && Math.abs(z - PAVILION.cz) <= PAVILION.hz) h = Math.max(h, terraceTop + PAVILION.floorH);
    }
    else if (x >= STEPS.x0 && x <= STEPS.x1 && z > STEPS.z0 && z <= STEPS.z1) {
      const k = Math.floor((STEPS.z1 - z) / ((STEPS.z1 - STEPS.z0) / STEPS.n));
      h = Math.max(h, PLAZA_H + (TERRACE.h * (k + 1)) / (STEPS.n + 1));
    }
    return h;
  }

  // ---------- mesh
  const pos = new Float32Array(N * N * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 3;
    pos[k] = -half + i * step; pos[k + 1] = H[j * N + i]; pos[k + 2] = -half + j * step;
  }
  const idx = new Uint32Array(cells * cells * 6);
  let p = 0;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const a = j * N + i, b = (j + 1) * N + i, c = (j + 1) * N + i + 1, d = j * N + i + 1;
    idx[p++] = a; idx[p++] = b; idx[p++] = d;
    idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  // ---------- GPU height texture (exact) + field mask
  const heightTex = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
  heightTex.needsUpdate = true;

  const MS = 512;
  const mask = new Uint8Array(MS * MS * 4);
  const forestA = new Uint8Array(MS * MS);
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = -half + ((i + 0.5) / MS) * TERRAIN_SIZE, z = -half + ((j + 0.5) / MS) * TERRAIN_SIZE;
    const h0 = terrainHeight(x, z);
    const hs = Math.abs(terrainHeight(x + 2, z) - terrainHeight(x - 2, z)) + Math.abs(terrainHeight(x, z + 2) - terrainHeight(x, z - 2));
    const nA = fbm(x * 0.03, z * 0.03, 2), nB = fbm(x * 0.011 + 5.0, z * 0.011 - 2.0, 3);
    // barley covers the whole valley floor (every direction), fading out as the ground climbs into the hills
    let field = 1 - smoothstep(6.0, 13.0, h0 + (nA - 0.5) * 7 + (nB - 0.5) * 5);
    field *= 1 - smoothstep(1.8, 3.8, hs);
    field *= 1 - smoothstep(255, 300, Math.max(Math.abs(x), Math.abs(z)));
    // walled precinct (plaza, terrace, pavilion) and the hill behind it stay clear of crops
    const px = Math.max(-31 - x, 0, x - 31), pz = Math.max(-111 - z, 0, z + 39);
    const precinct = 1 - smoothstep(0, 9 + nA * 6, Math.hypot(px, pz));
    field *= 1 - precinct;
    field *= smoothstep(-122, -112, z + (nA - 0.5) * 14) + smoothstep(45, 60, Math.abs(x)) * (1 - smoothstep(-122, -112, z));
    const dpath = distToPath(x, z);
    const pathEdge = smoothstep(PATH_HALF + 0.35, PATH_HALF + 1.6 + fbm(x * 0.4, z * 0.4, 2) * 0.8, dpath);
    const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z);
    const plazaClear = smoothstep(PLAZA.paveR + 1.5, PLAZA.paveR + 7, dp);
    const fieldRaw = field;
    field *= pathEdge * plazaClear;
    // wild silver grass (억새) / meadow on the slopes around the field, patchy, never on bare rock
    let meadow = (1 - smoothstep(0.25, 0.6, fieldRaw)) * (1 - smoothstep(2.6, 4.4, hs)) * (0.45 + 0.55 * smoothstep(0.3, 0.5, fbm(x * 0.045 + 9.0, z * 0.045, 3) * 0.7 + nB * 0.5));
    meadow *= (1 - precinct * 0.85) * pathEdge * plazaClear;
    meadow *= 1 - smoothstep(285, 315, Math.max(Math.abs(x), Math.abs(z)));
    meadow = 0; // r4: no pale silver-grass band; the crop itself runs on up the slopes into the haze
    // woods: pine/oak groves cloaking the hills (clumpy, thinning on cliffs, never in the crops or the precinct)
    const hill = smoothstep(6, 20, h0);
    let forest = smoothstep(0.45, 0.66, fbm(x * 0.017 + 2.0, z * 0.017 - 7.0, 4) * 0.75 + hill * 0.42 + (nA - 0.5) * 0.12);
    forest *= (1 - smoothstep(4.5, 7.5, hs)) * (1 - smoothstep(0.05, 0.45, field)) * (1 - precinct) * pathEdge;
    forest *= 1 - (1 - smoothstep(16, 40, Math.hypot(x - SPAWN.x, z - SPAWN.z)));
    // clearings around the secondary structures (gates on the path, hillside 정자, hamlet)
    const J = SITES.jeongja, Vl = SITES.village;
    const clrJ = 1 - smoothstep(J.r - 1, J.r + 5, Math.hypot(x - J.x, z - J.z));
    const clrV = 1 - smoothstep(Vl.r - 6, Vl.r + 8, Math.hypot(x - Vl.x, z - Vl.z));
    const clrG = (1 - smoothstep(4, 9, Math.abs(z - SITES.hongsal.z))) * (1 - smoothstep(4, 7, Math.abs(x - pathX(SITES.hongsal.z))))
      + (1 - smoothstep(4, 9, Math.abs(z - SITES.iljumun.z))) * (1 - smoothstep(5, 8, Math.abs(x - pathX(SITES.iljumun.z))));
    let clrC = 0;
    clrC = templeClear(x, z);
    for (const S of [SITES.hallB]) {
      const r = compoundRect(S);
      const d = Math.hypot(Math.max(Math.abs(x - r.x) - r.hx, 0), Math.max(Math.abs(z - r.z) - r.hz, 0));
      clrC = Math.max(clrC, 1 - smoothstep(2.5, 6 + nA * 3, d));
    }
    const clr = Math.min(1, Math.max(clrJ, clrV, clrG, clrC));
    forest *= 1 - clr;
    meadow *= 1 - 0.7 * forest;
    meadow *= 1 - 0.6 * clrJ - 0.5 * clrV;
    field *= 1 - clr;
    forestA[j * MS + i] = Math.round(Math.max(0, Math.min(1, forest)) * 255);
    const pathM = 1 - smoothstep(PATH_HALF - 0.2, PATH_HALF + 1.2, dpath); // dirt band
    const plazaM = 1 - smoothstep(PLAZA.paveR - 0.3, PLAZA.paveR + 0.3, dp);
    const k = (j * MS + i) * 4;
    mask[k] = Math.round(Math.max(0, Math.min(1, field)) * 255);
    mask[k + 1] = Math.round(pathM * 255);
    mask[k + 2] = Math.round(plazaM * 255);
    mask[k + 3] = Math.round(Math.max(0, Math.min(1, meadow)) * 255);
  }
  const maskTex = new THREE.DataTexture(mask, MS, MS, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
  maskTex.needsUpdate = true;
  const maskAt = (x, z) => {
    const i = Math.min(MS - 1, Math.max(0, Math.floor(((x + half) / TERRAIN_SIZE) * MS)));
    const j = Math.min(MS - 1, Math.max(0, Math.floor(((z + half) / TERRAIN_SIZE) * MS)));
    return mask[(j * MS + i) * 4] / 255;
  };
  const forestTex = new THREE.DataTexture(forestA, MS, MS, THREE.RedFormat, THREE.UnsignedByteType);
  forestTex.minFilter = forestTex.magFilter = THREE.LinearFilter;
  forestTex.needsUpdate = true;
  const forestAt = (x, z) => {
    const i = Math.min(MS - 1, Math.max(0, Math.floor(((x + half) / TERRAIN_SIZE) * MS)));
    const j = Math.min(MS - 1, Math.max(0, Math.floor(((z + half) / TERRAIN_SIZE) * MS)));
    return forestA[j * MS + i] / 255;
  };
  const meadowAt = (x, z) => {
    const i = Math.min(MS - 1, Math.max(0, Math.floor(((x + half) / TERRAIN_SIZE) * MS)));
    const j = Math.min(MS - 1, Math.max(0, Math.floor(((z + half) / TERRAIN_SIZE) * MS)));
    return mask[(j * MS + i) * 4 + 3] / 255;
  };

  // ---------- material: procedural ground (dry grass, dirt path, plaza flagstones, barley carpet with gust sheen)
  const shared = { uTime: { value: 0 }, uMask: { value: maskTex }, uForest: { value: forestTex }, uHalf: { value: half }, uSunCol: { value: new THREE.Color(1, 0.8, 0.55) }, uFocus: { value: new THREE.Vector3(0, -999, 0) } };
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
varying vec3 vWNrm;
uniform float uTime;
uniform sampler2D uMask;
uniform sampler2D uForest;
uniform float uHalf;
uniform vec3 uSunCol;
uniform vec3 uFocus;
vec3 gCarpetGlow = vec3(0.0);
${GLSL_ATMOS}
vec3 groundColor(vec3 wp, vec3 wn){
  vec2 p = wp.xz;
  vec4 m = texture2D(uMask, (p + uHalf) / (2.0 * uHalf));
  float n1 = wNoise(p * 0.08), n2 = wNoise(p * 0.55 + 3.0), n3 = wNoise(p * 2.9 + 1.0);
  float dC = distance(cameraPosition.xz, p);
  // dry hill grass / scrub
  vec3 grass = mix(${glslVec3(lin(0x5a5432))}, ${glslVec3(lin(0x7d6c3c))}, n1);
  grass = mix(grass, ${glslVec3(lin(0x434a2c))}, smoothstep(0.55, 0.8, n2) * 0.7);
  grass *= 0.8 + 0.35 * n3;
  // granite on steep slopes and high ground
  float slope = 1.0 - wn.y;
  vec3 rock = mix(${glslVec3(lin(PAL.graniteDark))}, ${glslVec3(lin(PAL.granite))}, n2 * 0.8 + n3 * 0.2);
  vec3 col = mix(grass, rock, smoothstep(0.18, 0.38, slope + (n1 - 0.5) * 0.2));
  // dirt path band
  vec3 dirt = mix(${glslVec3(lin(0x4f4130))}, ${glslVec3(lin(0x7a6548))}, n2 * 0.7 + n3 * 0.3);
  col = mix(col, dirt, m.g);
  // barley carpet: dark straw under the near stalks, matching the field's colour further out
  float g = windGust(p, uTime);
  vec3 farB = mix(${glslVec3(lin(PAL.barleyShadow))}, ${glslVec3(lin(PAL.barleyRipe))}, 0.6 + 0.25 * n1 + 0.15 * n2) * (0.72 + 0.75 * g);
  vec3 nearB = mix(${glslVec3(lin(0x2c2617))}, ${glslVec3(lin(0x4a3d22))}, n2 * 0.6 + n3 * 0.4);
  farB *= fieldPatch(p);
  vec3 carpet = mix(nearB, farB, smoothstep(10.0, 55.0, dC));
  // trampled straw under the hero: pale flattened stalks instead of a dark hole
  float dF = distance(p, uFocus.xz);
  // trampled straw bed under the hero: pale flattened stalks, lit (no dark hole)
  float trK = (1.0 - smoothstep(0.6, 2.8, dF)) * m.r;
  carpet = mix(carpet, ${glslVec3(lin(0x9a8250))} * (0.85 + 0.25 * n3) * (0.85 + 0.3 * smoothstep(0.3, 0.7, n2)), (1.0 - smoothstep(0.6, 2.8, dF)) * 0.75);
  carpet *= farFieldDim(wp, cameraPosition);
  col = mix(col, carpet, m.r);
  // silver-grass meadow: tawny with pale plume sheen further out
  vec3 meadowC = mix(${glslVec3(lin(0x3e3c22))}, ${glslVec3(lin(0x6a5e3a))}, 0.35 + 0.4 * n1 + 0.25 * n2) * (0.8 + 0.4 * g);
  meadowC = mix(meadowC, ${glslVec3(lin(0x6a3e26))}, smoothstep(0.6, 0.85, n2) * 0.5);
  col = mix(col, meadowC, m.a * (1.0 - m.r) * 0.85);
  // woods seen from afar: mottled canopy (dark pine greens, rusty/amber autumn oaks) over a dark floor
  float fo = texture2D(uForest, (p + uHalf) / (2.0 * uHalf)).r;
  if (fo > 0.003) {
    float cn = wNoise(p * 0.21) * 0.6 + wNoise(p * 0.6 + 7.0) * 0.4;
    float au = smoothstep(0.55, 0.75, wNoise(p * 0.035 + 11.0));
    vec3 canopy = mix(${glslVec3(lin(0x1c2416))}, ${glslVec3(lin(0x34402a))}, smoothstep(0.35, 0.75, cn));
    canopy = mix(canopy, mix(${glslVec3(lin(0x5a2a18))}, ${glslVec3(lin(0x8a6326))}, cn), au * 0.7);
    canopy *= 0.55 + 0.6 * smoothstep(0.25, 0.7, cn);
    float cover = smoothstep(0.0, 0.6, fo) * smoothstep(25.0, 90.0, dC);
    col = mix(col, mix(${glslVec3(lin(0x2a2618))}, canopy, cover), smoothstep(0.0, 0.35, fo));
  }
  col *= mix(0.62, 1.0, cloudShadow(p, uTime));
  // the lit/backlit barley canopy brightness the flat ground cannot get from its up-facing normal
  vec3 V = normalize(wp - cameraPosition);
  float front = max(-dot(V, SUN_DIR), 0.0);
  float back = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
  gCarpetGlow = m.r * smoothstep(12.0, 45.0, dC) * farB * uSunCol * (0.06 * front + 0.4 * back + 0.06);
  // bounce off the surrounding lit crop keeps the straw bed readable inside the hero's own shadow
  gCarpetGlow += trK * ${glslVec3(lin(0x9a8250))} * uSunCol * 0.1;
  // plaza flagstones (running bond granite slabs)
  if (m.b > 0.001) {
    vec2 q = p * vec2(0.85, 1.15);
    float row = floor(q.y);
    q.x += fract(row * 0.618) * 1.7;
    vec2 cell = floor(q); vec2 f = fract(q);
    float s = wHash12(cell + row * 7.1);
    float grout = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.05, f.y) * smoothstep(1.0, 0.95, f.y);
    vec3 slab = mix(${glslVec3(lin(0x6a665f))}, ${glslVec3(lin(0x9a958a))}, s) * (0.85 + 0.25 * n3);
    // worn edges: chipped, paler arrises and a dished, darker centre from centuries of feet
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    slab *= mix(1.12, 0.9, smoothstep(0.04, 0.3, edge));
    // a hairline crack across about half the slabs
    float ca = wHash12(cell + 3.7) * 6.2831;
    vec2 cd = vec2(cos(ca), sin(ca));
    float crk = abs(dot(f - 0.5 - (wHash12(cell + 9.1) - 0.5) * 0.4, vec2(-cd.y, cd.x)) + 0.03 * sin(dot(f, cd) * 23.0));
    slab *= 1.0 - 0.55 * (1.0 - smoothstep(0.004, 0.016, crk)) * step(0.5, wHash12(cell + 1.3));
    // joints: pale ash, with embers smouldering in some of them
    float joint = 1.0 - grout;
    vec3 ash = mix(${glslVec3(lin(0x3a3632))}, ${glslVec3(lin(0x8a8580))}, smoothstep(0.3, 0.8, n3));
    slab = mix(slab, ash, joint);
    float emb = joint * smoothstep(0.86, 0.96, fract(wHash12(floor(p * 1.3)) + n1 * 0.25)) * (0.55 + 0.45 * sin(uTime * 2.3 + wHash12(floor(p * 3.1)) * 30.0));
    gCarpetGlow += m.b * emb * vec3(1.6, 0.42, 0.08) * 0.8;
    // the eclipse corona and the braziers keep the worn stone readable (no black void under the boss)
    gCarpetGlow += m.b * slab * vec3(0.55, 0.36, 0.22) * 0.16;
    // weathering: moss/dirt at the rim
    slab = mix(slab, dirt * 0.8, smoothstep(0.5, 1.0, n1) * 0.35);
    col = mix(col, slab, m.b);
    // warm pools of brazier light on the rim paving
    for (int i = 0; i < 4; i++) {
      float a = radians(i == 0 ? 62.0 : i == 1 ? -62.0 : i == 2 ? 118.0 : -118.0);
      vec2 bp = vec2(${PLAZA.x.toFixed(2)}, ${PLAZA.z.toFixed(2)}) + vec2(sin(a), cos(a)) * ${(PLAZA.r + 0.6).toFixed(2)};
      float bd = length(p - bp);
      gCarpetGlow += m.b * slab * vec3(1.0, 0.5, 0.2) * pow(max(1.0 - bd / 7.0, 0.0), 2.0) * 1.4;
    }
  }
  return col;
}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= groundColor(vWPos, normalize(vWNrm));\ntotalEmissiveRadiance += gCarpetGlow;');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);

  return {
    mesh, heightAt, terrainHeight, maskAt, meadowAt, forestAt, forestTex, heightTex, maskTex, cells, half, step, N,
    plazaH: PLAZA_H, terraceTop,
    setSunColor(c) { shared.uSunCol.value.copy(c); },
    update(t, focus) { shared.uTime.value = t; if (focus) shared.uFocus.value.copy(focus); },
  };
}
