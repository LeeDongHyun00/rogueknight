// Walled compound at real scale: a courtyard (돌담 with tile caps) entered by a 솟을삼문 (three-bay gate with
// a raised centre roof, doors shut) and a hall on its 기단 (see temple.js buildHall).
// Everything goes into the caller's per-material buckets (one merged draw per material).
// Colliders: one box per wall line, the gate's door line as a box, round gate columns as circles. The
// courtyard is closed, so the hall itself is never reachable and needs none.
import * as THREE from 'three';
import { box, cyl as cylBase } from './geom.js';
import { buildKoreanRoof } from './pavilion.js';
import { buildHall, hallLayout } from './temple.js';

const UP = new THREE.Vector3(0, 1, 0);
const cyl = (rt, rb, h, segs, x = 0, y = 0, z = 0) => cylBase(rt, rb, h, segs, x, y - h / 2, z);
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;
const GATE_COL_R = 0.22;

function roofParts(add, params, res, mtx) {
  const roof = buildKoreanRoof(params, res);
  for (const g of roof.top) add('tile', g, mtx, 0);
  for (const g of roof.under) add('soffit', g, mtx, 0);
  for (const g of roof.ridges) add('ridge', g, mtx, 0.5);
  for (const g of roof.gables) add('wood', g, mtx, 0.6);
}

// straight 돌담 run along local x from x0 to x1 at z (tile-capped), in the compound frame
function wallRun(add, mtx, x0, x1, z, along = 'x') {
  const len = Math.abs(x1 - x0), n = Math.max(1, Math.round(len / 2.4)), H = 2.0;
  for (let i = 0; i < n; i++) {
    const c = Math.min(x0, x1) + ((i + 0.5) * len) / n, sl = len / n + 0.02;
    const body = along === 'x' ? box(sl, H + 0.4, 0.62, c, H / 2 - 0.2, z) : box(0.62, H + 0.4, sl, z, H / 2 - 0.2, c);
    add('rubble', body, mtx, 0.6);
  }
  // one continuous gabled tile cap (기와 담장 지붕) along the whole run: eave board + ridge prism + ridge bead
  const sh = new THREE.Shape();
  sh.moveTo(-0.52, 0); sh.lineTo(0.52, 0); sh.lineTo(0.05, 0.3); sh.lineTo(-0.05, 0.3); sh.closePath();
  const cap = new THREE.ExtrudeGeometry(sh, { depth: len + 0.1, bevelEnabled: false, curveSegments: 1 });
  cap.clearGroups(); cap.translate(0, H, -(len + 0.1) / 2);
  const eave = new THREE.BoxGeometry(1.04, 0.07, len + 0.1); eave.translate(0, H + 0.0, 0);
  const ridge = new THREE.BoxGeometry(0.16, 0.1, len + 0.14); ridge.translate(0, H + 0.33, 0);
  const mid = (x0 + x1) / 2;
  for (const g of [cap, eave, ridge]) {
    if (along === 'x') g.rotateY(Math.PI / 2);
    g.translate(along === 'x' ? mid : z, 0, along === 'x' ? z : mid);
    add('wallTile', g, mtx, 0.5);
  }
}

