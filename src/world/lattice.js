// 창살 (traditional Korean lattice): 띠살 doors, 빗살 / 정자살 windows and 완자살 transoms over hanji paper.
// The frames (문설주, 인방, door stiles/rails, 궁판 panels) are real geometry merged into the caller's wood
// buckets; the fine muntins are drawn analytically on the paper planes: box-filtered pulse trains (exact
// area coverage, so no moire or shimmer at any distance), bevel normals on the bars, the bars' shadow on the
// recessed paper, sunlight transmitted through backlit paper and a warm lamp glow for lit rooms.
// Every lattice panel in the world is one merged mesh = one draw call.
import * as THREE from 'three';
import { SUN_DIR, lin } from './config.js';
import { box } from './geom.js';

export const LAT = { TTI: 0, BIT: 1, WANJA: 2, GRID: 3 };

const VERT_PARS = /* glsl */ `
attribute vec4 aLat;  // u, v (m from the panel's lower left), pattern, lamp glow
attribute vec3 aTu;   // panel u axis (object space)
attribute vec2 aSize; // panel width, height (m)
attribute vec3 aBar;  // bar colour (linear)
varying vec4 vLat; varying vec3 vTuW; varying vec3 vNW; varying vec2 vSize; varying vec3 vBar; varying vec3 vLW;
`;
const VERT_MAIN = /* glsl */ `
vLat = aLat; vSize = aSize; vBar = aBar;
vTuW = normalize(mat3(modelMatrix) * aTu);
vNW = normalize(mat3(modelMatrix) * objectNormal);
vLW = (modelMatrix * vec4(position, 1.0)).xyz;
`;

