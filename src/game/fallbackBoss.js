// Placeholder 일식의 수호자 (Guardian of the Eclipse) used only when src/game/boss/index.js is missing
// or fails. Implements the BOSS contract from docs/CONTRACTS.md with procedural geometry: armoured
// giant, gold blade-feather wings, black eclipse halo with a gold corona, greatsword arm.
// Attacks (all telegraphed >= 0.7 s with ground decals): spin sweep, targeted slam, and in phase 2
// falling eclipse orbs. Phase 2 at 50% HP.
import { clamp, lerp, wrap, smooth, easeOut, easeIn } from './util.js';

function vcGeo(THREE, list) {
  // list of [geometry, [r,g,b]] -> one non-indexed geometry with vertex colours
  let n = 0;
  const gs = list.map(([g, c]) => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return [x, c]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c] of gs) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) col.set(c, (o + i) * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

export async function createFallbackBoss(ctx, { world, player, events, game }) {
  const { THREE } = ctx;
  const ARM = [0.075, 0.08, 0.1], GOLD = [0.62, 0.45, 0.18], RED = [0.28, 0.035, 0.04], DARK = [0.03, 0.03, 0.035];
  const root = new THREE.Group(); root.name = 'fallbackBoss'; root.visible = false;
  const S = 1.0;
  const T = (g, x, y, z) => { g.translate(x, y, z); return g; };
  const body = vcGeo(THREE, [
    [T(new THREE.CylinderGeometry(0.42, 0.32, 1.9, 8), -0.55, 0.95, 0), ARM], [T(new THREE.CylinderGeometry(0.42, 0.32, 1.9, 8), 0.55, 0.95, 0), ARM],
    [T(new THREE.BoxGeometry(0.55, 0.22, 0.85), -0.55, 0.11, 0.15), GOLD], [T(new THREE.BoxGeometry(0.55, 0.22, 0.85), 0.55, 0.11, 0.15), GOLD],
    [T(new THREE.CylinderGeometry(0.95, 0.75, 1.3, 10), 0, 2.35, 0), ARM],
    [T(new THREE.CylinderGeometry(1.25, 0.95, 1.0, 10), 0, 3.3, 0), ARM],
    [T(new THREE.SphereGeometry(0.62, 10, 8), -1.25, 3.55, 0), GOLD], [T(new THREE.SphereGeometry(0.62, 10, 8), 1.25, 3.55, 0), GOLD],
    [T(new THREE.CylinderGeometry(0.75, 0.6, 1.7, 8, 1, true), 0, 1.25, 0.1), RED],
    [T(new THREE.SphereGeometry(0.42, 10, 8), 0, 4.15, 0.05), ARM],
    [T(new THREE.ConeGeometry(0.16, 0.6, 6), 0, 4.65, 0.0), GOLD],
    [T(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20).rotateX(Math.PI / 2), 0, 3.25, 1.03), DARK],
    [T(new THREE.TorusGeometry(0.46, 0.05, 6, 24), 0, 3.25, 1.05), GOLD],
    [T(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 8), 0, 1.75, 0), GOLD],
    [T(new THREE.CylinderGeometry(0.28, 0.3, 1.4, 8), 1.4, 2.7, 0.1), ARM],
    [T(new THREE.SphereGeometry(0.3, 8, 6), 1.45, 1.95, 0.2), GOLD],
  ]);
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.38 });
  const bodyMesh = new THREE.Mesh(body, metal); bodyMesh.castShadow = true; root.add(bodyMesh);
  // greatsword arm (right side = -X), pivot at the shoulder
  const arm = new THREE.Group(); arm.position.set(-1.35, 3.4, 0); root.add(arm);
  const armGeo = vcGeo(THREE, [
    [T(new THREE.CylinderGeometry(0.3, 0.26, 1.6, 8), 0, -0.8, 0), ARM],
    [T(new THREE.SphereGeometry(0.32, 8, 6), 0, -1.65, 0.05), GOLD],
    [T(new THREE.BoxGeometry(0.16, 0.16, 0.9), 0, -1.7, 0.3), DARK],
    [T(new THREE.BoxGeometry(0.85, 0.12, 0.14), 0, -1.7, 0.75), GOLD],
    [T(new THREE.BoxGeometry(0.22, 0.07, 3.6), 0, -1.7, 2.6), [0.4, 0.4, 0.45]],
  ]);
  const armMesh = new THREE.Mesh(armGeo, metal); armMesh.castShadow = true; arm.add(armMesh);
  // wings: fans of gold blade feathers
  const feathers = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.ConeGeometry(0.16, 2.6 + i * 0.35, 4); f.scale(1, 1, 0.25);
    f.translate(0, (2.6 + i * 0.35) / 2, 0); f.rotateZ(-0.25 - i * 0.2); f.translate(0.2, 0.0, -0.05 * i);
    feathers.push([f, i % 2 ? GOLD : [0.75, 0.56, 0.24]]);
  }
  feathers.push([T(new THREE.TorusGeometry(0.4, 0.07, 6, 16), 0, 0, 0), GOLD]);
  const wingGeo = vcGeo(THREE, feathers);
  const gold = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.28, emissive: 0x3a2508, emissiveIntensity: 0.6 });
  const wingR = new THREE.Mesh(wingGeo, gold); wingR.position.set(0.55, 3.7, -0.75); wingR.rotation.set(0, 0.5, 0); wingR.scale.set(-1, 1, 1);
  const wingL = new THREE.Mesh(wingGeo, gold); wingL.position.set(-0.55, 3.7, -0.75); wingL.rotation.set(0, -0.5, 0);
  // mirror: wingR uses negative scale; fix winding by DoubleSide
  gold.side = THREE.DoubleSide;
  root.add(wingL, wingR);
  // halo: black disc + glowing corona with spikes (unlit, HDR vertex colours for bloom)
  const spikes = [];
  for (let i = 0; i < 16; i++) { const c = new THREE.ConeGeometry(0.07, i % 2 ? 0.5 : 0.85, 4); c.translate(0, 1.15 + (i % 2 ? 0.25 : 0.42), 0); c.rotateZ((i / 16) * Math.PI * 2); spikes.push([c, [2.6, 1.7, 0.6]]); }
  const haloGeo = vcGeo(THREE, [[new THREE.CircleGeometry(1.05, 40), [0, 0, 0]], [new THREE.RingGeometry(1.05, 1.2, 48), [3.2, 2.2, 0.8]], ...spikes]);
  const haloMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: true });
  const halo = new THREE.Mesh(haloGeo, haloMat); halo.position.set(0, 4.3, -0.55);
  root.add(halo);
  root.scale.setScalar(S);

  const arena = world.arena || { center: new THREE.Vector3(0, 0, -60), radius: 18 };
  const C = arena.center;
  const heightAt = (x, z) => (world.heightAt ? world.heightAt(x, z) : 0);
  const pos = new THREE.Vector3(C.x, heightAt(C.x, C.z), C.z);
  const hs = [{ center: new THREE.Vector3(), r: 1.35 }, { center: new THREE.Vector3(), r: 0.95 }];
  const strikes = []; // resolved this frame: {x,z,r,dmg}
  const tele = [];    // active telegraphs {x,z,r,t,dur,kind}
  let resolveSpawn = null;
  let flashT = 0;
  const flashMats = [metal, gold];
  const baseEm = flashMats.map((m) => m.emissive.clone());
  const flashCol = new THREE.Color(0.9, 0.42, 0.22);

  const boss = {
    root, maxHp: 2400, hp: 2400, phase: 1, alive: false, state: 'dormant', name: '일식의 수호자',
    yaw: 0, t: 0, atkCd: 2.5, atk: null,
  };
  const fx = () => game && game.fx;
  const R = () => (game ? game.rng() : 0.5);

  function face(dt, rate) {
    const p = player.position;
    const want = Math.atan2(p.x - pos.x, p.z - pos.z);
    boss.yaw += clamp(wrap(want - boss.yaw), -rate * dt, rate * dt);
  }
  function startAttack(kind) {
    const p = player.position;
    const fast = boss.phase === 2 ? 0.8 : 1;
    boss.state = 'attack';
    if (kind === 'sweep') boss.atk = { kind, t: 0, wind: 0.95 * fast, dur: 1.6, r: 5.0, x: pos.x, z: pos.z, done: false };
    else if (kind === 'slam') boss.atk = { kind, t: 0, wind: 1.0 * fast, dur: 1.75, r: 2.8, x: p.x, z: p.z, done: false };
    else {
      const pts = [[p.x, p.z]];
      for (let i = 0; i < 4; i++) { const a = R() * 6.283, r = 2.5 + R() * 4; pts.push([p.x + Math.cos(a) * r, p.z + Math.sin(a) * r]); }
      boss.atk = { kind, t: 0, wind: 1.2, dur: 1.9, r: 1.7, pts, done: false };
    }
    events.emit('boss:telegraph', { kind });
  }

  boss.spawn = () => new Promise((res) => {
    boss.reset();
    root.visible = true; boss.alive = true; boss.state = 'descend'; boss.t = 0;
    const p = player.position;
    boss.yaw = Math.atan2(p.x - pos.x, p.z - pos.z);
    resolveSpawn = res;
  });

  boss.takeDamage = (amount, fromPos) => {
    if (!boss.alive || boss.state === 'descend' || boss.state === 'roar' || boss.state === 'dying') return false;
    boss.hp = Math.max(0, boss.hp - amount);
    if (amount >= 5) flashT = 0.1;
    if (boss.hp <= 0) {
      boss.alive = false; boss.state = 'dying'; boss.t = 0; tele.length = 0;
      events.emit('cam:shake', { amount: 0.8 });
      events.emit('boss:died', {});
    } else if (boss.phase === 1 && boss.hp < boss.maxHp * 0.5) {
      boss.phase = 2; boss.state = 'roar'; boss.t = 0; boss.atk = null; tele.length = 0;
      events.emit('boss:phase', { phase: 2 });
      events.emit('cam:shake', { amount: 0.6 });
    }
    return true;
  };

  boss.hurtSpheres = () => hs;
  boss.hazards = (pp, pr = 0.4) => {
    let dmg = 0;
    for (const s of strikes) { const dx = pp.x - s.x, dz = pp.z - s.z; if (dx * dx + dz * dz < (s.r + pr) ** 2) dmg += s.dmg; }
    strikes.length = 0;
    return dmg;
  };
  boss.reset = () => {
    boss.hp = boss.maxHp; boss.phase = 1; boss.alive = false; boss.state = 'dormant'; boss.atk = null; boss.atkCd = 2.5;
    root.visible = false; tele.length = 0; strikes.length = 0; pos.set(C.x, heightAt(C.x, C.z), C.z);
    halo.scale.setScalar(1); root.rotation.set(0, 0, 0);
  };

  boss.update = (dt) => {
    if (boss.state === 'dormant') return;
    boss.t += dt;
    const t = ctx.time;
    let y = heightAt(pos.x, pos.z), bob = Math.sin(t * 1.6) * 0.06, lean = 0, armX = -0.3, armZ = 0.15, twist = 0;
    const p = player.position;
    const dist = Math.hypot(p.x - pos.x, p.z - pos.z);
    const P = fx() && fx().particles;
    if (boss.state === 'descend') {
      const k = clamp(boss.t / 2.6, 0, 1);
      y += (1 - easeOut(k)) * 22;
      halo.scale.setScalar(1 + (1 - k) * 1.5);
      if (k >= 1 && !boss._landed) {
        boss._landed = true;
        events.emit('cam:shake', { amount: 0.9 });
        if (P) for (let i = 0; i < 60; i++) { const a = R() * 6.283, s = 3 + R() * 6; P.spawn(pos.x + Math.cos(a), y + 0.2, pos.z + Math.sin(a), Math.cos(a) * s, 1 + R() * 2, Math.sin(a) * s, 1.4, 0.5, 0.05, 0.045, 0.05, 0.4, 1, 1.5, 2.2, 1.1); }
      }
      if (boss.t > 3.4) { boss.state = 'idle'; boss.t = 0; boss._landed = false; resolveSpawn?.(); resolveSpawn = null; }
    } else if (boss.state === 'roar') {
      armX = -1.2; lean = -0.2 * Math.sin(Math.min(1, boss.t / 1.3) * Math.PI);
      if (boss.t > 0.5 && !boss._roared) {
        boss._roared = true;
        strikes.push({ x: pos.x, z: pos.z, r: 3.5, dmg: 8 });
        if (P) for (let i = 0; i < 50; i++) { const a = (i / 50) * 6.283; P.spawn(pos.x, y + 3, pos.z, Math.cos(a) * 9, 0.5, Math.sin(a) * 9, 0.9, 0.5, 2.6, 0.35, 0.12, 1, 0, 0, 2.5); }
      }
      if (boss.t > 1.6) { boss.state = 'idle'; boss.t = 0; boss._roared = false; boss.atkCd = 1.0; }
    } else if (boss.state === 'idle') {
      face(dt, 1.6);
      if (dist > 4.2) {
        const sp = boss.phase === 2 ? 2.4 : 1.8;
        pos.x += Math.sin(boss.yaw) * sp * dt; pos.z += Math.cos(boss.yaw) * sp * dt;
        bob += Math.abs(Math.sin(t * 3.2)) * 0.12;
      }
      boss.atkCd -= dt;
      if (boss.atkCd <= 0) {
        const r = R();
        startAttack(boss.phase === 2 && r < 0.35 ? 'orbs' : dist < 5.2 && r < 0.75 ? 'sweep' : 'slam');
      }
    } else if (boss.state === 'attack') {
      const a = boss.atk;
      a.t += dt;
      const k = clamp(a.t / a.wind, 0, 1);
      if (a.kind === 'sweep') {
        if (a.t < a.wind) { face(dt, 1.2); armX = lerp(-0.3, -1.5, easeOut(k)); armZ = lerp(0.15, 1.2, k); twist = -0.8 * easeOut(k); }
        else { const s = clamp((a.t - a.wind) / 0.35, 0, 1); armX = -1.5; armZ = 1.2; twist = lerp(-0.8, 5.5, easeOut(s)); }
        a.x = pos.x; a.z = pos.z;
      } else if (a.kind === 'slam') {
        if (a.t < a.wind) { face(dt, 2.0); armX = lerp(-0.3, -3.0, easeOut(k)); lean = -0.15 * k; }
        else { const s = clamp((a.t - a.wind) / 0.14, 0, 1); armX = lerp(-3.0, -1.35, easeIn(s)); lean = 0.25 * s; }
      } else { armX = -2.6; lean = -0.1; halo.scale.setScalar(1 + 0.3 * Math.sin(k * Math.PI)); }
      if (!a.done && a.t >= a.wind) {
        a.done = true;
        const dmg = (a.kind === 'slam' ? 24 : a.kind === 'sweep' ? 20 : 16) * (boss.phase === 2 ? 1.15 : 1);
        if (a.kind === 'orbs') for (const [x, z] of a.pts) strikes.push({ x, z, r: a.r, dmg });
        else strikes.push({ x: a.x, z: a.z, r: a.r, dmg });
        events.emit('cam:shake', { amount: a.kind === 'slam' ? 0.55 : 0.35 });
        const burstAt = (x, z, n, r) => { if (!P) return; const gy = heightAt(x, z); for (let i = 0; i < n; i++) { const an = R() * 6.283, s = (0.4 + R()) * r * 2.2; P.spawn(x + Math.cos(an) * 0.3, gy + 0.2, z + Math.sin(an) * 0.3, Math.cos(an) * s, 1 + R() * 3, Math.sin(an) * s, 0.7, 0.18, 2.8, 1.4, 0.4, 1, 0, 4, 2.0); P.spawn(x + Math.cos(an) * r * 0.6, gy + 0.3, z + Math.sin(an) * r * 0.6, Math.cos(an), 0.8, Math.sin(an), 1.1, 0.5, 0.05, 0.04, 0.045, 0.35, 1, 0, 1.5, 1.1); } };
        if (a.kind === 'orbs') for (const [x, z] of a.pts) burstAt(x, z, 14, a.r); else burstAt(a.x, a.z, a.kind === 'slam' ? 30 : 36, a.r);
      }
      if (a.t >= a.dur) { boss.state = 'idle'; boss.atk = null; boss.atkCd = (boss.phase === 2 ? 1.1 : 1.8) + R() * 1.2; }
    } else if (boss.state === 'dying') {
      const k = clamp(boss.t / 3.0, 0, 1);
      lean = -0.5 * easeOut(k); y -= 1.2 * easeIn(k); armX = 0.2;
      halo.scale.setScalar(1 + k * 3); haloMat.opacity = 1 - k; haloMat.transparent = true;
      if (P && R() < dt * 60 * (1 - k)) { const a = R() * 6.283; P.spawn(pos.x + Math.cos(a) * 1.2, y + R() * 4.5, pos.z + Math.sin(a) * 1.2, Math.cos(a) * 0.5, 1 + R() * 2, Math.sin(a) * 0.5, 1.6, 0.08, 2.6, 1.7, 0.6, 1, 0, -0.4, 0.4); }
      if (k >= 1) { root.visible = false; boss.state = 'dead'; }
    }
    // stay in the arena
    const ox = pos.x - C.x, oz = pos.z - C.z, od = Math.hypot(ox, oz), maxR = Math.max(2, arena.radius - 2.5);
    if (od > maxR) { pos.x = C.x + (ox / od) * maxR; pos.z = C.z + (oz / od) * maxR; }
    // pose
    root.position.set(pos.x, y + bob, pos.z);
    root.rotation.set(lean, boss.yaw + twist, 0, 'YXZ');
    arm.rotation.set(armX, 0, -armZ);
    const fl = Math.sin(t * 1.4) * 0.12;
    wingL.rotation.set(0, -0.5 - fl, 0.1 + fl * 0.5); wingR.rotation.set(0, 0.5 + fl, -0.1 - fl * 0.5);
    halo.rotation.z = t * 0.15;
    if (flashT > 0) { flashT -= dt; const k = Math.max(0, flashT / 0.1) * 0.18; flashMats.forEach((m, i) => m.emissive.copy(baseEm[i]).lerp(flashCol, k)); }
    else flashMats.forEach((m, i) => m.emissive.copy(baseEm[i]));
    // hurt spheres in world space
    const fx2 = Math.sin(boss.yaw), fz2 = Math.cos(boss.yaw);
    hs[0].center.set(pos.x + fx2 * 0.1, y + 2.9, pos.z + fz2 * 0.1);
    hs[1].center.set(pos.x, y + 1.0, pos.z);
    // telegraph decals
    const D = fx() && fx().decals;
    const a = boss.atk;
    if (D && a && !a.done) {
      const k = clamp(a.t / a.wind, 0, 1);
      if (a.kind === 'orbs') for (const [x, z] of a.pts) D.add(x, heightAt(x, z) + 0.07, z, a.r, 3, 2.6, 0.3, 0.12, 1, k, 0.08);
      else D.add(a.x, heightAt(a.x, a.z) + 0.07, a.z, a.r, 3, 2.6, 0.3, 0.12, 1, k, 0.06);
    }
    if (P && a && !a.done && a.kind === 'orbs') {
      for (const [x, z] of a.pts) if (R() < dt * 10) { const k = clamp(a.t / a.wind, 0, 1); P.spawn(x, heightAt(x, z) + 9 * (1 - k) + 0.5, z, 0, -6, 0, 0.12, 0.9, 0.2, 0.02, 0.02, 0.9, 1); P.spawn(x, heightAt(x, z) + 9 * (1 - k) + 0.5, z, 0, -6, 0, 0.12, 1.3, 2.4, 1.4, 0.4, 0.6, 0); }
    }
  };
  return boss;
}
