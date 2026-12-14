// Deterministic capture scenarios (owned by the project lead).
// Each: setup(g) runs once after load, script(t) drives input, captures lists what tools/capture.mjs grabs.
// capture item: { at: seconds, name }  or  { strip: [startSec, endSec, count], name } (tiled motion strip)
import * as THREE from 'three';
import { gameScenarios } from './gameScenarios.js';

const fwd = (run = false, x = 0) => () => ({ move: { x, y: 1 }, run });

export const scenarios = {
  hero_front: {
    desc: 'Idle, camera in front three-quarter, slightly low (hero framing).',
    setup: (g) => g.cam.setOrbit(g.player.yaw + 0.55, 0.08, true),
    script: () => ({ move: { x: 0, y: 0 } }),
    captures: [{ at: 1.5, name: 'hero_front' }],
  },
  hero_back: {
    desc: 'Idle from default follow position: cape, plume, field ahead, black sun.',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: () => ({ move: { x: 0, y: 0 } }),
    captures: [{ at: 1.5, name: 'hero_back' }],
  },
  walk: {
    desc: 'Walk forward through barley; follow camera.',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: fwd(false),
    captures: [{ at: 2.5, name: 'walk' }, { strip: [2.5, 3.6, 8], name: 'walk_strip' }],
  },
  run: {
    desc: 'Run with a gentle right curve after 1.5s.',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: (t) => ({ move: { x: t > 1.5 ? 0.35 : 0, y: 1 }, run: true }),
    captures: [{ at: 3.0, name: 'run' }, { strip: [3.0, 3.75, 8], name: 'run_strip' }],
  },
  stop: {
    desc: 'Run 2.6s then release the stick: deceleration and settle.',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: (t) => (t < 2.6 ? { move: { x: 0, y: 1 }, run: true } : { move: { x: 0, y: 0 } }),
    captures: [{ strip: [2.55, 3.75, 8], name: 'stop_strip' }, { at: 4.2, name: 'stop_settled' }],
  },
  turn: {
    desc: 'Walk forward, then reverse direction (180° turn) while running.',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: (t) => (t < 1.6 ? { move: { x: 0, y: 1 }, run: true } : { move: { x: 0, y: -1 }, run: true }),
    captures: [{ strip: [1.5, 2.5, 8], name: 'turn_strip' }],
  },
  orbit: {
    desc: 'Player idle; the camera is orbited with look input (mouse/touch drag).',
    setup: (g) => g.cam.setOrbit(g.player.yaw + Math.PI, 0.18, true),
    script: (t) => ({ move: { x: 0, y: 0 }, look: { dx: t > 0.5 && t < 2.5 ? 9 : 0, dy: t > 0.5 && t < 1.2 ? -3 : 0 } }),
    captures: [{ at: 1.4, name: 'orbit_a' }, { at: 2.6, name: 'orbit_b' }],
  },
  establish: {
    desc: 'Wide establishing view from behind/above the player toward the black sun.',
    setup: (g) => {
      const p = g.player.position, y = g.player.yaw;
      const back = new THREE.Vector3(-Math.sin(y), 0, -Math.cos(y));
      g.cam.setOverride(p.clone().addScaledVector(back, 14).add(new THREE.Vector3(3, 6, 0)), p.clone().addScaledVector(back, -30).add(new THREE.Vector3(0, 6, 0)));
    },
    script: () => ({ move: { x: 0, y: 0 } }),
    captures: [{ at: 1.0, name: 'establish' }],
  },
  ...gameScenarios,
};