const FRAG_PARS = /* glsl */ `
varying vec4 vLat; varying vec3 vTuW; varying vec3 vNW; varying vec2 vSize; varying vec3 vBar; varying vec3 vLW;
uniform vec3 uPaper; uniform vec3 uLamp; uniform vec3 uSunCol; uniform vec3 uSunW;
// integral of a unit-period pulse train with duty w (pulse on [0,w))
float pI(float x, float w) { return floor(x) * w + min(fract(x), w); }
// box-filtered coverage of bars of width wm (m) every p (m), centred on multiples of p; h = half filter (m)
float train(float x, float p, float wm, float h) {
  float w = wm / p, hh = max(h / p, 1e-4), q = x / p + 0.5 * w;
  return clamp((pI(q + hh, w) - pI(q - hh, w)) / (2.0 * hh), 0.0, 1.0);
}
// sharp signed distance (m) to the nearest bar of such a train; g = side (+-1) for the bevel normal
float trainD(float x, float p, float wm, out float g) {
  float q = x / p; float f = q - floor(q + 0.5); g = f >= 0.0 ? 1.0 : -1.0;
  return abs(f) * p - 0.5 * wm;
}
float sdSegH(vec2 q, float y, float a, float b, float w) {
  vec2 c = vec2(0.5 * (a + b), y), e = vec2(0.5 * (b - a) + 0.5 * w, 0.5 * w);
  vec2 d = abs(q - c) - e; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdSegV(vec2 q, float x, float a, float b, float w) { return sdSegH(q.yx, x, a, b, w); }
// 완자살 (interlocking 卍 fret) in one cell, cell units; arms of every cell hook into the neighbours'
float wanjaD(vec2 f, float w) {
  float d = sdSegV(f, 0.5, 0.2, 0.8, w);
  d = min(d, sdSegH(f, 0.5, 0.2, 0.8, w));
  d = min(d, sdSegH(f, 0.8, 0.5, 1.0, w)); d = min(d, sdSegH(f, 0.8, 0.0, 0.2, w));
  d = min(d, sdSegH(f, 0.2, 0.0, 0.5, w)); d = min(d, sdSegH(f, 0.2, 0.8, 1.0, w));
  d = min(d, sdSegV(f, 0.8, 0.0, 0.5, w)); d = min(d, sdSegV(f, 0.8, 0.8, 1.0, w));
  d = min(d, sdSegV(f, 0.2, 0.5, 1.0, w)); d = min(d, sdSegV(f, 0.2, 0.0, 0.2, w));
  return d;
}
// coverage (filtered), sharp distance + bevel direction (uv) for the panel's pattern
float lattice(vec2 uv, float h, out float dS, out vec2 gS) {
  float pat = vLat.z;
  vec2 c = uv - 0.5 * vSize;
  float g1, g2; dS = 1.0; gS = vec2(0.0);
  if (pat < 0.5) {
    // 띠살: dense verticals + three bands of four horizontals (top, middle, bottom)
    const float P = 0.058, W = 0.017, PH = 0.03, WH = 0.014;
    float cv = train(c.x, P, W, h);
    float dv = trainD(c.x, P, W, g1);
    dS = dv; gS = vec2(g1, 0.0);
    float ch = 0.0;
    for (int k = 0; k < 3; k++) {
      float vc = vSize.y * (k == 0 ? 0.1 : k == 1 ? 0.52 : 0.9);
      float y = uv.y - vc;
      float m = 1.0 - step(2.0 * PH, abs(y));
      ch = max(ch, train(y + 0.5 * PH, PH, WH, h) * m);
      float dh = trainD(y + 0.5 * PH, PH, WH, g2);
      if (m > 0.5 && dh < dS) { dS = dh; gS = vec2(0.0, g2); }
    }
    return 1.0 - (1.0 - cv) * (1.0 - ch);
  } else if (pat < 1.5) {
    // 빗살: diagonal lattice
    const float P = 0.085, W = 0.017;
    float s = (c.x + c.y) * 0.7071, t = (c.x - c.y) * 0.7071;
    float cs = train(s, P, W, h), ct = train(t, P, W, h);
    float ds = trainD(s, P, W, g1), dt = trainD(t, P, W, g2);
    if (ds < dt) { dS = ds; gS = vec2(0.7071, 0.7071) * g1; } else { dS = dt; gS = vec2(0.7071, -0.7071) * g2; }
    return 1.0 - (1.0 - cs) * (1.0 - ct);
  } else if (pat < 2.5) {
    // 완자살: analytic shape up close, its exact mean coverage once a cell nears pixel size
    const float C = 0.16, W = 0.017;
    vec2 q = c / C + 0.5;
    vec2 f = fract(q);
    float d = wanjaD(f, W / C) * C;
    float e = 0.01;
    vec2 gr = vec2(wanjaD(fract(q + vec2(e, 0.0)), W / C) - wanjaD(fract(q - vec2(e, 0.0)), W / C),
                   wanjaD(fract(q + vec2(0.0, e)), W / C) - wanjaD(fract(q - vec2(0.0, e)), W / C));
    dS = d; gS = normalize(gr + 1e-5);
    float sharp = 1.0 - smoothstep(-h, h, d);
    return mix(sharp, 0.38, smoothstep(0.12, 0.45, h / C));
  }
  // 정자살: square grid
  const float P = 0.11, W = 0.017;
  float cx = train(c.x, P, W, h), cy = train(c.y, P, W, h);
  float dx = trainD(c.x, P, W, g1), dy = trainD(c.y, P, W, g2);
  if (dx < dy) { dS = dx; gS = vec2(g1, 0.0); } else { dS = dy; gS = vec2(0.0, g2); }
  return 1.0 - (1.0 - cx) * (1.0 - cy);
}
float latCov; vec3 latPert; vec3 latEmit;
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
{
  vec2 uv = vLat.xy;
  float h = 0.6 * max(length(dFdx(uv)), length(dFdy(uv))) + 1e-4;
  float dS; vec2 gS;
  latCov = lattice(uv, h, dS, gS);
  // bevelled bars: tilt the normal across each bar (fades out as bars fall below a few pixels)
  float sharp = 1.0 - smoothstep(0.25, 0.9, h / 0.0085);
  float t = clamp(-dS / 0.0085, 0.0, 1.0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  latPert = (gS.x * vTuW + gS.y * up) * (1.0 - t) * step(dS, 0.0) * 0.85 * sharp;
  // the bars sit ~1.5 cm proud of the paper: their sun shadow lands offset on it
  vec3 nW = normalize(vNW) * (gl_FrontFacing ? 1.0 : -1.0);
  float sn = dot(uSunW, nW);
  float paperShade = 1.0;
  if (sn > 0.04) {
    vec2 o = -vec2(dot(uSunW, vTuW), uSunW.y) / sn * 0.015;
    o = clamp(o, vec2(-0.05), vec2(0.05));
    float d2; vec2 g2;
    paperShade = 1.0 - 0.45 * lattice(uv + o, h, d2, g2);
  }
  vec3 paper = uPaper * paperShade;
  diffuseColor.rgb = mix(paper, vBar, latCov);
  // light through the paper: low sun behind the panel, and the lamp-lit rooms
  float open = 1.0 - latCov;
  // lamp light through hanji is never flat: brightest low-centre where the lamp stands, each panel its own
  // lamp strength, each pane a slightly different paper thickness, warmer at the dim edges
  vec2 q = vLat.xy / max(vSize, vec2(0.05));
  vec3 po = vLW - vTuW * vLat.x - vec3(0.0, vLat.y, 0.0);
  float ph = fract(sin(dot(floor(po * 2.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float lampF = (0.6 + 0.45 * ph) * (0.45 + 0.85 * exp(-(pow((q.x - 0.5) * 2.2, 2.0) + pow((q.y - 0.35) * 1.8, 2.0))));
  float ch = fract(sin(dot(floor(vLat.xy / 0.12), vec2(41.3, 289.1)) + ph * 17.0) * 15731.7);
  lampF *= 0.82 + 0.3 * ch;
  vec3 lampC = uLamp * mix(vec3(1.0, 0.72, 0.5), vec3(1.0, 1.05, 1.1), clamp(lampF - 0.5, 0.0, 1.0));
  latEmit = uSunCol * uPaper * 0.22 * max(-sn, 0.0) * open + lampC * vLat.w * open * lampF;
}
`;

