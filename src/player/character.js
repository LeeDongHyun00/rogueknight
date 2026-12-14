// Knight character: GLB loading, speed-driven locomotion blending, RunStop, procedural lean and
// spring-bone secondary motion (cape, plume, skirt, pendant tassel). See docs/CONTRACTS.md.
// Asset source: blender/build_knight.py -> public/assets/knight.glb.
// Deterministic: only dt / ctx.time are used (no wall clock).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const URL = '/assets/knight.glb';
// Authored in-place speeds (m/s) of the locomotion clips (see build_knight.py: WALK / RUN gaits).
const AUTHORED = { Walk: 1.7, Run: 5.5 };
const FIXED_H = 1 / 120; // spring-bone substep

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Spring chain definitions: bone names from the head (anchored) to an end marker.
const seq = (pre, n, end) => [...Array.from({ length: n }, (_, i) => `${pre}${String(i + 1).padStart(2, '0')}`), end];
const CHAIN_DEFS = [
  ...['L', 'M', 'R'].map((c) => ({ id: 'cape' + c, group: 'cape', names: seq(`cape_${c}_`, 5, `cape_${c}_end`), stiff: 16, drag: 2.0, grav: 1.0, wind: 0.6, maxAngle: 1.35, damping: 0.985 })),
  { id: 'plume', group: 'plume', names: seq('plume_', 6, 'plume_end'), stiff: 38, drag: 1.6, grav: 0.7, wind: 0.8, maxAngle: 0.85, damping: 0.965 },
  ...['FL', 'FR', 'L', 'R', 'BL', 'BR', 'B'].map((c) => ({ id: 'skirt' + c, group: 'skirt', names: seq(`skirt_${c}_`, 2, `skirt_${c}_end`), stiff: 70, drag: 0.8, grav: 0.4, wind: 0.25, maxAngle: 0.9, damping: 0.95 })),
  { id: 'tassel', group: 'tassel', names: seq('tassel_', 2, 'tassel_end'), stiff: 30, drag: 1.0, grav: 1.0, wind: 0.4, maxAngle: 1.3, damping: 0.97 },
];
// Capsule colliders: [boneA, offsetA, boneB, offsetB, r0, r1, groups]. Offsets in the knight's local frame
// (x = left, y = up, z = forward), added to the bone's world position.
const COLLIDERS = [
  ['hips', [0, 0.0, 0.0], 'neck', [0, -0.04, -0.01], 0.15, 0.13, ['cape', 'plume']],
  ['hips', [0, -0.08, -0.02], 'hips', [0, -0.52, -0.05], 0.19, 0.24, ['cape']],
  ['head', [0, 0.06, 0.0], 'head', [0, 0.16, 0.0], 0.13, 0.11, ['plume']],
  ['spine_03', [0.16, 0.0, 0.0], 'spine_03', [-0.16, 0.0, 0.0], 0.15, 0.15, ['plume', 'cape']],
  ['thigh_L', [0, 0, 0], 'shin_L', [0, 0, 0], 0.11, 0.095, ['cape', 'skirt', 'tassel']],
  ['thigh_R', [0, 0, 0], 'shin_R', [0, 0, 0], 0.11, 0.095, ['cape', 'skirt', 'tassel']],
  ['shin_L', [0, 0, 0], 'foot_L', [0, 0, 0], 0.085, 0.07, ['cape', 'skirt']],
  ['shin_R', [0, 0, 0], 'foot_R', [0, 0, 0], 0.085, 0.07, ['cape', 'skirt']],
];

