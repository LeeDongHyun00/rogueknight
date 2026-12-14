// Knight character: GLB loading, speed-driven locomotion blending, RunStop, combat one-shots (play),
// sword draw/sheathe handling, hit flash, procedural lean and spring-bone secondary motion
// (cape, plume, skirt, pendant tassel). See docs/CONTRACTS.md.
// Asset source: blender/build_knight.py -> public/assets/knight.glb.
// Deterministic: only dt / ctx.time are used (no wall clock).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const URL = '/assets/knight.glb';
// Authored in-place speeds (m/s) of the locomotion clips (see build_knight.py: WALK / RUN gaits).
const AUTHORED = { Walk: 1.7, Run: 5.5 };
const FIXED_H = 1 / 120; // spring-bone substep
// Combat timing, mirrored from build_knight.py (ATTACK_HIT, T_DRAW, T_SHEATHED).
const HIT_TIME = { Attack1: 0.28, Attack2: 0.25, Attack3: 0.36, Finisher: 0.60 };
const ONE_SHOTS = ['Attack1', 'Attack2', 'Attack3', 'Finisher', 'Dodge', 'Hit', 'Die'];
const T_DRAW = 0.13; // Attack1: the hand closes on the hilt and the sword leaves the scabbard
const T_SHEATHED = 0.48; // Sheathe: the guard reaches the scabbard mouth
const LINGER = 2.4; // seconds the sword stays drawn after the last attack before it is sheathed
const ARM_R = ['shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R'];
const END_FADE = 0.18; // one-shot -> locomotion fade

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Spring chain definitions: bone names from the head (anchored) to an end marker.
const seq = (pre, n, end) => [...Array.from({ length: n }, (_, i) => `${pre}${String(i + 1).padStart(2, '0')}`), end];
const CHAIN_DEFS = [
  // heavy wool cape: first link pinned to the shoulders (kinematic), low drag per mass, strong damping,
  // lift limited against world-down (no flags/balloon), bend limit between links (no kinks)
  ...['LL', 'L', 'R', 'RR'].map((c) => ({ id: 'cape' + c, group: 'cape', names: seq(`cape_${c}_`, 5, `cape_${c}_end`), stiff: 11, drag: 1.15, grav: 1.0, wind: 0.35, maxAngle: 0.95, damping: 0.975, pinned: 2, maxLift: 1.05, maxBend: 0.55, maxSide: 0.42 })),
  { id: 'plume', group: 'plume', names: seq('plume_', 6, 'plume_end'), stiff: 24, drag: 1.5, grav: 0.8, wind: 0.8, maxAngle: 0.95, damping: 0.968 },
  ...['FL', 'FR', 'L', 'R', 'BL', 'BR', 'B'].map((c) => ({ id: 'skirt' + c, group: 'skirt', names: seq(`skirt_${c}_`, 2, `skirt_${c}_end`), stiff: 42, drag: 0.8, grav: 0.5, wind: 0.25, maxAngle: 0.55, damping: 0.955 })),
  { id: 'tassel', group: 'tassel', names: seq('tassel_', 2, 'tassel_end'), stiff: 30, drag: 1.0, grav: 1.0, wind: 0.4, maxAngle: 1.3, damping: 0.97 },
];
// Capsule colliders: [boneA, offsetA, boneB, offsetB, r0, r1, groups]. Offsets in the knight's local frame
// (x = left, y = up, z = forward), added to the bone's world position.
const COLLIDERS = [
  ['hips', [0, 0.0, 0.0], 'neck', [0, -0.04, -0.01], 0.15, 0.13, ['cape', 'plume']],
  ['hips', [0, -0.08, -0.03], 'hips', [0, -0.55, -0.06], 0.19, 0.30, ['cape']],
  ['skirt_B_01', [0, 0, 0], 'skirt_B_end', [0, 0, 0], 0.07, 0.09, ['cape']],
  ['skirt_BL_01', [0, 0, 0], 'skirt_BL_end', [0, 0, 0], 0.07, 0.09, ['cape']],
  ['skirt_BR_01', [0, 0, 0], 'skirt_BR_end', [0, 0, 0], 0.07, 0.09, ['cape']],
  ['skirt_L_01', [0, 0, 0], 'skirt_L_end', [0, 0, 0], 0.06, 0.08, ['cape']],
  ['skirt_R_01', [0, 0, 0], 'skirt_R_end', [0, 0, 0], 0.06, 0.08, ['cape']],
  ['scabbard', [0, 0, 0], 'scabbard', [0.183, -0.62, -0.385], 0.045, 0.045, ['cape']],
  ['head', [0, 0.06, 0.0], 'head', [0, 0.16, 0.0], 0.13, 0.11, ['plume']],
  ['spine_03', [0.16, 0.0, 0.0], 'spine_03', [-0.16, 0.0, 0.0], 0.15, 0.15, ['plume', 'cape']],
  ['thigh_L', [0, 0, 0], 'shin_L', [0, 0, 0], 0.11, 0.095, ['cape', 'skirt', 'tassel']],
  ['thigh_R', [0, 0, 0], 'shin_R', [0, 0, 0], 0.11, 0.095, ['cape', 'skirt', 'tassel']],
  ['shin_L', [0, 0, 0], 'foot_L', [0, 0, 0], 0.085, 0.07, ['cape', 'skirt']],
  ['shin_R', [0, 0, 0], 'foot_R', [0, 0, 0], 0.085, 0.07, ['cape', 'skirt']],
];

