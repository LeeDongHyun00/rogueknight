// Integration entry point (owned by the project lead). See docs/CONTRACTS.md.
import * as THREE from 'three';
import { makeRng } from './core/rng.js';
import * as stubs from './core/stubs.js';
import { scenarios } from './dev/scenarios.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.get('capture') === '1';
const FIXED_DT = 1 / 60;
const fallbacks = [];

// Load a module export with a stub fallback, so one broken module never blanks the game.
async function load(path, name, importer) {
  try {
    const mod = await importer();
    if (typeof mod[name] !== 'function') throw new Error(`missing export ${name}`);
    return mod[name];
  } catch (e) {
    console.warn(`[fallback] ${path}:${name}`, e);
    fallbacks.push(`${path}:${name}`);
    return stubs[name];
  }
}
async function make(label, fn, stubFn, ...args) {
  try { return await fn(...args); } catch (e) {
    if (fn === stubFn) throw e;
    console.warn(`[fallback] create ${label}`, e);
    fallbacks.push(`create:${label}`);
    return await stubFn(...args);
  }
}

function makeEvents() {
  const m = new Map();
  return {
    on(n, f) { (m.get(n) || m.set(n, new Set()).get(n)).add(f); return () => m.get(n)?.delete(f); },
    off(n, f) { m.get(n)?.delete(f); },
    emit(n, d) { m.get(n)?.forEach((f) => f(d)); },
  };
}

async function boot() {
  const [detectQuality, createWorld, createInput, createCharacter, createController, createFollowCam, createPost, createPerfHud] = await Promise.all([
    load('render/quality', 'detectQuality', () => import('./render/quality.js')),
    load('world', 'createWorld', () => import('./world/index.js')),
    load('input', 'createInput', () => import('./input/index.js')),
    load('player/character', 'createCharacter', () => import('./player/character.js')),
    load('player/controller', 'createController', () => import('./player/controller.js')),
    load('camera/followCam', 'createFollowCam', () => import('./camera/followCam.js')),
    load('render/post', 'createPost', () => import('./render/post.js')),
    load('render/perfHud', 'createPerfHud', () => import('./render/perfHud.js')),
  ]);

  const quality = detectQuality(params);
  const app = document.getElementById('app');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: CAPTURE });
  renderer.setPixelRatio(CAPTURE ? 1 : quality.dpr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1500);
  const ctx = { THREE, renderer, scene, camera, quality, rand: makeRng(20261214), time: 0, capture: CAPTURE, params, events: makeEvents() };
  window.__ctx = ctx;

  const world = await make('world', createWorld, stubs.createWorld, ctx);
  const input = await make('input', createInput, stubs.createInput, renderer.domElement, ctx);
  const character = await make('character', createCharacter, stubs.createCharacter, ctx);
  scene.add(character.root);
  let cam;
  const player = await make('controller', createController, stubs.createController, ctx, { input, world, cameraYaw: () => (cam ? cam.yaw + Math.PI : world.spawnYaw) });
  cam = await make('camera', createFollowCam, stubs.createFollowCam, ctx, { input, target: player, world });
  const post = await make('post', createPost, stubs.createPost, ctx, world);
  const hud = await make('perfHud', createPerfHud, stubs.createPerfHud, ctx);
  if (hud.el && params.get('perf') === '1') document.body.appendChild(hud.el);

  // Optional hero-lighting rig (render track).
  let heroLight = null;
  try {
    const m = await import('./render/heroLight.js');
    if (m.createHeroLight) heroLight = await m.createHeroLight(ctx, { world, character, camera });
  } catch (e) { console.warn('[fallback] heroLight', e); fallbacks.push('create:heroLight'); }

  // Phase 2 game layer is optional until it exists.
  let game = null;
  try {
    const mod = await import('./game/index.js');
    if (mod.createGame) game = await mod.createGame(ctx, { world, player, character, input, cam });
  } catch (e) { if (!String(e).includes('Failed to fetch')) console.warn('[game] not loaded', e); }

  function onResize() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h); post.setSize(w, h);
  }
  addEventListener('resize', onResize);
  onResize();

  function simulate(dt) {
    ctx.time += dt;
    input.update(dt);
    player.update(dt);
    character.root.position.copy(player.position);
    character.root.rotation.y = player.yaw;
    character.setLocomotion({ speed: player.speed, speedNorm: Math.min(1, player.speed / (player.runSpeed || 5)), state: player.state, turnRate: player.turnRate || 0, accel: player.accel || 0, grounded: true });
    character.update(dt);
    if (game) game.update(dt);
    world.update(dt, ctx.time, player.position);
    cam.update(dt);
    if (heroLight) heroLight.update(dt);
    input.endFrame();
    for (let i = 0; i < frameHooks.length; i++) { try { frameHooks[i](dt, ctx.time); } catch (e) { console.error('[onFrame]', e); } }
  }
  const frameHooks = []; // QA/dev hooks: called at the very end of every simulate() step

  const scenarioName = params.get('shot');
  const scenario = scenarioName ? scenarios[scenarioName] : null;
  if (scenario) { scenario.setup?.({ ctx, world, player, cam, input, character, game }); if (scenario.script) input.setScript(scenario.script); }

  window.__game = {
    ready: false, fallbacks, ctx, world, player, cam, input, character, game,
    step(frames = 1) { for (let i = 0; i < frames; i++) simulate(FIXED_DT); post.render(FIXED_DT); return ctx.time; },
    onFrame(fn) { frameHooks.push(fn); return () => { const k = frameHooks.indexOf(fn); if (k >= 0) frameHooks.splice(k, 1); }; },
    stats() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length }; },
  };

  // Warm up shaders so the first real frame does not hitch.
  try { renderer.compile(scene, camera); } catch {}

  const bootEl = document.getElementById('boot');
  if (bootEl) { if (CAPTURE) bootEl.remove(); else { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 700); } }

  if (CAPTURE) {
    post.render(FIXED_DT);
    window.__game.ready = true;
    return;
  }

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    hud.begin();
    simulate(dt);
    post.render(dt);
    hud.end();
  });
  window.__game.ready = true;
}

boot().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) b.textContent = 'boot error: ' + e.message;
});
