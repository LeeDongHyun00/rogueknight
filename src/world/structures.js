// Secondary Korean structures so every direction is inhabited: 홍살문 (red arrow gate) and 일주문 (roofed
// single-row gate) on the path behind the spawn, a hillside 정자 (small pavilion) on the knoll, a hamlet of
// 기와 / 초가 (tiled / thatched) houses inside a 돌담 wall on the rise, and low field walls (밭담).
// Everything is merged per material: one draw per material for the near group, one for the far group.
import * as THREE from 'three';
import { prep, merge, box, cyl as cylBase, planarUV } from './geom.js';
import { buildKoreanRoof } from './pavilion.js';
import { latticeWindow, LAT } from './lattice.js';
import { buildCompound } from './compound.js';
import { buildTemple } from './temple.js';
import { addBounce } from './bounce.js';
import { SITES, pathX, BOUNDS, SPAWN, PATH_HALF } from './config.js';

const UP = new THREE.Vector3(0, 1, 0);
const HS_R = 0.22, IJ_R = 0.38;
// centred cylinder (geom.cyl takes the base height)
const cyl = (rt, rb, h, segs, x = 0, y = 0, z = 0) => cylBase(rt, rb, h, segs, x, y - h / 2, z);
// circle that best fits an n-gon cylinder of circumradius r (error <= r(1-cos(pi/n))/2)
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;

function bucketSet() {
  const b = {};
  const add = (name, geo, mtx, uvScale = 0.5) => {
    let g = prep(geo);
    if (mtx) g.applyMatrix4(mtx);
    if (uvScale) g = planarUV(g, uvScale);
    (b[name] ||= []).push(g);
  };
  return { b, add };
}

function roofParts(add, params, res, mtx) {
  const roof = buildKoreanRoof(params, res);
  for (const g of roof.top) add('tile', g, mtx, 0);
  for (const g of roof.under) add('soffit', g, mtx, 0);
  for (const g of roof.ridges) add('ridge', g, mtx, 0.5);
  for (const g of roof.gables) add('wood', g, mtx, 0.6);
}

const M = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(s, s, s));

// ---- 홍살문: two tall red posts, two cross beams, a row of red arrow shafts, taegeuk + trident at the centre
function hongsalmun(add, mtx, colliders, wx, wz) {
  for (const sx of [-1, 1]) {
    // plumb, untapered post (exact circle collider); the base stone is set flush with the ground
    add('red', cyl(HS_R, HS_R, 8.4, 16, sx * 3.3, 4.2 - 0.2, 0), mtx);
    add('stone', box(0.95, 0.4, 0.95, sx * 3.3, -0.14, 0), mtx);
    colliders.push({ x: wx + sx * 3.3, z: wz, r: polyR(HS_R, 16) });
  }
  add('red', box(7.7, 0.3, 0.3, 0, 6.15, 0), mtx);
  add('red', box(8.1, 0.34, 0.34, 0, 7.35, 0), mtx);
  for (let i = -6; i <= 6; i++) {
    if (i === 0) continue;
    const x = i * 0.47;
    add('red', cyl(0.035, 0.035, 2.25, 5, x, 6.15 + 1.12, 0), mtx);
    const tip = new THREE.ConeGeometry(0.075, 0.32, 5);
    tip.translate(x, 8.42, 0);
    add('red', tip, mtx);
  }
  // taegeuk medallion (painted) with a trident above
  const disc = new THREE.CylinderGeometry(0.52, 0.52, 0.1, 18);
  disc.rotateX(Math.PI / 2); disc.translate(0, 7.95, 0);
  add('dc', disc, mtx, 0.9);
  add('red', cyl(0.04, 0.04, 1.2, 5, 0, 8.9, 0), mtx);
  for (const sx of [-1, 0, 1]) {
    const pr = new THREE.ConeGeometry(0.06, 0.45, 5);
    pr.translate(sx * 0.22, 9.55 + (sx ? -0.12 : 0), 0);
    add('red', pr, mtx);
  }
  add('red', box(0.5, 0.06, 0.06, 0, 9.3, 0), mtx);
}

