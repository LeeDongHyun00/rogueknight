// Geometry helpers: octagonal lathes (with lotus scallops / upturned eave corners), safe merging.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Normalise to non-indexed position/normal/uv (+ optional constant vertex colour) so anything merges.
export function prep(geo, color = null, flat = false) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (flat || !g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
  if (color) {
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    const col = new THREE.Color(color);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}
export function merge(list) {
  const out = mergeGeometries(list, false);
  if (!out) throw new Error('merge failed');
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

// Lathe from [r, y] profile; options: oct (project onto octagon), scallop {n, amp, y0, y1}, lift {amp, y}
export function lathe(profile, { segs = 32, oct = true, scallop = null, lift = null, flat = false } = {}) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  const geo = new THREE.LatheGeometry(pts, segs);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = Math.hypot(v.x, v.z);
    if (r < 1e-4) continue;
    let th = Math.atan2(v.x, v.z);
    let k = 1;
    const sector = Math.PI / 4;
    const m = ((th % sector) + sector) % sector; // 0..sector
    if (oct) k *= Math.cos(Math.PI / 8) / Math.cos(m - Math.PI / 8);
    if (scallop && v.y >= scallop.y0 - 1e-4 && v.y <= scallop.y1 + 1e-4) {
      const w = Math.pow(Math.abs(Math.cos(th * scallop.n * 0.5)), 0.6);
      k *= 1 - scallop.amp + scallop.amp * w;
    }
    let dy = 0;
    if (lift && Math.abs(v.y - lift.y) < (lift.band || 0.02)) {
      const cornerness = 1 - Math.abs(m - Math.PI / 8) / (Math.PI / 8); // 1 at mid-edge... invert
      const c = 1 - cornerness; // 1 at corners
      dy = lift.amp * Math.pow(c, 3);
      k *= 1 + (lift.out || 0) * Math.pow(c, 2);
    }
    p.setXYZ(i, v.x * k, v.y + dy, v.z * k);
  }
  geo.computeVertexNormals();
  return flat ? prep(geo, null, true) : geo;
}

export function box(w, h, d, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}
export function cyl(rt, rb, h, segs, x = 0, y = 0, z = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  g.translate(x, y + h / 2, z);
  return g;
}
// world-ish planar UVs from positions (for textures that should tile in metres)
export function planarUV(geo, scale = 0.5, axis = 'auto') {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (axis === 'y' || (axis === 'auto' && ay >= ax && ay >= az)) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