export function buildCompound(add, lattice, colliders, site, ground, res) {
  const { x: X, z: Z, rot, wx, wz } = site;
  const mtx = new THREE.Matrix4().compose(new THREE.Vector3(X, ground, Z), new THREE.Quaternion().setFromAxisAngle(UP, rot), new THREE.Vector3(1, 1, 1));
  const c = Math.cos(rot), s = Math.sin(rot);
  const toW = (lx, lz) => [X + lx * c + lz * s, Z - lx * s + lz * c];
  const boxCol = (lx, lz, hx, hz) => { const [x, z] = toW(lx, lz); colliders.push({ type: 'box', x, z, hx, hz, yaw: rot }); };

  // ---- walls: sides run past the corners so the enclosure is closed
  const GW = 4.3; // gate half-width
  wallRun(add, mtx, -wz - 0.31, wz + 0.31, -wx, 'z');
  wallRun(add, mtx, -wz - 0.31, wz + 0.31, wx, 'z');
  wallRun(add, mtx, -wx, wx, -wz, 'x');
  wallRun(add, mtx, -wx, -GW, wz, 'x');
  wallRun(add, mtx, GW, wx, wz, 'x');
  boxCol(-wx, 0, 0.31, wz + 0.31 + 0.01);
  boxCol(wx, 0, 0.31, wz + 0.31 + 0.01);
  boxCol(0, -wz, wx + 0.01, 0.31);
  boxCol(-(wx + GW) / 2, wz, (wx - GW) / 2 + 0.01, 0.31);
  boxCol((wx + GW) / 2, wz, (wx - GW) / 2 + 0.01, 0.31);

  // ---- 솟을삼문 gate on the front wall line (doors shut)
  {
    const gm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, wz));
    const cx = [-GW, -1.7, 1.7, GW], cz = [-1.3, 0, 1.3];
    add('stone', box(2 * GW + 1.0, 0.4, 3.6, 0, -0.14, 0), gm, 0.45); // flush base (top 6 cm above ground)
    for (const x of cx) for (const z of cz) {
      const tall = Math.abs(x) < 2 ? 4.4 : 3.8;
      add('red', cyl(GATE_COL_R, GATE_COL_R, tall, 16, x, tall / 2, z), gm, 0.6);
      const [wxp, wzp] = toW(x, wz + z);
      colliders.push({ x: wxp, z: wzp, r: polyR(GATE_COL_R, 16) });
    }
    // door line: threshold, side panels, two shut red door leaves with studs, lintels
    add('wood', box(2 * GW, 0.26, 0.3, 0, 0.13, 0), gm, 0.6);
    for (const sx of [-1, 1]) {
      add('plaster', box(GW - 1.7 - 0.4, 2.9, 0.26, sx * (GW + 1.7) / 2, 1.71, 0), gm, 0.8);
      add('wood', box(GW - 1.7, 0.18, 0.3, sx * (GW + 1.7) / 2, 3.2, 0), gm, 0.6);
    }
    add('red', box(3.4 - 0.44, 3.5, 0.12, 0, 0.26 + 1.75, 0), gm, 0.6);
    add('wood', box(0.05, 3.5, 0.14, 0, 2.01, 0), gm, 0.6);
    add('wood', box(3.4, 0.22, 0.3, 0, 3.86, 0), gm, 0.6);
    for (const sz of [-1, 1]) for (const x of [-0.7, 0.7]) for (const y of [0.9, 1.9, 2.9]) add('wallTile', box(0.12, 0.12, 0.04, x, y, sz * 0.07), gm, 0);
    colliders.push((() => { const [x, z] = toW(0, wz); return { type: 'box', x, z, hx: GW, hz: 0.15, yaw: rot }; })());
    // beams + roofs: tall centre roof, lower side roofs
    for (const z of cz) if (z) { add('dc', box(2 * GW + 0.4, 0.32, 0.28, 0, 3.75, z), gm, 0.9); add('dc', box(3.8, 0.32, 0.28, 0, 4.36, z), gm, 0.9); }
    for (const x of cx) add('dc', box(0.28, 0.3, 2.9, x, Math.abs(x) < 2 ? 4.4 : 3.8, 0), gm, 0.9);
    roofParts(add, { A: 2.75, B: 2.55, OUT: 0.4, YE: 4.75, LIFT: 0.45, H: 6.9, XG: 1.4, VB: 0.5 }, res, gm);
    for (const sx of [-1, 1]) roofParts(add, { A: 1.75, B: 2.3, OUT: 0.3, YE: 4.05, LIFT: 0.3, H: 5.55, XG: 0.7, VB: 0.5 }, res * 0.7, gm.clone().multiply(new THREE.Matrix4().makeTranslation(sx * 3.05, 0, 0)));
  }

  // ---- hall on its 기단 towards the back of the courtyard, facing the gate
  const L = hallLayout(site);
  const hm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -wz + 1.81 - L.pz0));
  buildHall(add, lattice, hm, site, res);
}

// rectangle (world) a compound occupies, for terrain pads, crop/forest clearing and prop exclusion
export function compoundRect(site, margin = 0) {
  return { x: site.x, z: site.z, hx: site.wx + 0.31 + margin, hz: site.wz + 1.6 + 0.31 + margin };
}
export function inCompound(sites, x, z, margin = 0) {
  return sites.some((s) => { const r = compoundRect(s, margin); return Math.abs(x - r.x) < r.hx && Math.abs(z - r.z) < r.hz; });
}
