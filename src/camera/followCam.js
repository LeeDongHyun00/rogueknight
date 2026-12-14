// Third-person follow camera: over-the-shoulder framing, critically-damped follow, look-ahead,
// free orbit, lazy auto-recenter, run pull-back + FOV, subtle footfall bob, shake, collision.
// Contract: docs/CONTRACTS.md. yaw = camera offset azimuth: cam = pivot + (sin yaw, ., cos yaw)*dist.
import * as THREE from 'three';

const TAU = Math.PI * 2;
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
  lookHeight: 1.5,      // pivot above the feet
  shoulder: 0.45,       // lateral offset (character sits left of centre)
  frameLift: 0.0,       // aim offset above the pivot at walk distance
  runLift: 0.38,        // extra aim lift at full run distance (keeps the knight low in frame)
  distWalk: 3.8, distRun: 4.8,
  fovWalk: 50, fovRun: 56,
  tDistFov: 0.55,
  pitchMin: -0.35, pitchMax: 0.9, pitchDefault: 0.18,
  sens: 0.0026,         // rad per mouse px
  tOrbit: 0.035,        // tiny orbit smoothing (keeps mouse crisp, hides frame jitter)
  tFollowXZ: 0.075,     // a few frames of positional lag
  tFollowY: 0.16,
  lookAhead: 0.2,       // seconds of velocity to lead by
  lookAheadMax: 1.1,
  tLookAhead: 0.45,
  lookAheadDepth: 0.3,  // fraction of look-ahead applied along the view axis
  recenterDelay: 1.5,
  recenterRate: 1.1,    // 1/s exponential toward behind-the-player at run
  groundClear: 0.3,
  colliderPad: 0.3,
  tCollideOut: 0.35,
  minAspect: 1.33, maxPortraitFov: 74,
  bobAmp: 0.018, rollAmp: 0.0045,
};

