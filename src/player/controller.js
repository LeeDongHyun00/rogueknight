// Locomotion controller — camera-relative movement for a heavy armoured knight.
// Contract: docs/CONTRACTS.md. Pure dt-driven (no wall clock) so captures are deterministic.
import * as THREE from 'three';
import { resolveCircle } from '../core/collide.js';

const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// Critically-damped smoothing (closed form, stable for any dt). state = { v }.
function smoothDamp(cur, target, st, smoothTime, dt) {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (st.v + omega * change) * dt;
  st.v = (st.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

export const TUNING = {
  walkSpeed: 1.7,
  runSpeed: 5.5,
  // Collision radius = the knight's torso/pauldron half-width measured from knight.glb in bind pose
  // (body vertices 0.25-1.6 m: p90 0.32-0.37 m, pauldrons p98 0.395 m); arms/cape may overhang.
  radius: 0.38,
  // smooth times (critically damped): ~2x is the 90% rise time
  tAccelWalk: 0.12,   // 0 -> walk ~0.25 s
  tAccelRun: 0.24,    // 0 -> run  ~0.5 s
  tDecelRun: 0.23,    // run -> stop ~0.45 s
  tDecelWalk: 0.1,
  tPivotBrake: 0.11,  // hard plant before a reversal
  runEnter: 3.3, runExit: 2.8, // m/s state hysteresis
  stopUntil: 0.3,
  turnIdle: 11.0,     // rad/s max turn rate at standstill
  turnWalk: 8.0,
  turnRun: 4.2,
  turnGain: 9.0,      // proportional gain angle -> desired rate
  tTurnResp: 0.05,    // turn-rate response smoothing
  pivotAngle: (135 * Math.PI) / 180,
  pivotMinSpeed: 2.4, // only pivot when moving faster than this
  pivotTurn: 15.0,    // rad/s during the plant-and-turn
};

export function createController(ctx, { input, world, cameraYaw }) {
  const T = TUNING;
  const c = {
    position: (world.spawn ? world.spawn.clone() : new THREE.Vector3()),
    velocity: new THREE.Vector3(),
    yaw: world.spawnYaw || 0,
    // speed = the knight's actual horizontal locomotion speed over the ground this frame (m/s):
    // after collisions, excluding game impulses (dodge/attack steps). Feed it to the clip-rate
    // scaling (character.setLocomotion) and the feet will not skate. cmdSpeed = commanded speed.
    speed: 0, cmdSpeed: 0, groundSpeed: 0, state: 'idle', turnRate: 0, accel: 0,
    walkSpeed: T.walkSpeed, runSpeed: T.runSpeed, radius: T.radius,
    moveIntent: 0,      // 0..1 stick magnitude this frame
    pivoting: false,
    tuning: T,
    // ---- phase-2 additions (GAME track). Defaults leave locomotion untouched. ----
    moveScale: 1,       // 0..1 multiplier on target speed (attacks slow the knight)
    locked: false,      // ignore movement input (dodge, stagger, cutscenes)
    timeScale: 1,       // hit-stop / slow-mo multiplier on dt
  };
  // addImpulse: fixed slots, linear decay (no per-frame allocation)
  const imp = [];
  for (let i = 0; i < 4; i++) imp.push({ vx: 0, vz: 0, t: 0, dur: 0 });
  let face = null;      // { yaw, rate } facing request
  const faceReq = { yaw: 0, rate: 0 };
  c.position.y = world.heightAt ? world.heightAt(c.position.x, c.position.z) : c.position.y;

  const spd = { v: 0 };
  const trn = { v: 0 };
  let pivot = null;     // { yaw } target heading while planting for a sharp reversal
  let lastSpeed = 0;
  let accelSm = 0;
  const prev = new THREE.Vector3();

  function desiredFromInput() {
    const m = input.move || { x: 0, y: 0 };
    let mx = m.x || 0, my = m.y || 0;
    let mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
    if (mag < 0.08) return null;
    const h = cameraYaw();
    // camera heading forward = (sin h, cos h); screen-right = (-cos h, sin h)
    const dx = my * Math.sin(h) - mx * Math.cos(h);
    const dz = my * Math.cos(h) + mx * Math.sin(h);
    return { yaw: Math.atan2(dx, dz), mag };
  }

  c.faceYaw = (yaw, rate = Infinity) => {
    faceReq.yaw = yaw; faceReq.rate = rate; face = faceReq;
    if (!(rate < 1e6)) { c.yaw = wrap(yaw); c.turnRate = 0; trn.v = 0; face = null; }
  };
  c.clearFace = () => { face = null; };
  c.addImpulse = (vx, vz, seconds = 0.2) => {
    let s = imp[0];
    for (let i = 0; i < imp.length; i++) { if (imp[i].t <= 0) { s = imp[i]; break; } if (imp[i].t < s.t) s = imp[i]; }
    s.vx = vx; s.vz = vz; s.dur = Math.max(1e-3, seconds); s.t = s.dur;
  };
  c.clearImpulses = () => { for (let i = 0; i < imp.length; i++) imp[i].t = 0; };

  c.update = (dtIn) => {
    const dt = dtIn * (c.timeScale ?? 1);
    if (dt <= 0) return;
    const want = c.locked ? null : desiredFromInput();
    c.moveIntent = want ? want.mag : 0;
    const run = !!input.run;

    // ---- target speed ----
    let target = 0;
    if (want) {
      target = run ? lerp(T.walkSpeed, T.runSpeed, clamp((want.mag - 0.25) / 0.6, 0, 1)) * Math.min(1, want.mag / 0.25)
                   : T.walkSpeed * want.mag;
      if (c.moveScale !== 1) target *= clamp(c.moveScale, 0, 1);
    }

    // ---- sharp reversal: plant, pivot, go ----
    if (want && !pivot && c.cmdSpeed > T.pivotMinSpeed && Math.abs(wrap(want.yaw - c.yaw)) > T.pivotAngle) {
      pivot = { yaw: want.yaw };
    }
    if (pivot) {
      if (!want) pivot = null;
      else { pivot.yaw = want.yaw; if (!pivot.turning && c.cmdSpeed <= 0.9) pivot.turning = true; }
    }

    // ease off the throttle through tight turns (heavy body, planted feet)
    if (want && !pivot) {
      const a = Math.abs(wrap(want.yaw - c.yaw));
      const k = clamp((a - 0.6) / 1.6, 0, 1);
      target *= 1 - 0.35 * k * k * (3 - 2 * k);
    }

    let smoothT;
    if (pivot && !pivot.turning) { target = 0; smoothT = T.tPivotBrake; }
    else if (pivot) { target = Math.min(target, 0.7); smoothT = T.tAccelWalk; }
    else if (target >= c.cmdSpeed) smoothT = target > T.walkSpeed + 0.2 ? T.tAccelRun : T.tAccelWalk;
    else smoothT = c.cmdSpeed > T.walkSpeed + 0.4 ? T.tDecelRun : T.tDecelWalk;
    let ns = smoothDamp(c.cmdSpeed, target, spd, smoothT, dt);
    if (ns < 0) { ns = 0; spd.v = 0; }
    if (!want && ns < 0.02) { ns = 0; spd.v = 0; }
    c.cmdSpeed = ns;

    // ---- facing ----
    let rateTarget = 0;
    if (face) {
      // game-driven facing (soft lock / aim assist) overrides input heading
      const diff = wrap(face.yaw - c.yaw);
      rateTarget = clamp(diff * T.turnGain * 2, -face.rate, face.rate);
      if (Math.abs(rateTarget * dt) > Math.abs(diff)) rateTarget = diff / dt;
      if (Math.abs(diff) < 0.01) face = null;
      pivot = null;
    } else if (want) {
      const goal = pivot ? pivot.yaw : want.yaw;
      const diff = wrap(goal - c.yaw);
      const sn = clamp(c.cmdSpeed / T.runSpeed, 0, 1);
      let maxRate = sn < 0.31 ? lerp(T.turnIdle, T.turnWalk, sn / 0.31) : lerp(T.turnWalk, T.turnRun, (sn - 0.31) / 0.69);
      if (pivot) maxRate = pivot.turning ? T.pivotTurn : 1.2; // hold heading while braking, then whip round
      rateTarget = clamp(diff * T.turnGain, -maxRate, maxRate);
      // never overshoot within one frame
      if (Math.abs(rateTarget * dt) > Math.abs(diff)) rateTarget = diff / dt;
      if (pivot && pivot.turning && Math.abs(diff) < 0.35) pivot = null;
    }
    c.turnRate = smoothDamp(c.turnRate, rateTarget, trn, T.tTurnResp, dt);
    c.yaw = wrap(c.yaw + c.turnRate * dt);

    // ---- move ----
    prev.copy(c.position);
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    c.position.x += fx * c.cmdSpeed * dt;
    c.position.z += fz * c.cmdSpeed * dt;
    let ix = 0, iz = 0;
    for (let i = 0; i < imp.length; i++) {
      const s = imp[i];
      if (s.t <= 0) continue;
      const k = s.t / s.dur;            // linear decay
      ix += s.vx * k * dt; iz += s.vz * k * dt;
      s.t -= dt;
    }
    c.position.x += ix; c.position.z += iz;

    // colliders: shared resolver (circles + oriented boxes, exact push-out to the radius)
    resolveCircle(c.position, T.radius, world.colliders, { y: c.position.y, height: 1.8 });
    const b = world.bounds;
    if (b) {
      c.position.x = clamp(c.position.x, b.minX + T.radius, b.maxX - T.radius);
      c.position.z = clamp(c.position.z, b.minZ + T.radius, b.maxZ - T.radius);
    }
    c.position.y = world.heightAt ? world.heightAt(c.position.x, c.position.z) : c.position.y;

    c.velocity.set((c.position.x - prev.x) / dt, (c.position.y - prev.y) / dt, (c.position.z - prev.z) / dt);
    // blocked movement should not look like running on the spot
    const actual = Math.hypot(c.velocity.x, c.velocity.z);
    if (actual < c.cmdSpeed * 0.35 && c.cmdSpeed > 0.5) { c.cmdSpeed = lerp(c.cmdSpeed, actual, Math.min(1, dt * 8)); }
    c.groundSpeed = actual;
    // locomotion part of the real displacement (impulses removed), never above the commanded speed
    const lx = c.position.x - prev.x - ix, lz = c.position.z - prev.z - iz;
    const loco = Math.hypot(lx, lz) / dt;
    c.speed = loco < c.cmdSpeed ? loco : c.cmdSpeed;

    const rawAccel = (c.cmdSpeed - lastSpeed) / dt;
    accelSm = lerp(accelSm, rawAccel, Math.min(1, dt * 20));
    c.accel = accelSm;
    lastSpeed = c.cmdSpeed;

    // ---- state ----
    const prevState = c.state;
    if (pivot && !pivot.turning) c.state = 'stop';
    else if (!want) {
      if ((prevState === 'run' || prevState === 'stop') && c.cmdSpeed > T.stopUntil) c.state = 'stop';
      else if (c.cmdSpeed > T.stopUntil) c.state = 'walk';
      else c.state = 'idle';
    } else {
      const isRun = prevState === 'run' ? c.cmdSpeed > T.runExit : c.cmdSpeed > T.runEnter;
      c.state = isRun ? 'run' : 'walk';
    }
    c.pivoting = !!pivot;
  };

  c.teleport = (pos, yaw) => {
    c.position.copy(pos);
    if (world.heightAt) c.position.y = world.heightAt(pos.x, pos.z);
    if (typeof yaw === 'number') c.yaw = yaw;
    c.speed = 0; c.cmdSpeed = 0; c.groundSpeed = 0; spd.v = 0; trn.v = 0; c.turnRate = 0; c.accel = 0; accelSm = 0; lastSpeed = 0;
    c.velocity.set(0, 0, 0); pivot = null; c.state = 'idle';
    face = null; c.clearImpulses(); c.moveScale = 1; c.locked = false; c.timeScale = 1;
  };

  return c;
}