// ---- 일주문: two massive pillars under a heavy bracketed 팔작 roof
function iljumun(add, mtx, colliders, wx, wz, res) {
  for (const sx of [-1, 1]) {
    add('red', cyl(IJ_R, IJ_R, 4.6, 16, sx * 2.7, 2.3, 0), mtx);
    // round 주초석 set flush (its top 6 cm above the ground)
    add('stone', cyl(0.6, 0.66, 0.3, 16, sx * 2.7, -0.09, 0), mtx);
    colliders.push({ x: wx + sx * 2.7, z: wz, r: polyR(IJ_R, 16) });
  }
  // beams + dense bracket clusters (다포)
  add('dc', box(6.6, 0.45, 0.42, 0, 4.15, 0), mtx, 0.9);
  add('dc', box(7.0, 0.26, 0.58, 0, 4.5, 0), mtx, 0.9);
  for (let x = -3.0; x <= 3.01; x += 0.75) for (let k = 0; k < 3; k++) {
    add('dc', box(0.2, 0.18, 0.7 + k * 0.5, x, 4.75 + k * 0.2, 0), mtx, 0.9);
    add('dc', box(0.45 + k * 0.15, 0.16, 0.2, x, 4.77 + k * 0.2, 0), mtx, 0.9);
  }
  const board = new THREE.BoxGeometry(1.6, 0.62, 0.08); board.translate(0, 4.45, 0.36);
  add('soffit', board, mtx, 0);
  roofParts(add, { A: 4.9, B: 2.5, OUT: 0.55, YE: 5.05, LIFT: 0.6, H: 7.4, XG: 2.9, VB: 0.5 }, res, mtx);
}

// ---- 정자: raised floor on red columns, railing, painted beams, 팔작 roof, stone base and steps
function jeongja(add, mtx, colliders, wx, wz, rot, res) {
  add('stone', box(7.8, 1.2, 6.8, 0, -0.1, 0), mtx);
  add('stone', box(7.8, 0.85, 1.0, 0, -0.2, 3.9), mtx); // full-width lower ledge (one solid footprint, no notch)
  const xs = [-2.8, 0, 2.8], zs = [-2.2, 2.2];
  const cols = [];
  for (const x of xs) for (const z of zs) cols.push([x, z]);
  cols.push([-2.8, 0], [2.8, 0]);
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const [x, z] of cols) {
    add('stone', cyl(0.3, 0.36, 0.35, 8, x, 0.65, z), mtx);
    add('red', cyl(0.17, 0.19, 4.0, 12, x, 0.8 + 2.0, z), mtx);
  }
  // the stone base (7.8 x 6.8) plus its full-width front ledge form one solid footprint
  colliders.push({ type: 'box', x: wx + 0.5 * s, z: wz + 0.5 * c, hx: 3.9, hz: 3.9, yaw: rot });
  // raised wooden floor + railing (gap at the front centre)
  add('wood', box(6.0, 0.18, 4.8, 0, 1.7, 0), mtx, 0.6);
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    add('red', box(0.09, 0.08, len, (x0 + x1) / 2, 2.45, (z0 + z1) / 2, ang), mtx);
    const n = Math.round(len / 0.45);
    for (let i = 1; i < n; i++) add('red', box(0.04, 0.6, 0.04, x0 + ((x1 - x0) * i) / n, 2.1, z0 + ((z1 - z0) * i) / n), mtx);
  };
  rail(-2.8, -2.2, 2.8, -2.2); rail(-2.8, -2.2, -2.8, 2.2); rail(2.8, -2.2, 2.8, 2.2); rail(-2.8, 2.2, -0.7, 2.2); rail(0.7, 2.2, 2.8, 2.2);
  add('dc', box(6.0, 0.32, 0.3, 0, 4.65, 2.2), mtx, 0.9);
  add('dc', box(6.0, 0.32, 0.3, 0, 4.65, -2.2), mtx, 0.9);
  add('dc', box(0.3, 0.32, 4.7, 2.8, 4.65, 0), mtx, 0.9);
  add('dc', box(0.3, 0.32, 4.7, -2.8, 4.65, 0), mtx, 0.9);
  for (const [x, z] of cols) add('dc', box(0.55, 0.3, 0.55, x, 4.95, z), mtx, 0.9);
  const rm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.8, 0));
  roofParts(add, { A: 4.6, B: 3.7, OUT: 0.5, YE: 4.45, LIFT: 0.65, H: 7.0, XG: 2.2, VB: 0.5 }, res, rm);
}

