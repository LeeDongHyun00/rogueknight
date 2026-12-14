// Floating chaff / petals / embers drifting in the wind around the camera, plus glowing motes hovering
// at the lit lanterns. One Points draw; motion is computed in the vertex shader from ctx.time.
import * as THREE from 'three';
import { GLSL_ATMOS } from './atmosphere.js';

export function createParticles(ctx, { lanternPoints = [] }) {
  const { scene, rand, quality, camera, renderer } = ctx;
  const nDrift = quality.tier === 'high' ? 900 : quality.tier === 'med' ? 450 : 220;
  const perLantern = 6;
  const nMotes = Math.min(lanternPoints.length, 12) * perLantern;
  const N = nDrift + nMotes;
  const a0 = new Float32Array(N * 4); // xyz base (box space or lantern pos), type
  const a1 = new Float32Array(N * 4); // seed, size, phase, speed
  for (let i = 0; i < nDrift; i++) {
    const r = rand();
    const type = r < 0.62 ? 0 : r < 0.75 ? 1 : 2; // chaff, petal, ember
    a0.set([rand() * 44, rand() * 3.4, rand() * 44, type], i * 4);
    a1.set([rand(), type === 2 ? 0.05 + rand() * 0.05 : 0.035 + rand() * 0.04, rand() * 6.28, 0.6 + rand() * 0.8], i * 4);
  }
  for (let j = 0; j < nMotes; j++) {
    const p = lanternPoints[Math.floor(j / perLantern)];
    const i = nDrift + j;
    a0.set([p.x + (rand() - 0.5) * 1.6, p.y - 0.6 + rand() * 1.6, p.z + (rand() - 0.5) * 1.6, 3], i * 4);
    a1.set([rand(), 0.035 + rand() * 0.03, rand() * 6.28, 0.5 + rand()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aA', new THREE.BufferAttribute(a0, 4));
  geo.setAttribute('aB', new THREE.BufferAttribute(a1, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uScale: { value: 400 },
    uHeight: { value: null },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCenter; uniform float uScale;
      attribute vec4 aA; attribute vec4 aB;
      varying vec3 vCol; varying float vAlpha; varying float vType;
      ${GLSL_ATMOS}
      void main(){
        float type = aA.w; float seed = aB.x; float size = aB.y; float ph = aB.z; float spd = aB.w;
        vec3 wp;
        if (type < 2.5) {
          vec3 S = vec3(44.0, 3.4, 44.0);
          vec3 drift = vec3(WIND_DIR.x, 0.0, WIND_DIR.y) * uTime * (1.6 + 1.4 * spd);
          drift.y = uTime * (type > 1.5 ? 0.35 : 0.05) * spd;
          vec3 p = aA.xyz + drift + vec3(sin(uTime * 0.9 * spd + ph), sin(uTime * 1.3 + ph * 2.0) * 0.5, cos(uTime * 0.7 * spd + ph)) * 0.8;
          vec3 base = uCenter - S * 0.5;
          wp = base + mod(p - base, S);
          wp.y = uCenter.y - 1.8 + mod(p.y, S.y);
        } else {
          wp = aA.xyz + vec3(sin(uTime * 0.7 * spd + ph), sin(uTime * 0.9 * spd + ph * 1.7) * 0.6, cos(uTime * 0.6 * spd + ph * 1.3)) * 0.45;
        }
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        vec3 V = normalize(wp - cameraPosition);
        float fwd = pow(max(dot(V, SUN_DIR), 0.0), 4.0);
        float flick = 0.6 + 0.4 * sin(uTime * (3.0 + 4.0 * seed) + ph * 3.0);
        if (type < 0.5) { vCol = vec3(1.0, 0.78, 0.42) * (0.18 + 2.0 * fwd); }
        else if (type < 1.5) { vCol = vec3(1.0, 0.75, 0.72) * (0.2 + 1.4 * fwd); }
        else if (type < 2.5) { vCol = vec3(1.0, 0.45, 0.12) * (1.4 + 1.0 * flick); }
        else { vCol = vec3(1.0, 0.62, 0.25) * (1.6 + 1.6 * flick); }
        // fade near the camera and with distance (box edges)
        vAlpha = smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(16.0, 24.0, dist));
        if (type > 2.5) vAlpha = smoothstep(0.6, 2.0, dist) * (1.0 - smoothstep(40.0, 70.0, dist));
        vType = type;
        gl_PointSize = clamp(size * uScale / max(dist, 0.1), 1.0, 12.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vAlpha; varying float vType;
      void main(){
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float d = dot(q, q);
        if (d > 1.0) discard;
        float core = exp(-d * 4.0);
        gl_FragColor = vec4(vCol * core * vAlpha, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.name = 'particles';
  scene.add(pts);

  const fwd = new THREE.Vector3();
  const size = new THREE.Vector2();
  return {
    update(t) {
      uniforms.uTime.value = t;
      fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      uniforms.uCenter.value.copy(camera.position).addScaledVector(fwd, 14);
      uniforms.uCenter.value.y = camera.position.y - 0.5;
      renderer.getDrawingBufferSize(size);
      uniforms.uScale.value = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    },
  };
}
