// The temple precinct along the path (mid-ground depth plane) and the framing pieces near the spawn.
//  - 돌담 precinct walls with continuous giwa caps that step with the ground, entered through a single-roofed 대문 on
//    the stone path;
//  - single-storey halls (전각) on stone 기단 platforms: free-standing front columns (툇간) on 주춧돌, the wall line
//    set back behind them, 창방/평방 and 퇴보 beams and 익공 brackets in 단청, a deep 팔작 roof whose eaves sweep up
//    long and hard into the 추녀 corners, and lattice doors over hanji that vary bay by bay (띠살 / 빗살 / 완자살 /
//    정자살), most of them lamp-lit;
//  - a fog-separated far layer of temple rooflines on the hills beyond the play area;
//  - foreground framing near the spawn: an old wall corner.
// Geometry goes into the caller's per-material buckets (one merged draw per material).
// Colliders: every platform is one exact box (its front stair is cut INTO the box: the first riser stands
// on the box face), every wall line one box, gate columns circles, the gate's shut side bays boxes.
import * as THREE from 'three';
import { box, cyl as cylBase } from './geom.js';
import { buildKoreanRoof } from './pavilion.js';
import { latticeBay, latticeWindow, LAT } from './lattice.js';
import { SITES, pathX } from './config.js';
import { addBounce } from './bounce.js';

const UP = new THREE.Vector3(0, 1, 0);
const cyl = (rt, rb, h, segs, x = 0, y = 0, z = 0) => cylBase(rt, rb, h, segs, x, y - h / 2, z);
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;
const GATE_COL_R = 0.22;
const WALL_H = 1.85, WALL_T = 0.62;

function roofParts(add, params, res, mtx) {
  const roof = buildKoreanRoof(params, res);
  for (const g of roof.top) add('tile', g, mtx, 0);
  for (const g of roof.under) add('soffit', g, mtx, 0);
  for (const g of roof.ridges) add('ridge', g, mtx, 0.5);
  for (const g of roof.gables) add('wood', g, mtx, 0.6);
}
const Mx = (x, y, z, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(1, 1, 1));

// gabled tile cap prism (기와 담장 지붕) of length len along local z, base at y
function capPrism(len, y) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.52, 0); sh.lineTo(0.52, 0); sh.lineTo(0.05, 0.3); sh.lineTo(-0.05, 0.3); sh.closePath();
  const cap = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 1 });
  cap.clearGroups(); cap.translate(0, y, -len / 2);
  const eave = new THREE.BoxGeometry(1.04, 0.07, len); eave.translate(0, y, 0);
  const ridge = new THREE.BoxGeometry(0.16, 0.1, len + 0.02); ridge.translate(0, y + 0.33, 0);
  return [cap, eave, ridge];
}

// A straight precinct wall from (x0,z0) to (x1,z1) in world space: rubble body in ~2.4 m sections that each sit on
// their own ground (stepping on slopes, buried 0.7 m), giwa cap per section. One exact box collider.
export function wallLine(add, colliders, groundAt, x0, z0, x1, z1, { H = WALL_H, collide = true } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.4)), sl = len / n;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const y = groundAt(x, z);
    const m = Mx(x, y, z, ang);
    add('rubble', box(WALL_T, H + 0.7, sl + 0.02, 0, (H - 0.7) / 2, 0), m, 0.6);
    for (const g of capPrism(sl + 0.04, H)) add('wallTile', g, m, 0.5);
  }
  if (collide) colliders.push({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: WALL_T / 2, hz: len / 2 + 0.01, yaw: ang });
}

// ---------------------------------------------------------------- hall (전각) on its 기단
// Local frame: centre of the column grid at the origin, ground y = 0, front (+z) toward the path.
// Returns the platform rectangle (local) for the collider.
export function hallLayout(H) {
  const hx = (H.nx * H.bay) / 2, hzW = (H.nz * H.dbay) / 2;
  const zF = hzW + H.toe; // free-standing front columns (툇간)
  const m = H.margin;
  return { hx, hzW, zF, px0: -hx - m, px1: hx + m, pz0: -hzW - m, pz1: zF + m };
}

