// Minimal fallback implementations of every module contract (docs/CONTRACTS.md).
// main.js uses these when a real module fails to import or throws while creating.
import * as THREE from 'three';

export async function createWorld(ctx) {
  const { scene } = ctx;
  scene.background = new THREE.Color(0x30344a);
  scene.fog = new THREE.Fog(0x30344a, 30, 140);
  const hemi = new THREE.HemisphereLight(0xffe3b0, 0x22252e, 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a0, 2.5);
  sun.position.set(-30, 40, -20);
  sun.castShadow = true;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x8a7840, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  return {
    update() {}, heightAt: () => 0, colliders: [], bounds: { minX: -150, maxX: 150, minZ: -150, maxZ: 150 },
    spawn: new THREE.Vector3(0, 0, 0), spawnYaw: 0, sun, sunScreenTarget: new THREE.Vector3(-300, 200, -500),
    arena: { center: new THREE.Vector3(0, 0, -60), radius: 18 },
  };
}

export function createInput(dom) {
  const keys = new Set();
  const s = { move: { x: 0, y: 0 }, run: false, look: { dx: 0, dy: 0 }, attack: false, dodge: false, interact: false, pressed: new Set() };
  let script = null, t = 0;
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  s.update = (dt) => {
    t += dt;
    if (script) { const o = script(t) || {}; s.move = o.move || { x: 0, y: 0 }; s.run = !!o.run; s.look = o.look || { dx: 0, dy: 0 }; return; }
    s.move = { x: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), y: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) };
    s.run = keys.has('ShiftLeft');
  };
  s.endFrame = () => { s.look = { dx: 0, dy: 0 }; s.pressed.clear(); };
  s.setScript = (fn) => { script = fn; t = 0; };
  return s;
}

export async function createCharacter() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1, 6, 12), new THREE.MeshStandardMaterial({ color: 0x1d2433, roughness: 0.5, metalness: 0.6 }));
  body.position.y = 0.9; body.castShadow = true; root.add(body);
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.05), new THREE.MeshStandardMaterial({ color: 0x8a1420 }));
  cape.position.set(0, 1.0, -0.3); root.add(cape);
  return { root, setLocomotion() {}, update() {} };
}

export function createController(ctx, { input, world, cameraYaw }) {
  const c = { position: world.spawn.clone(), velocity: new THREE.Vector3(), yaw: world.spawnYaw, speed: 0, state: 'idle', turnRate: 0, accel: 0, walkSpeed: 1.6, runSpeed: 5.2 };
  c.update = (dt) => {
    const m = input.move; const mag = Math.min(1, Math.hypot(m.x, m.y));
    const target = mag * (input.run ? c.runSpeed : c.walkSpeed);
    c.speed += (target - c.speed) * Math.min(1, dt * 6);
    if (mag > 0.05) {
      const cy = cameraYaw();
      c.yaw = Math.atan2(m.x * Math.cos(cy) + m.y * Math.sin(cy), m.y * Math.cos(cy) - m.x * Math.sin(cy));
    }
    c.velocity.set(Math.sin(c.yaw) * c.speed, 0, Math.cos(c.yaw) * c.speed);
    c.position.addScaledVector(c.velocity, dt);
    c.position.y = world.heightAt(c.position.x, c.position.z);
    c.state = c.speed < 0.1 ? 'idle' : c.speed > 3 ? 'run' : 'walk';
  };
  c.teleport = (p, yaw) => { c.position.copy(p); c.yaw = yaw; c.speed = 0; };
  return c;
}

export function createFollowCam(ctx, { target }) {
  const cam = ctx.camera; let override = null;
  const r = { yaw: target.yaw + Math.PI, pitch: 0.25 };
  r.update = () => {
    if (override) { cam.position.copy(override.pos); cam.lookAt(override.look); return; }
    const p = target.position;
    cam.position.set(p.x + Math.sin(r.yaw) * 4.5, p.y + 2.2, p.z + Math.cos(r.yaw) * 4.5);
    cam.lookAt(p.x, p.y + 1.4, p.z);
  };
  r.setOrbit = (y, pi) => { r.yaw = y; r.pitch = pi; };
  r.setOverride = (pos, look) => { override = pos ? { pos, look } : null; };
  r.shake = () => {};
  return r;
}

export function detectQuality(params) {
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100);
  const tier = params.get('q') || (isMobile ? 'med' : 'high');
  return { tier, isMobile, dpr: Math.min(devicePixelRatio, tier === 'high' ? 1.5 : 1), shadowMapSize: tier === 'high' ? 2048 : 1024, grassDensity: tier === 'high' ? 1 : tier === 'med' ? 0.45 : 0.2, post: { bloom: tier !== 'low', ao: tier === 'high', dof: false, motionBlur: false } };
}

export function createPost(ctx) {
  return { render() { ctx.renderer.render(ctx.scene, ctx.camera); }, setSize() {} };
}

export function createPerfHud() {
  return { begin() {}, end() {}, el: null };
}
