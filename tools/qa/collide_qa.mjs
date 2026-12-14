// Collision accuracy QA (lead-owned; builders may run it, never edit it).
//   node tools/qa/collide_qa.mjs [--root dir] [--json out.json] [--q low] [--dirs 16] [--limit N] [--no-sanity]
//
// For every collider in world.colliders the knight is placed 1.5 m outside it on each of 16 approach
// directions and the REAL controller (input.setScript -> input.update -> player.update, which runs the
// controller's own collision resolver) walks him toward the collider centre for 1.3 s. At rest, the gap
// between his collision cylinder (radius = player.radius) and the nearest real render triangle is measured
// at 0.15 / 0.6 / 1.0 / 1.6 m above the ground under him:
//   the world's solid static meshes (InstancedMesh per instance) are transformed to world space once and
//   sliced exactly by the horizontal plane; gap = 2D distance from the cylinder axis to the slice - radius
//   (negative = visual interpenetration; if the axis is inside the solid, gap = -(depth + radius)).
//   A three.js Raycaster pass (horizontal rays every 0.5 deg) re-measures each collider's worst approach as a
//   cross-check of the slicer.
// Also reported: colliders with no solid triangle within 0.5 m ("phantom"), solid props inside the play
// bounds whose surface lies > 25 cm outside every collider and is reachable by the player ("ghost"), and
// synthetic sanity cases with known answers.
import { parseArgs, openGame, writeJson, r2, pf, table, REPO, median } from './lib.mjs';
import path from 'node:path';

const CFG = {
  dirs: 16, startOut: 1.5, pushS: 1.3, heights: [0.15, 0.6, 1.0, 1.6], tol: 0.02, contactTol: 0.03,
  phantomDist: 0.5, ghostOut: 0.25, ghostMinExtent: 0.3, flood: 0.25,
  exclude: 'barley|grass|particle|sky|terrain|ridge|mist|glow|pine_cards|pine_core|foliage|petal|ember|dust|cloud|fog|decal|shadow',
};