export function buildHall(add, lattice, mtx, H, res) {
  const L = hallLayout(H);
  const { hx, hzW, zF } = L;
  const P = H.P, segs = res >= 0.5 ? 14 : 8;
  // ---- 기단: two flush courses + a front stair cut into the platform (exact box footprint)
  const nSt = H.steps, tr = 0.3, stW = Math.min(H.bay * 0.95, 3.4);
  const zCut = L.pz1 - nSt * tr;
  const W = L.px1 - L.px0;
  const course = (x0, x1, z0, z1) => {
    add('stone', box(x1 - x0, P * 0.55 + 0.6, z1 - z0, (x0 + x1) / 2, (P * 0.55 - 0.6) / 2, (z0 + z1) / 2), mtx, 0.45);
    add('stone', box(x1 - x0, P * 0.45, z1 - z0, (x0 + x1) / 2, P * 0.55 + P * 0.225, (z0 + z1) / 2), mtx, 0.45);
  };
  course(L.px0, L.px1, L.pz0, zCut);
  course(L.px0, -stW / 2, zCut, L.pz1);
  course(stW / 2, L.px1, zCut, L.pz1);
  for (let k = 0; k < nSt; k++) {
    const top = (P * (k + 1)) / (nSt + 1);
    add('stone', box(stW, top + 0.6, L.pz1 - k * tr - zCut, 0, (top - 0.6) / 2, (L.pz1 - k * tr + zCut) / 2), mtx, 0.45);
  }
  // ---- columns on 주춧돌
  const xs = Array.from({ length: H.nx + 1 }, (_, i) => -hx + i * H.bay);
  const zsW = Array.from({ length: H.nz + 1 }, (_, j) => -hzW + j * H.dbay);
  const colH = H.colH, colR = 0.25, base = 0.24;
  const cols = [];
  for (const x of xs) { cols.push([x, zF]); cols.push([x, hzW]); cols.push([x, -hzW]); }
  for (const z of zsW) if (Math.abs(Math.abs(z) - hzW) > 1e-3) { cols.push([-hx, z]); cols.push([hx, z]); }
  const cy0 = P + base;
  // lamp-lit rooms behind the front doors: warm bounce onto columns, brackets and the dancheong eaves
  for (const sx of [-1, 1]) { const q = new THREE.Vector3(sx * hx * 0.42, P + 1.9, hzW + 1.1).applyMatrix4(mtx); addBounce(q.x, q.y, q.z, 9.5, 1.7 * H.glow, 0.3); }
  for (const [x, z] of cols) {
    add('stone', box(0.66, base, 0.66, x, P + base / 2, z), mtx, 0.45);
    add('red', cyl(colR * 0.86, colR, colH, segs, x, cy0 + colH / 2, z), mtx, 0.6);
  }
  const top = cy0 + colH;
  // ---- beams: 창방 (painted) on the front row and the wall lines, 평방 above, 퇴보 linking front row to wall
  const beamX = (z, w) => { add('dc', box(2 * hx + 0.5, 0.42, 0.32, 0, top - 0.21, z), mtx, 0.9); add('dc', box(2 * hx + 0.8, 0.22, 0.42, 0, top + 0.11, z), mtx, 0.9); };
  beamX(zF); beamX(-hzW);
  add('dc', box(2 * hx + 0.3, 0.38, 0.3, 0, top - 0.19, hzW), mtx, 0.9);
  for (const x of [-hx, hx]) { add('dc', box(0.32, 0.42, zF + hzW + 0.5, x, top - 0.21, (zF - hzW) / 2), mtx, 0.9); add('dc', box(0.42, 0.22, zF + hzW + 0.8, x, top + 0.11, (zF - hzW) / 2), mtx, 0.9); }
  for (const x of xs) add('dc', box(0.24, 0.3, zF - hzW + 0.3, x, top - 0.55, (zF + hzW) / 2), mtx, 0.9); // 퇴보
  // ---- 익공 brackets over every perimeter column + one 화반 between: tiers stepping out under the eave
  const tiers = res >= 0.5 ? 3 : 2;
  const bracket = (x, z, nx, nz) => {
    for (let k = 0; k < tiers; k++) {
      const len = 0.62 + k * 0.4, y = top + 0.3 + k * 0.19;
      add('dc', box(nx ? len : 0.2, 0.17, nz ? len : 0.2, x + nx * (len / 2 - 0.12), y, z + nz * (len / 2 - 0.12)), mtx, 0.9);
      add('dc', box(nx ? 0.2 : 0.4 + k * 0.16, 0.15, nz ? 0.2 : 0.4 + k * 0.16, x + nx * k * 0.15, y + 0.02, z + nz * k * 0.15), mtx, 0.9);
    }
  };
  for (const x of xs) { bracket(x, zF, 0, 1); bracket(x, -hzW, 0, -1); }
  for (const z of [...zsW, zF]) { bracket(hx, z, 1, 0); bracket(-hx, z, -1, 0); }
  for (let i = 0; i < H.nx; i++) { add('dc', box(0.5, 0.36, 0.22, xs[i] + H.bay / 2, top + 0.42, zF), mtx, 0.9); add('dc', box(0.5, 0.36, 0.22, xs[i] + H.bay / 2, top + 0.42, -hzW), mtx, 0.9); }
  // ---- walls: front = lattice doors (pattern varies bay by bay), sides/back = plaster with lattice windows
  const frames = [];
  const fm = mtx.clone().multiply(Mx(0, 0, hzW));
  const pats = H.pats;
  for (let i = 0; i < H.nx; i++) {
    const a = xs[i], b = xs[i + 1];
    const p = pats[i % pats.length];
    const centre = Math.abs(i - (H.nx - 1) / 2) < 0.6;
    latticeBay(lattice, frames, fm, { x0: a + colR, x1: b - colR, y0: P + 0.06, y1: top - 0.42, sill: 0.42, leaves: centre ? 4 : (i % 2 ? 3 : 4), transom: 0.58, pat: p[0], tpat: p[1], glow: H.glow * (centre ? 1 : 0.45 + 0.4 * ((i * 7) % 3) / 2), tglow: H.glow * 0.7, bar: 0x4a1c14 });
  }
  const plasterBay = (m, a, b, win, pat, glow) => {
    const y0 = P + 0.06, y1 = top - 0.42;
    add('plaster', box(b - a - 2 * colR + 0.04, y1 - y0, 0.18, (a + b) / 2, (y0 + y1) / 2, 0), m, 0.8);
    add('wood', box(b - a - 2 * colR + 0.04, 0.14, 0.22, (a + b) / 2, y0 + 0.9, 0), m, 0.6); // 중방
    if (win) latticeWindow(lattice, frames, m.clone().multiply(Mx(0, 0, 0.1)), { x: (a + b) / 2 - 0.55, y: y0 + 1.25, w: 1.1, h: 0.95, pat, glow, leaves: 2, bar: 0x4a1c14 });
  };
  const bm = mtx.clone().multiply(Mx(0, 0, -hzW, Math.PI));
  for (let i = 0; i < H.nx; i++) plasterBay(bm, -xs[i + 1], -xs[i], i === 1 || i === 3, LAT.GRID, i === 1 ? H.glow * 0.25 : 0);
  for (const sx of [-1, 1]) {
    const sm = mtx.clone().multiply(Mx(sx * hx, 0, 0, sx * Math.PI / 2));
    for (let j = 0; j < H.nz; j++) { const a = zsW[j], b = zsW[j + 1]; plasterBay(sm, sx > 0 ? -b : a, sx > 0 ? -a : b, j === 0, j % 2 ? LAT.BIT : LAT.GRID, sx > 0 ? H.glow * 0.4 : 0); }
  }
  for (const g of frames) add('red', g, null, 0.6);
  // ---- 현판 name board under the front eave
  add('dc', box(1.9, 0.72, 0.08, 0, top + 0.62, zF + 0.34), mtx, 0.9);
  // ---- roof: deep 팔작, long gradual 앙곡 sweeping hard into the corners
  const zc = (zF - hzW) / 2;
  const YE = top + 0.78;
  const rm = mtx.clone().multiply(Mx(0, 0, zc));
  roofParts(add, { A: hx + H.eave, B: (zF + hzW) / 2 + H.eave, OUT: 1.0, YE, LIFT: H.lift, LP: 2.4, H: YE + H.ridge, XG: Math.max(1.2, hx - H.bay * 1.15), VB: 0.5 }, res, rm);
  return L;
}

