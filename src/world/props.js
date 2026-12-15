// Stone path, 돌담 walls with tile caps, Korean red pines (소나무) and scattered granite rocks. All instanced.
import * as THREE from 'three';
import { prep, merge } from './geom.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, vnoise } from './noise.js';
import { GLSL_ATMOS } from './atmosphere.js';
import { PATH_Z0, PATH_Z1, PATH_HALF, pathX, PLAZA, TERRACE, BOUNDS, SPAWN, SITES } from './config.js';
import { inCompound } from './compound.js';
import { nearTemple } from './temple.js';

// ------------------------------------------------------------------ path flagstones
export function createPath(ctx, { heightAt, terrainHeight, mats }) {
  const { scene, rand } = ctx;
  const stones = [];
  let z = PATH_Z0;
  while (z > PATH_Z1 + 0.5) {
    const len = 0.7 + rand() * 0.55;
    const cx = pathX(z - len / 2);
    // 1-2 stones across the path width
    const split = rand() < 0.55;
    const parts = split ? [[-PATH_HALF * 0.5, PATH_HALF * 0.95], [PATH_HALF * 0.5, PATH_HALF * 0.95]] : [[0, PATH_HALF * 1.9]];
    for (const [ox, w] of parts) {
      stones.push({ x: cx + ox + (rand() - 0.5) * 0.12, z: z - len / 2, w: w - 0.08 - rand() * 0.1, d: len - 0.08, r: (rand() - 0.5) * 0.12 });
    }
    z -= len + 0.04;
  }
  const geo = new THREE.BoxGeometry(1, 1, 1, 2, 1, 2);
  // bevel-ish: shrink the top face a little
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.94); p.setZ(i, p.getZ(i) * 0.94); }
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, mats.path, stones.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const col = new THREE.Color();
  stones.forEach((s, i) => {
    const y = heightAt(s.x, s.z);
    const sx = (terrainHeight(s.x + 0.5, s.z) - terrainHeight(s.x - 0.5, s.z));
    const sz = (terrainHeight(s.x, s.z + 0.5) - terrainHeight(s.x, s.z - 0.5));
    e.set(-Math.atan(sz), s.r, Math.atan(sx)); // follow the ground plane (Rx: +z up for -angle)
    q.setFromEuler(e);
    // low walkable slabs: top 2.5 cm above the ground (never a step), so they need no collider
    m.compose(new THREE.Vector3(s.x, y - 0.055, s.z), q, new THREE.Vector3(s.w, 0.16, s.d));
    mesh.setMatrixAt(i, m);
    const v = 0.75 + rand() * 0.4;
    mesh.setColorAt(i, col.setRGB(v, v * 0.98, v * 0.93));
  });
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.computeBoundingSphere();
  mesh.name = 'path';
  scene.add(mesh);
  return mesh;
}

