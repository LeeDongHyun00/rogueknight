// Gameplay capture scenarios — owned by the GAME builder. Same format as scenarios.js.
// setup(g) gets { ctx, world, player, cam, input, character, game }; everything is deterministic
// (fixed seeds, scripted input, actions keyed to scenario time inside script()).
import * as THREE from 'three';

function prep(g, seed = 7) {
  const G = g.game;
  G.startRun({ seed });
  G.directorOn = false;
  g.cam.setOrbit(g.player.yaw + Math.PI, 0.2, true);
  return G;
}
// place an enemy relative to the knight (angle 0 = straight ahead, + = to his left)
function place(g, variant, ang, dist, patch = {}) {
  const p = g.player.position, y = g.player.yaw + ang;
  const e = g.game.enemies.spawn(variant, p.x + Math.sin(y) * dist, p.z + Math.cos(y) * dist, 1);
  if (e) Object.assign(e, { state: 'circle', t: 0, rise: 1, dissolve: 0, attackCd: 99 }, patch);
  return e;
}
function grant(G, ids) {
  for (const id of ids) {
    const b = G._blessings.find((x) => x.id === id);
    G.stacks[id] = (G.stacks[id] || 0) + 1; b.apply(G.stats, G.stacks[id], G);
    if (!G.run.blessings.includes(b)) G.run.blessings.push(b);
  }
}
// scripted wraith attacks: start a wind-up at a fixed scenario time; the blow is staged (never
// lands) so the knight's combo plays uninterrupted in the captures
const staged = [];
function stage(e, at) { if (e) staged.push({ e, at, done: false }); }
function runStaged(t) {
  const G = window.__game && window.__game.game;
  for (const s of staged) {
    if (G) s.e.swingHit = G.combat.st.swingId;   // staged attackers stay out of the knight's combo
    if (!s.done && t >= s.at && s.e.alive && s.e.state !== 'dying') { s.done = true; Object.assign(s.e, { state: 'windup', t: 0, struck: false, token: false }); }
    if (s.e.state === 'strike') s.e.struck = true;
  }
}
const lineCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
const once = () => { const done = new Set(); return (k) => (done.has(k) ? false : (done.add(k), true)); };

function lanternSetup(g, shards) {
  const G = prep(g, 41);
  G.run.shardsTotal = shards; G.run.level = 2;
  const l = G.lanterns.list[0];
  const sp = g.world.spawn || new THREE.Vector3();
  const dx = sp.x - l.pos.x, dz = sp.z - l.pos.z, d = Math.hypot(dx, dz) || 1;
  // stand beside the lantern on the spawn side, framed three-quarter so the lantern stays clear
  g.player.teleport(new THREE.Vector3(l.pos.x + (dx / d) * 2.1 + (dz / d) * 0.9, 0, l.pos.z + (dz / d) * 2.1 - (dx / d) * 0.9), Math.atan2(-dx, -dz));
  g.cam.setOrbit(g.player.yaw + Math.PI + 0.42, 0.1, true);
  return G;
}
function bossSetup(g) {
  const G = prep(g, 11);
  G.run.level = 7; G.run.shardsTotal = 112; G.run.kills = 46; G.run.time = 503;
  grant(G, ['edge', 'edge', 'gale', 'wave', 'flame', 'heart']);
  G.combat.st.hp = G.stats.maxHp * 0.8;
  for (const l of G.lanterns.list) { l.lit = true; l.progress = 1; l.litT = 9; }
  G.enterBoss();
  const A = g.world.arena;
  const c = A.center;
  const sp = g.world.spawn || new THREE.Vector3();
  // stand inside the arena on the spawn side, facing the centre
  const dx = sp.x - c.x, dz = sp.z - c.z, d = Math.hypot(dx, dz) || 1;
  const pos = new THREE.Vector3(c.x + (dx / d) * A.radius * 0.55, 0, c.z + (dz / d) * A.radius * 0.55);
  g.player.teleport(pos, Math.atan2(-dx, -dz));
  g.cam.setOrbit(g.player.yaw + Math.PI + 0.35, 0.16, true);
  return G;
}

