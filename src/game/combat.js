// Player combat: buffered 3-hit light combo, finisher (4th input after a landed combo, execution of a
// staggered low-HP wraith, the boss's stagger window, or the counter window after a perfect dodge),
// directional dodge roll with i-frames + cooldown + perfect-dodge reward, soft lock / aim assist,
// hit-stop, shake, knockback, crescent slash ribbon, blessings effects (crit, lifesteal, sword wave,
// flame aura, shadow cut, jade ward, indomitable), damage intake and death.
// Uses character.play()/sockets.weapon when the character provides them, otherwise a procedural
// sword on the character root and procedural roll/recoil/collapse.
import { clamp, lerp, wrap, smooth, easeOut, damp } from './util.js';

const BASE_DMG = 10;
// Times are clip seconds (atkT advances at atkSpeed * rate); arc = full angular width (rad).
// hit = blade contact, a0..a1 = active frames, cancel = earliest chain into the next attack,
// adv = forward advance (m) of the per-hit lunge. With real clips the timings come from
// character.clipInfo (see applyClipTimings); these are the procedural-sword values.
const ATK = [
  { dur: 0.46, a0: 0.11, a1: 0.23, hit: 0.17, cancel: 0.27, mul: 1.0, reach: 2.4, arc: 2.3, knock: 2.6, adv: 0.35, stop: 0.06, shake: 0.18, clip: 'Attack1', rate: 1 },
  { dur: 0.46, a0: 0.11, a1: 0.23, hit: 0.17, cancel: 0.27, mul: 1.1, reach: 2.4, arc: 2.4, knock: 2.8, adv: 0.4, stop: 0.06, shake: 0.19, clip: 'Attack2', rate: 1 },
  { dur: 0.7, a0: 0.2, a1: 0.34, hit: 0.27, cancel: 0.5, mul: 1.85, reach: 2.8, arc: 2.6, knock: 6.5, adv: 0.6, stop: 0.075, shake: 0.32, clip: 'Attack3', rate: 1 },
  // finisher (처단)
  { dur: 0.95, a0: 0.3, a1: 0.46, hit: 0.38, cancel: 0.8, mul: 6.0, reach: 3.2, arc: 3.1, knock: 9.5, adv: 0.8, stop: 0.12, shake: 0.62, clip: 'Attack3', rate: 0.75, fin: true },
];
// Slash ribbon arcs on the attack plane, chest height: phi = angle from facing (+ = knight's left),
// tilt = rise per metre to the knight's right, radii in metres. Never higher than RIB_TOP.
const ARC_CLIP = [
  { p0: 1.2, p1: -1.35, tilt: 0.2, rin: 0.5, rout: 1.95, hc: 1.12 },   // Attack1: left -> right, rising
  { p0: -1.3, p1: 1.25, tilt: 0.42, rin: 0.5, rout: 1.95, hc: 1.12 },  // Attack2: high right -> low left
  { p0: -0.9, p1: 0.8, tilt: 0.7, rin: 0.55, rout: 2.25, hc: 1.05 },   // Attack3: steep diagonal cut
  { p0: -1.05, p1: 1.0, tilt: 0.55, rin: 0.6, rout: 2.7, hc: 1.05 },   // finisher
];
const ARC_FB = [
  { p0: -1.25, p1: 1.2, tilt: -0.2, rin: 0.5, rout: 1.95, hc: 1.12 },
  { p0: 1.25, p1: -1.3, tilt: -0.35, rin: 0.5, rout: 1.95, hc: 1.12 },
  ARC_CLIP[2], ARC_CLIP[3],
];
const RIB_TOP = 1.85, RIB_LOW = 0.32;
const PERFECT_WIN = 0.3;    // a hit absorbed this early in the roll is a perfect dodge
const COUNTER_WIN = 1.6;    // finisher window after a perfect dodge
const EXEC_HP = 0.35;       // staggered wraiths at or below this fraction can be executed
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
  // One-shot clips live in character.shotActions / clipInfo (locomotion clips in actions).
  const hasClip = (n) => {
    if (!hasPlay) return false;
    if (character.shotActions || character.clipInfo) return !!((character.shotActions && character.shotActions[n]) || (character.clipInfo && character.clipInfo[n]));
    return !character.actions || !!character.actions[n];
  };
  const fb = {
    sword: !socket || !(hasClip('Attack1') && hasClip('Attack2') && hasClip('Attack3')),
    roll: () => !hasClip('Dodge'), hit: () => !hasClip('Hit'), die: () => !hasClip('Die'),
  };
  // real clip timings: active frames around the authored contact time, chain shortly after it
  const CI = character.clipInfo || {};
  const realClip = (n) => hasClip(n) && !!CI[n] && CI[n].duration > 0.2;
  function applyClipTimings(A, name, rate) {
    const ci = CI[name], hit = ci.hit != null ? ci.hit : ci.duration * 0.42;
    Object.assign(A, { clip: name, rate, hit, a0: hit - 0.075, a1: hit + 0.065, cancel: hit + (A.fin ? 0.3 : A === ATK[2] ? 0.15 : 0.1), dur: Math.max(hit + 0.2, ci.duration - 0.1) });
  }
  const clipCombo = !fb.sword && realClip('Attack1') && realClip('Attack2') && realClip('Attack3');
  if (clipCombo) {
    for (let i = 0; i < 3; i++) applyClipTimings(ATK[i], ATK[i].clip, 1);
    if (realClip('Finisher')) applyClipTimings(ATK[3], 'Finisher', 1);
    else applyClipTimings(ATK[3], 'Attack3', 0.75); // slower, weightier Attack3 until CHAR ships a Finisher clip
  }
  const ARC = clipCombo ? ARC_CLIP : ARC_FB;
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
    stepDone: true, stepV: 0, holdA: 0, holdUsed: false, finPower: false, perfectT: 0, perfectUsed: false, comboFinT: 0, finKind: null, finTarget: null,
    finFxT: -1, finX: 0, finY: 0, finZ: 0, finYaw: 0, finLanded: false, punchT: 0, dodgeYaw: 0, fins: 0, perfects: 0,
  };
  // hit-stop / slow-mo freeze the knight's animation too (main.js calls character.update(dt) before
  // the game update; player.timeScale is the game's last word on the knight's clock).
  // A frozen frame SKIPS the update instead of passing dt = 0: the cape/plume verlet step divides by
  // its sub-step, and h = 0 turned every spring bone into NaN (cape and plume vanished for good).
  if (typeof character.update === 'function' && !character._rkScaled) {
    const orig = character.update;
    character.update = (dt) => {
      const sdt = dt * (player.timeScale ?? 1);
      if (!(sdt > 1e-4)) return; // hold the last pose (bones keep their transforms)
      orig.call(character, sdt);
    };
    character._rkScaled = true;
  }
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

  const STEP_T = 0.14; // lunge duration (s); linear impulse decay -> distance = v * STEP_T / 2
  function startAttack(i) {
    const A = ATK[i];
    if (st.dodgeT >= 0) { st.dodgeT = -1; st._dodgeFx = false; player.locked = false; }
    st.atk = i; st.atkT = 0; st.swingId++; st.bufA = 0; st.hitAny = false; st.waveFired = false;
    const p = player.position;
    let tgt = null;
    if (A.fin && st.finTarget) {
      const f = st.finTarget;
      if (f.boss) tgt = { x: f.x, z: f.z, d: Math.hypot(f.x - p.x, f.z - p.z), boss: true };
      else if (f.e && f.e.alive) tgt = { x: f.e.x, z: f.e.z, d: Math.hypot(f.e.x - p.x, f.e.z - p.z), boss: false };
    }
    if (!tgt) tgt = pickTarget(A.fin ? 6 : 5.5);
    let yaw = inputYaw() ?? player.yaw;
    // per-hit advance: a readable fixed step, or exactly what closes the gap to the target
    let dist = A.adv;
    if (tgt) {
      yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z);
      // modest, consistent steps (CHAR authors matching lunge steps): never more than A.adv,
      // less only when the target is already close
      const close = tgt.boss ? 2.3 : 1.4;
      dist = clamp(tgt.d - close, 0, A.adv);
    }
    player.faceYaw(yaw, tgt ? 30 : 18);
    st.dirX = Math.sin(yaw); st.dirZ = Math.cos(yaw);
    st.stepV = (2 * dist) / STEP_T; st.stepDone = dist < 0.05;
    player.moveScale = 0.1;
    if (A.fin) {
      // ready (combo / execute / boss stagger / counter) = full-power 처단; otherwise a heavy strike
      st.finPower = !!st.finKind;
      st.usedFin = st.finKind || 'heavy'; st.perfectT = 0; st.comboFinT = 0; st.finLanded = false; st.holdUsed = true;
      game.events.emit('player:finisher', { kind: st.usedFin, power: st.finPower });

    }
    const ts = game.stats.atkSpeed * A.rate;
    play(A.clip, { fade: A.fin ? 0.12 : 0.1, speed: ts, timeScale: ts });
    game.trail.break();
    game.trail.setStyle(i >= 2);
  }

  // Directional roll: along the stick (camera-relative), not the facing; facing only when idle.
  function startDodge() {
    const y = inputYaw() ?? player.yaw;
    st.dodgeT = 0; st.atk = -1; st.dodgeId++; st.bufD = 0; st.bufA = 0; st.perfectUsed = false; st._dodgeFx = false;
    st.dodgeCdMax = 1.15 * game.stats.dodgeCdMul; st.dodgeCd = st.dodgeCdMax;
    st.dodgeYaw = y;
    player.clearImpulses?.();
    player.faceYaw(y, Infinity);
    player.addImpulse(Math.sin(y) * 12.5, Math.cos(y) * 12.5, 0.44);
    player.locked = true; player.moveScale = 1;
    st.dirX = Math.sin(y); st.dirZ = Math.cos(y);
    play('Dodge', { fade: 0.08 });
    // i-frames read through the jade afterimage wisps and the jade ground ring (update); no body tint
    game.trail.break();
    game.audio?.play('dodge');
  }

  function perfectDodge() {
    st.perfectUsed = true; st.perfectT = COUNTER_WIN; st.perfects++;
    const p = player.position;
    game.fx.flare(p.x, p.y + 1.1, p.z, 0.9, 0.5, 2.4, 1.7);
    // jade afterimage left where the blow fell: a ghost column of soft wisps
    for (let k = 0; k < 9; k++) game.fx.particles.spawn(p.x + (game.rng() - 0.5) * 0.25, p.y + 0.15 + k * 0.19, p.z + (game.rng() - 0.5) * 0.25, 0, 0.1, 0, 0.55, 0.42 - Math.abs(k - 4) * 0.03, 0.12, 0.7, 0.48, 0.7, 0, 0, 1.5, -0.4);
    game.fx.burst(p.x, p.y + 1.0, p.z, 26, 0.5, 2.6, 1.8, 5.5, 1.6);
    game.slow?.(0.3, 0.5);
    game.ui?.flash(0.18, 5, '#bfffe6');
    game.ui?.callout?.('간파', 'Perfect dodge', 'jade');
    game.events.emit('player:perfectDodge', {});
    game.audio?.play('perfect');
  }

  function crit() { return game.rng() < game.stats.crit; }

  // slash-shaped spark: a short streak of hot sparks along the blade's sweep at the contact point
  function slashSpark(x, y, z, heavy) {
    const p = player.position, a = Math.atan2(x - p.x, z - p.z);
    const arc = st.atk >= 0 ? ARC[st.atk] : ARC[0];
    const sg = arc.p1 >= arc.p0 ? 1 : -1;
    let tx = sg * Math.cos(a), tz = -sg * Math.sin(a), ty = -sg * arc.tilt * 0.8;
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const n = heavy ? 14 : 10, L = heavy ? 1.2 : 0.9;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1) - 0.5, w = 1 - Math.abs(u) * 1.6;
      const sp = 4 + 4 * w;
      game.fx.particles.spawn(x + tx * u * L, y + ty * u * L, z + tz * u * L, tx * sp, ty * sp + 0.4, tz * sp, 0.1 + 0.06 * w, 0.07 + 0.07 * w, 3.0, 2.6, 1.9, 1, 0, 0, 6, -0.5);
    }
  }
  function hitFx(x, y, z, heavy, critHit) {
    slashSpark(x, y, z, heavy);
    // impact flare + saturated gold/ember sparks (sized to read against the bright barley)
    game.fx.flare(x, y, z, heavy ? 0.6 : 0.4, 2.4, 1.3, 0.35);
    game.fx.burst(x, y, z, heavy ? 20 : 13, 3.4, 1.7, 0.35, heavy ? 7 : 5.5, 2.0);
    game.fx.burst(x, y, z, heavy ? 10 : 6, 3.0, 0.38, 0.06, 3.5, 2.4);
    if (critHit) { game.fx.flare(x, y + 0.1, z, 0.8, 2.8, 2.0, 0.8); game.fx.burst(x, y, z, 14, 3.6, 3.0, 1.6, 8, 1.8); }
  }

  // black-gold spray out of the wound along the blade's travel: gold embers that fall and
  // cool, with flakes of black ash torn off the shade
  function emberSpray(x, y, z, dx, dz, heavy) {
    const fx = game.fx.particles, R = game.rng, L = Math.hypot(dx, dz) || 1;
    dx /= L; dz /= L;
    const n = heavy ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const s = 2.2 + R() * 2.6, sx = (R() - 0.5) * 1.6, up = 0.6 + R() * 1.6;
      fx.spawn(x, y, z, (dx + sx * dz) * s, up, (dz - sx * dx) * s, 0.35 + R() * 0.35, 0.05 + R() * 0.05, 1.9, 1.05, 0.25, 1, 0, 7, 1.5, -0.8);
    }
    for (let i = 0; i < n - 2; i++) {
      const s = 1.2 + R() * 2.0, sx = (R() - 0.5) * 1.8;
      fx.spawn(x, y, z, (dx + sx * dz) * s, 0.4 + R() * 1.2, (dz - sx * dx) * s, 0.6 + R() * 0.5, 0.07 + R() * 0.06, 0.02, 0.015, 0.012, 0.9, 2, 2.5, 1.8, 0.2);
    }
  }

  function landHit(A, stage, x, y, z) {
    if (!st.hitAny) {
      st.hitAny = true;
      st.hitstop = A.stop;
      game.events.emit('hitstop', { seconds: A.stop });
      game.events.emit('cam:shake', { amount: A.shake });
      game.audio?.play(stage >= 2 ? 'hitHeavy' : 'hit');
      if (A.fin && st.finPower) finisherImpact();
      if (stage === 2 && !A.fin) st.comboFinT = 0.2 + Math.max(0, ATK[2].dur - st.atkT) / Math.max(0.2, game.stats.atkSpeed) + 0.45;
    }
    if (game.stats.lifesteal > 0) game.heal(game.stats.lifesteal);
  }

  function hitEnemy(e, A, stage, mulExtra = 1) {
    const c = crit();
    let dmg = BASE_DMG * A.mul * game.stats.dmgMul * (c ? 1.8 : 1) * mulExtra;
    // finisher executes staggered / weakened wraiths outright
    if (A.fin && !st.finPower) dmg *= 0.5;
    else if (A.fin && (e.hp <= e.maxHp * EXEC_HP || e.state === 'stagger')) dmg = Math.max(dmg, e.hp + 1);
    // knockback follows the blade: half pushed away, half carried along the sweep
    const pp = player.position, ha = Math.atan2(e.x - pp.x, e.z - pp.z);
    const arc = st.atk >= 0 ? ARC[st.atk] : ARC[0], sg = A.fin ? 0 : (arc.p1 >= arc.p0 ? 1 : -1);
    const kdx = Math.sin(ha) + sg * Math.cos(ha) * 0.8, kdz = Math.cos(ha) - sg * Math.sin(ha) * 0.8;
    if (!game.enemies.damage(e, dmg, pp.x, pp.z, A.knock, stage >= 2, false, kdx, kdz)) return false;
    if (A.fin) { st.finLanded = true; if (e.hp <= 0) game.events.emit('player:execute', { enemy: e }); }
    const hx = lerp(pp.x, e.x, 0.72), hz = lerp(pp.z, e.z, 0.72), hy = e.y + 1.35 * (e.scale || 1);
    hitFx(hx, hy, hz, stage >= 2, c);
    emberSpray(hx, hy, hz, kdx, kdz, stage >= 2);
    // the number pops out of the point of impact and rides with the struck wraith
    game.ui?.damageNumber(hx, hy + 0.12, hz, dmg, c || !!A.fin, false, e, stage >= 2);
    landHit(A, stage, hx, hy, hz);
    return true;
  }

  const hitPt = new THREE.Vector3();
  function hitBoss(boss, A, stage, cx, cy, cz, mulExtra = 1, from = null) {
    const c = crit();
    let dmg = BASE_DMG * A.mul * game.stats.dmgMul * (c ? 1.8 : 1) * mulExtra;
    if (A.fin && !st.finPower) dmg *= 0.5;
    else if (A.fin && boss.state === 'stagger') dmg *= 1.5; // the boss's stagger window rewards the finisher
    let landed = false;
    // the boss scales damage by where it lands (chest weak point): pass the contact point
    try { landed = boss.takeDamage(dmg, from || hitPt.set(cx, cy, cz)); } catch {}
    if (!landed) return false;
    if (A.fin) st.finLanded = true;
    hitFx(cx, cy, cz, true, c);
    game.ui?.damageNumber(cx, cy + 0.3, cz, dmg, c || !!A.fin, false, null, stage >= 2);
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
      if (useSocket) ok = socketTouches(e.x, e.y + 0.35, e.y + 1.95, e.z, e.radius + 0.12) || (window === 'mid' && arcTouches(A, e.x, e.z, e.radius, A.fin ? 1 : 0.85));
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
    if (st.dodgeT >= 0 && st.dodgeT < 0.4) {
      // rolled through it: early in the roll it is a perfect dodge (slow-mo + counter finisher window)
      if (st.dodgeT <= PERFECT_WIN && !st.perfectUsed) perfectDodge();
      else if (!st._dodgeFx) { st._dodgeFx = true; const p = player.position; game.fx.burst(p.x, p.y + 1, p.z, 8, 0.5, 2.2, 1.6, 2.5); }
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
    flash(0xff2a1a, 0.12);
    game.fx.burst(p.x, p.y + 1.1, p.z, 10, 2.4, 0.25, 0.12, 3.5);
    if (st.hp <= 0) { st.hp = 0; die(); return true; }
    st.iframes = 0.75;
    st.stagger = 0.3; st.atk = -1; st.recoil = 1;
    player.locked = true; player.moveScale = 1;
    player.addImpulse((dx / d) * 6, (dz / d) * 6, 0.22);
    st.hitstop = Math.max(st.hitstop, 0.045);
    play('Hit', { fade: 0.06 });
    game.trail.break();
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
      target = sampleKF(KF[Math.min(st.atk, 2)], clamp(st.atkT / A.dur, 0, 1));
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
      if (st.atk >= 0 && fb.sword) { const A = ATK[st.atk]; rx += 0.12 * Math.sin(clamp(st.atkT / A.dur, 0, 1) * Math.PI) * (st.atk >= 2 ? 1.6 : 1); }
      r.scale.setScalar(1);
    }
    r.rotation.x = rx;
    r.position.y += lift;
  }

  // ------------- finisher
  function finisherSlash() {
    const p = player.position;
    st.finFxT = 0; st.finYaw = Math.atan2(st.dirX, st.dirZ);
    st.finX = p.x + st.dirX * 1.3; st.finZ = p.z + st.dirZ * 1.3; st.finY = p.y;
    st.fins++;
    if (!st.finPower) { // heavy strike: a smaller flare, no slow-mo / callout
      game.fx.flare(st.finX, p.y + 1.0, st.finZ, 0.7, 2.4, 1.6, 0.6);
      game.fx.burst(st.finX, p.y + 0.9, st.finZ, 14, 2.8, 1.8, 0.5, 6, 1.6);
      game.audio?.play('hitHeavy');
      return;
    }
    game.fx.flare(st.finX, p.y + 1.15, st.finZ, 1.9, 2.6, 2.1, 1.2);
    game.fx.burst(st.finX, p.y + 1.0, st.finZ, 34, 2.8, 2.0, 0.7, 9, 2.2);
    // shock ring of sparks above the barley
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * 6.2832, c = Math.cos(a), s2 = Math.sin(a);
      game.fx.particles.spawn(p.x + c * 0.6, p.y + 0.95, p.z + s2 * 0.6, c * 8.5, 0.4, s2 * 8.5, 0.42, 0.2, 2.8, 1.7, 0.45, 1, 0, 0, 3.2, -0.3);
    }
    game.fx.burst(st.finX, p.y + 0.4, st.finZ, 16, 0.6, 2.4, 1.7, 5, 1.8);
    game.ui?.flash(0.32, 4.5, '#ffe7b8');
    game.ui?.callout?.('처단', st.usedFin === 'boss' ? 'Stagger break' : st.usedFin === 'counter' ? 'Counter' : st.usedFin === 'execute' ? 'Execution' : 'Finisher', '');
    game.audio?.play('finisher');
  }
  function finisherImpact() {
    game.slow?.(0.3, 0.15 + ATK[3].stop);
    game.camPunch?.(1, 0.38);
  }
  function updateFinisherFx(dt) {
    if (st.finFxT < 0) return;
    st.finFxT += dt;
    const t = st.finFxT, life = 0.42;
    if (t > life) { st.finFxT = -1; return; }
    const k = t / life;
    if (!st.finPower) return;
    const gy = game.heightAt(st.finX, st.finZ);
    // a flat crescent shock wave running forward + an expanding gold ring on the ground
    const fx = st.finX + Math.sin(st.finYaw) * k * 2.6, fz = st.finZ + Math.cos(st.finYaw) * k * 2.6;
    game.fx.crescents.add(fx, Math.max(gy + 1.0, st.finY + 1.0), fz, st.finYaw, 1.7 + k * 2.2, 1 - smooth(0.45, 1, k), 0.04);
    game.fx.decals.add(st.finX, gy + 0.07, st.finZ, 0.6 + easeOut(k) * 4.2, 1, 2.6, 1.7, 0.6, (1 - k) * 1.4, 0, 0.06);
  }
  function computeFinisher() {
    st.finKind = null; st.finTarget = null;
    if (st.dead || st.stagger > 0 || st.atk === 3) return;
    const p = player.position, want = player.yaw;
    const boss = game.bossActive();
    if (boss && boss.state === 'stagger') {
      for (const h of boss.hurtSpheres()) {
        const d = Math.hypot(h.center.x - p.x, h.center.z - p.z) - h.r;
        if (d < 5.5) { st.finKind = 'boss'; st.finTarget = { boss: true, x: h.center.x, z: h.center.z }; return; }
      }
    }
    let best = null, bd = 1e9;
    for (const e of game.enemies.list) {
      if (!e.alive || e.state !== 'stagger' || (e.staggerDur || 0) < 0.5 || e.hp > e.maxHp * EXEC_HP) continue; // heavy stagger only
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > 3.4 || Math.abs(wrap(Math.atan2(dx, dz) - want)) > 2.0) continue;
      if (d < bd) { bd = d; best = e; }
    }
    if (best) { st.finKind = 'execute'; st.finTarget = { boss: false, e: best }; return; }
    if (st.perfectT > 0) { st.finKind = 'counter'; return; }
    if (st.comboFinT > 0) st.finKind = 'combo';
  }

  // can a finisher start right now (idle, after an attack's cancel point, or out of a roll's recovery)?
  function canFinisher() {
    if (st.dead || st.stagger > 0 || st.hitstop > 0) return false;
    if (st.dodgeT >= 0 && !(st.dodgeT > 0.36 || (st.dodgeT > 0.22 && st.finKind === 'counter'))) return false;
    if (st.atk === 3) return false;
    return st.atk < 0 || st.atkT >= ATK[st.atk].cancel;
  }
  // contract entry point (docs/CONTRACTS.md "Finisher"): attempt a finisher now
  function finisher() {
    if (game.state !== 'playing' && game.state !== 'boss') return false;
    computeFinisher();
    if (!canFinisher()) return false;
    startAttack(3);
    return true;
  }

  // ------------- slash ribbon: a crescent on the attack plane at chest height
  function ribbonPoint(arc, u) {
    const p = player.position;
    const phi = lerp(arc.p0, arc.p1, u), a = player.yaw + phi;
    const sx = Math.sin(a), sz = Math.cos(a), lat = -Math.sin(phi); // + = knight's right
    const yIn = clamp(arc.hc + lat * arc.rin * arc.tilt, RIB_LOW, RIB_TOP), yOut = clamp(arc.hc + lat * arc.rout * arc.tilt, RIB_LOW, RIB_TOP);
    trB.set(p.x + sx * arc.rin, p.y + yIn, p.z + sz * arc.rin);
    trT.set(p.x + sx * arc.rout, p.y + yOut, p.z + sz * arc.rout);
    game.trail.push(trB, trT);
  }
  function updateRibbon(A, prevT) {
    const s0 = A.hit - 0.09, s1 = A.hit + 0.08;
    if (st.atkT < s0 || prevT > s1) return;
    const arc = ARC[st.atk];
    const u0 = clamp((prevT - s0) / (s1 - s0), 0, 1), u1 = clamp((st.atkT - s0) / (s1 - s0), 0, 1);
    // sub-samples keep the arc round at low frame rates
    const n = clamp(Math.ceil((u1 - u0) * 10), 1, 4);
    for (let k = 1; k <= n; k++) ribbonPoint(arc, smooth(0, 1, lerp(u0, u1, k / n)));
  }

  // ------------- per-frame
  function update(dt, rawDt) {
    const stats = game.stats;
    if (input.pressed.has('attack')) st.bufA = 0.42;
    if (input.pressed.has('dodge')) st.bufD = 0.3;
    if (input.pressed.has('finisher')) st.bufF = 0.42;
    // held attack (charge) = finisher input on desktop / gamepad
    if (input.attack) { st.holdA += rawDt; if (st.holdA >= 0.38 && !st.holdUsed) { st.holdUsed = true; st.bufF = 0.42; } }
    else { st.holdA = 0; st.holdUsed = false; }
    updateFinisherFx(st.hitstop > 0 ? 0 : dt);
    // hit-stop freezes the knight and his sword (real time)
    if (st.hitstop > 0) {
      st.hitstop -= rawDt;
      player.timeScale = 0;
      updateSword(0);
      rootFallback(0);
      return true;
    }
    player.timeScale = 1;
    st.bufA = Math.max(0, st.bufA - dt); st.bufD = Math.max(0, st.bufD - dt); st.bufF = Math.max(0, (st.bufF || 0) - dt);
    st.iframes = Math.max(0, st.iframes - dt);
    st.dodgeCd = Math.max(0, st.dodgeCd - dt);
    st.wardT = Math.max(0, st.wardT - dt);
    st.perfectT = Math.max(0, st.perfectT - dt);
    st.comboFinT = Math.max(0, st.comboFinT - dt);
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
    // dodge cancels everything but the active frames (and the finisher's)
    const canDodge = st.dodgeT < 0 && st.dodgeCd <= 0 && st.stagger <= 0 && (!A || (!A.fin && (st.atkT > A.a1 + 0.02 || st.atkT < A.a0 - 0.04)) || (A.fin && st.atkT > A.a1 + 0.1));
    if (st.bufD > 0 && canDodge) startDodge();
    if (st.dodgeT >= 0) {
      st.dodgeT += dt;
      const p = player.position;
      if (st.dodgeT < 0.35 && game.rng() < dt * 30) game.fx.particles.spawn(p.x + (game.rng() - 0.5) * 0.5, p.y + 0.1, p.z + (game.rng() - 0.5) * 0.5, (game.rng() - 0.5) * 0.6, 0.4 + game.rng() * 0.4, (game.rng() - 0.5) * 0.6, 0.6, 0.22, 0.12, 0.1, 0.07, 0.22, 1, 0, 1.5, 1.0);
      // perfect dodge also when the roll starts into a blow that is about to land (not only on contact)
      if (!st.perfectUsed && st.dodgeT <= PERFECT_WIN) {
        for (const e of game.enemies.list) {
          if (!e.alive || e.variant === 2) continue;
          const late = (e.state === 'windup' && e.t > e.def.windup - 0.22) || (e.state === 'strike' && e.t < 0.18);
          if (!late) continue;
          const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
          if (d < (e.variant === 1 ? 3.6 : 2.5) && Math.abs(wrap(Math.atan2(dx, dz) - e.yaw)) < 1.0) { perfectDodge(); break; }
        }
      }
      // i-frame afterimage: jade wisps left along the body while the roll is invulnerable
      if (st.dodgeT < 0.4) {
        const fade = 1 - st.dodgeT / 0.4;
        for (let k = 0; k < 3; k++) {
          const h = 0.35 + k * 0.42 + game.rng() * 0.15;
          game.fx.particles.spawn(p.x + (game.rng() - 0.5) * 0.3, p.y + h, p.z + (game.rng() - 0.5) * 0.3, -st.dirX * 0.6, 0.15, -st.dirZ * 0.6, 0.26, 0.34 + 0.1 * k, 0.2 * fade, 0.95 * fade, 0.62 * fade, 0.8, 0, 0, 2.5, -0.6);
        }
        game.fx.decals.add(p.x, game.heightAt(p.x, p.z) + 0.06, p.z, 0.75 + 0.3 * (1 - fade), 1, 0.3, 1.7, 1.15, fade * 0.9, 0, 0.09);
      }
      if (stats.shadowCut > 0 && st.dodgeT > 0.05 && st.dodgeT < 0.4) {
        for (const e of game.enemies.list) {
          if (!e.alive || e.state === 'dying' || e.cutHit === st.dodgeId) continue;
          const dx = e.x - p.x, dz = e.z - p.z;
          if (dx * dx + dz * dz < 1.6 * 1.6) { e.cutHit = st.dodgeId; hitEnemy(e, ATK[0], 0, 0.8 + 0.5 * (stats.shadowCut - 1)); }
        }
      }
      if (st.dodgeT > 0.5) { st.dodgeT = -1; st._dodgeFx = false; if (st.stagger <= 0) player.locked = false; }
    }

    computeFinisher();

    // attacks
    if (st.atk < 0) st.comboGap += dt;
    // attacks: from idle, chained at the cancel point, or out of the roll's recovery (roll attack)
    const rollOut = st.dodgeT > 0.36 || (st.dodgeT > 0.22 && st.finKind === 'counter');
    if (st.bufF > 0 && canFinisher()) { st.bufF = 0; startAttack(3); }
    if (st.bufA > 0 && (st.dodgeT < 0 || rollOut) && st.stagger <= 0) {
      const fin = !!st.finKind;
      if (st.atk < 0) startAttack(fin ? 3 : st.comboGap < 0.32 && st.nextStage < 3 ? st.nextStage : 0);
      else if (st.atk < 3 && st.atkT >= ATK[st.atk].cancel) {
        if (fin) startAttack(3);
        else if (st.atk < 2) startAttack(st.atk + 1);
      }
    }
    if (st.atk >= 0) {
      const Acur = ATK[st.atk];
      const prevT = st.atkT;
      st.atkT += dt * stats.atkSpeed * Acur.rate;
      // the lunge lands just before the blade connects
      if (!st.stepDone && st.atkT >= Acur.hit - 0.13 * Acur.rate - 0.02) { st.stepDone = true; player.addImpulse(st.dirX * st.stepV, st.dirZ * st.stepV, STEP_T); }
      if (prevT < Acur.a0 && st.atkT >= Acur.a0) {
        game.audio?.play(st.atk >= 2 ? 'swishHeavy' : 'swish');
        if (st.atk === 2 && stats.wave > 0 && !st.waveFired) { st.waveFired = true; fireWave(); }
      }
      if (Acur.fin && prevT < Acur.hit && st.atkT >= Acur.hit) finisherSlash();
      const pre = fb.sword ? 0 : 0.04, post = fb.sword ? 0 : 0.06;
      if (st.atkT >= Acur.a0 - pre && st.atkT <= Acur.a1 + post) {
        const mid = prevT < (Acur.a0 + Acur.a1) / 2 && st.atkT >= (Acur.a0 + Acur.a1) / 2 ? 'mid' : '';
        swingTests(Acur, st.atk, mid);
      }
      if (st.atk >= 0) updateRibbon(Acur, prevT);
      if (st.atk >= 0 && st.atkT >= Acur.dur) {
        st.nextStage = Acur.fin ? 0 : (st.atk + 1) % 3; st.atk = -1; st.comboGap = 0; player.moveScale = 1;
      } else if (st.atk >= 0) player.moveScale = st.atkT > Acur.a1 ? 0.35 : 0.08;
    }

    updateSword(dt);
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
          if (dx * dx + dz * dz < R * R && game.enemies.damage(e, dmg, p.x, p.z, 0, false, true)) { game.fx.burst(e.x, e.y + 0.9, e.z, 4, 2.6, 0.7, 0.15, 2); game.ui?.damageNumber(e.x, e.y + 1.2, e.z, dmg, false, true, e); }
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
    Object.assign(st, { hp: game.stats.maxHp, iframes: 0, dodgeT: -1, dodgeCd: 0, atk: -1, atkT: 0, nextStage: 0, comboGap: 9, bufA: 0, bufD: 0, stagger: 0, dead: false, deathT: 0, hitstop: 0, wardT: 0, auraT: 0, undyingUsed: false, recoil: 0, _dodgeFx: false,
      stepDone: true, holdA: 0, holdUsed: false, bufF: 0, finPower: false, perfectT: 0, perfectUsed: false, comboFinT: 0, finKind: null, finTarget: null, finFxT: -1, fins: 0, perfects: 0 });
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
    st, update, hurt, reset, ATK, finisher,
    get finisherReady() { return !!st.finKind; },
    get finisherKind() { return st.finKind; },
    finisherClip: ATK[3].clip, clipTimings: clipCombo,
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
