// 일식의 수호자 — Guardian of the Eclipse. Boss runtime (see docs/CONTRACTS.md → Boss).
// Model/rig/clips: public/assets/boss.glb, built by blender/build_boss.py.
// Deterministic: advances only by dt passed to update(); local seeded RNG for decisions.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createBossVfx } from './vfx.js';
import { makeBossUniforms, patchBossMaterials, getBossEnv } from './materials.js';

// Clip-time beats (seconds) — must match the actions authored in build_boss.py.
export const BOSS_TIMING = {
  Descend: { dur: 2.5, hit: 1.2 },
  Slam: { dur: 1.6, hit: 0.767, active: 0.15, dmg: 30, radius: 3.7, reach: 3.4 },
  Sweep: { dur: 1.4, hit: 0.55, active: 0.27, dmg: 22, radius: 7.8, inner: 1.6, half: THREE.MathUtils.degToRad(82) },
  WingVolley: { dur: 1.6, hit: 0.7, dmg: 12 },
  Nova: { dur: 2.4, hit: 1.2, dmg: 25, speed: 11, width: 1.3 },
  Stagger: { dur: 1.0 },
  Death: { dur: 3.0 },
};
const MAX_HP = 1600;
const GOLD = new THREE.Color(1.0, 0.5, 0.12);
const RED = new THREE.Color(1.0, 0.18, 0.06);
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function createBoss(ctx, { world, player, events } = {}) {
  const ev = events || ctx.events || { emit() {}, on() {}, off() {} };
  const arena = world?.arena || { center: new THREE.Vector3(0, 0, 0), radius: 24 };
  const heightAt = typeof world?.heightAt === 'function' ? (x, z) => world.heightAt(x, z) : () => arena.center.y || 0;
  const url = ctx.params?.get?.('bossUrl') || `${import.meta.env?.BASE_URL || '/'}assets/boss.glb`;
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);   // geometry is EXT_meshopt_compression
  const rnd = mulberry(0xec11b5e);

  // ------------------------------------------------------------------ model
  const model = gltf.scene;
  const root = new THREE.Group();
  root.name = 'GuardianOfEclipse';
  root.add(model);
  const U = makeBossUniforms();
  const env = getBossEnv(ctx.renderer);
  const meshes = [];
  model.traverse((o) => {
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; meshes.push(o); }
  });
  const materials = patchBossMaterials(model, U, env);
  const _envV = new THREE.Vector3();
  const glowMat = materials.find((m) => /Glow/.test(m.name));
  const bone = (n) => model.getObjectByName(n);
  const haloBone = bone('halo'), _hc = new THREE.Vector3(), _hAx = new THREE.Vector3(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _tq = new THREE.Quaternion();
  model.updateMatrixWorld(true);

  // Bone-anchored points defined in rest model space (glTF: +Y up, +Z front, +X = boss's left).
  const anchor = (bn, x, y, z) => {
    const b = bone(bn);
    if (!b) return null;
    return { b, local: b.worldToLocal(new THREE.Vector3(x, y, z)) };
  };
  const at = (a, out) => out.copy(a.local).applyMatrix4(a.b.matrixWorld);
  const HURT = [
    ['hips', 0, 3.4, 0, 1.45], ['chest', 0, 5.4, 0.15, 1.8], ['head', 0, 7.75, 0.75, 1.0],
    ['thigh_L', 1.05, 2.65, 0, 0.85], ['thigh_R', -1.05, 2.65, 0, 0.85],
    ['shin_L', 1.27, 1.25, 0, 0.7], ['shin_R', -1.27, 1.25, 0, 0.7],
    ['foot_L', 1.35, 0.35, 0.5, 0.6], ['foot_R', -1.35, 0.35, 0.5, 0.6],
    ['hand_L', 2.87, 3.2, 0.12, 0.75], ['hand_R', -2.87, 3.2, 0.12, 0.75],
    ['forearm_L', 2.78, 4.1, 0.08, 0.72], ['forearm_R', -2.78, 4.1, 0.08, 0.72],
  ].map(([b, x, y, z, r]) => ({ a: anchor(b, x, y, z), r, out: { center: new THREE.Vector3(), r } })).filter((h) => h.a);
  const weak = { a: anchor('chest', 0, 5.2, 2.1), out: { center: new THREE.Vector3(), r: 0.65, weak: true, mult: 1.5 } };
  const A = {
    wingL: anchor('wing_L', 8.45, 8.4, -2.35), wingR: anchor('wing_R', -8.45, 8.4, -2.35),
    handL: anchor('hand_L', 2.87, 2.95, 0.4), handR: anchor('hand_R', -2.87, 2.95, 0.4),
    halo: anchor('halo', 0, 9.95, -0.6), chest: anchor('chest', 0, 5.2, 2.1),
  };

  // ------------------------------------------------------------------ vfx
  const vfx = createBossVfx(ctx, { heightAt });
  const attachAt = (obj, bn, x, y, z) => {
    const b = bone(bn); if (!b) return;
    const world = new THREE.Matrix4().makeTranslation(x, y, z);
    const local = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(world);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    b.add(obj);
  };
  attachAt(vfx.haloGlow, 'halo', 0, 9.95, -0.61);
  attachAt(vfx.chestGlow, 'chest', 0, 5.2, 2.05);

  // ------------------------------------------------------------------ animation
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
  let cur = null;
  function play(name, { fade = 0.2, loop = false, ts = 1 } = {}) {
    const a = actions[name];
    if (!a) return;
    if (cur === a && loop) { a.timeScale = ts; return; }
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    a.timeScale = ts;
    a.setEffectiveWeight(1);
    a.play();
    if (cur && cur !== a && fade > 0) cur.crossFadeTo(a, fade, false);
    else if (cur && cur !== a) cur.stop();
    cur = a;
  }

  // ------------------------------------------------------------------ state
  const api = {
    root, hp: MAX_HP, maxHp: MAX_HP, phase: 1, alive: true, state: 'dormant', radius: 2.7,
    mixer, actions, debug: { forceAttack: null, hold: false, lastDamage: 0 },
  };
  let clock = 0, st = 0, yaw = 0, speed = 0, cooldown = 1.0, chaseT = 0, sinceNova = 0, lastAtk = [], poise = 0, staggerCd = 0;
  let atk = null, hazards = [], spawnResolve = null, hitFlash = 0, glowT = 0, haloFlare = 0, beamA = 0, emberT = 0, deathEmitted = false;
  let ring = null; // active Nova/phase ring {x,z,t0,speed,max,dmg,hit,width}
  const fwd = () => _v.set(Math.sin(yaw), 0, Math.cos(yaw));
  const playerPos = () => player?.position || null;
  const pr = () => player?.radius ?? 0.5;
  const shake = (amount) => ev.emit('cam:shake', { amount });

  function placeRoot() {
    root.position.y = heightAt(root.position.x, root.position.z);
    root.rotation.set(0, yaw, 0);
  }
  function faceTarget() {
    const p = playerPos();
    if (p) yaw = Math.atan2(p.x - root.position.x, p.z - root.position.z);
  }
  function turnToward(rate, dt) {
    const p = playerPos(); if (!p) return 0;
    const want = Math.atan2(p.x - root.position.x, p.z - root.position.z);
    const d = wrapAngle(want - yaw);
    yaw += THREE.MathUtils.clamp(d, -rate * dt, rate * dt);
    return d;
  }
  function setState(s) { api.state = s; st = 0; }
  function addHazard(h) { h.hit = false; hazards.push(h); return h; }

  // ------------------------------------------------------------------ attacks
  const ATK = {
    Slam: {
      begin(a) { a.d = vfx.decal({ shape: 0, x: root.position.x, z: root.position.z, radius: BOSS_TIMING.Slam.radius, color: GOLD }); },
      tick(a, dt) {
        const T = BOSS_TIMING.Slam;
        if (st < 0.38) turnToward(api.phase === 2 ? 2.6 : 1.9, dt);
        const f = fwd();
        a.cx = root.position.x + f.x * T.reach; a.cz = root.position.z + f.z * T.reach;
        if (!a.fired) a.d.set(Math.min(1, st / T.hit), a.cx, a.cz, yaw);
      },
      hit(a) {
        const T = BOSS_TIMING.Slam;
        addHazard({ kind: 'circle', x: a.cx, z: a.cz, r: T.radius, dmg: T.dmg, t1: clock + T.active / a.ts });
        a.d.release(0.25);
        vfx.shock(a.cx, a.cz, { r0: 0.6, r1: 7.5, dur: 0.55, w: 0.55 });
        vfx.shock(a.cx, a.cz, { r0: 0.3, r1: 4.2, dur: 0.35, w: 0.35, color: new THREE.Color(1, 0.9, 0.7) });
        at(A.handL, _w); vfx.emit(_w, 40, { speed: 7, up: 4, spread: 0.6, life: 1.4, size: 0.4 });
        at(A.handR, _w); vfx.emit(_w, 40, { speed: 7, up: 4, spread: 0.6, life: 1.4, size: 0.4 });
        shake(0.9); ev.emit('hitstop', { seconds: 0.05 });
      },
      end(a) { if (api.phase === 2 && rnd() < 0.6 && distToPlayer() < 9) return 'Sweep'; },
    },
    Sweep: {
      begin(a) { a.d = vfx.decal({ shape: 1, x: root.position.x, z: root.position.z, yaw, radius: BOSS_TIMING.Sweep.radius, arc: BOSS_TIMING.Sweep.half, inner: BOSS_TIMING.Sweep.inner / BOSS_TIMING.Sweep.radius, color: GOLD }); },
      tick(a, dt) {
        const T = BOSS_TIMING.Sweep;
        if (st < 0.3) turnToward(api.phase === 2 ? 2.6 : 2.0, dt);
        if (!a.fired) a.d.set(Math.min(1, st / T.hit), root.position.x, root.position.z, yaw);
        if (a.fired && st < T.hit + T.active) { at(A.handR, _w); vfx.emit(_w, 2, { speed: 1.5, up: 1, spread: 0.5, life: 0.7, size: 0.35 }); }
        if (a.fired && !a.shook && st > T.hit + 0.12) { a.shook = true; shake(0.45); }
      },
      hit(a) {
        const T = BOSS_TIMING.Sweep;
        addHazard({ kind: 'arc', x: root.position.x, z: root.position.z, r0: T.inner, r1: T.radius, yaw, half: T.half, dmg: T.dmg, t1: clock + T.active / a.ts });
        a.d.release(0.3);
      },
    },
    WingVolley: {
      begin(a) {
        // Lanes run from the wing that throws each blade through a lateral spread centred on the
        // player's position at telegraph start (locked → dodge sideways or roll through).
        const n = api.phase === 2 ? 9 : 7, spreadM = api.phase === 2 ? 6.5 : 5.0;
        faceTarget();
        root.rotation.y = yaw; root.updateMatrixWorld(true);
        const p = playerPos();
        const f = fwd().clone();
        const px = p ? p.x : root.position.x + f.x * 12, pz = p ? p.z : root.position.z + f.z * 12;
        const sx = f.z, sz = -f.x; // boss's right-hand side vector in XZ (−X local when yaw = 0)
        a.shots = []; a.lanes = [];
        for (let i = 0; i < n; i++) {
          const off = (i / (n - 1)) * 2 - 1; // −1 … 1, negative = boss's right
          const side = off > 0.01 ? A.wingL : off < -0.01 ? A.wingR : (rnd() < 0.5 ? A.wingL : A.wingR);
          at(side, _w);
          const tx = px - sx * off * spreadM, tz = pz - sz * off * spreadM;
          const dx = tx - _w.x, dz = tz - _w.z, L = Math.hypot(dx, dz) || 1;
          const ex = _w.x + (dx / L) * (L + 14), ez = _w.z + (dz / L) * (L + 14);
          a.lanes.push({ x: _w.x, z: _w.z, yaw: Math.atan2(dx, dz), len: L + 14, width: 1.1 });
          a.shots.push({ side, tx: ex, tz: ez, delay: Math.abs(off) * 0.12 });
        }
        vfx.setLanes(a.lanes, 0, 1);
      },
      tick(a) {
        const T = BOSS_TIMING.WingVolley;
        if (!a.fired) vfx.setLanes(a.lanes, Math.min(1, st / T.hit), 1);
        else vfx.setLanes(a.lanes, 1, Math.max(0, 1 - (st - T.hit) / 0.35));
      },
      hit(a) {
        for (const s of a.shots) {
          at(s.side, _w);
          const dir = new THREE.Vector3(s.tx - _w.x, 0, s.tz - _w.z).normalize();
          vfx.launch(_w, dir, { speed: api.phase === 2 ? 19 : 16.5, dmg: BOSS_TIMING.WingVolley.dmg, delay: s.delay });
          vfx.emit(_w, 6, { speed: 3, up: 1, spread: 0.6, life: 0.8, size: 0.4 });
        }
        shake(0.35);
      },
      end() { vfx.setLanes([], 0, 0); },
    },
    Nova: {
      begin(a) { a.d = vfx.decal({ shape: 2, x: root.position.x, z: root.position.z, radius: 12, color: RED }); },
      tick(a) {
        const T = BOSS_TIMING.Nova;
        if (!a.fired) {
          a.d.set(Math.min(1, st / T.hit));
          at(A.chest, _w);
          if (rnd() < 0.6) vfx.emit(_w, 1, { speed: -6, up: 0.4, spread: 0.2, ring: 5, life: 0.75, size: 0.45 });
        }
      },
      hit(a) {
        const T = BOSS_TIMING.Nova;
        a.d.release(0.2);
        startRing(T.speed, T.dmg, RED);
        vfx.shock(root.position.x, root.position.z, { r0: 1, r1: 6, dur: 0.4, w: 0.8, color: new THREE.Color(1, 0.5, 0.2) });
        at(A.chest, _w); vfx.emit(_w, 70, { speed: 10, up: 2, spread: 0.8, life: 1.3, size: 0.45 });
        shake(1.0);
      },
    },
  };

  function startRing(spd, dmg, color) {
    ring = { x: root.position.x, z: root.position.z, t0: clock, speed: spd, max: arena.radius + 6, dmg, hit: false, width: BOSS_TIMING.Nova.width, color };
  }
  function ringRadius() { return ring ? 1.5 + (clock - ring.t0) * ring.speed : 0; }

  function distToPlayer() {
    const p = playerPos(); if (!p) return 99;
    return Math.hypot(p.x - root.position.x, p.z - root.position.z);
  }

  function startAttack(name) {
    const spec = ATK[name];
    atk = { name, spec, fired: false, ts: api.phase === 2 ? 1.15 : 1.0 };
    setState('attack');
    play(name, { fade: 0.18, ts: atk.ts });
    spec.begin(atk);
    lastAtk.push(name); if (lastAtk.length > 3) lastAtk.shift();
    sinceNova = name === 'Nova' ? 0 : sinceNova + 1;
  }

  function chooseAttack() {
    if (api.debug.forceAttack && ATK[api.debug.forceAttack]) return api.debug.forceAttack;
    const p = playerPos(); if (!p) return null;
    const dist = distToPlayer();
    const want = Math.atan2(p.x - root.position.x, p.z - root.position.z);
    const ang = Math.abs(wrapAngle(want - yaw));
    if (api.phase === 2 && sinceNova >= 3 && dist < 18) return 'Nova';
    if (dist < 7.4 && ang < 0.7) {
      const twice = (n) => lastAtk.length >= 2 && lastAtk[lastAtk.length - 1] === n && lastAtk[lastAtk.length - 2] === n;
      let pick = rnd() < 0.55 ? 'Slam' : 'Sweep';
      if (twice(pick)) pick = pick === 'Slam' ? 'Sweep' : 'Slam';
      return pick;
    }
    if (dist > 10.5 || chaseT > 3.2) return 'WingVolley';
    return null;
  }

  // ------------------------------------------------------------------ lifecycle
  function spawn() {
    api.hp = api.maxHp; api.alive = true; api.phase = 1;
    root.visible = true;
    root.position.set(arena.center.x, 0, arena.center.z);
    faceTarget(); placeRoot();
    setState('descend');
    play('Descend', { fade: 0 });
    mixer.update(0);
    atk = { d: vfx.decal({ shape: 0, x: root.position.x, z: root.position.z, radius: 4.6, color: GOLD }), fired: false };
    ev.emit('boss:spawned', { boss: api });
    return new Promise((res) => { spawnResolve = res; });
  }

  function enterPhase2() {
    api.phase = 2;
    ev.emit('boss:phase', { phase: 2 });
    if (atk?.d) atk.d.release(0.15);
    vfx.setLanes([], 0, 0);
    hazards = [];
    atk = { d: vfx.decal({ shape: 2, x: root.position.x, z: root.position.z, radius: 14, color: GOLD }), fired: false };
    setState('phase');
    play('Nova', { fade: 0.15, ts: 1 });
    U.uShimmer.value = 1.0;
  }

  function stagger() {
    if (atk?.d) atk.d.release(0.15);
    if (atk?.spec === ATK.WingVolley && !atk.fired) vfx.setLanes([], 0, 0);
    hazards = []; atk = null; poise = 0; staggerCd = 5;
    setState('stagger');
    play('Stagger', { fade: 0.1 });
    shake(0.3);
  }

  function die() {
    api.alive = false; api.hp = 0;
    if (atk?.d) atk.d.release(0.15);
    vfx.setLanes([], 0, 0);
    hazards = []; atk = null; ring = null; deathEmitted = false;
    for (const q of vfx.projs) q.hit = true;
    vfx.setWall(0, 0, 1, 1, 0);
    setState('dead');
    play('Death', { fade: 0.15 });
  }

  // ------------------------------------------------------------------ update
  function update(dt) {
    if (!dt) return;
    clock += dt;
    st += dt * (atk?.ts || 1);
    hitFlash = Math.max(0, hitFlash - dt * 5);
    staggerCd = Math.max(0, staggerCd - dt);
    U.uBossTime.value = ctx.time ?? clock;
    const s = api.state;
    let glowTarget = 0;

    if (s === 'dormant') { vfx.update(dt, clock); return; }

    if (s === 'descend') {
      const T = BOSS_TIMING.Descend;
      if (!atk.fired) {
        atk.d.set(Math.min(1, st / T.hit));
        if (st >= T.hit) {
          atk.fired = true; atk.d.release(0.3);
          addHazard({ kind: 'circle', x: root.position.x, z: root.position.z, r: 4.6, dmg: 20, t1: clock + 0.12 });
          vfx.shock(root.position.x, root.position.z, { r0: 1, r1: 11, dur: 0.8, w: 0.8 });
          vfx.shock(root.position.x, root.position.z, { r0: 0.5, r1: 6, dur: 0.45, w: 0.5, color: new THREE.Color(1, 0.9, 0.7) });
          _w.copy(root.position); _w.y += 0.4; vfx.emit(_w, 120, { speed: 11, up: 3, spread: 2.5, life: 1.6, size: 0.5 });
          shake(1.3);
        }
      }
      glowTarget = st < T.hit ? 0.6 : 0.2;
      if (st >= T.dur) { atk = null; setState('idle'); play('Idle', { fade: 0.3, loop: true }); cooldown = 1.2; if (spawnResolve) { spawnResolve(); spawnResolve = null; } }
    } else if (s === 'idle') {
      const p = playerPos();
      if (p && !api.debug.hold) {
        const d = turnToward(api.phase === 2 ? 1.9 : 1.35, dt);
        const dist = distToPlayer();
        const want = dist > 6.2 && Math.abs(d) < 0.9 ? (api.phase === 2 ? 3.4 : 2.5) : 0;
        speed += (want - speed) * Math.min(1, dt * 3);
        chaseT += dt;
      } else speed *= Math.max(0, 1 - dt * 4);
      const f = fwd();
      root.position.x += f.x * speed * dt; root.position.z += f.z * speed * dt;
      cooldown -= dt;
      if (cooldown <= 0) {
        const pick = chooseAttack();
        if (pick) { chaseT = 0; speed = 0; startAttack(pick); }
      }
      if (cur === actions.Idle) cur.timeScale = 1 + speed * 0.12;
    } else if (s === 'attack') {
      const T = BOSS_TIMING[atk.name];
      atk.spec.tick(atk, dt);
      if (!atk.fired) glowTarget = Math.min(1, st / T.hit);
      if (!atk.fired && st >= T.hit) { atk.fired = true; atk.spec.hit(atk); }
      if (st >= T.dur) {
        const next = atk.spec.end?.(atk);
        atk = null;
        if (next) startAttack(next);
        else { setState('idle'); play('Idle', { fade: 0.3, loop: true }); cooldown = api.phase === 2 ? 0.75 : 1.35; }
      }
    } else if (s === 'stagger') {
      glowTarget = 0;
      if (st >= BOSS_TIMING.Stagger.dur) { setState('idle'); play('Idle', { fade: 0.25, loop: true }); cooldown = 0.6; }
    } else if (s === 'phase') {
      const T = BOSS_TIMING.Nova;
      haloFlare = Math.min(1, st / T.hit) * 2.5;
      if (!atk.fired) {
        atk.d.set(Math.min(1, st / T.hit));
        glowTarget = Math.min(1, st / T.hit);
        at(A.halo, _w); if (rnd() < 0.7) vfx.emit(_w, 1, { speed: -4, up: 0, spread: 0.2, ring: 3, life: 0.7, size: 0.5 });
        if (st >= T.hit) {
          atk.fired = true; atk.d.release(0.25);
          startRing(9, 15, GOLD);
          beamA = 1.4; haloFlare = 4;
          at(A.halo, _w); vfx.emit(_w, 90, { speed: 9, up: 3, spread: 1, life: 1.8, size: 0.55 });
          vfx.shock(root.position.x, root.position.z, { r0: 1, r1: 9, dur: 0.6, w: 1.0 });
          shake(1.4);
        }
      }
      if (st >= T.dur) { atk = null; setState('idle'); play('Idle', { fade: 0.3, loop: true }); cooldown = 0.6; sinceNova = 0; }
    } else if (s === 'dead') {
      if (st > 0.85 && st - dt <= 0.85) shake(0.8);
      if (st > 1.75) {
        const k = Math.min(1, (st - 1.75) / 2.6);
        if (U.uDissolve.value === 0) meshes.forEach((m) => (m.castShadow = false));
        U.uDissolve.value = Math.max(1e-4, k);
        emberT -= dt;
        if (emberT <= 0 && k < 1) {
          emberT = 0.03;
          const pts = [A.chest, A.halo, A.wingL, A.wingR, A.handL, A.handR];
          const q = pts[Math.floor(rnd() * pts.length)];
          at(q, _w); vfx.emit(_w, 10, { speed: 2, up: 3.5, spread: 1.8, life: 2.2, size: 0.45 });
        }
        if (k >= 1 && !deathEmitted) { deathEmitted = true; root.visible = false; ev.emit('boss:died', { boss: api }); }
      }
    }

    // ring hazard (Nova / phase)
    if (ring) {
      const R = ringRadius();
      vfx.setWall(ring.x, ring.z, R, 2.4, Math.max(0, 1 - R / ring.max) * 1.2 + 0.15);
      if (Math.floor(clock * 30) % 2 === 0) {
        const a = rnd() * Math.PI * 2;
        _w.set(ring.x + Math.cos(a) * R, heightAt(ring.x, ring.z) + 0.3, ring.z + Math.sin(a) * R);
        vfx.emit(_w, 2, { speed: 1, up: 2, spread: 0.3, life: 0.8, size: 0.4 });
      }
      if (R > ring.max) { ring = null; vfx.setWall(0, 0, 1, 1, 0); }
    }

    // keep inside arena
    _v.set(root.position.x - arena.center.x, 0, root.position.z - arena.center.z);
    const lim = Math.max(2, arena.radius - 4.5);
    if (_v.length() > lim) { _v.setLength(lim); root.position.x = arena.center.x + _v.x; root.position.z = arena.center.z + _v.z; }
    placeRoot();
    model.rotation.x = speed * 0.025;

    // studio-style reflections: keep the env key/rim lights on the camera's side so gold reads as gold from any view
    if (env && ctx.camera) {
      ctx.camera.getWorldPosition(_envV); _envV.sub(root.position);
      const ey = Math.atan2(_envV.x, _envV.z);
      for (const m of materials) if (m.envMapRotation) m.envMapRotation.y = -ey;
    }
    // glow / halo / shimmer
    glowT += (glowTarget - glowT) * Math.min(1, dt * 6);
    U.uGlow.value = glowT;
    U.uHit.value = hitFlash;
    haloFlare = Math.max(0, haloFlare - dt * (s === 'phase' ? 0 : 1.2));
    const baseHalo = api.phase === 2 ? 1.35 : 0.8;
    const alive = s !== 'dead';
    const fadeOut = alive ? 1 : Math.max(0, 1 - Math.max(0, st - 1.2) / 2.0);
    vfx.haloGlow.userData.u.uInt.value = (baseHalo + haloFlare + 0.08 * Math.sin(clock * 3.1)) * fadeOut;
    const novaPulse = atk?.name === 'Nova' && !atk.fired ? (0.5 + 0.5 * Math.sin(st * (8 + st * 12))) * (st / BOSS_TIMING.Nova.hit) * 3.0 : 0;
    vfx.chestGlow.userData.u.uInt.value = (0.55 + glowT * 1.2 + novaPulse + (api.phase === 2 ? 0.3 : 0)) * fadeOut;
    if (glowMat) glowMat.emissiveIntensity = (glowMat.userData.baseEmissive ?? 6) * (1 + novaPulse * 0.3) * (alive ? 1 : fadeOut);
    beamA = Math.max(0, beamA - dt * 0.6);
    if (beamA > 0) { at(A.halo, _w); vfx.setBeam(_w, Math.min(1, beamA)); } else vfx.setBeam(_w, 0);
    if (api.phase === 2 && alive) {
      emberT -= dt;
      if (emberT <= 0) { emberT = 0.09; at(A.halo, _w); vfx.emit(_w, 1, { speed: 0.6, up: 1.2, spread: 1.6, life: 1.8, size: 0.4 }); }
    }

    mixer.update(dt);
    root.updateMatrixWorld(true);
    // the black-sun halo partly turns toward the camera so its disc never collapses to an edge-on sliver
    if (haloBone && ctx.camera) {
      ctx.camera.getWorldPosition(_hc); root.worldToLocal(_hc);
      const turn = THREE.MathUtils.clamp(Math.atan2(_hc.x, _hc.z) * 0.6, -0.8, 0.8);
      haloBone.parent.getWorldQuaternion(_pq).invert(); root.getWorldQuaternion(_rq);
      _hAx.set(0, 1, 0).applyQuaternion(_rq).applyQuaternion(_pq);
      haloBone.quaternion.premultiply(_tq.setFromAxisAngle(_hAx, turn));
      haloBone.updateMatrixWorld(true);
    }
    vfx.update(dt, clock);
    for (let i = hazards.length - 1; i >= 0; i--) if (clock > hazards[i].t1) hazards.splice(i, 1);
  }

  // ------------------------------------------------------------------ combat queries
  function hazardsFn(playerPosIn, playerRadius = 0.5) {
    if (!playerPosIn) return 0;
    let dmg = 0;
    const px = playerPosIn.x, pz = playerPosIn.z, r = playerRadius;
    for (const h of hazards) {
      if (h.hit || clock > h.t1) continue;
      const dx = px - h.x, dz = pz - h.z, d = Math.hypot(dx, dz);
      let inside = false;
      if (h.kind === 'circle') inside = d < h.r + r;
      else if (h.kind === 'arc') {
        if (d > h.r0 - r && d < h.r1 + r) {
          const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - h.yaw));
          inside = ang < h.half + Math.asin(Math.min(1, r / Math.max(d, 0.01)));
        }
      }
      if (inside) { h.hit = true; dmg += h.dmg; }
    }
    if (ring && !ring.hit) {
      const d = Math.hypot(px - ring.x, pz - ring.z);
      if (Math.abs(d - ringRadius()) < ring.width / 2 + r) { ring.hit = true; dmg += ring.dmg; }
    }
    for (const q of vfx.projs) {
      if (q.hit || q.delay > 0) continue;
      const dy = (playerPosIn.y + 0.9) - q.p.y;
      if (Math.hypot(px - q.p.x, dy * 0.7, pz - q.p.z) < 0.7 + r) {
        q.hit = true; q.dead = true; dmg += q.dmg;
        vfx.emit(q.p, 14, { speed: 4, up: 2, spread: 0.3, life: 0.6, size: 0.35 });
      }
    }
    api.debug.lastDamage = dmg;
    return dmg;
  }

  function hurtSpheres() {
    if (api.state === 'dormant' || api.state === 'dead' || !root.visible) return [];
    const out = [];
    for (const h of HURT) { at(h.a, h.out.center); out.push(h.out); }
    if (weak.a) { at(weak.a, weak.out.center); out.push(weak.out); }
    return out;
  }

  function takeDamage(amount, fromPos) {
    const s = api.state;
    if (!api.alive || s === 'dormant' || s === 'descend' || s === 'phase' || s === 'dead' || !(amount > 0)) return false;
    let mult = 1;
    if (fromPos && weak.a) { at(weak.a, _w); if (_w.distanceTo(fromPos) < 1.9) mult = 1.5; }
    const dmg = amount * mult;
    api.hp = Math.max(0, api.hp - dmg);
    hitFlash = 1;
    const p = fromPos || (at(A.chest, _w), _w);
    vfx.emit(p, mult > 1 ? 22 : 10, { speed: 4, up: 2, spread: 0.3, life: 0.7, size: 0.35 });
    poise += dmg;
    if (api.hp <= 0) die();
    else if (api.phase === 1 && api.hp <= api.maxHp * 0.5) enterPhase2();
    else if (poise >= api.maxHp * 0.12 && s !== 'stagger' && staggerCd <= 0 && !(s === 'attack' && atk?.fired && st < BOSS_TIMING[atk.name].hit + 0.3)) stagger();
    return true;
  }

  function reset() {
    mixer.stopAllAction(); cur = null;
    vfx.clear();
    hazards = []; atk = null; ring = null; spawnResolve = null;
    Object.assign(api, { hp: api.maxHp, phase: 1, alive: true });
    U.uDissolve.value = 0; U.uShimmer.value = 0.6; U.uGlow.value = 0; U.uHit.value = 0;
    meshes.forEach((m) => (m.castShadow = true));
    clock = 0; speed = 0; cooldown = 1; chaseT = 0; sinceNova = 0; poise = 0; staggerCd = 0; haloFlare = 0; beamA = 0; glowT = 0;
    lastAtk = []; deathEmitted = false;
    root.position.set(arena.center.x, 0, arena.center.z); yaw = 0; placeRoot();
    root.visible = false;
    setState('dormant');
    play('Idle', { fade: 0, loop: true }); mixer.update(0);
  }

  // Preview / debugging helpers (not part of the contract).
  api.debug.startAttack = (name) => { if (ATK[name] && api.alive) startAttack(name); };
  api.debug.appear = () => { root.visible = true; root.position.set(arena.center.x, 0, arena.center.z); faceTarget(); placeRoot(); setState('idle'); play('Idle', { fade: 0, loop: true }); mixer.update(0); };
  api.debug.setPhase = (p) => { api.phase = p; U.uShimmer.value = p === 2 ? 1 : 0.6; if (p === 2 && api.hp > api.maxHp * 0.5) api.hp = api.maxHp * 0.45; };
  api.debug.kill = () => { if (api.alive) die(); };
  api.debug.playClip = (name, loop = true) => { setState('clip'); play(name, { fade: 0, loop }); };
  api.debug.drawCalls = () => {
    let c = 0;
    root.traverseVisible((o) => { if (o.isMesh || o.isPoints) c += Array.isArray(o.material) ? o.material.length : 1; });
    return c + vfx.drawCalls();
  };
  api.debug.vfx = vfx;
  api.debug.U = U;
  api.debug.setYaw = (y) => { yaw = y; placeRoot(); };

  api.update = update;
  api.spawn = spawn;
  api.takeDamage = takeDamage;
  api.hurtSpheres = hurtSpheres;
  api.hazards = hazardsFn;
  api.reset = reset;

  ctx.scene.add(root);
  reset();
  return api;
}
