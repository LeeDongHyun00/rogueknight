// Rolling heightfield with a flat-ish main valley. heightAt() reproduces the mesh's own triangle
// interpolation, so it matches the rendered surface exactly. Also builds the GPU height texture
// (exact same interpolation in the barley vertex shader) and the field mask (barley / path / plaza).
import * as THREE from 'three';
import { TERRAIN_SIZE, PLAZA, TERRACE, STEPS, PATH_Z0, PATH_Z1, PATH_HALF, pathX, PAL, lin, glslVec3 } from './config.js';
import { fbm, ridged, smoothstep, lerp } from './noise.js';
import { GLSL_ATMOS } from './atmosphere.js';

const PLAZA_H = 0.35;

function distToPath(x, z) {
  if (z > PATH_Z0) return Math.hypot(x - pathX(PATH_Z0), z - PATH_Z0);
  if (z < PATH_Z1) return Math.hypot(x - pathX(PATH_Z1), z - PATH_Z1);
  return Math.abs(x - pathX(z));
}

function rawHeight(x, z) {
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
    if (x >= TERRACE.x0 && x <= TERRACE.x1 && z >= TERRACE.z0 && z <= TERRACE.z1) h = Math.max(h, terraceTop);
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
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = -half + ((i + 0.5) / MS) * TERRAIN_SIZE, z = -half + ((j + 0.5) / MS) * TERRAIN_SIZE;
    const side = Math.abs(x - pathX(Math.max(Math.min(z, PATH_Z0), PATH_Z1)) * 0.6);
    let field = 1 - smoothstep(70, 125, side + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 40);
    field *= smoothstep(-58, -40, z + (fbm(x * 0.05, 3.0, 2) - 0.5) * 10) * (1 - smoothstep(150, 200, z));
    const dpath = distToPath(x, z);
    const pathEdge = smoothstep(PATH_HALF + 0.35, PATH_HALF + 1.6 + fbm(x * 0.4, z * 0.4, 2) * 0.8, dpath);
    field *= pathEdge;
    const dp = Math.hypot(x - PLAZA.x, z - PLAZA.z);
    field *= smoothstep(PLAZA.paveR + 1.5, PLAZA.paveR + 7, dp);
    // thin out on slopes
    const hs = Math.abs(terrainHeight(x + 2, z) - terrainHeight(x - 2, z)) + Math.abs(terrainHeight(x, z + 2) - terrainHeight(x, z - 2));
    field *= 1 - smoothstep(1.0, 2.6, hs);
    const pathM = 1 - smoothstep(PATH_HALF - 0.2, PATH_HALF + 1.2, dpath); // dirt band
    const plazaM = 1 - smoothstep(PLAZA.paveR - 0.3, PLAZA.paveR + 0.3, dp);
    const k = (j * MS + i) * 4;
    mask[k] = Math.round(Math.max(0, Math.min(1, field)) * 255);
    mask[k + 1] = Math.round(pathM * 255);
    mask[k + 2] = Math.round(plazaM * 255);
    mask[k + 3] = 255;
  }
  const maskTex = new THREE.DataTexture(mask, MS, MS, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
  maskTex.needsUpdate = true;
  const maskAt = (x, z) => {
    const i = Math.min(MS - 1, Math.max(0, Math.floor(((x + half) / TERRAIN_SIZE) * MS)));
    const j = Math.min(MS - 1, Math.max(0, Math.floor(((z + half) / TERRAIN_SIZE) * MS)));
    return mask[(j * MS + i) * 4] / 255;
  };

  // ---------- material: procedural ground (dry grass, dirt path, plaza flagstones, barley carpet with gust sheen)
  const shared = { uTime: { value: 0 }, uMask: { value: maskTex }, uHalf: { value: half }, uSunCol: { value: new THREE.Color(1, 0.8, 0.55) } };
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
uniform float uHalf;
uniform vec3 uSunCol;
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
  vec3 farB = mix(${glslVec3(lin(PAL.barleyShadow))}, ${glslVec3(lin(PAL.barleyRipe))}, 0.45 + 0.35 * n1 + 0.2 * n2) * (0.72 + 0.75 * g);
  vec3 nearB = mix(${glslVec3(lin(0x2c2617))}, ${glslVec3(lin(0x4a3d22))}, n2 * 0.6 + n3 * 0.4);
  vec3 carpet = mix(nearB, farB, smoothstep(10.0, 55.0, dC));
  col = mix(col, carpet, m.r);
  col *= mix(0.62, 1.0, cloudShadow(p, uTime));
  // the lit/backlit barley canopy brightness the flat ground cannot get from its up-facing normal
  vec3 V = normalize(wp - cameraPosition);
  float front = max(-dot(V, SUN_DIR), 0.0);
  float back = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
  gCarpetGlow = m.r * smoothstep(12.0, 45.0, dC) * farB * uSunCol * (0.32 * front + 0.4 * back + 0.05);
  // plaza flagstones (running bond granite slabs)
  if (m.b > 0.001) {
    vec2 q = p * vec2(0.85, 1.15);
    float row = floor(q.y);
    q.x += fract(row * 0.618) * 1.7;
    vec2 cell = floor(q); vec2 f = fract(q);
    float s = wHash12(cell + row * 7.1);
    float grout = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.05, f.y) * smoothstep(1.0, 0.95, f.y);
    vec3 slab = mix(${glslVec3(lin(0x5e5b56))}, ${glslVec3(lin(0x8a867d))}, s) * (0.85 + 0.25 * n3);
    slab = mix(${glslVec3(lin(0x2a2826))}, slab, grout);
    // weathering: moss/dirt at the rim
    slab = mix(slab, dirt * 0.8, smoothstep(0.5, 1.0, n1) * 0.35);
    col = mix(col, slab, m.b);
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
    mesh, heightAt, terrainHeight, maskAt, heightTex, maskTex, cells, half, step, N,
    plazaH: PLAZA_H, terraceTop,
    setSunColor(c) { shared.uSunCol.value.copy(c); },
    update(t) { shared.uTime.value = t; },
  };
}
