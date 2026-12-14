// Camera occlusion queries against real scene geometry.
// Collects solid scenery meshes (lanterns, pavilion, walls, rocks, pine trunks/cores ...) from the
// scene, precomputes world bounding spheres (per instance for InstancedMesh), and each frame
// raycasts only the few pieces near the camera boom through a pool of proxy meshes.
// Opt-in/out per object: userData.cameraOccluder = true / userData.cameraIgnore = true.
import * as THREE from 'three';

const SKIP = /sky|terrain|ridge|barley|mist|glow|card|path|particle|cloud|water|fx|vfx|decal|shadow/i;
const MIN_RADIUS = 0.3; // trim, rafter ends, small ornaments never matter to the lens
const REFRESH = 1.0; // s of sim time between scene re-scans (cheap: tens of objects)

// Heavy instanced props (stone lanterns: ~2.5k tris each) are ray-tested against a stepped lathe
// hull built from each slice's max radial extent: conservative, ~10x fewer triangles.
const HULL_MIN_TRIS = 400;
const hullMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const hullCache = new WeakMap();
function hullFor(g) {
  let h = hullCache.get(g);
  if (h !== undefined) return h;
  const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  if (tris < HULL_MIN_TRIS) { hullCache.set(g, null); return null; }
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox, pos = g.attributes.position;
  const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
  const N = 14, y0 = bb.min.y, hgt = Math.max(1e-3, bb.max.y - y0);
  const rMax = new Float32Array(N);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.min(N - 1, Math.floor(((pos.getY(i) - y0) / hgt) * N));
    const rr = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz);
    if (rr > rMax[k]) rMax[k] = rr;
  }
  const pts = [new THREE.Vector2(0, y0)];
  for (let k = 0; k < N; k++) {
    const r = Math.max(0.02, rMax[k]);
    pts.push(new THREE.Vector2(r, y0 + (hgt * k) / N), new THREE.Vector2(r, y0 + (hgt * (k + 1)) / N));
  }
  pts.push(new THREE.Vector2(0, y0 + hgt));
  h = new THREE.LatheGeometry(pts, 12);
  h.translate(cx, 0, cz);
  h.computeBoundingSphere(); h.computeBoundingBox();
  hullCache.set(g, h);
  return h;
}

// Large static non-instanced meshes (pavilion roof/floor, ~2k tris each) get a small world-space
// BVH (leaf <= 16 tris) built once, so a ray only tests the few triangles it actually passes.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _hit = new THREE.Vector3(), _box = new THREE.Box3();
class TriBVH {
  constructor(mesh) {
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
    const n = idx ? idx.count / 3 : pos.count / 3;
    const t = new Float32Array(n * 9), cen = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        const vi = idx ? idx.getX(i * 3 + j) : i * 3 + j;
        v.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld);
        t[i * 9 + j * 3] = v.x; t[i * 9 + j * 3 + 1] = v.y; t[i * 9 + j * 3 + 2] = v.z;
      }
      for (let k = 0; k < 3; k++) cen[i * 3 + k] = (t[i * 9 + k] + t[i * 9 + 3 + k] + t[i * 9 + 6 + k]) / 3;
    }
    this.t = t; this.order = new Uint32Array(n).map((_, i) => i);
    this.nodes = [];
    this.root = this.build(0, n, cen);
  }
  build(start, end, cen) {
    const box = new THREE.Box3(); const t = this.t, o = this.order;
    for (let i = start; i < end; i++) { const b = o[i] * 9; for (let j = 0; j < 9; j += 3) box.expandByPoint(_a.set(t[b + j], t[b + j + 1], t[b + j + 2])); }
    const node = { box, start, end, l: null, r: null };
    if (end - start > 16) {
      const size = box.getSize(_b), ax = size.x > size.y ? (size.x > size.z ? 0 : 2) : (size.y > size.z ? 1 : 2);
      const sub = Array.from(o.subarray(start, end)).sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax]);
      o.set(sub, start);
      const mid = (start + end) >> 1;
      node.l = this.build(start, mid, cen); node.r = this.build(mid, end, cen);
    }
    return node;
  }
  raycast(raycaster, hits) {
    const ray = raycaster.ray, far = raycaster.far, t = this.t, o = this.order;
    let best = far;
    const stack = [this.root];
    while (stack.length) {
      const nd = stack.pop();
      if (!ray.intersectBox(nd.box, _hit) || ray.origin.distanceTo(_hit) > best) continue;
      if (nd.l) { stack.push(nd.l, nd.r); continue; }
      for (let i = nd.start; i < nd.end; i++) {
        const b = o[i] * 9;
        _a.set(t[b], t[b + 1], t[b + 2]); _b.set(t[b + 3], t[b + 4], t[b + 5]); _c.set(t[b + 6], t[b + 7], t[b + 8]);
        if (ray.intersectTriangle(_a, _b, _c, false, _hit)) { const d = ray.origin.distanceTo(_hit); if (d < best) best = d; }
      }
    }
    if (best < far) hits.push({ distance: best });
  }
}
const bvhCache = new WeakMap();

