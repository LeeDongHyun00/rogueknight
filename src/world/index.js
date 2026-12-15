// World: black-sun storm sky, golden backlight, height/aerial fog, rolling terrain, wind-swept barley,
// stone path with 석등 lanterns, 누각 pavilion on its terrace (boss plaza in front), 돌담 walls, red pines,
// rocks, layered distant ridges with valley mist, drifting particles. Contract: docs/CONTRACTS.md.
import * as THREE from 'three';
import { SPAWN, SPAWN_YAW, PLAZA, BOUNDS, SUN_DIR, PAL } from './config.js';
import { installFog } from './atmosphere.js';
import { createSky } from './sky.js';
import { createLighting } from './lighting.js';
import { createTerrain } from './terrain.js';
import { createBarley } from './barley.js';
import { createLanterns } from './lanterns.js';
import { createPavilion } from './pavilion.js';
import { resetBounce, patchArch } from './bounce.js';
import { createArena } from './arena.js';
import { createPath, createWalls, createRocks, createPines, needleTexture, makePineCardMaterial, PINE_TIME } from './props.js';
import { createRidges } from './ridges.js';
import { createParticles } from './particles.js';
import { createForest } from './forest.js';
import { createStructures } from './structures.js';
import { createLattice } from './lattice.js';
import { graniteTexture, ashlarTexture, rubbleTexture, tileTexture, dancheongTexture, barkTexture, woodTexture } from './textures.js';

function makeMaterials() {
  const granite = graniteTexture();
  const ashlar = ashlarTexture();
  const tile = tileTexture();
  const wallTile = tile.clone(); wallTile.needsUpdate = true;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const mats = {
    lantern: std({ map: granite, color: 0xb2aea4, roughness: 0.88 }),
    terrace: std({ map: ashlar, color: 0xb8b2a6, roughness: 0.9 }),
    red: std({ map: woodTexture(), color: 0xd06050, roughness: 0.62 }),
    dancheong: std({ map: dancheongTexture(), color: 0xffffff, roughness: 0.75 }),
    tile: std({ map: tile, bumpMap: tile, bumpScale: 2.5, color: 0x8a94a6, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }),
    soffit: std({ color: 0x24443c, roughness: 0.92, side: THREE.DoubleSide }),
    rafter: std({ color: 0x2f5c50, roughness: 0.8 }),
    path: std({ map: granite, color: 0x9a968c, roughness: 0.92 }),
    rubble: std({ map: rubbleTexture(), color: 0xc8c0b0, roughness: 1 }),
    wallTile: std({ map: wallTile, color: 0x8a94a6, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }),
    rock: std({ map: granite, color: 0x9d998f, roughness: 0.95 }),
    bark: new THREE.MeshLambertMaterial({ map: barkTexture(), color: 0xffffff }),
    pine: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffffff }),
    ridge: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x7a7c86 }),
    ridgePine: new THREE.MeshLambertMaterial({ color: 0x26302a }),
  };
  mats.wood = std({ map: woodTexture(), color: 0x5a3e2c, roughness: 0.8 });
  mats.plaster = std({ color: 0xcfc6b4, roughness: 0.95 });
  mats.thatch = std({ map: rubbleTexture(), color: 0x9a8662, roughness: 1 });
  // white lime-mortared roof ridges (양성)
  mats.roofRidge = std({ color: 0xcfc8ba, roughness: 0.85 });
  mats.iron = std({ color: 0x2a2624, roughness: 0.55, metalness: 0.6 });
  mats.ridge.defines = { FOG_SCALE: '0.62' };
  return mats;
}

export async function createWorld(ctx) {
  const { scene, camera } = ctx;
  resetBounce();
  installFog(THREE, scene);
  scene.background = null;

  const sky = createSky(ctx);
  const lighting = createLighting(ctx);
  const terrain = createTerrain(ctx);
  const { heightAt, terrainHeight, maskAt } = terrain;
  const mats = makeMaterials();
  mats.pineCard = makePineCardMaterial(needleTexture(ctx.rand.fork ? ctx.rand.fork(11) : ctx.rand), new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity * 0.5));
  const colliders = [];
  const lattice = createLattice();
  // every module draws from its own seeded stream, so adding or changing one never moves another's layout
  const sub = (k) => (ctx.rand.fork ? { ...ctx, rand: ctx.rand.fork(1000 + k) } : ctx);

  createPath(sub(1), { heightAt, terrainHeight, mats });
  const lanterns = createLanterns(sub(2), { heightAt, stoneMat: mats.lantern, colliders });
  createPavilion(sub(3), {
    heightAt, terrainHeight, colliders, plazaH: terrain.plazaH, terraceTop: terrain.terraceTop, lattice,
    stoneMat: { terrace: mats.terrace, red: mats.red, dancheong: mats.dancheong, tile: mats.tile, soffit: mats.soffit, ridge: mats.roofRidge, rafter: mats.rafter },
  });
  createWalls(sub(4), { heightAt, mats, colliders });
  const arenaFx = createArena(sub(12), { heightAt, mats, colliders });
  lanterns.addLit(arenaFx.flames);
  createRocks(sub(5), { heightAt, maskAt, mats, colliders });
  createPines(sub(6), { heightAt, maskAt, mats, colliders });
  const structures = createStructures(sub(7), { heightAt, terrainHeight, mats, colliders, lattice });
  lattice.build(scene);
  const forest = createForest(sub(8), { terrain, colliders, extra: structures.shrubs, sunColor: new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity * 0.5) });
  const ridges = createRidges(sub(9), { mats });
  const barley = createBarley(ctx, terrain);
  barley.setSunColor(new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity * 0.45));
  terrain.setSunColor(new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity));
  // architecture: lamp bounce (sources registered above) + near-camera dither fade; rocks/trees fade only
  for (const k of ['red', 'dancheong', 'tile', 'soffit', 'rafter', 'terrace', 'rubble', 'wallTile', 'wood', 'plaster', 'roofRidge', 'lantern', 'iron']) patchArch(mats[k]);
  for (const k of ['rock', 'bark', 'pine', 'thatch']) patchArch(mats[k], { bounce: false });
  const particles = createParticles(sub(10), { lanternPoints: lanterns.lit });

  const spawn = new THREE.Vector3(SPAWN.x, heightAt(SPAWN.x, SPAWN.z), SPAWN.z);
  const arena = { center: new THREE.Vector3(PLAZA.x, heightAt(PLAZA.x, PLAZA.z), PLAZA.z), radius: PLAZA.r };
  lighting.update(spawn);

  // keep the sky dome centred on whichever camera renders it
  sky.dome.onBeforeRender = (r, s, cam) => { sky.dome.position.copy(cam.position); sky.dome.updateMatrixWorld(); sky.projectSun(cam); };

  return {
    update(dt, t, focus) {
      sky.update(t, camera);
      lighting.update(focus || spawn);
      terrain.update(t, focus);
      barley.update(t, focus);
      lanterns.update(focus || spawn, t);
      ridges.update(t);
      forest.update(t);
      PINE_TIME.value = t;
      particles.update(t);
      arenaFx.update(t);
    },
    heightAt,
    colliders,
    bounds: { ...BOUNDS },
    spawn,
    spawnYaw: SPAWN_YAW,
    sun: lighting.sun,
    sunScreenTarget: sky.sunScreenTarget,
    sunDirection: SUN_DIR.clone(),
    arena,
    setGrassInteraction(list) { barley.setInteraction(list); },
  };
}