// ---------------------------------------------------------------- page side (serialised into the page)
function pageInstall(cfg) {
  const g = window.__game, THREE = g.ctx.THREE, W = g.world, scene = g.ctx.scene;
  const DT = 1 / 60;
  const R = g.player.radius ?? g.player.tuning?.radius ?? 0.4;
  const B = W.bounds;
  const cols = W.colliders;
  const EXCL = new RegExp(cfg.exclude, 'i');
  const skipRoots = new Set([g.character?.root, g.game?.group, g.game?.boss?.root].filter(Boolean));

  // ---- collider SDF (same maths as src/core/collide.js)
  function sd(o, px, pz) {
    if (o.type === 'box') {
      const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0), dx = px - o.x, dz = pz - o.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c, qx = Math.abs(lx) - o.hx, qz = Math.abs(lz) - o.hz;
      return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
    }
    return Math.hypot(px - o.x, pz - o.z) - o.r;
  }
  const colExtent = (o) => (o.type === 'box' ? Math.hypot(o.hx, o.hz) : o.r);

  // ---- collider hash (4 m)
  const CH = 4;
  let colHash = new Map();
  function buildColHash() {
    colHash = new Map();
    cols.forEach((o, i) => {
      const e = colExtent(o);
      for (let cx = Math.floor((o.x - e) / CH); cx <= Math.floor((o.x + e) / CH); cx++)
        for (let cz = Math.floor((o.z - e) / CH); cz <= Math.floor((o.z + e) / CH); cz++) {
          const k = cx + ',' + cz; (colHash.get(k) || colHash.set(k, []).get(k)).push(i);
        }
    });
  }
  function minSd(px, pz, reach = 1) {
    let best = Infinity, bi = -1;
    const cx = Math.floor(px / CH), cz = Math.floor(pz / CH);
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
      const l = colHash.get(cx + a + ',' + (cz + b)); if (!l) continue;
      for (const i of l) { const d = sd(cols[i], px, pz); if (d < best) { best = d; bi = i; } }
    }
    return { d: best, i: bi };
  }

  // ---- solid static triangle soup
  const items = [], excluded = new Set();
  let T = null, nT = 0; const triItem = [];
  const TH = 1; // triangle hash cell (m)
  let triHash = new Map();
  const labelOf = (o) => {
    const parts = []; for (let p = o; p && p !== scene; p = p.parent) parts.unshift(p.name || (p.isMesh ? 'mesh' + (p.parent ? p.parent.children.indexOf(p) : '') : '?'));
    return parts.join('/');
  };
  const visibleSolid = (o) => { for (let p = o; p; p = p.parent) { if (!p.visible || skipRoots.has(p)) return false; } return true; };
  function collectItems(extra = null) {
    scene.updateMatrixWorld(true);
    const list = [];
    (extra || scene).traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
      if (!visibleSolid(o)) return;
      const label = labelOf(o);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (EXCL.test(label)) { excluded.add(label + ' (name)'); return; }
      if (mat && ((mat.transparent && mat.opacity < 0.99) || mat.depthWrite === false || mat.colorWrite === false || mat.blending === THREE.AdditiveBlending)) { excluded.add(label + ' (transparent/no-depth)'); return; }
      const geo = o.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const n = o.isInstancedMesh ? o.count : 1;
      const im = new THREE.Matrix4();
      for (let k = 0; k < n; k++) {
        const M = o.matrixWorld.clone();
        if (o.isInstancedMesh) { o.getMatrixAt(k, im); M.multiply(im); }
        const bb = geo.boundingBox.clone().applyMatrix4(M);
        if (bb.max.x < B.minX - 3 || bb.min.x > B.maxX + 3 || bb.max.z < B.minZ - 3 || bb.min.z > B.maxZ + 3) continue;
        const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        const gs = [W.heightAt(cx, cz), W.heightAt(bb.min.x, bb.min.z), W.heightAt(bb.max.x, bb.max.z), W.heightAt(bb.min.x, bb.max.z), W.heightAt(bb.max.x, bb.min.z)];
        if (bb.max.y < Math.min(...gs) + 0.1 || bb.min.y > Math.max(...gs) + 1.8) continue;
        list.push({ label: n > 1 ? `${label}[${k}]` : label, mesh: o, inst: k, M, bb, double: mat && mat.side === THREE.DoubleSide, flip: M.determinant() < 0 });
      }
    });
    return list;
  }
  function buildSoup() {
    let total = 0;
    for (const it of items) { const gm = it.mesh.geometry; total += (gm.index ? gm.index.count : gm.attributes.position.count) / 3; }
    T = new Float64Array(total * 12); nT = 0; triItem.length = 0; triHash = new Map();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    items.forEach((it, ii) => {
      const gm = it.mesh.geometry, P = gm.attributes.position, I = gm.index;
      const cnt = (I ? I.count : P.count) / 3;
      for (let t = 0; t < cnt; t++) {
        const i0 = I ? I.getX(t * 3) : t * 3, i1 = I ? I.getX(t * 3 + 1) : t * 3 + 1, i2 = I ? I.getX(t * 3 + 2) : t * 3 + 2;
        a.fromBufferAttribute(P, i0).applyMatrix4(it.M); b.fromBufferAttribute(P, i1).applyMatrix4(it.M); c.fromBufferAttribute(P, i2).applyMatrix4(it.M);
        // face normal (world), flipped for mirrored instances
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        let nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
        const ny = uz * vx - ux * vz;
        if (it.flip) { nx = -nx; nz = -nz; }
        const nl = Math.hypot(nx, nz);
        if (nl < 1e-9 * Math.hypot(nx, ny, nz) || nl < 1e-12) continue; // horizontal face: never cut by a horizontal plane
        const o = nT * 12;
        T[o] = a.x; T[o + 1] = a.y; T[o + 2] = a.z; T[o + 3] = b.x; T[o + 4] = b.y; T[o + 5] = b.z; T[o + 6] = c.x; T[o + 7] = c.y; T[o + 8] = c.z;
        T[o + 9] = nx / nl; T[o + 10] = nz / nl;
        // ground for ghost slicing: terrain 0.3 m in front of the face
        const mx = (a.x + b.x + c.x) / 3, mz = (a.z + b.z + c.z) / 3;
        T[o + 11] = W.heightAt(mx + (nx / nl) * 0.3, mz + (nz / nl) * 0.3);
        triItem.push(ii);
        const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
        for (let gx = Math.floor(x0 / TH); gx <= Math.floor(x1 / TH); gx++) for (let gz = Math.floor(z0 / TH); gz <= Math.floor(z1 / TH); gz++) {
          const k = gx + ',' + gz; (triHash.get(k) || triHash.set(k, []).get(k)).push(nT);
        }
        nT++;
      }
    });
  }

  // intersect triangle t with plane y -> segment [x0,z0,x1,z1] or null
  const seg = new Float64Array(4);
  function cut(t, y) {
    const o = t * 12;
    let n = 0;
    for (let e = 0; e < 3; e++) {
      const i = o + e * 3, j = o + ((e + 1) % 3) * 3;
      let si = T[i + 1] - y, sj = T[j + 1] - y;
      if (si === 0) si = 1e-12; if (sj === 0) sj = 1e-12;
      if ((si > 0) === (sj > 0)) continue;
      const k = si / (si - sj);
      if (n < 2) { seg[n * 2] = T[i] + (T[j] - T[i]) * k; seg[n * 2 + 1] = T[i + 2] + (T[j + 2] - T[i + 2]) * k; }
      n++;
    }
    return n >= 2;
  }
  // nearest slice point to (px,pz) at absolute height y within `reach` metres.
  // returns { d, inside, item, cx, cz } (d = Infinity when nothing within reach)
  const seen = new Uint32Array(1 << 20); let stamp = 0;
  function slice(px, pz, y, reach, onlyItem = -1) {
    stamp++;
    if (seen.length < nT) throw new Error('soup too large');
    let best = Infinity, bx = 0, bz = 0, bItem = -1;
    const near = [];
    for (let gx = Math.floor((px - reach) / TH); gx <= Math.floor((px + reach) / TH); gx++)
      for (let gz = Math.floor((pz - reach) / TH); gz <= Math.floor((pz + reach) / TH); gz++) {
        const l = triHash.get(gx + ',' + gz); if (!l) continue;
        for (const t of l) {
          if (seen[t] === stamp) continue; seen[t] = stamp;
          if (onlyItem >= 0 && triItem[t] !== onlyItem) continue;
          const o = t * 12;
          if (y < Math.min(T[o + 1], T[o + 4], T[o + 7]) || y > Math.max(T[o + 1], T[o + 4], T[o + 7])) continue;
          if (!cut(t, y)) continue;
          const ax = seg[0], az = seg[1], dx = seg[2] - ax, dz = seg[3] - az;
          const L = dx * dx + dz * dz;
          let u = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
          const cx = ax + dx * u, cz = az + dz * u, d = Math.hypot(px - cx, pz - cz);
          if (d < best - 1e-7) { best = d; bx = cx; bz = cz; bItem = triItem[t]; near.length = 0; near.push(t); }
          else if (d < best + 1e-7) near.push(t);
        }
      }
    if (best === Infinity || best > reach) return { d: Infinity, inside: false, item: -1 };
    // inside test: pseudo-normal (sum of the xz normals of all faces sharing the closest point)
    let sx = 0, sz = 0, dbl = true;
    for (const t of near) { sx += T[t * 12 + 9]; sz += T[t * 12 + 10]; if (!items[triItem[t]].double) dbl = false; }
    const inside = !dbl && best > 1e-6 && (px - bx) * sx + (pz - bz) * sz < 0;
    return { d: best, inside, item: bItem, cx: bx, cz: bz };
  }
  function gapAt(px, pz, reach = 2.5) {
    const g0 = W.heightAt(px, pz);
    const per = cfg.heights.map((h) => {
      const s = slice(px, pz, g0 + h, R + reach);
      // nothing within reach: report the reach as a lower bound (gap >= reach) and flag it
      if (s.d === Infinity) return { h, gap: reach, item: -1, noMesh: true };
      return { h, gap: s.inside ? -(s.d + R) : s.d - R, item: s.item, d: s.d, inside: s.inside };
    });
    let w = per[0];
    for (const p of per) if (p.gap < w.gap) w = p;
    const outs = per.filter((p) => !p.inside);
    const exFloor = outs.length ? outs.reduce((m, p) => Math.min(m, p.gap), Infinity) : null;
    return { gap: w.gap, h: w.h, item: w.item, per, noMesh: !!w.noMesh, exFloor };
  }

  // ---- controller push
  let target = null;
  const vTmp = new THREE.Vector3();
  g.input.setScript(() => {
    if (!target) return { move: { x: 0, y: 0 } };
    const p = g.player.position;
    let dx = target.x - p.x, dz = target.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const h = g.cam.yaw + Math.PI;
    return { move: { x: -dx * Math.cos(h) + dz * Math.sin(h), y: dx * Math.sin(h) + dz * Math.cos(h) } };
  });
  function startDist(o, ux, uz, want) {
    if (o.type !== 'box') return o.r + want;
    let lo = 0, hi = 60;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (sd(o, o.x + ux * m, o.z + uz * m) < want) lo = m; else hi = m; }
    return hi;
  }
  function push(o, theta) {
    const ux = Math.sin(theta), uz = Math.cos(theta);
    const s = startDist(o, ux, uz, R + cfg.startOut);
    const sx = o.x + ux * s, sz = o.z + uz * s;
    if (sx < B.minX + R || sx > B.maxX - R || sz < B.minZ + R || sz > B.maxZ - R) return { status: 'out-of-bounds', sx, sz };
    g.player.teleport(vTmp.set(sx, 0, sz), Math.atan2(-ux, -uz));
    target = o;
    const n = Math.round(cfg.pushS / DT);
    for (let f = 0; f < n; f++) { g.input.update(DT); g.player.update(DT); g.input.endFrame(); }
    target = null;
    const p = g.player.position;
    const sdT = sd(o, p.x, p.z) - R;
    const other = minSd(p.x, p.z, 2);
    let status = 'contact';
    if (sdT < -cfg.contactTol) status = 'penetrated-collider';
    else if (sdT > cfg.contactTol) status = other.d - R < cfg.contactTol && cols[other.i] !== o ? 'blocked-by-other' : 'stopped-short';
    return { status, x: p.x, z: p.z, sdT, blockedBy: status === 'blocked-by-other' ? other.i : undefined };
  }

  // ---- raycaster cross-check
  const rc = new THREE.Raycaster();
  const rayMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  function rayNearest(px, pz, y, reach = 3) {
    const objs = [];
    for (const it of items) {
      if (it.bb.max.x < px - reach || it.bb.min.x > px + reach || it.bb.max.z < pz - reach || it.bb.min.z > pz + reach) continue;
      if (it.bb.max.y < y || it.bb.min.y > y) continue;
      const m = new THREE.Mesh(it.mesh.geometry, rayMat); m.matrixAutoUpdate = false; m.matrixWorld.copy(it.M); m.userData.label = it.label; objs.push(m);
    }
    let best = Infinity, lab = null;
    const o = new THREE.Vector3(px, y, pz), d = new THREE.Vector3();
    rc.far = reach;
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * Math.PI * 2; d.set(Math.sin(a), 0, Math.cos(a));
      rc.set(o, d);
      const hit = rc.intersectObjects(objs, false)[0];
      if (hit && hit.distance < best) { best = hit.distance; lab = hit.object.userData.label; }
    }
    return { d: best, label: lab, objects: objs.length };
  }

  // ---- reachability flood fill (free space for the cylinder centre, from the spawn)
  let reach = null, RG = null;
  function flood() {
    const s = cfg.flood, nx = Math.ceil((B.maxX - B.minX) / s), nz = Math.ceil((B.maxZ - B.minZ) / s);
    const free = new Uint8Array(nx * nz), vis = new Uint8Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = B.minX + (i + 0.5) * s, z = B.minZ + (j + 0.5) * s;
      if (x < B.minX + R || x > B.maxX - R || z < B.minZ + R || z > B.maxZ - R) continue;
      if (minSd(x, z, 1).d >= R) free[i * nz + j] = 1;
    }
    const sp = W.spawn || new THREE.Vector3();
    const si = Math.floor((sp.x - B.minX) / s), sj = Math.floor((sp.z - B.minZ) / s);
    const q = new Int32Array(nx * nz); let qh = 0, qt = 0;
    if (free[si * nz + sj]) { q[qt++] = si * nz + sj; vis[si * nz + sj] = 1; }
    while (qh < qt) {
      const c = q[qh++], i = (c / nz) | 0, j = c % nz;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const k = ii * nz + jj; if (!free[k] || vis[k]) continue; vis[k] = 1; q[qt++] = k;
      }
    }
    reach = vis; RG = { s, nx, nz, freeCells: free.reduce((a, b) => a + b, 0), reached: qt };
    return RG;
  }
  function reachableNear(x, z, r) {
    const { s, nx, nz } = RG;
    const i0 = Math.floor((x - r - B.minX) / s), i1 = Math.floor((x + r - B.minX) / s), j0 = Math.floor((z - r - B.minZ) / s), j1 = Math.floor((z + r - B.minZ) / s);
    for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) {
      if (!reach[i * nz + j]) continue;
      const cx = B.minX + (i + 0.5) * s, cz = B.minZ + (j + 0.5) * s;
      if (Math.hypot(cx - x, cz - z) <= r) return true;
    }
    return false;
  }

  function rebuild() { items.length = 0; items.push(...collectItems()); buildSoup(); buildColHash(); }
  rebuild();

  window.__cqa = {
    R, cfg, sd, slice, gapAt, push, rayNearest, flood, reachableNear, minSd, rebuild,
    get items() { return items; }, get nT() { return nT; }, excluded: () => [...excluded],
    T: () => T, triItem,
  };
  return { R, items: items.length, tris: nT, colliders: cols.length, excluded: [...excluded], bounds: B, types: [...new Set(cols.map((c) => c.type || 'circle'))] };
}

