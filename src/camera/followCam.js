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
// near-frustum grid (NDC), skipping the hero's own area on the left third
const NEAR_RAYS = [[-0.85, 0.5], [-0.85, -0.2], [0.1, 0.55], [0.1, -0.35], [0.45, 0.5], [0.45, -0.25], [0.8, 0.5], [0.8, -0.3], [-0.45, 0.75], [0.3, 0.15]];
const AVOID = [0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6];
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
  // --- composition (r3): cinematic over-the-shoulder rule ---
  //   * hero on the left vertical third (NDC x -0.32), full body, ~45% of frame height exploring,
  //     ~40% running, ~55% in combat; feet never below feetSafe, plume never above headSafe
  //   * low boom, view pitched slightly up: horizon ~56% from the top, hero silhouette against sky/fog
  //   * eclipse safe area: when the black sun is near the view, yaw/pitch are biased (visual only) so the
  //     disc + corona sit inside the frame, below the HUD band, on the opposite third from the hero
  lookHeight: 0.7,      // boom pivot above the feet (name kept for callers that poke cam.tuning)
  shoulder: 0.42,       // lateral boom offset (camera sits over the right shoulder)
  bodyHeight: 1.0,      // composition target: knight body centre above the feet
  frameLift: 0.0,       // extra aim lift (m): view pitches up by atan(lift / distance)
  runLift: 0.0,         // additional aim lift at full run (m)
  knightHeight: 2.13,   // visible knight: footDrop below the root to the plume top
  footDrop: 0.17,       // lowest visible point (boots/cape) below the root
  screenX: -0.32,       // NDC x of the hero (left third line is -0.333)
  viewPitch: 0.058,     // view pitch (rad, + = up) at the default boom pitch -> horizon ~56% from top
  pitchFollow: 0.7,     // view pitch change per rad of boom pitch away from pitchDefault (look down/up)
  feetSafe: -0.88, headSafe: 0.8,
  leadMax: 0.08,        // max NDC lead shift toward the direction of travel
  distWalk: 5.4, distRun: 5.6, distCombat: 4.0,
  fovWalk: 48, fovRun: 51, fovCombat: 50,
  heroMaxPct: 0.5,      // pull-in: FOV widens so the hero never exceeds this share of frame height
  heroMaxPctCombat: 0.6,
  fovMax: 80,
  tDistFov: 0.6,
  pitchMin: -0.35, pitchMax: 0.9, pitchDefault: 0.18,
  sens: 0.0026,         // rad per mouse px
  tOrbit: 0.035,
  tFollowXZ: 0.075,     // a few frames of positional lag
  tFollowY: 0.16,
  lookAhead: 0.2,       // s of velocity used for the screen lead
  tLookAhead: 0.45,
  // auto-follow: after followDelay s of sustained movement (and followLookPause s without look input)
  // the boom swings gently behind the travel direction. The control frame (cam.yaw) is latched while
  // the stick is held, so the swing never steers the knight; it re-syncs when the stick is released or
  // turned by more than latchBreak.
  followDelay: 0.6, followLookPause: 1.0, followGain: 1.5, followMax: 1.7, latchBreak: 0.45,
  // combat: live enemies within combatRange tighten the shot; the nearest attacker is kept in frame
  combatRange: 9, attackerMargin: 0.8,
  // eclipse safe area (NDC): corona radius sunR rad, top edge below sunTop (HUD band), min separation
  // from the hero; active when the sun is within sunNear..sunFar rad of the view direction
  sunR: 0.12, sunTop: 0.58, sunBottom: -0.1, sunEdge: 0.94, sunSep: 0.38,
  hudBandY: 0.62, hudLeftX: -0.33, hudRightX: 0.68, // HUD at 1.3x on 1280x720: bars x<33% y<15%, objective x>85%
  sunNear: 0.62, sunFar: 0.8, sunYawMax: 0.3, sunFovMax: 8, sunPitchMax: 0.12, tSun: 0.7,
  groundClear: 0.3,
  lensFloor: 1.6,       // min lens height above the terrain: barley tops reach ~1.32 m (+ wind), so the
                        // near zone stays above the stalks (ENV also culls blades within ~0.6 m of the lens)
  hardRadius: 0.28,     // lens sphere that must never touch geometry
  softRadius: 1.5,      // early-warning probe: start easing in before contact
  softZone: 2.2,        // ...but only for props within this many metres in front of the lens
  minDist: 0.35,
  whisker: 0.9,         // lateral clearance wanted around the lens (m)
  whiskerLook: 0.8,     // s of camera motion scanned ahead for props
  nearView: 4.2,        // near-frustum rays from the lens: props this close inside the view...
  nearZone: 3.0,        // ...and within this distance along the boom pull the lens in past them
  nearPush: 0.0,
  whiskerMax: 1.6,      // max sideways slide
  tWhisker: 0.16,
  tPullIn: 0.07, tEaseOut: 0.5,
  avoidMax: 0.7, avoidLook: 0.45,        // max visual boom swing (rad) around a prop that blocks the line to the knight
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
  let orb = r.yaw;                      // damped boom azimuth (before the visual sun bias)
  let latched = false, latchA = 0;      // control-frame latch (see followDelay)
  let moveT = 0, followW = 0, followSide = 0;
  let nearLimC = Infinity, fovSunT = 0;
  let avoidYaw = 0, avoidYawT = 0, avoidTick = 0; const avoidSt = { v: 0 };
  let sunYaw = 0, sunPitch = 0, sunYawT = 0, sunPitchT = 0; const sunYawSt = { v: 0 }, sunPitchSt = { v: 0 };
  let cw = 0; const cwSt = { v: 0 };    // combat weight
  let sideX = C.screenX; const sideSt = { v: 0 }; let sideSign = -1;
  let fovFitT = 0, fovNow = C.fovWalk; const fovNowSt = { v: 0 };
  let attacker = null, snapState = true, snapFrames = 12;
  const sunDir = world && world.sunDirection ? world.sunDirection.clone().normalize() : null;
  // live enemies, from the game's event bus (no game reference needed)
  const foes = new Set();
  if (ctx.events && ctx.events.on) {
    ctx.events.on('enemy:spawned', (d) => { if (d && d.enemy) foes.add(d.enemy); });
  }
  const yawSt = { v: 0 }, pitchSt = { v: 0 };
  const pivot = new THREE.Vector3();
  const pvX = { v: 0 }, pvY = { v: 0 }, pvZ = { v: 0 };
  const lead = { x: 0 }, leadSt = { v: 0 };
  const distSt = { v: 0 }, fovSt = { v: 0 };
  let collDist = Infinity;
  const collSt = { v: 0 };
  let shoulderNow = C.shoulder; const shoSt = { v: 0 };
  let latNow = 0; const latSt = { v: 0 };
  let whiskerTick = 0, latWant = 0;
  let camVelX = 0, camVelZ = 0; const prevBase = new THREE.Vector3(NaN, 0, 0);
  let noLookT = 0;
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
  const qInv = new THREE.Quaternion(), V = new THREE.Vector3(), shoPt = new THREE.Vector3();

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

  // Is the line shoulder -> lens (and head -> lens) clear for a boom at azimuth `yaw`?
  // (fx, fz): horizontal offset of the knight, to test where he will be shortly
  const Ps = new THREE.Vector3(), Es = new THREE.Vector3(), Hs = new THREE.Vector3();
  function boomClear(yaw, D, p, fx = 0, fz = 0) {
    const cp = Math.cos(r.pitch), sp = Math.sin(r.pitch);
    const bx = Math.sin(yaw) * cp, bz = Math.cos(yaw) * cp, rl = Math.hypot(bx, bz) || 1;
    Ps.set(pivot.x + fx + (bz / rl) * shoulderNow, pivot.y, pivot.z + fz - (bx / rl) * shoulderNow);
    Es.set(Ps.x + bx * D, Ps.y + sp * D, Ps.z + bz * D);
    Hs.set(head.x + fx, head.y, head.z + fz);
    if (occ.count > 0 && (occ.cast(Ps, Es) < Infinity || occ.cast(Hs, Es) < Infinity)) return false;
    return colliderFraction(p.x + fx, p.z + fz, Es.x, Es.z, Math.min(Ps.y, Es.y) - 0.3, Math.max(Ps.y, Es.y) + 0.3, C.colliderSoft) >= 1;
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

    const vel = target.velocity;
    // ---- combat state: nearest live enemy ----
    attacker = null; let nd = Infinity;
    for (const e of foes) {
      if (!e.alive || e.state === 'dying' || e.state === 'none') continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < nd) { nd = d; attacker = e; }
    }
    if (nd > C.combatRange) attacker = null;
    const cwT = attacker && !framing.to ? 1 : 0;
    cw = snapState ? cwT : clamp(damp(cw, cwT, cwSt, attacker ? 0.45 : 1.1, dt), 0, 1);

    // ---- orbit input ----
    const lk = (input && input.look) || { dx: 0, dy: 0 };
    const ldx = lk.dx || 0, ldy = lk.dy || 0;
    const manual = Math.abs(ldx) + Math.abs(ldy) > 0.01;
    if (manual) {
      yawGoal -= ldx * C.sens;
      r.yaw -= ldx * C.sens;           // manual orbit always steers the control frame too
      pitchGoal += ldy * C.sens * 0.85;
      noLookT = 0;
    } else noLookT += dt;
    pitchGoal = clamp(pitchGoal, C.pitchMin, C.pitchMax);

    // ---- control frame latch ----
    const mv = (input && input.move) || { x: 0, y: 0 };
    const mm = Math.hypot(mv.x || 0, mv.y || 0);
    if (mm < 0.2) { latched = false; r.yaw = yawGoal; }
    else {
      const a = Math.atan2(mv.x || 0, mv.y || 0);
      if (!latched || Math.abs(wrap(a - latchA)) > C.latchBreak) { latched = true; latchA = a; r.yaw = yawGoal; }
    }

    // ---- gentle auto-follow behind the travel direction ----
    // (a brief dip in speed, e.g. the pivot of a sharp reversal, does not reset 'sustained movement')
    moveT = (target.speed || 0) > 0.6 ? Math.min(moveT + dt, 2) : Math.max(0, moveT - dt * 1.5);
    const followOn = moveT > C.followDelay && noLookT > C.followLookPause;
    followW = clamp(followW + (followOn ? dt / 0.5 : -dt / 0.15), 0, 1);
    const vh = vel ? Math.hypot(vel.x, vel.z) : 0;
    if (followW > 0 && vh > 0.5) {
      const behind = Math.atan2(vel.x, vel.z) + Math.PI;
      let d = wrap(behind - yawGoal);
      if (Math.abs(d) > 2.6) {
        // running at the camera: swing round on the side the knight is heading to (sticky)
        if (!followSide) {
          const latV = vel.x * Math.cos(yawGoal) - vel.z * Math.sin(yawGoal);
          followSide = latV >= 0 ? 1 : -1;
        }
        d = followSide * Math.abs(d);
      } else if (Math.abs(d) < 2.0) followSide = 0;
      const rate = Math.min(C.followMax, C.followGain * Math.abs(d)) * followW * lerp(0.55, 1, sn) * (1 - 0.7 * cw);
      yawGoal += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
      pitchGoal += (C.pitchDefault - pitchGoal) * (1 - Math.exp(-dt * 0.8 * followW));
    } else if (!followOn) followSide = 0;

    yawGoal = orb + wrap(yawGoal - orb);
    orb = damp(orb, yawGoal, yawSt, C.tOrbit, dt);
    r.pitch = damp(r.pitch, pitchGoal, pitchSt, C.tOrbit, dt);
    if (Math.abs(orb) > 1e4) { const w0 = wrap(orb); yawGoal += w0 - orb; r.yaw += w0 - orb; orb = w0; }
    r.yaw = yawGoal + wrap(r.yaw - yawGoal);

    // eclipse bias (visual only; targets come from last frame's view)
    // (right after a snap the biases settle within a few frames instead of easing in)
    const tSun = snapFrames > 0 ? 0.04 : C.tSun;
    sunYaw = damp(sunYaw, sunYawT, sunYawSt, tSun, dt);
    sunPitch = damp(sunPitch, sunPitchT, sunPitchSt, tSun, dt);

    // ---- follow ----
    pivot.x = damp(pivot.x, p.x, pvX, C.tFollowXZ, dt);
    pivot.z = damp(pivot.z, p.z, pvZ, C.tFollowXZ, dt);
    pivot.y = damp(pivot.y, p.y + L.lookHeight, pvY, C.tFollowY, dt);

    const kc = L.dist / C.distWalk; // combat distance scales with any framing override
    const distT = lerp(lerp(L.dist, L.distRun, sn), C.distCombat * kc, cw);
    const fovT = lerp(lerp(L.fov, L.fovRun, sn), C.fovCombat + (L.fov - C.fovWalk), cw);
    r.dist = snapState ? distT : damp(r.dist, distT, distSt, C.tDistFov, dt);
    r.fov = snapState ? fovT : damp(r.fov, fovT, fovSt, C.tDistFov, dt);
    if (snapState) fovNow = r.fov;
    applyFov(fovNow);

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
    avoidYaw = damp(avoidYaw, avoidYawT, avoidSt, avoidYawT === 0 ? 0.9 : 0.28, dt);
    const vyaw = orb + sunYaw + avoidYaw;
    const ox = Math.sin(vyaw) * cp, oy = spch, oz = Math.cos(vyaw) * cp;
    right.set(oz, 0, -ox).normalize();              // camera right (looking along -offset)
    upv.set(-ox * oy, cp * cp, -oz * oy).normalize(); // camera up, perpendicular to the boom
    const portrait = clamp(aspect() / 1.5, 0.25, 1);

    // occlusion probes only consider geometry near the boom
    const reach = r.dist + C.softRadius + C.shoulder + 0.5;
    head.set(p.x, p.y + 1.6, p.z);
    shoPt.set(p.x, pivot.y, p.z);
    occ.prepare(dt, pivot.x + ox * r.dist * 0.5, pivot.y + oy * r.dist * 0.5, pivot.z + oz * r.dist * 0.5, reach * 0.5 + C.whisker + 0.6);
    const useMeshes = occ.count > 0;

    // shoulder: shrink it if something sits right beside the knight's shoulder
    let shoWant = C.shoulder * portrait;
    if (useMeshes) {
      E.copy(shoPt).addScaledVector(right, shoWant + C.hardRadius);
      const h = occ.cast(shoPt, E);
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
    let hard = D, soft = D, ringLim = D;
    if (useMeshes) {
      const probe = (lat, ver, radius) => {
        E.copy(S).addScaledVector(bdir, D).addScaledVector(right, lat * radius).addScaledVector(upv, ver * radius);
        const h = occ.cast(S, E);
        if (h === Infinity) return D;
        return (h / S.distanceTo(E)) * D;
      };
      const c0 = probe(0, 0, 0);
      // ring hits only matter near the lens (a prop beside the knight in the mid-ground is fine in frame;
      // one about to pass beside the lens is not): pull in past it only inside the last softZone metres
      let ring = Math.min(probe(1, 0, C.softRadius), probe(-1, 0, C.softRadius), probe(0.7, 0.7, C.softRadius), probe(-0.7, 0.7, C.softRadius));
      if (D - ring > C.softZone) ring = D;
      // near frustum: large props 1-3 m in front of the lens inside the view (e.g. a lantern beside the
      // line to the knight) that the fan above misses; rays along last frame's view (every other frame)
      if (whiskerTick === 0) {
        nearLimC = D;
        E.copy(S).addScaledVector(bdir, D);
        const tv0 = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th0 = tv0 * camera.aspect;
        for (const [fx0, fy0] of NEAR_RAYS) {
          V.set(fx0 * th0, fy0 * tv0, -1).normalize().applyQuaternion(camera.quaternion);
          P.copy(E).addScaledVector(V, C.nearView);
          const h = occ.cast(E, P);
          if (h < C.nearView) {
            const along = -h * (V.x * bdir.x + V.y * bdir.y + V.z * bdir.z); // distance toward the knight
            if (along > 0 && along < C.nearZone) nearLimC = Math.min(nearLimC, D - along - 0.35);
          }
        }
      }
      ring = Math.min(ring, nearLimC + 0.1);
      ringLim = ring - 0.1;
      soft = Math.min(c0, ring) - 0.1;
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
    // 3) a prop on the line to the knight: swing the boom round it (visual yaw, control frame untouched)
    //    rather than dollying in past it; the pull-in above still guards the lens meanwhile
    //    Tested now and where the knight will be in avoidLook s, so the swing starts before contact.
    avoidTick = (avoidTick + 1) % 2;
    if (avoidTick === 0) {
      const base = orb + sunYaw;
      const fx = vel ? vel.x * C.avoidLook : 0, fz = vel ? vel.z * C.avoidLook : 0;
      const ok = (y) => boomClear(y, D, p) && boomClear(y, D, p, fx, fz);
      const cur = base + avoidYawT;
      if (soft < D - 0.3 || hard < D - 0.3 || !boomClear(cur, D, p, fx, fz)) {
        if (!ok(cur)) {
          for (const o of AVOID) {
            const y = avoidYawT + o;
            if (Math.abs(y) <= C.avoidMax && ok(base + y)) { avoidYawT = y; break; }
          }
        }
      } else if (avoidYawT !== 0 && ok(base)) avoidYawT = 0;
    }
    // while swinging toward a clear boom, only the hard limits pull in (no early-warning dolly)
    //    (the near-lens ring still applies: never slide the lens past a prop)
    if (Math.abs(avoidYawT - avoidYaw) > 0.02 && avoidYawT !== 0) soft = Math.min(Math.max(soft, Math.min(hard, D)), ringLim);
    hard = Math.max(C.minDist, hard); soft = Math.max(C.minDist, Math.min(soft, D));
    if (!(collDist <= D + 0.01)) { collDist = soft; collSt.v = 0; }
    const prevColl = collDist;
    collDist = damp(collDist, soft, collSt, soft < collDist ? C.tPullIn : C.tEaseOut, dt);
    if ((prevColl - soft) * (collDist - soft) < 0) { collDist = soft; collSt.v = 0; } // never overshoot
    if (collDist < C.minDist) { collDist = C.minDist; collSt.v = 0; }
    const boom = Math.min(collDist, hard, D);
    if (r.debug) { r.debug.soft = +soft.toFixed(2); r.debug.hard = +hard.toFixed(2); r.debug.D = +D.toFixed(2); r.debug.lat = +latNow.toFixed(2); r.debug.av = +avoidYaw.toFixed(2); r.debug.sun = +sunYaw.toFixed(2); r.debug.cw = +cw.toFixed(2); r.debug.orb = +orb.toFixed(2); r.debug.fw = +followW.toFixed(2); r.debug.near = +Math.min(99, nearLimC).toFixed(2); }
    if (boom < collDist) { collDist = boom; collSt.v = 0; }
    r.boom = boom;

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
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);

    // ---- lens: base FOV, widened so a pulled-in hero never balloons and the attacker stays in frame ----
    tgt.set(p.x, p.y + C.bodyHeight, p.z);
    const hd = Math.max(0.3, Math.hypot(tgt.x - camPos.x, tgt.z - camPos.z));
    const depth = Math.max(0.4, camPos.distanceTo(tgt));
    const maxPct = lerp(C.heroMaxPct, C.heroMaxPctCombat, cw);
    const fovPct = THREE.MathUtils.radToDeg(2 * Math.atan(C.knightHeight / (2 * depth * maxPct)));
    const fovWant = Math.min(C.fovMax, Math.max(r.fov, fovPct, fovFitT, fovSunT));
    // widen fast (pull-in), narrow slowly
    fovNow = damp(fovNow, fovWant, fovNowSt, fovWant > fovNow ? 0.12 : 0.6, dt);
    applyFov(fovNow);

    // ---- composition ----
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * camera.aspect;
    // hero side: left third; in combat the hero takes the third opposite the nearest attacker
    sideX = damp(sideX, sideSign * Math.abs(C.screenX), sideSt, snapFrames > 0 ? 0.04 : 0.6, dt);
    const latVel = vel ? vel.x * right.x + vel.z * right.z : 0;
    const leadWant = clamp(-(latVel * C.lookAhead) / Math.max(1, boom * th), -C.leadMax, C.leadMax) * (1 - cw);
    lead.x = damp(lead.x, leadWant, leadSt, C.tLookAhead, dt);
    const sx = clamp(sideX * portrait + lead.x, -0.45, 0.45);
    // view pitch: slightly up at the default boom pitch (horizon below centre, hero against the sky),
    // following manual boom pitch (look down from above, look up from below); setFraming lift aims higher
    const liftP = Math.atan2(L.lift + L.runLift * sn, Math.max(2, hd));
    let Pv = C.viewPitch - (r.pitch - C.pitchDefault) * C.pitchFollow + liftP + sunPitch;
    // full hero in frame: feet above feetSafe, plume below headSafe (feet win if both cannot hold)
    const eFeet = Math.atan2(p.y - C.footDrop - camPos.y, hd), eHead = Math.atan2(p.y - C.footDrop + C.knightHeight - camPos.y, hd);
    const pLo = eHead - Math.atan(C.headSafe * tv), pHi = eFeet - Math.atan(C.feetSafe * tv);
    Pv = pLo <= pHi ? clamp(Pv, pLo, pHi) : pHi;
    const eT = Math.atan2(tgt.y - camPos.y, hd);
    const sy = clamp(Math.tan(eT - Pv) / tv, -0.95, 0.95);
    compose(camera, tgt, sx, sy, roll);

    // ---- feedback for next frame: eclipse safe area, attacker framing ----
    qInv.copy(camera.quaternion).invert();
    sunYawT = 0; sunPitchT = 0; fovSunT = 0;
    if (sunDir) {
      V.copy(sunDir).applyQuaternion(qInv);
      const ang = Math.acos(clamp(-V.z, -1, 1));
      const w = V.z < 0 ? 1 - smooth01(C.sunNear, C.sunFar, ang) : 0;
      if (w > 0) {
        const xs = V.x / -V.z / th, ys = V.y / -V.z / tv;
        const rx = Math.tan(C.sunR) / th, ry = Math.tan(C.sunR) / tv;
        // horizontal: on the far side of the hero, fully inside the frame
        let xlo, xhi;
        if (sx <= 0) { xlo = sx + C.sunSep; xhi = C.sunEdge - rx; } else { xlo = -C.sunEdge + rx; xhi = sx - C.sunSep; }
        // if the corona still reaches the HUD band (pitch limited by the hero's feet), keep it between
        // the HP bars (top-left) and the objective panel (top-right)
        if (ys + ry > C.hudBandY) { xlo = Math.max(xlo, C.hudLeftX + rx); xhi = Math.min(xhi, C.hudRightX - rx); }
        if (xlo > xhi) xlo = xhi = 0.5 * (xlo + xhi);
        const xd = clamp(xs, xlo, xhi);
        // +bias moves the lens right around the hero, so the sun slides right on screen
        sunYawT = w * clamp(sunYaw + Math.atan(xd * th) - Math.atan(xs * th), -C.sunYawMax, C.sunYawMax);
        // vertical: corona below the HUD band (look up a little), not sunk into the horizon
        const yd = clamp(ys, C.sunBottom + ry, Math.max(C.sunBottom + ry, C.sunTop - ry));
        sunPitchT = w * clamp(sunPitch + Math.atan(ys * tv) - Math.atan(yd * tv), -0.04, C.sunPitchMax);
        // close shots (combat) have little pitch room: widen the lens a little so the corona clears the HUD band
        if (ys + ry > C.sunTop) fovSunT = w * Math.min(r.fov + C.sunFovMax, THREE.MathUtils.radToDeg(2 * Math.atan(tv * (ys + ry) / C.sunTop)));
      }
    }
    fovFitT = 0;
    if (attacker && cw > 0.05) {
      V.set(attacker.x - camPos.x, (attacker.y || 0) + 1.0 - camPos.y, attacker.z - camPos.z).applyQuaternion(qInv);
      if (V.z < -0.5) {
        const ax = V.x / -V.z / th, ay = V.y / -V.z / tv;
        // hero takes the third opposite the attacker (hysteresis)
        if (ax < sx - 0.2) sideSign = 1; else if (ax > sx + 0.2) sideSign = -1;
        const need = Math.max(Math.abs(ax) / C.attackerMargin, Math.abs(ay) / 0.85);
        if (need > 1) fovFitT = THREE.MathUtils.radToDeg(2 * Math.atan(tv * need)) * cw;
      }
    } else if (cw < 0.05) sideSign = -1;
    snapState = false; if (snapFrames > 0) snapFrames--;
    if (sh > 0) {
      camera.rotateY(n1 * 0.035 * sh);
      camera.rotateX(n2 * 0.03 * sh);
      camera.rotateZ(n3 * 0.025 * sh);
    }
  };

  r.setOrbit = (yaw, pitch, snap = true) => {
    if (typeof yaw === 'number') yawGoal = yaw;
    if (typeof pitch === 'number') pitchGoal = clamp(pitch, C.pitchMin, C.pitchMax);
    r.yaw = yawGoal; latched = false; noLookT = 0; moveT = 0; followW = 0; followSide = 0;
    if (snap) {
      orb = yawGoal; r.pitch = pitchGoal; yawSt.v = pitchSt.v = 0;
      sunYaw = sunPitch = sunYawT = sunPitchT = 0; sunYawSt.v = sunPitchSt.v = 0; avoidYaw = avoidYawT = 0; avoidSt.v = 0;
      snapPivot();
      r.dist = lerp(L.dist, L.distRun, speedNorm()); distSt.v = 0;
      r.fov = lerp(L.fov, L.fovRun, speedNorm()); fovSt.v = 0;
      fovNow = r.fov; fovNowSt.v = 0; fovFitT = 0; snapState = true; snapFrames = 12;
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
