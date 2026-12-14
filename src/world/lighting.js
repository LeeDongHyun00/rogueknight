// Low warm key light from the black sun's direction (backlight / rim on the player), cool hemisphere fill,
// and a tight, texel-snapped shadow frustum that follows the player.
import * as THREE from 'three';
import { SUN_DIR } from './config.js';

export function createLighting(ctx) {
  const { scene, quality } = ctx;
  const hemi = new THREE.HemisphereLight(new THREE.Color(0x7884a8), new THREE.Color(0x3a3024), 0.65);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(new THREE.Color(0xffc589), 3.4);
  sun.name = 'sun';
  sun.castShadow = true;
  const size = quality.shadowMapSize || 2048;
  sun.shadow.mapSize.set(size, size);
  const ext = quality.tier === 'high' ? 17 : 14;
  const cam = sun.shadow.camera;
  cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext;
  cam.near = 1; cam.far = 260;
  cam.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  // Light-space basis for texel snapping.
  const lz = SUN_DIR.clone().negate();
  const lx = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), lz).normalize();
  const ly = new THREE.Vector3().crossVectors(lz, lx).normalize();
  const texel = (2 * ext) / size;
  const tmp = new THREE.Vector3();
  const dist = 120;

  return {
    sun, hemi,
    update(focus) {
      if (!focus) return;
      // snap the focus in light space to whole shadow-map texels -> no shimmer when moving
      const a = Math.round(focus.dot(lx) / texel) * texel;
      const b = Math.round(focus.dot(ly) / texel) * texel;
      const c = focus.dot(lz);
      tmp.copy(lx).multiplyScalar(a).addScaledVector(ly, b).addScaledVector(lz, c);
      sun.target.position.copy(tmp);
      sun.position.copy(tmp).addScaledVector(SUN_DIR, dist);
      sun.target.updateMatrixWorld();
    },
  };
}
