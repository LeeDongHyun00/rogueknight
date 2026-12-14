// Shared 2D (XZ) collision against world.colliders. Lead-owned; used by the player controller,
// the follow camera and QA tools so every system agrees on the same geometry.
//
// Collider shapes (docs/CONTRACTS.md):
//   circle: { x, z, r }                                  (type omitted or 'circle')
//   box:    { type: 'box', x, z, hx, hz, yaw }           oriented rectangle, half extents hx/hz,
//                                                        yaw = rotation about +Y (radians, three.js convention)
// Optional on any shape: y0, y1 (world-space vertical extent; ignored when absent).

const EPS = 1e-6;

// Signed distance from point (px, pz) to the collider boundary (negative = inside).
export function sdCollider(o, px, pz) {
  if (o.type === 'box') {
    const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
    const dx = px - o.x, dz = pz - o.z;
    // world -> local (inverse rotation about Y; three.js: x' = x c + z s, z' = -x s + z c)
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const qx = Math.abs(lx) - o.hx, qz = Math.abs(lz) - o.hz;
    const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
    return Math.hypot(ox, oz) + Math.min(Math.max(qx, qz), 0);
  }
  return Math.hypot(px - o.x, pz - o.z) - o.r;
}

// Outward normal (unit) at the closest boundary point, for a point near/inside the collider.
function pushDir(o, px, pz) {
  if (o.type === 'box') {
    const yaw = o.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = px - o.x, dz = pz - o.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const qx = Math.abs(lx) - o.hx, qz = Math.abs(lz) - o.hz;
    let nx, nz;
    if (qx > 0 || qz > 0) {
      const cx = Math.min(Math.max(lx, -o.hx), o.hx), cz = Math.min(Math.max(lz, -o.hz), o.hz);
      nx = lx - cx; nz = lz - cz;
      const d = Math.hypot(nx, nz) || EPS; nx /= d; nz /= d;
    } else if (qx > qz) { nx = Math.sign(lx) || 1; nz = 0; } else { nx = 0; nz = Math.sign(lz) || 1; }
    // local -> world
    return [nx * c + nz * s, -nx * s + nz * c];
  }
  const dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz) || EPS;
  return [dx / d, dz / d];
}

function yOverlap(o, y, h) {
  if (y === undefined || (o.y0 === undefined && o.y1 === undefined)) return true;
  const lo = o.y0 ?? -Infinity, hi = o.y1 ?? Infinity;
  return y + h > lo && y < hi;
}

// Push a circle of `radius` at pos {x,z} (mutated) out of all colliders. Returns number of contacts.
// opts.y / opts.height: optional vertical extent of the mover (for colliders that set y0/y1).
export function resolveCircle(pos, radius, colliders, opts = {}) {
  if (!colliders || !colliders.length) return 0;
  const passes = opts.passes ?? 3;
  let contacts = 0;
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < colliders.length; i++) {
      const o = colliders[i];
      if (!yOverlap(o, opts.y, opts.height ?? 1.8)) continue;
      const sd = sdCollider(o, pos.x, pos.z);
      if (sd < radius) {
        const [nx, nz] = pushDir(o, pos.x, pos.z);
        const push = radius - sd;
        pos.x += nx * push; pos.z += nz * push;
        moved = true; if (pass === 0) contacts++;
      }
    }
    if (!moved) break;
  }
  return contacts;
}

// Smallest signed clearance between a circle and any collider (negative = penetration).
export function clearance(px, pz, radius, colliders) {
  let best = Infinity;
  for (const o of colliders || []) best = Math.min(best, sdCollider(o, px, pz) - radius);
  return best;
}

// 2D segment test: first t in [0,1] where segment a->b comes within `radius` of a collider, or 1.
export function sweepSegment(ax, az, bx, bz, radius, colliders, steps = 24) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    if (clearance(x, z, radius, colliders) < 0) return (i - 1) / steps;
  }
  return 1;
}