// collider + world rect of a hall
function hallWorld(S) {
  const L = hallLayout(S);
  const c = Math.cos(S.rot), s = Math.sin(S.rot);
  const lx = (L.px0 + L.px1) / 2, lz = (L.pz0 + L.pz1) / 2;
  return { x: S.x + lx * c + lz * s, z: S.z - lx * s + lz * c, hx: (L.px1 - L.px0) / 2, hz: (L.pz1 - L.pz0) / 2, yaw: S.rot };
}

// ---------------------------------------------------------------- 대문 (일주문 type) across the path: two red pillars
// on 주춧돌, 창방/평방 in 단청, a row of bracket sets, a name board and ONE heavy, low 팔작 roof (no stacked
// roofs: its ridge stays well below the eclipse in the exploration headings)
function gate(add, colliders, mtx, X, Z, rot, res) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const toW = (lx, lz) => [X + lx * c + lz * s, Z - lx * s + lz * c];
  const GW = SITES.precinct.GW, PR = 0.3, PH = 3.2;
  add('stone', box(2 * GW + 1.4, 0.4, 2.2, 0, -0.14, 0), mtx, 0.45); // flush threshold (top 6 cm above ground)
  for (const sx of [-1, 1]) {
    add('stone', box(0.9, 0.06, 0.9, sx * GW, 0.09, 0), mtx, 0.45);
    add('red', cyl(PR * 0.9, PR, PH, 16, sx * GW, 0.12 + PH / 2, 0), mtx, 0.6);
    const [wx, wz] = toW(sx * GW, 0);
    colliders.push({ x: wx, z: wz, r: polyR(PR, 16) });
  }
  const yb = 0.12 + PH;
  add('dc', box(2 * GW + 1.2, 0.38, 0.36, 0, yb - 0.1, 0), mtx, 0.9); // 창방
  add('dc', box(2 * GW + 1.5, 0.2, 0.62, 0, yb + 0.19, 0), mtx, 0.9); // 평방
  // bracket sets (다포): stacked arms projecting front and back, coloured
  for (let i = -3; i <= 3; i++) {
    const x = (i * (GW + 0.6)) / 3;
    for (let k = 0; k < 3; k++) {
      add('dc', box(0.22, 0.17, 0.75 + k * 0.45, x, yb + 0.38 + k * 0.17, 0), mtx, 0.9);
      add('dc', box(0.42 + k * 0.16, 0.15, 0.22, x, yb + 0.39 + k * 0.17, 0), mtx, 0.9);
    }
  }
  // name board (현판) hung on the front of the 창방
  add('wood', box(1.5, 0.62, 0.07, 0, yb - 0.6, 0.24), mtx, 0.6);
  add('dc', box(1.32, 0.46, 0.03, 0, yb - 0.6, 0.28), mtx, 0.9);
  roofParts(add, { A: GW + 2.0, B: 2.4, OUT: 0.55, YE: yb + 0.9, LIFT: 0.5, LP: 2.4, H: yb + 2.2, XG: GW - 0.2, VB: 0.5 }, res, mtx);
  // the flanking lanterns' light catches the brackets and the board
  const q = new THREE.Vector3(0, 2.6, 2.2).applyMatrix4(mtx);
  addBounce(q.x, q.y, q.z, 7.5, 1.1, 0.35);
}