// per-collider: 16 approaches, gaps, static fit, phantom
function pageColliders([i0, i1, cfg]) {
  const Q = window.__cqa, W = window.__game.world, cols = W.colliders, R = Q.R;
  const out = [];
  for (let ci = i0; ci < Math.min(i1, cols.length); ci++) {
    const o = cols[ci];
    const rec = { id: ci, shape: o.type === 'box' ? 'box' : 'circle', x: o.x, z: o.z, r: o.r, hx: o.hx, hz: o.hz, yaw: o.yaw, approaches: [] };
    for (let k = 0; k < cfg.dirs; k++) {
      const th = (k / cfg.dirs) * Math.PI * 2;
      const p = Q.push(o, th);
      const a = { dir: k, deg: Math.round((th * 180) / Math.PI), status: p.status };
      if (p.status !== 'out-of-bounds') {
        const gp = Q.gapAt(p.x, p.z);
        a.gap = gp.gap; a.h = gp.h; a.item = gp.item; a.per = gp.per.map((q) => [q.h, q.gap]); a.x = p.x; a.z = p.z; a.sdT = p.sdT;
        // the cylinder axis is inside a solid at ankle height: he stands in a raised floor/plinth that heightAt() ignores
        a.standsInSolid = !!gp.per[0].inside;
        a.noMesh = gp.noMesh; a.exFloor = gp.exFloor;
        if (p.blockedBy !== undefined) a.blockedBy = p.blockedBy;
      }
      rec.approaches.push(a);
    }
    // static fit: signed distance from the collider boundary to the mesh slice (+ = collider outside the mesh)
    const g0 = W.heightAt(o.x, o.z), N = 32, fit = [];
    for (let k = 0; k < N; k++) {
      let bx, bz;
      if (o.type === 'box') {
        const per = 4 * (o.hx + o.hz), s = (k / N) * per, c = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0);
        let lx, lz;
        if (s < 2 * o.hx) { lx = -o.hx + s; lz = -o.hz; } else if (s < 2 * o.hx + 2 * o.hz) { lx = o.hx; lz = -o.hz + (s - 2 * o.hx); }
        else if (s < 4 * o.hx + 2 * o.hz) { lx = o.hx - (s - 2 * o.hx - 2 * o.hz); lz = o.hz; } else { lx = -o.hx; lz = o.hz - (s - 4 * o.hx - 2 * o.hz); }
        bx = o.x + lx * c + lz * sn; bz = o.z - lx * sn + lz * c;
      } else { const a = (k / N) * Math.PI * 2; bx = o.x + Math.sin(a) * o.r; bz = o.z + Math.cos(a) * o.r; }
      let w = Infinity;
      for (const h of cfg.heights) {
        const s = Q.slice(bx, bz, W.heightAt(bx, bz) + h, 1.5);
        if (s.d === Infinity) continue;
        const v = s.inside ? -s.d : s.d; if (v < w) w = v;
      }
      fit.push(w);
    }
    rec.fit = fit;
    // phantom: any solid slice within the collider dilated by 0.5 m?
    let nearest = Infinity;
    const ext = (o.type === 'box' ? Math.hypot(o.hx, o.hz) : o.r) + cfg.phantomDist;
    for (const h of cfg.heights) {
      const s = Q.slice(o.x, o.z, g0 + h, ext + 0.01);
      if (s.d !== Infinity) { const v = Q.sd(o, s.cx, s.cz); if (s.inside) nearest = Math.min(nearest, -1); else nearest = Math.min(nearest, v); }
    }
    rec.meshDist = nearest;
    out.push(rec);
  }
  return out;
}