const smooth01 = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };

export async function createCharacter(ctx) {
  const { scene, renderer } = ctx;
  // knight.glb is meshopt-compressed + quantized (blender/build_knight.py -> glTF-Transform optimize)
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(URL); // throws on failure -> main.js falls back to the stub
  const model = gltf.scene;
  const root = new THREE.Group();
  root.name = 'Knight';
  const pivot = new THREE.Group();
  pivot.name = 'KnightPivot';
  root.add(pivot);
  pivot.add(model);

  // ---------------------------------------------------------------- materials
  const ownEnv = scene.environment ? null : makeEnvironment(renderer);
  const materials = new Set();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // skinned bounds do not follow the animation
    materials.add(o.material);
  });
  for (const m of materials) {
    if (m.name === 'M_Visor') {
      m.emissive.set(0x6fe3c0);
      m.emissiveIntensity = 4.5;
      m.color.set(0x020504);
    }
    if (m.name === 'M_Cloth' || m.name === 'M_Plume') {
      m.alphaTest = 0.5;
      m.transparent = false;
      m.side = THREE.DoubleSide;
      m.shadowSide = THREE.DoubleSide;
    }
    if (m.name === 'M_Plume') {
      m.color.setRGB(1.05, 1.03, 1.0);
      // hair cards carry volumetric (outward) normals: do not flip them on back faces
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
          THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
      };
      m.customProgramCacheKey = () => 'knight-plume';
    }
    if (ownEnv) { m.envMap = ownEnv; m.envMapIntensity = m.name === 'M_Gold' ? 1.1 : 0.9; }
    m.needsUpdate = true;
  }

  // ---------------------------------------------------------------- bones
  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const bone = (n) => bones[n] || bones[THREE.PropertyBinding.sanitizeNodeName(n)];

  // ---------------------------------------------------------------- animation
  const mixer = new THREE.AnimationMixer(model);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  for (const n of ['Idle', 'Walk', 'Run', 'RunStop']) if (!clips[n]) throw new Error(`knight.glb: missing clip ${n}`);
  const actions = {};
  const mkAction = (clip, loop) => {
    const a = mixer.clipAction(clip);
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = 0; // times are driven manually (phase sync / one-shot clocks)
    a.setEffectiveWeight(0);
    a.play();
    return a;
  };
  for (const [name, clip] of Object.entries(clips)) {
    if (ONE_SHOTS.includes(name) || name === 'Sheathe') continue;
    actions[name] = mkAction(clip, name !== 'RunStop' && name !== 'RunStopR');
  }
  // one-shots get two action instances each so a clip can cross-fade into itself (Attack1 -> Attack1)
  const shotActions = {};
  for (const name of ONE_SHOTS) {
    if (!clips[name]) continue;
    shotActions[name] = [mkAction(clips[name], false), mkAction(clips[name].clone(), false)];
  }
  // Sheathe is layered on the right arm only (carry pose while the sword is drawn, then the sheathing move)
  const armTrack = (t) => ARM_R.some((b) => t.name.startsWith(THREE.PropertyBinding.sanitizeNodeName(b) + '.'));
  const sheatheAction = clips.Sheathe ? mkAction(new THREE.AnimationClip('SheatheArm', clips.Sheathe.duration, clips.Sheathe.tracks.filter(armTrack)), false) : null;
  const clipInfo = {};
  for (const name of ONE_SHOTS) if (clips[name]) clipInfo[name] = { duration: clips[name].duration, hit: HIT_TIME[name] ?? null };
  const stride = {
    Walk: AUTHORED.Walk * clips.Walk.duration,
    Run: AUTHORED.Run * clips.Run.duration,
  };

  const loco = { speed: 0, speedNorm: 0, state: 'idle', turnRate: 0, accel: 0, grounded: true };
  const st = {
    speed: 0, phase: 0, idleT: 0, runW: 0, moveW: 0,
    prevYaw: null, yawRate: 0, prevSpeed: 0, accel: 0, sawStopState: false,
    stop: null, // { name, t, w, cancel }
    bank: 0, lean: 0,
    shots: [], // active one-shots: { name, action, t, w, fade, outFade, ts, out, hold, done, resolve }
    shotW: 0,
    dead: false,
    pin: 0, // spring chains follow the animation during rolls
  };
  // sword: 'drawn' -> the weapon bone is driven from grip_R (in the right fist); otherwise the clips keep it
  // in the scabbard. ow = override weight (smooth hand-over), carry = right-arm layer weight.
  const weap = { drawn: false, pendingDraw: null, ow: 0, linger: 0, carry: 0, sheathe: null };
  const flashSt = { color: new THREE.Color(), t: 0, dur: 0 };

  // ---------------------------------------------------------------- spring bones
  const chains = CHAIN_DEFS.map((d) => {
    const bs = d.names.map(bone);
    if (bs.some((b) => !b)) return null;
    const n = bs.length;
    return { ...d, bones: bs, n, pos: Array.from({ length: n }, () => new THREE.Vector3()), prev: Array.from({ length: n }, () => new THREE.Vector3()), anim: Array.from({ length: n }, () => new THREE.Vector3()), len: bs.map((b, i) => (i === 0 ? 0 : b.position.length())) };
  }).filter(Boolean);
  const capeChains = ['capeLL', 'capeL', 'capeR', 'capeRR'].map((id) => chains.find((c) => c.id === id)).filter(Boolean);
  const colliders = COLLIDERS.map(([ba, oa, bb, ob, r0, r1, groups]) => ({ a: bone(ba), oa: new THREE.Vector3(...oa), b: bone(bb), ob: new THREE.Vector3(...ob), r0, r1, groups: new Set(groups), A: new THREE.Vector3(), B: new THREE.Vector3() })).filter((c) => c.a && c.b);
  let springInit = false;
  const lastRootPos = new THREE.Vector3();

  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qpi = new THREE.Quaternion();
  const gravity = new THREE.Vector3(0, -9.81, 0);
  const wind = new THREE.Vector3();
  const pivotQ = new THREE.Quaternion();

  function captureAnimated() {
    for (const c of chains) for (let i = 0; i < c.n; i++) c.bones[i].getWorldPosition(c.anim[i]);
    pivot.getWorldQuaternion(pivotQ);
    for (const k of colliders) {
      k.a.getWorldPosition(k.A).add(_v.copy(k.oa).applyQuaternion(pivotQ));
      k.b.getWorldPosition(k.B).add(_v.copy(k.ob).applyQuaternion(pivotQ));
    }
  }

  function resetSprings() {
    for (const c of chains) for (let i = 0; i < c.n; i++) { c.pos[i].copy(c.anim[i]); c.prev[i].copy(c.anim[i]); }
  }

  function collide(p, group) {
    for (const k of colliders) {
      if (!k.groups.has(group)) continue;
      _d.subVectors(k.B, k.A);
      const L2 = _d.lengthSq();
      const t = L2 > 1e-8 ? clamp(_w.subVectors(p, k.A).dot(_d) / L2, 0, 1) : 0;
      _t.copy(k.A).addScaledVector(_d, t);
      const r = k.r0 + (k.r1 - k.r0) * t;
      _w.subVectors(p, _t);
      const dist = _w.length();
      if (dist < r && dist > 1e-6) p.copy(_t).addScaledVector(_w, r / dist);
    }
  }

  const _down = new THREE.Vector3(), _side = new THREE.Vector3(), _prevDir = new THREE.Vector3();
  function constrainChain(c) {
    const p0 = c.pinned || 1;
    for (let i = 1; i < p0; i++) { c.pos[i].copy(c.anim[i]); c.prev[i].copy(c.anim[i]); }
    for (let i = p0; i < c.n; i++) {
      const head = c.pos[i - 1];
      _d.subVectors(c.pos[i], head);
      let len = _d.length();
      if (len < 1e-6) { _d.subVectors(c.anim[i], c.anim[i - 1]); len = _d.length() || 1; }
      _d.multiplyScalar(1 / len);
      // angular limit relative to the animated direction
      _t.subVectors(c.anim[i], c.anim[i - 1]).normalize();
      const cos = clamp(_d.dot(_t), -1, 1);
      const ang = Math.acos(cos);
      if (ang > c.maxAngle) {
        _w.copy(_d).addScaledVector(_t, -cos).normalize();
        _d.copy(_t).multiplyScalar(Math.cos(c.maxAngle)).addScaledVector(_w, Math.sin(c.maxAngle));
      }
      if (c.maxBend && i >= 2) {
        // limit the kink against the previous link
        _prevDir.subVectors(c.pos[i - 1], c.pos[i - 2]).normalize();
        const cb = clamp(_d.dot(_prevDir), -1, 1);
        if (Math.acos(cb) > c.maxBend) {
          _w.copy(_d).addScaledVector(_prevDir, -cb).normalize();
          _d.copy(_prevDir).multiplyScalar(Math.cos(c.maxBend)).addScaledVector(_w, Math.sin(c.maxBend));
        }
      }
      if (c.maxLift) {
        // heavy cloth: never lifts beyond maxLift from hanging straight down (world), and swings
        // sideways (in the knight's lateral axis) at most maxSide from the animated plane
        _down.set(0, -1, 0);
        const cd = clamp(_d.dot(_down), -1, 1);
        if (Math.acos(cd) > c.maxLift) {
          _w.copy(_d).addScaledVector(_down, -cd).normalize();
          _d.copy(_down).multiplyScalar(Math.cos(c.maxLift)).addScaledVector(_w, Math.sin(c.maxLift));
        }
        if (c.maxSide) {
          _side.set(1, 0, 0).applyQuaternion(pivotQ);
          const sd = _d.dot(_side) - _t.dot(_side);
          const lim = Math.sin(c.maxSide);
          if (Math.abs(sd) > lim) { _d.addScaledVector(_side, (Math.sign(sd) * lim) - sd).normalize(); }
        }
      }
      c.pos[i].copy(head).addScaledVector(_d, c.len[i]);
    }
  }

  function stepSprings(h, time) {
    // wind: slow gusts plus flutter, world space
    const g = 0.75 + 0.45 * Math.sin(time * 0.83) + 0.3 * Math.sin(time * 2.1 + 1.3) + 0.15 * Math.sin(time * 5.3);
    wind.set(0.85, 0, 0.45).normalize().multiplyScalar(g * 0.75);
    for (const c of chains) {
      c.pos[0].copy(c.anim[0]); c.prev[0].copy(c.anim[0]);
      for (let i = c.pinned || 1; i < c.n; i++) {
        const p = c.pos[i], q = c.prev[i];
        _v.subVectors(p, q).multiplyScalar(c.damping); // displacement this step (velocity * h)
        const flutter = 1 + 0.35 * Math.sin(time * 6.1 + i * 1.7 + c.n);
        // acceleration
        _w.copy(gravity).multiplyScalar(c.grav)
          .addScaledVector(_t.subVectors(c.anim[i], p), c.stiff)
          .addScaledVector(_d.copy(wind).multiplyScalar(c.wind * flutter).addScaledVector(_v, -1 / h), c.drag);
        q.copy(p);
        p.add(_v).addScaledVector(_w, h * h);
      }
    }
    for (let it = 0; it < 2; it++) {
      for (const c of chains) {
        constrainChain(c);
        for (let i = 1; i < c.n; i++) collide(c.pos[i], c.group);
      }
      // keep cape columns from drifting apart (soft lateral distance constraints)
      for (let k = 0; k + 1 < capeChains.length; k++) {
        const a = capeChains[k], b = capeChains[k + 1];
        for (let i = 1; i < a.n; i++) {
          const rest = _t.subVectors(a.anim[i], b.anim[i]).length();
          _d.subVectors(a.pos[i], b.pos[i]);
          const cur = _d.length() || 1e-6;
          const corr = (cur - rest) / cur * 0.45;
          a.pos[i].addScaledVector(_d, -corr);
          b.pos[i].addScaledVector(_d, corr);
        }
      }
    }
    for (const c of chains) constrainChain(c);
    const gy = root.position.y + 0.02;
    for (const c of chains) for (let i = 1; i < c.n; i++) if (c.pos[i].y < gy) c.pos[i].y = gy;
  }

  function applySprings() {
    for (const c of chains) {
      for (let i = 0; i < c.n - 1; i++) {
        const b = c.bones[i], child = c.bones[i + 1];
        b.updateWorldMatrix(false, false);
        b.getWorldPosition(_v);
        _w.copy(child.position).applyMatrix4(b.matrixWorld).sub(_v).normalize();
        _d.subVectors(c.pos[i + 1], _v).normalize();
        _q.setFromUnitVectors(_w, _d);
        b.parent.getWorldQuaternion(_qp);
        _qpi.copy(_qp).invert();
        _q.premultiply(_qpi).multiply(_qp); // world delta -> parent space
        b.quaternion.premultiply(_q);
        b.updateWorldMatrix(false, false);
      }
      c.bones[c.n - 1].updateWorldMatrix(false, false);
    }
  }

  function rotateBoneWorld(b, axisWorld, angle) {
    if (!b || Math.abs(angle) < 1e-5) return;
    _q.setFromAxisAngle(axisWorld, angle);
    b.parent.getWorldQuaternion(_qp);
    _qpi.copy(_qp).invert();
    _q.premultiply(_qpi).multiply(_qp);
    b.quaternion.premultiply(_q);
  }

  // ---------------------------------------------------------------- one-shots
  function play(name, opts = {}) {
    const pair = shotActions[name];
    if (!pair || (st.dead && name !== 'Die')) return Promise.resolve(false);
    const fade = Math.max(0.01, opts.fade ?? 0.08);
    const ts = opts.timeScale ?? opts.speed ?? 1;
    // whatever is playing cross-fades out over the new clip's fade-in
    let busy = null;
    for (const o of st.shots) {
      if (!o.out) { o.out = true; o.outFade = fade; if (!o.done) { o.done = true; o.resolve(false); } }
      if (o.name === name) busy = o.action;
    }
    const action = busy === pair[0] ? pair[1] : pair[0];
    st.shots = st.shots.filter((o) => o.action !== action); // instance reused: drop its stale fade
    if (st.stop) st.stop.cancel = true;
    const shot = { name, action, t: 0, w: 0, r: 0, fade, outFade: END_FADE, ts, out: false, hold: name === 'Die', done: false, resolve: null };
    const promise = new Promise((resolve) => { shot.resolve = resolve; });
    st.shots.push(shot);
    if (name.startsWith('Attack') || name === 'Finisher') {
      weap.linger = 0;
      if (weap.sheathe && weap.drawn) weap.sheathe = null; // interrupt a sheathe that has not finished
      if (!weap.drawn) {
        if (name === 'Attack1') weap.pendingDraw = shot; // drawn when the hand closes on the hilt
        else weap.drawn = true; // combo entered mid-way: the clip snaps the sword to the hand
      }
    }
    return promise;
  }

  function updateShots(dt) {
    let total = 0;
    for (const o of st.shots) {
      const dur = o.action.getClip().duration;
      o.t = Math.min(o.t + dt * o.ts, dur);
      o.action.time = o.t;
      if (!o.done && o.t >= dur) { o.done = true; o.resolve(true); }
      if (!o.out && !o.hold && o.t >= dur - END_FADE * Math.max(0.5, o.ts)) { o.out = true; o.outFade = END_FADE; }
      // linear progress, smoothstep weight: no velocity jump at the start / end of a cross-fade
      o.r = o.out ? Math.max(0, o.r - dt / o.outFade) : Math.min(1, o.r + dt / o.fade);
      o.w = o.r * o.r * (3 - 2 * o.r);
      if (o === weap.pendingDraw) {
        if (o.out) weap.pendingDraw = null;
        else if (o.t >= T_DRAW) { weap.drawn = true; weap.ow = 1; weap.pendingDraw = null; }
      }
    }
    st.shots = st.shots.filter((o) => o.r > 0 || !o.out);
    for (const o of st.shots) total += o.w;
    const norm = total > 1 ? 1 / total : 1;
    for (const [, pair] of Object.entries(shotActions)) for (const a of pair) a.setEffectiveWeight(0);
    for (const o of st.shots) o.action.setEffectiveWeight(o.w * norm);
    st.shotW = Math.min(1, total);
    return st.shotW;
  }

  // Right-arm sword layer: carry pose while drawn, then the sheathing move once the knight is idle again.
  function updateSwordLayer(dt, shotW) {
    const attacking = st.shots.some((o) => !o.out && o.name.startsWith('Attack'));
    if (weap.drawn && !attacking && !st.dead) weap.linger += dt;
    if (weap.drawn && !weap.sheathe && weap.linger > LINGER && shotW < 0.05 && !st.dead) weap.sheathe = { t: 0 };
    let target = weap.drawn ? 1 : 0;
    if (weap.sheathe) {
      const S = weap.sheathe;
      S.t += dt;
      if (S.t >= T_SHEATHED && weap.drawn) weap.drawn = false;
      target = S.t < sheatheAction.getClip().duration - 0.12 ? 1 : 0;
      if (S.t >= sheatheAction.getClip().duration) weap.sheathe = null;
    }
    weap.carry = clamp(weap.carry + (target > weap.carry ? dt / 0.15 : -dt / 0.15), 0, 1);
    weap.ow = clamp(weap.ow + (weap.drawn ? dt / 0.1 : -dt / 0.12), 0, 1);
    if (!sheatheAction) return;
    sheatheAction.time = weap.sheathe ? Math.min(weap.sheathe.t, sheatheAction.getClip().duration) : 0;
    const f = Math.min(0.97, weap.carry * (1 - shotW));
    sheatheAction.setEffectiveWeight(f / (1 - f)); // mixer normalises: share of the arm = f
  }

  const _m = new THREE.Matrix4(), _mp = new THREE.Vector3(), _ms = new THREE.Vector3(), _mq = new THREE.Quaternion();
  function applyWeaponOverride() {
    if (!weaponBone || !gripBone || weap.ow <= 0) return;
    root.updateMatrixWorld(true);
    _m.copy(weaponBone.parent.matrixWorld).invert().multiply(gripBone.matrixWorld);
    _m.decompose(_mp, _mq, _ms);
    weaponBone.position.lerp(_mp, weap.ow);
    weaponBone.quaternion.slerp(_mq, weap.ow);
    weaponBone.updateMatrixWorld(true);
  }

  function updateFlash(dt) {
    if (flashSt.t <= 0 && !flashSt.active) return;
    flashSt.t = Math.max(0, flashSt.t - dt);
    const k = flashSt.dur > 0 ? flashSt.t / flashSt.dur : 0;
    for (const m of materials) {
      if (m.name === 'M_Visor' || !m.emissive) continue;
      m.emissive.copy(flashSt.color);
      m.emissiveIntensity = 0.5 * k * k;
    }
    flashSt.active = flashSt.t > 0;
  }

  // ---------------------------------------------------------------- locomotion update
  function startStop() {
    // choose the variant whose planted foot matches the current run phase (phase 0 = left contact)
    const ph = st.phase % 1;
    const name = (ph < 0.25 || ph >= 0.75 || !actions.RunStopR) ? 'RunStop' : 'RunStopR';
    st.stop = { name, t: 0, w: 0, r: 0, cancel: false };
    // RunStop ends on Idle frame 0: run the idle clock so it reaches 0 exactly when the stop ends
    st.idleT = -actions[name].getClip().duration;
  }

  function updateLocomotion(dt) {
    const speed = Math.max(0, loco.speed || 0);
    // measured signals (used when the controller does not provide them)
    const yaw = root.rotation.y;
    if (st.prevYaw === null) st.prevYaw = yaw;
    const yr = dt > 0 ? wrapAngle(yaw - st.prevYaw) / dt : 0;
    st.prevYaw = yaw;
    st.yawRate = damp(st.yawRate, yr, 10, dt);
    const acc = dt > 0 ? (speed - st.prevSpeed) / dt : 0;
    st.prevSpeed = speed;
    st.accel = damp(st.accel, acc, 12, dt);
    const turnRate = loco.turnRate ? loco.turnRate : st.yawRate;
    const accel = loco.accel ? loco.accel : st.accel;

    st.speed = damp(st.speed, speed, 14, dt);
    const s = st.speed;
    st.moveW = smooth(0.05, 0.55, s);
    st.runW = smooth(2.3, 4.3, s);
    const strideLen = stride.Walk + (stride.Run - stride.Walk) * st.runW;
    st.phase = (st.phase + (s * dt) / strideLen) % 1;

    // RunStop trigger: explicit 'stop' state, or (fallback) a hard deceleration out of a run
    if (loco.state === 'stop') st.sawStopState = true;
    const wantsStop = loco.state === 'stop' || (!st.sawStopState && st.runW > 0.55 && st.accel < -7 && speed < st.speed);
    if (!st.stop && wantsStop && st.runW > 0.4 && st.shotW < 0.5) startStop();
    if (st.stop) {
      const S = st.stop, a = actions[S.name], dur = a.getClip().duration;
      S.t += dt;
      // cancel if the knight speeds up again (or settles into a walk)
      if ((loco.state === 'run' || loco.state === 'walk') && S.t > 0.15 && accel > -1.5 && speed > 0.9) S.cancel = true;
      const fadeOut = S.cancel || S.t > dur - 0.16;
      if (fadeOut && !S.fading) S.fading = true;
      S.r = fadeOut ? Math.max(0, S.r - dt / 0.16) : Math.min(1, S.r + dt / 0.12);
      S.w = S.r * S.r * (3 - 2 * S.r);
      a.time = Math.min(S.t, dur);
      if (fadeOut && S.r <= 0) st.stop = null;
    }
    st.idleT += dt;

    const sw = st.stop ? st.stop.w : 0;
    const shotW = updateShots(dt);
    const lw = 1 - shotW; // locomotion share
    const wIdle = (1 - st.moveW) * (1 - sw) * lw;
    const wWalk = st.moveW * (1 - st.runW) * (1 - sw) * lw;
    const wRun = st.moveW * st.runW * (1 - sw) * lw;
    const W = { Idle: wIdle, Walk: wWalk, Run: wRun, RunStop: 0, RunStopR: 0 };
    if (st.stop) W[st.stop.name] = sw * lw;
    for (const [name, a] of Object.entries(actions)) {
      a.setEffectiveWeight(W[name] || 0);
      if (name === 'Walk' || name === 'Run') a.time = st.phase * a.getClip().duration;
      else if (name === 'Idle') { const D = a.getClip().duration; a.time = ((st.idleT % D) + D) % D; }
    }
    updateSwordLayer(dt, shotW);
    mixer.update(dt);

    // procedural lean: bank into turns (whole body, pivot at the feet) + accel lean (spine)
    const bankT = clamp(-turnRate * s * 0.05, -0.22, 0.22) * (1 - st.shotW);
    st.bank = damp(st.bank, bankT, 6, dt);
    const leanT = clamp(accel * 0.012, -0.10, 0.10) * (1 - sw * 0.7) * (1 - st.shotW);
    st.lean = damp(st.lean, leanT, 5, dt);
    // visual yaw follows the controller's yaw through a critically damped filter (no one-frame whip
    // when a turn starts or a pivot snaps); a few frames of lag at most
    if (st.vyaw === undefined) { st.vyaw = yaw; st.vyawV = 0; }
    const ey = wrapAngle(yaw - st.vyaw);
    if (Math.abs(ey) > 2.6) { st.vyaw = yaw - Math.sign(ey) * 2.6; }
    const omy = 26;
    st.vyawV += (omy * omy * wrapAngle(yaw - st.vyaw) - 2 * omy * st.vyawV) * dt;
    st.vyaw += st.vyawV * dt;
    pivot.rotation.set(0, wrapAngle(st.vyaw - yaw), st.bank);
    pivot.updateMatrixWorld(true);
    _v.set(1, 0, 0).applyQuaternion(pivot.getWorldQuaternion(_qp));
    rotateBoneWorld(bone('spine_01'), _v, st.lean * 0.6);
    rotateBoneWorld(bone('spine_02'), _v, st.lean * 0.4);
    updateFootIK(dt);
  }

  // ---------------------------------------------------------------- foot IK / foot locking
  // Terrain-aware two-bone leg IK. The authored sole height (ankle above the animated root plane) is
  // kept relative to the terrain under each foot; during stance the ankle is locked to the world point
  // where it touched down, so blends, banking and speed mismatch cannot make the planted foot drift.
  // Hips drop when a foot needs to reach further down (slopes). Terrain: the world's heightAt.
  const legs = ['L', 'R'].map((sd) => ({
    sd, thigh: bone('thigh_' + sd), shin: bone('shin_' + sd), foot: bone('foot_' + sd),
    lock: new THREE.Vector3(), cur: new THREE.Vector3(), locked: false, w: 0, ankleRest: 0, prevA: new THREE.Vector3(), hasPrev: false, va: 0,
  })).filter((l) => l.thigh && l.shin && l.foot);
  model.updateMatrixWorld(true);
  for (const l of legs) l.ankleRest = l.foot.getWorldPosition(_v).y - model.getWorldPosition(_w).y;
  const ik = { drop: 0, y: null, vy: 0 };
  const _H = new THREE.Vector3(), _K = new THREE.Vector3(), _A = new THREE.Vector3(), _T = new THREE.Vector3();
  const _fq = new THREE.Quaternion(), _ax = new THREE.Vector3();
  function terrainY(x, z) {
    const w = ctx.world || (typeof window !== 'undefined' && window.__game && window.__game.world);
    const y = w && w.heightAt ? w.heightAt(x, z) : NaN;
    return Number.isFinite(y) ? y : root.position.y;
  }
  function solveLeg(l, T) {
    l.thigh.getWorldPosition(_H); l.shin.getWorldPosition(_K); l.foot.getWorldPosition(_A);
    l.foot.getWorldQuaternion(_fq);
    const a = _H.distanceTo(_K), b = _K.distanceTo(_A);
    const d = clamp(_H.distanceTo(T), Math.abs(a - b) + 1e-3, (a + b) * 0.9995);
    _v.subVectors(_K, _H); _w.subVectors(_A, _K);
    _ax.crossVectors(_v, _w);
    if (_ax.lengthSq() < 1e-10) _ax.set(1, 0, 0).applyQuaternion(pivotQ); else _ax.normalize();
    const cosC = clamp(-_v.dot(_w) / (a * b), -1, 1);
    const cosD = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
    const phi = Math.acos(cosC) - Math.acos(cosD);
    if (Math.abs(phi) > 1e-5) { rotateBoneWorld(l.shin, _ax, phi); l.shin.updateMatrixWorld(true); }
    l.foot.getWorldPosition(_A);
    _v.subVectors(_A, _H).normalize(); _w.subVectors(T, _H).normalize();
    _q.setFromUnitVectors(_v, _w);
    l.thigh.parent.getWorldQuaternion(_qp); _qpi.copy(_qp).invert();
    _q.premultiply(_qpi).multiply(_qp);
    l.thigh.quaternion.premultiply(_q);
    l.thigh.updateMatrixWorld(true);
    // keep the authored foot orientation in world space
    l.foot.parent.getWorldQuaternion(_qp);
    l.foot.quaternion.copy(_qp.invert().multiply(_fq));
    l.foot.updateMatrixWorld(true);
  }
  function updateFootIK(dt) {
    if (!legs.length) return;
    // the root follows a piecewise-linear terrain: smooth its vertical velocity kinks out of the body
    // (critically damped follower, a few mm of lag; the leg IK keeps the soles on the terrain)
    const ry = root.position.y;
    if (ik.y === null || Math.abs(ry - ik.y) > 0.5) { ik.y = ry; ik.vy = 0; }
    const om = 22;
    ik.vy += (om * om * (ry - ik.y) - 2 * om * ik.vy) * dt;
    ik.y += ik.vy * dt;
    pivot.position.y = ik.y - ry;
    pivot.getWorldQuaternion(pivotQ);
    model.updateMatrixWorld(true);
    const rootY = root.position.y;
    // rolls / death: feet leave the ground plane on purpose -> no locking
    const free = st.shots.reduce((m, o) => (o.name === 'Dodge' || o.name === 'Die' ? Math.max(m, o.w) : m), 0);
    let need = 0;
    for (const l of legs) {
      l.foot.getWorldPosition(_A);
      l.h = _A.y - rootY;                       // authored ankle height above the root's ground plane
      l.ty = terrainY(_A.x, _A.z) - rootY;      // terrain under the animated foot, relative to the root
      need = Math.min(need, l.ty);
    }
    ik.drop = damp(ik.drop, clamp(need, -0.3, 0), 12, dt);
    if (Math.abs(ik.drop) > 1e-4) {
      const hb = bone('hips');
      hb.getWorldPosition(_v); _v.y += ik.drop; hb.parent.worldToLocal(_v); hb.position.copy(_v);
      model.updateMatrixWorld(true);
    }
    for (const l of legs) {
      l.foot.getWorldPosition(_A);
      // horizontal speed of the animated (pre-IK) ankle in world space: ~0 during a matched stance
      l.va = l.hasPrev && dt > 0 ? Math.hypot(_A.x - l.prevA.x, _A.z - l.prevA.z) / dt : 99;
      l.prevA.copy(_A); l.hasPrev = true;
      const lift = l.h - l.ankleRest;           // 0 when the authored foot is flat on the ground
      const plant = (1 - smooth(0.012, 0.045, lift)) * (1 - free);
      // lock where the foot actually comes to rest (not while it is still sweeping in)
      if (plant > 0.6 && !l.locked && l.va < 3.0) {
        // lock where the foot is drawn right now (mid blend-out of a previous lock: no jump)
        l.locked = true;
        if (l.w > 0.01) l.lock.set(l.cur.x, 0, l.cur.z); else l.lock.set(_A.x, 0, _A.z);
        l.w = 1;
      }
      if (l.locked && (plant < 0.25 || Math.hypot(_A.x - l.lock.x, _A.z - l.lock.z) > 0.32)) { l.locked = false; l.r = 1; }
      if (!l.locked) { l.r = Math.max(0, (l.r || 0) - dt / 0.14); l.w = l.r * l.r * (3 - 2 * l.r); }
      _T.set(_A.x + (l.lock.x - _A.x) * l.w, 0, _A.z + (l.lock.z - _A.z) * l.w);
      l.cur.copy(_T);
      _T.y = terrainY(_T.x, _T.z) + l.h;
      if (_T.distanceToSquared(_A) > 1e-8) solveLeg(l, _T);
    }
  }

  function updateSprings(dt) {
    root.updateMatrixWorld(true);
    captureAnimated();
    const moved = lastRootPos.distanceTo(root.position);
    lastRootPos.copy(root.position);
    if (!springInit || moved > 3) {
      resetSprings();
      springInit = true;
      for (let i = 0; i < 90; i++) stepSprings(FIXED_H, ctx.time); // settle
    }
    const n = Math.max(1, Math.ceil(dt / FIXED_H - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) stepSprings(h, ctx.time + i * h);
    // rolls and the death fall: cloth follows the animated chain more closely so it cannot whip through the body
    const roll = st.shots.reduce((m, o) => (o.name === 'Dodge' ? Math.max(m, o.w * 0.9) : o.name === 'Die' ? Math.max(m, o.w * 0.6 * smooth01((o.t - 1.0) / 0.3)) : m), 0);
    st.pin = roll > st.pin ? roll : damp(st.pin, roll, 8, dt);
    if (st.pin > 0.01) {
      for (const c of chains) {
        if (c.group === 'skirt') continue;
        for (let i = 1; i < c.n; i++) { c.pos[i].lerp(c.anim[i], st.pin); c.prev[i].lerp(c.anim[i], st.pin); }
      }
    }
    applySprings();
  }

  // ---------------------------------------------------------------- sockets
  const weaponBone = bone('weapon');
  const gripBone = bone('grip_R');
  const tipBone = bone('weapon_tip');
  // sockets.weapon: at the guard, local +Y along the blade toward the tip (follows the sword in hand or sheath)
  const weaponSocket = new THREE.Object3D();
  weaponSocket.name = 'WeaponSocket';
  let weaponLength = 0.68;
  if (weaponBone) {
    weaponBone.add(weaponSocket);
    if (tipBone) {
      weaponLength = tipBone.position.length();
      weaponSocket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipBone.position.clone().normalize());
    }
  }
  for (const m of materials) if (m.emissive && m.name !== 'M_Visor') { m.emissive.set(0x000000); m.emissiveIntensity = 0; }

  const api = {
    root,
    sockets: { weapon: weaponBone ? weaponSocket : null, weaponLength, head: bone('head') || null },
    clipInfo, // { Attack1: { duration, hit }, ... } hit = seconds into the clip where the blade connects
    setLocomotion(o) { Object.assign(loco, o); },
    play,
    setDead(dead) {
      if (dead && !st.dead) {
        st.dead = true;
        weap.sheathe = null;
        return play('Die', { fade: 0.1 });
      }
      if (!dead && st.dead) {
        st.dead = false;
        for (const o of st.shots) { o.out = true; o.outFade = 0.25; o.hold = false; if (!o.done) { o.done = true; o.resolve(false); } }
        weap.drawn = false; weap.pendingDraw = null; weap.sheathe = null; weap.linger = 0;
        st.idleT = 0;
      }
      return Promise.resolve(true);
    },
    get isDead() { return st.dead; },
    get swordDrawn() { return weap.drawn; },
    flash(color = 0xffffff, seconds = 0.15) {
      flashSt.color.set(color);
      flashSt.dur = Math.max(1e-3, seconds);
      flashSt.t = flashSt.dur;
      flashSt.active = true;
    },
    update(dt) {
      dt = Math.min(Math.max(dt, 0), 0.1);
      if (ownEnv && scene.environment) { // a world environment appeared later: use it
        for (const m of materials) if (m.envMap === ownEnv) { m.envMap = null; m.needsUpdate = true; }
      }
      updateLocomotion(dt);
      applyWeaponOverride();
      updateSprings(dt);
      updateFlash(dt);
    },
    // debug / tooling
    mixer, actions, shotActions, bones, _state: st, _weapon: weap, _legs: legs, _ik: ik,
  };
  return api;
}

// Small procedural environment (warm horizon, cool zenith, low sun) so the steel reads as metal even
// when the world has not set scene.environment. Removed automatically once the world provides one.
function makeEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        float h = d.y;
        vec3 zen = vec3(0.07, 0.085, 0.14), hor = vec3(0.75, 0.52, 0.32), gnd = vec3(0.10, 0.085, 0.06);
        vec3 c = h > 0.0 ? mix(hor, zen, pow(smoothstep(0.0, 0.75, h), 0.6)) : mix(hor * 0.55, gnd, smoothstep(0.0, -0.35, h));
        float s = max(0.0, dot(d, normalize(vec3(-0.56, 0.62, -0.37))));
        c += vec3(1.0, 0.78, 0.5) * (pow(s, 40.0) * 6.0 + pow(s, 6.0) * 0.35);
        float r = max(0.0, dot(d, normalize(vec3(0.6, 0.25, 0.75))));
        c += vec3(0.35, 0.45, 0.6) * pow(r, 8.0) * 0.6;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat));
  const rt = pmrem.fromScene(envScene, 0.015);
  pmrem.dispose();
  mat.dispose();
  return rt.texture;
}