// ---------------------------------------------------------------- layout queries (terrain pads, clearing)
export function templeHalls() { return [SITES.hallL, SITES.hallR]; }
export function gatePos() { const P = SITES.precinct; return { x: pathX(P.z), z: P.z }; }
// world-space wall lines of the precinct (+ the framing corner)
export function templeWalls() {
  const P = SITES.precinct, g = gatePos();
  const F = SITES.frameWall, J = SITES.midJeongja.wall;
  return [
    // corners: the cross line runs to the outer face, the side line starts at its inner face (no notch)
    [P.x0 - 0.31, P.z, g.x - P.GW, P.z], [g.x + P.GW, P.z, P.x1 + 0.31, P.z],
    [P.x0, P.z - 0.31, P.x0, P.zBack], [P.x1, P.z - 0.31, P.x1, P.zBack],
    [F.x - 0.31, F.z, F.x + F.ax, F.z], [F.x, F.z - 0.31, F.x, F.z - F.az],
    // the mid-ground 정자's wall corner (side line meets the precinct front wall's north face)
    [J.x - 0.31, J.z0, J.x1, J.z0], [J.x, J.z0 - 0.31, J.x, J.z1],
  ];
}
// footprint of the mid-ground 정자 (7.8 x 6.8 base + full-width front ledge = one 7.8 x 7.8 box, +0.5 m local z)
export function jeongjaRect() {
  const J = SITES.midJeongja, c = Math.cos(J.rot), s = Math.sin(J.rot);
  return { x: J.x + 0.5 * s, z: J.z + 0.5 * c, hx: 3.9, hz: 3.9, yaw: J.rot };
}
const templeRects = () => [...templeHalls().map(hallWorld), jeongjaRect()];
// 0..1: how strongly the crop/ground is cleared by temple structures at (x,z)
export function templeClear(x, z) {
  let k = 0;
  for (const r of templeRects()) {
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    const dx = x - r.x, dz = z - r.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const d = Math.hypot(Math.max(Math.abs(lx) - r.hx, 0), Math.max(Math.abs(lz) - r.hz, 0));
    k = Math.max(k, 1 - THREE.MathUtils.smoothstep(d, 1.5, 4.5));
  }
  for (const [x0, z0, x1, z1] of templeWalls()) {
    const vx = x1 - x0, vz = z1 - z0, L2 = vx * vx + vz * vz;
    const t = Math.min(1, Math.max(0, ((x - x0) * vx + (z - z0) * vz) / L2));
    const d = Math.hypot(x - x0 - vx * t, z - z0 - vz * t);
    k = Math.max(k, 1 - THREE.MathUtils.smoothstep(d, 0.7, 1.7));
  }
  const g = gatePos();
  const gd = Math.hypot(Math.max(Math.abs(x - g.x) - SITES.precinct.GW - 0.6, 0), Math.max(Math.abs(z - g.z) - 1.2, 0));
  k = Math.max(k, 1 - THREE.MathUtils.smoothstep(gd, 0.5, 2.0));
  return k;
}
// level pads: [{x, z, hx, hz, yaw}] rectangles the terrain is flattened under (halls + gate)
export function templePads() {
  const g = gatePos();
  return [...templeRects(), { x: g.x, z: g.z, hx: SITES.precinct.GW + 1.0, hz: 1.4, yaw: 0 }];
}
// is (x,z) within m metres of any temple structure (for props / trees exclusion)
export function nearTemple(x, z, m = 1.5) {
  for (const r of templeRects()) {
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    const dx = x - r.x, dz = z - r.z;
    if (Math.abs(dx * c - dz * s) < r.hx + m && Math.abs(dx * s + dz * c) < r.hz + m) return true;
  }
  for (const [x0, z0, x1, z1] of templeWalls()) {
    const vx = x1 - x0, vz = z1 - z0, L2 = vx * vx + vz * vz;
    const t = Math.min(1, Math.max(0, ((x - x0) * vx + (z - z0) * vz) / L2));
    if (Math.hypot(x - x0 - vx * t, z - z0 - vz * t) < 0.31 + m) return true;
  }
  const g = gatePos();
  return Math.abs(x - g.x) < SITES.precinct.GW + 0.6 + m && Math.abs(z - g.z) < 1.0 + m;
}