// ------------------------------------------------------------------ 돌담 stone walls with giwa caps
const WALL_D = 0.62, WALL_TOP = 2.0;
export function createWalls(ctx, { heightAt, mats, colliders }) {
  const { scene, rand } = ctx;
  const lines = [
    [[-27, -42.5], [-6.5, -42.5]], [[6.5, -42.5], [27, -42.5]],
    // side walls run 0.31 m past both ends so the corners close (no notch)
    [[-27, -42.81], [-27, -107.31]], [[27, -42.81], [27, -107.31]],
    [[-27, -107], [27, -107]],
  ];
  const SEG = 2.6;
  const segs = [];
  for (const [[x0, z0], [x1, z1]] of lines) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / SEG));
    const ang = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      segs.push({ x, z, ang, len: len / n + 0.02 });
    }
    // one exact box per wall line (mesh local x = along the line, rotated by ang + PI/2)
    colliders.push({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: len / 2 + 0.01, hz: WALL_D / 2, yaw: ang + Math.PI / 2 });
  }
  // vertical faces (the collider box is exact); the tile cap's overhang sits above head height
  const bodyGeo = new THREE.BoxGeometry(1, WALL_TOP + 0.25, WALL_D, 3, 3, 1);
  bodyGeo.translate(0, (WALL_TOP - 0.25) / 2, 0);
  const bp = bodyGeo.attributes.position;
  // UV in metres (rubble texture ~1.6 m per repeat)
  const uv = bodyGeo.attributes.uv, nrm = bodyGeo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), zz = bp.getZ(i);
    uv.setXY(i, (Math.abs(nrm.getX(i)) > 0.5 ? zz : x) / 1.6, y / 1.6);
  }
  // tile cap: a small gabled giwa roof with a ridge
  const cap = new THREE.BufferGeometry();
  const w = WALL_D, ov = 0.18, hgt = 0.34;
  const P = [
    [-0.5, 0, -w / 2 - ov], [0.5, 0, -w / 2 - ov], [0.5, hgt, 0], [-0.5, hgt, 0],
    [-0.5, hgt, 0], [0.5, hgt, 0], [0.5, 0, w / 2 + ov], [-0.5, 0, w / 2 + ov],
  ];
  const pos = [];
  const quad = (a, b, c, d) => pos.push(...P[a], ...P[b], ...P[c], ...P[a], ...P[c], ...P[d]);
  quad(0, 3, 2, 1); quad(4, 7, 6, 5);
  // underside
  pos.push(-0.5, 0, -w / 2 - ov, 0.5, 0, -w / 2 - ov, 0.5, 0, w / 2 + ov, -0.5, 0, -w / 2 - ov, 0.5, 0, w / 2 + ov, -0.5, 0, w / 2 + ov);
  cap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cap.computeVertexNormals();
  const cuv = [];
  for (let i = 0; i < pos.length / 3; i++) cuv.push(pos[i * 3] * 2.2, pos[i * 3 + 2] * 2.0);
  cap.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  const ridge = new THREE.BoxGeometry(1.0, 0.12, 0.2);
  ridge.translate(0, hgt + 0.03, 0);
  const capGeo = merge([prep(cap), prep(ridge)]);
  capGeo.translate(0, WALL_TOP, 0);

  const body = new THREE.InstancedMesh(bodyGeo, mats.rubble, segs.length);
  const capM = new THREE.InstancedMesh(capGeo, mats.wallTile, segs.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  segs.forEach((s, i) => {
    const y = Math.min(heightAt(s.x - Math.sin(s.ang) * s.len / 2, s.z - Math.cos(s.ang) * s.len / 2), heightAt(s.x + Math.sin(s.ang) * s.len / 2, s.z + Math.cos(s.ang) * s.len / 2), heightAt(s.x, s.z));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ang + Math.PI / 2);
    m.compose(new THREE.Vector3(s.x, y, s.z), q, new THREE.Vector3(s.len, 0.95 + rand() * 0.1, 1));
    body.setMatrixAt(i, m);
    capM.setMatrixAt(i, m);
  });
  body.castShadow = capM.castShadow = true;
  body.receiveShadow = capM.receiveShadow = true;
  body.computeBoundingSphere(); capM.computeBoundingSphere();
  body.name = 'walls'; capM.name = 'wall_caps';
  scene.add(body, capM);
}

// ------------------------------------------------------------------ granite rocks
function rockGeometry(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 1.3 + seed, v.y * 1.3 + v.z * 0.7 - seed, 4);
    const k = 0.75 + n * 0.55;
    v.multiplyScalar(k);
    v.y *= 0.62;
    if (v.y < -0.15) v.y = -0.15 + (v.y + 0.15) * 0.3;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  return ng;
}

export const inBounds = (x, z, m = 0) => x > BOUNDS.minX - m && x < BOUNDS.maxX + m && z > BOUNDS.minZ - m && z < BOUNDS.maxZ + m;

