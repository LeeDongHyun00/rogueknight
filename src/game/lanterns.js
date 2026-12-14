// 석등 objective: light 3 stone lanterns by standing near them (2 s; hold interact = faster) once
// enough light shards were gathered. Uses world.lanterns when the world exposes them, else picks 3
// points on the way from spawn to the arena and builds simple stone lanterns there.
import { clamp, smooth } from './util.js';

export const THRESHOLDS = [50, 120, 195]; // total shards needed to light the 1st / 2nd / 3rd lantern

function lanternPoint(l, THREE) {
  if (!l) return null;
  if (l.isVector3) return l.clone();
  if (l.position && l.position.isVector3) return l.position.clone();
  if (l.isObject3D) return l.getWorldPosition(new THREE.Vector3());
  if (typeof l.x === 'number' && typeof l.z === 'number') return new THREE.Vector3(l.x, l.y || 0, l.z);
  return null;
}

export function createLanterns(game) {
  const { ctx, world } = game;
  const { THREE } = ctx;
  const spawn = world.spawn || new THREE.Vector3();
  const arena = (world.arena && world.arena.center) || new THREE.Vector3(0, 0, -60);
  const ax = arena.x - spawn.x, az = arena.z - spawn.z, L = Math.hypot(ax, az) || 1;
  const ux = ax / L, uz = az / L;
  let pts = [];
  let fromWorld = false;
  const wl = Array.isArray(world.lanterns) ? world.lanterns.map((l) => lanternPoint(l, THREE)).filter(Boolean) : [];
  if (wl.length >= 3) {
    // choose three spread along the spawn -> arena axis (closest to 25 / 55 / 85 %)
    fromWorld = true;
    const used = new Set();
    for (const f of [0.25, 0.55, 0.85]) {
      let best = -1, bd = 1e9;
      wl.forEach((p, i) => {
        if (used.has(i)) return;
        const t = ((p.x - spawn.x) * ux + (p.z - spawn.z) * uz) / L;
        const d = Math.abs(t - f);
        if (d < bd) { bd = d; best = i; }
      });
      used.add(best); pts.push({ p: wl[best], worldIndex: best });
    }
  } else {
    const side = [1, -1, 1];
    [0.3, 0.55, 0.8].forEach((f, i) => {
      const off = 4.5 * side[i];
      const x = spawn.x + ax * f - uz * off, z = spawn.z + az * f + ux * off;
      pts.push({ p: new THREE.Vector3(x, game.heightAt(x, z), z), worldIndex: -1 });
    });
  }
  const list = pts.map((o, i) => ({ index: i, pos: o.p, worldIndex: o.worldIndex, lit: false, progress: 0, litT: 0, near: false }));
  const group = new THREE.Group(); group.name = 'lanterns';

  // fallback stone lanterns (석등): base, pillar, fire chamber posts, flared octagonal roof, jewel
  let stoneMesh = null;
  if (!fromWorld) {
    const parts = [];
    const add = (g, y) => { g.translate(0, y, 0); parts.push(g.index ? g.toNonIndexed() : g); };
    add(new THREE.CylinderGeometry(0.62, 0.7, 0.22, 8), 0.11);
    add(new THREE.CylinderGeometry(0.42, 0.55, 0.2, 8), 0.32);
    add(new THREE.CylinderGeometry(0.14, 0.16, 1.0, 8), 0.92);
    add(new THREE.CylinderGeometry(0.46, 0.22, 0.2, 8), 1.5);
    for (let k = 0; k < 4; k++) { const g = new THREE.BoxGeometry(0.09, 0.46, 0.09); const a = (k / 4) * Math.PI * 2 + Math.PI / 4; g.translate(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3); add(g, 1.83); }
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 8), 2.08);
    const roof = new THREE.CylinderGeometry(0.12, 0.78, 0.3, 8); const rp = roof.attributes.position;
    for (let i = 0; i < rp.count; i++) { const y = rp.getY(i); if (y < 0) { const x = rp.getX(i), z = rp.getZ(i); const a = Math.atan2(z, x); rp.setY(i, y + 0.07 * Math.abs(Math.cos(a * 4))); } }
    add(roof, 2.26);
    add(new THREE.SphereGeometry(0.13, 8, 6), 2.5);
    add(new THREE.ConeGeometry(0.07, 0.2, 8), 2.67);
    for (const g of parts) if (g.attributes.uv) g.deleteAttribute('uv');
    const merged = mergeAll(THREE, parts);
    merged.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.92, metalness: 0.0, flatShading: true });
    stoneMesh = new THREE.InstancedMesh(merged, mat, list.length);
    stoneMesh.castShadow = true; stoneMesh.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    list.forEach((l, i) => { m4.makeRotationY(i * 0.7); m4.setPosition(l.pos.x, l.pos.y, l.pos.z); stoneMesh.setMatrixAt(i, m4); });
    stoneMesh.instanceMatrix.needsUpdate = true;
    group.add(stoneMesh);
  }
  // world colliders for our own lanterns (only while the game layer is visible)
  const myCols = fromWorld ? [] : list.map((l) => ({ x: l.pos.x, z: l.pos.z, r: 0.6, game: true }));

  // light pillar beacons (one instanced draw)
  // soft volumetric cone: narrow at the flame, opening upward; edges and height fade smoothly
  const beamGeo = new THREE.CylinderGeometry(1.0, 0.16, 1, 28, 6, true); beamGeo.translate(0, 0.5, 0);
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
  beamGeo.setAttribute('aB', aB);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `attribute vec2 aB; varying vec2 vB; varying float vY; varying vec3 vN; varying vec3 vW;
      void main(){ vB = aB; vY = position.y; vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0); vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec2 vB; varying float vY; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float ndv = abs(dot(normalize(vN), V));
        float edge = ndv * ndv * ndv * (3.0 - 2.0 * ndv);           // feathered silhouette
        float fall = exp(-vY * 3.2) * smoothstep(0.0, 0.12, vY) * (1.0 - smoothstep(0.6, 1.0, vY));
        float streak = 0.75 + 0.25 * sin(vY * 9.0 - uTime * 1.6 + vN.x * 5.0 + vN.z * 3.0);
        vec3 c = mix(vec3(2.2, 1.45, 0.5), vec3(2.6, 1.9, 1.0), vB.y) * mix(1.2, 0.7, vY);
        gl_FragColor = vec4(c, edge * fall * vB.x * streak * 0.8);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, list.length);
  beams.frustumCulled = false; beams.renderOrder = 5;
  group.add(beams);
  const bm = new THREE.Matrix4();
  const flameH = fromWorld ? 1.9 : 1.84;

  const api = { list, group, fromWorld, thresholds: THRESHOLDS };
  api.enableColliders = (on) => {
    const cols = world.colliders;
    if (!Array.isArray(cols) || !myCols.length) return;
    for (const c of myCols) { const i = cols.indexOf(c); if (i >= 0) cols.splice(i, 1); }
    if (on) cols.push(...myCols);
  };
  api.litCount = () => list.reduce((n, l) => n + (l.lit ? 1 : 0), 0);
  api.required = () => THRESHOLDS[Math.min(THRESHOLDS.length - 1, api.litCount())];
  api.available = () => game.run.shardsTotal >= api.required() && api.litCount() < list.length;
  api.nextTarget = () => {
    const p = game.player.position;
    let best = null, bd = 1e9;
    for (const l of list) { if (l.lit) continue; const d = Math.hypot(l.pos.x - p.x, l.pos.z - p.z); if (d < bd) { bd = d; best = l; } }
    return best;
  };
  api.reset = () => {
    for (const l of list) { l.lit = false; l.progress = 0; l.litT = 0; l.near = false; try { world.setLanternLit?.(l.worldIndex >= 0 ? l.worldIndex : l.index, false); } catch {} }
  };
  api.seedShards = () => { for (const l of list) game.shards.float(l.pos.x, l.pos.z, 5, l.index); };
  api.light = (l) => {
    if (l.lit) return;
    l.lit = true; l.progress = 1; l.litT = 0;
    try { world.setLanternLit?.(l.worldIndex >= 0 ? l.worldIndex : l.index, true); } catch {}
    const n = api.litCount();
    game.events.emit('lantern:lit', { index: l.index, lit: n, total: list.length });
    game.onLanternLit(l, n);
  };

  api.update = (dt, t, active) => {
    const p = game.player.position;
    const fx = game.fx.particles;
    const deco = game.fx.decals;
    const avail = api.available();
    let nearAny = null;
    for (const l of list) {
      const d = Math.hypot(l.pos.x - p.x, l.pos.z - p.z);
      l.near = d < 2.6;
      if (!l.lit && active) {
        if (l.near && avail && !game.combat.st.dead) {
          const rate = game.input.interact ? 1.25 : 0.6;
          l.progress = Math.min(1, l.progress + dt * rate);
          nearAny = l;
          if (game.rng() < dt * 30) { const a = game.rng() * 6.283; fx.spawn(l.pos.x + Math.cos(a) * 2.2, l.pos.y + 0.15, l.pos.z + Math.sin(a) * 2.2, -Math.cos(a) * 1.6, 0.9, -Math.sin(a) * 1.6, 1.0, 0.12, 2.4, 1.7, 0.6, 1, 0, -0.2, 0.2); }
          if (l.progress >= 1) api.light(l);
        } else l.progress = Math.max(0, l.progress - dt * 0.25);
      }
      if (l.lit) {
        l.litT += dt;
        // flame inside the fire chamber + rising embers
        const fy = l.pos.y + flameH;
        if (game.rng() < dt * 26) fx.spawn(l.pos.x + (game.rng() - 0.5) * 0.12, fy - 0.12, l.pos.z + (game.rng() - 0.5) * 0.12, 0, 0.5 + game.rng() * 0.4, 0, 0.45, 0.42 + game.rng() * 0.15, 2.6, 1.2, 0.3, 1, 0, -0.3, 0.5, -0.5);
        if (game.rng() < dt * 3) fx.spawn(l.pos.x, fy, l.pos.z, (game.rng() - 0.5) * 0.4, 0.8 + game.rng() * 0.6, (game.rng() - 0.5) * 0.4, 2.0, 0.05, 2.4, 1.1, 0.3, 1, 0, -0.1, 0.4);
        if (game.rng() < dt * 4) fx.spawn(l.pos.x, fy, l.pos.z, 0, 0, 0, 0.35, 1.6, 1.0, 0.55, 0.16, 0.5, 0);
      }
      // ground ring: progress / availability
      if (game.visible && deco) {
        if (!l.lit) {
          const a = avail ? 0.75 + 0.25 * Math.sin(t * 3 + l.index) : 0.22;
          deco.add(l.pos.x, l.pos.y + 0.06, l.pos.z, 2.6, 2, 1.5, 1.0, 0.36, a * 0.55, l.progress, 0.03);
        } else {
          const k = smooth(0, 1.2, l.litT);
          deco.add(l.pos.x, l.pos.y + 0.06, l.pos.z, 2.6 + k * 10, 1, 2.0, 1.3, 0.5, (1 - k) * 0.9, 0, 0.04);
          deco.add(l.pos.x, l.pos.y + 0.06, l.pos.z, 1.6, 1, 1.2, 0.65, 0.2, 0.3, 0, 0.6);
        }
      }
    }
    api.channeling = nearAny;
    // beacons: bright gold for the lantern you can light, faint for the others, warm once lit
    list.forEach((l, i) => {
      const want = l.lit ? 0.35 : avail ? 1.0 : 0.18;
      l.beam = (l.beam ?? want) + (want - (l.beam ?? want)) * Math.min(1, dt * 3);
      const h = l.lit ? 10 : avail ? 30 : 18, wr = l.lit ? 1.4 : avail ? 2.2 : 1.5;
      bm.makeScale(wr, h, wr); bm.setPosition(l.pos.x, l.pos.y + (l.lit ? 1.6 : 0.4), l.pos.z);
      beams.setMatrixAt(i, bm);
      aB.array[i * 2] = l.beam * (l.lit ? 0.5 : 0.4); aB.array[i * 2 + 1] = l.lit ? 1 : 0;
    });
    beams.instanceMatrix.needsUpdate = true; aB.needsUpdate = true;
    beamMat.uniforms.uTime.value = t;
  };
  return api;
}

function mergeAll(THREE, geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return out;
}
