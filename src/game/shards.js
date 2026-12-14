// 빛 조각 (light shards): instanced glowing gold crystals. Dropped by enemies (burst + bounce),
// floating near stone lanterns; magnetize toward the knight inside the magnet radius.
import { FOG_FACTOR } from './util.js';

export function createShards(game) {
  const { THREE } = game.ctx;
  const MAX = 140;
  const geo = new THREE.OctahedronGeometry(1, 0);
  geo.scale(0.55, 1, 0.55);
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    fog: true,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vW; varying vec3 vC;
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vC = instanceColor;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vW; varying vec3 vC;
      #include <fog_pars_fragment>
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float f = pow(1.0 - abs(dot(normalize(vN), V)), 1.6);
        vec3 col = vC * (0.55 + 1.3 * f) + vec3(1.0, 0.8, 0.45) * pow(f, 5.0) * 0.5;
        ${FOG_FACTOR}
        #ifdef USE_FOG
          col = mix(col, fogColor, fogF * 0.85);
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'shards';
  const list = [];
  for (let i = 0; i < MAX; i++) list.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, value: 1, mode: 0, ground: 0, phase: 0, anchor: -1, size: 0.15, speed: 0 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const GOLD = [1.5, 0.82, 0.16];
  const JADE = [0.6, 2.6, 1.9];
  let extra = null; // jade ward gem: {x,y,z,size,alpha}

  const api = { mesh, list };
  function alloc() { for (const o of list) if (!o.alive) return o; return null; }

  // burst from a kill: hop up, fall, then hover
  api.drop = (x, z, count, value = 1) => {
    const g = game.heightAt(x, z);
    for (let i = 0; i < count; i++) {
      const o = alloc(); if (!o) return;
      const a = game.rng() * Math.PI * 2, sp = 1.2 + game.rng() * 1.8;
      Object.assign(o, { alive: true, x, y: g + 1.0, z, vx: Math.cos(a) * sp, vy: 3.5 + game.rng() * 2.5, vz: Math.sin(a) * sp, t: 0, value, mode: 0, ground: g, phase: game.rng() * 6.28, anchor: -1, size: 0.14, speed: 0 });
    }
  };
  // floating shards anchored around a lantern (index)
  api.float = (x, z, count, anchor) => {
    for (let i = 0; i < count; i++) {
      const o = alloc(); if (!o) return;
      const a = (i / count) * Math.PI * 2 + game.rng() * 0.4, r = 1.6 + game.rng() * 1.6;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const g = game.heightAt(px, pz);
      Object.assign(o, { alive: true, x: px, y: g + 0.9 + game.rng() * 0.6, z: pz, vx: 0, vy: 0, vz: 0, t: 0, value: 1, mode: 2, ground: g, phase: game.rng() * 6.28, anchor, size: 0.19, speed: 0 });
    }
  };
  api.clear = () => { for (const o of list) o.alive = false; mesh.count = 0; };
  api.setGem = (g) => { extra = g; };
  api.count = () => { let n = 0; for (const o of list) if (o.alive) n++; return n; };

  api.update = (dt, t) => {
    const P = game.player.position;
    const magnet = game.stats.magnet;
    const fx = game.fx.particles;
    let n = 0;
    for (const o of list) {
      if (!o.alive) continue;
      o.t += dt;
      const dx = P.x - o.x, dy = P.y + 1.0 - o.y, dz = P.z - o.z;
      const d = Math.hypot(dx, dy, dz);
      const canCollect = game.state === 'playing' || game.state === 'boss';
      if (o.mode !== 3 && canCollect && d < magnet && (o.mode !== 0 || o.t > 0.45)) { o.mode = 3; o.speed = 2; }
      if (o.mode === 0) {
        o.vy -= 14 * dt;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        o.vx *= Math.exp(-dt * 1.5); o.vz *= Math.exp(-dt * 1.5);
        o.ground = game.heightAt(o.x, o.z);
        if (o.y < o.ground + 0.45 && o.vy < 0) { if (o.vy < -2.5) { o.vy *= -0.35; o.y = o.ground + 0.45; } else { o.mode = 1; o.vx = o.vz = 0; } }
      } else if (o.mode === 1 || o.mode === 2) {
        const base = o.mode === 1 ? o.ground + 0.5 : o.ground + 1.1;
        o.y += (base + Math.sin(t * 2.2 + o.phase) * 0.12 - o.y) * Math.min(1, dt * 4);
        if (o.mode === 1 && o.t > 40) { o.alive = false; continue; }
      } else {
        o.speed = Math.min(22, o.speed + dt * 30);
        const k = Math.min(1, (o.speed * dt) / Math.max(1e-3, d));
        o.x += dx * k; o.y += dy * k; o.z += dz * k;
        if (d < 0.55) { o.alive = false; game.onShard(o.value, o); continue; }
      }
      const spin = t * 2.4 + o.phase;
      e.set(0.15 * Math.sin(spin * 0.7), spin, 0); q.setFromEuler(e);
      const pulse = 1 + 0.12 * Math.sin(t * 5 + o.phase * 3);
      s.set(o.size * pulse, o.size * pulse, o.size * pulse); p.set(o.x, o.y, o.z);
      m4.compose(p, q, s); mesh.setMatrixAt(n, m4);
      mesh.instanceColor.setXYZ(n, GOLD[0], GOLD[1], GOLD[2]);
      n++;
      if (game.rng() < dt * (o.mode === 3 ? 20 : 2.2)) fx.spawn(o.x + (game.rng() - 0.5) * 0.2, o.y + (game.rng() - 0.5) * 0.2, o.z + (game.rng() - 0.5) * 0.2, 0, 0.25, 0, 0.6, o.mode === 3 ? 0.1 : 0.16, 2.0, 1.35, 0.45, 0.9, 0, -0.1, 0.3, -0.6);
      if (o.mode !== 3 && game.rng() < dt * 1.2) fx.spawn(o.x, o.y, o.z, 0, 0, 0, 0.5, 0.65, 0.9, 0.6, 0.2, 0.55, 0, 0, 0, 0.2);
    }
    if (extra && extra.alpha > 0.01 && n < MAX) {
      e.set(0, t * 1.5, 0); q.setFromEuler(e);
      const sz = extra.size * extra.alpha; s.set(sz, sz, sz); p.set(extra.x, extra.y, extra.z);
      m4.compose(p, q, s); mesh.setMatrixAt(n, m4);
      mesh.instanceColor.setXYZ(n, JADE[0], JADE[1], JADE[2]); n++;
    }
    mesh.count = n; mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  };
  return api;
}
