// 누각 pavilion on a raised granite terrace (기단) with steps and balustrade. Red columns, dancheong beams and
// bracket sets (공포), deep concave 팔작 (hip-and-gable) giwa roof: eaves curve outward (안허리곡) and lift toward
// the corners (앙곡), white-mortared ridges, gable walls, round tile ends (막새) and rafters under the eaves.
import * as THREE from 'three';
import { prep, merge, box, cyl, planarUV } from './geom.js';
import { TERRACE, STEPS, PAVILION } from './config.js';
import { latticeBay, LAT } from './lattice.js';
import { addBounce } from './bounce.js';

const COL_STONE_R = 0.45;
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;

// ---- roof surface definition (local coords: y up from the pavilion floor, z>0 = front/plaza side)
const PAV_ROOF = { A: 10.6, B: 6.7, OUT: 0.65, YE: 4.7, LIFT: 0.95, H: 9.3, XG: 5.6, VB: 0.5, LP: 4 };
// LP: exponent of the eave lift along the eave (4 = lift held to the corners; ~2.4 = the long, gradual
// Korean 앙곡 that starts near mid-eave and sweeps up hard into the 추녀 corners)
let A = 10.6, B = 6.7, OUT = 0.65, YE = 4.7, LIFT = 0.95, H = 9.3, XG = 5.6, VB = 0.5, LP = 4, RES = 1;
const rs = (n) => Math.max(2, Math.round(n * RES));
const prof = (v) => 0.28 * v + 0.72 * v * v; // concave: shallow at the eaves, steep near the ridge

function frontPt(t, v, out = new THREE.Vector3()) {
  const w = Math.min(v / VB, 1);
  const ye = YE + LIFT * Math.abs(t) ** LP;
  const xe = t * A + OUT * t ** 3;
  out.set(xe * (1 - w) + t * XG * w, ye + (H - ye) * prof(v), (B + OUT * t * t) * (1 - v));
  return out;
}
function sidePt(s, v, out = new THREE.Vector3()) {
  // v in [0, VB]
  const w = v / VB;
  const ye = YE + LIFT * Math.abs(s) ** LP;
  out.set((A + OUT * s * s) * (1 - w) + XG * w, ye + (H - ye) * prof(v), (s * B + OUT * s ** 3) * (1 - v));
  return out;
}

function gridSurface(fn, nu, nv, uvFn, flip = false) {
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    fn(i / nu, j / nv, p);
    pos.push(p.x, p.y, p.z);
    const [u, v] = uvFn(i / nu, j / nv, p);
    uv.push(u, v);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// mirror a geometry (scale -1 on an axis) and fix winding
function mirrored(g, axis) {
  const m = g.clone();
  const s = new THREE.Vector3(1, 1, 1); s[axis] = -1;
  m.scale(s.x, s.y, s.z);
  const idx = m.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  m.computeVertexNormals();
  return m;
}

// sweep a rectangle (w x h) along a polyline of points; the section stays upright (y) and follows the path
function sweepRect(pts, w, h) {
  const pos = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tan = b.clone().sub(a).normalize();
    const side = new THREE.Vector3().crossVectors(tan, up).normalize();
    const p = pts[i];
    const c = [side.clone().multiplyScalar(-w / 2), side.clone().multiplyScalar(w / 2)];
    pos.push(...p.clone().add(c[0]).toArray(), ...p.clone().add(c[1]).toArray(), ...p.clone().add(c[1]).addScaledVector(up, h).toArray(), ...p.clone().add(c[0]).addScaledVector(up, h).toArray());
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const o = i * 4, n = o + 4;
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      idx.push(o + k, o + k1, n + k1, o + k, n + k1, n + k);
    }
  }
  // caps
  const last = (pts.length - 1) * 4;
  idx.push(0, 2, 1, 0, 3, 2, last, last + 1, last + 2, last, last + 2, last + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  return ng;
}

