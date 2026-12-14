// Player combat: buffered 3-hit light combo, dodge roll with i-frames + cooldown, soft lock / aim
// assist, hit-stop, shake, knockback, slash ribbon, blessings effects (crit, lifesteal, sword wave,
// flame aura, shadow cut, jade ward, indomitable), damage intake and death.
// Uses character.play()/sockets.weapon when the character provides them, otherwise a procedural
// sword on the character root and procedural roll/recoil/collapse.
import { clamp, lerp, wrap, smooth, easeOut, damp } from './util.js';

const BASE_DMG = 10;
// times in seconds at attack speed 1; arc = full angular width (rad)
const ATK = [
  { dur: 0.46, a0: 0.11, a1: 0.23, cancel: 0.27, mul: 1.0, reach: 2.4, arc: 2.3, knock: 2.6, step: 3.4, stop: 0.055, shake: 0.16, clip: 'Attack1' },
  { dur: 0.46, a0: 0.11, a1: 0.23, cancel: 0.27, mul: 1.1, reach: 2.4, arc: 2.4, knock: 2.8, step: 3.4, stop: 0.055, shake: 0.17, clip: 'Attack2' },
  { dur: 0.7, a0: 0.2, a1: 0.34, cancel: 0.5, mul: 1.85, reach: 2.8, arc: 2.6, knock: 6.5, step: 5.0, stop: 0.08, shake: 0.32, clip: 'Attack3' },
];
// fallback sword keyframes: [fraction, grip xyz, blade dir xyz] in character space (+Z forward, right = -X)
const KF = [
  [[0, -0.5, 1.3, -0.05, -0.75, 0.45, -0.5], [0.24, -0.45, 1.25, 0.35, -0.85, 0.15, 0.5], [0.37, 0.0, 1.2, 0.62, 0.0, 0.0, 1.0], [0.5, 0.45, 1.15, 0.35, 0.9, -0.1, 0.4], [1, 0.3, 1.0, 0.2, 0.6, -0.5, -0.3]],
  [[0, 0.35, 0.95, 0.2, 0.8, -0.45, -0.2], [0.24, 0.35, 1.05, 0.45, 0.75, -0.25, 0.6], [0.37, 0.0, 1.3, 0.65, 0.0, 0.2, 1.0], [0.5, -0.45, 1.45, 0.35, -0.85, 0.4, 0.3], [1, -0.4, 1.3, 0.1, -0.6, 0.6, -0.3]],
  [[0, -0.25, 1.55, 0.05, -0.1, 0.3, -0.95], [0.2, -0.15, 1.95, 0.0, 0.0, 0.75, -0.65], [0.29, -0.1, 1.85, 0.3, 0.0, 0.95, 0.3], [0.39, -0.1, 1.35, 0.68, 0.0, 0.1, 1.0], [0.49, -0.1, 0.75, 0.62, 0.0, -0.75, 0.65], [1, -0.25, 0.8, 0.45, -0.1, -0.8, 0.55]],
];
const REST = [-0.38, 0.92, 0.1, -0.12, -0.52, 0.85];
const RUN_REST = [-0.38, 1.0, -0.12, -0.25, 0.25, -0.95];

