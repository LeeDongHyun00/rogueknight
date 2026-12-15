// Hill woods: thousands of camera-facing (Y-axis) tree impostors in one instanced draw — painted Korean red
// pines with layered umbrella crowns, autumn oaks/maples and dark evergreens — placed from the terrain's
// forest-density mask so the hills read as wooded in every direction, receding into the layered haze.
import * as THREE from 'three';
import { GLSL_ATMOS } from './atmosphere.js';
import { BOUNDS, SPAWN, SITES, pathX, PATH_Z0, PATH_Z1 } from './config.js';
import { inCompound } from './compound.js';
import { nearTemple } from './temple.js';
const pathXf = (z) => pathX(Math.max(Math.min(z, PATH_Z0), PATH_Z1));

const SLOTS = 9; // 256x512 each (8 = low shrub)
const SW = 256, SH = 512;

function paintAtlas(rand) {
  const cv = document.createElement('canvas');
  cv.width = SW * SLOTS; cv.height = SH;
  const g = cv.getContext('2d');
  const rgb = (r, gg, b) => `rgb(${Math.round(r)},${Math.round(gg)},${Math.round(b)})`;
  const lerpC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  const trunk = (ox, x0, topY, w0, lean, col) => {
    g.strokeStyle = col; g.lineCap = 'round';
    let x = x0, y = SH;
    const n = 10;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n;
      const nx = x0 + lean * t * t * 60 + Math.sin(t * 6 + x0) * 8 * t, ny = SH - (SH - topY) * t;
      g.lineWidth = w0 * (1 - 0.7 * t);
      g.beginPath(); g.moveTo(ox + x, y); g.lineTo(ox + nx, ny); g.stroke();
      x = nx; y = ny;
    }
    return [x, y];
  };
  // irregular, noisy-edged polygon (no round blobs): flat-bottomed, lumpy-topped
  const blob = (cx, cy, rx, ry, col, rough = 0.35, n = 22, flatBottom = 0.55) => {
    g.fillStyle = rgb(...col);
    g.beginPath();
    const ph = rand() * 6.28;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const nr = 1 + rough * (Math.sin(a * 3 + ph) * 0.35 + Math.sin(a * 7 + ph * 2) * 0.25 + (rand() - 0.5) * 0.8);
      let y = Math.sin(a) * ry * nr;
      if (y > 0) y *= flatBottom; // canvas y down: the underside stays flatter
      const x = cx + Math.cos(a) * rx * nr;
      if (k === 0) g.moveTo(x, cy + y); else g.lineTo(x, cy + y);
    }
    g.closePath(); g.fill();
  };
  // a needle pad: a flat, ragged tier (dark underside, lit upper needles, needle tufts breaking the edge)
  const pad = (cx, cy, rx, ry, dark, light, dens = 1) => {
    blob(cx, cy + ry * 0.15, rx * 0.8, ry * 0.55, dark, 0.45, 26, 0.45);
    const n = Math.round(rx * ry * 0.34 * dens);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = Math.pow(rand(), 0.7) * 1.05;
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r * 0.8;
      const top = 1 - (y - (cy - ry)) / (2 * ry);
      const c = lerpC(dark, light, Math.min(1, Math.max(0, top * 0.95 - 0.1 + (rand() - 0.5) * 0.45)));
      g.strokeStyle = rgb(...c);
      g.lineWidth = 1.3 + rand() * 1.5;
      // tufts splay sideways and up at the rim, so the tier edge is needle-ragged, not a smooth outline
      const edge = Math.min(1, r);
      const ang = -Math.PI / 2 + (rand() - 0.5) * 1.6 + Math.sign(Math.cos(a)) * edge * 0.9;
      const L = 5 + rand() * 9 + edge * 6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L); g.stroke();
    }
  };
  // broadleaf crown: an irregular rounded mass built from overlapping lobes (bigger, lit lobes on top, a
  // ragged rim and a flatter, shaded underside) with sky gaps, not stacked discs
  const leafy = (cx, cy, R, cols, nBlobs) => {
    const cl = [];
    const lobes = 3 + Math.floor(rand() * 3);
    for (let l = 0; l < lobes; l++) {
      const la = -Math.PI * (0.1 + 0.8 * (l + rand() * 0.6) / lobes);
      const lx = cx + Math.cos(la) * R * 0.55, ly = cy + Math.sin(la) * R * 0.45;
      const n = Math.max(3, Math.round(nBlobs / lobes + 1));
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * R * 0.38;
        cl.push([lx + Math.cos(a) * r, ly + Math.sin(a) * r * 0.75, R * (0.16 + rand() * 0.14)]);
      }
    }
    for (let i = 0; i < nBlobs; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      cl.push([cx + Math.cos(a) * r * R * 0.75, cy + Math.sin(a) * r * R * 0.42 + R * 0.08, R * (0.15 + rand() * 0.12)]);
    }
    cl.sort((a, b) => b[1] - a[1]);
    for (const [bx, by, br] of cl) blob(bx, by, br * 1.35, br * 0.85, cols[0], 0.5, 18, 0.6);
    for (const [bx, by, br] of cl) {
      for (let i = 0; i < br * br * 0.55; i++) {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
        const x = bx + Math.cos(a) * r * br * 1.25, y = by + Math.sin(a) * r * br * 0.75;
        const lit = Math.min(1, Math.max(0, 0.7 - (y - by) / br * 0.8 + (rand() - 0.5) * 0.5));
        const c = lit < 0.5 ? lerpC(cols[0], cols[1], lit * 2) : lerpC(cols[1], cols[2], (lit - 0.5) * 2);
        g.fillStyle = rgb(...c);
        g.fillRect(x, y, 2 + rand() * 3.5, 1.5 + rand() * 2.5);
      }
    }
    // punch a few sky holes through the crown
    g.save(); g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 5; i++) blob(cx + (rand() * 2 - 1) * R * 0.6, cy + (rand() - 0.5) * R * 0.8, R * (0.05 + rand() * 0.06), R * (0.03 + rand() * 0.04), [0, 0, 0], 0.5, 12, 1);
    g.restore();
  };

  const PINE_D = [34, 46, 28], PINE_L = [128, 146, 76];
  for (let s = 0; s < SLOTS; s++) {
    const ox = s * SW;
    g.save(); g.beginPath(); g.rect(ox + 2, 0, SW - 4, SH); g.clip();
    if (s < 4) {
      // Korean red pine: bare reddish trunk, irregular umbrella of tiered needle pads
      const lean = (rand() - 0.5) * 1.6;
      const topY = 60 + rand() * 60;
      const [tx, ty] = trunk(ox, 128 + (rand() - 0.5) * 30, topY, 16 + rand() * 6, lean, s % 2 ? '#7a3f2a' : '#8a4a30');
      const pads = [];
      const nP = 5 + Math.floor(rand() * 4);
      for (let i = 0; i < nP; i++) {
        const t = i / (nP - 1);
        const y = ty + 20 + t * (SH * (0.38 + rand() * 0.12)) * (0.4 + 0.6 * t);
        const side = i === 0 ? 0 : (rand() < 0.5 ? -1 : 1);
        const x = tx + side * (20 + rand() * 50) * (0.5 + t);
        const rx = (i === 0 ? 95 : 40 + rand() * 45) * (1 - 0.25 * t), ry = rx * (0.2 + rand() * 0.1); // flat tiers
        pads.push([Math.min(Math.max(x, rx * 0.6 + 4), SW - rx * 0.6 - 4), y, rx, ry]);
        // branch to the pad
        g.strokeStyle = '#4a2e22'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(ox + tx + (rand() - 0.5) * 6, y + 30); g.quadraticCurveTo(ox + (tx + pads[i][0]) / 2, y + 10, ox + pads[i][0], y + ry * 0.3); g.stroke();
      }
      pads.sort((a, b) => b[1] - a[1]);
      for (const [x, y, rx, ry] of pads) pad(ox + x, y, rx, ry, PINE_D, PINE_L);
    } else if (s < 6) {
      // autumn broadleaf: maple (crimson/orange) or oak/ginkgo (amber)
      const maple = s === 4;
      trunk(ox, 128, 260, 14, (rand() - 0.5) * 0.6, '#3a2c22');
      const cols = maple ? [[58, 18, 12], [124, 40, 22], [184, 88, 40]] : [[70, 48, 18], [140, 98, 32], [200, 156, 62]];
      leafy(ox + 128, 200, 112, cols, 11);
    } else if (s === 6) {
      // dark rounded evergreen oak
      trunk(ox, 128, 300, 12, (rand() - 0.5) * 0.5, '#33291f');
      leafy(ox + 128, 230, 108, [[18, 26, 14], [40, 56, 28], [78, 96, 46]], 12);
    } else if (s === 8) {
      // low shrub / bush clump (no trunk), olive with rusty autumn leaves
      leafy(ox + 128, 390, 118, [[30, 34, 18], [78, 74, 34], [150, 112, 52]], 14);
    } else {
      // young conical pine
      trunk(ox, 128, 70, 10, 0, '#6a3a28');
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        pad(ox + 128 + (rand() - 0.5) * 16, 110 + t * 300, 30 + t * 80, 22 + t * 14, PINE_D, PINE_L, 1.2);
      }
    }
    g.restore();
  }
  // flip to v-up, fill transparent texels with dark green (no bright mip fringes)
  const W = SW * SLOTS;
  const src = g.getImageData(0, 0, W, SH).data;
  const out = new Uint8Array(W * SH * 4);
  for (let y = 0; y < SH; y++) {
    const sy = SH - 1 - y;
    for (let x = 0; x < W; x++) {
      const si = (sy * W + x) * 4, di = (y * W + x) * 4;
      const a = src[si + 3];
      if (a < 8) { out[di] = 30; out[di + 1] = 38; out[di + 2] = 24; out[di + 3] = 0; } else { out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = a; }
    }
  }
  const tex = new THREE.DataTexture(out, W, SH, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */ `
attribute vec4 aOff;   // x, y, z, height
attribute vec4 aInfo;  // slot, width/height, tint, seed
uniform float uTime;
varying vec3 vTint;
varying vec2 vQ;
varying vec3 vWP;
${GLSL_ATMOS}
`;
const VERT_MAIN = /* glsl */ `
vec2 toC = normalize(cameraPosition.xz - aOff.xz + 1e-4);
vec3 right = vec3(-toC.y, 0.0, toC.x);
float Hh = aOff.w, Ww = aOff.w * aInfo.y;
// gentle wind: slow lean with the travelling gusts + a little out-of-phase rocking per tree
float gw = windGust(aOff.xz, uTime);
float sway = (sin(uTime * 0.7 + aInfo.w * 17.0) * 0.6 + gw * 0.9) * 0.014 * position.y * position.y * Hh * (0.6 + 0.4 * sign(dot(WIND_DIR, vec2(right.x, right.z))));
vec3 fwp = aOff.xyz + right * (position.x * Ww + sway) + vec3(0.0, position.y * Hh, 0.0);
vec3 objectNormal = normalize(vec3(toC.x, 0.0, toC.y) * 0.55 + right * position.x * 0.9 + vec3(0.0, 0.75, 0.0));
// per-tree tint: value + a warm/cool hue shift, so repeated sprites read as different trees
float hs = fract(aInfo.w * 7.31);
vTint = vec3(aInfo.z) * mix(vec3(0.9, 1.0, 1.08), vec3(1.1, 1.0, 0.84), hs);
vQ = position.xy;
vWP = fwp;
`;

export function createForest(ctx, { terrain, colliders, sunColor, extra = [] }) {
  const { scene, rand, quality } = ctx;
  const tex = paintAtlas(rand.fork ? rand.fork(23) : rand);
  const tier = quality.tier;
  const target = tier === 'high' ? 5200 : tier === 'med' ? 2600 : 1500;
  const { forestAt, maskAt, heightAt } = terrain;
  const offs = [], infos = [];
  const ratio = [0.62, 0.55, 0.66, 0.58, 0.9, 0.9, 0.82, 0.5, 1.0];
  let tries = 0;
  while (offs.length / 4 < target && tries < target * 14) {
    tries++;
    const x = (rand() - 0.5) * 630, z = (rand() - 0.5) * 630;
    const f = forestAt(x, z);
    if (f < 0.04 || rand() > f) continue;
    if (maskAt(x, z) > 0.2) continue;
    // impostor cards are not solid geometry: keep full trees outside the playable area
    if (x > BOUNDS.minX - 3 && x < BOUNDS.maxX + 3 && z > BOUNDS.minZ - 3 && z < BOUNDS.maxZ + 3) continue;
    // species: pines dominate, autumn broadleaves in patches, dark oaks in hollows
    const pick = rand();
    const autumn = Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 - 0.4) > 0.25;
    let slot;
    if (autumn && pick < 0.32) slot = pick < 0.14 ? 4 : 5;
    else if (pick < 0.68) slot = Math.floor(rand() * 4);
    else if (pick < 0.85) slot = 6;
    else slot = 7;
    const hgt = (slot < 4 ? 11 + rand() * 7 : slot === 7 ? 6 + rand() * 4 : 8 + rand() * 4) * (0.85 + f * 0.3);
    const y = heightAt(x, z) - 0.4;
    offs.push(x, y, z, hgt);
    infos.push(slot, ratio[slot] * (0.9 + rand() * 0.25), 0.85 + rand() * 0.45, rand());
  }
  // shrubs / small trees around structures and walls, plus scattered bushes along the field margins
  const bushes = [...extra];
  for (let i = 0, n = tier === 'high' ? 700 : tier === 'med' ? 350 : 200; i < n; i++) {
    const x = (rand() - 0.5) * 560, z = (rand() - 0.5) * 560;
    const fm = maskAt(x, z), fo = forestAt(x, z);
    if (fm > 0.55 || fm < 0.02 && fo < 0.05 && rand() < 0.7) continue;
    if (Math.abs(x - pathXf(z)) < 4 || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 8) continue;
    if (x > -33 && x < 33 && z > -113 && z < -37) continue; // walled precinct
    if (inCompound([SITES.hallB], x, z, 1.5) || nearTemple(x, z, 2.5)) continue;
    bushes.push({ x, z, h: 1.0 + rand() * 1.6, slot: 8 });
  }
  for (const b of bushes) {
    offs.push(b.x, heightAt(b.x, b.z) - 0.25, b.z, b.h);
    infos.push(b.slot, ratio[b.slot] * (b.slot === 8 ? 1.2 + rand() * 0.5 : 1.0), 0.75 + rand() * 0.35, rand());
  }
  const count = offs.length / 4;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(offs), 4));
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(infos), 4));
  geo.instanceCount = count;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  const uniforms = { uTime: { value: 0 }, uSunColor: { value: sunColor } };
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  // depth layering: nearer groves stay crisp and dark, each further band steps into the haze
  mat.defines = { FOG_EXTRA: '(smoothstep(110.0, 340.0, dist) * 0.22 - 0.12 * (1.0 - smoothstep(70.0, 190.0, dist)))' };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <beginnormal_vertex>', VERT_MAIN)
      .replace('#include <begin_vertex>', 'vec3 transformed = fwp;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
vMapUv = vec2(((fract(aInfo.w * 3.7) < 0.5 ? 1.0 - uv.x : uv.x) + aInfo.x) / ${SLOTS.toFixed(1)}, uv.y); // random mirror
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunColor;\nuniform float uTime;\nvarying vec3 vTint;\nvarying vec2 vQ;\nvarying vec3 vWP;\n' + GLSL_ATMOS)
      .replace('#include <alphatest_fragment>', `
  diffuseColor.rgb *= vTint;
  diffuseColor.rgb *= mix(0.65, 1.0, cloudShadow(vWP.xz, uTime));
  #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', `
  {
    vec3 V = normalize(vWP - cameraPosition);
    float fs = pow(max(dot(V, SUN_DIR), 0.0), 5.0);
    float rim = smoothstep(0.15, 0.5, abs(vQ.x)) + smoothstep(0.75, 1.0, vQ.y);
    outgoingLight += uSunColor * diffuseColor.rgb * fs * (0.4 + 1.2 * rim);
    float front = max(-dot(V, SUN_DIR), 0.0);
    outgoingLight += uSunColor * diffuseColor.rgb * front * front * 0.9 * smoothstep(0.2, 0.9, vQ.y);
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'forest-imp-v4';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'forest_impostors';
  scene.add(mesh);
  return { mesh, count, update(t) { uniforms.uTime.value = t; } };
}