function buildRoof() {
  const tileW = 2.4, slopeL = 2.0;
  const front = gridSurface((u, v, p) => frontPt(u * 2 - 1, v, p), rs(28), rs(14), (u, v, p) => [p.x / tileW, v * 7.5 / slopeL]);
  const side = gridSurface((u, v, p) => sidePt(u * 2 - 1, v * VB, p), rs(18), rs(8), (u, v, p) => [p.z / tileW, v * VB * 7.5 / slopeL], true);
  const top = [front, mirrored(front, 'z'), side, mirrored(side, 'x')];
  // underside (painted soffit), offset down and flipped
  const T = 0.3 * Math.min(1, A / 8);
  const frontU = gridSurface((u, v, p) => { frontPt(u * 2 - 1, v, p); p.y -= T; }, rs(28), rs(10), () => [0, 0], true);
  const sideU = gridSurface((u, v, p) => { sidePt(u * 2 - 1, v * VB, p); p.y -= T; }, rs(18), rs(6), () => [0, 0]);
  const under = [frontU, mirrored(frontU, 'z'), sideU, mirrored(sideU, 'x')];
  // fascia strip along the eave
  const eave = [];
  const q = new THREE.Vector3();
  const ne1 = rs(20), ne2 = rs(12);
  for (let i = 0; i <= 2 * ne1; i++) eave.push(frontPt(i / ne1 - 1, 0, q).clone());
  for (let i = 1; i <= 2 * ne2; i++) { const s = 1 - i / ne2; eave.push(sidePt(s, 0, q).clone()); }
  const fpos = [], fidx = [];
  const ring = [...eave, ...eave.map((p) => new THREE.Vector3(-p.x, p.y, -p.z)).slice(1)];
  ring.forEach((p, i) => { fpos.push(p.x, p.y, p.z, p.x, p.y - T - 0.02, p.z); if (i) { const a = (i - 1) * 2; fidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const fascia = new THREE.BufferGeometry();
  fascia.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
  fascia.setIndex(fidx);
  fascia.computeVertexNormals();
  under.push(fascia);

  // gable walls (합각) at x = ±(XG - 0.18)
  const gpos = [];
  const verge = [];
  for (let i = 0; i <= 10; i++) { const v = VB + (1 - VB) * (i / 10); verge.push(frontPt(1, v, new THREE.Vector3()).clone()); }
  const ySideMid = sidePt(0, VB, new THREE.Vector3()).y;
  const poly = [new THREE.Vector3(0, ySideMid - 0.35, -verge[0].z + 0.08), new THREE.Vector3(0, ySideMid - 0.35, verge[0].z - 0.08)];
  for (const p of verge) poly.push(new THREE.Vector3(0, p.y - 0.12, Math.max(p.z - 0.08, 0)));
  for (let i = verge.length - 2; i >= 0; i--) poly.push(new THREE.Vector3(0, verge[i].y - 0.12, -Math.max(verge[i].z - 0.08, 0)));
  const ctr = new THREE.Vector3(0, (ySideMid + H) / 2, 0);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    gpos.push(ctr.x, ctr.y, ctr.z, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
  gable.computeVertexNormals();
  const gR = gable.clone(); gR.translate(XG - 0.2, 0, 0);
  const gL = gable.clone(); gL.scale(-1, 1, 1); gL.translate(-(XG - 0.2), 0, 0);
  // double-sided via both windings
  const flipG = (g) => { const c = g.clone(); const a = c.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } c.computeVertexNormals(); return c; };
  const gables = [gR, flipG(gR), gL, flipG(gL)];

  // ridges: main ridge (용마루), hip ridges (추녀마루) and verge ridges (내림마루)
  const ridges = [];
  const main = [];
  for (let i = 0; i <= 16; i++) { const x = -XG - 0.5 + ((2 * XG + 1) * i) / 16; const k = Math.abs(x) / (XG + 0.5); main.push(new THREE.Vector3(x, H - 0.05 + 0.32 * k ** 5, 0)); }
  const rk = A >= 10 ? 1 : 0.45 + A / 20;
  ridges.push(sweepRect(main, 0.5 * rk, 0.62 * rk));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const hip = [];
    for (let i = 0; i <= 12; i++) { const v = VB * (1 - i / 12); const p = frontPt(sx, v, new THREE.Vector3()); p.z *= sz; hip.push(p.add(new THREE.Vector3(0, -0.02, 0))); }
    // upturned end beyond the corner
    const c = hip[hip.length - 1], d = hip[hip.length - 2];
    const dir = c.clone().sub(d).normalize();
    hip.push(c.clone().addScaledVector(dir, 0.45 * rk).add(new THREE.Vector3(0, 0.22 * rk, 0)));
    ridges.push(sweepRect(hip, 0.32 * rk, 0.36 * rk));
    const vg = verge.map((p) => new THREE.Vector3(sx * (XG + 0.05), p.y - 0.02, p.z * sz));
    ridges.push(sweepRect(vg.reverse(), 0.26 * rk, 0.3 * rk));
  }
  // ridge-end ornaments (취두)
  for (const sx of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.55 * rk, 1.0 * rk, 0.62 * rk);
    g.translate(sx * (XG + 0.55 * rk), H + 0.75 * rk, 0);
    ridges.push(g);
  }
  return { top, under, gables, ridges };
}

// Build a 팔작 roof with other proportions (gates, small pavilions, village houses). res scales tessellation.
export function buildKoreanRoof(params, res = 1) {
  const keep = { A, B, OUT, YE, LIFT, H, XG, VB, LP, RES };
  ({ A, B, OUT, YE, LIFT, H, XG, VB, LP } = { ...PAV_ROOF, ...params });
  RES = res;
  try { return buildRoof(); } finally { ({ A, B, OUT, YE, LIFT, H, XG, VB, LP, RES } = keep); }
}

function bracketsAndBeams() {
  const dc = [];
  const colTop = 4.0;
  const xs = [-8, 8], zs = [-4, 4];
  // 창방/평방 beams along the perimeter (u along length -> dancheong repeat per bay)
  const beam = (len, along, x, z, y, h, d) => {
    const g = along === 'x' ? new THREE.BoxGeometry(len, h, d) : new THREE.BoxGeometry(d, h, len);
    const uv = g.attributes.uv; const n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getY(i)) > 0.5 ? 0 : 1; uv.setXY(i, uv.getX(i) * (len / 4) * ax + (1 - ax) * 0.02, uv.getY(i) * 0.95 + 0.02); }
    g.translate(x, y, z);
    return g;
  };
  for (const z of zs) { dc.push(beam(16.8, 'x', 0, z, colTop - 0.25, 0.42, 0.34)); dc.push(beam(17.2, 'x', 0, z * 1.01, colTop + 0.12, 0.24, 0.46)); }
  for (const x of xs) { dc.push(beam(8.8, 'z', x, 0, colTop - 0.25, 0.42, 0.34)); dc.push(beam(9.2, 'z', x * 1.005, 0, colTop + 0.12, 0.24, 0.46)); }
  // bracket sets every 2 m along the perimeter, projecting outward in 3 tiers
  const sets = [];
  for (let x = -8; x <= 8.01; x += 2) { sets.push([x, 4, 0, 1]); sets.push([x, -4, 0, -1]); }
  for (let z = -2; z <= 2.01; z += 2) { sets.push([8, z, 1, 0]); sets.push([-8, z, -1, 0]); }
  for (const [x, z, nx, nz] of sets) {
    for (let k = 0; k < 3; k++) {
      const len = 0.7 + k * 0.45, y = colTop + 0.34 + k * 0.2;
      const g = nx ? new THREE.BoxGeometry(len, 0.19, 0.2) : new THREE.BoxGeometry(0.2, 0.19, len);
      g.translate(x + nx * (len / 2 - 0.2), y, z + nz * (len / 2 - 0.2));
      dc.push(g);
      const cross = nx ? new THREE.BoxGeometry(0.2, 0.17, 0.5 + k * 0.25) : new THREE.BoxGeometry(0.5 + k * 0.25, 0.17, 0.2);
      cross.translate(x + nx * (k * 0.35), y + 0.02, z + nz * (k * 0.35));
      dc.push(cross);
    }
  }
  // 현판 name board under the front eave
  const board = new THREE.BoxGeometry(2.2, 0.8, 0.08);
  board.translate(0, colTop + 0.95, 4.55);
  return { dc, board };
}

