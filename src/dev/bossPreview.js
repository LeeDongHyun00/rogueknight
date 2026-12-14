// Standalone dev harness for the boss (boss.html). Not loaded by the game.
// URL params:
//   anim=<Clip>        loop a clip in place (no AI)            attack=<Slam|Sweep|WingVolley|Nova>  force an attack at t=0 (repeats)
//   spawn=1            play the descent                        die=1   kill at t=0       phase=2   start in phase 2
//   event=phase        trigger the phase-2 transition at t=0   t=<s>   pre-roll seconds   capture=1 no RAF, step via __preview.step
//   cam=hero|front|side|back|top|low|wide|player               orbit=<m> player circling radius (0 = fixed)   pd=<m> player distance
//   camPos=x,y,z camLook=x,y,z fov=deg (custom camera)   hud=0  bloom=0  q=high|med|low
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeRng } from '../core/rng.js';
import { detectQuality } from '../core/stubs.js';
import { createBoss } from '../game/boss/index.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.get('capture') === '1';
const DT = 1 / 60;
const anim = params.get('anim');
const attack = params.get('attack');
const camName = params.get('cam') || (attack ? 'player' : 'hero');

function makeEvents() {
  const m = new Map();
  return {
    on(n, f) { (m.get(n) || m.set(n, new Set()).get(n)).add(f); return () => m.get(n)?.delete(f); },
    off(n, f) { m.get(n)?.delete(f); },
    emit(n, d) { m.get(n)?.forEach((f) => f(d)); },
  };
}