export function createLattice() {
  const P = [], N = [], L = [], TU = [], S = [], B = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  const toLinear = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

  // a lattice panel in the local XY plane (facing +z) of matrix m, lower-left corner (x, y), size w x h
  function panel(m, x, y, z, w, h, pat, glow = 0, bar = 0x3a1a12) {
    nm.getNormalMatrix(m);
    const n = new THREE.Vector3(0, 0, 1).applyMatrix3(nm).normalize();
    const tu = new THREE.Vector3(1, 0, 0).transformDirection(m);
    const bc = toLinear(bar);
    const corners = [[0, 0], [w, 0], [w, h], [0, 0], [w, h], [0, h]];
    for (const [u, vv] of corners) {
      v.set(x + u, y + vv, z).applyMatrix4(m);
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z);
      L.push(u, vv, pat, glow); TU.push(tu.x, tu.y, tu.z); S.push(w, h); B.push(...bc);
    }
  }

  function build(scene) {
    if (!P.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aLat', new THREE.Float32BufferAttribute(L, 4));
    g.setAttribute('aTu', new THREE.Float32BufferAttribute(TU, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(S, 2));
    g.setAttribute('aBar', new THREE.Float32BufferAttribute(B, 3));
    g.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    const uniforms = {
      uPaper: { value: new THREE.Color().setRGB(...lin(0xe6dcc6)) },
      uLamp: { value: new THREE.Color(1.5, 0.78, 0.36) },
      uSunCol: { value: new THREE.Color(1.0, 0.62, 0.32).multiplyScalar(2.2) },
      uSunW: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <color_fragment>', FRAG_COLOR)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, 0.62, latCov);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(latPert, 0.0)).xyz * (gl_FrontFacing ? 1.0 : -1.0));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += latEmit;');
    };
    mat.customProgramCacheKey = () => 'lattice-v2';
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'lattice';
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  return { panel, build };
}

// One bay of 분합문 (folding lattice doors) under a 완자살 transom, between two columns.
// Local frame: x along the bay, y up, z out of the facade; the frame plane is z = 0.
// frames: array receiving real geometry (in world space via m); lat: createLattice() collector.
export function latticeBay(lat, frames, m, { x0, x1, y0, y1, leaves = 4, sill = 0.2, transom = 0.62, pat = LAT.TTI, tpat = LAT.WANJA, glow = 0, tglow = glow, open = false, bar }) {
  const add = (g) => { g.applyMatrix4(m); frames.push(g); };
  const D = 0.16;           // frame depth
  const W = x1 - x0;
  const yt = y1 - transom;  // top of the door opening (중인방 underside)
  // 문설주 posts, 상인방 / 중인방 / 하인방 rails
  add(box(0.12, y1 - y0, D, x0 + 0.06, (y0 + y1) / 2, 0));
  add(box(0.12, y1 - y0, D, x1 - 0.06, (y0 + y1) / 2, 0));
  add(box(W, 0.1, D, (x0 + x1) / 2, y1 - 0.05, 0));
  add(box(W, 0.12, D, (x0 + x1) / 2, yt + 0.06, 0));
  if (!open) add(box(W, sill, D, (x0 + x1) / 2, y0 + sill / 2, 0));
  // transom (교창): panes split by thin mullions
  const ix0 = x0 + 0.12, ix1 = x1 - 0.12, iw = ix1 - ix0;
  const nT = Math.max(2, leaves);
  const pw = iw / nT;
  const ty0 = yt + 0.12, ty1 = y1 - 0.1;
  for (let i = 0; i < nT; i++) {
    const a = ix0 + i * pw;
    if (i > 0) add(box(0.05, ty1 - ty0, 0.1, a, (ty0 + ty1) / 2, 0));
    lat.panel(m, a + (i > 0 ? 0.025 : 0), ty0, -0.01, pw - (i > 0 ? 0.025 : 0) - (i < nT - 1 ? 0.025 : 0), ty1 - ty0, tpat, tglow, bar);
  }
  if (open) return;
  // door leaves: stiles, rails, 궁판 bottom panel; paper recessed 2 cm behind the leaf face
  const lw = iw / leaves;
  const dy0 = y0 + sill, dy1 = yt;
  const ST = 0.055, PANEL = Math.min(0.42, (dy1 - dy0) * 0.2);
  for (let i = 0; i < leaves; i++) {
    const a = ix0 + i * lw, b = a + lw;
    add(box(ST, dy1 - dy0, 0.07, a + ST / 2, (dy0 + dy1) / 2, 0));
    add(box(ST, dy1 - dy0, 0.07, b - ST / 2, (dy0 + dy1) / 2, 0));
    add(box(lw - 2 * ST, ST, 0.07, (a + b) / 2, dy1 - ST / 2, 0));
    add(box(lw - 2 * ST, ST, 0.07, (a + b) / 2, dy0 + PANEL + ST / 2, 0));
    add(box(lw - 2 * ST, PANEL, 0.04, (a + b) / 2, dy0 + PANEL / 2, 0));
    const ly0 = dy0 + PANEL + ST, ly1 = dy1 - ST;
    lat.panel(m, a + ST, ly0, 0.0, lw - 2 * ST, ly1 - ly0, pat, glow, bar);
  }
}

// A single framed window (or small door) set into a wall face: frame boxes + one lattice panel.
export function latticeWindow(lat, frames, m, { x, y, w, h, pat = LAT.GRID, glow = 0, leaves = 2, bar }) {
  const add = (g) => { g.applyMatrix4(m); frames.push(g); };
  const F = 0.08, D = 0.1;
  add(box(w + 2 * F, F, D, x + w / 2, y + h + F / 2, 0.02));
  add(box(w + 2 * F, F, D, x + w / 2, y - F / 2, 0.02));
  add(box(F, h, D, x - F / 2, y + h / 2, 0.02));
  add(box(F, h, D, x + w + F / 2, y + h / 2, 0.02));
  const lw = w / leaves;
  for (let i = 1; i < leaves; i++) add(box(0.05, h, 0.07, x + i * lw, y + h / 2, 0.02));
  for (let i = 0; i < leaves; i++) lat.panel(m, x + i * lw + (i ? 0.025 : 0), y, 0.012, lw - (i ? 0.025 : 0) - (i < leaves - 1 ? 0.025 : 0), h, pat, glow, bar);
}