// ---------------------------------------------------------------- build everything
export function buildTemple(add, addFar, lattice, colliders, { terrainHeight, res, resFar, rand }) {
  // precinct walls + framing corner
  for (const [x0, z0, x1, z1] of templeWalls()) wallLine(add, colliders, terrainHeight, x0, z0, x1, z1);
  // gate
  const g = gatePos();
  gate(add, colliders, Mx(g.x, terrainHeight(g.x, g.z), g.z, 0), g.x, g.z, 0, res);
  // halls
  for (const S of templeHalls()) {
    const y = terrainHeight(S.x, S.z);
    buildHall(add, lattice, Mx(S.x, y, S.z, S.rot), S, res);
    const r = hallWorld(S);
    colliders.push({ type: 'box', x: r.x, z: r.z, hx: r.hx, hz: r.hz, yaw: r.yaw });
  }
  // far rooflines: temple and village roofs on the hills beyond the play area, separated by fog
  const far = SITES.farRoofs;
  for (const [x, z, rot, A, B] of far) {
    const y = terrainHeight(x, z) - 0.3;
    const m = Mx(x, y, z, rot + (rand() - 0.5) * 0.2);
    addFar('plaster', box(2 * A - 3.2, 4.2, 2 * B - 3.0, 0, 2.1, 0), m, 0.8);
    addFar('stone', box(2 * A - 1.6, 1.0, 2 * B - 1.4, 0, 0.3, 0), m, 0.45);
    const YE = 4.6;
    roofParts(addFar, { A, B, OUT: 0.8, YE, LIFT: 1.1, LP: 2.4, H: YE + B * 0.85, XG: Math.max(1, A - B - 0.6), VB: 0.5 }, resFar, m);
  }
}