// raycaster cross-check of (x, z, h) cases
function pageRayCheck(cases) {
  const Q = window.__cqa, W = window.__game.world;
  return cases.map(([x, z, h]) => {
    const y = W.heightAt(x, z) + h;
    const r = Q.rayNearest(x, z, y, 3);
    const s = Q.slice(x, z, y, 3);
    return { ray: r.d, rayLabel: r.label, slice: s.d, objects: r.objects };
  });
}

// ghost props: solid surfaces (0.1-1.8 m) > ghostOut outside every collider and reachable by the player
function pageGhosts(cfg) {
  const Q = window.__cqa, W = window.__game.world, B = W.bounds, R = Q.R, T = Q.T(), items = Q.items;
  const fl = Q.flood();
  const byItem = new Map();
  const v = [0, 0, 0, 0];
  for (let t = 0; t < Q.nT; t++) {
    const o = t * 12, g0 = T[o + 11];
    for (const h of cfg.heights) {
      const y = g0 + h;
      if (y < Math.min(T[o + 1], T[o + 4], T[o + 7]) || y > Math.max(T[o + 1], T[o + 4], T[o + 7])) continue;
      // inline cut
      let n = 0;
      for (let e = 0; e < 3; e++) {
        const i = o + e * 3, j = o + ((e + 1) % 3) * 3;
        let si = T[i + 1] - y, sj = T[j + 1] - y; if (si === 0) si = 1e-12; if (sj === 0) sj = 1e-12;
        if ((si > 0) === (sj > 0)) continue;
        const k = si / (si - sj); if (n < 2) { v[n * 2] = T[i] + (T[j] - T[i]) * k; v[n * 2 + 1] = T[i + 2] + (T[j + 2] - T[i + 2]) * k; } n++;
      }
      if (n < 2) continue;
      const L = Math.hypot(v[2] - v[0], v[3] - v[1]), m = Math.max(1, Math.ceil(L / 0.1));
      for (let s = 0; s <= m; s++) {
        const x = v[0] + ((v[2] - v[0]) * s) / m, z = v[1] + ((v[3] - v[1]) * s) / m;
        if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) continue;
        const c = Q.minSd(x, z, 1).d;
        if (!(c > cfg.ghostOut)) continue;
        if (!Q.reachableNear(x, z, R + 0.15)) continue;
        const ii = Q.triItem[t];
        let rec = byItem.get(ii); if (!rec) byItem.set(ii, (rec = []));
        rec.push([x, z, h, Math.min(c, 99)]);
      }
    }
  }
  // cluster per item (1.5 m grid connectivity)
  const ghosts = [];
  for (const [ii, pts] of byItem) {
    const cell = new Map();
    for (const p of pts) { const k = Math.floor(p[0] / 1.5) + ',' + Math.floor(p[1] / 1.5); (cell.get(k) || cell.set(k, []).get(k)).push(p); }
    const seen = new Set();
    for (const k of cell.keys()) {
      if (seen.has(k)) continue;
      const stack = [k], members = []; seen.add(k);
      while (stack.length) {
        const c = stack.pop(); members.push(...cell.get(c));
        const [a, b] = c.split(',').map(Number);
        for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const n = a + da + ',' + (b + db); if (cell.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); } }
      }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, mx = 0;
      for (const p of members) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); mx = Math.max(mx, p[3]); }
      const extent = Math.hypot(x1 - x0, z1 - z0);
      if (extent < cfg.ghostMinExtent || members.length < 3) continue;
      ghosts.push({ item: items[ii].label, x: (x0 + x1) / 2, z: (z0 + z1) / 2, extent, samples: members.length, maxOutside: mx, heights: [...new Set(members.map((p) => p[2]))] });
    }
  }
  ghosts.sort((a, b) => b.extent - a.extent);
  return { flood: fl, ghosts };
}

