// Locomotion controller — camera-relative movement for a heavy armoured knight.
// Contract: docs/CONTRACTS.md. Pure dt-driven (no wall clock) so captures are deterministic.
import * as THREE from 'three';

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
  radius: 0.4,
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
    speed: 0, state: 'idle', turnRate: 0, accel: 0,
    walkSpeed: T.walkSpeed, runSpeed: T.runSpeed, radius: T.radius,
    moveIntent: 0,      // 0..1 stick magnitude this frame
    pivoting: false,
    tuning: T,
  };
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

  c.update = (dt) => {
    if (dt <= 0) return;
    const want = desiredFromInput();
    c.moveIntent = want ? want.mag : 0;
    const run = !!input.run;

    // ---- target speed ----
    let target = 0;
    if (want) {
      target = run ? lerp(T.walkSpeed, T.runSpeed, clamp((want.mag - 0.25) / 0.6, 0, 1)) * Math.min(1, want.mag / 0.25)
                   : T.walkSpeed * want.mag;
    }

    // ---- sharp reversal: plant, pivot, go ----
    if (want && !pivot && c.speed > T.pivotMinSpeed && Math.abs(wrap(want.yaw - c.yaw)) > T.pivotAngle) {
      pivot = { yaw: want.yaw };
    }
    if (pivot) {
      if (!want) pivot = null;
      else { pivot.yaw = want.yaw; if (!pivot.turning && c.speed <= 0.9) pivot.turning = true; }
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
    else if (target >= c.speed) smoothT = target > T.walkSpeed + 0.2 ? T.tAccelRun : T.tAccelWalk;
    else smoothT = c.speed > T.walkSpeed + 0.4 ? T.tDecelRun : T.tDecelWalk;
    let ns = smoothDamp(c.speed, target, spd, smoothT, dt);
    if (ns < 0) { ns = 0; spd.v = 0; }
    if (!want && ns < 0.02) { ns = 0; spd.v = 0; }
    c.speed = ns;

    // ---- facing ----
    let rateTarget = 0;
    if (want) {
      const goal = pivot ? pivot.yaw : want.yaw;
      const diff = wrap(goal - c.yaw);
      const sn = clamp(c.speed / T.runSpeed, 0, 1);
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
    c.position.x += fx * c.speed * dt;
    c.position.z += fz * c.speed * dt;

    // colliders (circle push-out, two passes for clusters)
    const cols = world.colliders || [];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < cols.length; i++) {
        const o = cols[i];
        const dx = c.position.x - o.x, dz = c.position.z - o.z;
        const rr = o.r + T.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          c.position.x = o.x + (dx / d) * rr;
          c.position.z = o.z + (dz / d) * rr;
        }
      }
    }
    const b = world.bounds;
    if (b) {
      c.position.x = clamp(c.position.x, b.minX + T.radius, b.maxX - T.radius);
      c.position.z = clamp(c.position.z, b.minZ + T.radius, b.maxZ - T.radius);
    }
    c.position.y = world.heightAt ? world.heightAt(c.position.x, c.position.z) : c.position.y;

    c.velocity.set((c.position.x - prev.x) / dt, (c.position.y - prev.y) / dt, (c.position.z - prev.z) / dt);
    // blocked movement should not look like running on the spot
    const actual = Math.hypot(c.velocity.x, c.velocity.z);
    if (actual < c.speed * 0.35 && c.speed > 0.5) { c.speed = lerp(c.speed, actual, Math.min(1, dt * 8)); }

    const rawAccel = (c.speed - lastSpeed) / dt;
    accelSm = lerp(accelSm, rawAccel, Math.min(1, dt * 20));
    c.accel = accelSm;
    lastSpeed = c.speed;

    // ---- state ----
    const prevState = c.state;
    if (pivot && !pivot.turning) c.state = 'stop';
    else if (!want) {
      if ((prevState === 'run' || prevState === 'stop') && c.speed > T.stopUntil) c.state = 'stop';
      else if (c.speed > T.stopUntil) c.state = 'walk';
      else c.state = 'idle';
    } else {
      const isRun = prevState === 'run' ? c.speed > T.runExit : c.speed > T.runEnter;
      c.state = isRun ? 'run' : 'walk';
    }
    c.pivoting = !!pivot;
  };

  c.teleport = (pos, yaw) => {
    c.position.copy(pos);
    if (world.heightAt) c.position.y = world.heightAt(pos.x, pos.z);
    if (typeof yaw === 'number') c.yaw = yaw;
    c.speed = 0; spd.v = 0; trn.v = 0; c.turnRate = 0; c.accel = 0; accelSm = 0; lastSpeed = 0;
    c.velocity.set(0, 0, 0); pivot = null; c.state = 'idle';
  };

  return c;
}
