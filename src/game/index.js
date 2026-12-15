// Game layer (phase 2): title -> playing <-> upgrade -> boss -> victory | defeat -> retry.
// createGame(ctx, { world, player, character, input, cam }) -> { update(dt), selfTest(), ... }
// Deterministic: all randomness from a seeded per-run RNG, all timing from dt.
import { makeRng } from '../core/rng.js';
import { createParticles, createTrail, createDecals, createCrescents } from './fx.js';
import { createEnemies } from './enemies.js';
import { createShards } from './shards.js';
import { createLanterns, THRESHOLDS } from './lanterns.js';
import { createCombat } from './combat.js';
import { BLESSINGS, baseStats, rollChoices } from './blessings.js';
import { createAudio } from './audio.js';
import { createFallbackBoss } from './fallbackBoss.js';
import { createUI } from '../ui/index.js';
import { runSelfTest } from './selfTest.js';
import { clamp, lerp, smooth, easeInOut } from './util.js';

export const LOCO_SHOTS = new Set(['hero_front', 'hero_back', 'walk', 'run', 'stop', 'turn', 'orbit', 'establish']);
const bossModules = import.meta.glob('./boss/index.js');

export async function createGame(ctx, deps) {
  const { THREE, scene, events } = ctx;
  const { world, player, character, input, cam } = deps;
  const shot = ctx.params.get('shot');
  const explore = !!shot && LOCO_SHOTS.has(shot);
  const q = ctx.quality || { tier: 'high', isMobile: false };
  const cap = q.isMobile || q.tier === 'low' ? 7 : q.tier === 'med' ? 9 : 12;
  const heightAt = (x, z) => (world.heightAt ? world.heightAt(x, z) : 0);

  const group = new THREE.Group(); group.name = 'game';
  scene.add(group);
  // start fetching the boss (a large glTF) while the rest of the game layer is built
  const realBossP = loadRealBoss();

  const game = {
    ctx, world, player, character, input, cam, events, group, heightAt,
    state: 'init', visible: !explore, explore, cap,
    rng: makeRng(1), seed: Number(ctx.params.get('seed')) || 20261214,
    stats: baseStats(), stacks: {}, run: null, timeScale: 1, slowT: 0,
    directorOn: true, bossStarted: false, bossFightOn: false, boss: null,
    pendingLevels: 0, resumeState: 'playing', _blessings: BLESSINGS,
  };
  game.run = freshRun();
  function freshRun() { return { time: 0, kills: 0, shardsTotal: 0, xp: 0, level: 1, blessings: [] }; }
  game.xpNeed = () => 6 + (game.run.level - 1) * 5;

  // ---------------- systems
  const particles = createParticles(ctx, q.isMobile || q.tier === 'low' ? 420 : 700);
  const decals = createDecals(ctx, 48);
  const crescents = createCrescents(ctx, 8);
  const trail = createTrail(ctx);
  game.fx = {
    particles, decals, crescents,
    // radial spark burst (additive)
    burst(x, y, z, n, r, g, b, speed = 4, size = 1) {
      for (let i = 0; i < n; i++) {
        const a = game.rng() * 6.283, e = (game.rng() - 0.3) * 1.6, s = speed * (0.4 + game.rng() * 0.8);
        particles.spawn(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 1, Math.sin(a) * Math.cos(e) * s, 0.25 + game.rng() * 0.3, (0.07 + game.rng() * 0.07) * size, r, g, b, 1, 0, 9, 3.5, -0.6);
      }
    },
    // short-lived bright impact flare (one big additive glow + a hot core)
    flare(x, y, z, size, r, g, b) {
      particles.spawn(x, y, z, 0, 0, 0, 0.11, size, r, g, b, 0.8, 0, 0, 0, 1.2);
      particles.spawn(x, y, z, 0, 0, 0, 0.07, size * 0.35, r * 1.3, g * 1.5, b * 1.9, 1, 0, 0, 0, 0.5);
    },
  };
  game.trail = trail;
  // short slow-motion (scale of sim time, real seconds); never shortens a stronger slow already running
  game.slow = (scale, seconds) => {
    if (game.slowT > 0 && game.timeScale <= scale && game.slowT >= seconds) return;
    game.timeScale = Math.min(scale, game.slowT > 0 ? game.timeScale : 1); game.slowT = Math.max(game.slowT, seconds);
  };
  // camera punch-in for the finisher: setFraming when the camera has it (and the boss framing is
  // not active), else a brief offset on the live tuning (applied each frame, removed the next)
  const punch = { t: 0, dur: 0, amt: 0, applied: null, framing: false };
  game.camPunch = (amt = 1, dur = 0.35) => {
    punch.t = dur; punch.dur = dur; punch.amt = amt;
    if (cam && typeof cam.setFraming === 'function') {
      if (bossCam.on) return;
      try { cam.setFraming({ dist: 3.0, lift: 0, fov: 45, lookHeight: 1.3 }, 0.06); punch.framing = true; } catch {}
    }
  };
  function unapplyPunch() {
    const T = cam && cam.tuning;
    if (punch.applied && T) for (const k in punch.applied) T[k] -= punch.applied[k];
    punch.applied = null;
  }
  function applyPunch(dt) {
    if (punch.t <= 0) return;
    punch.t -= dt;
    if (punch.framing) {
      if (punch.t <= 0) { punch.framing = false; try { if (!bossCam.on) cam.setFraming(null, 0.45); } catch {} }
      return;
    }
    const T = cam && cam.tuning; if (!T) return;
    const w = clamp(punch.t / punch.dur, 0, 1) * punch.amt;
    punch.applied = { fovWalk: -10 * w, fovRun: -10 * w, distWalk: -0.9 * w, distRun: -1.1 * w };
    for (const k in punch.applied) T[k] += punch.applied[k];
  }
  game.enemies = createEnemies(game, cap);
  game.shards = createShards(game);
  game.lanterns = createLanterns(game);
  game.audio = createAudio(ctx);
  game.combat = createCombat(game);
  group.add(game.enemies.mesh, game.enemies.trailMesh, game.shards.mesh, decals.mesh, crescents.mesh, trail.mesh, particles.points, game.lanterns.group);
  game.ui = createUI(game);
  game.boss = await realBossP;
  if (!game.boss) { game.boss = await createFallbackBoss(ctx, { world, player, events, game }); game.boss.isFallback = true; }
  if (game.boss.root && !game.boss.root.parent) scene.add(game.boss.root);

  async function loadRealBoss() {
    const loader = bossModules['./boss/index.js'];
    if (!loader) return null;
    try {
      const m = await loader();
      const b = typeof m.createBoss === 'function' ? await m.createBoss(ctx, { world, player, events }) : null;
      if (!b) return null;
      for (const k of ['update', 'spawn', 'takeDamage', 'hurtSpheres', 'hazards', 'reset']) if (typeof b[k] !== 'function') throw new Error(`boss missing ${k}()`);
      return b;
    } catch (e) { console.warn('[game] boss module unusable, using placeholder boss', e); return null; }
  }

  game.bossActive = () => (game.bossFightOn && game.boss && game.boss.alive ? game.boss : null);
  game.bossActiveOrDying = () => (game.bossStarted && game.boss ? game.boss : null);
  game.markerTarget = () => {
    if (game.state === 'boss') return game.bossFightOn ? null : world.arena?.center || null;
    if (game.state !== 'playing') return null;
    const l = game.lanterns.nextTarget();
    return l && game.lanterns.available() ? l.pos : null;
  };

  // ---------------- events
  events.on('cam:shake', (d) => { try { cam.shake?.(Math.min(1, (d && d.amount) || 0.3)); } catch {} });
  events.on('boss:died', () => onBossDissolved());
  events.on('boss:phase', () => { game.ui.flash(0.45, 2.2, '#ffd9b0'); game.ui.toast('수호자가 분노한다', 'The Guardian rages', 2.2, true); });

  function setState(s) {
    if (game.state === s) return;
    game.state = s;
    game.ui.setState(s);
    events.emit('game:state', { state: s });
  }
  game.setState = setState;

  // ---------------- run lifecycle
  game.resetRun = (seed) => {
    game.seed = seed != null ? seed : (Math.imul(game.seed ^ 0x9e3779b9, 2654435761) >>> 0) || 1;
    game.rng = makeRng(game.seed);
    game.stats = baseStats(); game.stacks = {}; game.run = freshRun();
    game.pendingLevels = 0; game.timeScale = 1; game.slowT = 0; game.breakT = -1;
    game.bossStarted = false; game.bossFightOn = false; game.bossLanded = false; game._afters.length = 0;
    game.bossDissolved = false; game.resultsShown = false; game.victoryT = 0; bossCam.w = 0;
    game.enemies.clear(); game.shards.clear(); particles.clear(); trail.clear();
    game.lanterns.reset();
    try { game.boss.reset(); } catch (e) { console.warn('[game] boss.reset failed', e); }
    game.combat.reset();
    const sp = world.spawn || new THREE.Vector3();
    player.teleport(sp, world.spawnYaw || 0);
    game.lanterns.seedShards();
    director.reset();
    titleCam.active = false; blend.t = -1;
    cam.setOverride(null);
    cam.setOrbit(player.yaw + Math.PI, 0.18, true);
  };

  game._afters = [];
  const after = (sec, fn) => game._afters.push({ t: sec, fn });

  game.startRun = ({ title = false, seed } = {}) => {
    game.resetRun(seed);
    if (title) { showTitle(); return; }
    setState('playing');
  };

  game.setVisible = (v) => {
    game.visible = v;
    group.visible = v;
    game.ui.setVisible(v);
    if (game.combat.blade) game.combat.blade.visible = v;
    game.lanterns.enableColliders(v);
    game.ui.setState(game.state);
  };

  // ---------------- title
  const titleCam = { active: false, t: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const blend = { t: -1, from: new THREE.Vector3(), fromLook: new THREE.Vector3(), pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const sunDir = new THREE.Vector3();
  function computeTitleCam(t) {
    const sp = player.position;
    const sun = world.sunScreenTarget || new THREE.Vector3(-300, 200, -500);
    sunDir.set(sun.x - sp.x, 0, sun.z - sp.z).normalize();
    const side = new THREE.Vector3(-sunDir.z, 0, sunDir.x);
    const a = Math.sin(t * 0.06) * 0.9;
    titleCam.pos.copy(sp).addScaledVector(sunDir, -6.2).addScaledVector(side, 2.4 + a * 2.2);
    titleCam.pos.y = heightAt(titleCam.pos.x, titleCam.pos.z) + 1.9 + Math.sin(t * 0.09) * 0.25;
    // Aim so the sky's black sun lands in the empty slot above the logo (.rk-sunmark), centred.
    const S = world.sunDirection || tmpS.set(sun.x - sp.x, sun.y - sp.y, sun.z - sp.z).normalize();
    let yT = 0.6;
    const slot = typeof document !== 'undefined' && document.querySelector('.rk-sunmark');
    if (slot) { const r = slot.getBoundingClientRect(); if (r.height > 0) yT = 1 - 2 * ((r.top + r.height / 2) / innerHeight); }
    const half = THREE.MathUtils.degToRad((ctx.camera.fov || 50) / 2);
    const elS = Math.asin(clamp(S.y, -1, 1)), az = Math.atan2(S.x, S.z);
    const el = elS - Math.atan(yT * Math.tan(half));
    titleCam.look.set(titleCam.pos.x + Math.sin(az) * Math.cos(el) * 20, titleCam.pos.y + Math.sin(el) * 20, titleCam.pos.z + Math.cos(az) * Math.cos(el) * 20);
  }
  const tmpS = new THREE.Vector3();
  function showTitle() {
    setState('title');
    player.locked = true;
    titleCam.active = true; titleCam.t = 0;
    const sp = player.position;
    const sun = world.sunScreenTarget || new THREE.Vector3(-300, 200, -500);
    player.faceYaw(Math.atan2(sun.x - sp.x, sun.z - sp.z), Infinity);
    computeTitleCam(0);
    cam.setOverride(titleCam.pos, titleCam.look);
    game.ui.showTitle(() => beginFromTitle());
  }
  function beginFromTitle() {
    if (game.state !== 'title') return;
    game.audio.play('select');
    blend.t = 0; blend.from.copy(titleCam.pos); blend.fromLook.copy(titleCam.look);
    titleCam.active = false;
    player.locked = false;
    cam.setOrbit(player.yaw + Math.PI, 0.18, true);
    setState('playing');
    game.ui.toast('그림자가 깨어난다', 'The shadows stir', 2.6);
  }
  game.showTitle = showTitle;
  game.beginFromTitle = beginFromTitle;

  // ---------------- director (escalating waves)
  const director = {
    timer: 3, calm: 0, queue: [],
    reset() { this.timer = 3.0; this.calm = 0; this.queue.length = 0; },
    spawnPoint(minR, maxR) {
      const p = player.position;
      const cols = world.colliders || [], b = world.bounds, A = world.arena;
      const camYaw = cam.yaw + Math.PI;
      for (let i = 0; i < 16; i++) {
        const a = game.rng() < 0.6 ? camYaw + (game.rng() - 0.5) * 2.4 : game.rng() * Math.PI * 2;
        const r = minR + game.rng() * (maxR - minR);
        const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        if (b && (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2)) continue;
        let bad = false;
        for (const c of cols) { if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 1.2) ** 2) { bad = true; break; } }
        if (!bad && A && game.lanterns.litCount() < 3 && Math.hypot(x - A.center.x, z - A.center.z) < A.radius * 0.6) bad = true;
        if (!bad) return [x, z];
      }
      return null;
    },
    update(dt) {
      if (!game.directorOn || game.state !== 'playing' || !game.visible) return;
      const lit = game.lanterns.litCount(), t = game.run.time;
      const E = game.enemies;
      let alive = 0, archers = 0;
      for (const e of E.list) if (e.alive && e.state !== 'dying') { alive++; if (e.variant === 2) archers++; }
      const target = Math.min(cap, 3 + Math.floor(t / 75) + Math.round(lit * 1.5) + (game.lanterns.channeling ? 1 : 0));
      this.calm -= dt; this.timer -= dt;
      if (this.queue.length) {
        const s = this.queue[0];
        s.t -= dt;
        if (s.t <= 0) { this.queue.shift(); if (alive < cap) { const pt = this.spawnPoint(7, 14); if (pt) E.spawn(s.v, pt[0], pt[1], s.d); } }
        return;
      }
      if (this.calm > 0 || this.timer > 0 || alive >= target) return;
      const n = Math.min(target - alive, 4, 1 + Math.floor(game.rng() * (lit + 2)));
      const d = 1 + lit * 0.18 + Math.min(0.45, t / 900);
      for (let i = 0; i < n; i++) {
        let v = 0;
        const r = game.rng();
        if ((lit >= 2 || t > 330) && r < 0.18 && archers < 3) { v = 2; archers++; }
        else if ((lit >= 1 || t > 180) && r < 0.4) v = 1;
        this.queue.push({ v, d, t: i === 0 ? 0 : 0.35 + game.rng() * 0.3 });
      }
      this.timer = Math.max(1.6, 3.4 + game.rng() * 2.8 - lit * 0.5);
    },
  };
  game.director = director;

  // ---------------- gameplay hooks
  game.heal = (n) => { const st = game.combat.st; if (st.dead) return; st.hp = Math.min(game.stats.maxHp, st.hp + n); };
  game.hurtPlayer = (amount, fx, fz) => {
    if (game.state !== 'playing' && game.state !== 'boss') return false;
    const before = game.combat.st.hp;
    const r = game.combat.hurt(amount, fx, fz);
    if (r && game.combat.st.hp < before) game.ui.hurtPulse(0.75);
    return r;
  };
  game.onShard = (value) => {
    const run = game.run;
    run.shardsTotal += value; run.xp += value;
    if (game.stats.mend > 0) game.heal(game.stats.mend * value);
    game.audio.play('shard');
    events.emit('shard:collected', { value, total: run.shardsTotal });
    while (run.xp >= game.xpNeed()) {
      run.xp -= game.xpNeed(); run.level++; game.pendingLevels++;
      events.emit('level:up', { level: run.level });
    }
    if (game.pendingLevels > 0 && (game.state === 'playing' || game.state === 'boss')) after(0.25, openUpgrade);
  };
  game.addShards = (n) => { for (let i = 0; i < n; i++) game.onShard(1); };

  function openUpgrade() {
    if (game.pendingLevels <= 0 || game.state === 'upgrade' || (game.state !== 'playing' && game.state !== 'boss')) return;
    if (game.combat.st.dead) return;
    const choices = rollChoices(game.rng, game.stacks, game.run.level);
    if (!choices.length) { game.pendingLevels = 0; game.heal(30); return; }
    game.resumeState = game.state;
    game.choices = choices;
    setState('upgrade');
    player.locked = true;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch {}
    game.audio.play('level');
    game.ui.showCards(choices, game.stacks, game.run.level, (i) => chooseUpgrade(choices[i]));
  }
  function chooseUpgrade(b) {
    if (game.state !== 'upgrade' || !b) return;
    game.stacks[b.id] = (game.stacks[b.id] || 0) + 1;
    b.apply(game.stats, game.stacks[b.id], game);
    if (!game.run.blessings.includes(b)) game.run.blessings.push(b);
    game.pendingLevels--;
    events.emit('upgrade:chosen', { id: b.id });
    game.audio.play('select');
    setState(game.resumeState);
    const cs = game.combat.st;
    player.locked = cs.dodgeT >= 0 || cs.stagger > 0 || cs.dead;
    game.ui.toast(b.ko, b.en, 1.6);
    if (game.pendingLevels > 0) after(0.5, openUpgrade);
  }
  game.openUpgrade = openUpgrade;
  game.chooseUpgrade = (i) => chooseUpgrade(game.choices && game.choices[i]);

  game.onLanternLit = (l, n) => {
    const p = l.pos;
    game.audio.play('lantern');
    events.emit('cam:shake', { amount: 0.45 });
    game.ui.flash(0.35, 1.6, '#ffe2a8');
    game.heal(game.stats.maxHp * 0.25);
    // shockwave of light: scatter nearby wraiths
    for (const e of game.enemies.list) {
      if (!e.alive || e.state === 'dying') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < 10) game.enemies.damage(e, 30, p.x, p.z, 9, true);
    }
    for (let i = 0; i < 60; i++) { const a = (i / 60) * 6.283; particles.spawn(p.x, p.y + 1.8, p.z, Math.cos(a) * 7, 0.6 + game.rng(), Math.sin(a) * 7, 1.0, 0.18, 2.6, 1.8, 0.7, 1, 0, 0, 1.6, -0.3); }
    director.calm = 6;
    if (n >= game.lanterns.list.length) {
      game.ui.toast('세 석등이 밝혀졌다', 'The three lanterns burn', 2.8);
      after(2.6, enterBoss);
    } else game.ui.toast(`석등 ${n} / 3`, 'A stone lantern is lit', 2.4);
  };

  // ---------------- boss
  function enterBoss() {
    if (game.state !== 'playing' && game.state !== 'upgrade') { if (game.state !== 'boss') after(0.5, enterBoss); return; }
    if (game.state === 'upgrade') { after(0.5, enterBoss); return; }
    setState('boss');
    game.enemies.killAll();
    game.bossWait = 0;
    game.ui.toast('누각 앞으로', 'Go to the pavilion', 2.6);
  }
  game.enterBoss = enterBoss;
  function startBossFight() {
    if (game.bossStarted) return;
    game.bossStarted = true; game.bossFightOn = true;
    game.ui.clearToast?.(); // the 'go to the pavilion' line must not sit over the descending boss
    game.audio.play('boss');
    game.ui.flash(0.5, 1.2, '#ffd9a8');
    events.emit('cam:shake', { amount: 0.5 });
    let p;
    try { p = game.boss.spawn(); } catch (e) { console.warn('[game] boss.spawn failed', e); }
    if (game.boss.isFallback) events.emit('boss:spawned', { boss: game.boss });
    Promise.resolve(p).then(() => { game.bossLanded = true; }).catch(() => { game.bossLanded = true; });
  }
  game.startBossFight = startBossFight;

  // Victory happens in two beats: the killing blow (boss hp 0 / alive false) starts the slow-mo and
  // the 'victory' state at once; the results panel follows when the boss reports boss:died (end of
  // its death dissolve), but never before 2.4 s and never later than 6 s after the blow.
  function onBossDied() {
    if (game.state !== 'boss' && !(game.state === 'upgrade' && game.resumeState === 'boss')) return;
    if (game.state === 'upgrade') { game.ui.clearScreen(); }
    game.victoryT = 0; game.bossDissolved = false; game.resultsShown = false; game.breakT = 0;
    game.timeScale = 0.28; game.slowT = 1.8;
    game.ui.flash(0.9, 0.9, '#fff2d6');
    events.emit('cam:shake', { amount: 0.7 });
    game.audio.play('victory');
    setState('victory');
    player.locked = true;
    game.enemies.killAll();
  }
  function onBossDissolved() {
    if (game.state === 'boss' || (game.state === 'upgrade' && game.resumeState === 'boss')) onBossDied();
    game.bossDissolved = true;
  }
  // the guardian BREAKS before the panel: light bursts out of its chest and limbs in streams, a gold
  // shock ring runs across the arena (sim time, so it plays in the slow-mo)
  const brk = new THREE.Vector3();
  function updateBossBreak(gdt) {
    if (game.state !== 'victory' || !(game.breakT >= 0) || game.breakT > 3.2) return;
    const t0 = game.breakT; game.breakT += gdt;
    const B = game.boss; let hs = [];
    try { hs = (B && B.hurtSpheres && B.hurtSpheres()) || []; } catch {}
    if (!hs.length && B && B.root) hs = [{ center: brk.copy(B.root.position).setY(B.root.position.y + 4), r: 1.5 }];
    // small saturated gold embers (kept well under the bloom clip so they never read as white blobs)
    const n = Math.min(10, Math.ceil(gdt * 150 * (1 - game.breakT / 3.4)));
    for (let i = 0; i < n && hs.length; i++) {
      const h = hs[Math.floor(game.rng() * hs.length)], a = game.rng() * 6.283, e = (game.rng() - 0.25) * 1.4, sp = 3 + game.rng() * 7;
      particles.spawn(h.center.x + Math.cos(a) * h.r * 0.6, h.center.y + (game.rng() - 0.5) * h.r, h.center.z + Math.sin(a) * h.r * 0.6,
        Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 1.5, Math.sin(a) * Math.cos(e) * sp, 0.7 + game.rng() * 0.6, 0.06 + game.rng() * 0.08, 1.3, 0.6, 0.12, 1, 0, -0.6, 1.2, -0.3);
    }
    if (t0 === 0 && hs.length) { const c = hs[0].center; game.fx.flare(c.x, c.y, c.z, 2.6, 1.5, 0.95, 0.35); }
    const A = world.arena;
    if (A && game.breakT < 1.6) {
      const k = game.breakT / 1.6;
      decals.add(A.center.x, heightAt(A.center.x, A.center.z) + 0.09, A.center.z, 2 + k * (A.radius + 4), 1, 2.8, 2.0, 0.9, (1 - k) * 1.6, 0, 0.03);
    }
  }
  // the wings come apart first: gold embers shed along each wing's fan spines (wing root -> fan tip),
  // sparse right after the blow, then a dense shedding while the guardian dissolves
  const wingBones = { root: null, list: [] }, wa = new THREE.Vector3(), wb = new THREE.Vector3();
  function updateWingAsh(dt) {
    const B = game.boss;
    if (game.state !== 'victory' || game.bossDissolved || !B || !B.root || game.victoryT > 6 || dt <= 0) return;
    if (wingBones.root !== B.root) {
      wingBones.root = B.root; wingBones.list.length = 0;
      for (const side of ['L', 'R']) {
        const w = B.root.getObjectByName(`wing_${side}`);
        if (!w) continue;
        for (let i = 0; i < 4; i++) { const f = B.root.getObjectByName(`fan${i}_${side}`); if (f) wingBones.list.push(w, f); }
      }
    }
    const L = wingBones.list;
    if (!L.length) return;
    const rate = game.victoryT < 1.9 ? 30 : 170, n = Math.min(12, Math.floor(rate * dt + game.rng()));
    for (let i = 0; i < n; i++) {
      const j = Math.floor(game.rng() * (L.length / 2)) * 2;
      L[j].getWorldPosition(wa); L[j + 1].getWorldPosition(wb);
      const u = 0.15 + game.rng() * 0.95;
      wa.lerp(wb, u);
      const hot = game.rng() < 0.7;
      particles.spawn(wa.x + (game.rng() - 0.5) * 0.5, wa.y + (game.rng() - 0.5) * 0.5, wa.z + (game.rng() - 0.5) * 0.5,
        (wb.x - wa.x) * 0.15 + (game.rng() - 0.5) * 1.2, 0.8 + game.rng() * 1.6, (wb.z - wa.z) * 0.15 + (game.rng() - 0.5) * 1.2,
        1.0 + game.rng() * 0.9, hot ? 0.07 + game.rng() * 0.07 : 0.1 + game.rng() * 0.08,
        hot ? 1.35 : 0.03, hot ? 0.64 : 0.022, hot ? 0.13 : 0.015, hot ? 1 : 0.85, hot ? 0 : 2, -0.35, 0.9, hot ? -0.5 : 0.3);
    }
  }
  function updateVictory(dt) {
    if (game.state !== 'victory' || game.resultsShown) return;
    game.victoryT += dt;
    updateWingAsh(dt);
    if ((game.bossDissolved && game.victoryT > 2.4) || game.victoryT > 6) {
      game.resultsShown = true;
      game.ui.showResults('victory', summary(), () => game.retry());
    }
  }
  game.onPlayerDeath = () => {
    if (game.state === 'defeat' || game.state === 'victory') return;
    game.timeScale = 0.25; game.slowT = 1.6;   // the fall plays out in slow motion
    game.ui.flash(0.45, 1.4, '#3a0806');
    events.emit('cam:shake', { amount: 0.45 });
    game.audio.play('defeat');
    setState('defeat');
    after(2.2, () => { if (game.state === 'defeat') game.ui.showResults('defeat', summary(), () => game.retry()); });
  };
  function summary() {
    const r = game.run;
    return { time: r.time, kills: r.kills, shards: r.shardsTotal, level: r.level, blessings: r.blessings.map((b) => ({ ...b, n: game.stacks[b.id] || 1 })) };
  }
  game.retry = () => { game.resetRun(); setState('playing'); game.ui.toast('다시, 흑일 아래로', 'Once more, beneath the black sun', 2.4); };

  // ---------------- per-frame
  const tmpV = new THREE.Vector3();
  game.update = (dt) => {
    const t = ctx.time;
    // timers (real time)
    for (let i = game._afters.length - 1; i >= 0; i--) { const a = game._afters[i]; a.t -= dt; if (a.t <= 0) { game._afters.splice(i, 1); a.fn(); } }
    if (game.slowT > 0) { game.slowT -= dt; if (game.slowT <= 0) game.timeScale = 1; else game.timeScale = lerp(game.timeScale, 1, dt * 0.4); }
    const gdt = dt * game.timeScale;

    // title camera / start blend
    if (titleCam.active) {
      titleCam.t += dt;
      computeTitleCam(titleCam.t);
      cam.setOverride(titleCam.pos, titleCam.look);
    } else if (blend.t >= 0) {
      blend.t += dt;
      const k = easeInOut(clamp(blend.t / 1.3, 0, 1));
      const p = player.position, yb = player.yaw + Math.PI;
      tmpV.set(p.x + Math.sin(yb) * 3.9 * Math.cos(0.18), p.y + 1.5 + Math.sin(0.18) * 3.9, p.z + Math.cos(yb) * 3.9 * Math.cos(0.18));
      blend.pos.lerpVectors(blend.from, tmpV, k);
      tmpV.set(p.x, p.y + 1.5, p.z);
      blend.look.lerpVectors(blend.fromLook, tmpV, k);
      cam.setOverride(blend.pos, blend.look);
      if (k >= 1) { blend.t = -1; cam.setOverride(null); cam.setOrbit(player.yaw + Math.PI, 0.18, true); }
    }

    if (!game.visible) { player.timeScale = 1; return; }
    decals.begin(); crescents.begin();
    const active = game.state === 'playing' || game.state === 'boss';
    const ending = game.state === 'victory' || game.state === 'defeat';
    let sdt = gdt;
    if (active || ending) {
      if (active) game.run.time += gdt;
      const frozen = game.combat.update(gdt, dt);
      if (frozen) sdt = 0;
      // the world crawls in the death slow-mo but the knight's fall plays near full speed, so the
      // collapse reads before the panel
      else player.timeScale = game.state === 'defeat' ? Math.max(game.timeScale, 0.9) : game.timeScale;
    } else player.timeScale = 1;
    if (game.state === 'upgrade' || game.state === 'title') sdt = 0;
    if (active || ending) {
      director.update(sdt);
      game.enemies.update(sdt, t);
    }
    game.shards.update(sdt, t);
    game.lanterns.update(sdt, t, game.state === 'playing');
    game.lanterns.nearLocked = game.state === 'playing' && !game.lanterns.available() && game.lanterns.list.some((l) => !l.lit && l.near) && game.lanterns.litCount() < 3;

    // boss
    const B = game.boss;
    const A = world.arena;
    if (game.state === 'boss' || game.bossStarted) {
      const p = player.position;
      if (game.state === 'boss' && !game.bossStarted && A) {
        game.bossWait = (game.bossWait || 0) + dt;
        if (Math.hypot(p.x - A.center.x, p.z - A.center.z) < A.radius - 1) startBossFight();
      }
      if (game.bossStarted) {
        // in the victory slow-mo the guardian's death (stagger, collapse) still plays near full speed
        const bdt = game.state === 'victory' && sdt > 0 ? dt * Math.max(game.timeScale, 0.85) : sdt;
        if (game.state !== 'upgrade') { try { B.update(bdt); } catch (e) { if (!game._bossErr) { game._bossErr = true; console.warn('[game] boss.update threw', e); } } }
        if (game.state === 'boss' && !game.combat.st.dead) {
          let dmg = 0;
          try { dmg = B.hazards(p, player.radius || 0.4) || 0; } catch {}
          if (dmg > 0) game.hurtPlayer(dmg, B.root ? B.root.position.x : A.center.x, B.root ? B.root.position.z : A.center.z);
          // arena boundary
          const dx = p.x - A.center.x, dz = p.z - A.center.z, d = Math.hypot(dx, dz), R = A.radius - 0.6;
          if (d > R && d < R + 6) { p.x = A.center.x + (dx / d) * R; p.z = A.center.z + (dz / d) * R; character.root.position.x = p.x; character.root.position.z = p.z; }
          // the knight cannot walk through the boss's legs
          if (B.alive !== false && B.root && B.root.visible) {
            const br = (B.radius || 2.4) + (player.radius || 0.4);
            const bx = p.x - B.root.position.x, bz = p.z - B.root.position.z, bd = Math.hypot(bx, bz);
            if (bd < br && bd > 1e-4) { p.x = B.root.position.x + (bx / bd) * br; p.z = B.root.position.z + (bz / bd) * br; character.root.position.x = p.x; character.root.position.z = p.z; }
          }
        }
        if (game.state === 'boss' && B.alive === false && game.bossLanded && !game._bossDeadSeen) { game._bossDeadSeen = true; onBossDied(); }
      }
      // ground marker under the knight while the boss fills the screen
      if (game.bossStarted && game.state === 'boss' && !game.combat.st.dead) {
        const p = player.position, gy = heightAt(p.x, p.z) + 0.07;
        decals.add(p.x, gy, p.z, 0.95, 1, 2.4, 1.7, 0.55, 0.95, 0, 0.1);
        decals.add(p.x, gy, p.z, 0.6, 0, 0, 0, 0, 0.5);
      }
      if (A && (game.state === 'boss' || game.state === 'victory')) {
        const wallA = game.bossStarted ? (game.state === 'victory' ? 0.4 : 1) : 0.55 + 0.25 * Math.sin(t * 2);
        decals.add(A.center.x, heightAt(A.center.x, A.center.z) + 0.08, A.center.z, A.radius, 4, 2.4, 1.3, 0.45, wallA, 0, 0.012);
      }
    }
    if (!game.bossStarted) game._bossDeadSeen = false;
    updateBossBreak(gdt);
    updateVictory(dt);
    unapplyPunch();
    updateBossCam(dt);
    applyPunch(dt);

    particles.update(sdt > 0 ? sdt : 0);
    trail.update(gdt);
    decals.setHole(player.position.x, player.position.z, 0.95);
    decals.end(t); crescents.end();
    if (world.setGrassInteraction) { try { world.setGrassInteraction(updateGrass(dt)); } catch {} }
    game.ui.update(dt);
  };

  // Boss framing: the Guardian is ~10 m tall with a ~30 m wingspan. Uses the camera's
  // setFraming({dist, lift, fov, lookHeight} | null, blendSeconds) when it exists; otherwise the
  // live tuning object (cam.tuning) is blended toward boss values and restored exactly afterwards.
  const BOSS_FRAME = { dist: 9.6, lift: 3.1, fov: 62, lookHeight: 2.0 };
  const bossCam = { w: 0, base: null, on: false };
  const BOSS_CAM = { distWalk: 9.6, distRun: 10.2, fovWalk: 62, fovRun: 64, frameLift: 3.1, runLift: 0.2, pitchDefault: 0.16, lookHeight: 2.0 };
  function updateBossCam(dt) {
    const B = game.boss;
    const want = game.visible && game.bossStarted && B && B.root && B.root.visible && (game.state === 'boss' || game.state === 'victory' || game.state === 'upgrade');
    if (cam && typeof cam.setFraming === 'function') {
      if (want !== bossCam.on) { bossCam.on = want; try { cam.setFraming(want ? BOSS_FRAME : null, want ? 1.6 : 1.2); } catch (e) { console.warn('[game] cam.setFraming failed', e); } }
      return;
    }
    const T = cam && cam.tuning;
    if (!T) return;
    if (!bossCam.base) { bossCam.base = {}; for (const k in BOSS_CAM) if (typeof T[k] === 'number') bossCam.base[k] = T[k]; }
    const prev = bossCam.w;
    bossCam.w += clamp((want ? 1 : 0) - bossCam.w, -dt / 1.2, dt / 1.6);
    if (prev === bossCam.w && (bossCam.w === 0 || bossCam.w === 1) && bossCam._applied === bossCam.w) return;
    const k = easeInOut(bossCam.w);
    for (const key in bossCam.base) T[key] = lerp(bossCam.base[key], BOSS_CAM[key], k);
    bossCam._applied = bossCam.w;
  }

  // Barley parting (the world takes <= 3 extra pushers): a wide flattened ring around the knight
  // while a fight is on, plus the two nearest engaged wraiths, so footwork, swings and the red
  // ground telegraphs read against the ground.
  const grassPool = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0, r: 0 }));
  const grassList = [];
  let fightW = 0;
  function updateGrass(dt) {
    grassList.length = 0;
    const p = player.position;
    let a = null, da = 1e9, b = null, db = 1e9, w = null, dw = 1e9;
    for (const e of game.enemies.list) {
      if (!e.alive || e.state === 'dying' || e.rise < 0.4) continue;
      const d = (e.x - p.x) ** 2 + (e.z - p.z) ** 2;
      if (d > 144) continue;
      // a wraith winding up gets the barley parted over its strike zone, so the red cue shows
      if (e.state === 'windup' && e.variant !== 2 && d < dw) { w = e; dw = d; }
      if (d < da) { b = a; db = da; a = e; da = d; } else if (d < db) { b = e; db = d; }
    }
    const fighting = (a && da < 49) || game.combat.st.atk >= 0 || (game.state === 'boss' && game.bossStarted);
    fightW = clamp(fightW + (fighting ? dt * 3 : -dt * 1.2), 0, 1);
    if (fightW > 0.01) { const g = grassPool[0]; g.x = p.x; g.y = p.y; g.z = p.z; g.r = 1.5 + 0.5 * fightW; grassList.push(g); }
    if (w) {
      const f = w.variant === 1 ? 2.4 : 1.35, g = grassPool[grassList.length];
      g.x = w.x + Math.sin(w.yaw) * f; g.y = w.y; g.z = w.z + Math.cos(w.yaw) * f; g.r = w.variant === 1 ? 2.3 : 1.75; grassList.push(g);
      pushWraith(a === w ? b : a);
    } else { pushWraith(a); pushWraith(b); }
    return grassList;
  }
  function pushWraith(e) {
    if (!e || grassList.length >= 3) return;
    const g = grassPool[grassList.length]; g.x = e.x; g.y = e.y; g.z = e.z; g.r = 0.95 + 0.3 * e.rise; grassList.push(g);
  }

  game.stepSim = (frames) => window.__game?.step(frames);
  game.selfTest = () => runSelfTest(game);
  game.info = () => {
    let calls = 0;
    group.traverseVisible((o) => { if (o.isMesh || o.isPoints) calls++; });
    if (game.boss && game.boss.root && game.boss.root.visible) game.boss.root.traverseVisible((o) => { if (o.isMesh) calls++; });
    return { state: game.state, seed: game.seed, enemies: game.enemies.aliveCount, shards: game.shards.count(), calls, particles: particles.live, run: { ...game.run, blessings: game.run.blessings.map((b) => b.id) }, hp: game.combat.st.hp, lit: game.lanterns.litCount() };
  };

  // ---------------- boot
  if (explore) {
    // pure exploration captures: no title, no enemies, no HUD, nothing of the game layer visible,
    // and the knight/camera left exactly as the locomotion scenarios set them up
    game.setVisible(false);
    setState('playing');
  } else {
    game.setVisible(true);
    game.startRun({ title: true, seed: game.seed });
  }
  if (typeof window !== 'undefined') window.__rkGame = game;
  return game;
}