export function createFollowCam(ctx, { input, target, world }) {
  const C = CAM_TUNING;
  const camera = ctx.camera;
  const heightAt = (x, z) => (world && world.heightAt ? world.heightAt(x, z) : 0);

  const r = {
    yaw: (target.yaw || 0) + Math.PI,
    pitch: C.pitchDefault,
    dist: C.distWalk,
    fov: C.fovWalk,
    tuning: C,
  };
  let yawGoal = r.yaw, pitchGoal = r.pitch;
  const yawSt = { v: 0 }, pitchSt = { v: 0 };
  const pivot = new THREE.Vector3();
  const pvX = { v: 0 }, pvY = { v: 0 }, pvZ = { v: 0 };
  const ahead = new THREE.Vector3();
  const ahX = { v: 0 }, ahZ = { v: 0 };
  const distSt = { v: 0 }, fovSt = { v: 0 };
  let collDist = Infinity;
  const collSt = { v: 0 };
  let noLookT = 0, recenterW = 0;
  let bobPhase = 0, runAmt = 0;
  let trauma = 0, shakeT = 0;
  let override = null;
  let hasOverrideLook = false;

  const tmp = new THREE.Vector3(), camPos = new THREE.Vector3(), lookAt = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function snapPivot() {
    const p = target.position;
    pivot.set(p.x, p.y + C.lookHeight, p.z);
    pvX.v = pvY.v = pvZ.v = 0;
    ahead.set(0, 0, 0); ahX.v = ahZ.v = 0;
  }
  snapPivot();

  function speedNorm() {
    const w = target.walkSpeed || 1.7, run = target.runSpeed || 5.5;
    return clamp(((target.speed || 0) - w) / (run - w), 0, 1);
  }

  // Ray (XZ) from a -> b against collider circles; returns the smallest safe fraction 0..1.
  function colliderFraction(ax, az, bx, bz) {
    const cols = world && world.colliders;
    if (!cols || !cols.length) return 1;
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz;
    if (L2 < 1e-6) return 1;
    let best = 1;
    for (let i = 0; i < cols.length; i++) {
      const o = cols[i];
      const rr = o.r + C.colliderPad;
      const fx = ax - o.x, fz = az - o.z;
      const bq = fx * dx + fz * dz;
      const cq = fx * fx + fz * fz - rr * rr;
      if (cq < 0) continue; // pivot inside padded circle: ignore (player pushed out of real radius)
      const disc = bq * bq - L2 * cq;
      if (disc < 0) continue;
      const t = (-bq - Math.sqrt(disc)) / L2;
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }

  // Narrow (portrait / near-square) screens: widen the vertical FOV so the horizontal view never
  // drops below that of a 4:3 screen (capped), and pull the shoulder offset toward centre.
  const portraitAdjust = () => clamp((camera.aspect || 1.78) / 1.5, 0.25, 1);
  function applyFov(vfov) {
    const a = camera.aspect || 1.78;
    let f = vfov;
    if (a < C.minAspect) {
      const halfH = Math.tan(THREE.MathUtils.degToRad(vfov) / 2) * C.minAspect;
      f = Math.min(C.maxPortraitFov, Math.max(vfov, THREE.MathUtils.radToDeg(2 * Math.atan(halfH / a))));
    }
    if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
  }

  r.update = (dt) => {
    if (dt <= 0) dt = 1e-4;
    const p = target.position;
    const sn = speedNorm();
    const moving = (target.speed || 0) > 0.4;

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
      // do not swing round when the player runs toward the camera; act most on sideways motion
      const facing = 1 - smooth01(1.9, 2.7, Math.abs(d));
      const rate = C.recenterRate * lerp(0.35, 1, sn) * facing * recenterW;
      yawGoal += d * (1 - Math.exp(-dt * rate));
      const pd = C.pitchDefault - pitchGoal;
      pitchGoal += pd * (1 - Math.exp(-dt * 0.6 * recenterW * lerp(0.4, 1, sn)));
    }
    // keep yawGoal near yaw to avoid long-way spins after wrap
    yawGoal = r.yaw + wrap(yawGoal - r.yaw);
    r.yaw = damp(r.yaw, yawGoal, yawSt, C.tOrbit, dt);
    r.pitch = damp(r.pitch, pitchGoal, pitchSt, C.tOrbit, dt);
    if (Math.abs(r.yaw) > 1e4) { r.yaw = wrap(r.yaw); yawGoal = r.yaw; }

    // ---- follow ----
    const vel = target.velocity || tmp.set(0, 0, 0);
    let ax = vel.x * C.lookAhead, az = vel.z * C.lookAhead;
    const al = Math.hypot(ax, az);
    if (al > C.lookAheadMax) { ax *= C.lookAheadMax / al; az *= C.lookAheadMax / al; }
    ahead.x = damp(ahead.x, ax, ahX, C.tLookAhead, dt);
    ahead.z = damp(ahead.z, az, ahZ, C.tLookAhead, dt);
    pivot.x = damp(pivot.x, p.x, pvX, C.tFollowXZ, dt);
    pivot.z = damp(pivot.z, p.z, pvZ, C.tFollowXZ, dt);
    pivot.y = damp(pivot.y, p.y + C.lookHeight, pvY, C.tFollowY, dt);

    // ---- distance / fov ----
    r.dist = damp(r.dist, lerp(C.distWalk, C.distRun, sn), distSt, C.tDistFov, dt);
    r.fov = damp(r.fov, lerp(C.fovWalk, C.fovRun, sn), fovSt, C.tDistFov, dt);

    // ---- footfall bob (run only, very subtle) ----
    runAmt = lerp(runAmt, sn * sn, 1 - Math.exp(-dt * 4));
    const stepHz = lerp(1.6, 2.8, sn); // steps per second
    bobPhase += dt * stepHz * Math.PI; // one half-cycle per step
    const bob = -Math.abs(Math.sin(bobPhase)) * C.bobAmp * runAmt + C.bobAmp * 0.6 * runAmt;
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
      if (hasOverrideLook) camera.lookAt(override.look);
      if (sh > 0) { camera.rotateZ(n3 * 0.02 * sh); camera.rotateX(n2 * 0.02 * sh); camera.rotateY(n1 * 0.02 * sh); }
      applyFov(r.fov);
      return;
    }

    // ---- compose ----
    const cy = Math.cos(r.pitch), sy = Math.sin(r.pitch);
    const ox = Math.sin(r.yaw) * cy, oy = sy, oz = Math.cos(r.yaw) * cy;
    // camera right (looking along -offset): right = forward x up, forward = (-ox, -, -oz)
    right.set(oz, 0, -ox).normalize();
    // shoulder offset applies to both the eye and the aim point (parallel shift)
    // look-ahead: full strength sideways (leads turns on screen), damped along the view axis so it
    // does not eat into the run pull-back distance
    const aLat = ahead.x * right.x + ahead.z * right.z;
    const aDep = (ahead.x * -ox + ahead.z * -oz) / Math.max(1e-4, cy);
    const ldX = right.x * aLat + (-ox / Math.max(1e-4, cy)) * aDep * C.lookAheadDepth;
    const ldZ = right.z * aLat + (-oz / Math.max(1e-4, cy)) * aDep * C.lookAheadDepth;
    const sho = C.shoulder * portraitAdjust();
    const shX = right.x * sho + ldX, shZ = right.z * sho + ldZ;
    const aimX = pivot.x + shX, aimZ = pivot.z + shZ, aimY = pivot.y;

    // collision: pull in when a collider blocks pivot -> camera
    let want = r.dist;
    const ex = aimX + ox * want, ez = aimZ + oz * want;
    const frac = colliderFraction(p.x, p.z, ex, ez);
    const blocked = Math.max(0.8, frac * want - 0.15);
    if (blocked < collDist) { collDist = blocked; collSt.v = 0; }
    else collDist = damp(collDist, Math.min(blocked, want + 0.01), collSt, C.tCollideOut, dt);
    const d = Math.min(want, collDist);
    if (collDist > want) collDist = want + 0.01;

    camPos.set(aimX + ox * d, aimY + oy * d + bob, aimZ + oz * d);
    // ground clearance: at the camera and along the last stretch of the boom
    let minY = heightAt(camPos.x, camPos.z) + C.groundClear;
    const midX = lerp(aimX, camPos.x, 0.7), midZ = lerp(aimZ, camPos.z, 0.7);
    minY = Math.max(minY, heightAt(midX, midZ) + C.groundClear * 0.7);
    if (camPos.y < minY) camPos.y = minY;

    // as the boom lengthens, raise the aim a touch so the knight stays in the lower part of frame
    const lift = C.frameLift + C.runLift * clamp((r.dist - C.distWalk) / (C.distRun - C.distWalk), 0, 1);
    lookAt.set(aimX, aimY + lift, aimZ);
    camera.position.copy(camPos);
    camera.up.copy(up);
    camera.lookAt(lookAt);
    if (roll) camera.rotateZ(roll);
    if (sh > 0) {
      camera.rotateY(n1 * 0.035 * sh);
      camera.rotateX(n2 * 0.03 * sh);
      camera.rotateZ(n3 * 0.025 * sh);
    }
    applyFov(r.fov);
  };

  r.setOrbit = (yaw, pitch, snap = true) => {
    if (typeof yaw === 'number') yawGoal = yaw;
    if (typeof pitch === 'number') pitchGoal = clamp(pitch, C.pitchMin, C.pitchMax);
    noLookT = 0; recenterW = 0;
    if (snap) {
      r.yaw = yawGoal; r.pitch = pitchGoal; yawSt.v = pitchSt.v = 0;
      snapPivot();
      r.dist = lerp(C.distWalk, C.distRun, speedNorm()); distSt.v = 0;
      r.fov = lerp(C.fovWalk, C.fovRun, speedNorm()); fovSt.v = 0;
      collDist = Infinity;
    }
  };

  r.setOverride = (pos, look) => {
    if (!pos) { override = null; hasOverrideLook = false; return; }
    override = { pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), look: look ? (look.clone ? look.clone() : new THREE.Vector3(look.x, look.y, look.z)) : null };
    hasOverrideLook = !!look;
  };

  r.shake = (amount = 0.5) => { trauma = clamp(trauma + amount, 0, 1); };

  return r;
}