export async function createCharacter(ctx) {
  const { scene, renderer } = ctx;
  const gltf = await new GLTFLoader().loadAsync(URL); // throws on failure -> main.js falls back to the stub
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
  for (const [name, clip] of Object.entries(clips)) {
    const a = mixer.clipAction(clip);
    a.setLoop(name === 'RunStop' || name === 'RunStopR' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = 0; // times are driven manually (phase sync)
    a.setEffectiveWeight(0);
    a.play();
    actions[name] = a;
  }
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
    oneShot: null,
  };

  // ---------------------------------------------------------------- spring bones
  const chains = CHAIN_DEFS.map((d) => {
    const bs = d.names.map(bone);
    if (bs.some((b) => !b)) return null;
    const n = bs.length;
    return { ...d, bones: bs, n, pos: Array.from({ length: n }, () => new THREE.Vector3()), prev: Array.from({ length: n }, () => new THREE.Vector3()), anim: Array.from({ length: n }, () => new THREE.Vector3()), len: bs.map((b, i) => (i === 0 ? 0 : b.position.length())) };
  }).filter(Boolean);
  const capeChains = ['capeL', 'capeM', 'capeR'].map((id) => chains.find((c) => c.id === id)).filter(Boolean);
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

  function constrainChain(c) {
    for (let i = 1; i < c.n; i++) {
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
      c.pos[i].copy(head).addScaledVector(_d, c.len[i]);
    }
  }

  function stepSprings(h, time) {
    // wind: slow gusts plus flutter, world space
    const g = 0.75 + 0.45 * Math.sin(time * 0.83) + 0.3 * Math.sin(time * 2.1 + 1.3) + 0.15 * Math.sin(time * 5.3);
    wind.set(0.85, 0, 0.45).normalize().multiplyScalar(g * 0.75);
    for (const c of chains) {
      c.pos[0].copy(c.anim[0]); c.prev[0].copy(c.anim[0]);
      for (let i = 1; i < c.n; i++) {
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
          const corr = (cur - rest) / cur * 0.35;
          a.pos[i].addScaledVector(_d, -corr);
          b.pos[i].addScaledVector(_d, corr);
        }
      }
    }
    for (const c of chains) constrainChain(c);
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

  // ---------------------------------------------------------------- locomotion update
  function startStop() {
    // choose the variant whose planted foot matches the current run phase (phase 0 = left contact)
    const ph = st.phase % 1;
    const name = (ph < 0.25 || ph >= 0.75 || !actions.RunStopR) ? 'RunStop' : 'RunStopR';
    st.stop = { name, t: 0, w: 0, cancel: false };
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
    if (!st.stop && wantsStop && st.runW > 0.4) startStop();
    if (st.stop) {
      const S = st.stop, a = actions[S.name], dur = a.getClip().duration;
      S.t += dt;
      // cancel if the knight speeds up again (or settles into a walk)
      if ((loco.state === 'run' || loco.state === 'walk') && S.t > 0.15 && accel > -1.5 && speed > 0.9) S.cancel = true;
      const fadeOut = S.cancel || S.t > dur - 0.16;
      if (fadeOut && !S.fading) { S.fading = true; if (!S.cancel) st.idleT = 0; }
      S.w = fadeOut ? damp(S.w, 0, 16, dt) : damp(S.w, 1, 28, dt);
      a.time = Math.min(S.t, dur);
      if (fadeOut && S.w < 0.01) st.stop = null;
    }
    st.idleT += dt;

    const sw = st.stop ? st.stop.w : 0;
    const wIdle = (1 - st.moveW) * (1 - sw);
    const wWalk = st.moveW * (1 - st.runW) * (1 - sw);
    const wRun = st.moveW * st.runW * (1 - sw);
    const W = { Idle: wIdle, Walk: wWalk, Run: wRun, RunStop: 0, RunStopR: 0 };
    if (st.stop) W[st.stop.name] = sw;
    if (st.oneShot) {
      const o = st.oneShot;
      for (const k in W) W[k] *= 1 - o.w;
      W[o.name] = (W[o.name] || 0) + o.w;
    }
    for (const [name, a] of Object.entries(actions)) {
      a.setEffectiveWeight(W[name] || 0);
      if (name === 'Walk' || name === 'Run') a.time = st.phase * a.getClip().duration;
      else if (name === 'Idle') a.time = st.idleT % a.getClip().duration;
    }
    if (st.oneShot) {
      const o = st.oneShot, a = actions[o.name], dur = a.getClip().duration;
      o.t += dt * (o.speed || 1);
      a.time = Math.min(o.t, dur);
      const end = o.t > dur - o.fade;
      o.w = end ? damp(o.w, 0, 14, dt) : damp(o.w, 1, 20, dt);
      if (end && o.w < 0.02) { st.oneShot = null; o.resolve(true); }
    }
    mixer.update(dt);

    // procedural lean: bank into turns (whole body, pivot at the feet) + accel lean (spine)
    const bankT = clamp(-turnRate * s * 0.05, -0.22, 0.22);
    st.bank = damp(st.bank, bankT, 6, dt);
    const leanT = clamp(accel * 0.012, -0.10, 0.10) * (1 - sw * 0.7);
    st.lean = damp(st.lean, leanT, 5, dt);
    pivot.rotation.set(0, 0, st.bank);
    pivot.updateMatrixWorld(true);
    _v.set(1, 0, 0).applyQuaternion(pivot.getWorldQuaternion(_qp));
    rotateBoneWorld(bone('spine_01'), _v, st.lean * 0.6);
    rotateBoneWorld(bone('spine_02'), _v, st.lean * 0.4);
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
    applySprings();
  }

  const api = {
    root,
    sockets: { weapon: bone('weapon') || null, head: bone('head') || null },
    setLocomotion(o) { Object.assign(loco, o); },
    play(name, opts = {}) {
      if (!actions[name]) return Promise.resolve(false);
      if (st.oneShot) st.oneShot.resolve(false);
      return new Promise((resolve) => { st.oneShot = { name, t: 0, w: 0, fade: opts.fade ?? 0.12, speed: opts.speed ?? 1, resolve }; });
    },
    update(dt) {
      dt = Math.min(Math.max(dt, 0), 0.1);
      if (ownEnv && scene.environment) { // a world environment appeared later: use it
        for (const m of materials) if (m.envMap === ownEnv) { m.envMap = null; m.needsUpdate = true; }
      }
      updateLocomotion(dt);
      updateSprings(dt);
    },
    // debug / tooling
    mixer, actions, bones, _state: st,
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