function stoneTexture(rand) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2a2c'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    const off = (y / 64) % 2 ? 48 : 0;
    for (let x = -off; x < 512; x += 96 + Math.floor(rand() * 2) * 32) {
      const l = 30 + Math.floor(rand() * 22);
      g.fillStyle = `rgb(${l + 4},${l + 2},${l})`;
      g.fillRect(x + 2, y + 2, 92, 60);
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(0,0,0,${0.08 + rand() * 0.1})`; g.fillRect(x + rand() * 90, y + rand() * 58, 2 + rand() * 14, 1 + rand() * 3); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function skyMesh() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: new THREE.Vector3(-0.28, 0.36, -1).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(vec3(0.20, 0.17, 0.19), vec3(0.045, 0.055, 0.09), smoothstep(0.0, 0.55, y));
        c += vec3(0.95, 0.5, 0.2) * 0.55 * exp(-max(y, 0.0) * 9.0);
        if (y < 0.0) c = vec3(0.05, 0.045, 0.045);
        float s = dot(d, uSun);
        float ang = acos(clamp(s, -1.0, 1.0));
        float R = 0.06;
        c += vec3(1.0, 0.75, 0.4) * (exp(-max(ang - R, 0.0) * 70.0) * 1.8 + exp(-max(ang - R, 0.0) * 12.0) * 0.25);
        if (ang < R) c = vec3(0.004);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

async function boot() {
  const quality = detectQuality(params);
  const app = document.getElementById('app');
  const hud = document.getElementById('hud');
  if (params.get('hud') === '0') hud.style.display = 'none';
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: CAPTURE });
  renderer.setPixelRatio(CAPTURE ? 1 : Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1820, 0.011);
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 1200);
  const rand = makeRng(20261214);
  const events = makeEvents();
  const ctx = { THREE, renderer, scene, camera, quality, rand, time: 0, capture: CAPTURE, params, events };
  window.__ctx = ctx;

  scene.add(skyMesh());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ map: stoneTexture(rand), roughness: 0.88, metalness: 0.0, color: 0xb0aaa4 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);
  const sun = new THREE.DirectionalLight(0xffd2a0, 2.7);
  sun.position.set(14, 22, 18); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0x8aa0ff, 1.3); rim.position.set(-14, 10, -18); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0x6a7090, 0x2a2420, 0.8));

  // dummy player (knight stand-in)
  const player = { position: new THREE.Vector3(0, 0, 10), radius: 0.5, yaw: Math.PI, hp: 100 };
  const pm = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 1.1, 4, 12), new THREE.MeshStandardMaterial({ color: 0x1a2232, metalness: 0.7, roughness: 0.4 }));
  body.position.y = 0.92; body.castShadow = true; pm.add(body);
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.06), new THREE.MeshStandardMaterial({ color: 0x7a141a, roughness: 0.8 }));
  cape.position.set(0, 0.95, -0.36); cape.castShadow = true; pm.add(cape);
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.9 }));
  plume.position.set(0, 1.85, -0.15); plume.rotation.x = -2.4; pm.add(plume);
  scene.add(pm);
  const showPlayer = !anim || params.get('player') === '1';
  pm.visible = showPlayer;

  const world = { arena: { center: new THREE.Vector3(0, 0, 0), radius: 26 }, heightAt: () => 0, bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 } };
  const boss = await createBoss(ctx, { world, player: showPlayer ? player : null, events });
  window.__boss = boss;

  let shakeAmt = 0, dmgTaken = 0, lastHitT = -9, hits = 0;
  events.on('cam:shake', (d) => { shakeAmt = Math.max(shakeAmt, d?.amount || 0.5); });
  const log = [];
  for (const n of ['boss:spawned', 'boss:phase', 'boss:died']) events.on(n, (d) => log.push(`${ctx.time.toFixed(2)} ${n}${d?.phase ? ' ' + d.phase : ''}`));

  // scenario
  const orbitR = params.has('orbit') ? Number(params.get('orbit')) : (attack ? 0 : 11);
  const pd = Number(params.get('pd') || ({ Slam: 5.5, Sweep: 5.5, WingVolley: 14, Nova: 9 }[attack] || 10));
  player.position.set(0, 0, pd);
  if (params.get('phase') === '2') boss.debug.setPhase(2);
  if (anim) { boss.debug.appear(); boss.debug.playClip(anim, params.get('loop') !== '0'); }
  else if (params.get('spawn') === '1') boss.spawn();
  else {
    boss.debug.appear();
    if (attack) {
      if (attack === 'Nova') boss.debug.setPhase(2);
      boss.debug.forceAttack = attack;
      boss.debug.startAttack(attack);
    }
    if (params.get('die') === '1') boss.debug.kill();
    if (params.get('event') === 'phase') boss.takeDamage(boss.hp - boss.maxHp * 0.49, null);
  }

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const useBloom = params.get('bloom') !== '0';
  if (useBloom) {
    // bloom=strong approximates a heavier game bloom (threshold 0.8, wide radius)
    const strong = params.get('bloom') === 'strong';
    composer.addPass(strong ? new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.5, 0.8)
      : new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.26, 0.3, 1.6));   // matches the game post (threshold 1.6)
  }
  composer.addPass(new OutputPass());

  const look = new THREE.Vector3();
  function placeCamera() {
    const presets = {
      hero: [[14.5, 3.4, 25], [0, 6.2, 0], 42],
      front: [[0, 4.8, 27], [0, 6.0, 0], 42],
      side: [[26, 5.5, 0.5], [0, 5.2, 0], 42],
      back: [[-9, 6.5, -21], [0, 5.5, 0], 42],
      top: [[0, 36, 15], [0, 0, 3], 45],
      low: [[5.5, 1.1, 13.5], [0, 6.4, 0], 52],
      wide: [[13, 7, 23], [0, 3.8, 2.5], 46],
      close: [[3.5, 5.5, 8.5], [0, 5.8, 0], 42],
    };
    if (params.get('camPos')) {
      camera.position.set(...params.get('camPos').split(',').map(Number));
      look.set(...(params.get('camLook') || '0,5,0').split(',').map(Number));
      camera.fov = Number(params.get('fov') || 40);
    } else if (camName === 'player') {
      const b = boss.root.position, p = player.position;
      const dx = p.x - b.x, dz = p.z - b.z, L = Math.hypot(dx, dz) || 1;
      camera.position.set(p.x + (dx / L) * 7.5 + (-dz / L) * 2.2, 3.6, p.z + (dz / L) * 7.5 + (dx / L) * 2.2);
      look.set(b.x * 0.75 + p.x * 0.25, 3.4, b.z * 0.75 + p.z * 0.25);
      camera.fov = 55;
    } else {
      const [p, l, f] = presets[camName] || presets.hero;
      camera.position.set(...p); look.set(...l); camera.fov = f;
    }
    if (shakeAmt > 0.001) {
      const t = ctx.time;
      camera.position.x += Math.sin(t * 73.1) * shakeAmt * 0.25;
      camera.position.y += Math.sin(t * 91.7 + 1.3) * shakeAmt * 0.2;
    }
    camera.lookAt(look);
    camera.updateProjectionMatrix();
  }

  function simulate(dt) {
    ctx.time += dt;
    if (showPlayer && orbitR > 0) {
      const a = ctx.time * 0.32;
      player.position.set(Math.sin(a) * orbitR, 0, Math.cos(a) * orbitR);
    }
    boss.update(dt);
    const dmg = boss.hazards(player.position, player.radius);
    if (dmg > 0) { dmgTaken += dmg; hits++; lastHitT = ctx.time; }
    const b = boss.root.position;
    pm.position.copy(player.position);
    pm.rotation.y = Math.atan2(b.x - player.position.x, b.z - player.position.z);
    const flash = Math.max(0, 1 - (ctx.time - lastHitT) * 3);
    body.material.emissive.setRGB(flash, flash * 0.1, 0);
    shakeAmt *= Math.max(0, 1 - dt * 5);
  }

  function render() {
    placeCamera();
    composer.render();
    hud.textContent = `state ${boss.state}  phase ${boss.phase}  hp ${Math.round(boss.hp)}/${boss.maxHp}  t ${ctx.time.toFixed(2)}\n` +
      `player hits ${hits}  dmg ${dmgTaken}\n${log.slice(-3).join('\n')}`;
  }

  function stats() {
    const info = renderer.info; info.autoReset = false;
    const measure = () => { info.reset(); renderer.render(scene, camera); return { calls: info.render.calls, tris: info.render.triangles }; };
    const all = measure();
    const vg = boss.debug.vfx.group, rv = boss.root.visible;
    boss.root.visible = false; vg.visible = false;
    const base = measure();
    boss.root.visible = rv; vg.visible = true;
    info.autoReset = true;
    return { totalCalls: all.calls, bossCalls: all.calls - base.calls, bossTris: all.tris - base.tris, estimate: boss.debug.drawCalls() };
  }

  window.__preview = {
    ready: false, boss, ctx,
    step(frames = 1) { for (let i = 0; i < frames; i++) simulate(DT); render(); return ctx.time; },
    stats,
    state: () => ({ state: boss.state, phase: boss.phase, hp: boss.hp, hits, dmgTaken, time: ctx.time, log }),
  };

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  });
  camera.aspect = innerWidth / innerHeight;

  const pre = Math.round(Number(params.get('t') || 0) * 60);
  for (let i = 0; i < pre; i++) simulate(DT);
  render();
  window.__preview.ready = true;
  if (!CAPTURE) {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      simulate(dt); render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

boot().catch((e) => { console.error(e); document.getElementById('hud').textContent = 'ERROR ' + e.message; });
