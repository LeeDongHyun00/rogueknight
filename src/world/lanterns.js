// 석등 (Korean stone lanterns): octagonal base slab, down-turned lotus pedestal, slender octagonal pillar,
// up-turned lotus, firebox with four glowing openings, octagonal roof with lifted corners, jewel finial.
// One instanced stone draw + one instanced glow draw; up to 4 real point lights follow the nearest lit lanterns.
import * as THREE from 'three';
import { lathe, prep, merge } from './geom.js';
import { LANTERN_OFFSET, PLAZA, SITES, pathX } from './config.js';

export function lanternGeometry(segs = 32) {
  const profile = [
    [0.0, 0.2], // (square 지대석 ground slab is a separate box, see below)
    [0.64, 0.2], [0.64, 0.28], [0.62, 0.31], [0.56, 0.37], [0.46, 0.44], [0.32, 0.5], [0.22, 0.54], // 하대석 + 복련
    [0.2, 0.58], [0.155, 0.6], [0.145, 1.38], [0.19, 1.41], // 간주석 pillar
    [0.24, 1.44], [0.36, 1.5], [0.47, 1.57], [0.53, 1.63], [0.53, 1.67], [0.44, 1.69], // 상대석 + 앙련
    [0.31, 1.69], [0.31, 2.14], [0.37, 2.15], // 화사석 firebox
    [0.62, 2.19], [0.7, 2.23], [0.7, 2.28], [0.6, 2.31], [0.44, 2.36], [0.3, 2.42], [0.2, 2.47], [0.14, 2.5], // 옥개석 roof
    [0.12, 2.55], [0.145, 2.58], [0.1, 2.61], [0.13, 2.66], [0.135, 2.72], [0.1, 2.8], [0.045, 2.86], [0.0, 2.89], // 상륜 + 보주
  ];
  const geo = lathe(profile, { segs, oct: true, lift: { y: 2.255, band: 0.05, amp: 0.075, out: 0.06 } });
  // lotus petals (scallops) on the two lotus bands
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const inLow = y > 0.29 && y < 0.53, inUp = y > 1.43 && y < 1.66;
    if (!inLow && !inUp) continue;
    const th = Math.atan2(x, z);
    const w = Math.pow(Math.abs(Math.cos(th * 8)), 0.7);
    const k = 0.9 + 0.1 * w;
    p.setXYZ(i, x * k, y, z * k);
  }
  geo.computeVertexNormals();
  // square ground slab (지대석): exact box footprint for the collider
  // deep enough (top 0.26, bottom -0.36) that a lantern on a slope never leaves a buried uphill face or a
  // floating downhill edge: the slab is seated on the highest ground under it
  const slab = new THREE.BoxGeometry(SLAB * 2, 0.62, SLAB * 2, 2, 1, 2);
  slab.translate(0, -0.05, 0);
  return merge([prep(geo), prep(slab)]);
}
export const SLAB = 0.74; // half-size of the square base slab (m, before per-lantern scale)