export function createRocks(ctx, { heightAt, maskAt, mats, colliders }) {
  const { scene, rand } = ctx;
  const variants = [rockGeometry(1.3, 1), rockGeometry(7.7, 1), rockGeometry(4.1, 2)];
  const lists = [[], [], []];
  const hills = [[], [], []];
  const pathClear = (x, z) => Math.abs(x - pathX(Math.max(Math.min(z, PATH_Z0), PATH_Z1))) > 3.5 && Math.hypot(x - PLAZA.x, z - PLAZA.z) > PLAZA.paveR + 2 && !(x > TERRACE.x0 - 3 && x < TERRACE.x1 + 3 && z > TERRACE.z0 - 3 && z < TERRACE.z1 + 5);
  // field / path-side rocks
  for (let i = 0; i < 70; i++) {
    const x = (rand() - 0.5) * 220, z = -100 + rand() * 210;
    if (!pathClear(x, z) || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 6 || inCompound([SITES.hallB], x, z, 2) || nearTemple(x, z, 2)) continue;
    let s = 0.35 + Math.pow(rand(), 2.5) * 1.6;
    // inside the play bounds only knee-low stones (step-over, no collider): an irregular boulder can't be
    // matched to 2 cm by a circle/box, so the big ones live outside the playable area
    const flat = inBounds(x, z, 3);
    if (flat) s = Math.min(s, 0.6);
    lists[i % 3].push({ x, z, s, ry: rand() * 6.28, sink: 0.25, flat });
  }
  // hill boulders
  for (let i = 0; i < 90; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (75 + rand() * 170), z = -230 + rand() * 430;
    if (rand() < 0.55) continue; // fewer lone boulders on the open slopes
    const s = 1.5 + rand() * 4.5;
    if (inBounds(x, z, s * 1.6 + 1)) continue;
    hills[i % 3].push({ x, z, s, ry: rand() * 6.28, sink: 0.35 });
  }
  for (let v = 0; v < 6; v++) {
    const L = v < 3 ? lists[v] : hills[v - 3];
    const shadow = v < 3;
    const mesh = new THREE.InstancedMesh(variants[v % 3], mats.rock, L.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const gb = variants[v % 3].boundingBox || (variants[v % 3].computeBoundingBox(), variants[v % 3].boundingBox);
    L.forEach((r, i) => {
      const tx = (rand() - 0.5) * 0.3, tz = (rand() - 0.5) * 0.3, sx = 0.9 + rand() * 0.4, sy = 0.8 + rand() * 0.5;
      if (r.flat) {
        // inside the play area: half-buried flat stones whose top stays < 8 cm above the lowest ground they
        // cover (walkable, no collider)
        const ys = r.s * 0.14, R = r.s * 2.4;
        let g = Infinity;
        for (let k = 0; k < 9; k++) { const a = (k / 8) * Math.PI * 2; const rr = k === 8 ? 0 : R; g = Math.min(g, heightAt(r.x + Math.cos(a) * rr, r.z + Math.sin(a) * rr)); }
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.ry);
        m.compose(new THREE.Vector3(r.x, g + 0.07 - gb.max.y * ys, r.z), q, new THREE.Vector3(r.s * sx, ys, r.s));
        mesh.setMatrixAt(i, m);
        return;
      }
      const y = heightAt(r.x, r.z) - r.s * r.sink;
      q.setFromEuler(new THREE.Euler(tx, r.ry, tz));
      m.compose(new THREE.Vector3(r.x, y, r.z), q, new THREE.Vector3(r.s * sx, r.s * sy, r.s));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = 'rocks' + v;
    scene.add(mesh);
  }
}

// ------------------------------------------------------------------ Korean red pines (소나무)
const PINE_BASE = 3.8, PINE_R = 0.34 * 1.15;
const pineRS = (detail) => (detail ? 12 : 10);
// collider radius: mean of the ring polygon's circumradius and apothem (error <= R(1-cos(pi/RS))/2)
const pineColR = (detail, s) => PINE_R * s * (1 + Math.cos(Math.PI / pineRS(detail))) / 2;
function pineVariant(rand, seed, detail = 1, opt = {}) {
  const trunk = [], foliage = [];
  const height = 9 + rand() * 5;
  // twisted, leaning trunk
  const pts = [];
  let x = 0, z = 0;
  const lean = rand() * Math.PI * 2, leanAmt = 0.25 + rand() * 0.35;
  // the lowest PINE_BASE m are a plumb, untapered cylinder so the circle collider is exact (<= 1 cm);
  // the twist and lean start above head height
  for (const y of [0, 1.6, 3.2, PINE_BASE]) pts.push(new THREE.Vector3(0, y, 0));
  for (let i = 3; i <= 8; i++) {
    const t = i / 8;
    x += Math.cos(lean) * leanAmt * (1.2 - t) * 1.4 + (vnoise(seed + i * 0.9, 1) - 0.5) * 0.9;
    z += Math.sin(lean) * leanAmt * (1.2 - t) * 1.4 + (vnoise(seed - i * 0.9, 4) - 0.5) * 0.9;
    pts.push(new THREE.Vector3(x, PINE_BASE + ((t - 0.25) / 0.75) * (height - PINE_BASE), z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const TS = detail ? 16 : 7, RS = pineRS(detail);
  const tBase = PINE_BASE / curve.getLength();
  const tube = new THREE.TubeGeometry(curve, TS, 0.34, RS, false);
  // taper + bark UVs (v = height)
  const tp = tube.attributes.position, tuv = tube.attributes.uv;
  for (let i = 0; i < tp.count; i++) {
    const ring = Math.floor(i / (RS + 1));
    const t = ring / TS;
    const c = curve.getPointAt(Math.min(1, t));
    const k = 1.15 - 0.85 * Math.max(0, (t - tBase) / (1 - tBase));
    tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * k, c.y + (tp.getY(i) - c.y) * k, c.z + (tp.getZ(i) - c.z) * k);
    tuv.setXY(i, tuv.getX(i) * 2, t * 4);
  }
  tube.computeVertexNormals();
  trunk.push(tube);
  // branches with flat "cloud" foliage pads
  // branches start lower and alternate round the trunk (golden-angle spiral + jitter), so the crown is a
  // layered, asymmetric spread of pads down the upper two thirds of the trunk, not a ball on a stick
  const nB = 5 + Math.floor(rand() * 4);
  const a0 = rand() * Math.PI * 2;
  for (let b = 0; b < nB; b++) {
    const t = 0.4 + (b / nB) * 0.58 + (rand() - 0.5) * 0.05;
    const start = curve.getPointAt(Math.min(0.98, t));
    const ang = a0 + b * 2.4 + (rand() - 0.5) * 0.9;
    const len = (2.0 + rand() * 2.6) * (1.2 - t * 0.65);
    const end = start.clone().add(new THREE.Vector3(Math.cos(ang) * len, 0.4 + rand() * 0.9, Math.sin(ang) * len));
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, -0.3, 0));
    const bc = new THREE.QuadraticBezierCurve3(start, mid, end);
    const bt = new THREE.TubeGeometry(bc, detail ? 4 : 2, 0.1 * (1.2 - t * 0.5), detail ? 5 : 3, false);
    const buv = bt.attributes.uv; for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i), 3.2 + buv.getY(i) * 0.5);
    trunk.push(bt);
    foliage.push({ c: end.clone().add(new THREE.Vector3(0, 0.25, 0)), r: 1.4 + len * 0.35 });
    if (detail && len > 2.6) foliage.push({ c: bc.getPoint(0.6).add(new THREE.Vector3(0, 0.35, 0)), r: 0.9 + len * 0.2 });
  }
  // a long, low horizontal bough (framing pine): reaches out over the path in a slow drooping arc,
  // needle pads all along it
  if (opt.bough) {
    const start = curve.getPointAt(0.36);
    const { ang, len } = opt.bough;
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const pts = [start.clone()];
    for (let i = 1; i <= 6; i++) { const u = i / 6; pts.push(start.clone().addScaledVector(dir, len * u).add(new THREE.Vector3((vnoise(seed + i, 2) - 0.5) * 0.8, 0.9 * Math.sin(u * 2.2) - 0.9 * u * u, (vnoise(seed - i, 5) - 0.5) * 0.8))); }
    const bc = new THREE.CatmullRomCurve3(pts);
    const bt = new THREE.TubeGeometry(bc, 14, 0.2, 6, false);
    const bp = bt.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const ring = Math.floor(i / 7), u = ring / 14, c = bc.getPointAt(Math.min(1, u)), k = 1.0 - 0.7 * u;
      bp.setXYZ(i, c.x + (bp.getX(i) - c.x) * k, c.y + (bp.getY(i) - c.y) * k, c.z + (bp.getZ(i) - c.z) * k);
    }
    const buv = bt.attributes.uv; for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i), 3.0 + buv.getY(i) * 1.5);
    bt.computeVertexNormals();
    trunk.push(bt);
    for (let i = 2; i <= 6; i++) {
      const p = bc.getPointAt(i / 6.4);
      foliage.push({ c: p.clone().add(new THREE.Vector3(0, 0.3, 0)), r: 1.3 + 0.35 * i });
      // twigs off the bough carrying the pads
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar((i % 2 ? 1 : -1) * (0.8 + rand() * 0.8));
      const end = p.clone().add(side).add(new THREE.Vector3(0, 0.4, 0));
      trunk.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, p.clone().lerp(end, 0.5).add(new THREE.Vector3(0, -0.15, 0)), end), 3, 0.06, 4, false));
      foliage.push({ c: end.clone().add(new THREE.Vector3(0, 0.2, 0)), r: 1.0 + 0.2 * i });
    }
  }
  const top = curve.getPointAt(1);
  foliage.push({ c: top.clone().add(new THREE.Vector3(0, 0.3, 0)), r: 2.3 + rand() * 0.8 });
  const fg = [];
  // dark inner cores give the crown volume (and cast shadows on the near trees)
  if (detail) for (const f of foliage) {
    let g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(0.8 + 0.35 * vnoise(v.x * 2.1 + seed, v.z * 2.1 + v.y));
      if (v.y < 0) v.y *= 0.5;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.scale(f.r * 0.42, f.r * 0.22, f.r * 0.42);
    g.translate(f.c.x, f.c.y, f.c.z);
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); g.computeVertexNormals();
    fg.push(g);
  }
  // needle-clump billboards: positions hold the pad centre, aCorner the view-space corner offset
  const cpos = [], ccor = [], cuv = [], ccol = [], cidx = [];
  for (const f of foliage) {
    const n = detail ? 6 : 3;
    for (let k = 0; k < n; k++) {
      // irregular clump of needle tufts: bigger ones in the middle, smaller drooping/raised ones around it
      const big = k < 2;
      const sp = big ? 0.45 : 1.05;
      const cx = f.c.x + (rand() - 0.5) * f.r * sp, cy = f.c.y + (rand() - 0.5) * f.r * (big ? 0.2 : 0.55), cz = f.c.z + (rand() - 0.5) * f.r * sp;
      const w = f.r * (big ? 1.8 + rand() * 0.5 : 0.85 + rand() * 0.6), h = w * (0.38 + rand() * 0.14);
      const rot = (rand() - 0.5) * 0.25;
      const vu = rand() < 0.5 ? 0 : 0.5;
      const tint = 0.8 + rand() * 0.35;
      const base = cpos.length / 3;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const ox = (sx * w) / 2, oy = (sy * h) / 2;
        cpos.push(cx, cy, cz);
        ccor.push(ox * Math.cos(rot) - oy * Math.sin(rot), ox * Math.sin(rot) + oy * Math.cos(rot));
        cuv.push(vu + (sx + 1) * 0.25, (sy + 1) * 0.5);
        ccol.push(tint, tint, tint);
      }
      cidx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const cards = new THREE.BufferGeometry();
  cards.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
  cards.setAttribute('aCorner', new THREE.Float32BufferAttribute(ccor, 2));
  cards.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  cards.setAttribute('color', new THREE.Float32BufferAttribute(ccol, 3));
  cards.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(cpos.length).fill(0), 3));
  cards.setIndex(cidx);
  cards.computeBoundingSphere();
  cards.boundingSphere.radius += 6;
  const tg = merge(trunk.map((g) => prep(g)));
  let fgeo = null;
  if (fg.length) {
    fgeo = merge(fg.map((g) => prep(g)));
    const fp = fgeo.attributes.position;
    const fc = new Float32Array(fp.count * 3);
    for (let i = 0; i < fp.count; i++) { fc[i * 3] = 0.045; fc[i * 3 + 1] = 0.065; fc[i * 3 + 2] = 0.035; }
    fgeo.setAttribute('color', new THREE.BufferAttribute(fc, 3));
  }
  return { trunk: tg, foliage: fgeo, cards };
}