// synthetic sanity cases with known answers (added to the scene temporarily)
function pageSanity(cfg) {
  const g = window.__game, THREE = g.ctx.THREE, W = g.world, Q = window.__cqa, R = Q.R, cols = W.colliders, scene = g.ctx.scene;
  // open site: max clearance on a 6 m grid
  let best = null;
  for (let x = W.bounds.minX + 20; x < W.bounds.maxX - 20; x += 6) for (let z = W.bounds.minZ + 20; z < W.bounds.maxZ - 20; z += 6) {
    const c = Q.minSd(x, z, 3).d; if (!best || c > best.c) best = { x, z, c };
  }
  const site = best;
  const res = { site: { x: site.x, z: site.z, clearance: site.c }, cases: [] };
  const grp = new THREE.Group(); grp.name = 'qa_sanity'; scene.add(grp);
  const mat = new THREE.MeshStandardMaterial();
  // box 2.0 x 1.0 footprint, yaw 0.6, exactly matching box collider
  const bx = site.x - 5, bz = site.z, yaw = 0.6, gy = W.heightAt(bx, bz);
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.4, 1.0), mat); box.name = 'qa_box';
  box.position.set(bx, gy + 0.9, bz); box.rotation.y = yaw; grp.add(box);
  // cylinder r=0.5 (64 segments) with a circle collider r=0.53 (expected gap +3.0 cm, polygon error <= 0.06 cm)
  const cx = site.x + 5, cz = site.z, cy = W.heightAt(cx, cz);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.4, 64), mat); cyl.name = 'qa_cyl';
  cyl.position.set(cx, cy + 0.9, cz); grp.add(cyl);
  const boxCol = { type: 'box', x: bx, z: bz, hx: 1.0, hz: 0.5, yaw, qa: true };
  const cylCol = { x: cx, z: cz, r: 0.53, qa: true };
  cols.push(boxCol, cylCol);
  Q.rebuild();
  // 1) static: teleport to known gaps from the box (face, corner, inside)
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const toW = (lx, lz) => [bx + lx * c + lz * s, bz - lx * s + lz * c];
  for (const gap of [0.10, 0.02, 0, -0.05, -0.6]) {
    const [fx, fz] = toW(1.0 + R + gap, 0.1); // +x face
    const m1 = Q.gapAt(fx, fz);
    res.cases.push({ name: `box face, set gap ${gap}`, expected: gap, measured: m1.gap });
  }
  for (const gap of [0.10, 0.0]) {
    const d = (R + gap) / Math.SQRT2;
    const [qx, qz] = toW(1.0 + d, 0.5 + d); // corner, diagonal
    res.cases.push({ name: `box corner, set gap ${gap}`, expected: gap, measured: Q.gapAt(qx, qz).gap });
  }
  // 2) dynamic: push into the cylinder from 16 directions (expected +3.0..+3.06 cm)
  const gc = [];
  for (let k = 0; k < cfg.dirs; k++) { const p = Q.push(cylCol, (k / cfg.dirs) * Math.PI * 2); gc.push({ status: p.status, gap: Q.gapAt(p.x, p.z).gap }); }
  res.cylinderPush = { expected: [0.03, 0.0306], gaps: gc.map((x) => x.gap), statuses: [...new Set(gc.map((x) => x.status))] };
  // 3) dynamic: push into the exactly-fitting box collider (expected 0 if the controller resolves boxes)
  const gb = [];
  for (let k = 0; k < cfg.dirs; k++) { const p = Q.push(boxCol, (k / cfg.dirs) * Math.PI * 2); gb.push({ status: p.status, gap: Q.gapAt(p.x, p.z).gap, sdT: p.sdT }); }
  res.boxPush = { expected: 0, gaps: gb.map((x) => x.gap), statuses: [...new Set(gb.map((x) => x.status))], sdT: gb.map((x) => x.sdT) };
  // 4) raycaster vs slicer at a box face
  const [rx, rz] = toW(1.0 + R + 0.1, 0.2);
  const ry = Q.rayNearest(rx, rz, W.heightAt(rx, rz) + 0.6, 3), sl = Q.slice(rx, rz, W.heightAt(rx, rz) + 0.6, 3);
  res.rayVsSlice = { ray: ry.d, slice: sl.d, expected: R + 0.1 };
  // cleanup
  cols.splice(cols.indexOf(boxCol), 1); cols.splice(cols.indexOf(cylCol), 1);
  scene.remove(grp); box.geometry.dispose(); cyl.geometry.dispose();
  Q.rebuild();
  return res;
}