export function createCombat(game) {
  const { ctx, player, character, input } = game;
  const { THREE } = ctx;
  const hasPlay = typeof character.play === 'function';
  const socket = character.sockets && character.sockets.weapon ? character.sockets.weapon : null;
  const weaponLen = (character.sockets && character.sockets.weaponLength) || character.weaponLength || 1.0;
  const fallbackAnim = !hasPlay;
  // Per-clip degrade: a character may expose play() before all combat clips exist (play() then
  // resolves false). Each missing clip gets its procedural stand-in.
  const hasClip = (n) => hasPlay && (!character.actions || !!character.actions[n]);
  const fb = {
    sword: !socket || !(hasClip('Attack1') && hasClip('Attack2') && hasClip('Attack3')),
    roll: () => !hasClip('Dodge'), hit: () => !hasClip('Hit'), die: () => !hasClip('Die'),
  };
  // sheathed sword meshes skinned to the weapon bone, and the blade axis in bone space
  const sheath = [];
  const sockBase = new THREE.Vector3(0, 0.15 * weaponLen, 0), sockTip = new THREE.Vector3(0, weaponLen, 0);
  if (socket) {
    try {
      character.root.updateMatrixWorld(true);
      const v = new THREE.Vector3(), far = new THREE.Vector3(), near = new THREE.Vector3();
      let best = 0;
      character.root.traverse((o) => {
        if (!o.isSkinnedMesh || !o.skeleton) return;
        const ji = o.skeleton.bones.indexOf(socket); if (ji < 0) return;
        const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, pos = o.geometry.attributes.position;
        if (!si || !sw) return;
        const inv = o.skeleton.boneInverses[ji];
        let n = 0;
        for (let i = 0; i < pos.count; i++) {
          let wt = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === ji) wt += sw.getComponent(i, k);
          if (wt < 0.5) continue; n++;
          v.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv);
          const l = v.length();
          if (l > best) { best = l; far.copy(v); }
        }
        if (n > 0) sheath.push(o);
      });
      if (best > 0.3) {
        // the blade runs from near the bone origin to the farthest vertex
        sockTip.copy(far); near.copy(far).multiplyScalar(0.18); sockBase.copy(near);
      }
    } catch { /* keep the default +Y axis */ }
  }

  // ---------------- fallback sword (no socket, or no attack clips yet)
  let blade = null;
  if (fb.sword) {
    const parts = [];
    const add = (geo, color) => {
      const g = geo.index ? geo.toNonIndexed() : geo; if (g.attributes.uv) g.deleteAttribute('uv');
      const c = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < c.length; i += 3) { c[i] = color[0]; c[i + 1] = color[1]; c[i + 2] = color[2]; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
    };
    const b = new THREE.BoxGeometry(0.05, 0.92, 0.012, 1, 4, 1);
    const bp = b.attributes.position;
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) + 0.46; const k = 1 - smooth(0.78, 0.92, y) * 0.85; bp.setX(i, bp.getX(i) * k); }
    b.translate(0, 0.08 + 0.46, 0);
    add(b, [0.62, 0.64, 0.7]);
    const guard = new THREE.BoxGeometry(0.2, 0.025, 0.04); guard.translate(0, 0.075, 0); add(guard, [0.78, 0.6, 0.28]);
    const grip = new THREE.CylinderGeometry(0.017, 0.019, 0.2, 6); grip.translate(0, -0.03, 0); add(grip, [0.08, 0.05, 0.04]);
    const pom = new THREE.SphereGeometry(0.028, 6, 4); pom.translate(0, -0.14, 0); add(pom, [0.78, 0.6, 0.28]);
    const merged = mergeSimple(THREE, parts);
    blade = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.3, emissive: 0x15161a }));
    blade.castShadow = true;
    blade.name = 'fallbackSword';
    character.root.add(blade);
    // with a real (sheathed) sword the stand-in blade is drawn only while swinging
    if (socket) blade.visible = false;
  }
  const bladeLen = fb.sword ? 1.0 : weaponLen;
  let bladeOutT = 0;
  const pose = REST.slice();
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const qd = new THREE.Quaternion();
  const swordBase = new THREE.Vector3(), swordTip = new THREE.Vector3(), lastTip = new THREE.Vector3();
  const trB = new THREE.Vector3(), trT = new THREE.Vector3();

  // fallback flash: collect emissive materials of the character
  const flashMats = [];
  if (typeof character.flash !== 'function') character.root.traverse((o) => { if (o.isMesh && o !== blade && o.material && o.material.emissive) { flashMats.push({ m: o.material, base: o.material.emissive.clone() }); } });
  let flashT = 0;
  const flashCol = new THREE.Color();

  const st = {
    hp: 100, iframes: 0, dodgeT: -1, dodgeCd: 0, dodgeCdMax: 1.15, atk: -1, atkT: 0, nextStage: 0, comboGap: 9, swingId: 0,
    bufA: 0, bufD: 0, stagger: 0, dead: false, deathT: 0, hitstop: 0, wardT: 0, auraT: 0, undyingUsed: false,
    dodgeId: 0, hitAny: false, recoil: 0, godMode: false, waveFired: false, dirX: 0, dirZ: 1,
  };
  const waves = [];
  for (let i = 0; i < 6; i++) waves.push({ alive: false, x: 0, z: 0, y: 0, yaw: 0, t: 0, id: 0, scale: 1, dmg: 0 });
  let waveSeq = 1000;

  function play(name, opts) {
    if (!hasPlay) return;
    try { const p = character.play(name, opts); if (p && p.catch) p.catch(() => {}); } catch {}
  }
  function flash(color, seconds) {
    if (typeof character.flash === 'function') { try { character.flash(color, seconds); } catch {} return; }
    flashCol.set(color); flashT = seconds;
  }

  // camera-relative stick heading (same mapping as the controller)
  function inputYaw() {
    const m = input.move || { x: 0, y: 0 };
    const mag = Math.hypot(m.x || 0, m.y || 0);
    if (mag < 0.2) return null;
    const h = game.cam.yaw + Math.PI;
    const dx = m.y * Math.sin(h) - m.x * Math.cos(h), dz = m.y * Math.cos(h) + m.x * Math.sin(h);
    return Math.atan2(dx, dz);
  }

  function pickTarget(range) {
    const p = player.position;
    const want = inputYaw() ?? player.yaw;
    let best = null, bestS = 1e9, bx = 0, bz = 0;
    for (const e of game.enemies.list) {
      if (!e.alive || e.state === 'dying' || e.state === 'rise') continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const a = Math.abs(wrap(Math.atan2(dx, dz) - want));
      if (a > 1.75) continue;
      const s = d + a * 2.2;
      if (s < bestS) { bestS = s; best = e; bx = e.x; bz = e.z; }
    }
    const boss = game.bossActive();
    if (boss) {
      const hs = boss.hurtSpheres();
      for (const h of hs) {
        const dx = h.center.x - p.x, dz = h.center.z - p.z, d = Math.hypot(dx, dz) - h.r;
        if (d > range + 1.5) continue;
        const a = Math.abs(wrap(Math.atan2(dx, dz) - want));
        if (a > 1.75) continue;
        const s = Math.max(0, d) + a * 2.2;
        if (s < bestS) { bestS = s; best = boss; bx = h.center.x; bz = h.center.z; }
      }
    }
    return best ? { x: bx, z: bz, d: Math.hypot(bx - p.x, bz - p.z), boss: best === boss } : null;
  }

  function startAttack(i) {
    const A = ATK[i];
    st.atk = i; st.atkT = 0; st.swingId++; st.bufA = 0; st.hitAny = false; st.waveFired = false;
    const tgt = pickTarget(5.5);
    const p = player.position;
    let yaw = inputYaw() ?? player.yaw;
    let step = A.step;
    if (tgt) {
      yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z);
      const close = tgt.boss ? 2.3 : 1.45;
      step = clamp(((tgt.d - close) * 2) / 0.16, 0, 10);
    }
    player.faceYaw(yaw, tgt ? 30 : 18);
    st.dirX = Math.sin(yaw); st.dirZ = Math.cos(yaw);
    if (step > 0.1) player.addImpulse(st.dirX * step, st.dirZ * step, 0.16);
    player.moveScale = 0.1;
    play(A.clip, { fade: 0.06, speed: game.stats.atkSpeed, timeScale: game.stats.atkSpeed });
    game.trail.break();
    game.trail.setStyle(i === 2);
  }

  function startDodge() {
    const y = inputYaw() ?? player.yaw;
    st.dodgeT = 0; st.atk = -1; st.dodgeId++; st.bufD = 0; st.bufA = 0;
    st.dodgeCdMax = 1.15 * game.stats.dodgeCdMul; st.dodgeCd = st.dodgeCdMax;
    player.faceYaw(y, Infinity);
    player.addImpulse(Math.sin(y) * 12.5, Math.cos(y) * 12.5, 0.44);
    player.locked = true; player.moveScale = 1;
    st.dirX = Math.sin(y); st.dirZ = Math.cos(y);
    play('Dodge', { fade: 0.05 });
    game.trail.break();
    game.audio?.play('dodge');
  }

  function crit() { return game.rng() < game.stats.crit; }

  function hitFx(x, y, z, heavy, critHit) {
    // impact flare + saturated gold/ember sparks (sized to read against the bright barley)
    game.fx.flare(x, y, z, heavy ? 0.6 : 0.4, 2.4, 1.3, 0.35);
    game.fx.burst(x, y, z, heavy ? 20 : 13, 3.4, 1.7, 0.35, heavy ? 7 : 5.5, 2.0);
    game.fx.burst(x, y, z, heavy ? 10 : 6, 3.0, 0.38, 0.06, 3.5, 2.4);
    if (critHit) { game.fx.flare(x, y + 0.1, z, 0.8, 2.8, 2.0, 0.8); game.fx.burst(x, y, z, 14, 3.6, 3.0, 1.6, 8, 1.8); }
  }

  function landHit(A, stage, x, y, z) {
    if (!st.hitAny) {
      st.hitAny = true;
      st.hitstop = A.stop;
      game.events.emit('hitstop', { seconds: A.stop });
      game.events.emit('cam:shake', { amount: A.shake });
      game.audio?.play(stage === 2 ? 'hitHeavy' : 'hit');
    }
    if (game.stats.lifesteal > 0) game.heal(game.stats.lifesteal);
  }

  function hitEnemy(e, A, stage, mulExtra = 1) {
    const c = crit();
    const dmg = BASE_DMG * A.mul * game.stats.dmgMul * (c ? 1.8 : 1) * mulExtra;
    if (!game.enemies.damage(e, dmg, player.position.x, player.position.z, A.knock, stage === 2)) return false;
    const hx = lerp(player.position.x, e.x, 0.75), hz = lerp(player.position.z, e.z, 0.75), hy = e.y + 1.1;
    hitFx(hx, hy, hz, stage === 2, c);
    game.ui?.damageNumber(e.x, e.y + 2.05, e.z, dmg, c, false, e);
    landHit(A, stage, hx, hy, hz);
    return true;
  }

  const hitPt = new THREE.Vector3();
  function hitBoss(boss, A, stage, cx, cy, cz, mulExtra = 1, from = null) {
    const c = crit();
    const dmg = BASE_DMG * A.mul * game.stats.dmgMul * (c ? 1.8 : 1) * mulExtra;
    let landed = false;
    // the boss scales damage by where it lands (chest weak point): pass the contact point
    try { landed = boss.takeDamage(dmg, from || hitPt.set(cx, cy, cz)); } catch {}
    if (!landed) return false;
    hitFx(cx, cy, cz, true, c);
    game.ui?.damageNumber(cx, cy + 0.5, cz, dmg, c);
    landHit(A, stage, cx, cy, cz);
    game.audio?.play('hitBoss');
    return true;
  }

  // ------------- sword hit tests
  const segPt = new THREE.Vector3();
  function socketTouches(cx, cy0, cy1, cz, r) {
    // distance from the blade (base..tip, plus the sweep from last tip) to a vertical capsule
    for (let k = 0; k <= 4; k++) {
      segPt.lerpVectors(swordBase, swordTip, 0.2 + 0.2 * k);
      const dy = segPt.y < cy0 ? cy0 - segPt.y : segPt.y > cy1 ? segPt.y - cy1 : 0;
      const dx = segPt.x - cx, dz = segPt.z - cz;
      if (dx * dx + dz * dz + dy * dy < r * r) return true;
    }
    for (let k = 1; k < 4; k++) {
      segPt.lerpVectors(lastTip, swordTip, k / 4);
      const dy = segPt.y < cy0 ? cy0 - segPt.y : segPt.y > cy1 ? segPt.y - cy1 : 0;
      const dx = segPt.x - cx, dz = segPt.z - cz;
      if (dx * dx + dz * dz + dy * dy < r * r) return true;
    }
    return false;
  }
  function arcTouches(A, cx, cz, r, reachMul = 1) {
    const p = player.position;
    const dx = cx - p.x, dz = cz - p.z, d = Math.hypot(dx, dz);
    if (d - r > A.reach * reachMul) return false;
    const ang = Math.abs(wrap(Math.atan2(dx, dz) - player.yaw));
    return ang <= A.arc * 0.5 + Math.atan2(r, Math.max(d, 0.3)) || d < r + 0.5;
  }

  function swingTests(A, stage, window) {
    const useSocket = !fb.sword;
    for (const e of game.enemies.list) {
      if (!e.alive || e.state === 'dying' || e.swingHit === st.swingId) continue;
      let ok = false;
      if (useSocket) ok = socketTouches(e.x, e.y + 0.3, e.y + 1.7, e.z, e.radius + 0.12) || (window === 'mid' && arcTouches(A, e.x, e.z, e.radius, 0.85));
      else ok = arcTouches(A, e.x, e.z, e.radius);
      if (ok) { e.swingHit = st.swingId; hitEnemy(e, A, stage); }
    }
    const boss = game.bossActive();
    if (boss && boss._swingHit !== st.swingId) {
      const hs = boss.hurtSpheres();
      // weak point first (it only reaches sword height when the boss kneels / staggers)
      for (let pass = 0; pass < 2 && boss._swingHit !== st.swingId; pass++) {
        for (const h of hs) {
          if (!!h.weak !== (pass === 0)) continue;
          const c = h.center;
          if (c.y - h.r > player.position.y + 2.7 || c.y + h.r < player.position.y + 0.1) continue;
          const ok = useSocket ? socketTouches(c.x, c.y, c.y, c.z, h.r + 0.1) || (window === 'mid' && arcTouches(A, c.x, c.z, h.r, 0.9)) : arcTouches(A, c.x, c.z, h.r);
          if (ok) {
            boss._swingHit = st.swingId;
            const p = player.position, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1;
            const k = Math.max(0.5, d - h.r) / d;
            hitBoss(boss, A, stage, p.x + dx * k, Math.min(c.y, p.y + 1.2 + (h.weak ? 1 : 0)), p.z + dz * k, 1, h.weak ? c : null);
            break;
          }
        }
      }
    }
  }

  // ------------- sword waves (검기)
  function fireWave() {
    const w = waves.find((o) => !o.alive); if (!w) return;
    const n = game.stats.wave;
    Object.assign(w, { alive: true, x: player.position.x + st.dirX * 0.8, z: player.position.z + st.dirZ * 0.8, y: player.position.y + 1.0, yaw: Math.atan2(st.dirX, st.dirZ), t: 0, id: ++waveSeq, scale: 1.3 + 0.35 * (n - 1), dmg: 0.9 + 0.35 * (n - 1) });
    game.audio?.play('wave');
  }
  function updateWaves(dt) {
    const cr = game.fx.crescents;
    for (const w of waves) {
      if (!w.alive) continue;
      w.t += dt;
      const sp = 17;
      const vx = Math.sin(w.yaw) * sp, vz = Math.cos(w.yaw) * sp;
      w.x += vx * dt; w.z += vz * dt;
      const g = game.heightAt(w.x, w.z);
      w.y = lerp(w.y, g + 0.9, Math.min(1, dt * 5));
      const life = 0.62;
      const a = 1 - smooth(0.4, life, w.t);
      cr.add(w.x, w.y, w.z, w.yaw, w.scale * (1 + w.t * 0.6), a, 0.12);
      if (game.rng() < 0.8) game.fx.particles.spawn(w.x + (game.rng() - 0.5) * w.scale, w.y, w.z + (game.rng() - 0.5) * w.scale, vx * 0.1, 0.5, vz * 0.1, 0.35, 0.12, 2.6, 1.6, 0.6, 1, 0);
      const A = ATK[2];
      for (const e of game.enemies.list) {
        if (!e.alive || e.state === 'dying' || e.waveHit === w.id) continue;
        const dx = e.x - w.x, dz = e.z - w.z;
        if (dx * dx + dz * dz < (0.9 * w.scale + e.radius) ** 2) { e.waveHit = w.id; hitEnemy(e, A, 1, w.dmg / A.mul); }
      }
      const boss = game.bossActive();
      if (boss && boss._waveHit !== w.id) {
        for (const h of boss.hurtSpheres()) {
          const dx = h.center.x - w.x, dz = h.center.z - w.z;
          if (dx * dx + dz * dz < (0.9 * w.scale + h.r) ** 2) { boss._waveHit = w.id; hitBoss(boss, A, 1, w.x, w.y, w.z, w.dmg / A.mul); break; }
        }
      }
      if (w.t > life) w.alive = false;
    }
  }

  // ------------- damage intake
  function hurt(amount, fromX, fromZ) {
    if (st.dead || st.godMode) return false;
    if (st.iframes > 0) return false;
    if (st.dodgeT >= 0 && st.dodgeT < 0.4) { // perfect-ish dodge: little jade sparkle
      if (!st._dodgeFx) { st._dodgeFx = true; const p = player.position; game.fx.burst(p.x, p.y + 1, p.z, 6, 0.5, 2.2, 1.6, 2); }
      return false;
    }
    const p = player.position;
    if (game.stats.ward > 0 && st.wardT <= 0) {
      st.wardT = 20 - 5 * (game.stats.ward - 1);
      game.fx.burst(p.x, p.y + 1.1, p.z, 26, 0.6, 2.6, 1.9, 5);
      game.events.emit('cam:shake', { amount: 0.18 });
      game.audio?.play('ward');
      st.iframes = 0.5;
      return true;
    }
    st.hp -= amount;
    const dx = p.x - fromX, dz = p.z - fromZ, d = Math.hypot(dx, dz) || 1;
    if (st.hp <= 0 && game.stats.indomitable > 0 && !st.undyingUsed) {
      st.undyingUsed = true; st.hp = 1; st.iframes = 2.0;
      game.fx.burst(p.x, p.y + 1, p.z, 30, 3.0, 2.2, 0.9, 6);
      game.ui?.toast('불굴', 'Indomitable');
    }
    game.events.emit('player:damaged', { amount, hp: Math.max(0, st.hp) });
    game.events.emit('cam:shake', { amount: 0.38 });
    game.audio?.play('hurt');
    flash(0xff2a1a, 0.18);
    game.fx.burst(p.x, p.y + 1.1, p.z, 10, 2.4, 0.25, 0.12, 3.5);
    if (st.hp <= 0) { st.hp = 0; die(); return true; }
    st.iframes = 0.75;
    st.stagger = 0.3; st.atk = -1; st.recoil = 1;
    player.locked = true; player.moveScale = 1;
    player.addImpulse((dx / d) * 6, (dz / d) * 6, 0.22);
    st.hitstop = Math.max(st.hitstop, 0.045);
    play('Hit', { fade: 0.04 });
    return true;
  }

  function die() {
    st.dead = true; st.deathT = 0; st.atk = -1; st.dodgeT = -1;
    player.locked = true; player.moveScale = 0;
    play('Die', { fade: 0.08 });
    try { character.setDead?.(true); } catch {}
    game.events.emit('player:died', {});
    game.onPlayerDeath();
  }

  // ------------- fallback sword pose + root motion
  const KP = new Float32Array(6);
  function sampleKF(kf, f) {
    let i = 0; while (i < kf.length - 2 && f > kf[i + 1][0]) i++;
    const a = kf[i], b = kf[i + 1];
    const t = smooth(0, 1, (f - a[0]) / Math.max(1e-4, b[0] - a[0]));
    for (let k = 0; k < 6; k++) KP[k] = lerp(a[k + 1], b[k + 1], t);
    return KP;
  }
  function updateSword(dt) {
    if (!fb.sword) {
      socket.updateWorldMatrix(true, false);
      swordBase.copy(sockBase).applyMatrix4(socket.matrixWorld);
      swordTip.copy(sockTip).applyMatrix4(socket.matrixWorld);
      return;
    }
    if (socket) {
      // stand-in blade replaces the sheathed sword for the duration of a swing
      bladeOutT = st.atk >= 0 && !st.dead ? 0.35 : Math.max(0, bladeOutT - dt);
      const out = bladeOutT > 0;
      if (blade.visible !== out) { blade.visible = out; for (const o of sheath) o.visible = !out; }
    }
    let target, rate = 22;
    if (st.atk >= 0) {
      const A = ATK[st.atk];
      target = sampleKF(KF[st.atk], clamp(st.atkT / A.dur, 0, 1));
      rate = st.atkT > A.a0 * 0.6 && st.atkT < A.a1 + 0.04 ? 70 : 30;
    } else if (st.dead) target = REST;
    else {
      const run = clamp((player.speed - 2.5) / 2.5, 0, 1);
      for (let k = 0; k < 6; k++) KP[k] = lerp(REST[k], RUN_REST[k], run);
      KP[1] += Math.sin(ctx.time * 7.5) * 0.03 * run;
      target = KP;
    }
    for (let k = 0; k < 6; k++) pose[k] = damp(pose[k], target[k], rate, dt);
    tmpA.set(pose[3], pose[4], pose[5]).normalize();
    blade.position.set(pose[0], pose[1], pose[2]);
    blade.quaternion.setFromUnitVectors(Y, tmpA);
    blade.updateWorldMatrix(true, false);
    swordBase.set(0, 0.1 + bladeLen * 0.22, 0).applyMatrix4(blade.matrixWorld);
    swordTip.set(0, 0.1 + bladeLen * 0.92, 0).applyMatrix4(blade.matrixWorld);
  }

  function rootFallback(dt) {
    const r = character.root;
    r.rotation.order = 'YXZ';
    let rx = 0, lift = 0, h = 0.9;
    if (st.dead && !fb.die()) { /* clip */ } else if (st.dodgeT >= 0 && !st.dead && !fb.roll()) { r.scale.setScalar(1); } else if (st.dead) {
      const k = easeOut(clamp(st.deathT / 0.75, 0, 1));
      rx = -1.42 * k; lift = 0.3 * k;
    } else if (st.dodgeT >= 0) {
      const k = smooth(0.02, 0.42, st.dodgeT);
      rx = k * Math.PI * 2;
      const tuck = Math.sin(k * Math.PI);
      const hR = lerp(h, 0.5, tuck);
      // keep the body centre on a low arc while rolling
      const yaw = r.rotation.y;
      const cy = h * Math.cos(rx), cz = h * Math.sin(rx);
      r.position.x += -cz * Math.sin(yaw);
      r.position.z += -cz * Math.cos(yaw);
      r.position.y += hR - cy;
      r.scale.setScalar(1 - 0.18 * tuck);
    } else {
      st.recoil = Math.max(0, st.recoil - dt * 3.5);
      rx = fb.hit() ? -0.3 * st.recoil : 0;
      if (st.atk >= 0 && fb.sword) { const A = ATK[st.atk]; rx += 0.12 * Math.sin(clamp(st.atkT / A.dur, 0, 1) * Math.PI) * (st.atk === 2 ? 1.6 : 1); }
      r.scale.setScalar(1);
    }
    r.rotation.x = rx;
    r.position.y += lift;
  }

  // ------------- per-frame
  function update(dt, rawDt) {
    const stats = game.stats;
    if (input.pressed.has('attack')) st.bufA = 0.42;
    if (input.pressed.has('dodge')) st.bufD = 0.3;
    // hit-stop freezes the knight and his sword (real time)
    if (st.hitstop > 0) {
      st.hitstop -= rawDt;
      player.timeScale = 0;
      updateSword(0);
      rootFallback(0);
      return true;
    }
    player.timeScale = 1;
    st.bufA = Math.max(0, st.bufA - dt); st.bufD = Math.max(0, st.bufD - dt);
    st.iframes = Math.max(0, st.iframes - dt);
    st.dodgeCd = Math.max(0, st.dodgeCd - dt);
    st.wardT = Math.max(0, st.wardT - dt);
    if (flashT > 0) {
      flashT = Math.max(0, flashT - dt);
      const k = flashT > 0 ? Math.min(1, flashT * 6) : 0;
      for (const f of flashMats) f.m.emissive.copy(f.base).lerp(flashCol, k);
    }

    if (st.dead) {
      st.deathT += dt;
      updateSword(dt); rootFallback(dt);
      return false;
    }
    if (st.stagger > 0) { st.stagger -= dt; if (st.stagger <= 0 && st.dodgeT < 0) player.locked = false; }

    // dodge
    const A = st.atk >= 0 ? ATK[st.atk] : null;
    const canDodge = st.dodgeT < 0 && st.dodgeCd <= 0 && st.stagger <= 0 && (!A || st.atkT > A.a1 || st.atkT < A.a0 * 0.7);
    if (st.bufD > 0 && canDodge) startDodge();
    if (st.dodgeT >= 0) {
      st.dodgeT += dt;
      const p = player.position;
      if (st.dodgeT < 0.35 && game.rng() < dt * 30) game.fx.particles.spawn(p.x + (game.rng() - 0.5) * 0.5, p.y + 0.1, p.z + (game.rng() - 0.5) * 0.5, (game.rng() - 0.5) * 0.6, 0.4 + game.rng() * 0.4, (game.rng() - 0.5) * 0.6, 0.6, 0.22, 0.12, 0.1, 0.07, 0.22, 1, 0, 1.5, 1.0);
      if (stats.shadowCut > 0 && st.dodgeT > 0.05 && st.dodgeT < 0.4) {
        for (const e of game.enemies.list) {
          if (!e.alive || e.state === 'dying' || e.cutHit === st.dodgeId) continue;
          const dx = e.x - p.x, dz = e.z - p.z;
          if (dx * dx + dz * dz < 1.6 * 1.6) { e.cutHit = st.dodgeId; hitEnemy(e, ATK[0], 0, 0.8 + 0.5 * (stats.shadowCut - 1)); }
        }
      }
      if (st.dodgeT > 0.5) { st.dodgeT = -1; st._dodgeFx = false; if (st.stagger <= 0) player.locked = false; }
    }

    // attacks
    if (st.atk < 0) st.comboGap += dt;
    if (st.bufA > 0 && st.dodgeT < 0 && st.stagger <= 0) {
      if (st.atk < 0) { startAttack(st.comboGap < 0.32 ? st.nextStage : 0); }
      else if (st.atk < 2 && st.atkT >= ATK[st.atk].cancel) startAttack(st.atk + 1);
    }
    if (st.atk >= 0) {
      const Acur = ATK[st.atk];
      const prevT = st.atkT;
      st.atkT += dt * stats.atkSpeed;
      if (prevT < Acur.a0 && st.atkT >= Acur.a0) {
        game.audio?.play(st.atk === 2 ? 'swishHeavy' : 'swish');
        if (st.atk === 2 && stats.wave > 0 && !st.waveFired) { st.waveFired = true; fireWave(); }
      }
      const pre = fb.sword ? 0 : 0.04, post = fb.sword ? 0 : 0.06;
      if (st.atkT >= Acur.a0 - pre && st.atkT <= Acur.a1 + post) {
        const mid = prevT < (Acur.a0 + Acur.a1) / 2 && st.atkT >= (Acur.a0 + Acur.a1) / 2 ? 'mid' : '';
        swingTests(Acur, st.atk, mid);
      }
      if (st.atkT >= Acur.dur) {
        st.nextStage = (st.atk + 1) % 3; st.atk = -1; st.comboGap = 0; player.moveScale = 1;
      } else player.moveScale = st.atkT > Acur.a1 ? 0.35 : 0.08;
    }

    updateSword(dt);
    // slash ribbon only during the swing
    if (st.atk >= 0) {
      const Acur = ATK[st.atk];
      if (st.atkT >= Acur.a0 - 0.05 && st.atkT <= Acur.a1 + 0.05) {
        // a wide ribbon: from a third up the blade to well past the tip (the arc, not the steel)
        trB.lerpVectors(swordBase, swordTip, 0.28);
        trT.subVectors(swordTip, swordBase).multiplyScalar(st.atk === 2 ? 0.65 : 0.5).add(swordTip);
        game.trail.push(trB, trT);
      }
    }
    lastTip.copy(swordTip);
    rootFallback(dt);
    updateWaves(dt);

    // crimson cape flame aura
    if (stats.aura > 0) {
      const p = player.position;
      st.auraT -= dt;
      const R = 2.7 + 0.3 * stats.aura;
      if (st.auraT <= 0) {
        st.auraT = 0.5;
        const dmg = 4 * stats.aura * stats.dmgMul;
        for (const e of game.enemies.list) {
          if (!e.alive || e.state === 'dying') continue;
          const dx = e.x - p.x, dz = e.z - p.z;
          if (dx * dx + dz * dz < R * R && game.enemies.damage(e, dmg, p.x, p.z, 0, false, true)) { game.fx.burst(e.x, e.y + 0.9, e.z, 4, 2.6, 0.7, 0.15, 2); game.ui?.damageNumber(e.x, e.y + 1.9, e.z, dmg, false, true, e); }
        }
        const boss = game.bossActive();
        st.auraBoss = (st.auraBoss || 0) + 1;
        if (boss && st.auraBoss % 2 === 0) for (const h of boss.hurtSpheres()) { const dx = h.center.x - p.x, dz = h.center.z - p.z; if (Math.hypot(dx, dz) - h.r < R) { try { boss.takeDamage(dmg * 2, p); } catch {} break; } }
      }
      if (game.rng() < dt * (14 + stats.aura * 8)) {
        const a = game.rng() * 6.283, r = 0.35 + game.rng() * 0.5;
        game.fx.particles.spawn(p.x + Math.cos(a) * r, p.y + 0.3 + game.rng() * 1.0, p.z + Math.sin(a) * r, Math.cos(a) * 0.4, 0.9 + game.rng() * 0.9, Math.sin(a) * 0.4, 0.6 + game.rng() * 0.4, 0.14 + game.rng() * 0.1, 2.4, 0.42, 0.1, 1, 0, -0.4, 0.5, -0.4);
      }
    }
    // jade ward gem orbiting the shoulder
    if (stats.ward > 0) {
      const p = player.position, a = ctx.time * 2.2;
      const ready = st.wardT <= 0;
      game.shards.setGem({ x: p.x + Math.cos(a) * 0.65, y: p.y + 1.55 + Math.sin(ctx.time * 3) * 0.06, z: p.z + Math.sin(a) * 0.65, size: 0.09, alpha: ready ? 1 : 0.0 });
    } else game.shards.setGem(null);
    return false;
  }

  function reset() {
    Object.assign(st, { hp: game.stats.maxHp, iframes: 0, dodgeT: -1, dodgeCd: 0, atk: -1, atkT: 0, nextStage: 0, comboGap: 9, bufA: 0, bufD: 0, stagger: 0, dead: false, deathT: 0, hitstop: 0, wardT: 0, auraT: 0, undyingUsed: false, recoil: 0, _dodgeFx: false });
    for (const w of waves) w.alive = false;
    player.locked = false; player.moveScale = 1; player.timeScale = 1;
    try { character.setDead?.(false); } catch {}
    character.root.rotation.x = 0; character.root.scale.setScalar(1);
    bladeOutT = 0;
    if (blade && socket) { blade.visible = false; for (const o of sheath) o.visible = true; }
    for (const f of flashMats) f.m.emissive.copy(f.base);
    flashT = 0;
    game.trail.clear();
  }

  return {
    st, update, hurt, reset, ATK,
    get swordTip() { return swordTip; },
    get dodgeReady() { return 1 - st.dodgeCd / Math.max(1e-3, st.dodgeCdMax); },
    hasSocket: !!socket, fallbackAnim, fallbackSword: fb.sword,
    blade,
  };
}

function mergeSimple(THREE, geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