export function createPavilion(ctx, { heightAt, terrainHeight, stoneMat, colliders, plazaH, terraceTop, lattice }) {
  const { scene } = ctx;
  const T = new THREE.Group();
  T.name = 'pavilion';
  const cx = PAVILION.cx, cz = PAVILION.cz;

  // ---------- terrace, steps, balustrade (granite)
  const stone = [];
  const tH = terraceTop - (plazaH - 0.8);
  // body + flush cap slab, split at the stair opening (each face section then stands on its own ground)
  const tz0 = TERRACE.z0, tz1 = TERRACE.z1;
  for (const [a, b] of [[TERRACE.x0, STEPS.x0], [STEPS.x0, STEPS.x1], [STEPS.x1, TERRACE.x1]]) {
    const ov0 = a === TERRACE.x0 ? 0.015 : 0, ov1 = b === TERRACE.x1 ? 0.015 : 0;
    stone.push(box(b - a, tH, tz1 - tz0, (a + b) / 2, plazaH - 0.8 + tH / 2, (tz0 + tz1) / 2));
    const ovF = a === STEPS.x0 ? 0 : 0.015; // flush over the stairs
    stone.push(box(b - a + ov0 + ov1, 0.14, tz1 - tz0 + 0.015 + ovF, (a + b + ov1 - ov0) / 2, terraceTop - 0.07, (tz0 + tz1 - 0.015 + ovF) / 2));
  }
  const stepD = (STEPS.z1 - STEPS.z0) / STEPS.n;
  for (let k = 0; k < STEPS.n; k++) {
    const top = plazaH + (TERRACE.h * (k + 1)) / (STEPS.n + 1);
    const z1 = STEPS.z1 - k * stepD;
    stone.push(box(STEPS.x1 - STEPS.x0, top - plazaH + 0.4, z1 - STEPS.z0, (STEPS.x0 + STEPS.x1) / 2, (top + plazaH - 0.4) / 2, (STEPS.z0 + z1) / 2));
  }
  // step side walls (소맷돌)
  for (const sx of [STEPS.x0 - 0.25, STEPS.x1 + 0.25]) {
    const g = new THREE.BoxGeometry(0.5, 1, STEPS.z1 - STEPS.z0 + 0.2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getZ(i) > 0 ? 0.25 : TERRACE.h + 0.5); else p.setY(i, -0.4);
    g.computeVertexNormals();
    g.translate(sx, plazaH, (STEPS.z0 + STEPS.z1) / 2);
    stone.push(g);
  }
  // balustrade posts + rail along the terrace edge (front edge leaves the steps open)
  const railY = terraceTop;
  const edges = [
    [[TERRACE.x0 + 0.3, TERRACE.z1 - 0.3], [STEPS.x0 - 0.3, TERRACE.z1 - 0.3]],
    [[STEPS.x1 + 0.3, TERRACE.z1 - 0.3], [TERRACE.x1 - 0.3, TERRACE.z1 - 0.3]],
    [[TERRACE.x0 + 0.3, TERRACE.z0 + 0.3], [TERRACE.x0 + 0.3, TERRACE.z1 - 0.3]],
    [[TERRACE.x1 - 0.3, TERRACE.z0 + 0.3], [TERRACE.x1 - 0.3, TERRACE.z1 - 0.3]],
    [[TERRACE.x0 + 0.3, TERRACE.z0 + 0.3], [TERRACE.x1 - 0.3, TERRACE.z0 + 0.3]],
  ];
  for (const [[x0, z0], [x1, z1]] of edges) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      // 난간동자 posts with a small cap; all parts share one 0.22 m wide plane so the edge collider is exact
      stone.push(box(0.22, 0.85, 0.22, x, railY + 0.42, z));
      stone.push(box(0.22, 0.12, 0.22, x, railY + 0.9, z));
      stone.push(box(0.16, 0.06, 0.16, x, railY + 0.99, z));
    }
    const ang = Math.atan2(x1 - x0, z1 - z0);
    stone.push(box(0.22, 0.12, len, (x0 + x1) / 2, railY + 0.7, (z0 + z1) / 2, ang));
    // solid 하인방 base rail from the floor up (the edge reads as one continuous kerb at foot height)
    stone.push(box(0.22, 0.3, len, (x0 + x1) / 2, railY + 0.15, (z0 + z1) / 2, ang));
  }
  // pavilion stone platform + column bases
  const fy = terraceTop;
  stone.push(box(PAVILION.hx * 2, PAVILION.floorH, PAVILION.hz * 2, cx, fy + PAVILION.floorH / 2, cz));
  const cols = [];
  for (const x of PAVILION.colsX) for (const z of PAVILION.colsZ) if (Math.abs(x) === 8 || Math.abs(z) === 4) cols.push([x, z]);
  // 주초석: round, plumb column bases (their circle is the column's collider)
  for (const [x, z] of cols) stone.push(cyl(COL_STONE_R, COL_STONE_R, 0.3, 16, cx + x, fy + PAVILION.floorH, cz + z));
  const stoneGeo = merge(stone.map((g) => planarUV(prep(g), 0.45)));
  const stoneMesh = new THREE.Mesh(stoneGeo, stoneMat.terrace);
  stoneMesh.castShadow = true; stoneMesh.receiveShadow = true;
  T.add(stoneMesh);

  // ---------- red woodwork: columns, floor rails, gable walls
  const base = fy + PAVILION.floorH + 0.3;
  // lamp-lit interior: warm bounce on the columns, brackets and dancheong eaves (the composition's lit focal point)
  for (const sx of [-1, 1]) addBounce(cx + sx * 4.5, base + 1.9, cz + 0.5, 11, 1.6, 0.35);
  const red = [];
  for (const [x, z] of cols) {
    const g = new THREE.CylinderGeometry(0.25, 0.28, 4.0 - 0.3 + 0.05, 16);
    g.translate(cx + x, base + (3.75) / 2, cz + z);
    red.push(g);
  }
  // 창살: 분합문 lattice doors in every perimeter bay except the two open entrance bays at the front centre,
  // 완자살 transoms all round; the back room is lamp-lit, so its paper glows through the open front
  if (lattice) {
    const y0 = fy + PAVILION.floorH, y1 = base + 3.24;
    const sides = [
      { o: [cx, cz + 4], rot: 0, pts: [-8, -4, 0, 4, 8].map((x) => [cx + x, cz + 4]), kind: (i) => (i === 1 || i === 2 ? 'open' : 'tti') },
      { o: [cx, cz - 4], rot: Math.PI, pts: [-8, -4, 0, 4, 8].map((x) => [cx + x, cz - 4]), kind: () => 'tti' },
      { o: [cx + 8, cz], rot: Math.PI / 2, pts: [-4, 0, 4].map((z) => [cx + 8, cz + z]), kind: () => 'bit' },
      { o: [cx - 8, cz], rot: -Math.PI / 2, pts: [-4, 0, 4].map((z) => [cx - 8, cz + z]), kind: () => 'bit' },
    ];
    const mq = new THREE.Quaternion();
    for (const sd of sides) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(sd.o[0], 0, sd.o[1]), mq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sd.rot), new THREE.Vector3(1, 1, 1));
      const ax = [Math.cos(sd.rot), -Math.sin(sd.rot)];
      for (let i = 0; i < sd.pts.length - 1; i++) {
        const la = (sd.pts[i][0] - sd.o[0]) * ax[0] + (sd.pts[i][1] - sd.o[1]) * ax[1];
        const lb = (sd.pts[i + 1][0] - sd.o[0]) * ax[0] + (sd.pts[i + 1][1] - sd.o[1]) * ax[1];
        const k = sd.kind(i);
        const back = sd.rot === Math.PI;
        const bx0 = Math.min(la, lb) + 0.25, bx1 = Math.max(la, lb) - 0.25;
        // closed bays: the sill/frame (0.16 deep) is the wall; open bays: only the door posts, which stand
        // inside the column-base circles
        if (k !== 'open') {
          const mid = new THREE.Vector3((bx0 + bx1) / 2, 0, 0).applyMatrix4(m);
          colliders.push({ type: 'box', x: mid.x, z: mid.z, hx: (bx1 - bx0) / 2, hz: 0.08, yaw: sd.rot });
        }
        latticeBay(lattice, red, m, {
          x0: bx0, x1: bx1, y0, y1, sill: 0.44,
          open: k === 'open', pat: k === 'bit' ? LAT.BIT : LAT.TTI, tpat: LAT.WANJA,
          glow: back ? (i === 1 || i === 2 ? 0.9 : 0.5) : k === 'bit' ? 0.35 : 0.6, tglow: back ? 0.6 : 0.4, bar: 0x4a1c14,
        });
      }
    }
  }
  const roof = buildRoof();
  const roofY = base - 0.3; // roof coordinates are relative to the floor surface
  for (const g of roof.gables) { const c = g.clone(); c.translate(cx, roofY, cz); red.push(c); }
  const redGeo = merge(red.map((g) => planarUV(prep(g), 0.6)));
  const redMat = stoneMat.red;
  const redMesh = new THREE.Mesh(redGeo, redMat);
  redMesh.castShadow = true; redMesh.receiveShadow = true;
  T.add(redMesh);

  // ---------- dancheong beams + brackets (+ name board)
  const { dc, board } = bracketsAndBeams();
  const dcGeo = merge(dc.map((g) => { g.translate(cx, roofY, cz); return prep(g); }));
  const dcMesh = new THREE.Mesh(dcGeo, stoneMat.dancheong);
  dcMesh.castShadow = true;
  T.add(dcMesh);
  board.translate(cx, roofY, cz);

  // ---------- roof
  const roofGeo = merge(roof.top.map((g) => { g.translate(cx, roofY, cz); return prep(g); }));
  const roofMesh = new THREE.Mesh(roofGeo, stoneMat.tile);
  roofMesh.castShadow = true; roofMesh.receiveShadow = true;
  T.add(roofMesh);
  // 우물천장: a flat coffered ceiling over the room, so the open bays show a finished interior
  const ceil = new THREE.BoxGeometry(16.3, 0.06, 8.3);
  ceil.translate(cx, roofY + 4.0 + 0.3, cz);
  const underGeo = merge([...roof.under.map((g) => { g.translate(cx, roofY, cz); return prep(g); }), prep(board), prep(ceil)]);
  const underMesh = new THREE.Mesh(underGeo, stoneMat.soffit);
  T.add(underMesh);
  const ridgeGeo = merge(roof.ridges.map((g) => { g.translate(cx, roofY, cz); return prep(g); }));
  const ridgeMesh = new THREE.Mesh(ridgeGeo, stoneMat.ridge);
  ridgeMesh.castShadow = true;
  T.add(ridgeMesh);

  // ---------- 막새 tile ends + 서까래 rafters along the eaves (instanced)
  const ends = [], rafters = [];
  const p = new THREE.Vector3(), p2 = new THREE.Vector3();
  const addEdge = (fn, n) => {
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1;
      fn(s, 0, p); fn(s, 0.06, p2);
      ends.push([p.clone(), p2.clone()]);
      if (i % 1 === 0) { fn(s, 0, p); fn(s, 0.3, p2); rafters.push([p.clone(), p2.clone()]); }
    }
  };
  addEdge(frontPt, 72);
  addEdge((s, v, o) => { frontPt(s, v, o); o.z = -o.z; return o; }, 72);
  addEdge(sidePt, 44);
  addEdge((s, v, o) => { sidePt(s, v, o); o.x = -o.x; return o; }, 44);
  const endGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8); endGeo.rotateX(Math.PI / 2);
  const endMesh = new THREE.InstancedMesh(endGeo, stoneMat.tile, ends.length);
  const rafGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 6); rafGeo.rotateX(Math.PI / 2); rafGeo.translate(0, 0, 0.5);
  const rafMesh = new THREE.InstancedMesh(rafGeo, stoneMat.rafter, rafters.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1);
  const off = new THREE.Vector3(cx, roofY, cz);
  ends.forEach(([a, b], i) => {
    const d = a.clone().sub(b).normalize();
    q.setFromUnitVectors(z, d);
    m.compose(a.clone().add(off).addScaledVector(d, 0.06).add(new THREE.Vector3(0, 0.02, 0)), q, new THREE.Vector3(1, 1, 1));
    endMesh.setMatrixAt(i, m);
  });
  rafters.forEach(([a, b], i) => {
    const d = a.clone().sub(b);
    const L = d.length() + 0.15; d.normalize();
    q.setFromUnitVectors(z, d);
    const start = b.clone().add(off).add(new THREE.Vector3(0, -0.36, 0));
    m.compose(start, q, new THREE.Vector3(1, 1, L));
    rafMesh.setMatrixAt(i, m);
  });
  endMesh.computeBoundingSphere(); rafMesh.computeBoundingSphere();
  T.add(endMesh, rafMesh);

  // colliders (exact footprints): terrace edges as thin boxes from the outer face to the balustrade's inner
  // face (open at the steps), the step stringers, and the pavilion's stone platform
  const EDGE = 0.41; // terrace face -> inner face of the 0.22 m balustrade at 0.3 m inset
  const edgeBox = (x0, z0, x1, z1) => colliders.push({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, yaw: 0 });
  // front runs end at the last balustrade post's outer face (it stands over the stair stringer)
  edgeBox(TERRACE.x0, TERRACE.z1 - EDGE, STEPS.x0 - 0.19, TERRACE.z1);
  edgeBox(STEPS.x1 + 0.19, TERRACE.z1 - EDGE, TERRACE.x1, TERRACE.z1);
  edgeBox(TERRACE.x0, TERRACE.z0, TERRACE.x0 + EDGE, TERRACE.z1 - EDGE);
  edgeBox(TERRACE.x1 - EDGE, TERRACE.z0, TERRACE.x1, TERRACE.z1 - EDGE);
  edgeBox(TERRACE.x0 + EDGE, TERRACE.z0, TERRACE.x1 - EDGE, TERRACE.z0 + EDGE);
  for (const sx of [STEPS.x0 - 0.25, STEPS.x1 + 0.25]) colliders.push({ type: 'box', x: sx, z: (STEPS.z0 + STEPS.z1) / 2, hx: 0.25, hz: (STEPS.z1 - STEPS.z0 + 0.2) / 2, yaw: 0 });
  // the stone floor slab is walkable (in heightAt, 12 cm riser); columns collide by their round bases
  for (const [x, z] of cols) colliders.push({ x: cx + x, z: cz + z, r: polyR(COL_STONE_R, 16) });

  scene.add(T);
  return { group: T, roofTop: roofY + H };
}