// ---- village houses
function house(add, mtx, kind, rand, res, lattice) {
  const L = 6.5 + rand() * 2.5, D = 3.6 + rand() * 0.8;
  // 창살 on the front: a two-leaf 띠살 door and a 정자살 / 완자살 window; about half the rooms lamp-lit
  if (lattice) {
    const frames = [];
    const fm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, D / 2 + 0.005));
    const lit = rand() < 0.55 ? 0.6 + rand() * 0.5 : 0;
    latticeWindow(lattice, frames, fm, { x: -L / 4 - 0.6, y: 0.36, w: 1.2, h: 1.75, pat: LAT.TTI, glow: lit, leaves: 2, bar: 0x2e2118 });
    latticeWindow(lattice, frames, fm, { x: L / 4 - 0.55, y: 1.15, w: 1.1, h: 0.8, pat: kind === 'tile' ? LAT.WANJA : LAT.GRID, glow: lit * (rand() < 0.7 ? 1 : 0), leaves: 2, bar: 0x2e2118 });
    for (const g of frames) add('wood', g, null, 0.6);
  }
  add('stone', box(L + 0.7, 1.6, D + 0.7, 0, -0.5, 0), mtx);
  add('plaster', box(L, 2.3, D, 0, 1.45, 0), mtx, 0.8);
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) add('wood', box(0.2, 2.35, 0.2, sx * (L / 2 - 0.05), 1.45, sz * (D / 2 + 0.03)), mtx, 0.6);
  add('wood', box(L + 0.1, 0.22, D + 0.1, 0, 2.55, 0), mtx, 0.6);
  if (kind === 'tile') {
    const rm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.25, 0));
    roofParts(add, { A: L / 2 + 1.1, B: D / 2 + 1.0, OUT: 0.35, YE: 2.35, LIFT: 0.35, H: 4.5, XG: L / 2 - 0.6, VB: 0.5 }, res, rm);
  } else {
    // 초가: rounded rice-straw thatch with a rope-net feel (shading comes from the texture-free mat + normals)
    const th = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = th.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, Math.pow(y, 0.8)); }
    th.computeVertexNormals();
    th.scale(L / 2 + 0.9, 1.9, D / 2 + 0.9);
    th.translate(0, 2.5, 0);
    add('thatch', th, mtx, 0);
  }
}

function lowWall(add, colliders, heightAt, x0, z0, x1, z1, cap, inBounds = true) {
  const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const y = heightAt(x, z);
    const mtx = M(x, y, z, ang);
    const h = cap ? 1.25 : 0.85;
    add('rubble', box(0.62, h + 0.4, len / n + 0.03, 0, h / 2 - 0.2, 0), mtx, 0.6);
    if (cap) {
      // continuous gabled cap per section (a prism, not a row of pyramids)
      const sh = new THREE.Shape();
      sh.moveTo(-0.52, 0); sh.lineTo(0.52, 0); sh.lineTo(0.05, 0.3); sh.lineTo(-0.05, 0.3); sh.closePath();
      const c = new THREE.ExtrudeGeometry(sh, { depth: len / n + 0.04, bevelEnabled: false, curveSegments: 1 });
      c.clearGroups(); c.translate(0, h, -(len / n + 0.04) / 2);
      add('wallTile', c, mtx, 0.5);
    }
  }
  // one exact box per wall line (segment boxes are 0.62 wide, long axis = local z, rotated by ang)
  if (inBounds) colliders.push({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: 0.31, hz: len / 2 + 0.015, yaw: ang });
}