export function createOcclusion(scene) {
  let entries = [];        // { mesh, spheres: Float32Array (x,y,z,r)*n | null, sphere: Sphere | null }
  let since = Infinity;
  const raycaster = new THREE.Raycaster();
  const hits = [];
  const pool = [];
  let active = [];         // proxies + plain meshes for this frame
  const tmpM = new THREE.Matrix4();
  const tmpS = new THREE.Sphere();
  const dir = new THREE.Vector3();

  function excludedRoots() {
    // any top-level object that holds a SkinnedMesh is a character/creature, never an occluder
    const ex = new Set();
    for (const top of scene.children) {
      let skinned = false;
      top.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
      if (skinned) ex.add(top);
    }
    return ex;
  }

  function wanted(o) {
    if (!o.isMesh || o.isSkinnedMesh) return false;
    if (o.userData.cameraOccluder) return true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.depthWrite === false || m.visible === false) return false;
    if (o.frustumCulled === false) return false;   // sky domes, far ridges, field-wide cards
    if (SKIP.test(o.name) || (o.parent && SKIP.test(o.parent.name))) return false;
    if (!o.geometry || !o.geometry.attributes.position) return false;
    return true;
  }

  function collect() {
    const ex = excludedRoots();
    const out = [];
    const walk = (o) => {
      if (!o.visible || o.userData.cameraIgnore || ex.has(o)) return;
      if (wanted(o)) {
        const g = o.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        o.updateWorldMatrix(true, false);
        const sc = o.matrixWorld.getMaxScaleOnAxis();
        if (g.boundingSphere.radius * sc < MIN_RADIUS && !o.userData.cameraOccluder) { for (const c of o.children) walk(c); return; }
        o.updateWorldMatrix(true, false);
        if (o.isInstancedMesh) {
          const n = o.count, sp = new Float32Array(n * 4);
          for (let i = 0; i < n; i++) {
            o.getMatrixAt(i, tmpM);
            tmpM.premultiply(o.matrixWorld);
            tmpS.copy(g.boundingSphere).applyMatrix4(tmpM);
            sp[i * 4] = tmpS.center.x; sp[i * 4 + 1] = tmpS.center.y; sp[i * 4 + 2] = tmpS.center.z; sp[i * 4 + 3] = tmpS.radius;
          }
          out.push({ mesh: o, spheres: sp, sphere: null });
        } else {
          const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
          let target = o;
          if (tris >= HULL_MIN_TRIS && !g.morphAttributes?.position) {
            let b = bvhCache.get(o);
            if (!b) { b = new TriBVH(o); bvhCache.set(o, b); }
            target = b;
          }
          out.push({ mesh: target, spheres: null, sphere: g.boundingSphere.clone().applyMatrix4(o.matrixWorld) });
        }
      }
      for (const c of o.children) walk(c);
    };
    for (const c of scene.children) walk(c);
    entries = out;
  }

  function proxy(i, mesh, idx) {
    let p = pool[i];
    if (!p) { p = new THREE.Mesh(); p.matrixAutoUpdate = false; pool[i] = p; }
    const hull = hullFor(mesh.geometry);
    p.geometry = hull || mesh.geometry; p.material = hull ? hullMat : mesh.material;
    mesh.getMatrixAt(idx, tmpM);
    p.matrixWorld.multiplyMatrices(mesh.matrixWorld, tmpM);
    return p;
  }

  return {
    get count() { return entries.length; },
    // Gather pieces whose bounds touch the sphere (cx,cy,cz,R) around the boom. Call once per frame.
    prepare(dt, cx, cy, cz, R) {
      since += dt;
      if (since >= REFRESH) { since = 0; collect(); }
      active = [];
      let np = 0;
      for (const e of entries) {
        if (e.sphere) {
          const s = e.sphere, rr = s.radius + R;
          const dx = s.center.x - cx, dy = s.center.y - cy, dz = s.center.z - cz;
          if (dx * dx + dy * dy + dz * dz < rr * rr) active.push(e.mesh);
        } else {
          const sp = e.spheres;
          for (let i = 0, n = sp.length / 4; i < n; i++) {
            const rr = sp[i * 4 + 3] + R;
            const dx = sp[i * 4] - cx, dy = sp[i * 4 + 1] - cy, dz = sp[i * 4 + 2] - cz;
            if (dx * dx + dy * dy + dz * dz < rr * rr) active.push(proxy(np++, e.mesh, i));
          }
        }
      }
      return active.length;
    },
    // Distance along a -> b to the first hit among prepared pieces (Infinity if clear).
    cast(a, b) {
      if (!active.length) return Infinity;
      dir.subVectors(b, a);
      const len = dir.length();
      if (len < 1e-4) return Infinity;
      raycaster.set(a, dir.multiplyScalar(1 / len));
      raycaster.near = 0; raycaster.far = len;
      hits.length = 0;
      for (const m of active) m.raycast(raycaster, hits);
      let best = Infinity;
      for (const h of hits) if (h.distance < best) best = h.distance;
      return best;
    },
    refresh() { since = Infinity; },
    debugActive() { return active.map((m) => (m.geometry ? (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 : -1)); },
  };
}