// canvas needle-clump texture (2 variants side by side): dense dark core, fuzzy needle edges, lighter tops
export function needleTexture(rand) {
  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  for (let v = 0; v < 2; v++) {
    const ox = v * 256;
    const blobs = [];
    for (let i = 0; i < 7; i++) blobs.push([ox + 128 + (rand() - 0.5) * 130, 128 + (rand() - 0.5) * 40 - 6, 40 + rand() * 48, 15 + rand() * 14]); // flat, layered needle tiers
    const inside = (x, y) => blobs.some(([bx, by, rx, ry]) => ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2 < 1);
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = ox + 8 + rand() * 240, y = 8 + rand() * 240;
      if (!inside(x, y)) continue;
      const ang = -Math.PI / 2 + (rand() - 0.5) * 2.6;
      const L = 9 + rand() * 16;
      const top = 1 - (y - 40) / 180;
      const lum = Math.max(0, Math.min(1, top * 0.7 + rand() * 0.45));
      const r = Math.round(20 + 52 * lum), gg = Math.round(30 + 58 * lum), b = Math.round(18 + 26 * lum);
      g.strokeStyle = `rgb(${r},${gg},${b})`;
      g.lineWidth = 1.6 + rand() * 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const PINE_VERT_PARS = /* glsl */ `
attribute vec2 aCorner;
varying vec3 vSunView;
`;
export const PINE_TIME = { value: 0 };
export function makePineCardMaterial(tex, sunColor) {
  const mat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunColor = { value: sunColor };
    sh.uniforms.uTime = PINE_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\n' + PINE_VERT_PARS + GLSL_ATMOS)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // gentle wind: the crown leans downwind with the passing gusts, pads flutter a little out of phase
  #ifdef USE_INSTANCING
  vec3 ip = instanceMatrix[3].xyz;
  #else
  vec3 ip = vec3(0.0);
  #endif
  float hg = max(transformed.y - 3.0, 0.0);
  float g = windGust(ip.xz, uTime);
  float ph = dot(ip.xz, vec2(0.13, 0.071)) + transformed.x * 0.4 + transformed.z * 0.3;
  vec2 sw = WIND_DIR * (0.25 + 0.75 * g) * (0.75 + 0.25 * sin(uTime * 0.8 + ph)) * 0.014 * hg;
  sw += vec2(sin(uTime * 1.9 + ph * 3.1), cos(uTime * 1.6 + ph * 2.3)) * (0.004 + 0.01 * g) * hg;
  transformed.xz += sw;
}`)
      .replace('#include <normal_vertex>', '#include <normal_vertex>\nvNormal = normalize(vec3(normalize(aCorner + 1e-4) * 0.7, 0.7));\nvSunView = normalize((viewMatrix * vec4(SUN_DIR, 0.0)).xyz);')
      .replace('#include <project_vertex>', `
vec4 mvPosition = vec4(transformed, 1.0);
float bbScale = 1.0;
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
bbScale = length(instanceMatrix[0].xyz);
#endif
mvPosition = modelViewMatrix * mvPosition;
mvPosition.xy += aCorner * bbScale;
gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSunView;\nuniform vec3 uSunColor;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', `
  {
    float fs = pow(max(dot(normalize(-vViewPosition), vSunView), 0.0), 6.0);
    outgoingLight += uSunColor * diffuseColor.rgb * fs * 1.4;
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'pine-card-v2';
  return mat;
}

export function createPines(ctx, { heightAt, maskAt, mats, colliders }) {
  const { scene, rand } = ctx;
  // framing pines near the precinct and along the field edges (detailed, cast shadows)
  const near = [[-22, -50, 1.1], [19, -47, 0.95], [-31, -96, 1.25], [33, -88, 1.15], [-12, -118, 1.3], [14, -121, 1.2], [-39, 4, 1.0], [-46, 40, 1.15], [41, -20, 1.05], [52, 26, 1.2], [-8, -132, 1.25], [28, -125, 1.1], [-30, 52, 1.0], [-8.5, -36, 0.9], [9.5, -18, 0.85], [-34, -30, 1.1], [34, -8, 1.0]]
    .map(([x, z, s]) => ({ x, z, s })).filter((p) => !nearTemple(p.x, p.z, 3.5));
  // hills: groves receding into fog (low detail, no shadow casting)
  const far = [];
  const nHill = ctx.quality.tier === 'high' ? 140 : ctx.quality.tier === 'med' ? 50 : 30;
  for (let i = 0; i < nHill; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (68 + Math.pow(rand(), 1.6) * 150);
    const z = -270 + rand() * 500;
    if (maskAt(x, z) > 0.3) continue;
    far.push({ x, z, s: 0.8 + rand() * 0.7 });
  }
  for (let i = 0; i < 50; i++) far.push({ x: (rand() - 0.5) * 140, z: -128 - rand() * 130, s: 0.9 + rand() * 0.6 });
  // grove on the rise behind the spawn
  const nBack = ctx.quality.tier === 'high' ? 70 : 25;
  for (let i = 0; i < nBack; i++) { const x = (rand() - 0.5) * 260, z = 105 + rand() * 150; if (maskAt(x, z) < 0.3) far.push({ x, z, s: 0.85 + rand() * 0.6 }); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const place = (spots, detail, nVar, shadow, opt) => {
    const variants = Array.from({ length: nVar }, (_, i) => pineVariant(rand, i * 11.3 + 2 + detail * 50, detail, opt));
    const groups = variants.map(() => []);
    spots.forEach((s, i) => groups[i % nVar].push(s));
    variants.forEach((v, k) => {
      const L = groups[k];
      if (!L.length) return;
      const trunk = new THREE.InstancedMesh(v.trunk, mats.bark, L.length);
      const fol = v.foliage ? new THREE.InstancedMesh(v.foliage, mats.pine, L.length) : null;
      const cards = new THREE.InstancedMesh(v.cards, mats.pineCard, L.length);
      L.forEach((s, i) => {
        const r = rand() * 6.28;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot ?? r);
        m.compose(new THREE.Vector3(s.x, heightAt(s.x, s.z) - 0.2, s.z), q, new THREE.Vector3(s.s, s.s * (0.9 + rand() * 0.25), s.s));
        trunk.setMatrixAt(i, m); cards.setMatrixAt(i, m); if (fol) fol.setMatrixAt(i, m);
        if (inBounds(s.x, s.z, 5)) colliders.push({ x: s.x, z: s.z, r: pineColR(detail, s.s) });
      });
      trunk.castShadow = shadow;
      trunk.receiveShadow = cards.receiveShadow = true;
      cards.castShadow = false;
      trunk.computeBoundingSphere(); cards.computeBoundingSphere();
      const tag = opt ? 'b' : '';
      trunk.name = 'pine_trunk' + tag + detail + k; cards.name = 'pine_cards' + tag + detail + k;
      scene.add(trunk, cards);
      if (fol) {
        fol.castShadow = shadow && ctx.quality.tier === 'high';
        fol.receiveShadow = true;
        fol.computeBoundingSphere();
        fol.name = 'pine_core' + tag + detail + k;
        scene.add(fol);
      }
    });
  };
  place(near, 1, ctx.quality.tier === 'high' ? 5 : 3, true);
  place(far, 0, 3, false);
  // framing pine left of the spawn view: its long bough reaches out over the path (rotation fixed so the
  // bough points toward the path; local x = bough direction)
  const BP = SITES.boughPine;
  place([{ x: BP.x, z: BP.z, s: BP.s, rot: BP.rot }], 1, 1, true, { bough: { ang: 0, len: 5.6 } });
}
