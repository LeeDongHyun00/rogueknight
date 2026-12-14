// GPU barley field: three instanced layers (near crossed cards / mid crossed cards / far billboards) that
// wrap toroidally around a centre placed ahead of the camera, so there is no CPU chunk work and only one
// draw call per layer. Heights come from the exact terrain height texture; density from the field mask
// and a per-layer distance fade (rank-based thinning). Wind: travelling gust field (shared with the
// ground carpet so far waves match) + per-stalk flutter + bending away from the player/enemies.
import * as THREE from 'three';
import { PAL } from './config.js';
import { GLSL_ATMOS } from './atmosphere.js';

// ---------------------------------------------------------------- texture (2 variants, 512x1024 each)
function makeBarleyTexture(rand) {
  const W = 512, H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W * 2; cv.height = H;
  const g = cv.getContext('2d');
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const mixc = (a, b, t) => {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
  };
  for (let v = 0; v < 2; v++) {
    const ox = v * W;
    // leaves: long narrow blades, dry green-ochre, lower part of the card
    for (let k = 0; k < 4; k++) {
      const x0 = ox + W * (0.12 + 0.76 * rand());
      const len = H * (0.22 + 0.22 * rand());
      const dir = (rand() - 0.5) * 2;
      const w0 = 7 + rand() * 6;
      g.beginPath();
      const tipX = x0 + dir * W * 0.32, tipY = H - len;
      const cx = x0 + dir * W * 0.05, cy = H - len * 0.7;
      g.moveTo(x0 - w0 / 2, H);
      g.quadraticCurveTo(cx - w0 * 0.4, cy, tipX, tipY + len * 0.15 * Math.abs(dir));
      g.quadraticCurveTo(cx + w0 * 0.4, cy, x0 + w0 / 2, H);
      g.closePath();
      const grd = g.createLinearGradient(0, H, 0, tipY);
      grd.addColorStop(0, hex(0x323b22)); grd.addColorStop(0.6, mixc(0x4d5530, 0x7a6834, rand())); grd.addColorStop(1, hex(0x96803f));
      g.fillStyle = grd; g.fill();
    }
    // stalks with heads and long awns
    const nS = 5;
    for (let s = 0; s < nS; s++) {
      const x0 = ox + W * (0.1 + (0.8 * (s + 0.2 + 0.6 * rand())) / nS);
      const headLen = 115 + rand() * 30;
      const tilt = (rand() - 0.5) * 0.7 + (x0 - ox - W / 2) / W * 0.5; // radians from vertical
      const topY = H * (0.17 + rand() * 0.16);
      const hx = x0 + Math.sin(tilt) * (H - topY) * 0.25;
      // stem (green at the base -> ochre)
      const sg = g.createLinearGradient(0, H, 0, topY);
      sg.addColorStop(0, hex(0x3a4226)); sg.addColorStop(0.5, hex(0x6f6232)); sg.addColorStop(1, hex(0xa88a44));
      g.strokeStyle = sg; g.lineWidth = 4.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, H); g.quadraticCurveTo(x0, topY + (H - topY) * 0.4, hx, topY + headLen * Math.cos(tilt) * 0.95); g.stroke();
      // head: two rows of kernels along the spike, from base (b) toward tip
      const dx = Math.sin(tilt), dy = -Math.cos(tilt);
      const bx = hx, by = topY + headLen * Math.cos(tilt) * 0.95;
      const nk = 9;
      const awnLen = 150 + rand() * 60;
      // awns first (behind kernels)
      g.lineCap = 'round';
      for (let i = 0; i < nk; i++) {
        const t = (i + 0.5) / nk;
        for (const sd of [-1, 1]) {
          const px = bx + dx * headLen * t + -dy * sd * 5, py = by + dy * headLen * t + dx * sd * 5;
          const spread = sd * (0.10 + 0.12 * (1 - t)) + (rand() - 0.5) * 0.08;
          const ax = Math.sin(tilt + spread), ay = -Math.cos(tilt + spread);
          const L = awnLen * (0.75 + 0.35 * t);
          g.strokeStyle = mixc(0xd9bd72, 0xf6e3a6, rand()); g.globalAlpha = 0.95; g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + ax * L * 0.5, py + ay * L * 0.5, px + ax * L + sd * 6, py + ay * L); g.stroke();
        }
      }
      g.globalAlpha = 1;
      for (let i = 0; i < nk; i++) {
        const t = i / nk;
        for (const sd of [-1, 1]) {
          const px = bx + dx * headLen * (t + 0.04 * (sd + 1)) + -dy * sd * 6, py = by + dy * headLen * (t + 0.04 * (sd + 1)) + dx * sd * 6;
          const r = 1 - t * 0.35;
          g.save(); g.translate(px, py); g.rotate(tilt + sd * 0.25);
          g.fillStyle = mixc(0xc89a40, 0xecc66c, rand());
          g.beginPath(); g.ellipse(0, 0, 8.5 * r, 13.5 * r, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = 'rgba(255,236,170,0.55)';
          g.beginPath(); g.ellipse(-sd * 1.5, -2, 2.2 * r, 6 * r, 0, 0, Math.PI * 2); g.fill();
          g.restore();
        }
      }
    }
  }
  // Pull pixels, flip vertically (v=0 at the bottom), fill transparent texels with straw colour (no dark mip fringes).
  const src = g.getImageData(0, 0, W * 2, H).data;
  const out = new Uint8Array(W * 2 * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = H - 1 - y;
    for (let x = 0; x < W * 2; x++) {
      const si = (sy * W * 2 + x) * 4, di = (y * W * 2 + x) * 4;
      const a = src[si + 3];
      if (a < 8) { out[di] = 150; out[di + 1] = 122; out[di + 2] = 60; out[di + 3] = 0; }
      else { out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = a; }
    }
  }
  const tex = new THREE.DataTexture(out, W * 2, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- card geometry
function makeCards(segYs, crossed, width) {
  const pos = [], uv = [], nrm = [], idx = [];
  const cards = crossed ? [[1, 0], [0, 1]] : [[1, 0]];
  for (const [ax, az] of cards) {
    const base = pos.length / 3;
    for (const y of segYs) for (const s of [-0.5, 0.5]) {
      pos.push(ax * s * width, y, az * s * width);
      uv.push(s + 0.5, y);
      nrm.push(az, 0, -ax);
    }
    for (let i = 0; i < segYs.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  return geo;
}

const VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uCenter;
uniform float uSize;
uniform vec4 uFade;
uniform sampler2D uHeight;
uniform sampler2D uMask;
uniform float uHalf;
uniform float uCells;
uniform float uStep;
uniform vec4 uPush[4];
uniform float uHeightScale;
uniform float uWidthScale;
uniform float uBillboard;
attribute vec4 aInst;
varying float vH;
varying float vGust;
varying vec3 vTint;
varying vec3 vBWPos;
varying float vCloud;
${GLSL_ATMOS}
float terrainH(vec2 p){
  vec2 f = clamp((p + uHalf) / uStep, vec2(0.0), vec2(uCells - 0.001));
  ivec2 c = ivec2(floor(f)); vec2 w = f - vec2(c);
  float a = texelFetch(uHeight, c, 0).r;
  float b = texelFetch(uHeight, c + ivec2(0, 1), 0).r;
  float cc = texelFetch(uHeight, c + ivec2(1, 1), 0).r;
  float d = texelFetch(uHeight, c + ivec2(1, 0), 0).r;
  if (w.x + w.y <= 1.0) return a + (d - a) * w.x + (b - a) * w.y;
  return cc + (b - cc) * (1.0 - w.x) + (d - cc) * (1.0 - w.y);
}
`;

const VERT_MAIN = /* glsl */ `
vec2 rel = mod(aInst.xy - uCenter + 0.5 * uSize, uSize) - 0.5 * uSize;
vec2 wxz = uCenter + rel;
float seed = aInst.w;
float rank = aInst.z;
float dC = distance(wxz, cameraPosition.xz);
float dens = smoothstep(uFade.x, uFade.y, dC) * (1.0 - smoothstep(uFade.z, uFade.w, dC));
float fm = textureLod(uMask, (wxz + uHalf) / (2.0 * uHalf), 0.0).r;
float keep = smoothstep(rank, rank + 0.12, dens * fm * 1.12);
float hs = (0.8 + 0.42 * fract(seed * 7.31)) * uHeightScale * mix(0.72, 1.0, fm) * mix(0.55, 1.0, keep);
float Ht = 1.08 * hs * step(0.001, keep);
float rot = seed * 6.2831853;
float cr = cos(rot), sr = sin(rot);
float wsc = uWidthScale * (0.85 + 0.3 * fract(seed * 3.71)) * step(0.001, keep);
vec2 lp; vec3 cn;
vec2 toC = normalize(cameraPosition.xz - wxz + 1e-4);
if (uBillboard > 0.5) {
  vec2 sideV = vec2(-toC.y, toC.x);
  lp = sideV * position.x * wsc;
  cn = vec3(toC.x, 0.0, toC.y);
} else {
  lp = mat2(cr, -sr, sr, cr) * position.xz * wsc;
  vec2 n2 = mat2(cr, -sr, sr, cr) * normal.xz;
  n2 *= sign(dot(n2, toC) + 1e-4); // face the viewer (two-sided cards, no flipped lighting)
  cn = vec3(n2.x, 0.0, n2.y);
}
float hN = position.y;
float gust = windGust(wxz, uTime);
float ph = seed * 41.0 + uv.x * 7.0;
vec2 flutter = vec2(sin(uTime * 2.9 + ph), cos(uTime * 2.3 + ph * 1.37)) * (0.03 + 0.05 * gust);
vec2 bend = WIND_DIR * (0.05 + 0.4 * gust + 0.03 * sin(uTime * 0.8 + seed * 13.0)) + flutter;
for (int i = 0; i < 4; i++) {
  vec4 P = uPush[i];
  if (P.w > 0.0) {
    vec2 d = wxz + lp * hN - P.xz;
    float r = length(d);
    float k = 1.0 - smoothstep(P.w * 0.25, P.w, r);
    bend += (d / max(r, 0.05)) * k * 1.6;
  }
}
float bl = length(bend);
if (bl > 0.92) { bend *= 0.92 / bl; bl = 0.92; }
float curve = hN * hN * (0.6 + 0.4 * hN);
vec3 bTransformed = vec3(wxz.x + lp.x + bend.x * curve * Ht, terrainH(wxz) + hN * Ht * (1.0 - 0.5 * bl * bl * hN), wxz.y + lp.y + bend.y * curve * Ht);
vec3 objectNormal = normalize(mix(cn, vec3(0.0, 1.0, 0.0), 0.5) + vec3(bend.x, 0.0, bend.y) * 0.7 * hN);
float tv = fract(seed * 13.37);
vTint = mix(vec3(1.0), vec3(0.78, 0.92, 0.62), smoothstep(0.75, 1.0, tv)) * (0.82 + 0.3 * fract(seed * 5.13));
vTint *= mix(vec3(1.0), vec3(1.08, 1.0, 0.86), step(tv, 0.18)); // a few warmer, riper clumps
vH = hN;
vGust = gust;
vBWPos = bTransformed;
vCloud = cloudShadow(wxz, uTime);
#ifdef USE_MAP
vMapUv.x = vMapUv.x * 0.5 + step(0.5, fract(seed * 2.71)) * 0.5;
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uSunColor;
varying float vH;
varying float vGust;
varying vec3 vTint;
varying vec3 vBWPos;
varying float vCloud;
`;

export function createBarley(ctx, terrain) {
  const { scene, quality, rand, camera } = ctx;
  const dens = Math.max(0.05, quality.grassDensity ?? 1);
  const tex = makeBarleyTexture(rand.fork ? rand.fork(7) : rand);
  const texSize = new THREE.Vector2(tex.image.width, tex.image.height);

  const push = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0));
  const shared = {
    uTime: { value: 0 },
    uHeight: { value: terrain.heightTex },
    uMask: { value: terrain.maskTex },
    uHalf: { value: terrain.half },
    uCells: { value: terrain.cells },
    uStep: { value: terrain.step },
    uPush: { value: push },
    uSunColor: { value: new THREE.Color(1, 0.8, 0.55) },
  };

  const widthComp = Math.pow(1 / dens, 0.3);
  const hi = quality.tier === 'high';
  const layers = hi ? [
    { name: 'near', size: 36, perM2: 22, segs: [0, 0.3, 0.55, 0.78, 1], crossed: true, width: 0.55, fade: [-2, -1, 11, 19], ahead: 11, hScale: 1.0, mipBoost: 0.4, aoMin: 0.28 },
    { name: 'mid', size: 124, perM2: 2.4, segs: [0, 0.55, 1], crossed: true, width: 0.85, fade: [9, 17, 52, 80], ahead: 50, hScale: 1.0, mipBoost: 1.0, aoMin: 0.55 },
    { name: 'far', size: 330, perM2: 0.3, segs: [0, 0.6, 1], crossed: false, width: 1.6, fade: [48, 74, 150, 205], ahead: 150, hScale: 1.0, billboard: true, mipBoost: 1.4, aoMin: 0.75 },
  ] : [
    // mobile tiers: smaller near ring with fewer segments; mid/far thinned harder (they are cheap to lose)
    { name: 'near', size: 30, perM2: 19, segs: [0, 0.4, 0.75, 1], crossed: true, width: 0.55, fade: [-2, -1, 9, 15], ahead: 9, hScale: 1.0, mipBoost: 0.4, aoMin: 0.28 },
    { name: 'mid', size: 120, perM2: 1.5, segs: [0, 0.55, 1], crossed: true, width: 0.95, fade: [7, 13, 50, 76], ahead: 48, hScale: 1.0, mipBoost: 1.0, aoMin: 0.55 },
    { name: 'far', size: 320, perM2: 0.2, segs: [0, 0.6, 1], crossed: false, width: 1.9, fade: [46, 72, 150, 205], ahead: 150, hScale: 1.0, billboard: true, mipBoost: 1.4, aoMin: 0.75 },
  ];
  const meshes = [];
  for (const L of layers) {
    const count = Math.max(64, Math.round(L.size * L.size * L.perM2 * dens));
    const geo = makeCards(L.segs, L.crossed, L.width);
    const inst = new Float32Array(count * 4);
    const n = Math.ceil(Math.sqrt(count));
    const cell = L.size / n;
    for (let i = 0; i < count; i++) {
      const gx = i % n, gz = Math.floor(i / n);
      inst[i * 4] = (gx + rand()) * cell;
      inst[i * 4 + 1] = (gz + rand()) * cell;
      inst[i * 4 + 2] = rand();
      inst[i * 4 + 3] = rand();
    }
    geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
    geo.instanceCount = count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

    const u = {
      uCenter: { value: new THREE.Vector2() },
      uSize: { value: L.size },
      uFade: { value: new THREE.Vector4(...L.fade) },
      uHeightScale: { value: L.hScale },
      uWidthScale: { value: widthComp },
      uBillboard: { value: L.billboard ? 1 : 0 },
      uMipBoost: { value: L.mipBoost },
      uAOMin: { value: L.aoMin },
    };
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, alphaTest: 0.5 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, u);
      sh.uniforms.uTexSize = { value: texSize };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <beginnormal_vertex>', VERT_MAIN)
        .replace('#include <begin_vertex>', 'vec3 transformed = bTransformed;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uTexSize;\nuniform float uMipBoost;\nuniform float uAOMin;\n' + FRAG_PARS + GLSL_ATMOS)
        .replace('#include <alphatest_fragment>', `
  diffuseColor.rgb *= vTint;
  diffuseColor.rgb *= mix(uAOMin, 1.0, smoothstep(0.0, 0.8, vH));
  diffuseColor.rgb *= 0.82 + 0.85 * vGust * smoothstep(0.3, 1.0, vH);
  diffuseColor.rgb *= mix(0.6, 1.0, vCloud);
  {
    vec2 tdx = dFdx(vMapUv * uTexSize), tdy = dFdy(vMapUv * uTexSize);
    float mip = 0.5 * log2(max(dot(tdx, tdx), dot(tdy, tdy)));
    diffuseColor.a *= 1.0 + max(mip, 0.0) * uMipBoost;
  }
  if (diffuseColor.a < 0.5) discard;`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', `
  {
    vec3 V = normalize(vBWPos - cameraPosition);
    float fs = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
    float tip = smoothstep(0.35, 1.0, vH);
    outgoingLight += uSunColor * diffuseColor.rgb * (fs * 1.1 + 0.05) * tip * (0.6 + 0.8 * vGust) * mix(0.3, 1.0, vCloud);
  }
  #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'barley-v1';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'barley_' + L.name;
    const only = ctx.params && ctx.params.get('barley');
    if (only && only !== L.name) mesh.visible = false;
    scene.add(mesh);
    meshes.push({ mesh, L, u, count });
  }

  const fwd = new THREE.Vector3();
  let extra = [];
  return {
    meshes,
    setSunColor(c) { shared.uSunColor.value.copy(c); },
    setInteraction(list) { extra = list || []; },
    update(t, focus) {
      shared.uTime.value = t;
      fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      for (const { L, u } of meshes) u.uCenter.value.set(camera.position.x + fwd.x * L.ahead, camera.position.z + fwd.z * L.ahead);
      let k = 0;
      if (focus) push[k++].set(focus.x, focus.y, focus.z, 1.5);
      for (const p of extra) { if (k >= 4) break; if (p) push[k++].set(p.x, p.y, p.z, p.r || 1.3); }
      for (; k < 4; k++) push[k].w = 0;
    },
  };
}
