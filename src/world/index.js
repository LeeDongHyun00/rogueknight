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
import { createPath, createWalls, createRocks, createPines, needleTexture, makePineCardMaterial } from './props.js';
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
  mats.ridge.defines = { FOG_SCALE: '0.62' };
  return mats;
}

export async function createWorld(ctx) {
  const { scene, camera } = ctx;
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

  createPath(ctx, { heightAt, terrainHeight, mats });
  const lanterns = createLanterns(ctx, { heightAt, stoneMat: mats.lantern, colliders });
  createPavilion(ctx, {
    heightAt, terrainHeight, colliders, plazaH: terrain.plazaH, terraceTop: terrain.terraceTop, lattice,
    stoneMat: { terrace: mats.terrace, red: mats.red, dancheong: mats.dancheong, tile: mats.tile, soffit: mats.soffit, ridge: mats.roofRidge, rafter: mats.rafter },
  });
  createWalls(ctx, { heightAt, mats, colliders });
  createRocks(ctx, { heightAt, maskAt, mats, colliders });
  createPines(ctx, { heightAt, maskAt, mats, colliders });
  const structures = createStructures(ctx, { heightAt, terrainHeight, mats, colliders, lattice });
  lattice.build(scene);
  const forest = createForest(ctx, { terrain, colliders, extra: structures.shrubs, sunColor: new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity * 0.5) });
  const ridges = createRidges(ctx, { mats });
  const barley = createBarley(ctx, terrain);
  barley.setSunColor(new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity * 0.45));
  terrain.setSunColor(new THREE.Color().copy(lighting.sun.color).multiplyScalar(lighting.sun.intensity));
  const particles = createParticles(ctx, { lanternPoints: lanterns.lit });

  const spawn = new THREE.Vector3(SPAWN.x, heightAt(SPAWN.x, SPAWN.z), SPAWN.z);
  const arena = { center: new THREE.Vector3(PLAZA.x, heightAt(PLAZA.x, PLAZA.z), PLAZA.z), radius: PLAZA.r };
  lighting.update(spawn);

  // keep the sky dome centred on whichever camera renders it
  sky.dome.onBeforeRender = (r, s, cam) => { sky.dome.position.copy(cam.position); sky.dome.updateMatrixWorld(); };

  return {
    update(dt, t, focus) {
      sky.update(t, camera);
      lighting.update(focus || spawn);
      terrain.update(t, focus);
      barley.update(t, focus);
      lanterns.update(focus || spawn, t);
      ridges.update(t);
      forest.update(t);
      particles.update(t);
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
