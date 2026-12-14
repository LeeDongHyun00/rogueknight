# Module contracts (owned by the project lead)

Every module is an ES module under `src/`. `src/main.js` loads each one with a
**fallback stub**: if a module throws on import or creation, the game keeps running
with the stub and logs `[fallback] <module>`. Never change another builder's files;
if you need a contract change, say so in your report.

Three.js r187, `WebGLRenderer` (WebGL2). No WebGPU-only features. Mobile must work.

## Shared context `ctx` (created in main.js)
```
ctx = {
  THREE, renderer, scene, camera,          // camera: PerspectiveCamera owned by camera rig
  quality,                                  // see src/render/quality.js  { tier:'high'|'med'|'low', isMobile, dpr, shadowMapSize, grassDensity, post:{bloom,ao,dof,motionBlur} }
  rand,                                     // seeded RNG (src/core/rng.js). Use for ALL visual placement.
  time,                                     // simulation seconds (use in shaders instead of performance.now)
  capture,                                  // true in deterministic capture mode
  params,                                   // URLSearchParams
  events,                                   // tiny event bus: on(name,fn), off, emit(name,data)
}
```

## World — `src/world/index.js`
`export async function createWorld(ctx)` →
```
{
  update(dt, t, focus /*Vector3 player pos*/),
  heightAt(x, z) -> number,                 // ground height (player/camera stand on it)
  colliders: [{x, z, r} | {type:'box', x, z, hx, hz, yaw}],  // blockers; optional y0/y1 vertical extent
                                            // (see src/core/collide.js — the ONE resolver everyone uses)
  bounds: {minX,maxX,minZ,maxZ},            // playable area
  spawn: Vector3, spawnYaw: number,         // player start
  sun: DirectionalLight,                    // key light (post may read sun.position)
  sunScreenTarget: Vector3,                 // world position of the black sun disc (for god rays / composition)
  arena: {center: Vector3, radius},         // flat space for the boss fight
  setGrassInteraction?(positionsVec3Array)  // optional: bend barley around player/enemies
}
```
**Collision accuracy (acceptance, phase 3):** each collider must match its visual mesh footprint
(at 0.1–1.8 m above ground) within **2 cm**: circles for round posts/lantern shafts, `box` for square
bases, walls, steps, building plinths. No rows of overlapping circles standing in for straight edges.
`heightAt(x,z)` must include walkable raised floors (pavilion platform, steps, plinths) — the player stands ON them, never inside.
Player and camera resolve collisions only through `resolveCircle` / `clearance` from `src/core/collide.js`.
Measured by `tools/qa/collide_qa.mjs` (player pushed into every collider from 16 directions; gap between
player capsule and nearest real triangle must be within ±2 cm).

World owns: lights, sky/black sun, fog, terrain, barley field, Korean architecture props
(석등 stone lanterns, 누각 pavilion, walls/gates, paths), particles (petals/embers/dust).

## Input — `src/input/index.js`
`export function createInput(domElement, ctx)` →
```
{ move:{x,y} /* -1..1, y=forward */, run:bool, look:{dx,dy} /* pixels this frame */,
  attack:bool, dodge:bool, interact:bool, pressed:Set /* edge-triggered this frame */,
  update(dt), endFrame(), setScript(fn|null) /* fn(t)->partial state, overrides devices */ }
```
Keyboard (WASD/arrows, Shift run, mouse look w/ pointer lock, J/LMB attack, Space/K dodge, E interact)
and touch (left virtual stick, right-half drag look, on-screen buttons). Run on mobile = stick pushed past ~0.85.

## Character — `src/player/character.js`
`export async function createCharacter(ctx)` →
```
{ root: Object3D,                           // feet at y=0, faces +Z
  setLocomotion({ speed, speedNorm /*0..1 of run speed*/, state /*'idle'|'walk'|'run'|'stop'*/, turnRate, accel, grounded }),
  play?(name, opts) -> Promise,             // one-shot actions later (attack, dodge, hit, die)
  update(dt),
  sockets?: { weapon?: Object3D, head?: Object3D } }
```
Loads `/assets/knight.glb` (exported from `blender/build_knight.py`). Clips at least:
`Idle, Walk, Run, RunStop` (+ later `Attack1..3, Dodge, Hit, Die`).

## Controller — `src/player/controller.js`
`export function createController(ctx, { input, world, cameraYaw: () => number })` →
```
{ position:Vector3, velocity:Vector3, yaw:number, speed:number, state:'idle'|'walk'|'run'|'stop',
  turnRate, accel, walkSpeed, runSpeed, update(dt), teleport(pos,yaw) }
```

