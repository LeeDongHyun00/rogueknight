// Third-person follow camera.
// - Boom: orbit (yaw/pitch) around a damped pivot above the player, shoulder offset to the right.
// - Composition: the camera is *aimed* so the knight's body centre lands on a fixed screen point
//   (slightly left of centre, lower-middle), with a small lead toward the direction of travel.
//   This keeps the full knight in frame at every speed regardless of follow lag.
// - Occlusion: raycasts against real scene geometry (see occlusion.js) — a wide "soft" probe eases
//   the boom in before anything reaches the lens, a tight "hard" probe guarantees the near plane
//   never enters geometry, and the boom eases back out. Terrain is handled with heightAt().
// Contract: docs/CONTRACTS.md. yaw = boom azimuth: cam = pivot + (sin yaw, ., cos yaw) * dist.
import * as THREE from 'three';
import { createOcclusion } from './occlusion.js';
import { sweepSegment, clearance } from '../core/collide.js';

const TAU = Math.PI * 2;
const FRUSTUM_RAYS = [[0.9, 0], [0.9, 0.7], [0.9, -0.6], [0.55, 0.85], [-0.9, 0], [-0.9, 0.7], [-0.9, -0.6], [-0.55, 0.85]];
const LANES = [-1.6, -0.8, 0, 0.8, 1.6];
const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function damp(cur, target, st, smoothTime, dt) {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (st.v + omega * change) * dt;
  st.v = (st.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

export const CAM_TUNING = {
  lookHeight: 1.3,      // boom pivot above the feet (name kept for callers that poke cam.tuning)
  shoulder: 0.4,        // lateral boom offset (camera sits over the right shoulder)
  bodyHeight: 1.0,      // composition target: knight body centre above the feet
  frameLift: 0.0,       // extra aim lift (m) above the body centre -> knight sits lower in frame
  runLift: 0.0,         // additional aim lift at full run (m)
  knightHeight: 2.0,    // feet -> plume top, for keeping the head in frame when pulled in
  screenX: -0.13,       // NDC x of the body centre (centre third is |x| < 0.333)
  screenY: -0.31,       // NDC y of the body centre (lower-middle, headroom above)
  leadMax: 0.11,        // max NDC lead shift toward the direction of travel
  distWalk: 5.0, distRun: 5.35,
  fovWalk: 50, fovRun: 55,
  tDistFov: 0.6,
  pitchMin: -0.35, pitchMax: 0.9, pitchDefault: 0.18,
  sens: 0.0026,         // rad per mouse px
  tOrbit: 0.035,
  tFollowXZ: 0.075,     // a few frames of positional lag
  tFollowY: 0.16,
  lookAhead: 0.2,       // s of velocity used for the screen lead
  tLookAhead: 0.45,
  recenterDelay: 1.5,
  recenterRate: 1.1,
  groundClear: 0.3,
  lensFloor: 1.68,      // min lens height above the terrain: barley tops reach ~1.32 m (+ wind), so the
                        // near zone stays above the stalks (ENV also culls blades within ~0.6 m of the lens)
  floorLookUp: 0.32,    // NDC per metre of floor lift: pitching below the floor tilts the view up
  hardRadius: 0.28,     // lens sphere that must never touch geometry
  softRadius: 1.5,      // early-warning probe: start easing in before contact
  minDist: 0.35,
  whisker: 0.9,         // lateral clearance wanted around the lens (m)
  whiskerLook: 0.8,     // s of camera motion scanned ahead for props
  nearView: 3.2,        // props closer than this inside the frame edges push the lens away
  nearPush: 0.0,
  whiskerMax: 1.6,      // max sideways slide
  tWhisker: 0.16,
  tPullIn: 0.07, tEaseOut: 0.5,
  pullFov: 3.2, pullFovMax: 9,   // deg of extra FOV per metre of occlusion pull-in (capped)
  colliderPad: 0.3,     // lens radius vs world.colliders when the scene has no occluder meshes
  colliderSoft: 0.4,    // with meshes: colliders still ease the boom in (safety net for box walls/plinths)
  colliderTop: 2.0,     // assumed height of a collider without y1 (metres above the ground at its centre)
  minAspect: 1.33, maxPortraitFov: 74,
  bobAmp: 0.016, rollAmp: 0.004,
};

export function createFollowCam(ctx, { input, target, world }) {
  const C = CAM_TUNING;
  const camera = ctx.camera;
  const heightAt = (x, z) => (world && world.heightAt ? world.heightAt(x, z) : 0);
  const occ = createOcclusion(ctx.scene);

  const r = {
    yaw: (target.yaw || 0) + Math.PI,
    pitch: C.pitchDefault,
    dist: C.distWalk,       // desired boom length (before occlusion)
    boom: C.distWalk,       // actual boom length this frame
    fov: C.fovWalk,
    tuning: C,
  };
  let yawGoal = r.yaw, pitchGoal = r.pitch;
  const yawSt = { v: 0 }, pitchSt = { v: 0 };
  const pivot = new THREE.Vector3();
  const pvX = { v: 0 }, pvY = { v: 0 }, pvZ = { v: 0 };
  const lead = { x: 0 }, leadSt = { v: 0 };
  const distSt = { v: 0 }, fovSt = { v: 0 };
  let collDist = Infinity;
  const collSt = { v: 0 };
  let shoulderNow = C.shoulder; const shoSt = { v: 0 };
  let latNow = 0; const latSt = { v: 0 };
  let lookUp = 0; const lookUpSt = { v: 0 };
  let whiskerTick = 0, latWant = 0;
  let pullFov = 0; const pullFovSt = { v: 0 };
  let camVelX = 0, camVelZ = 0; const prevBase = new THREE.Vector3(NaN, 0, 0);
  let noLookT = 0, recenterW = 0;
  let bobPhase = 0, runAmt = 0;
  let trauma = 0, shakeT = 0;
  let override = null;

  // ---- framing overrides (setFraming) blended over the live tuning values ----
  // L holds the effective values used this frame; base values are read from cam.tuning every frame,
  // so code that pokes cam.tuning directly keeps working.
  const L = { dist: C.distWalk, distRun: C.distRun, fov: C.fovWalk, fovRun: C.fovRun, lift: 0, runLift: 0, lookHeight: C.lookHeight };
  const framing = { to: null, from: null, t: 1, dur: 0 };
  const baseParams = () => ({ dist: C.distWalk, distRun: C.distRun, fov: C.fovWalk, fovRun: C.fovRun, lift: C.frameLift, runLift: C.runLift, lookHeight: C.lookHeight });
  function targetParams() {
    const b = baseParams(), f = framing.to;
    if (!f) return b;
    const o = { ...b };
    if (typeof f.dist === 'number') { o.distRun = f.dist * (b.distRun / b.dist); o.dist = f.dist; }
    if (typeof f.fov === 'number') { o.fovRun = f.fov + (b.fovRun - b.fov); o.fov = f.fov; }
    if (typeof f.lift === 'number') o.lift = f.lift;
    if (typeof f.lookHeight === 'number') o.lookHeight = f.lookHeight;
    return o;
  }
  function updateParams(dt) {
    const to = targetParams();
    framing.t = Math.min(1, framing.t + (framing.dur > 0 ? dt / framing.dur : 1));
    const k = framing.from ? framing.t * framing.t * (3 - 2 * framing.t) : 1;
    for (const key in L) L[key] = framing.from && k < 1 ? lerp(framing.from[key], to[key], k) : to[key];
    if (k >= 1) framing.from = null;
  }

  const head = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Vector3(), P = new THREE.Vector3();
  const camPos = new THREE.Vector3(), tgt = new THREE.Vector3(), B = new THREE.Vector3(), bdir = new THREE.Vector3();
  const right = new THREE.Vector3(), upv = new THREE.Vector3(), off = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function snapPivot() {
    const p = target.position;
    pivot.set(p.x, p.y + L.lookHeight, p.z);
    pvX.v = pvY.v = pvZ.v = 0;
    lead.x = 0; leadSt.v = 0;
  }
  updateParams(0);
  snapPivot();

  function speedNorm() {
    const w = target.walkSpeed || 1.7, run = target.runSpeed || 5.5;
    return clamp(((target.speed || 0) - w) / (run - w), 0, 1);
  }

  // world.colliders (circles and oriented boxes, optional y0/y1) through the shared resolver in
  // src/core/collide.js. Returns the fraction [0..1] of the XZ segment a->b that a circle of `radius`
  // can travel before touching a collider whose vertical extent overlaps [yLo, yHi].
  const nearCols = [];
  function colliderFraction(ax, az, bx, bz, yLo, yHi, radius) {
    const cols = world && world.colliders;
    if (!cols || !cols.length) return 1;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-4) return 1;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5, reach = len * 0.5 + radius;
    nearCols.length = 0;
    for (let i = 0; i < cols.length; i++) {
      const o = cols[i];
      const br = o.type === 'box' ? Math.hypot(o.hx, o.hz) : o.r;
      if (Math.abs(o.x - mx) > reach + br || Math.abs(o.z - mz) > reach + br) continue;
      const lo = o.y0 !== undefined ? o.y0 : -Infinity;
      const hi = o.y1 !== undefined ? o.y1 : heightAt(o.x, o.z) + C.colliderTop;
      if (yHi <= lo || yLo >= hi) continue;
      nearCols.push(o);
    }
    if (!nearCols.length) return 1;
    // the knight may stand flush against a wall: never let the probe start out already touching it
    radius = Math.max(0.08, Math.min(radius, clearance(ax, az, 0, nearCols) - 0.05));
    return sweepSegment(ax, az, bx, bz, radius, nearCols, Math.max(8, Math.ceil(len / 0.1)));
  }

  // Narrow (portrait) screens: keep at least a 4:3 horizontal view (capped) and centre the shoulder.
  const aspect = () => camera.aspect || 1.78;
  function applyFov(vfov) {
    const a = aspect();
    let f = vfov;
    if (a < C.minAspect) {
      const halfH = Math.tan(THREE.MathUtils.degToRad(vfov) / 2) * C.minAspect;
      f = Math.min(C.maxPortraitFov, Math.max(vfov, THREE.MathUtils.radToDeg(2 * Math.atan(halfH / a))));
    }
    if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
  }

  // Aim the camera so world point `t` projects to NDC (sx, sy), with no roll (plus `roll`).
  function compose(cam, t, sx, sy, roll) {
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), th = tv * cam.aspect;
    const dx = sx * th, dy = sy * tv;
    const wx = t.x - cam.position.x, wy = t.y - cam.position.y, wz = t.z - cam.position.z;
    const wl = Math.hypot(wx, wy, wz) || 1e-4;
    const n = Math.sqrt(dx * dx + dy * dy + 1);
    // pitch P so that the local ray (dx,dy,-1) reaches the target's elevation
    const s = clamp((wy / wl) * n / Math.sqrt(1 + dy * dy), -1, 1);
    const Pp = Math.asin(s) - Math.atan(dy);
    const ux = dx, uz = dy * Math.sin(Pp) - Math.cos(Pp);
    const Y = Math.atan2(wx, wz) - Math.atan2(ux, uz);
    euler.set(Pp, Y, roll || 0, 'YXZ');
    cam.quaternion.setFromEuler(euler);
  }

  r.update = (dt) => {
    if (dt <= 0) dt = 1e-4;
    const p = target.position;
    const sn = speedNorm();
    const moving = (target.speed || 0) > 0.4;
    updateParams(dt);

    // ---- orbit input ----
    const lk = (input && input.look) || { dx: 0, dy: 0 };
    const ldx = lk.dx || 0, ldy = lk.dy || 0;
    if (Math.abs(ldx) + Math.abs(ldy) > 0.01) {
      yawGoal -= ldx * C.sens;
      pitchGoal += ldy * C.sens * 0.85;
      noLookT = 0;
    } else noLookT += dt;
    pitchGoal = clamp(pitchGoal, C.pitchMin, C.pitchMax);

    // ---- lazy auto-recenter behind the player (only while moving, after a pause in look input) ----
    const wantW = moving && noLookT > C.recenterDelay ? 1 : 0;
    recenterW = lerp(recenterW, wantW, 1 - Math.exp(-dt * (wantW ? 1.5 : 6)));
    if (recenterW > 0.001) {
      const behind = (target.yaw || 0) + Math.PI;
      const d = wrap(behind - yawGoal);
      const facing = 1 - smooth01(1.9, 2.7, Math.abs(d)); // never swing round when running at the camera
      const rate = C.recenterRate * lerp(0.35, 1, sn) * facing * recenterW;
      yawGoal += d * (1 - Math.exp(-dt * rate));
      const pd = C.pitchDefault - pitchGoal;
      pitchGoal += pd * (1 - Math.exp(-dt * 0.6 * recenterW * lerp(0.4, 1, sn)));
    }
    yawGoal = r.yaw + wrap(yawGoal - r.yaw);
    r.yaw = damp(r.yaw, yawGoal, yawSt, C.tOrbit, dt);
    r.pitch = damp(r.pitch, pitchGoal, pitchSt, C.tOrbit, dt);
    if (Math.abs(r.yaw) > 1e4) { r.yaw = wrap(r.yaw); yawGoal = r.yaw; }

    // ---- follow ----
    pivot.x = damp(pivot.x, p.x, pvX, C.tFollowXZ, dt);
    pivot.z = damp(pivot.z, p.z, pvZ, C.tFollowXZ, dt);
    pivot.y = damp(pivot.y, p.y + L.lookHeight, pvY, C.tFollowY, dt);

    r.dist = damp(r.dist, lerp(L.dist, L.distRun, sn), distSt, C.tDistFov, dt);
    r.fov = damp(r.fov, lerp(L.fov, L.fovRun, sn), fovSt, C.tDistFov, dt);
    applyFov(r.fov);

    // ---- footfall bob (run only, very subtle) ----
    runAmt = lerp(runAmt, sn * sn, 1 - Math.exp(-dt * 4));
    bobPhase += dt * lerp(1.6, 2.8, sn) * Math.PI; // half-cycle per step
    const bob = (0.6 - Math.abs(Math.sin(bobPhase))) * C.bobAmp * runAmt;
    const roll = Math.sin(bobPhase) * C.rollAmp * runAmt;

    // ---- shake ----
    shakeT += dt;
    trauma = Math.max(0, trauma - dt * 1.4);
    const sh = trauma * trauma;
    const n1 = Math.sin(shakeT * 37.1) * 0.6 + Math.sin(shakeT * 61.7 + 1.3) * 0.4;
    const n2 = Math.sin(shakeT * 43.3 + 2.1) * 0.6 + Math.sin(shakeT * 71.9 + 0.4) * 0.4;
    const n3 = Math.sin(shakeT * 29.3 + 4.2) * 0.5 + Math.sin(shakeT * 53.1 + 2.7) * 0.5;

    if (override) {
      camera.position.copy(override.pos);
      if (override.look) camera.lookAt(override.look);
      if (sh > 0) { camera.rotateY(n1 * 0.02 * sh); camera.rotateX(n2 * 0.02 * sh); camera.rotateZ(n3 * 0.02 * sh); }
      return;
    }

    // ---- boom geometry ----
    const cp = Math.cos(r.pitch), spch = Math.sin(r.pitch);
    const ox = Math.sin(r.yaw) * cp, oy = spch, oz = Math.cos(r.yaw) * cp;
    right.set(oz, 0, -ox).normalize();              // camera right (looking along -offset)
    upv.set(-ox * oy, cp * cp, -oz * oy).normalize(); // camera up, perpendicular to the boom
    const portrait = clamp(aspect() / 1.5, 0.25, 1);

    // occlusion probes only consider geometry near the boom
    const reach = r.dist + C.softRadius + C.shoulder + 0.5;
    head.set(p.x, pivot.y, p.z);
    occ.prepare(dt, pivot.x + ox * r.dist * 0.5, pivot.y + oy * r.dist * 0.5, pivot.z + oz * r.dist * 0.5, reach * 0.5 + C.whisker + 0.6);
    const useMeshes = occ.count > 0;

    // shoulder: shrink it if something sits right beside the knight's shoulder
    let shoWant = C.shoulder * portrait;
    if (useMeshes) {
      E.copy(head).addScaledVector(right, shoWant + C.hardRadius);
      const h = occ.cast(head, E);
      if (h < Infinity) shoWant = Math.max(0, h - C.hardRadius - 0.05);
    }
    shoulderNow = shoWant < shoulderNow ? shoWant : damp(shoulderNow, shoWant, shoSt, 0.35, dt);
    S.copy(pivot).addScaledVector(right, shoulderNow);

    const D = r.dist;

    // 1) whiskers on the unobstructed boom end: swing the lens sideways (a small local rotation of the
    //    boom about the shoulder, cam.yaw untouched) away from props it is about to pass, so a lantern
    //    beside the lens never fills the frame even when it does not block the knight. Lanes parallel
    //    to the lens' motion look ahead ~1 s, lateral rays catch props alongside, and frustum-edge rays
    //    catch props close to the lens inside the view.
    B.set(S.x + ox * D, S.y + oy * D, S.z + oz * D);
    if (prevBase.x === prevBase.x) {
      camVelX = lerp(camVelX, (B.x - prevBase.x) / dt, 1 - Math.exp(-dt * 10));
      camVelZ = lerp(camVelZ, (B.z - prevBase.z) / dt, 1 - Math.exp(-dt * 10));
    }
    if (!(Math.abs(camVelX) < 50 && Math.abs(camVelZ) < 50)) camVelX = camVelZ = 0;
    prevBase.copy(B);
    // (evaluated every other frame: the result is smoothed anyway, and it halves the ray budget)
    whiskerTick = (whiskerTick + 1) % 2;
    if (useMeshes && whiskerTick === 0) {
      latWant = 0;
      const C0 = C.whisker, W = C0 + 0.6;
      let hiL = C.whiskerMax, loL = -C.whiskerMax; // allowed lateral range [loL, hiL]
      let centreHit = false, rightBias = 0;
      const need = (o, w) => { // obstacle surface around lateral offset o, weight w (0..1)
        const c = C0 * w;
        if (o > 0.05) hiL = Math.min(hiL, o - c);
        else if (o < -0.05) loL = Math.max(loL, o + c);
        else centreHit = true;
        rightBias += o * w;
      };
      E.copy(B).addScaledVector(right, W); let h = occ.cast(B, E); if (h < W) need(h, 1);
      E.copy(B).addScaledVector(right, -W); h = occ.cast(B, E); if (h < W) need(-h, 1);
      const sp = Math.hypot(camVelX, camVelZ);
      if (sp > 0.6) {
        const dx = camVelX / sp, dz = camVelZ / sp, len = sp * C.whiskerLook + 0.6;
        for (const o of LANES) {
          P.copy(B).addScaledVector(right, o);
          E.set(P.x + dx * len, P.y, P.z + dz * len);
          h = occ.cast(P, E);
          if (h < len) need(o, 1 - 0.45 * (h / len));
        }
      }
      const fvx = p.x - B.x, fvy = p.y + C.bodyHeight - B.y, fvz = p.z - B.z;
      const fl = Math.hypot(fvx, fvy, fvz) || 1;
      const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * camera.aspect;
      let fr = 0, flft = 0;
      if (C.nearPush > 0) for (const [sx, sy] of FRUSTUM_RAYS) {
        P.set(fvx / fl + right.x * sx * th + upv.x * sy * tv, fvy / fl + upv.y * sy * tv, fvz / fl + right.z * sx * th + upv.z * sy * tv).normalize();
        E.copy(B).addScaledVector(P, C.nearView);
        h = occ.cast(B, E);
        if (h < C.nearView) {
          const push = (1 - h / C.nearView) * C.nearPush;
          if (sx > 0) fr = Math.max(fr, push); else flft = Math.max(flft, push);
        }
      }
      if (fr > 0) hiL = Math.min(hiL, -fr);
      if (flft > 0) loL = Math.max(loL, flft);
      if (centreHit) { if (rightBias >= 0) hiL = Math.min(hiL, -C0); else loL = Math.max(loL, C0); }
      latWant = loL <= hiL ? clamp(0, loL, hiL) : (loL + hiL) * 0.5;
      latWant = clamp(latWant, -C.whiskerMax, C.whiskerMax);
    } else if (!useMeshes) latWant = 0;
    latNow = damp(latNow, latWant, latSt, C.tWhisker, dt);
    // swung boom direction
    bdir.set(ox * D + right.x * latNow, oy * D, oz * D + right.z * latNow).normalize();

    // 2) occlusion along the swung boom: centre ray + hard ring (lens) + soft ring (early warning)
    let hard = D, soft = D;
    if (useMeshes) {
      const probe = (lat, ver, radius) => {
        E.copy(S).addScaledVector(bdir, D).addScaledVector(right, lat * radius).addScaledVector(upv, ver * radius);
        const h = occ.cast(S, E);
        if (h === Infinity) return D;
        return (h / S.distanceTo(E)) * D;
      };
      const c0 = probe(0, 0, 0);
      soft = Math.min(c0, probe(1, 0, C.softRadius), probe(-1, 0, C.softRadius), probe(0.7, 0.7, C.softRadius), probe(-0.7, 0.7, C.softRadius)) - 0.1;
      // the lens ring only matters when something is already near the boom (saves rays in the open)
      const down = probe(0, -1, C.hardRadius);
      hard = soft < D - 0.11 || down < D
        ? Math.min(c0, down, probe(1, 0, C.hardRadius), probe(-1, 0, C.hardRadius), probe(0, 1, C.hardRadius)) - C.hardRadius * 0.5
        : D;
      if (c0 < D) hard = Math.min(hard, c0 - C.hardRadius);
      // line of sight from the knight's head itself (the shoulder point can see round a column edge
      // that still hides the knight)
      E.copy(S).addScaledVector(bdir, D);
      const los = occ.cast(head, E);
      if (los < Infinity) { const f = los / head.distanceTo(E); hard = Math.min(hard, f * D - C.hardRadius); soft = Math.min(soft, f * D - 0.1); }
    }
    {
      // world.colliders: the only obstacles in a mesh-less world, and a smoothed safety net otherwise
      const ex = S.x + bdir.x * D, ey = S.y + bdir.y * D, ez = S.z + bdir.z * D;
      const yLo = Math.min(S.y, ey) - 0.3, yHi = Math.max(S.y, ey) + 0.3;
      if (useMeshes) {
        const f = colliderFraction(p.x, p.z, ex, ez, yLo, yHi, C.colliderSoft);
        if (f < 1) soft = Math.min(soft, f * D - 0.1);
      } else {
        const f = colliderFraction(p.x, p.z, ex, ez, yLo, yHi, C.colliderPad);
        hard = soft = f * D - 0.15;
      }
    }
    hard = Math.max(C.minDist, hard); soft = Math.max(C.minDist, Math.min(soft, D));
    if (!(collDist <= D + 0.01)) { collDist = soft; collSt.v = 0; }
    const prevColl = collDist;
    collDist = damp(collDist, soft, collSt, soft < collDist ? C.tPullIn : C.tEaseOut, dt);
    if ((prevColl - soft) * (collDist - soft) < 0) { collDist = soft; collSt.v = 0; } // never overshoot
    if (collDist < C.minDist) { collDist = C.minDist; collSt.v = 0; }
    const boom = Math.min(collDist, hard, D);
    if (boom < collDist) { collDist = boom; collSt.v = 0; }
    r.boom = boom;
    // a pulled-in boom widens the lens a little so the knight does not balloon in frame
    pullFov = damp(pullFov, Math.min(C.pullFovMax, Math.max(0, D - boom) * C.pullFov), pullFovSt, 0.15, dt);
    applyFov(r.fov + pullFov);

    camPos.copy(S).addScaledVector(bdir, boom);
    camPos.y += bob;

    // terrain: lift the camera so the lens and the boom stay above the ground
    // (lens floor sits above the barley so a low orbit never buries the lens in stalks)
    let lift = heightAt(camPos.x, camPos.z) + Math.max(C.groundClear, C.lensFloor) - camPos.y;
    for (const f of [0.4, 0.7]) {
      const x = lerp(S.x, camPos.x, f), z = lerp(S.z, camPos.z, f), y = lerp(S.y, camPos.y, f);
      lift = Math.max(lift, (heightAt(x, z) + C.groundClear * 0.6 - y) / f);
    }
    if (lift > 0) camPos.y += lift;
    // a boom pressed against the floor turns into looking up (more sky, knight lower in frame)
    lookUp = damp(lookUp, clamp(Math.max(0, lift) * C.floorLookUp, 0, 0.42), lookUpSt, 0.12, dt);
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);

    // ---- composition ----
    const vel = target.velocity;
    const latVel = vel ? vel.x * right.x + vel.z * right.z : 0;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect;
    const leadWant = clamp(-(latVel * C.lookAhead) / Math.max(1, boom * tanH), -C.leadMax, C.leadMax);
    lead.x = damp(lead.x, leadWant, leadSt, C.tLookAhead, dt);
    const sx = clamp(C.screenX * portrait + lead.x, -0.3, 0.3);
    const aimUp = C.bodyHeight + L.lift + L.runLift * sn;
    tgt.set(p.x, p.y + aimUp, p.z);
    // keep the whole knight in frame: plume below the top edge when pulled in close, feet above the
    // bottom edge when the aim is lifted (setFraming lift)
    const depth = Math.max(0.5, camPos.distanceTo(tgt));
    const k = 1 / (depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    let sy = Math.min(C.screenY, 0.86 - (C.knightHeight - aimUp) * k);
    sy = Math.max(sy, -0.93 + aimUp * k);
    sy = clamp(sy - lookUp, -0.78, 0.4);
    compose(camera, tgt, sx, sy, roll);
    if (sh > 0) {
      camera.rotateY(n1 * 0.035 * sh);
      camera.rotateX(n2 * 0.03 * sh);
      camera.rotateZ(n3 * 0.025 * sh);
    }
  };

  r.setOrbit = (yaw, pitch, snap = true) => {
    if (typeof yaw === 'number') yawGoal = yaw;
    if (typeof pitch === 'number') pitchGoal = clamp(pitch, C.pitchMin, C.pitchMax);
    noLookT = 0; recenterW = 0;
    if (snap) {
      r.yaw = yawGoal; r.pitch = pitchGoal; yawSt.v = pitchSt.v = 0;
      snapPivot();
      r.dist = lerp(L.dist, L.distRun, speedNorm()); distSt.v = 0;
      r.fov = lerp(L.fov, L.fovRun, speedNorm()); fovSt.v = 0;
      collDist = Infinity; latNow = 0; latSt.v = 0; prevBase.set(NaN, 0, 0); camVelX = camVelZ = 0; shoulderNow = C.shoulder; shoSt.v = 0;
    }
  };

  r.setOverride = (pos, look) => {
    if (!pos) { override = null; return; }
    override = {
      pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z),
      look: look ? (look.clone ? look.clone() : new THREE.Vector3(look.x, look.y, look.z)) : null,
    };
  };

  r.shake = (amount = 0.5) => { trauma = clamp(trauma + amount, 0, 1); };

  // setFraming({ dist, lift, fov, lookHeight } | null, blendSeconds = 1)
  // Temporarily reframe the follow camera (e.g. a boss fight): dist = walk boom length in m (run
  // keeps the same ratio), lift = aim raise in m above the knight's body centre (knight sits lower,
  // more sky/boss above), fov = vertical FOV in degrees at walk (run keeps its extra widening),
  // lookHeight = boom pivot above the feet. Omitted fields keep the defaults. null blends back to
  // the defaults. Blends are smoothstepped from whatever is currently in effect, so calls may overlap.
  r.setFraming = (f, blendSeconds = 1) => {
    framing.from = { ...L };
    framing.to = f ? { ...f } : null;
    framing.t = 0; framing.dur = Math.max(0, blendSeconds || 0);
    if (framing.dur === 0) updateParams(0);
  };
  r.getFraming = () => ({ ...L });
  r.refreshOccluders = () => occ.refresh();
  r.occlusion = occ;

  return r;
}
