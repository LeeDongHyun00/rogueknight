// Mid-ground temple / palace compounds at real scale: a walled courtyard (돌담 with tile caps) entered by a
// 솟을삼문 (three-bay gate with a raised centre roof, doors shut), and a hall on a granite plinth (기단) with
// red columns, painted 단청 beams and bracket sets (다포), warm-lit 창살 lattice in every bay and deep 팔작
// roofs — single storey or 중층 (two storeys: a skirt roof below the upper hall).
// Everything goes into the caller's per-material buckets (one merged draw per material).
// Colliders: one box per wall line, the gate's door line as a box, round gate columns as circles. The
// courtyard is closed, so the hall itself is never reachable and needs none.
import * as THREE from 'three';
import { box, cyl as cylBase } from './geom.js';
import { buildKoreanRoof } from './pavilion.js';
import { latticeBay, LAT } from './lattice.js';

const UP = new THREE.Vector3(0, 1, 0);
const cyl = (rt, rb, h, segs, x = 0, y = 0, z = 0) => cylBase(rt, rb, h, segs, x, y - h / 2, z);
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;
const GATE_COL_R = 0.22;

function roofParts(add, params, res, mtx) {
  const roof = buildKoreanRoof(params, res);
  for (const g of roof.top) add('tile', g, mtx, 0);
  for (const g of roof.under) add('soffit', g, mtx, 0);
  for (const g of roof.ridges) add('ridge', g, mtx, 0.5);
  for (const g of roof.gables) add('red', g, mtx, 0.6);
}

// perimeter columns, beams, bracket sets and lattice bays of one storey (local: centre at origin, y0 = floor)
function storey(add, lattice, mtx, { hx, hz, bay, y0, colH, colR, glow, front = 'tti', side = 'bit', baseStone = true, sill = 0.44, segs = 14 }) {
  const nx = Math.round((2 * hx) / bay), nz = Math.round((2 * hz) / bay);
  const xs = Array.from({ length: nx + 1 }, (_, i) => -hx + i * bay), zs = Array.from({ length: nz + 1 }, (_, j) => -hz + j * bay);
  const cols = [];
  for (const x of xs) for (const z of zs) if (Math.abs(Math.abs(x) - hx) < 1e-3 || Math.abs(Math.abs(z) - hz) < 1e-3) cols.push([x, z]);
  const cy0 = y0 + (baseStone ? 0.3 : 0);
  for (const [x, z] of cols) {
    if (baseStone) add('stone', cyl(colR + 0.17, colR + 0.17, 0.3, Math.min(12, segs), x, y0 + 0.15, z), mtx);
    add('red', cyl(colR * 0.92, colR, colH, segs, x, cy0 + colH / 2, z), mtx, 0.6);
  }
  const top = cy0 + colH;
  // 창방 / 평방 beams (painted) all round
  for (const z of [-hz, hz]) { add('dc', box(2 * hx + 0.5, 0.42, 0.34, 0, top - 0.21, z), mtx, 0.9); add('dc', box(2 * hx + 0.9, 0.24, 0.46, 0, top + 0.12, z * 1.01), mtx, 0.9); }
  for (const x of [-hx, hx]) { add('dc', box(0.34, 0.42, 2 * hz + 0.5, x, top - 0.21, 0), mtx, 0.9); add('dc', box(0.46, 0.24, 2 * hz + 0.9, x * 1.01, top + 0.12, 0), mtx, 0.9); }
  // 다포 bracket clusters: over every column and between them, three tiers stepping outward
  const cluster = (x, z, nxn, nzn) => {
    for (let k = 0; k < (segs >= 14 ? 3 : 2); k++) {
      const len = 0.6 + k * 0.42, y = top + 0.34 + k * 0.2;
      add('dc', box(nxn ? len : 0.2, 0.17, nzn ? len : 0.2, x + nxn * k * 0.16, y, z + nzn * k * 0.16), mtx, 0.9);
      add('dc', box(nxn ? 0.2 : 0.42 + k * 0.14, 0.15, nzn ? 0.2 : 0.42 + k * 0.14, x + nxn * k * 0.16, y + 0.02, z + nzn * k * 0.16), mtx, 0.9);
    }
  };
  for (const x of xs) { cluster(x, hz, 0, 1); cluster(x, -hz, 0, -1); }
  for (const z of zs) { cluster(hx, z, 1, 0); cluster(-hx, z, -1, 0); }
  for (let i = 0; i < nx; i++) { const x = xs[i] + bay / 2; cluster(x, hz, 0, 1); cluster(x, -hz, 0, -1); }
  for (let j = 0; j < nz; j++) { const z = zs[j] + bay / 2; cluster(hx, z, 1, 0); cluster(-hx, z, -1, 0); }
  // lattice bays (frames are red woodwork)
  const frames = [];
  const faces = [
    { rot: 0, o: [0, hz], span: xs, pat: front, g: (i, n) => (Math.abs(i - (n - 1) / 2) < 1.01 ? glow : glow * 0.55) },
    { rot: Math.PI, o: [0, -hz], span: xs.slice().reverse().map((x) => -x), pat: 'tti', g: () => glow * 0.35 },
    { rot: Math.PI / 2, o: [hx, 0], span: zs.slice().reverse().map((z) => -z), pat: side, g: () => glow * 0.5 },
    { rot: -Math.PI / 2, o: [-hx, 0], span: zs, pat: side, g: () => glow * 0.5 },
  ];
  for (const f of faces) {
    const fm = mtx.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(f.o[0], 0, f.o[1]), new THREE.Quaternion().setFromAxisAngle(UP, f.rot), new THREE.Vector3(1, 1, 1)));
    const n = f.span.length - 1;
    for (let i = 0; i < n; i++) {
      const a = Math.min(f.span[i], f.span[i + 1]), b = Math.max(f.span[i], f.span[i + 1]);
      const gl = f.g(i, n);
      latticeBay(lattice, frames, fm, { x0: a + colR, x1: b - colR, y0, y1: top - 0.42, sill, pat: f.pat === 'bit' ? LAT.BIT : LAT.TTI, tpat: LAT.WANJA, glow: gl, tglow: gl * 0.8, bar: 0x4a1c14 });
    }
  }
  for (const g of frames) add('red', g, null, 0.6);
  return top;
}