// ---------------------------------------------------------------- node side
export async function runCollideQA({ root = REPO, q = 'low', size = '480x270', env = null, log = console.log, dirs = 16, limit = null, sanity = true } = {}) {
  const t0 = Date.now();
  const cfg = { ...CFG, dirs };
  const game = await openGame({ root, query: { q, shot: 'hero_back' }, size, env });
  try {
    const { page } = game;
    const info = await page.evaluate(pageInstall, cfg);
    log(`collide_qa: ${info.colliders} colliders (${info.types.join(', ')}), player radius ${info.R} m, ${info.items} solid mesh items, ${info.tris} triangles`);
    const n = limit ? Math.min(limit, info.colliders) : info.colliders;
    const recs = [];
    const BATCH = 40;
    for (let i = 0; i < n; i += BATCH) {
      recs.push(...(await page.evaluate(pageColliders, [i, Math.min(n, i + BATCH), cfg])));
      process.stdout.write(`\r  colliders ${Math.min(n, i + BATCH)}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    process.stdout.write('\n');
    const items = await page.evaluate(() => window.__cqa.items.map((it) => it.label));
    // ---- summarise per collider
    const rows = [];
    for (const c of recs) {
      const ok = c.approaches.filter((a) => a.status === 'contact' || a.status === 'penetrated-collider');
      const worst = ok.reduce((w, a) => (!w || Math.abs(a.gap) > Math.abs(w.gap) ? a : w), null);
      const meshCount = {};
      for (const a of ok) if (a.item >= 0) meshCount[items[a.item]] = (meshCount[items[a.item]] || 0) + 1;
      const nearestMesh = Object.entries(meshCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const fit = c.fit.filter(Number.isFinite);
      c.summary = {
        tested: ok.length, blocked: c.approaches.filter((a) => a.status === 'blocked-by-other' || a.status === 'stopped-short').length,
        oob: c.approaches.filter((a) => a.status === 'out-of-bounds').length, unresolved: c.approaches.filter((a) => a.status === 'penetrated-collider').length,
        worstGapCm: worst ? worst.gap * 100 : null, worstDirDeg: worst?.deg ?? null, worstH: worst?.h ?? null, worstNoMesh: !!worst?.noMesh,
        noMeshApproaches: ok.filter((a) => a.noMesh).length,
        worstExFloorCm: (() => { const v = ok.filter((a) => a.exFloor != null); if (!v.length) return null; const w = v.reduce((m, a) => (Math.abs(a.exFloor) > Math.abs(m.exFloor) ? a : m)); return w.exFloor * 100; })(),
        minGapCm: ok.length ? Math.min(...ok.map((a) => a.gap)) * 100 : null, maxGapCm: ok.length ? Math.max(...ok.map((a) => a.gap)) * 100 : null,
        nearestMesh, fitMinCm: fit.length ? Math.min(...fit) * 100 : null, fitMaxCm: fit.length ? Math.max(...fit) * 100 : null,
        phantom: !(c.meshDist <= cfg.phantomDist),
        standsInSolid: ok.filter((a) => a.standsInSolid).length,
      };
      c.summary.pass = ok.length > 0 && ok.every((a) => Math.abs(a.gap) <= cfg.tol);
      rows.push(c);
    }
    // ---- raycaster cross-check on each collider's worst approach
    const cases = [], caseOf = [];
    for (const c of rows) {
      const ok = c.approaches.filter((a) => (a.status === 'contact' || a.status === 'penetrated-collider') && Number.isFinite(a.gap));
      const w = ok.reduce((w, a) => (!w || Math.abs(a.gap) > Math.abs(w.gap) ? a : w), null);
      if (w) { cases.push([w.x, w.z, w.h]); caseOf.push(c); }
    }
    const rays = [];
    for (let i = 0; i < cases.length; i += 60) rays.push(...(await page.evaluate(pageRayCheck, cases.slice(i, i + 60))));
    const diffs = rays.map((r) => (Number.isFinite(r.ray) && Number.isFinite(r.slice) ? Math.abs(r.ray - r.slice) * 100 : null)).filter((v) => v !== null);
    const p95d = diffs.length ? [...diffs].sort((a, b) => a - b)[Math.floor(diffs.length * 0.95)] : null;
    const rayMismatch = rays.map((r, i) => ({ id: caseOf[i].id, ray: r.ray, slice: r.slice })).filter((r) => Number.isFinite(r.ray) !== Number.isFinite(r.slice));
    log(`  raycaster cross-check: ${diffs.length} cases, max |ray - slice| ${r2(Math.max(0, ...diffs), 3)} cm, median ${r2(median(diffs), 3)} cm, ${rayMismatch.length} hit/miss mismatches`);
    // ---- ghosts
    const gh = await page.evaluate(pageGhosts, cfg);
    // ---- sanity
    const san = sanity ? await page.evaluate(pageSanity, cfg) : null;

    const tested = rows.filter((c) => c.summary.tested > 0);
    const passed = tested.filter((c) => c.summary.pass);
    const allGaps = tested.flatMap((c) => c.approaches.filter((a) => a.status === 'contact' || a.status === 'penetrated-collider').map((a) => a.gap * 100));
    const report = {
      tool: 'collide_qa', root, when: new Date().toISOString(), runtimeS: r2((Date.now() - t0) / 1000, 1),
      config: cfg, playerRadius: info.R, colliderTypes: info.types, solidItems: info.items, triangles: info.tris, excludedMeshes: info.excluded,
      errors: game.errors,
      summary: {
        colliders: rows.length, tested: tested.length, passed: passed.length, passRatePct: r2((100 * passed.length) / Math.max(1, tested.length), 1),
        approaches: rows.reduce((s, c) => s + c.approaches.length, 0), approachesInContact: allGaps.length,
        approachesWithin2cmPct: r2((100 * allGaps.filter((g) => Math.abs(g) <= cfg.tol * 100).length) / Math.max(1, allGaps.length), 1),
        noMeshApproaches: rows.reduce((s, c) => s + c.summary.noMeshApproaches, 0),
        gapMedianCm: r2(median(allGaps)), invisibleWall: allGaps.filter((g) => g > cfg.tol * 100).length, interpenetration: allGaps.filter((g) => g < -cfg.tol * 100).length,
        unresolvedApproaches: rows.reduce((s, c) => s + c.summary.unresolved, 0), blockedApproaches: rows.reduce((s, c) => s + c.summary.blocked, 0), outOfBounds: rows.reduce((s, c) => s + c.summary.oob, 0),
        phantoms: rows.filter((c) => c.summary.phantom).length, ghosts: gh.ghosts.length,
        approachesStandingInSolid: rows.reduce((s, c) => s + c.summary.standsInSolid, 0), collidersStandingInSolid: rows.filter((c) => c.summary.standsInSolid > 0).length,
        ghostsByMesh: gh.ghosts.reduce((m, g) => { const k = g.item.replace(/\[\d+\]$/, '').replace(/\d+$/, ''); m[k] = (m[k] || 0) + 1; return m; }, {}),
        rayCheck: { cases: diffs.length, maxDiffCm: r2(Math.max(0, ...diffs), 3), p95DiffCm: r2(p95d, 3), medianDiffCm: r2(median(diffs), 3), hitMissMismatches: rayMismatch.length },
      },
      byKind: {},
      colliders: rows.map((c) => ({ id: c.id, shape: c.shape, x: r2(c.x), z: r2(c.z), r: c.r, hx: c.hx, hz: c.hz, yaw: c.yaw, ...Object.fromEntries(Object.entries(c.summary).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v])),
        approaches: c.approaches.map((a) => ({ deg: a.deg, status: a.status, gapCm: a.gap !== undefined ? r2(a.gap * 100) : undefined, noMesh: a.noMesh || undefined, standsInSolid: a.standsInSolid || undefined, h: a.h, perHeightCm: a.per ? a.per.map(([h, gp]) => [h, r2(gp * 100)]) : undefined, blockedBy: a.blockedBy })) })),
      phantoms: rows.filter((c) => c.summary.phantom).map((c) => ({ id: c.id, shape: c.shape, x: r2(c.x), z: r2(c.z), r: c.r, nearestMeshFromBoundaryM: Number.isFinite(c.meshDist) ? r2(c.meshDist) : null })),
      ghosts: gh.ghosts.map((g) => ({ ...g, x: r2(g.x), z: r2(g.z), extent: r2(g.extent), maxOutside: r2(g.maxOutside) })),
      flood: gh.flood,
      sanity: san,
    };
    // group by nearest mesh family for the human summary
    for (const c of report.colliders) {
      const fam = (c.nearestMesh || (c.phantom ? '(phantom)' : '(none)')).replace(/\[\d+\]$/, '').replace(/\d+$/, '');
      const k = report.byKind[fam] ||= { n: 0, pass: 0, worstCm: [], minCm: [], maxCm: [] };
      k.n++; if (c.pass) k.pass++; if (c.worstGapCm != null) { k.worstCm.push(c.worstGapCm); k.minCm.push(c.minGapCm); k.maxCm.push(c.maxGapCm); }
    }
    for (const k of Object.values(report.byKind)) { k.medianWorstCm = r2(median(k.worstCm)); k.minCm = k.minCm.length ? r2(Math.min(...k.minCm)) : null; k.maxCm = k.maxCm.length ? r2(Math.max(...k.maxCm)) : null; delete k.worstCm; }
    if (san) report.sanity.pass = sanityPass(san, cfg);
    report.pass = report.summary.tested > 0 && report.summary.passed === report.summary.tested && report.summary.phantoms === 0 && report.summary.ghosts === 0;
    printReport(report, log);
    return report;
  } finally {
    await game.close();
  }
}

function sanityPass(s, cfg) {
  const stat = s.cases.every((c) => Math.abs(c.measured - c.expected) < 0.002);
  const cyl = s.cylinderPush.gaps.every((g) => g >= s.cylinderPush.expected[0] - 0.002 && g <= s.cylinderPush.expected[1] + 0.002);
  const ray = Math.abs(s.rayVsSlice.ray - s.rayVsSlice.expected) < 0.002 && Math.abs(s.rayVsSlice.slice - s.rayVsSlice.expected) < 0.001;
  return { staticGaps: stat, cylinderPush: cyl, rayVsSlice: ray, boxPushResolved: s.boxPush.gaps.every((g) => Math.abs(g) <= cfg.tol) };
}

function printReport(R, log) {
  const S = R.summary;
  log(`\nCOLLISION QA  (|gap| <= ${R.config.tol * 100} cm at rest, ${R.config.dirs} directions, heights ${R.config.heights.join('/')} m)  ${pf(R.pass)}`);
  log(`colliders ${S.colliders} (${R.colliderTypes.join(', ')}), tested ${S.tested}, PASS ${S.passed} -> pass rate ${S.passRatePct}%`);
  log(`approaches ${S.approaches}: in contact ${S.approachesInContact} (within +-2 cm: ${S.approachesWithin2cmPct}%), invisible wall (gap > 2 cm) ${S.invisibleWall}, interpenetration (gap < -2 cm) ${S.interpenetration}, median gap ${S.gapMedianCm} cm`);
  log(`  of the invisible-wall approaches, ${S.noMeshApproaches} have no solid triangle within 2.5 m at any of the 4 heights`);
  log(`  not usable: blocked by a neighbouring collider ${S.blockedApproaches}, start outside bounds ${S.outOfBounds}; walked INTO the collider (resolver did not stop him) ${S.unresolvedApproaches}`);
  log(`  approaches where he ends standing INSIDE a solid at 0.15 m (raised floor not in heightAt): ${S.approachesStandingInSolid} (${S.collidersStandingInSolid} colliders)`);
  log(`phantom colliders (no solid triangle within ${R.config.phantomDist} m): ${S.phantoms}; ghost props (reachable solid surface > ${R.config.ghostOut * 100} cm outside every collider): ${S.ghosts}`);
  log(`  ghosts by mesh: ${Object.entries(S.ghostsByMesh).map(([k, v]) => `${k} ${v}`).join(', ')}  (flood fill: ${R.flood.reached} of ${R.flood.freeCells} free ${R.flood.s} m cells reachable from spawn)`);
  log(`raycaster cross-check of the slicer (worst approach of each collider, 720 rays): ${S.rayCheck.cases} cases, |ray - slice| max ${S.rayCheck.maxDiffCm} cm, p95 ${S.rayCheck.p95DiffCm} cm, ${S.rayCheck.hitMissMismatches} hit/miss mismatches`);
  log('\nby nearest mesh:');
  log(table(Object.entries(R.byKind).map(([k, v]) => ({ mesh: k, colliders: v.n, pass: v.pass, medianWorstCm: v.medianWorstCm, minGapCm: v.minCm, maxGapCm: v.maxCm })), ['mesh', 'colliders', 'pass', 'medianWorstCm', 'minGapCm', 'maxGapCm']));
  const worst = [...R.colliders].filter((c) => c.worstGapCm != null).sort((a, b) => Math.abs(b.worstGapCm) - Math.abs(a.worstGapCm)).slice(0, 15)
    .map((c) => ({ id: c.id, shape: c.shape + (c.shape === 'box' ? ` ${r2(c.hx)}x${r2(c.hz)}` : ` r${r2(c.r)}`), pos: `${c.x},${c.z}`, mesh: c.nearestMesh, worstGapCm: c.worstNoMesh ? `>=${c.worstGapCm} (no mesh)` : c.worstGapCm, dir: c.worstDirDeg, h: c.worstH, exFloor: c.standsInSolid ? c.worstExFloorCm : '', range: `${c.minGapCm}..${c.maxGapCm}`, fit: `${c.fitMinCm}..${c.fitMaxCm}`, tested: c.tested }));
  log('\nworst colliders (gap = cylinder-to-triangle at rest, + = invisible wall, - = interpenetration; exFloor = worst gap ignoring heights');
  log('where he stands inside a raised floor; fit = static collider-boundary-to-mesh range; ">=250 (no mesh)" = no solid within 2.5 m):');
  log(table(worst, ['id', 'shape', 'pos', 'mesh', 'worstGapCm', 'dir', 'h', 'exFloor', 'range', 'fit', 'tested']));
  if (R.phantoms.length) { log('\nphantoms:'); log(table(R.phantoms.slice(0, 10), ['id', 'shape', 'x', 'z', 'r', 'nearestMeshFromBoundaryM'])); }
  if (R.ghosts.length) { log(`\nghosts (top 12 of ${R.ghosts.length}):`); log(table(R.ghosts.slice(0, 12), ['item', 'x', 'z', 'extent', 'samples', 'maxOutside', 'heights'])); }
  if (R.sanity) {
    const s = R.sanity;
    log(`\nsanity (synthetic, site ${r2(s.site.x)},${r2(s.site.z)}):`);
    for (const c of s.cases) log(`  ${c.name.padEnd(28)} expected ${(c.expected * 100).toFixed(2).padStart(7)} cm  measured ${(c.measured * 100).toFixed(2).padStart(7)} cm`);
    log(`  cylinder r0.50 + circle collider r0.53, 16 pushes: gaps ${Math.min(...s.cylinderPush.gaps.map((g) => g * 100)).toFixed(2)}..${Math.max(...s.cylinderPush.gaps.map((g) => g * 100)).toFixed(2)} cm (expected 3.00..3.06)  ${pf(s.pass.cylinderPush)}`);
    log(`  box + exactly fitting box collider, 16 pushes: gaps ${Math.min(...s.boxPush.gaps.map((g) => g * 100)).toFixed(1)}..${Math.max(...s.boxPush.gaps.map((g) => g * 100)).toFixed(1)} cm (expected 0)  statuses ${s.boxPush.statuses.join(',')}  -> controller ${s.pass.boxPushResolved ? 'resolves' : 'DOES NOT resolve'} box colliders`);
    log(`  raycaster vs slicer at a box face: ray ${(s.rayVsSlice.ray * 100).toFixed(2)} cm, slice ${(s.rayVsSlice.slice * 100).toFixed(2)} cm, expected ${(s.rayVsSlice.expected * 100).toFixed(2)} cm`);
    log(`  measurement sanity: static ${pf(s.pass.staticGaps)}, dynamic cylinder ${pf(s.pass.cylinderPush)}, raycaster ${pf(s.pass.rayVsSlice)}`);
  }
  log(`\nCOLLIDE QA OVERALL: ${pf(R.pass)}  (runtime ${R.runtimeS}s)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const R = await runCollideQA({ root: path.resolve(a.root || REPO), q: a.q || 'low', size: a.size || '480x270', dirs: Number(a.dirs || 16), limit: a.limit ? Number(a.limit) : null, sanity: !a['no-sanity'] });
  writeJson(a.json, R);
  process.exit(0);
}
