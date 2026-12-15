// GPU barley field: three instanced layers (near crossed cards / mid crossed cards / far billboards) that
// wrap toroidally around a centre placed ahead of the camera, so there is no CPU chunk work and only one
// draw call per layer. Heights come from the exact terrain height texture; density from the field mask
// and a per-layer distance fade (rank-based thinning). Wind: travelling gust field (shared with the
// ground carpet so far waves match) + per-stalk flutter + bending away from the player/enemies.
import * as THREE from 'three';
import { PAL, lin, glslVec3 } from './config.js';
import { GLSL_ATMOS } from './atmosphere.js';

// ---------------------------------------------------------------- texture (2 barley variants + 1 silver grass (억새), 512x1024 each)
function makeBarleyTexture(rand) {
  const W = 512, H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W * 3; cv.height = H;
  const g = cv.getContext('2d');
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const mixc = (a, b, t) => {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
  };
  for (let v = 0; v < 2; v++) {
    const ox = v * W;
    g.save(); g.beginPath(); g.rect(ox + 4, 0, W - 8, H); g.clip();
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
      sg.addColorStop(0, hex(0x3a4226)); sg.addColorStop(0.5, hex(0x6f6232)); sg.addColorStop(1, hex(0x987636));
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
          g.strokeStyle = mixc(0xc49a4c, 0xe6c274, rand()); g.globalAlpha = 0.95; g.lineWidth = 2.2;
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
          g.fillStyle = mixc(0xb07f34, 0xd8a84e, rand());
          g.beginPath(); g.ellipse(0, 0, 8.5 * r, 13.5 * r, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = 'rgba(255,230,160,0.4)';
          g.beginPath(); g.ellipse(-sd * 1.5, -2, 2.2 * r, 6 * r, 0, 0, Math.PI * 2); g.fill();
          g.restore();
        }
      }
    }
    g.restore();
  }
  // variant 3: wild silver grass (억새) — arching blades and drooping feathery plumes
  {
    const ox = 2 * W;
    g.save(); g.beginPath(); g.rect(ox + 4, 0, W - 8, H); g.clip();
    for (let k = 0; k < 11; k++) {
      const x0 = ox + W * (0.2 + 0.6 * rand());
      const len = H * (0.35 + 0.35 * rand());
      const dir = (rand() - 0.5) * 2.2;
      const w0 = 6 + rand() * 5;
      const tipX = x0 + dir * W * 0.42, tipY = H - len + len * 0.25 * Math.abs(dir);
      const cx = x0 + dir * W * 0.1, cy = H - len * 0.95;
      g.beginPath();
      g.moveTo(x0 - w0 / 2, H);
      g.quadraticCurveTo(cx - w0 * 0.4, cy, tipX, tipY);
      g.quadraticCurveTo(cx + w0 * 0.4, cy, x0 + w0 / 2, H);
      g.closePath();
      const grd = g.createLinearGradient(0, H, 0, H - len);
      grd.addColorStop(0, hex(0x3a3f24)); grd.addColorStop(0.55, mixc(0x6b6634, 0x8a6a3a, rand())); grd.addColorStop(1, mixc(0xa08850, 0xb07a52, rand()));
      g.fillStyle = grd; g.fill();
    }
    for (let s = 0; s < 4; s++) {
      const x0 = ox + W * (0.18 + 0.64 * (s + 0.5 * rand()) / 4);
      const topY = H * (0.04 + 0.14 * rand());
      const lean = (rand() - 0.5) * 0.5 + (x0 - ox - W / 2) / W * 0.6;
      const hx = x0 + Math.sin(lean) * (H - topY) * 0.3;
      g.strokeStyle = hex(0x8a7a4a); g.lineWidth = 3.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, H); g.quadraticCurveTo(x0, topY + (H - topY) * 0.45, hx, topY + 40); g.stroke();
      // plume: drooping rachis with dense silky hairs
      const droop = rand() < 0.5 ? -1 : 1;
      const plen = 190 + rand() * 70;
      let px = hx, py = topY + 40;
      for (let i = 0; i < 26; i++) {
        const t = i / 25;
        const ax = px + droop * (t * t) * 55 + Math.sin(lean) * t * 30, ay = py - t * plen * 0.62 + t * t * plen * 0.35;
        for (let j = 0; j < 9; j++) {
          const spread = (rand() - 0.5) * 1.3 + droop * 0.5 * t;
          const L = (36 + rand() * 46) * (1 - 0.45 * t);
          const ang = -Math.PI / 2 + spread + droop * 0.6 * t;
          const c = rand();
          g.strokeStyle = c < 0.55 ? mixc(0xe9e2d2, 0xfaf6ec, rand()) : c < 0.85 ? mixc(0xd8c4ae, 0xe6d0c0, rand()) : mixc(0xb89a7a, 0xc8ab8a, rand());
          g.lineWidth = 2.0 + rand() * 1.3;
          g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax + Math.cos(ang) * L * 0.5, ay + Math.sin(ang) * L * 0.5, ax + Math.cos(ang) * L + droop * 8, ay + Math.sin(ang) * L + L * 0.2); g.stroke();
        }
      }
    }
    g.restore();
  }
  // Pull pixels, flip vertically (v=0 at the bottom), fill transparent texels with straw colour (no dark mip fringes).
  const src = g.getImageData(0, 0, W * 3, H).data;
  const out = new Uint8Array(W * 3 * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = H - 1 - y;
    for (let x = 0; x < W * 3; x++) {
      const si = (sy * W * 3 + x) * 4, di = (y * W * 3 + x) * 4;
      const a = src[si + 3];
      if (a < 8) { out[di] = 150; out[di + 1] = 122; out[di + 2] = 60; out[di + 3] = 0; }
      else { out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = a; }
    }
  }
  // Mip chain built here with coverage-preserving alpha (Castano): every level keeps the same fraction of texels
  // above the 0.5 alpha-test cutoff as level 0, so distant stalks neither thin out nor stipple.
  const cover = (a) => { let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] >= 128) n++; return n / (a.length / 4); };
  const c0 = cover(out);
  const mips = [{ data: out, width: W * 3, height: H }];
  for (let w = W * 3, h = H; w > 1 || h > 1;) {
    const prev = mips[mips.length - 1];
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
    const d = new Uint8Array(nw * nh * 4);
    const hist = new Uint32Array(256);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const x0 = Math.min(prev.width - 1, x * 2), x1 = Math.min(prev.width - 1, x * 2 + 1);
      const y0 = Math.min(prev.height - 1, y * 2), y1 = Math.min(prev.height - 1, y * 2 + 1);
      const o = (y * nw + x) * 4;
      for (let c = 0; c < 4; c++) {
        d[o + c] = (prev.data[(y0 * prev.width + x0) * 4 + c] + prev.data[(y0 * prev.width + x1) * 4 + c] + prev.data[(y1 * prev.width + x0) * 4 + c] + prev.data[(y1 * prev.width + x1) * 4 + c] + 2) >> 2;
      }
      hist[d[o + 3]]++;
    }
    // alpha value t above which a fraction c0 of the texels lie; scale so that t maps to the cutoff
    const want = c0 * nw * nh;
    let acc = 0, t = 255;
    for (; t > 1; t--) { acc += hist[t]; if (acc >= want) break; }
    const k = 128 / Math.max(t, 1);
    for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, Math.round(d[i] * k));
    mips.push({ data: d, width: nw, height: nh });
    w = nw; h = nh;
  }
  const tex = new THREE.DataTexture(out, W * 3, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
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
uniform vec4 uPushV[4];
uniform vec4 uTrail[8];
uniform vec4 uSight;
uniform float uHeightScale;
uniform float uWidthScale;
uniform float uBillboard;
uniform float uFieldBoost;
uniform float uMeadow;
uniform float uNormUp;
varying float vIsG;
varying float vPush;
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
vec4 mk = textureLod(uMask, (wxz + uHalf) / (2.0 * uHalf), 0.0);
float isG = step(fract(seed * 5.77) * (mk.r + mk.a) + 1e-4, mk.a) * uMeadow; // silver grass where the meadow channel wins
float fm = mix(mk.r, mk.a * 0.92, isG);
vIsG = isG;
float keep = smoothstep(rank, rank + 0.12, dens * min(fm * uFieldBoost, 1.0) * 1.12);
float hs = (0.8 + 0.42 * fract(seed * 7.31) + uBillboard * (fract(seed * 3.17) - 0.5) * 0.16) * uHeightScale * mix(0.72, 1.0, fm) * mix(0.55, 1.0, keep) * mix(1.0, 1.25, isG);
float Ht = 1.08 * hs * step(0.001, keep);
float rot = seed * 6.2831853;
float cr = cos(rot), sr = sin(rot);
float wsc = uWidthScale * (0.85 + 0.3 * fract(seed * 3.71)) * step(0.001, keep);
float baseY = terrainH(wxz);
{
  // blades right at the lens (low orbit cameras) shrink away instead of crossing the screen
  float dh = distance(wxz, cameraPosition.xz);
  float vg = max(cameraPosition.y - (baseY + Ht), 0.0);
  float nf = smoothstep(0.45, 1.1, length(vec2(dh, vg)));
  // thin the crop near the follow camera so large blurred blades never fill the lower frame
  float thin = (1.0 - smoothstep(1.5, 4.5, dh)) * (1.0 - uBillboard);
  nf *= step(0.6 * thin, fract(seed * 5.77)) * mix(1.0, 0.75, thin);
  Ht *= nf; wsc *= nf;
}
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
vPush = 0.0;
for (int i = 0; i < 4; i++) {
  vec4 P = uPush[i];
  if (P.w > 0.0) {
    // trample: stalks around the body are pushed well aside (knight stays readable to the knees),
    // a little further ahead of the motion so the parting leads the walk
    vec2 d = wxz - P.xz; // per stalk (base), so a card bends as one smooth unit, never twisted/criss-crossed
    float r = length(d);
    float k = 1.0 - smoothstep(P.w * 0.25, P.w, r);
    vec2 dir = d / max(r, 0.05);
    vec2 v = uPushV[i].xy;
    float sp = min(length(v) / 3.0, 1.0);
    vec2 vd = v / max(length(v), 1e-3);
    bend += dir * k * (1.6 + 0.35 * sp * dot(dir, vd));
    vPush = max(vPush, k);
    if (i == 0) {
      // around the hero: half the stalks drop away and the rest stay low, so boots and stride read
      float hk = 1.0 - smoothstep(0.7, 2.6, r);
      Ht *= (1.0 - 0.4 * hk) * step(0.55 * hk, fract(seed * 9.31));
    }
  }
}
// the hero's wake (recent footsteps) and a soft parting toward the follow camera keep legs and cape readable
for (int i = 0; i < 8; i++) {
  vec4 T = uTrail[i];
  if (T.w > 0.0) {
    vec2 d = wxz - T.xy;
    float r = length(d);
    float k = (1.0 - smoothstep(T.z * 0.3, T.z, r)) * T.w;
    bend += d / max(r, 0.05) * k;
    vPush = max(vPush, k * 0.8);
  }
}
if (uSight.w > 0.0) {
  vec2 A = uSight.xy, ax = vec2(cos(uSight.z), sin(uSight.z));
  vec2 d = wxz - A;
  float t = clamp(dot(d, ax), 0.0, uSight.w);
  vec2 perp = d - ax * t;
  float r = length(perp);
  float k = (1.0 - smoothstep(0.22, 0.95, r)) * (1.0 - 0.55 * t / uSight.w) * step(0.0, dot(d, ax));
  bend += perp / max(r, 0.05) * k * 1.25;
  vPush = max(vPush, k * 0.7);
}
float bl = length(bend);
if (bl > 0.92) { bend *= 0.92 / bl; bl = 0.92; }
// pressed stalks are also lower: a soft, low swath instead of tall splayed planes
Ht *= 1.0 - 0.32 * vPush;
{
  // pressed stalks never lie across the stone path (no slivers on the paving): shorten those whose tip lands on it
  vec2 tipXZ = wxz + bend * Ht * 0.9;
  float pT = textureLod(uMask, (tipXZ + uHalf) / (2.0 * uHalf), 0.0).g;
  Ht *= 1.0 - 0.9 * pT * smoothstep(0.05, 0.4, vPush);
}
float curve = hN * hN * (0.6 + 0.4 * hN);
vec3 bTransformed = vec3(wxz.x + lp.x + bend.x * curve * Ht, baseY + hN * Ht * (1.0 - 0.5 * bl * bl * hN), wxz.y + lp.y + bend.y * curve * Ht);
vec3 upN = vec3(0.0, 1.0, 0.0);
if (uBillboard > 0.5) {
  // far cards take the ground's slope normal so they light exactly like the carpet under them (no stipple)
  upN = normalize(vec3(terrainH(wxz - vec2(2.0, 0.0)) - terrainH(wxz + vec2(2.0, 0.0)), 4.0, terrainH(wxz - vec2(0.0, 2.0)) - terrainH(wxz + vec2(0.0, 2.0))));
}
vec3 objectNormal = normalize(mix(cn, upN, uNormUp) + vec3(bend.x, 0.0, bend.y) * 0.7 * hN * (1.0 - uNormUp));
// flattened straw faces the sky: lit like a straw bed, not a shadowed pit
objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), vPush * 0.75));
float tv = fract(seed * 13.37);
vTint = mix(vec3(1.0), vec3(0.78, 0.92, 0.62), smoothstep(0.75, 1.0, tv)) * (0.82 + 0.3 * fract(seed * 5.13));
vTint *= mix(vec3(1.0), vec3(1.08, 1.0, 0.86), step(tv, 0.18)); // a few warmer, riper clumps
vTint = mix(vTint, vec3(0.95 + 0.1 * fract(seed * 9.1)), isG);
vTint *= mix(1.0, fieldPatch(wxz), 1.0 - isG);
vH = hN;
vGust = gust;
vBWPos = bTransformed;
vCloud = cloudShadow(wxz, uTime);
#ifdef USE_MAP
vMapUv.x = (vMapUv.x + mix(step(0.5, fract(seed * 2.71)), 2.0, isG)) / 3.0;
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uSunColor;
varying float vH;
varying float vGust;
varying vec3 vTint;
varying vec3 vBWPos;
varying float vCloud;
varying float vIsG;
varying float vPush;
`;

export function createBarley(ctx, terrain) {
  const { scene, quality, rand, camera } = ctx;
  const dens = Math.max(0.05, quality.grassDensity ?? 1);
  const tex = makeBarleyTexture(rand.fork ? rand.fork(7) : rand);
  const prand = rand.fork ? rand.fork(31) : rand; // placement independent of other modules' draws
  const texSize = new THREE.Vector2(tex.image.width, tex.image.height);

  const push = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0));
  const pushV = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0));
  const trail = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)); // x, z, radius, strength
  const steps = []; // recent footstep points {x, z, t}
  const sight = new THREE.Vector4(0, 0, 0, 0); // x, z, angle, length
  const shared = {
    uTime: { value: 0 },
    uHeight: { value: terrain.heightTex },
    uMask: { value: terrain.maskTex },
    uHalf: { value: terrain.half },
    uCells: { value: terrain.cells },
    uStep: { value: terrain.step },
    uPush: { value: push },
    uPushV: { value: pushV },
    uTrail: { value: trail },
    uSight: { value: sight },
    uSunColor: { value: new THREE.Color(1, 0.8, 0.55) },
  };

  const widthComp = Math.pow(1 / dens, 0.3);
  const hi = quality.tier === 'high';
  const layers = hi ? [
    { name: 'near', size: 36, perM2: 22, segs: [0, 0.3, 0.55, 0.78, 1], crossed: true, width: 0.55, fade: [-2, -1, 12, 20], ahead: 11, hScale: 1.0, aoMin: 0.28 },
    { name: 'mid', size: 124, perM2: 3.0, segs: [0, 0.55, 1], crossed: true, width: 0.85, fade: [10, 18, 52, 80], ahead: 50, hScale: 1.0, aoMin: 0.55, boost: 1.3 },
    { name: 'far', size: 330, perM2: 0.9, segs: [0, 1], crossed: false, width: 0.7, fade: [48, 74, 150, 205], ahead: 150, hScale: 1.0, billboard: true, aoMin: 0.95, boost: 1.8 },
  ] : [
    // mobile tiers: smaller near ring with fewer segments; mid/far thinned harder (they are cheap to lose)
    { name: 'near', size: 30, perM2: 17.5, segs: [0, 0.4, 0.75, 1], crossed: true, width: 0.55, fade: [-2, -1, 9, 15], ahead: 9, hScale: 1.0, aoMin: 0.28 },
    { name: 'mid', size: 120, perM2: 0.95, segs: [0, 0.55, 1], crossed: true, width: 0.95, fade: [7, 13, 50, 76], ahead: 48, hScale: 1.0, aoMin: 0.55, boost: 1.3 },
    { name: 'far', size: 320, perM2: 0.3, segs: [0, 1], crossed: false, width: 1.1, fade: [46, 72, 150, 205], ahead: 150, hScale: 1.0, billboard: true, aoMin: 0.95, boost: 1.8 },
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
      inst[i * 4] = (gx + prand()) * cell;
      inst[i * 4 + 1] = (gz + prand()) * cell;
      inst[i * 4 + 2] = prand();
      inst[i * 4 + 3] = prand();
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
      uFieldBoost: { value: L.boost || 1 },
      uMeadow: { value: L.name === 'far' ? 0 : 1 },
      uConv: { value: L.name === 'far' ? 0.95 : 0.6 },
      uNormUp: { value: L.name === 'far' ? 0.95 : 0.5 },
      uGlow: { value: L.name === 'far' ? 0.75 : L.name === 'mid' ? 0.45 : 0 },
      uAOMin: { value: L.aoMin },
      uFarMatch: { value: L.name === 'near' ? 1.0 : 0.58 },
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
        .replace('#include <common>', '#include <common>\nuniform vec2 uTexSize;\nuniform float uAOMin;\nuniform float uConv;\nuniform float uGlow;\nuniform float uFarMatch;\n' + FRAG_PARS + GLSL_ATMOS)
        .replace('#include <alphatest_fragment>', `
  diffuseColor.rgb *= vTint;
  float dFar = smoothstep(28.0, 110.0, distance(vBWPos.xz, cameraPosition.xz));
  // AO toward the base (lifted on trampled stalks so the parting reads as pale straw, not a dark crater)
  // AO toward the base; trampled stalks settle to an even, shadowed mid-tone (a darker swath, no bright
  // flat cards and no black pit)
  float ao = mix(uAOMin, 1.0, smoothstep(0.0, 0.8, vH));
  ao = mix(ao, 1.0, vPush);
  diffuseColor.rgb *= 1.0 + 0.3 * vPush; // pale flattened straw
  diffuseColor.rgb *= mix(ao, 1.0, dFar * 0.8);
  // bases slightly cooler/darker than the sunlit heads; a touch less saturation overall
  diffuseColor.rgb *= mix(vec3(0.88, 0.9, 0.97), vec3(1.0), smoothstep(0.0, 0.75, vH));
  {
    // far stalks converge on the field's carpet albedo so the distant field reads as one continuous crop
    vec2 fp = vBWPos.xz;
    vec3 farA = mix(${glslVec3(lin(PAL.barleyShadow))}, ${glslVec3(lin(PAL.barleyRipe))}, 0.6 + 0.25 * wNoise(fp * 0.08) + 0.15 * wNoise(fp * 0.55 + 3.0)) * 1.2;
    farA *= fieldPatch(fp);
    farA = mix(farA, ${glslVec3(lin(0x7a6a48))}, vIsG);
    diffuseColor.rgb = mix(diffuseColor.rgb, farA * mix(vec3(1.0), vTint, 0.4), dFar * uConv);
  }
  diffuseColor.rgb *= 0.78 + 0.75 * vGust * smoothstep(0.3, 1.0, vH);
  diffuseColor.rgb *= mix(0.6, 1.0, vCloud);
  diffuseColor.rgb *= farFieldDim(vBWPos, cameraPosition);
  {
    // away from the sun the far cards settle to the carpet's value so the distant crop reads as one
    // continuous surface under the mist (no bright stipple, no ragged top edge)
    vec2 r = vBWPos.xz - cameraPosition.xz;
    float ph = 0.5 + 0.5 * dot(normalize(r + 1e-4), normalize(SUN_DIR.xz));
    diffuseColor.rgb *= mix(1.0, uFarMatch, smoothstep(30.0, 130.0, length(r)) * (1.0 - ph * ph));
  }
  // coverage is preserved in the mip chain itself; sharpen the test edge to about one pixel
  diffuseColor.a = (diffuseColor.a - 0.5) / max(fwidth(diffuseColor.a), 1e-4) + 0.5;
  if (diffuseColor.a < 0.5) discard;`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', `
  {
    float sMask = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    {
      DirectionalLightShadow dls0 = directionalLightShadows[ 0 ];
      sMask = getShadow( directionalShadowMap[ 0 ], dls0.shadowMapSize, dls0.shadowIntensity, dls0.shadowBias, dls0.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    }
    #endif
    vec3 V = normalize(vBWPos - cameraPosition);
    float fs = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
    float tip = smoothstep(0.35, 1.0, vH);
    outgoingLight += uSunColor * diffuseColor.rgb * (fs * 1.1 + 0.05) * tip * (0.6 + 0.8 * vGust) * mix(0.3, 1.0, vCloud) * sMask * (1.0 - 0.5 * vPush);
    // match the ground carpet's canopy glow so far stalks melt into it instead of reading as cards
    float dF = smoothstep(28.0, 110.0, distance(vBWPos.xz, cameraPosition.xz));
    outgoingLight += diffuseColor.rgb * uSunColor * 2.2 * (0.05 * max(-dot(V, SUN_DIR), 0.0) + 0.06) * dF * uGlow * mix(0.35, 1.0, sMask);
  }
  #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'barley-v2';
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
  const lastFocus = new THREE.Vector4(0, 0, 0, 0);
  const vel = new THREE.Vector2();
  let lastT = 0;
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
      const dt = Math.max(1e-3, t - lastT);
      if (focus) {
        if (lastFocus.w) { vel.x += ((focus.x - lastFocus.x) / dt - vel.x) * Math.min(1, dt * 8); vel.y += ((focus.z - lastFocus.z) / dt - vel.y) * Math.min(1, dt * 8); }
        if (vel.length() > 20) vel.set(0, 0);
        lastFocus.set(focus.x, focus.y, focus.z, 1);
        pushV[k].set(vel.x, vel.y, 0, 0);
        push[k++].set(focus.x, focus.y, focus.z, 1.5);
      }
      lastT = t;
      if (focus) {
        const last = steps[0];
        if (!last || Math.hypot(focus.x - last.x, focus.z - last.z) > 0.45) { steps.unshift({ x: focus.x, z: focus.z, t }); if (steps.length > 8) steps.pop(); }
        for (let i = 0; i < 8; i++) {
          const st = steps[i];
          // stalks spring back over ~5 s; the newest step is the body itself (handled by uPush)
          if (!st || i === 0) { trail[i].w = 0; continue; }
          const age = t - st.t;
          trail[i].set(st.x, st.z, 1.0, Math.max(0, 1.2 * (1 - age / 5)));
        }
        const cx = camera.position.x - focus.x, cz = camera.position.z - focus.z;
        const cl = Math.hypot(cx, cz);
        if (cl > 0.5) sight.set(focus.x, focus.z, Math.atan2(cz, cx), Math.min(2.2, cl * 0.55)); else sight.w = 0;
      } else sight.w = 0;
      for (const p of extra) { if (k >= 4) break; if (p) { pushV[k].set(p.vx || 0, p.vz || 0, 0, 0); push[k++].set(p.x, p.y, p.z, p.r || 1.3); } }
      for (; k < 4; k++) push[k].w = 0;
    },
  };
}
