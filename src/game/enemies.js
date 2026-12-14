// Shadow wraith enemies (그림자 무사): pooled, one InstancedMesh, simple readable AI.
// States: rise -> chase -> circle -> windup (>=0.45 s, red glint) -> strike -> recover; stagger on
// hit (interrupts wind-ups); dying = burning dissolve into ash. Variants: 0 blade, 1 lunger, 2 archer.
import { buildWraithGeometry, createWraithMaterial } from './wraithMesh.js';
import { clamp, lerp, wrap, damp, easeOut, smooth } from './util.js';

const V_MELEE = 0, V_LUNGE = 1, V_ARCHER = 2;
const DEF = [
  { hp: 26, speed: 2.7, ring: 2.15, windup: 0.55, dmg: 12, drops: [1, 2], blade: 1.0 },
  { hp: 34, speed: 2.5, ring: 4.6, windup: 0.72, dmg: 13, drops: [2, 3], blade: 1.35 },
  { hp: 20, speed: 2.3, ring: 8.0, windup: 0.85, dmg: 9, drops: [2, 2], blade: 1.0 },
];

export function createEnemies(game, maxAlive) {
  const { ctx } = game;
  const { THREE } = ctx;
  const MAX = 14;
  const geo = buildWraithGeometry(THREE);
  const aPose = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aSt = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aMisc = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPose', aPose); geo.setAttribute('aSt', aSt); geo.setAttribute('aMisc', aMisc);
  const mat = createWraithMaterial(THREE);
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.frustumCulled = false; mesh.count = 0;
  mesh.name = 'wraiths';

  const list = [];
  for (let i = 0; i < MAX; i++) {
    list.push({
      id: i, alive: false, state: 'none', t: 0, x: 0, y: 0, z: 0, yaw: 0, kx: 0, kz: 0, hp: 1, maxHp: 1,
      variant: 0, seed: 0, dissolve: 1, flash: 0, glint: 0, rise: 0, ra: -0.35, rw: -0.45, la: -0.3, lean: 0.12, twist: 0,
      attackCd: 0, strafe: 1, token: false, swingHit: -1, waveHit: -1, cutHit: -1, struck: false, scale: 1, smokeT: 0,
      pos: new THREE.Vector3(), radius: 0.45, def: DEF[0], lx: 0, lz: 0, hover: 0, dmgMul: 1,
    });
  }
  const bolts = [];
  for (let i = 0; i < 16; i++) bolts.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, dmg: 0 });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const grass = [];
  let aliveCount = 0;
  let meleeTokens = 0, rangedTokens = 0;
  const api = { list, bolts, mesh, aliveCount: 0, grass, maxAlive };

  const P = () => game.player.position;

  api.spawn = (variant, x, z, difficulty = 1) => {
    const e = list.find((o) => !o.alive);
    if (!e) return null;
    const d = DEF[variant];
    Object.assign(e, {
      alive: true, state: 'rise', t: 0, x, z, y: game.heightAt(x, z), kx: 0, kz: 0, variant, def: d,
      maxHp: Math.round(d.hp * difficulty), dissolve: 1, flash: 0, glint: 0, rise: 0,
      attackCd: 1.2 + game.rng() * 1.6, strafe: game.rng() < 0.5 ? -1 : 1, token: false,
      swingHit: -1, waveHit: -1, cutHit: -1, struck: false, seed: game.rng(), scale: 0.95 + game.rng() * 0.12, smokeT: 0,
      ra: -0.35, rw: -0.45, la: -0.3, lean: 0.12, twist: 0, dmgMul: 1 + (difficulty - 1) * 0.5,
    });
    e.hp = e.maxHp;
    e.yaw = Math.atan2(P().x - x, P().z - z);
    e.pos.set(x, e.y, z);
    // dirt + smoke burst as it rises from the barley
    const fx = game.fx.particles;
    for (let k = 0; k < 14; k++) {
      const a = game.rng() * Math.PI * 2, r = game.rng() * 0.6;
      fx.spawn(x + Math.cos(a) * r, e.y + 0.1, z + Math.sin(a) * r, Math.cos(a) * 0.6, 0.8 + game.rng() * 1.2, Math.sin(a) * 0.6, 1.2 + game.rng() * 0.6, 0.32 + game.rng() * 0.22, 0.02, 0.018, 0.025, 0.38, 1, -0.2, 1.2, 1.0);
    }
    for (let k = 0; k < 8; k++) fx.spawn(x + (game.rng() - 0.5) * 0.8, e.y + 0.2, z + (game.rng() - 0.5) * 0.8, 0, 1 + game.rng() * 2, 0, 0.8 + game.rng() * 0.6, 0.07, 2.2, 0.5, 0.12, 1, 0, -0.3, 0.5);
    game.events.emit('enemy:spawned', { enemy: e });
    return e;
  };

  function releaseToken(e) {
    if (!e.token) return;
    e.token = false;
    if (e.variant === V_ARCHER) rangedTokens--; else meleeTokens--;
  }

  // soft = damage-over-time (flame aura): faint flash, no knockback, no stagger
  api.damage = (e, amount, fromX, fromZ, knock = 3, heavy = false, soft = false) => {
    if (!e.alive || e.state === 'dying' || (e.state === 'rise' && e.t < 0.55)) return false;
    e.hp -= amount;
    e.flash = Math.max(e.flash, soft ? 0.3 : 1);
    if (soft) { if (e.hp <= 0) kill(e); return true; }
    const dx = e.x - fromX, dz = e.z - fromZ, d = Math.hypot(dx, dz) || 1;
    e.kx += (dx / d) * knock; e.kz += (dz / d) * knock;
    if (e.hp <= 0) { kill(e); return true; }
    // lungers mid-dash have super armour; everything else recoils (and loses its wind-up)
    if (!(e.variant === V_LUNGE && e.state === 'strike')) {
      if (e.state === 'windup' || e.state === 'strike') e.attackCd = 0.6 + game.rng() * 0.8;
      releaseToken(e);
      e.state = 'stagger'; e.t = 0; e.staggerDur = heavy ? 0.55 : 0.34;
    }
    return true;
  };

  function kill(e) {
    releaseToken(e);
    e.state = 'dying'; e.t = 0; e.hp = 0;
    game.run.kills++;
    pv.set(e.x, e.y + 1, e.z);
    game.events.emit('enemy:killed', { enemy: e, pos: pv });
    const [a, b] = e.def.drops;
    game.shards.drop(e.x, e.z, a + Math.floor(game.rng() * (b - a + 1)));
  }

  api.killAll = () => { for (const e of list) if (e.alive && e.state !== 'dying') { releaseToken(e); e.state = 'dying'; e.t = 0.2; } for (const b of bolts) b.alive = false; };

  api.clear = () => {
    for (const e of list) { e.alive = false; e.state = 'none'; e.token = false; }
    for (const b of bolts) b.alive = false;
    meleeTokens = rangedTokens = 0; aliveCount = 0; api.aliveCount = 0; mesh.count = 0; grass.length = 0;
  };

  function fireBolt(e) {
    const b = bolts.find((o) => !o.alive);
    if (!b) return;
    const p = P();
    const sx = e.x + Math.sin(e.yaw) * 0.5, sz = e.z + Math.cos(e.yaw) * 0.5, sy = e.y + 1.3;
    // lead the target slightly
    const v = game.player.velocity;
    const tx = p.x + v.x * 0.25, tz = p.z + v.z * 0.25, ty = p.y + 1.1;
    const dx = tx - sx, dy = ty - sy, dz = tz - sz, d = Math.hypot(dx, dy, dz) || 1;
    const sp = 13;
    Object.assign(b, { alive: true, x: sx, y: sy, z: sz, vx: (dx / d) * sp, vy: (dy / d) * sp, vz: (dz / d) * sp, t: 0, dmg: e.def.dmg * e.dmgMul });
    game.audio?.play('bolt');
  }

  api.update = (dt, t) => {
    const p = P();
    const fx = game.fx.particles;
    const cols = game.world.colliders || [];
    aliveCount = 0;
    const active = game.state === 'playing' || game.state === 'boss';
    for (const e of list) {
      if (!e.alive) continue;
      e.t += dt;
      const dx = p.x - e.x, dz = p.z - e.z;
      const dist = Math.hypot(dx, dz) || 1e-4;
      const toYaw = Math.atan2(dx, dz);
      const d = e.def;
      let mvx = 0, mvz = 0, turn = 6;
      // pose targets (rest)
      let tra = -0.35 + Math.sin(t * 1.3 + e.seed * 9) * 0.08, trw = -0.45, tla = -0.28 + Math.sin(t * 1.1 + e.seed * 5) * 0.06, tlean = 0.14, ttw = 0;
      if (e.variant === V_ARCHER) { tla = -0.75; }
      if (e.variant === V_LUNGE) { tra = -0.9; trw = -0.35; }
      switch (e.state) {
        case 'rise': {
          e.rise = smooth(0, 1.1, e.t);
          e.dissolve = 1 - smooth(0.05, 1.0, e.t);
          tlean = 0.4 * (1 - e.rise);
          if (e.t > 1.15) { e.state = 'chase'; e.t = 0; e.dissolve = 0; e.rise = 1; }
          break;
        }
        case 'chase':
        case 'circle': {
          if (!active) break;
          const ring = d.ring;
          // approach / back off to the ring, strafe around once there
          const err = dist - ring;
          const fwd = clamp(err * 1.4, -1, 1);
          const ux = dx / dist, uz = dz / dist;
          let side = 0;
          if (Math.abs(err) < 1.2) { e.state = 'circle'; side = e.strafe * (e.variant === V_ARCHER ? 0.5 : 0.55); }
          else e.state = 'chase';
          mvx = (ux * fwd + -uz * side) * d.speed; mvz = (uz * fwd + ux * side) * d.speed;
          if (e.state === 'circle' && game.rng() < dt * 0.25) e.strafe *= -1;
          e.attackCd -= dt;
          const canMelee = e.variant !== V_ARCHER && meleeTokens < 2 && dist < ring + 0.8;
          const canShoot = e.variant === V_ARCHER && rangedTokens < 2 && dist < 13 && dist > 3.5;
          if (e.attackCd <= 0 && (canMelee || canShoot) && game.state !== 'upgrade') {
            e.token = true; if (e.variant === V_ARCHER) rangedTokens++; else meleeTokens++;
            e.state = 'windup'; e.t = 0; e.struck = false;
            game.audio?.play('glint');
          }
          break;
        }
        case 'windup': {
          const k = clamp(e.t / d.windup, 0, 1);
          turn = e.variant === V_LUNGE ? 3.0 : 3.6;
          if (e.variant === V_MELEE) { tra = lerp(-0.35, 2.55, easeOut(k)); trw = -0.42; ttw = -0.55 * k; tlean = lerp(0.14, -0.12, k); mvx = -Math.sin(e.yaw) * 0.35; mvz = -Math.cos(e.yaw) * 0.35; }
          else if (e.variant === V_LUNGE) { tra = -1.5; trw = -0.08; tlean = lerp(0.14, -0.22, k); ttw = 0.35 * k; }
          else { tla = -1.52; tra = lerp(-0.5, -1.25, k); tlean = -0.05; }
          if (e.t >= d.windup) {
            e.state = 'strike'; e.t = 0;
            if (e.variant === V_ARCHER) fireBolt(e);
            else game.audio?.play('enemySwing');
          }
          break;
        }
        case 'strike': {
          turn = 0;
          if (e.variant === V_MELEE) {
            const k = clamp(e.t / 0.2, 0, 1);
            tra = lerp(2.55, -1.2, easeOut(Math.min(1, k * 1.5))); ttw = lerp(-0.55, 0.5, k); tlean = 0.38 * k;
            const sp = 3.2 * (1 - k); mvx = Math.sin(e.yaw) * sp; mvz = Math.cos(e.yaw) * sp;
            if (!e.struck && e.t > 0.07) {
              e.struck = true;
              const ang = Math.abs(wrap(toYaw - e.yaw));
              if (dist < 2.15 && ang < 1.1 && Math.abs(p.y - e.y) < 1.5) game.hurtPlayer(d.dmg * e.dmgMul, e.x, e.z);
            }
            if (e.t > 0.22) { e.state = 'recover'; e.t = 0; }
          } else if (e.variant === V_LUNGE) {
            tra = -1.55; trw = -0.05; tlean = 0.5;
            const sp = 9.5 * (1 - smooth(0.25, 0.42, e.t)); mvx = Math.sin(e.yaw) * sp; mvz = Math.cos(e.yaw) * sp;
            if (!e.struck && dist < 1.25 && Math.abs(p.y - e.y) < 1.5) { e.struck = true; game.hurtPlayer(d.dmg * e.dmgMul, e.x, e.z); }
            if (e.t > 0.42) { e.state = 'recover'; e.t = 0; }
          } else {
            tla = -1.52; tra = -0.3; tlean = 0.05;
            if (e.t > 0.25) { e.state = 'recover'; e.t = 0; }
          }
          break;
        }
        case 'recover': {
          turn = 2.5;
          tlean = 0.3 * (1 - e.t / 0.7);
          if (e.t > (e.variant === V_LUNGE ? 0.95 : 0.7)) {
            releaseToken(e);
            e.state = 'circle'; e.t = 0; e.attackCd = (e.variant === V_MELEE ? 1.6 : 2.6) + game.rng() * 1.8;
          }
          break;
        }
        case 'stagger': {
          turn = 0;
          const k = 1 - clamp(e.t / e.staggerDur, 0, 1);
          // recoil: snap back hard, arms thrown, then settle
          const kk = k * k * (3 - 2 * k);
          tlean = -0.8 * kk; tra = -0.35 + 1.2 * kk; tla = -0.28 + 0.9 * kk; ttw = 0.4 * kk * (e.seed > 0.5 ? 1 : -1);
          if (e.t > e.staggerDur) { e.state = 'circle'; e.t = 0; e.attackCd = Math.max(e.attackCd, 0.5); }
          break;
        }
        case 'dying': {
          turn = 0;
          const k = clamp(e.t / 1.05, 0, 1);
          e.dissolve = smooth(0.05, 1, k);
          tlean = -0.25 - 0.3 * k; tra = 0.6; tla = 0.4;
          e.y -= dt * 0.35 * k;
          if (game.rng() < dt * 40 * (1 - k * 0.6)) {
            const a = game.rng() * 6.283, r = game.rng() * 0.35, h = game.rng() * 1.6;
            fx.spawn(e.x + Math.cos(a) * r, e.y + h, e.z + Math.sin(a) * r, Math.cos(a) * 0.3, 0.6 + game.rng() * 0.9, Math.sin(a) * 0.3, 1.2 + game.rng() * 0.8, 0.05 + game.rng() * 0.04, 0.05, 0.045, 0.045, 0.9, 2, -0.15, 0.8);
            if (game.rng() < 0.45) fx.spawn(e.x + Math.cos(a) * r, e.y + h, e.z + Math.sin(a) * r, (game.rng() - 0.5), 0.8 + game.rng() * 1.5, (game.rng() - 0.5), 0.6 + game.rng() * 0.6, 0.06, 2.4, 0.55, 0.12, 1, 0, -0.4, 1.0);
          }
          if (e.t > 1.1) { e.alive = false; e.state = 'none'; continue; }
          break;
        }
      }
      const pr = e.state === 'strike' ? 34 : e.state === 'windup' ? 11 : 13;
      e.ra = damp(e.ra, tra, pr, dt); e.rw = damp(e.rw, trw, pr, dt); e.la = damp(e.la, tla, 12, dt);
      e.lean = damp(e.lean, tlean, e.state === 'stagger' ? 24 : 10, dt); e.twist = damp(e.twist, ttw, pr, dt);
      // facing
      if (turn > 0) e.yaw += clamp(wrap(toYaw - e.yaw), -turn * dt, turn * dt);
      // knockback (decays fast)
      mvx += e.kx; mvz += e.kz;
      const kd = Math.exp(-dt * 9); e.kx *= kd; e.kz *= kd;
      e.x += mvx * dt; e.z += mvz * dt;
      aliveCount++;
    }
    // separation + colliders + keep out of the player (cheap O(n^2), n <= 14)
    for (let i = 0; i < MAX; i++) {
      const a = list[i];
      if (!a.alive || a.state === 'dying') continue;
      for (let j = i + 1; j < MAX; j++) {
        const b = list[j];
        if (!b.alive || b.state === 'dying') continue;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, rr = 0.95;
        if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), push = (rr - d) * 0.5; a.x -= (dx / d) * push; a.z -= (dz / d) * push; b.x += (dx / d) * push; b.z += (dz / d) * push; }
      }
      const dx = a.x - p.x, dz = a.z - p.z, d2 = dx * dx + dz * dz, rr = 0.85;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); a.x = p.x + (dx / d) * rr; a.z = p.z + (dz / d) * rr; }
      for (let c = 0; c < cols.length; c++) {
        const o = cols[c]; const ox = a.x - o.x, oz = a.z - o.z, r = o.r + 0.4, o2 = ox * ox + oz * oz;
        if (o2 < r * r) { const d = Math.sqrt(o2) || 1e-4; a.x = o.x + (ox / d) * r; a.z = o.z + (oz / d) * r; }
      }
      const bb = game.world.bounds;
      if (bb) { a.x = clamp(a.x, bb.minX + 1, bb.maxX - 1); a.z = clamp(a.z, bb.minZ + 1, bb.maxZ - 1); }
    }

    // pose smoothing, instance upload, smoke
    let n = 0;
    grass.length = 0;
    const deco = game.fx.decals;
    for (const e of list) {
      if (!e.alive) continue;
      const g = game.heightAt(e.x, e.z);
      if (e.state !== 'dying') {
        e.hover = Math.sin(t * 1.7 + e.seed * 20) * 0.04 + 0.04;
        e.y = g - (1 - e.rise) * 1.9 + e.hover * e.rise;
      }
      e.pos.set(e.x, e.y, e.z);
      grass.push(e.pos);
      e.flash = Math.max(0, e.flash - dt * 13);  // ~0.08 s rim flash
      e.glint = damp(e.glint, 0, 10, dt);
      const tgt = e.state === 'windup' ? clamp(e.t / e.def.windup, 0, 1) : e.state === 'strike' && e.variant !== V_ARCHER ? 1 - clamp(e.t / 0.2, 0, 1) : 0;
      e.glint = Math.max(e.glint, tgt);
      q.setFromAxisAngle(up, e.yaw);
      sc.setScalar(e.scale);
      pv.set(e.x, e.y, e.z);
      m4.compose(pv, q, sc);
      mesh.setMatrixAt(n, m4);
      aSt.array[n * 4] = e.dissolve; aSt.array[n * 4 + 1] = e.flash; aSt.array[n * 4 + 2] = e.glint; aSt.array[n * 4 + 3] = 0;
      aMisc.array[n * 4] = e.seed; aMisc.array[n * 4 + 1] = e.variant; aMisc.array[n * 4 + 2] = e.twist; aMisc.array[n * 4 + 3] = e.def.blade;
      aPose.array[n * 4] = e.ra; aPose.array[n * 4 + 1] = e.rw; aPose.array[n * 4 + 2] = e.la; aPose.array[n * 4 + 3] = e.lean;
      n++;
      if (deco && e.state !== 'dying') deco.add(e.x, g + 0.05, e.z, 0.85 * e.rise, 0, 0, 0, 0, 0.55 * e.rise);
      // wind-up ground cue: a red danger disc where the blow will land (raised a little so the
      // parted barley does not swallow it); archers get a red ring at their feet
      if (deco && e.state === 'windup') {
        const k = clamp(e.t / e.def.windup, 0, 1), sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
        const ty = g + 0.08;
        if (e.variant === V_MELEE) deco.add(e.x + sy * 1.35, ty, e.z + cy * 1.35, 1.25, 3, 3.2, 0.22, 0.05, 0.7 + 0.3 * k, k, 0.13);
        else if (e.variant === V_LUNGE) { deco.add(e.x + sy * 1.6, ty, e.z + cy * 1.6, 1.05, 3, 3.2, 0.22, 0.05, 0.7 + 0.3 * k, k, 0.13); deco.add(e.x + sy * 3.3, ty, e.z + cy * 3.3, 1.2, 3, 3.2, 0.22, 0.05, 0.7 + 0.3 * k, k, 0.13); }
        else {
          // archers: a red ring at the feet and a dotted aim line along the shot
          deco.add(e.x, g + 0.34, e.z, 0.9 + 0.3 * k, 1, 2.6, 0.18, 0.05, 0.6 + 0.4 * k, 0, 0.1);
          for (let j = 1; j <= 3; j++) { const dd = 0.4 + j * 1.55 * (0.5 + 0.5 * k); deco.add(e.x + sy * dd, ty, e.z + cy * dd, 0.42, 3, 3.2, 0.22, 0.05, (0.45 + 0.55 * k) * (1.1 - j * 0.2), k, 0.2); }
        }
      }
      // trailing smoke from the hem, sparks from the eye during wind-up
      e.smokeT -= dt;
      if (e.smokeT <= 0 && e.state !== 'dying') {
        e.smokeT = 0.1 + game.rng() * 0.08;
        const a = game.rng() * 6.283;
        fx.spawn(e.x + Math.cos(a) * 0.3, e.y + 0.15 + game.rng() * 0.3, e.z + Math.sin(a) * 0.3, Math.cos(a) * 0.2 - (e.x - e.lx) * 2, 0.35 + game.rng() * 0.3, Math.sin(a) * 0.2 - (e.z - e.lz) * 2, 0.8 + game.rng() * 0.5, 0.2 + game.rng() * 0.14, 0.012, 0.01, 0.015, 0.3, 1, -0.05, 0.6, 1.0);
        if (game.rng() < 0.3) fx.spawn(e.x + Math.cos(a) * 0.25, e.y + 0.3 + game.rng() * 0.8, e.z + Math.sin(a) * 0.25, 0, 0.5 + game.rng() * 0.5, 0, 0.9, 0.035, 1.8, 0.35, 0.08, 0.9, 0, -0.2, 0.3);
      }
      if (e.state === 'windup' && game.rng() < dt * 18) {
        const ex = e.x + Math.sin(e.yaw) * 0.16 * e.scale, ez = e.z + Math.cos(e.yaw) * 0.16 * e.scale;
        fx.spawn(ex, e.y + 1.62 * e.scale, ez, 0, 0.15, 0, 0.16, 0.12 + e.glint * 0.12, 2.6, 0.35, 0.1, 0.9, 0, 0, 0, -0.5);
      }
      e.lx = e.x; e.lz = e.z;
    }
    mesh.count = n; mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true; aPose.needsUpdate = aSt.needsUpdate = aMisc.needsUpdate = true;
    mat.uniforms.uTime.value = t;
    api.aliveCount = aliveCount;

    // bolts
    for (const b of bolts) {
      if (!b.alive) continue;
      b.t += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      fx.spawn(b.x, b.y, b.z, 0, 0, 0, 0.05, 0.42, 3.0, 0.6, 0.18, 1, 0);
      if (game.rng() < 0.7) fx.spawn(b.x, b.y, b.z, (game.rng() - 0.5) * 0.4, (game.rng() - 0.5) * 0.4, (game.rng() - 0.5) * 0.4, 0.3, 0.12, 2.0, 0.3, 0.08, 1, 0, 0, 0, -0.5);
      const dx = b.x - p.x, dz = b.z - p.z, dy = b.y - (p.y + 1.0);
      if (dx * dx + dz * dz < 0.5 * 0.5 && Math.abs(dy) < 0.9) {
        if (game.hurtPlayer(b.dmg, b.x - b.vx, b.z - b.vz)) { b.alive = false; game.fx.burst(b.x, b.y, b.z, 10, 2.5, 0.6, 0.15); }
      }
      const g = game.heightAt(b.x, b.z);
      if (b.t > 2.2 || b.y < g) { b.alive = false; game.fx.burst(b.x, Math.max(b.y, g + 0.1), b.z, 5, 2.0, 0.5, 0.12); }
    }
  };

  return api;
}