export const gameScenarios = {
  title: {
    desc: 'Title screen over the live scene (slow camera drift).',
    setup: (g) => g.game.startRun({ title: true, seed: 3 }),
    script: () => ({}),
    captures: [{ at: 2.5, name: 'title' }],
  },
  combat: {
    desc: 'Three-hit combo into a pack of wraiths; one winds up a strike (red glint).',
    setup: (g) => {
      prep(g, 5);
      staged.length = 0;
      place(g, 0, 0.05, 2.1);
      stage(place(g, 0, 0.9, 3.3, { strafe: 1 }), 1.12);   // rears back during the 3rd hit, chops at 1.7
      stage(place(g, 0, -1.05, 3.0), 0.78);                  // deep in its wind-up at 1.24
      place(g, 1, 2.6, 4.5);
      stage(place(g, 2, -0.35, 9.0), 1.0);
      g.cam.setOrbit(g.player.yaw + Math.PI - 0.45, 0.26, true);
    },
    script: (t) => { runStaged(t); return { attack: (t > 0.5 && t < 0.6) || (t > 0.85 && t < 0.95) || (t > 1.2 && t < 1.3) }; },
    captures: [{ at: 1.24, name: 'combat' }, { at: 1.8, name: 'combat_heavy' }],
  },
  wraiths: {
    desc: 'Line-up of the shadow wraiths: blade / glaive / bow archetypes in their three looks (void cowl, bone mask, gat); two rear back into a wind-up.',
    setup: (g) => {
      prep(g, 21);
      staged.length = 0;
      const L = [[0, 0, -0.62, 4.2], [0, 1, -0.36, 3.7], [1, 2, -0.12, 3.9], [1, 0, 0.12, 3.9], [2, 1, 0.36, 3.7], [2, 2, 0.62, 4.2]];
      for (const [v, look, a, d] of L) { const e = place(g, v, a, d); if (e) { e.look = look; e.state = 'pose'; e.yaw = Math.atan2(g.player.position.x - e.x, g.player.position.z - e.z); } }
      // a close, low camera standing just beside the knight (he is out of frame)
      const p = g.player.position, y = g.player.yaw, gy = g.game.heightAt(p.x, p.z);
      lineCam.pos.set(p.x + Math.sin(y) * 0.6, gy + 1.45, p.z + Math.cos(y) * 0.6);
      lineCam.look.set(p.x + Math.sin(y) * 4, gy + 1.25, p.z + Math.cos(y) * 4);
      g.cam.setOverride(lineCam.pos, lineCam.look);
    },
    script: () => ({}),
    captures: [{ at: 1.0, name: 'wraiths' }],
  },
  wraith_windup: {
    desc: 'A blade wraith and a glaive wraith rear back (red-hot arms, eye flare, ground telegraph), then strike with red trails.',
    setup: (g) => {
      prep(g, 23);
      staged.length = 0;
      const a = place(g, 0, 0.35, 3.0), b = place(g, 1, -0.4, 3.6);
      if (a) a.look = 1; if (b) b.look = 2;
      stage(a, 0.6); stage(b, 0.55);
      g.cam.setOrbit(g.player.yaw + Math.PI - 0.9, 0.14, true);
    },
    script: (t) => { runStaged(t); return {}; },
    captures: [{ at: 1.05, name: 'wraith_windup' }, { at: 1.22, name: 'wraith_strike' }],
  },
  finisher: {
    desc: 'Full combo on a tough wraith, then the 4th input: the finisher (처단) with slow-mo, shock crescent and ring.',
    setup: (g) => {
      prep(g, 9);
      const e = place(g, 0, 0.0, 2.0); e.maxHp = e.hp = 140;
      place(g, 0, 1.25, 3.6, { strafe: 1 });
      place(g, 1, -0.5, 5.5);
      g.cam.setOrbit(g.player.yaw + Math.PI - 0.95, 0.2, true);
    },
    script: (t) => ({ attack: [0.3, 0.7, 1.05, 1.5].some((k) => t > k && t < k + 0.08) }),
    captures: [{ at: 1.74, name: 'finisher_ready' }, { at: 2.33, name: 'finisher' }, { strip: [1.8, 2.75, 6], name: 'finisher_strip' }],
  },
  perfect_dodge: {
    desc: 'Roll into a wraith strike at the last moment: perfect dodge (간파) slow-mo, jade afterimage, counter prompt.',
    setup: (g) => {
      prep(g, 13);
      place(g, 0, 0.0, 2.2, { state: 'windup', t: -0.25, token: false });
      place(g, 0, 1.3, 4.0);
      g.cam.setOrbit(g.player.yaw + Math.PI + 0.7, 0.22, true);
    },
    script: (t) => ({ dodge: t > 0.62 && t < 0.7, attack: t > 1.4 && t < 1.46, move: { x: t > 0.55 && t < 0.75 ? -0.9 : 0, y: t > 0.55 && t < 0.75 ? 0.4 : 0 } }),
    captures: [{ at: 0.5, name: 'windup' }, { at: 0.8, name: 'perfect_dodge' }, { at: 1.3, name: 'counter_ready' }, { at: 1.95, name: 'counter' }],
  },
  combo: {
    desc: 'Motion strip of the 3-hit combo (slash ribbon, hit-stop, knockback, dissolve).',
    setup: (g) => gameScenarios.combat.setup(g),
    script: (t) => gameScenarios.combat.script(t),
    captures: [{ strip: [0.7, 1.95, 8], name: 'combo_strip' }],
  },
  upgrade: {
    desc: 'Level-up blessing cards (3 random, rarity frames, stacks).',
    setup: (g) => {
      const G = prep(g, 21);
      G.run.level = 3; G.run.shardsTotal = 31; G.run.kills = 12; G.run.time = 140;
      grant(G, ['edge', 'gale']);
      place(g, 0, 0.6, 3.5); place(g, 1, -0.9, 4.5);
    },
    script: (() => { const o = once(); return (t) => { if (t > 0.3 && o('lv')) { const G = window.__game.game; G.addShards(G.xpNeed() - G.run.xp); } return {}; }; })(),
    captures: [{ at: 1.6, name: 'upgrade' }],
  },
  hud: {
    desc: 'Mid-run HUD: level, HP, XP, shards, lantern objective + marker, blessings, aura.',
    setup: (g) => {
      const G = prep(g, 31);
      G.run.level = 4; G.run.xp = 9; G.run.shardsTotal = 58; G.run.kills = 21; G.run.time = 233;
      grant(G, ['edge', 'edge', 'flame', 'jade', 'pull']);
      G.combat.st.hp = G.stats.maxHp * 0.64;
      const l = G.lanterns.list[0]; l.lit = true; l.progress = 1; l.litT = 9;
      place(g, 0, 0.5, 3.4); place(g, 0, -0.6, 4.2); place(g, 2, 0.15, 10);
      g.cam.setOrbit(g.player.yaw + Math.PI, 0.22, true);
    },
    script: (t) => ({ move: { x: 0, y: t < 1.0 ? 0.6 : 0 } }),
    captures: [{ at: 1.6, name: 'hud' }],
  },
  lantern: {
    desc: 'Lighting a stone lantern: channel ring, then the lit payoff (flame, beam, shockwave, toast).',
    setup: (g) => lanternSetup(g, 60),
    script: (t) => ({ interact: t < 1.6 }),
    captures: [{ at: 0.45, name: 'lantern' }, { at: 2.1, name: 'lantern_lit' }],
  },
  lantern_locked: {
    desc: 'At a lantern without enough light shards: the locked prompt badge above the lantern.',
    setup: (g) => lanternSetup(g, 20),
    captures: [{ at: 0.9, name: 'lantern_locked' }],
  },
  boss_fight: {
    desc: 'Guardian of the Eclipse descends into the arena; boss bar; attack telegraph.',
    setup: (g) => bossSetup(g),
    script: (t) => ({ attack: t > 5.0 && Math.floor(t * 6) % 2 === 0, move: { x: 0, y: t > 4.0 && t < 5.0 ? 0.6 : 0 } }),
    captures: [{ at: 2.2, name: 'boss_intro' }, { at: 6.4, name: 'boss_fight' }],
  },
  victory: {
    desc: 'Boss falls: slow-mo, eclipse breaks (game:state victory), results panel.',
    setup: (g) => bossSetup(g),
    script: (t) => {
      const G = window.__game && window.__game.game;
      if (G && t > 4.2 && G.state === 'boss' && G.boss.alive !== false) { try { G.boss.takeDamage(G.boss.maxHp, g0(G)); } catch {} }
      return {};
    },
    captures: [{ at: 5.75, name: 'victory_moment' }, { at: 7.2, name: 'victory_shatter' }, { at: 8.5, name: 'victory_break' }, { at: 11.0, name: 'victory' }],
  },
  defeat: {
    desc: 'Knight falls: collapse, desaturation, 쓰러졌다 panel.',
    setup: (g) => {
      const G = prep(g, 51);
      G.run.level = 3; G.run.shardsTotal = 27; G.run.kills = 14; G.run.time = 188;
      grant(G, ['blood', 'wind']);
      place(g, 0, 0.3, 2.2); place(g, 0, -1.2, 2.8); place(g, 1, 2.2, 3.6);
    },
    script: (() => { const o = once(); return (t) => { const G = window.__game && window.__game.game; if (G && t > 0.8 && o('die')) { G.combat.st.iframes = 0; G.hurtPlayer(9999, G.player.position.x + 1, G.player.position.z + 1); } return {}; }; })(),
    captures: [{ at: 1.75, name: 'defeat_moment' }, { at: 4.4, name: 'defeat' }],
  },
};
const g0 = (G) => G.player.position;
