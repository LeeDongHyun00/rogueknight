// Knight character: GLB loading, speed-driven locomotion blending, RunStop, combat one-shots (play),
// sword draw/sheathe handling, hit flash, procedural lean and spring-bone secondary motion
// (cape, plume, skirt, pendant tassel). See docs/CONTRACTS.md.
// Asset source: blender/build_knight.py -> public/assets/knight.glb.
// Deterministic: only dt / ctx.time are used (no wall clock).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const URL = `${import.meta.env?.BASE_URL || '/'}assets/knight.glb`;
// Authored in-place speeds (m/s) of the locomotion clips (see build_knight.py: WALK / RUN gaits).
const AUTHORED = { Walk: 1.7, Run: 5.5 };
const FIXED_H = 1 / 120; // spring-bone substep
// Combat timing, mirrored from build_knight.py (ATTACK_HIT, T_DRAW, T_SHEATHED).
const HIT_TIME = { Attack1: 0.28, Attack2: 0.25, Attack3: 0.36, Finisher: 0.60 };
const ONE_SHOTS = ['Attack1', 'Attack2', 'Attack3', 'Finisher', 'FinisherDraw', 'Dodge', 'Hit', 'Die'];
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
  ...['LL', 'L', 'R', 'RR'].map((c) => ({ id: 'cape' + c, group: 'cape', names: seq(`cape_${c}_`, 5, `cape_${c}_end`), stiff: 11, drag: 1.15, grav: 1.0, wind: 0.6, maxAngle: 0.95, damping: 0.975, pinned: 2, maxLift: 1.05, maxBend: 0.55, maxSide: 0.42 })),
  // horsehair tail: softer than the cloth so it lags and streams behind, whips on turns and swings;
  // the bend between links is limited relative to the authored arc (no folding back on itself / flips)
  { id: 'plume', group: 'plume', names: seq('plume_', 6, 'plume_end'), stiff: 34, drag: 2.4, grav: 0.3, wind: 0.7, maxAngle: 0.85, damping: 0.95, maxBendRel: 0.6, follow: 0.55 },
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
    if (m.name === 'M_Cloth') {
      // the torn hem's fringe threads: keep their coverage in the small mips (no sparkling at distance)
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
          #ifdef USE_MAP
          {
            vec2 tsz = vec2(textureSize(map, 0));
            vec2 dx = dFdx(vMapUv * tsz), dy = dFdy(vMapUv * tsz);
            diffuseColor.a *= 1.0 + 0.2 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
          }
          #endif
          #include <alphatest_fragment>`);
      };
      m.customProgramCacheKey = () => 'knight-cloth';
    }
    if (m.name === 'M_Cloth' || m.name === 'M_Plume') {
      m.alphaTest = 0.5;
      m.transparent = false;
      m.side = THREE.DoubleSide;
      m.shadowSide = THREE.DoubleSide;
    }
    if (m.name === 'M_Plume') {
      m.color.setRGB(0.92, 0.9, 0.87);
      // horsehair is translucent: a faint self-lit floor (through the strand map) keeps it silver-white
      // instead of dull grey when it is backlit by the corona
      m.emissive.setRGB(0.07, 0.07, 0.068);
      m.emissiveMap = m.map;
      m.emissiveIntensity = 1.0;
      // hair cards carry volumetric (outward) normals: do not flip them on back faces
      // Hair shading for the strand cards:
      //  - hashed (screen-space dithered) alpha, sharpened to ~1 px: no alpha-to-coverage (the alpha channel
      //    carries the grade mask downstream) and no partial-coverage dots under MSAA; the alpha is scaled
      //    with the sampled mip level so distant locks keep their coverage
      //  - Kajiya-Kay style anisotropic sheen along the strand direction (from the card's UV derivatives)
      //  - a little forward-scattered translucency when the plume is backlit
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
          THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
        sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
          #ifdef USE_MAP
          {
            vec2 tsz = vec2(textureSize(map, 0));
            vec2 dx = dFdx(vMapUv * tsz), dy = dFdy(vMapUv * tsz);
            float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
            diffuseColor.a *= 1.0 + 0.16 * lod;
          }
          #endif
          {
            float aw = max(fwidth(diffuseColor.a), 1e-3);
            float cov = clamp((diffuseColor.a - alphaTest) / aw + 0.5, 0.0, 1.0);
            vec2 fc = floor(gl_FragCoord.xy);
            float hsh = fract(52.9829189 * fract(0.06711056 * fc.x + 0.00583715 * fc.y));
            if (cov < 0.999 && cov <= hsh) discard;
          }`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
          #ifdef USE_MAP
          {
            vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
            vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
            float det = du1.x * du2.y - du2.x * du1.y;
            vec3 Ts = (du1.x * dp2 - du2.x * dp1) * sign(det);
            if (dot(Ts, Ts) > 1e-12) {
              vec3 T = normalize(Ts);
              vec3 V = normalize(vViewPosition);
              vec3 L = normalize((viewMatrix * vec4(0.35, 0.9, 0.25, 0.0)).xyz);
              vec3 H = normalize(L + V);
              float th = dot(T, H);
              float sheen = pow(max(0.0, 1.0 - th * th), 60.0);
              float sheen2 = pow(max(0.0, 1.0 - pow(dot(T, normalize(H + 0.25 * T)), 2.0)), 14.0);
              float back = pow(max(0.0, dot(-V, L)), 3.0);
              outgoingLight += diffuseColor.rgb * (0.10 * sheen + 0.05 * sheen2) + diffuseColor.rgb * 0.12 * back;
            }
          }
          #endif
          #include <opaque_fragment>`);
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
  const allBones = Object.values(bones);
  const snapP = allBones.map((b) => b.position.clone()), snapQ = allBones.map((b) => b.quaternion.clone());
  // Pose smoother: every bone follows the blended animation through a critically damped
  // second-order filter (~2 frames of lag). Cross-fades between far-apart poses (combo chains,
  // a dodge out of a swing) and key corners in the clips no longer show up as single-frame jerks.
  const POSE_OMEGA = 52;
  const sm = { init: false, q: allBones.map((b) => b.quaternion.clone()), w: allBones.map(() => new THREE.Vector3()), p: allBones.map((b) => b.position.clone()), v: allBones.map(() => new THREE.Vector3()) };
  const _sq = new THREE.Quaternion(), _sv = new THREE.Vector3();
  // angular speed caps (rad/s) for the sword arm: wrist turns at the start of a draw or between two
  // combo clips are authored as one fast flick; capping the filter's angular speed spreads them over a
  // few more frames (the sword arm never spins faster than ~20 deg per 60 Hz frame per joint)
  const W_CAP = { shoulder_R: 14, upperarm_R: 18, forearm_R: 16, hand_R: 15 };
  const wCap = allBones.map((b) => W_CAP[b.name] || 0);
  function smoothPose(dt) {
    if (!sm.init || dt <= 0) {
      for (let i = 0; i < allBones.length; i++) { sm.q[i].copy(snapQ[i]); sm.p[i].copy(snapP[i]); sm.w[i].set(0, 0, 0); sm.v[i].set(0, 0, 0); }
      sm.init = true;
      return;
    }
    const om = POSE_OMEGA, n = 2, h = dt / n;
    for (let i = 0; i < allBones.length; i++) {
      const q = sm.q[i], w = sm.w[i], tq = snapQ[i];
      for (let k = 0; k < n; k++) {
        // error rotation (target * current^-1) as a rotation vector
        _sq.copy(q).invert().premultiply(tq);
        if (_sq.w < 0) { _sq.x = -_sq.x; _sq.y = -_sq.y; _sq.z = -_sq.z; _sq.w = -_sq.w; }
        const sn = Math.hypot(_sq.x, _sq.y, _sq.z);
        const ang = 2 * Math.atan2(sn, _sq.w);
        if (sn > 1e-9) _sv.set(_sq.x, _sq.y, _sq.z).multiplyScalar(ang / sn); else _sv.set(0, 0, 0);
        w.addScaledVector(_sv, om * om * h).multiplyScalar(1 / (1 + 2 * om * h)); // implicit damping
        if (wCap[i] && w.length() > wCap[i]) w.setLength(wCap[i]);
        const wl = w.length() * h;
        if (wl > 1e-9) { _sq.setFromAxisAngle(_sv.copy(w).normalize(), wl); q.premultiply(_sq).normalize(); }
      }
      const p = sm.p[i], v = sm.v[i], tp = snapP[i];
      for (let k = 0; k < n; k++) {
        v.addScaledVector(_sv.subVectors(tp, p), om * om * h).multiplyScalar(1 / (1 + 2 * om * h));
        p.addScaledVector(v, h);
      }
      allBones[i].quaternion.copy(q);
      allBones[i].position.copy(p);
    }
  }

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
  // locomotion variants without the right arm: while the sword is drawn the arm belongs to the
  // one-shots and the carry/sheathe layer only. (Blending the relaxed idle hand in, which is turned
  // almost 180 deg from the sword grip, made the quaternion blend flip sides mid-fade.)
  const noArm = {};
  for (const [name, a] of Object.entries(actions)) {
    const c = a.getClip();
    noArm[name] = mkAction(new THREE.AnimationClip(name + '_noArmR', c.duration, c.tracks.filter((t) => !armTrack(t))), name !== 'RunStop' && name !== 'RunStopR');
  }
  const clipInfo = {};
  for (const name of ONE_SHOTS) if (clips[name] && name !== 'FinisherDraw') clipInfo[name] = { duration: clips[name].duration, hit: HIT_TIME[name] ?? null };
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
    return { ...d, bones: bs, n, pos: Array.from({ length: n }, () => new THREE.Vector3()), prev: Array.from({ length: n }, () => new THREE.Vector3()), anim: Array.from({ length: n }, () => new THREE.Vector3()), fo: Array.from({ length: n }, () => new THREE.Vector3()), fv: Array.from({ length: n }, () => new THREE.Vector3()), disp: Array.from({ length: n }, () => new THREE.Vector3()), len: bs.map((b, i) => (i === 0 ? 0 : b.position.length())) };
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
    for (const c of chains) c.aP = null;
    for (const c of chains) for (let i = 0; i < c.n; i++) { c.pos[i].copy(c.anim[i]); c.prev[i].copy(c.anim[i]); c.fo[i].set(0, 0, 0); c.fv[i].set(0, 0, 0); }
  }
  // Display filter: the drawn chain follows the simulated one through a critically damped
  // second-order filter on its offset from the animated chain, so constraint projections and
  // collisions (instant velocity changes in the solver) never show up as single-frame pops.
  const FILTER_OMEGA = { cape: 30, plume: 22, skirt: 32, tassel: 34 };
  // The offsets are filtered in the frame of the bone the chain hangs from (head, spine, hips), so a
  // fast body turn rotates them rigidly instead of leaving a lagging world-space offset behind (which
  // folded the plume tip over in 180-degree turns).
  const _aq = new THREE.Quaternion(), _aqi = new THREE.Quaternion(), _fdq = new THREE.Quaternion(), _fv = new THREE.Vector3(), _fw = new THREE.Vector3();
  function linkOffset(c, i, out) {
    // per-link direction offset (simulated minus animated unit direction), in the anchor frame
    _fw.subVectors(c.pos[i], c.pos[i - 1]).normalize();
    _fv.subVectors(c.anim[i], c.anim[i - 1]).normalize();
    return out.subVectors(_fw, _fv).applyQuaternion(_aqi);
  }
  function filterSprings(dt) {
    for (const c of chains) {
      const om = FILTER_OMEGA[c.group] || 32;
      c.bones[0].parent.getWorldQuaternion(_aq);
      _aqi.copy(_aq).invert();
      c.disp[0].copy(c.anim[0]);
      for (let i = 1; i < c.n; i++) {
        linkOffset(c, i, _t);
        const fo = c.fo[i], fv = c.fv[i];
        // semi-implicit critically damped spring (stable for om*dt < 1)
        _w.subVectors(_t, fo).multiplyScalar(om * om).addScaledVector(fv, -2 * om);
        fv.addScaledVector(_w, dt);
        fo.addScaledVector(fv, dt);
        // drawn link = animated direction + filtered offset, chained at rest length (the offset stays
        // well inside the angular limit, so the direction never degenerates or flips)
        _d.subVectors(c.anim[i], c.anim[i - 1]).normalize().add(_w.copy(fo).applyQuaternion(_aq));
        const L = _d.length();
        if (L < 0.2) _d.subVectors(c.anim[i], c.anim[i - 1]);
        c.disp[i].copy(c.disp[i - 1]).addScaledVector(_d.normalize(), c.len[i]);
      }
    }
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
      if ((c.maxBend || c.maxBendRel) && i >= 2) {
        // limit the kink against the previous link (absolute, or relative to the authored bend)
        _prevDir.subVectors(c.pos[i - 1], c.pos[i - 2]).normalize();
        let lim = c.maxBend;
        if (c.maxBendRel) {
          _w.subVectors(c.anim[i - 1], c.anim[i - 2]).normalize();
          lim = Math.min(2.6, Math.acos(clamp(_w.dot(_t), -1, 1)) + c.maxBendRel);
        }
        const cb = clamp(_d.dot(_prevDir), -1, 1);
        if (Math.acos(cb) > lim) {
          _w.copy(_d).addScaledVector(_prevDir, -cb).normalize();
          _d.copy(_prevDir).multiplyScalar(Math.cos(lim)).addScaledVector(_w, Math.sin(lim));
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
        // per-chain phase: neighbouring cape columns ripple out of step (the cloth breaks into folds
        // instead of swaying as one sheet); a slow billow keeps a little life in it at idle
        if (c.ph === undefined) { c.ph = 0; for (const ch of c.id) c.ph = (c.ph * 31 + ch.charCodeAt(0)) % 997; c.ph *= 0.0173; }
        const flutter = 1 + 0.35 * Math.sin(time * 6.1 + i * 1.7 + c.ph) + 0.25 * Math.sin(time * 1.3 + c.ph * 2.3 + i * 0.6);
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
        // tucked legs in a roll sweep through the skirt capsules from inside: pushing the skirt out
        // would flip it from one side of a shin to the other in one frame (it follows the pin instead)
        if (c.group === 'skirt' && st.pin > 0.3) continue;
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
        _d.subVectors(c.disp[i + 1], _v).normalize();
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
    // a finisher out of idle / a roll starts with the sword sheathed: play the variant that draws it first
    if (name === 'Finisher' && !weap.drawn && shotActions.FinisherDraw) name = 'FinisherDraw';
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
    if (name.startsWith('Attack') || name.startsWith('Finisher')) {
      weap.linger = 0;
      if (weap.sheathe && weap.drawn) weap.sheathe = null; // interrupt a sheathe that has not finished
      if (!weap.drawn) {
        if (name === 'Attack1' || name === 'FinisherDraw') weap.pendingDraw = shot; // drawn when the hand closes on the hilt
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
    const attacking = st.shots.some((o) => !o.out && (o.name.startsWith('Attack') || o.name.startsWith('Finisher')));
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
    weap.carry = clamp(weap.carry + clamp(target - weap.carry, -dt / 0.15, dt / 0.15), 0, 1);
    weap.ow = clamp(weap.ow + (weap.drawn ? dt / 0.1 : -dt / 0.12), 0, 1);
    if (!sheatheAction) return 0;
    sheatheAction.time = weap.sheathe ? Math.min(weap.sheathe.t, sheatheAction.getClip().duration) : 0;
    // the carry layer takes over the locomotion share of the right arm (the arm-less locomotion
    // variants carry the rest of the body), so arm weights always sum to 1
    const c = smooth01(weap.carry);
    sheatheAction.setEffectiveWeight(c * (1 - shotW));
    return c;
  }

  const _m = new THREE.Matrix4(), _mp = new THREE.Vector3(), _ms = new THREE.Vector3(), _mq = new THREE.Quaternion();
  // The sword changes holder in one frame when the hand closes on the hilt (scabbard -> hand) or lets
  // go of it at the scabbard mouth (hand -> scabbard); the two holds differ by a roll about the blade.
  // That switch is inertialized in the new holder's space: the previous frame's placement relative to
  // the new holder fades onto the new hold over WB_T seconds (no single-frame 70-80 deg flip).
  const WB_T = 0.16;
  const wb = { prev: null, holder: null, t: 1, oq: new THREE.Quaternion(), op: new THREE.Vector3() };
  const _wm = new THREE.Matrix4(), _wm2 = new THREE.Matrix4(), _wq = new THREE.Quaternion(), _wp = new THREE.Vector3(), _ws = new THREE.Vector3();
  let scabRest = null; // weapon placement relative to the scabbard bone in the bind pose
  function relTo(holderBone, out) { return out.copy(holderBone.matrixWorld).invert().multiply(weaponBone.matrixWorld); }
  function applyWeaponOverride() {
    if (!weaponBone || !gripBone) return;
    root.updateMatrixWorld(true);
    if (weap.ow > 0) {
      _m.copy(weaponBone.parent.matrixWorld).invert().multiply(gripBone.matrixWorld);
      _m.decompose(_mp, _mq, _ms);
      weaponBone.position.lerp(_mp, weap.ow);
      weaponBone.quaternion.slerp(_mq, weap.ow);
      weaponBone.updateMatrixWorld(true);
    }
    if (!scabBone) return;
    // which holder is the sword in this frame?
    relTo(gripBone, _wm).decompose(_wp, _wq, _ws);
    let holder = null;
    if (_wp.length() < 0.01 && 2 * Math.acos(Math.min(1, Math.abs(_wq.w))) < 0.05) holder = gripBone;
    else if (scabRest) {
      relTo(scabBone, _wm).decompose(_wp, _wq, _ws);
      if (_wp.distanceTo(scabRest.p) < 0.01 && _wq.angleTo(scabRest.q) < 0.05) holder = scabBone;
    }
    if (holder && wb.prev && wb.holder && holder !== wb.holder) {
      // offset = previous placement relative to the new holder (both measured last frame) vs now
      const prevRel = holder === gripBone ? wb.prev.grip : wb.prev.scab;
      relTo(holder, _wm).decompose(_wp, _wq, _ws);
      prevRel.decompose(_mp, _mq, _ms);
      wb.oq.copy(_wq).invert().premultiply(_mq); // prevQ * nowQ^-1
      wb.op.copy(_mp).sub(_wp);
      wb.t = 0; wb.on = holder;
    }
    if (holder) wb.holder = holder;
    if (wb.t < 1 && wb.on) {
      wb.t = Math.min(1, wb.t + wb.dt / WB_T);
      const k = 1 - wb.t * wb.t * (3 - 2 * wb.t);
      relTo(wb.on, _wm).decompose(_wp, _wq, _ws);
      _mq.identity().slerp(wb.oq, k);
      _wq.premultiply(_mq);
      _wp.addScaledVector(wb.op, k);
      _wm.compose(_wp, _wq, _ws);
      _wm2.copy(weaponBone.parent.matrixWorld).invert().multiply(wb.on.matrixWorld).multiply(_wm);
      _wm2.decompose(weaponBone.position, weaponBone.quaternion, _ws);
      weaponBone.updateMatrixWorld(true);
    }
    if (!wb.prev) wb.prev = { grip: new THREE.Matrix4(), scab: new THREE.Matrix4() };
    relTo(gripBone, wb.prev.grip);
    relTo(scabBone, wb.prev.scab);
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

    // starting from a standstill: enter the gait where the foot that is ahead becomes the stance foot
    // just after its contact (the other one is the first to swing), closest to the standing pose
    if (st.moveW < 0.02 && speed > 0.05 && !st.stop) {
      const fl = bone('foot_L'), fr = bone('foot_R');
      if (fl && fr) {
        _v.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(_qp));
        const ahead = fl.getWorldPosition(_w).dot(_v) - fr.getWorldPosition(_d).dot(_v);
        st.phase = ahead >= 0 ? 0.22 : 0.72; // mid-stance of the leading foot, the other one mid-swing
      }
    }
    st.speed = damp(st.speed, speed, 14, dt);
    const s = st.speed;
    st.moveW = smooth(0.05, 0.55, s);
    st.runW = smooth(2.3, 4.3, s);
    const strideLen = stride.Walk + (stride.Run - stride.Walk) * st.runW;
    // while the gait is only partly blended in, its foot sweep is scaled down: cycle faster so the
    // planted foot still keeps pace with the ground (short quick first steps)
    st.phase = (st.phase + (s * dt) / (strideLen * Math.max(st.moveW, 0.4))) % 1;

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
    const carry = updateSwordLayer(dt, shotW);
    for (const [name, a] of Object.entries(actions)) {
      let t = a.time;
      if (name === 'Walk' || name === 'Run') t = st.phase * a.getClip().duration;
      else if (name === 'Idle') { const D = a.getClip().duration; t = ((st.idleT % D) + D) % D; }
      a.time = t; noArm[name].time = t;
      a.setEffectiveWeight((W[name] || 0) * (1 - carry));
      noArm[name].setEffectiveWeight((W[name] || 0) * carry);
    }
    // The mixer only writes a bone when its blended value changed since the previous frame. Bones that
    // are modified procedurally after the mixer (IK, lean, springs, sword) are restored to the pure
    // animated pose first, so a skipped write can never leave last frame's procedural result in place
    // (that fed the springs their own output as rest pose and made the sheathe/arm layer flip-flop).
    for (let i = 0; i < allBones.length; i++) { allBones[i].position.copy(snapP[i]); allBones[i].quaternion.copy(snapQ[i]); }
    mixer.update(dt);
    for (let i = 0; i < allBones.length; i++) { snapP[i].copy(allBones[i].position); snapQ[i].copy(allBones[i].quaternion); }
    smoothPose(dt);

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
    // horizontal root inertialization: the game moves the root with velocity steps (lunge and roll
    // impulses, hard stops). The drawn body keeps its velocity and blends onto the new root velocity
    // through a critically damped offset (zero lag at constant velocity, a few cm during an impulse).
    {
      const R = root.position, ro = st.ro || (st.ro = { px: R.x, pz: R.z, ex: 0, ez: 0, vx: 0, vz: 0 });
      const jump = Math.hypot(R.x - ro.px, R.z - ro.pz) > 2.0;
      if (jump || dt <= 0) { ro.ex = ro.ez = ro.vx = ro.vz = 0; }
      else {
        const vrx = (R.x - ro.px) / dt, vrz = (R.z - ro.pz) / dt;
        if (ro.vrx === undefined) { ro.vrx = vrx; ro.vrz = vrz; }
        // a root velocity change shows up as an opposite offset velocity
        ro.vx -= vrx - ro.vrx; ro.vz -= vrz - ro.vrz;
        ro.vrx = vrx; ro.vrz = vrz;
        const om = 24;
        ro.vx = (ro.vx - om * om * ro.ex * dt) / (1 + 2 * om * dt);
        ro.vz = (ro.vz - om * om * ro.ez * dt) / (1 + 2 * om * dt);
        ro.ex += ro.vx * dt; ro.ez += ro.vz * dt;
        const m = Math.hypot(ro.ex, ro.ez);
        if (m > 0.35) { ro.ex *= 0.35 / m; ro.ez *= 0.35 / m; }
      }
      ro.px = R.x; ro.pz = R.z;
      // offset is in world space; the pivot lives in the root's (yawed) frame
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      pivot.position.x = c * ro.ex - sn * ro.ez;
      pivot.position.z = sn * ro.ex + c * ro.ez;
    }
    pivot.updateMatrixWorld(true);
    _v.set(1, 0, 0).applyQuaternion(pivot.getWorldQuaternion(_qp));
    rotateBoneWorld(bone('spine_01'), _v, st.lean * 0.6);
    rotateBoneWorld(bone('spine_02'), _v, st.lean * 0.4);
    updateFootIK(dt);
  }

  // ---------------------------------------------------------------- foot IK / foot planting
  // Terrain-aware two-bone leg IK with contact locking. Each foot has a HEEL and a BALL sole point
  // (centroids of the lowest foot_X / toe_X skinned vertices). While the animation puts a sole point on
  // the ground it is pinned to the world spot where it touched down (heel first, then the ball when the
  // heel peels off), together with the foot's world yaw, so blends, banking, turning and the game's
  // lunge impulses cannot make a planted foot drift. When a pinned foot gets too far from where the
  // animation wants it (pivots, lunges, the controller turning in place), it takes a short procedural
  // step to the animated spot. Soles are kept above the terrain. Hips drop when a foot needs to reach
  // further down (slopes). Terrain: the world's heightAt.
  const legs = ['L', 'R'].map((sd) => ({
    sd, thigh: bone('thigh_' + sd), shin: bone('shin_' + sd), foot: bone('foot_' + sd), toe: bone('toe_' + sd),
    mode: 'free', contact: null, lockC: new THREE.Vector3(), lockYaw: 0, O: new THREE.Vector3(), psi: 0,
    fadeO: new THREE.Vector3(), fadePsi: 0, fadeT: 1, fadeDur: 0.16, step: false, stepH: 0,
    prevH: new THREE.Vector3(), prevB: new THREE.Vector3(), hasPrev: false, heel: null, ball: null, soles: [], heelRest: 0, ballRest: 0, h: 0,
    T: new THREE.Vector3(), drawnYaw: 0, downT: 0,
  })).filter((l) => l.thigh && l.shin && l.foot);
  {
    // sole points from the skinned meshes (bind pose), in the local space of foot_X / toe_X
    model.updateMatrixWorld(true);
    const pick = {};
    const v = new THREE.Vector3();
    model.traverse((m) => {
      if (!m.isSkinnedMesh) return;
      const g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
      if (!SI || !SW) return;
      const sb = m.skeleton.bones;
      for (let i = 0; i < P.count; i++) {
        let bi = -1, bw = 0;
        for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
        const bn = sb[bi] && sb[bi].name;
        if (!bn || !/^(foot|toe)_[LR]$/.test(bn)) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix);
        (pick[bn] ||= []).push({ b: v.clone(), local: v.clone().applyMatrix4(m.skeleton.boneInverses[bi]), w: bw });
      }
    });
    for (const l of legs) {
      for (const part of ['foot', 'toe']) {
        const list = pick[part + '_' + l.sd];
        if (!list || !list.length) continue;
        const my = Math.min(...list.map((r) => r.b.y));
        let sel = list.filter((r) => r.b.y < my + 0.01 && r.w >= 0.9);
        if (!sel.length) sel = list.filter((r) => r.b.y < my + 0.01);
        const c = new THREE.Vector3();
        for (const r of sel) c.add(r.local);
        c.multiplyScalar(1 / sel.length);
        if (part === 'foot') l.heel = c; else l.ball = c;
        // a few extreme sole vertices for the terrain clearance check
        const low = list.filter((r) => r.b.y < my + 0.06);
        // sole vertices for the terrain clearance check (the lowest 6 cm of the boot, thinned out)
        const stride = Math.max(1, Math.ceil(low.length / 40));
        for (let k = 0; k < low.length; k += stride) l.soles.push({ bone: part === 'foot' ? l.foot : l.toe, local: low[k].local });
      }
      if (!l.toe || !l.ball) { l.ball = l.heel || new THREE.Vector3(); l.toe = l.foot; }
      if (!l.heel) l.heel = new THREE.Vector3();
    }
  }
  const ik = { drop: 0, y: null, vy: 0 };
  const _H = new THREE.Vector3(), _K = new THREE.Vector3(), _A = new THREE.Vector3(), _T = new THREE.Vector3();
  const _Ph = new THREE.Vector3(), _Pb = new THREE.Vector3(), _Pc = new THREE.Vector3(), _rel = new THREE.Vector3();
  const _T2 = new THREE.Vector3();
  const _fq = new THREE.Quaternion(), _fq2 = new THREE.Quaternion(), _ax = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
  const worldPt = (b, local, out) => out.copy(local).applyMatrix4(b.matrixWorld);
  for (const l of legs) {
    l.legLen = l.thigh.getWorldPosition(_v).distanceTo(l.shin.getWorldPosition(_w)) + l.shin.getWorldPosition(_w).distanceTo(l.foot.getWorldPosition(_v));
    l.heelRest = worldPt(l.foot, l.heel, _v).y - model.getWorldPosition(_w).y;
    l.ballRest = worldPt(l.toe, l.ball, _v).y - _w.y;
  }
  function terrainY(x, z) {
    const w = ctx.world || (typeof window !== 'undefined' && window.__game && window.__game.world);
    const y = w && w.heightAt ? w.heightAt(x, z) : NaN;
    return Number.isFinite(y) ? y : root.position.y;
  }
  function solveLeg(l, T, footQ) {
    l.thigh.getWorldPosition(_H); l.shin.getWorldPosition(_K); l.foot.getWorldPosition(_A);
    const a = _H.distanceTo(_K), b = _K.distanceTo(_A);
    // soft reach: approach full extension asymptotically so the knee never snaps straight
    const dmax = (a + b) * 0.9995, ds = dmax * 0.95;
    let d = _H.distanceTo(T);
    if (d > ds) {
      d = ds + (dmax - ds) * (1 - Math.exp(-(d - ds) / (dmax - ds)));
      T = _T2.subVectors(T, _H).setLength(d).add(_H);
    }
    d = Math.max(d, Math.abs(a - b) + 1e-3);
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
    l.foot.parent.getWorldQuaternion(_qp);
    l.foot.quaternion.copy(_qp.invert().multiply(footQ));
    l.foot.updateMatrixWorld(true);
    if (l.toe !== l.foot) l.toe.updateMatrixWorld(true);
  }
  const yawOf = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  // drawn position of an animated world point p of the foot: ankle target + yaw-rotated offset
  const drawn = (l, Aanim, p, psi, Tgt, out) => out.subVectors(p, Aanim).applyAxisAngle(_Y, psi).add(Tgt);
  const STEP = { maxO: 0.12, maxPsi: 0.45, dur: 0.22, lift: 0.075 };
  function release(l, step, launch = false) {
    // let go of the pinned spot; a foot that is far from its animated place lifts on the way (a step),
    // so it never drags along the ground. launch: the body is thrown forward (roll push-off), so the
    // foot snaps up off the ground at once instead of being carried along it by the root
    l.mode = 'free'; l.fadeO.copy(l.O); l.fadePsi = l.psi; l.fadeT = 0;
    const big = l.O.length() > 0.025 || Math.abs(l.psi) > 0.08;
    l.step = step || big;
    l.fadeDur = l.step ? clamp(0.2 + 0.4 * l.O.length() + 0.08 * Math.abs(l.psi), 0.2, 0.36) : 0.16;
    l.lift = launch ? 0.07 : step ? STEP.lift : 0.05;
    l.rise = launch ? 0.07 : 0.22;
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
    // body lift: when a sole cannot be kept above the terrain by the leg (rolls, deep crouches on a
    // slope) the whole body is raised instead; it settles back down smoothly
    ik.lift = damp(ik.lift || 0, 0, 8, dt);
    pivot.position.y = ik.y - ry + ik.lift;
    pivot.getWorldQuaternion(pivotQ);
    pivot.updateMatrixWorld(true); // (pivot moved: update it, not just the model)
    const rootY = root.position.y;
    // rolls / death: the feet leave the ground plane on purpose -> no planting (the end of the roll
    // lands on the feet and plants normally)
    const free = st.shots.reduce((m, o) => ((o.name === 'Dodge' && o.t < 0.36) || o.name === 'Die' ? Math.max(m, o.w) : m), 0);
    const rolling = st.shots.some((o) => o.name === 'Dodge' && o.w > 0.05);
    // actual horizontal root speed (the game moves the root directly for lunges and rolls)
    if (ik.px === undefined) { ik.px = root.position.x; ik.pz = root.position.z; ik.rv = 0; }
    ik.rv = dt > 0 ? Math.hypot(root.position.x - ik.px, root.position.z - ik.pz) / dt : 0;
    ik.px = root.position.x; ik.pz = root.position.z;
    const slow = st.speed < 0.9 && ik.rv < 1.0;
    // only lock a foot that has come to rest: in runs it must have stopped sweeping, when the game
    // pushes the root (lunges, rolls) it must have stopped coming down
    const gateH = st.runW > 0.5, gateV = !gateH && ik.rv > 1.5 && st.speed < 0.5;
    const downTol = slow ? 0.03 : 0.018;
    let need = 0;
    for (const l of legs) {
      l.foot.getWorldPosition(_A);
      l.ty = terrainY(_A.x, _A.z) - rootY;
      need = Math.min(need, l.ty);
    }
    ik.drop = damp(ik.drop, clamp(need, -0.3, 0), 12, dt);
    if (Math.abs(ik.drop) > 1e-4) {
      const hb = bone('hips');
      hb.getWorldPosition(_v); _v.y += ik.drop; hb.parent.worldToLocal(_v); hb.position.copy(_v);
      model.updateMatrixWorld(true);
    }
    for (const l of legs) {
      // which foot needs a step more (the other one waits)
      if (l.mode === 'locked') l.far = l.O.length() > STEP.maxO || Math.abs(l.psi) > STEP.maxPsi; else l.far = false;
    }
    let residual = 0;
    for (const l of legs) {
      const other = legs.find((o) => o !== l);
      l.foot.getWorldPosition(_A);
      l.foot.getWorldQuaternion(_fq);
      worldPt(l.foot, l.heel, _Ph);
      worldPt(l.toe, l.ball, _Pb);
      l.h = _A.y - rootY;
      const animYaw = yawOf(_Ph, _Pb);
      const heelDown = free < 0.5 && _Ph.y - rootY < l.heelRest + downTol;
      const ballDown = free < 0.5 && _Pb.y - rootY < l.ballRest + downTol;
      const down = heelDown || ballDown;
      // pin the ball whenever it is down (flat foot, heel-off), the heel only while the foot rolls down
      const cNow = ballDown ? 'ball' : 'heel';
      _Pc.copy(ballDown ? _Pb : _Ph);
      // world speed of the animated contact point (pre-IK): ~0 for a matched stance
      const pv = ballDown ? l.prevB : l.prevH;
      const vc = l.hasPrev && dt > 0 ? Math.hypot(_Pc.x - pv.x, _Pc.z - pv.z) / dt : 0;
      const vcy = l.hasPrev && dt > 0 ? Math.abs(_Pc.y - pv.y) / dt : 0;
      l.prevH.copy(_Ph); l.prevB.copy(_Pb); l.hasPrev = true;
      // fading offset (after a release or a step)
      if (l.mode !== 'locked') {
        l.fadeT = Math.min(1, l.fadeT + dt / l.fadeDur);
        // a step lifts first, moves across while high, then sets down (trapezoid); a plain release fades
        const u = l.fadeT;
        const k = 1 - (l.step ? smooth01((u - 0.22) / 0.56) : smooth01(u));
        l.O.copy(l.fadeO).multiplyScalar(k); l.psi = l.fadePsi * k;
        l.stepH = l.step ? l.lift * smooth01(u / (l.rise || 0.22)) * smooth01((1 - u) / 0.22) : 0;
        if (l.fadeT >= 1) { l.step = false; l.stepH = 0; }
      }
      _T.copy(_A).add(l.O);
      if (l.mode === 'locked') {
        if (!down) release(l, free >= 0.5, free >= 0.5);
        else {
          const psiNeed = wrapAngle(l.lockYaw - animYaw);
          const psi = clamp(psiNeed, -1.0, 1.0);
          // ankle target so that the pinned contact point stays at its spot with the pinned yaw
          _rel.subVectors(_A, l.contact === 'ball' ? _Pb : _Ph).applyAxisAngle(_Y, psi);
          _T.set(l.lockC.x + _rel.x, _A.y, l.lockC.z + _rel.z);
          if (cNow !== l.contact) {
            // heel peels off -> pin the ball where it is drawn now (or the heel when the foot rolls back)
            drawn(l, _A, _Pc, psi, _T, _rel);
            l.lockC.set(_rel.x, 0, _rel.z); l.contact = cNow;
          }
          l.O.set(_T.x - _A.x, 0, _T.z - _A.z); l.psi = psi;
          // too far from where the animation wants the foot: step there (one foot at a time, the
          // other one planted)
          l.thigh.getWorldPosition(_H);
          const reach = _H.distanceTo(_v.set(_T.x, terrainY(_T.x, _T.z) + l.h, _T.z)) > l.legLen * 0.985;
          const far = l.O.length() > STEP.maxO || Math.abs(psiNeed) > STEP.maxPsi || reach;
          const otherOk = !other || (other.mode === 'locked' && !other.step) || (other.step && other.fadeT > 0.5 && other.stepH < 0.015);
          const yields = other && other.mode === 'locked' && other.far && other.O.length() > l.O.length() && !other.step;
          // must go: beyond the twist limit, far beyond the stretch limit, or rolling away
          const must = Math.abs(psiNeed) > 0.85 || l.O.length() > (otherOk ? 0.3 : 0.45) || free >= 0.5;
          // the game shoving the root (lunge, roll) carries a released foot along at once: snap it up
          if ((far && otherOk && !yields) || must) release(l, true, free >= 0.5 || ik.rv > 1.5);
        }
      } else if (down && !l.step && (!gateH || vc < 2.5) && (!gateV || vcy < 0.4 || (heelDown && ballDown && !rolling))) {
        // touch-down: pin where the foot is drawn right now (continuous with any fading offset)
        drawn(l, _A, _Pc, l.psi, _T, _rel);
        l.mode = 'locked'; l.contact = cNow; l.lockC.set(_rel.x, 0, _rel.z);
        l.lockYaw = animYaw + l.psi;
      }
      if (l.mode !== 'locked') l.contact = down ? cNow : null;
      _T.y = terrainY(_T.x, _T.z) + l.h;
      _fq2.setFromAxisAngle(_Y, l.psi).multiply(_fq);
      // a target right at the hip (deep tuck in a roll) is ill-conditioned for the two-bone solve:
      // fade the correction out there and keep the animated leg
      l.thigh.getWorldPosition(_H);
      const wd = smooth(0.3, 0.42, Math.min(_H.distanceTo(_T), _H.distanceTo(_A)) / l.legLen);
      if (wd < 1) { _T.lerpVectors(_A, _T, wd); _fq2.slerpQuaternions(_fq, _fq2, wd); }
      l.T.copy(_T);
      solveLeg(l, _T, _fq2);
      // never sink into the terrain, and while stepping keep the whole sole at least the step height
      // above it: lift the ankle by the deepest sole point's shortfall
      let pen = -Infinity;
      for (const sp of l.soles) {
        worldPt(sp.bone, sp.local, _v);
        pen = Math.max(pen, terrainY(_v.x, _v.z) + l.stepH - _v.y);
      }
      if (pen > 0.002) { _T.y += pen - 0.001; solveLeg(l, _T, _fq2); }
      if (pen > 0.004) {
        let rest = 0;
        for (const sp of l.soles) { worldPt(sp.bone, sp.local, _v); rest = Math.max(rest, terrainY(_v.x, _v.z) - _v.y); }
        residual = Math.max(residual, rest);
      }
    }
    if (residual > 0.003) {
      ik.lift += residual; pivot.position.y += residual;
      pivot.updateMatrixWorld(true);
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
      for (const c of chains) {
        c.bones[0].parent.getWorldQuaternion(_aq); _aqi.copy(_aq).invert();
        c.fo[0].set(0, 0, 0); c.fv[0].set(0, 0, 0);
        for (let i = 1; i < c.n; i++) { linkOffset(c, i, c.fo[i]); c.fv[i].set(0, 0, 0); }
      }
    }
    // inertia scaling: chains with `follow` are carried that fraction of the way along with their anchor
    // bone's rigid motion (position + rotation) before simulating, so a 180-degree turn at full run or a
    // hard stop swings the hair instead of flinging it around the head
    for (const c of chains) {
      if (!c.follow) continue;
      const a = c.bones[0].parent;
      a.getWorldPosition(_fv); a.getWorldQuaternion(_aq);
      if (c.aP) {
        _fdq.copy(c.aQ).invert().premultiply(_aq);
        for (const arr of [c.pos, c.prev]) {
          for (let i = 1; i < c.n; i++) {
            _fw.subVectors(arr[i], c.aP).applyQuaternion(_fdq).add(_fv);
            arr[i].lerp(_fw, c.follow);
          }
        }
      } else { c.aP = new THREE.Vector3(); c.aQ = new THREE.Quaternion(); }
      c.aP.copy(_fv); c.aQ.copy(_aq);
    }
    const n = Math.max(1, Math.ceil(dt / FIXED_H - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) stepSprings(h, ctx.time + i * h);
    // never let a bad step (non-finite input from the caller) poison the chains for good
    if (chains.some((c) => !Number.isFinite(c.pos[c.n - 1].x + c.pos[c.n - 1].y + c.pos[c.n - 1].z))) {
      resetSprings();
      for (const c of chains) for (let i = 0; i < c.n; i++) c.fo[i].set(0, 0, 0);
    }
    // rolls and the death fall: cloth follows the animated chain more closely so it cannot whip through the body
    const roll = st.shots.reduce((m, o) => (o.name === 'Dodge' ? Math.max(m, o.w * 0.9) : o.name === 'Die' ? Math.max(m, o.w * 0.6 * smooth01((o.t - 1.0) / 0.3)) : m), 0);
    st.pin = damp(st.pin, roll, roll > st.pin ? 16 : 8, dt);
    if (st.pin > 0.01) {
      for (const c of chains) {
        for (let i = 1; i < c.n; i++) { c.pos[i].lerp(c.anim[i], st.pin); c.prev[i].lerp(c.anim[i], st.pin); }
      }
    }
    filterSprings(dt);
    applySprings();
  }

  // ---------------------------------------------------------------- sockets
  const weaponBone = bone('weapon');
  const gripBone = bone('grip_R');
  const scabBone = bone('scabbard');
  if (weaponBone && scabBone) { // bind pose: the sword rests in the scabbard
    model.updateMatrixWorld(true);
    const m = new THREE.Matrix4().copy(scabBone.matrixWorld).invert().multiply(weaponBone.matrixWorld);
    scabRest = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    m.decompose(scabRest.p, scabRest.q, new THREE.Vector3());
  }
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
      dt = Math.min(Math.max(dt || 0, 0), 0.1);
      // hit-stop / pause (dt ~ 0): hold the last pose exactly. Stepping the springs, the IK velocity
      // estimates and the pose filters with a zero step would divide by zero (NaN cape/plume -> vanish).
      if (dt < 1e-4) { updateFlash(dt); return; }
      if (ownEnv && scene.environment) { // a world environment appeared later: use it
        for (const m of materials) if (m.envMap === ownEnv) { m.envMap = null; m.needsUpdate = true; }
      }
      updateLocomotion(dt);
      wb.dt = dt;
      applyWeaponOverride();
      updateSprings(dt);
      updateFlash(dt);
    },
    // debug / tooling
    // every clip by name (locomotion actions + the first instance of each one-shot): the game checks
    // actions[name] to decide whether a clip exists (otherwise it runs its procedural fallbacks)
    actions: { ...actions, ...Object.fromEntries(Object.entries(shotActions).map(([n, p]) => [n, p[0]])), ...(sheatheAction ? { Sheathe: sheatheAction } : {}) },
    mixer, shotActions, bones, _state: st, _weapon: weap, _legs: legs, _ik: ik, _chains: chains,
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