## Camera — `src/camera/followCam.js`
`export function createFollowCam(ctx, { input, target /*controller*/, world })` →
```
{ update(dt), yaw, pitch, setOrbit(yaw, pitch, snap=true), setOverride(posVec3|null, lookVec3|null), shake(amount) }
```
Must not clip into ground; must avoid colliders reasonably.
**Angle convention:** `yaw` is the camera's *offset azimuth*: the camera sits at
`target + (sin(yaw), h, cos(yaw)) * dist`. The camera therefore looks along heading `yaw + π`.
main.js passes `cameraYaw = () => cam.yaw + Math.PI` to the controller; input `move.y=+1`
moves the player along that heading. Character/controller yaw: forward = (sin(yaw), 0, cos(yaw)).
**Since MOVE r3 (phase 3):** `cam.yaw` is the *control* azimuth, latched while the stick is held
(so steering never drifts as the boom swings). The visual boom azimuth may differ from it: it is
biased by composition (left-third framing, eclipse safe area) and lags behind travel. Consumers that need
the movement frame keep using `cam.yaw + π`; nothing should derive the rendered camera position from `cam.yaw`.

## Render — `src/render/post.js`, `src/render/quality.js`
`export function detectQuality(params)` → quality object (see ctx).
`export function createPost(ctx, world)` → `{ render(dt), setSize(w,h) }`. Owns tone mapping,
color grade, bloom, AO, fog-in-post (if any), sun shafts, vignette, AA, motion blur (optional).
`src/render/perfHud.js`: `createPerfHud(ctx)` → `{ begin(), end(), el }` shown with `?perf=1`.

## Game layer (phase 2) — `src/game/index.js`
`export async function createGame(ctx, { world, player /*controller*/, character, input, cam, ui })` → `{ update(dt) }`.
UI under `src/ui/`. Phase 1 does not need it (main.js skips it if missing).

## Capture mode (deterministic)
`?capture=1&shot=<name>` disables the RAF loop. `window.__game.step(frames)` advances the
simulation at fixed dt=1/60 and renders once at the end. Scenarios live in `src/dev/scenarios.js`.
`window.__game.onFrame(fn(dt,t))` registers a hook called at the end of every simulate() step (QA tools use it; returns an unsubscribe).
`window.__game.ready` becomes true when loaded. Use `ctx.time`, never wall-clock, for animation.

---
# Phase 2 contracts (gameplay)

## Events on `ctx.events`
`player:damaged {amount, hp}`, `player:died`, `enemy:spawned {enemy}`, `enemy:killed {enemy, pos}`,
`shard:collected {value, total}`, `level:up {level}`, `upgrade:chosen {id}`, `lantern:lit {index, lit, total}`,
`boss:spawned`, `boss:phase {phase}`, `boss:died`, `game:state {state}` where state ∈
`title|playing|upgrade|boss|victory|defeat`, `cam:shake {amount}`, `hitstop {seconds}`.

## Character additions (CHAR track)
`play(name, {fade=0.08, timeScale=1}) -> Promise` for one-shot clips `Attack1, Attack2, Attack3, Dodge, Hit, Die`
(upper+lower body, root-motion-free). While a one-shot plays, locomotion blending is suppressed; when it
ends, locomotion fades back. `sockets.weapon` = Object3D at the sword (blade base→tip along local +Y,
length `sockets.weaponLength`). `setDead(bool)`, `flash(color, seconds)` for hit feedback.

## Controller additions (owned by GAME track from phase 2)
`moveScale` (0..1 multiplier the game sets during attacks), `faceYaw(yaw, rate)` (turn toward a target),
`addImpulse(vx, vz, seconds)` (dash/knockback), `locked` (bool: ignore input), `radius`.

## Boss — `src/game/boss/index.js` (BOSS track)
`export async function createBoss(ctx, { world, player, events })` →
```
{ root, hp, maxHp, phase /*1|2*/, alive, state,
  update(dt),
  spawn() -> Promise,                       // cinematic descent into world.arena, resolves when fight starts
  takeDamage(amount, fromPos) -> boolean,   // true if it landed
  hurtSpheres() -> [{center:Vector3, r}],   // where the player's sword can hit it
  hazards(playerPos, playerRadius) -> number, // damage the player takes this frame from active attacks (0 if none)
  reset() }
```
Boss emits `cam:shake`, `boss:phase`, `boss:died`. Telegraphs every attack ≥ 0.45 s before it lands.


## Finisher (phase 3)
GAME exposes `game.combat.finisher()` (attempt a finisher now; returns true if it started) and an input action `finisher`
(desktop: F or right mouse button; gamepad: Y; mobile: long-press on the glowing attack button). Gamepad interact is B. `character.play('Finisher')` is the clip (CHAR); fallback Attack3.
`tools/qa/anim_qa.mjs` drives it automatically when present.