// a 기단 plinth with a front stair (local: hall centre at origin, ground y = 0, top at P)
function plinth(add, mtx, hx, hz, P) {
  add('stone', box(2 * hx, P + 0.5, 2 * hz, 0, (P - 0.5) / 2, 0), mtx, 0.45);
  add('stone', box(2 * hx + 0.12, 0.16, 2 * hz + 0.12, 0, P - 0.08, 0), mtx, 0.45);
  const n = Math.max(3, Math.round(P / 0.18)), tread = 0.32, w = 4.2;
  for (let k = 0; k < n; k++) {
    const top = (P * (k + 1)) / (n + 1), d = (n - k) * tread;
    add('stone', box(w, top + 0.3, d, 0, (top - 0.3) / 2, hz + d / 2), mtx, 0.45);
  }
  for (const sx of [-1, 1]) add('stone', box(0.4, P + 0.2, n * tread + 0.1, sx * (w / 2 + 0.2), (P + 0.2) / 2 - 0.1, hz + (n * tread) / 2), mtx, 0.45);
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

  // ---- hall on its plinth, towards the back of the courtyard
  const { nx, nz, bay, P, storeys } = site;
  const hx = (nx * bay) / 2, hz = (nz * bay) / 2;
  const hzP = hz + 1.4;
  const hallZ = -wz + 0.31 + hzP + 1.8;
  const hm = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, hallZ));
  plinth(add, hm, hx + 1.4, hzP, P);
  const fm = hm.clone().multiply(new THREE.Matrix4().makeTranslation(0, P, 0));
  const colH = storeys > 1 ? 4.3 : 4.8;
  const top = storey(add, lattice, fm, { segs: res >= 0.5 ? 14 : 8, hx, hz, bay, y0: 0, colH, colR: 0.3, glow: site.glow ?? 0.9 });
  if (storeys > 1) {
    const YE = top + 0.95;
    const hxu = hx - bay / 2, hzu = hz - bay / 2;
    roofParts(add, { A: hx + 2.3, B: hz + 2.2, OUT: 0.55, YE, LIFT: 0.75, H: YE + 4.4, XG: Math.max(1, hxu - 2.4), VB: 0.5 }, res, fm);
    // upper hall rises through the skirt roof; its lower part hides behind the tiles
    const y0u = YE + 1.25;
    const topU = storey(add, lattice, fm, { segs: res >= 0.5 ? 14 : 8, hx: hxu, hz: hzu, bay, y0: y0u, colH: 3.3, colR: 0.27, glow: (site.glow ?? 0.9) * 0.85, baseStone: false, sill: 0.6 });
    // hidden core: closes the upper storey down to the skirt roof
    add('plaster', box(2 * hxu - 0.2, y0u - top + 0.2, 2 * hzu - 0.2, 0, (y0u + top) / 2, 0), fm, 0.8);
    const YEu = topU + 0.95;
    roofParts(add, { A: hxu + 2.5, B: hzu + 2.4, OUT: 0.62, YE: YEu, LIFT: 0.95, H: YEu + 5.4, XG: Math.max(1.2, hxu - 2.0), VB: 0.5 }, res, fm);
  } else {
    const YE = top + 0.95;
    roofParts(add, { A: hx + 2.5, B: hz + 2.4, OUT: 0.62, YE, LIFT: 0.95, H: YE + 5.8, XG: Math.max(1.2, hx - 3.0), VB: 0.5 }, res, fm);
  }
}

// rectangle (world) a compound occupies, for terrain pads, crop/forest clearing and prop exclusion
export function compoundRect(site, margin = 0) {
  return { x: site.x, z: site.z, hx: site.wx + 0.31 + margin, hz: site.wz + 1.6 + 0.31 + margin };
}
export function inCompound(sites, x, z, margin = 0) {
  return sites.some((s) => { const r = compoundRect(s, margin); return Math.abs(x - r.x) < r.hx && Math.abs(z - r.z) < r.hz; });
}
