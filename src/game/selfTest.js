// game.selfTest(): drives the real game loop (window.__game.step, fixed dt) through a whole run in
// sim time and reports [{name, pass, detail}] for tools/smoke.mjs.
import { THRESHOLDS } from './lanterns.js';
import { BLESSINGS } from './blessings.js';

export async function runSelfTest(game) {
  const G = window.__game;
  const out = [];
  const ok = (name, pass, detail = '') => out.push({ name, pass: !!pass, detail: String(detail) });
  const { player, input, ctx } = game;
  const step = (n) => G.step(n);
  const stepUntil = async (fn, maxFrames, chunk = 10) => { for (let i = 0; i < maxFrames; i += chunk) { if (fn()) return true; step(chunk); await null; } return !!fn(); };
  // world-space extent of the skinned cape (M_Cloth) and plume (M_Plume) meshes, from sampled vertices
  const THREE = ctx.THREE, cv = new THREE.Vector3(), cbox = new THREE.Box3(), csz = new THREE.Vector3();
  const clothMeshes = [];
  G.character.root.traverse((o) => { if (o.isSkinnedMesh && o.material && /Cloth|Plume/.test(o.material.name)) clothMeshes.push(o); });
  const clothCheck = () => {
    const bad = [];
    if (clothMeshes.length < 2) bad.push(`cape/plume meshes found: ${clothMeshes.length}`);
    G.character.root.updateMatrixWorld(true);
    for (const m of clothMeshes) {
      let vis = true; for (let o = m; o; o = o.parent) if (!o.visible) vis = false;
      const pos = m.geometry.attributes.position, stepN = Math.max(1, Math.floor(pos.count / 160));
      cbox.makeEmpty();
      for (let i = 0; i < pos.count; i += stepN) { m.getVertexPosition(i, cv); cv.applyMatrix4(m.matrixWorld); cbox.expandByPoint(cv); }
      cbox.getSize(csz);
      const ext = Math.max(csz.x, csz.y, csz.z);
      if (!vis || !Number.isFinite(csz.x + csz.y + csz.z) || ext < 0.15 || ext > 4) bad.push(`${m.material.name} vis=${vis} size=${csz.x.toFixed(2)},${csz.y.toFixed(2)},${csz.z.toFixed(2)}`);
    }
    return bad;
  };
  const evs = {};
  const names = ['enemy:killed', 'shard:collected', 'level:up', 'upgrade:chosen', 'lantern:lit', 'boss:spawned', 'boss:died', 'player:damaged', 'player:died', 'game:state', 'hitstop', 'player:finisher', 'player:execute', 'player:perfectDodge'];
  const offs = names.map((n) => game.events.on(n, (d) => { (evs[n] = evs[n] || []).push(d); }));
  const wasVisible = game.visible;
  const prevDirector = game.directorOn;
  const T0 = ctx.time;
  try {
    game.setVisible(true);
    game.directorOn = false;
    game.startRun({ seed: 4242 });
    const seed0 = game.seed;
    ok('run starts in playing state', game.state === 'playing', game.state);

    // ---- combat: kill a wraith with the sword combo
    const p = player.position;
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    const e = game.enemies.spawn(0, p.x + fx * 1.9, p.z + fz * 1.9, 1);
    Object.assign(e, { state: 'circle', t: 0, rise: 1, dissolve: 0, attackCd: 99 });
    input.setScript((t) => ({ attack: Math.floor(t * 7) % 2 === 0 }));
    const killed = await stepUntil(() => game.run.kills >= 1, 600, 6);
    ok('sword combo kills a wraith', killed, `kills=${game.run.kills} hp=${e.hp.toFixed(1)}`);
    ok('hits trigger hit-stop events', (evs.hitstop || []).length > 0, (evs.hitstop || []).length);
    input.setScript(() => ({}));
    step(6);
    const dropped = game.shards.count();
    ok('kill drops light shards', dropped >= 2, `shards on field=${dropped}`);

    // ---- shards magnetize + collect
    const t0 = game.run.shardsTotal;
    // walk over to where the wraith fell (a heavy last hit can knock it out of magnet range)
    { const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 1; if (d > 1.2) player.teleport(new ctx.THREE.Vector3(e.x - (dx / d) * 1.0, 0, e.z - (dz / d) * 1.0), player.yaw); }
    // a melee wraith drops 1-2 shards (seeded)
    await stepUntil(() => game.run.shardsTotal >= t0 + 2, 240);
    ok('shards magnetize and are collected', game.run.shardsTotal >= t0 + 1, `collected=${game.run.shardsTotal - t0}`);
    step(70); // let the dying wraith finish

    // ---- level up -> upgrade state with 3 distinct choices
    const need = game.xpNeed() - game.run.xp;
    game.addShards(need);
    await stepUntil(() => game.state === 'upgrade', 60, 2);
    const ch = game.choices || [];
    ok('level up opens upgrade with 3 distinct blessings', game.state === 'upgrade' && ch.length === 3 && new Set(ch.map((b) => b.id)).size === 3, `${game.state} ${ch.map((b) => b.id).join(',')}`);
    ok('blessing pool has >= 10 entries', BLESSINGS.length >= 10);
    const statsBefore = JSON.stringify(game.stats);
    const pickId = ch[0] && ch[0].id;
    game.ui.pickCard(0);
    step(2);
    ok('chosen blessing applies and resumes play', game.state === 'playing' && game.stacks[pickId] === 1 && (JSON.stringify(game.stats) !== statsBefore || pickId === 'heart'), `${game.state} ${pickId}`);

    // ---- dodge roll i-frames + damage intake
    input.setScript((t) => ({ dodge: t < 0.05 }));
    step(4);
    const dodging = game.combat.st.dodgeT >= 0;
    const hp0 = game.combat.st.hp;
    const blocked = !game.hurtPlayer(10, p.x + 1, p.z);
    ok('dodge roll starts and grants i-frames', dodging && blocked && game.combat.st.hp === hp0, `dodgeT=${game.combat.st.dodgeT.toFixed(2)} hp=${game.combat.st.hp}`);
    input.setScript(() => ({}));
    step(60);
    const hp1 = game.combat.st.hp;
    game.combat.st.wardT = 99; game.combat.st.iframes = 0;
    game.hurtPlayer(10, p.x + 1, p.z);
    ok('enemy hits damage the knight', game.combat.st.hp < hp1 && (evs['player:damaged'] || []).length > 0, `${hp1} -> ${game.combat.st.hp}`);
    step(50);

    // ---- finisher: the 4th input after a landed full combo
    const C = game.combat, cst = C.st;
    const placeFoe = (d, hpMul = 1) => {
      const q = player.position, yx = Math.sin(player.yaw), yz = Math.cos(player.yaw);
      const w = game.enemies.spawn(0, q.x + yx * d, q.z + yz * d, 1);
      Object.assign(w, { state: 'circle', t: 0, rise: 1, dissolve: 0, attackCd: 99 });
      w.maxHp = Math.round(w.maxHp * hpMul); w.hp = w.maxHp;
      return w;
    };
    step(30);
    const tank = placeFoe(1.9, 40);
    const finN0 = (evs['player:finisher'] || []).length;
    input.setScript((t) => ({ attack: Math.floor(t * 8) % 2 === 0 }));
    // cape + plume must stay visible and simulated through every swing, hit-stop and slow-mo
    const clothBad = new Set(), clothSeen = new Set();
    const sampleCloth = () => { const b = clothCheck(); if (cst.atk >= 0) clothSeen.add(cst.atk + (cst.hitstop > 0 ? 'h' : '')); for (const x of b) clothBad.add(`atk${cst.atk}${cst.hitstop > 0 ? '(hitstop)' : ''}: ${x}`); };
    await stepUntil(() => { sampleCloth(); return (evs['player:finisher'] || []).length > finN0 && cst.atk < 0; }, 420, 2);
    input.setScript(() => ({}));
    const finEv = (evs['player:finisher'] || [])[finN0];
    ok('full combo -> 4th input finisher lands', finEv && finEv.kind === 'combo' && cst.finLanded, `kind=${finEv && finEv.kind} landed=${cst.finLanded} clip=${C.finisherClip} hp=${tank.hp.toFixed(0)}/${tank.maxHp}`);
    const bigStop = (evs.hitstop || []).some((h) => h.seconds >= 0.1);
    ok('finisher hit-stop + slow-mo', bigStop, `hitstops=${(evs.hitstop || []).map((h) => h.seconds).join(',')}`);
    const stagesSeen = [0, 1, 2, 3].every((k) => clothSeen.has(k) || clothSeen.has(k + 'h'));
    ok('cape + plume visible and non-degenerate through Attack1-3, finisher and hit-stop', stagesSeen && clothBad.size === 0 && [...clothSeen].some((k) => String(k).endsWith('h')),
      `seen=${[...clothSeen].join(',')} ${[...clothBad].slice(0, 3).join(' | ')}`);
    tank.hp = 1; game.enemies.damage(tank, 5, player.position.x, player.position.z, 0);
    step(90);

    // ---- finisher: execution of a staggered low-HP wraith
    const ex = placeFoe(2.0, 1);
    Object.assign(ex, { state: 'stagger', t: 0, staggerDur: 9 });
    ex.hp = Math.floor(ex.maxHp * 0.3);
    step(2);
    const readyExec = C.finisherReady && C.finisherKind === 'execute';
    const exN0 = (evs['player:execute'] || []).length;
    input.setScript((t) => ({ attack: t < 0.05 }));
    await stepUntil(() => !ex.alive || ex.state === 'dying', 120, 2);
    input.setScript(() => ({}));
    ok('finisher executes a staggered low-HP wraith', readyExec && (evs['player:execute'] || []).length > exN0, `ready=${readyExec} state=${ex.state}`);
    step(90);

    // ---- dodge follows the stick (camera-relative), not the facing
    player.faceYaw(0, Infinity); step(4);
    const d0 = player.position.clone();
    const hd = game.cam.yaw + Math.PI;
    const wantYaw = Math.atan2(-Math.cos(hd), Math.sin(hd)); // stick right (x=1, y=0)
    input.setScript((t) => ({ move: { x: 1, y: 0 }, dodge: t > 0.02 && t < 0.08 }));
    step(30);
    input.setScript(() => ({}));
    const mv = player.position.clone().sub(d0);
    const mvYaw = Math.atan2(mv.x, mv.z), err = Math.abs(Math.atan2(Math.sin(mvYaw - wantYaw), Math.cos(mvYaw - wantYaw)));
    ok('dodge rolls along the input direction', Math.hypot(mv.x, mv.z) > 1.5 && err < 0.4, `dist=${Math.hypot(mv.x, mv.z).toFixed(2)} err=${err.toFixed(2)}`);
    step(60);

    // ---- perfect dodge: slow-mo + counter finisher window
    input.setScript((t) => ({ dodge: t < 0.05 }));
    step(3);
    const pd0 = (evs['player:perfectDodge'] || []).length;
    const hpPd = cst.hp;
    const absorbed = !game.hurtPlayer(10, player.position.x + 1, player.position.z);
    step(1);
    { const b = []; for (let i = 0; i < 12; i++) { step(2); b.push(...clothCheck()); }
      ok('cape + plume intact through dodge + perfect-dodge slow-mo', b.length === 0, b.slice(0, 2).join(' | ')); }
    ok('perfect dodge: slow-mo + counter finisher window', absorbed && cst.hp === hpPd && (evs['player:perfectDodge'] || []).length > pd0 && game.timeScale < 0.9 && C.finisherKind === 'counter',
      `absorbed=${absorbed} ts=${game.timeScale.toFixed(2)} kind=${C.finisherKind} perfectT=${cst.perfectT.toFixed(2)}`);
    input.setScript(() => ({}));
    step(140);
    ok('counter window expires', !C.finisherReady, `kind=${C.finisherKind}`);
    game.enemies.clear();
    step(20);
    // ---- contract entry point + held-attack input
    const f0 = (evs['player:finisher'] || []).length;
    const started = C.finisher();
    const fe = (evs['player:finisher'] || [])[f0];
    ok('combat.finisher() starts a (heavy) finisher on demand', started && cst.atk === 3 && fe && fe.kind === 'heavy' && !fe.power, `started=${started} atk=${cst.atk} kind=${fe && fe.kind}`);
    await stepUntil(() => cst.atk < 0, 120, 4);
    step(30);
    const f1 = (evs['player:finisher'] || []).length;
    input.setScript((t) => ({ attack: t < 0.6 }));
    await stepUntil(() => (evs['player:finisher'] || []).length > f1, 60, 2);
    input.setScript(() => ({}));
    ok('holding attack charges into the finisher', (evs['player:finisher'] || []).length > f1, `atk=${cst.atk}`);
    await stepUntil(() => cst.atk < 0, 120, 4);
    step(20);

    // ---- lanterns
    const L = game.lanterns;
    game.shards.clear(); // floating lantern shards would push us over the threshold
    game.run.shardsTotal = THRESHOLDS[0] - 1;
    const l0 = L.list[0];
    player.teleport(l0.pos.clone().add(new ctx.THREE.Vector3(1.2, 0, 0)), 0);
    step(150);
    ok('lantern stays dark below the shard threshold', !l0.lit, `shards=${game.run.shardsTotal} need=${L.required()}`);
    game.run.shardsTotal = THRESHOLDS[0];
    await stepUntil(() => l0.lit, 260);
    ok('standing at a lantern lights it', l0.lit && (evs['lantern:lit'] || []).length === 1, `progress=${l0.progress.toFixed(2)}`);
    for (let i = 1; i < 3; i++) {
      game.run.shardsTotal = THRESHOLDS[i];
      const l = L.list[i];
      player.teleport(l.pos.clone().add(new ctx.THREE.Vector3(0, 0, 1.2)), 0);
      await stepUntil(() => l.lit || game.state === 'upgrade', 300);
      if (game.state === 'upgrade') { game.ui.pickCard(0); step(2); await stepUntil(() => l.lit, 300); }
    }
    ok('all three lanterns lit', L.litCount() === 3, `lit=${L.litCount()}`);
    await stepUntil(() => game.state === 'boss', 300);
    ok('three lanterns -> boss state', game.state === 'boss', game.state);

    // ---- boss
    const A = game.world.arena;
    const B = game.boss;
    game.combat.st.godMode = true;
    player.teleport(A.center.clone().add(new ctx.THREE.Vector3(0, 0, A.radius * 0.45)), Math.PI);
    await stepUntil(() => game.bossStarted, 30, 2);
    ok('entering the arena spawns the boss', game.bossStarted && (evs['boss:spawned'] || []).length > 0, `started=${game.bossStarted}`);
    await stepUntil(() => game.bossLanded, 1200, 20);
    ok('boss spawn resolves (fight starts)', game.bossLanded && B.alive !== false, `alive=${B.alive} state=${B.state}`);
    // walk up to the boss and swing
    const hs = B.hurtSpheres()[0];
    const bossHp0 = B.hp;
    const toB = Math.atan2(hs.center.x - player.position.x, hs.center.z - player.position.z);
    const near = hs.center.clone(); near.y = player.position.y;
    const dir = new ctx.THREE.Vector3(Math.sin(toB), 0, Math.cos(toB));
    player.teleport(near.addScaledVector(dir, -(hs.r + 1.3)), toB);
    input.setScript((t) => ({ attack: Math.floor(t * 7) % 2 === 0 }));
    await stepUntil(() => B.hp < bossHp0, 240, 6);
    ok('sword damages the boss', B.hp < bossHp0, `${bossHp0} -> ${B.hp}`);
    input.setScript(() => ({}));
    // ---- boss stagger window -> finisher
    step(40);
    for (let i = 0; i < 12 && B.state !== 'stagger' && B.alive !== false; i++) { try { B.takeDamage(B.maxHp * 0.05, player.position); } catch {} step(2); }
    step(2);
    const bossReady = C.finisherReady && C.finisherKind === 'boss';
    const hpS = B.hp;
    const bf0 = (evs['player:finisher'] || []).length;
    const hs2 = B.hurtSpheres()[0];
    const toB2 = Math.atan2(hs2.center.x - player.position.x, hs2.center.z - player.position.z);
    player.faceYaw(toB2, Infinity);
    input.setScript((t) => ({ attack: t < 0.05 }));
    await stepUntil(() => cst.atk < 0 && (evs['player:finisher'] || []).length > bf0, 160, 4);
    input.setScript(() => ({}));
    const bfe = (evs['player:finisher'] || [])[bf0];
    ok('boss stagger window -> finisher deals big damage', bossReady && bfe && bfe.kind === 'boss' && hpS - B.hp >= 60, `state=${B.state} ready=${bossReady} kind=${bfe && bfe.kind} dmg=${(hpS - B.hp).toFixed(0)}`);
    for (let i = 0; i < 120 && B.alive !== false && game.state === 'boss'; i++) { try { B.takeDamage(B.maxHp * 0.12, player.position); } catch {} step(12); }
    await stepUntil(() => game.state === 'victory', 400, 10);
    ok('boss death -> victory', game.state === 'victory', `${game.state} hp=${B.hp} alive=${B.alive}`);
    // the boss reports boss:died when its death dissolve ends; the panel follows it (or a 6 s cap)
    await stepUntil(() => (evs['boss:died'] || []).length > 0, 900, 20);
    ok('boss emits boss:died after its death', (evs['boss:died'] || []).length > 0, `state=${B.state}`);
    await stepUntil(() => !!document.querySelector('.rk-res'), 600, 20);
    ok('victory results panel shown', !!document.querySelector('.rk-res'), `victoryT=${(game.victoryT || 0).toFixed(2)}`);
    game.combat.st.godMode = false;

    // ---- retry resets
    game.ui.retry();
    step(2);
    const resetOk = game.state === 'playing' && game.run.kills === 0 && game.run.level === 1 && game.run.shardsTotal === 0 && L.litCount() === 0 &&
      game.enemies.aliveCount === 0 && !game.bossStarted && game.combat.st.hp === game.stats.maxHp && Object.keys(game.stacks).length === 0 && game.seed !== seed0;
    ok('retry fully resets the run (new seed)', resetOk, JSON.stringify(game.info()));
    const sp = game.world.spawn;
    ok('retry returns the knight to spawn', !sp || Math.hypot(player.position.x - sp.x, player.position.z - sp.z) < 0.5, '');

    // ---- death -> defeat -> retry
    game.combat.st.iframes = 0;
    game.hurtPlayer(9999, player.position.x + 1, player.position.z);
    step(2);
    ok('player death -> defeat', game.state === 'defeat' && (evs['player:died'] || []).length > 0, game.state);
    await stepUntil(() => !!document.querySelector('.rk-res.def'), 400, 20);
    ok('defeat panel shown', !!document.querySelector('.rk-res.def'), '');
    game.ui.retry();
    step(2);
    ok('retry after defeat restores a fresh run', game.state === 'playing' && game.combat.st.hp === game.stats.maxHp && !game.combat.st.dead, `${game.state} hp=${game.combat.st.hp}`);

    // ---- waves + budget
    game.directorOn = true;
    game.run.time = 400; game.lanterns.list[0].lit = true; game.lanterns.list[1].lit = true;
    step(600);
    const info = game.info();
    ok('director spawns escalating waves within the cap', info.enemies > 0 && info.enemies <= game.cap, `alive=${info.enemies} cap=${game.cap}`);
    ok('game layer draw calls within budget', info.calls <= (ctx.quality.isMobile ? 20 : 40), `calls=${info.calls}`);
    const states = (evs['game:state'] || []).map((d) => d.state);
    ok('game:state events cover the loop', ['playing', 'upgrade', 'boss', 'victory', 'defeat'].every((s) => states.includes(s)), [...new Set(states)].join(','));
  } catch (err) {
    ok('selfTest ran without exceptions', false, err && err.stack ? err.stack.slice(0, 400) : String(err));
  } finally {
    offs.forEach((f) => f && f());
    input.setScript(() => ({}));
    game.directorOn = prevDirector;
    game.resetRun(game.seed);
    game.setState('playing');
    game.setVisible(wasVisible);
    out.push({ name: 'selfTest sim time', pass: true, detail: `${(ctx.time - T0).toFixed(1)} s` });
  }
  return out;
}