export function createStructures(ctx, { heightAt, terrainHeight, mats, colliders, lattice }) {
  const { scene, rand, quality } = ctx;
  const hi = quality.tier === 'high';
  const near = bucketSet(), far = bucketSet();
  const shrubs = [];

  // gates on the path behind the spawn
  {
    const z = SITES.hongsal.z, x = pathX(z);
    hongsalmun(near.add, M(x, heightAt(x, z), z), colliders, x, z);
  }
  {
    const z = SITES.iljumun.z, x = pathX(z);
    iljumun(near.add, M(x, heightAt(x, z) - 0.05, z), colliders, x, z, hi ? 0.6 : 0.4);
    for (const sx of [-1, 1]) shrubs.push({ x: x + sx * (4.5 + rand() * 1.5), z: z + (rand() - 0.5) * 3, h: 1.6 + rand(), slot: 6 });
  }
  // hillside 정자
  {
    const J = SITES.jeongja;
    const y = terrainHeight(J.x, J.z) + 0.55;
    jeongja(near.add, M(J.x, y, J.z, J.rot), colliders, J.x, J.z, J.rot, hi ? 0.55 : 0.35);
    for (let i = 0; i < 6; i++) { const a = rand() * 6.28; const r = J.r + 1 + rand() * 3; shrubs.push({ x: J.x + Math.cos(a) * r, z: J.z + Math.sin(a) * r, h: 1.4 + rand() * 1.4, slot: rand() < 0.5 ? 6 : 4 }); }
  }
  // hamlet
  {
    const V = SITES.village;
    const spots = [];
    for (let tries = 0; spots.length < (hi ? 11 : 8) && tries < 300; tries++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (V.r - 9);
      const x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 11)) continue;
      spots.push({ x, z });
    }
    for (const sp of spots) {
      // orient along the contour (roof ridges follow the slope like a real hillside village)
      const gx = terrainHeight(sp.x + 2, sp.z) - terrainHeight(sp.x - 2, sp.z), gz = terrainHeight(sp.x, sp.z + 2) - terrainHeight(sp.x, sp.z - 2);
      const ang = Math.atan2(gx, gz) + Math.PI / 2 + (rand() - 0.5) * 0.3;
      const y = Math.min(heightAt(sp.x - 2, sp.z), heightAt(sp.x + 2, sp.z), heightAt(sp.x, sp.z - 2), heightAt(sp.x, sp.z + 2)) + 0.25;
      house(far.add, M(sp.x, y, sp.z, ang), rand() < 0.55 ? 'tile' : 'thatch', rand, hi ? 0.32 : 0.22, lattice);
      for (let k = 0; k < 2; k++) shrubs.push({ x: sp.x + (rand() - 0.5) * 12, z: sp.z + (rand() - 0.5) * 12, h: 2 + rand() * 3, slot: [4, 5, 6][Math.floor(rand() * 3)] });
    }
    // village wall (돌담 with tile caps), broken by a gap facing the valley
    const nW = 26;
    for (let i = 0; i < nW; i++) {
      if (i >= 17 && i <= 19) continue;
      const a0 = (i / nW) * Math.PI * 2, a1 = ((i + 1) / nW) * Math.PI * 2;
      const r = V.r - 2;
      lowWall(far.add, colliders, heightAt, V.x + Math.cos(a0) * r, V.z + Math.sin(a0) * r * 0.8, V.x + Math.cos(a1) * r, V.z + Math.sin(a1) * r * 0.8, true, false);
    }
  }
  // field walls (밭담): low dry-stone lines across the field behind and beside the spawn
  const fieldWalls = [
    [[44, 64], [62, 70]], [[-14, 74], [-40, 80]], [[-40, 80], [-58, 98]],
    [[-46, 18], [-50, 50]], [[52, 6], [56, 40]], [[70, 96], [84, 120]], [[24, 102], [36, 110]],
    [[-70, -30], [-58, -60]], [[64, -36], [80, -70]],
  ];
  for (const [[x0, z0], [x1, z1]] of fieldWalls) {
    lowWall(near.add, colliders, heightAt, x0, z0, x1, z1, false);
    for (let k = 0; k < 3; k++) { const t = rand(); shrubs.push({ x: x0 + (x1 - x0) * t + (rand() - 0.5) * 2, z: z0 + (z1 - z0) * t + (rand() - 0.5) * 2, h: 1.2 + rand() * 1.6, slot: rand() < 0.6 ? 6 : 5 }); }
  }

  // mid-ground walled compounds (real-scale halls, gate, walls)
  // temple precinct across the path: walls, 솟을삼문, flanking halls, framing wall corner, far rooflines
  buildTemple(near.add, far.add, lattice, colliders, { terrainHeight, res: hi ? 0.6 : 0.3, resFar: hi ? 0.3 : 0.2, rand });
  // mid-ground open 정자 left of the path with a hanging paper lamp (warm bounce on its columns and beams)
  {
    const J = SITES.midJeongja;
    const y = terrainHeight(J.x, J.z) + 0.55;
    const m = M(J.x, y, J.z, J.rot);
    jeongja(near.add, m, colliders, J.x, J.z, J.rot, hi ? 0.55 : 0.35);
    near.add('wood', box(0.46, 0.08, 0.46, 0, 3.36, 0), m, 0);
    near.add('wood', box(0.46, 0.08, 0.46, 0, 3.94, 0), m, 0);
    near.add('red', box(0.03, 0.62, 0.03, 0, 4.28, 0), m, 0);
    for (let k = 0; k < 4; k++) {
      const pm = m.clone().multiply(new THREE.Matrix4().makeRotationY((k * Math.PI) / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.2));
      lattice.panel(pm, -0.2, 3.4, 0, 0.4, 0.5, LAT.GRID, 1.6);
    }
    const q = new THREE.Vector3(0, 3.6, 0).applyMatrix4(m);
    addBounce(q.x, q.y, q.z, 8, 1.5, 0.45);
  }
  for (const S of [SITES.hallB]) {
    buildCompound(near.add, lattice, colliders, S, terrainHeight(S.x, S.z), hi ? 0.6 : 0.3);
    for (let k = 0; k < 7; k++) {
      // a few low shrubs along the outside of the walls
      const side = Math.floor(rand() * 3), t = rand() * 2 - 1;
      const c = Math.cos(S.rot), s2 = Math.sin(S.rot);
      const lx = side === 0 ? -S.wx - 3 - rand() * 3 : side === 1 ? S.wx + 3 + rand() * 3 : t * S.wx;
      const lz = side === 2 ? -S.wz - 3 - rand() * 3 : t * S.wz;
      shrubs.push({ x: S.x + lx * c + lz * s2, z: S.z - lx * s2 + lz * c, h: 1.1 + rand() * 1.0, slot: 8 }); // low shrubs only (soft, no collider)
    }
  }

  // ---- merge per material
  const matFor = { red: mats.red, stone: mats.terrace, tile: mats.tile, soffit: mats.soffit, ridge: mats.roofRidge, dc: mats.dancheong, wood: mats.wood, plaster: mats.plaster, thatch: mats.thatch, rubble: mats.rubble, wallTile: mats.wallTile };
  const build = (set, tag, shadow) => {
    for (const [k, list] of Object.entries(set.b)) {
      if (!list.length) continue;
      const geo = merge(list);
      const mesh = new THREE.Mesh(geo, matFor[k]);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.name = `struct_${tag}_${k}`;
      scene.add(mesh);
    }
  };
  build(near, 'near', true);
  build(far, 'far', false);
  return { shrubs };
}