function windowGeometry() {
  const parts = [];
  const ap = 0.31 * Math.cos(Math.PI / 8) + 0.004;
  for (let k = 0; k < 4; k++) {
    const th = Math.PI / 8 + (k * Math.PI) / 2;
    const g = new THREE.PlaneGeometry(0.15, 0.25);
    g.translate(0, 1.92, ap);
    g.rotateY(th);
    parts.push(g);
  }
  // inner glowing core seen through the openings (a small octagonal prism)
  const core = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8, 1, true);
  core.translate(0, 1.92, 0);
  const all = [...parts.map((g) => g.toNonIndexed()), core.toNonIndexed()];
  for (const g of all) { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); }
  let n = 0; all.forEach((g) => (n += g.attributes.position.count));
  const pos = new Float32Array(n * 3); let o = 0;
  all.forEach((g) => { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return out;
}

export function createLanterns(ctx, { heightAt, stoneMat, colliders }) {
  const { scene, rand } = ctx;
  const spots = [];
  // a pair at the path head and two pairs on the plaza approach; the rest are clustered at the buildings
  for (const z of [23, -25, -36]) for (const s of [-1, 1]) spots.push({ x: pathX(z) + s * LANTERN_OFFSET, z, yaw: rand() * 0.2 - 0.1 });
  const gx = pathX(SITES.precinct.z), gz = SITES.precinct.z;
  for (const s of [-1, 1]) spots.push({ x: gx + s * (SITES.precinct.GW + 1.3), z: gz + 2.2, yaw: rand() * 0.2 - 0.1 }); // flanking the gate
  { const J = SITES.midJeongja; for (const s of [-1, 1]) spots.push({ x: J.x + 6.0, z: J.z + s * 2.9, yaw: Math.PI / 2 }); } // 정자 front
  for (const s of [-1, 1]) spots.push({ x: -11.6, z: -24 + s * 4.6, yaw: Math.PI / 2 }); // hallL front corners
  for (const s of [-1, 1]) spots.push({ x: 12.6, z: -30.5 + s * 4.6, yaw: -Math.PI / 2 }); // hallR front corners
  for (const a of [35, -35, 148, -148]) {
    const r = a > 90 || a < -90 ? 19.6 : 19.2;
    const th = (a * Math.PI) / 180;
    spots.push({ x: PLAZA.x + Math.sin(th) * r, z: PLAZA.z + Math.cos(th) * r, yaw: th });
  }
  const unlit = new Set([3, 11]);
  const geo = lanternGeometry(ctx.quality.tier === 'high' ? 32 : 16);
  const body = new THREE.InstancedMesh(geo, stoneMat, spots.length);
  body.castShadow = true; body.receiveShadow = true;
  body.name = 'lanterns';
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const glow = new THREE.InstancedMesh(windowGeometry(), glowMat, spots.length);
  glow.name = 'lantern_glow';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const lit = [];
  spots.forEach((s, i) => {
    let hMax = -1e9;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) hMax = Math.max(hMax, heightAt(s.x + a * SLAB * 1.08, s.z + c * SLAB * 1.08));
    const y = hMax - 0.05;
    const k = s.k ?? 0.95 + rand() * 0.12;
    const yaw = s.yaw + (rand() - 0.5) * 0.1;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    sc.set(k, k, k);
    m.compose(new THREE.Vector3(s.x, y, s.z), q, sc);
    body.setMatrixAt(i, m);
    glow.setMatrixAt(i, m);
    const on = !unlit.has(i);
    glow.setColorAt(i, on ? new THREE.Color(2.6, 1.05, 0.3) : new THREE.Color(0.035, 0.03, 0.025));
    if (on) lit.push(new THREE.Vector3(s.x, y + 1.92 * k, s.z));
    colliders.push({ type: 'box', x: s.x, z: s.z, hx: SLAB * k, hz: SLAB * k, yaw: yaw });
  });
  body.computeBoundingSphere(); glow.computeBoundingSphere();
  scene.add(body, glow);

  // Real point lights (<=4) reassigned to the lit lanterns nearest the focus.
  const nLights = ctx.quality.tier === 'low' ? 2 : 4;
  const lights = [];
  for (let i = 0; i < nLights; i++) {
    const L = new THREE.PointLight(0xffa04a, 5.5, 10, 1.6);
    L.castShadow = false;
    scene.add(L);
    lights.push(L);
  }
  const order = lit.map((p, i) => i);
  return {
    lit, body, glow,
    // extra warm sources (arena braziers) that the real point lights may also be assigned to
    addLit(points) { for (const p of points) { order.push(lit.length); lit.push(p); } },
    update(focus, t) {
      if (!focus) return;
      order.sort((a, b) => lit[a].distanceToSquared(focus) - lit[b].distanceToSquared(focus));
      lights.forEach((L, i) => {
        const p = lit[order[i]];
        L.position.copy(p);
        L.intensity = 5.5 * (0.92 + 0.08 * Math.sin(t * 9.0 + i * 2.1) * Math.sin(t * 5.3 + i));
      });
    },
  };
}
