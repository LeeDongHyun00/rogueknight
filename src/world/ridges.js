// Distant layered granite ridges (rings of silhouette strips with crags and pine-fringed crests) and
// soft valley-mist curtains between the layers; aerial perspective comes from the world fog.
import * as THREE from 'three';
import { ridged, fbm, vnoise, smoothstep } from './noise.js';
import { SUN_DIR, PAL, lin, glslVec3 } from './config.js';
import { GLSL_ATMOS } from './atmosphere.js';

const sunAz = Math.atan2(SUN_DIR.x, -SUN_DIR.z); // 0 = toward -Z

function ridgeLayer(radius, baseH, amp, seed, opening, segs, rows = 7) {
  // heights as a function of azimuth; lower in a V toward the sun so further layers show through
  const pos = [], col = [], idx = [];
  const prof = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rel = Math.atan2(Math.sin(a - sunAz), Math.cos(a - sunAz));
    const open = 1 - opening * (1 - smoothstep(0.05, 0.75, Math.abs(rel)));
    const u = i / segs * 40;
    let h = baseH + amp * open * (0.35 + 0.65 * ridged(u * 0.55 + seed, seed * 0.3, 4));
    h += amp * 0.14 * Math.pow(vnoise(u * 1.6 + seed, 2.0), 2); // soft crags (no stair-stepped teeth)
    prof.push(h);
  }
  // pine fringe: tiny spikes along the crest of the nearer layers
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rr = radius + (fbm(Math.cos(a) * 3 + seed, Math.sin(a) * 3, 3) - 0.5) * radius * 0.18;
    const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
    const h = prof[i];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      // slight inward lean at the top for shading variation
      const k = 1 - t * 0.04 * (0.5 + vnoise(i * 0.7, r));
      const y = -25 + (h + 25) * Math.pow(t, 0.9);
      pos.push(x * k, y, z * k);
      // vertical streaks (gullies) that vary smoothly with height: no horizontal per-row banding
      const streak = vnoise(i * 0.35 + seed, t * 1.2) * 0.65 + vnoise(i * 1.3, t * 2.0 + seed) * 0.35;
      let shade = (0.5 + 0.5 * t) * (0.8 + 0.4 * streak);
      if (r === rows - 1) shade *= 0.45; // dark pine fringe on the crest
      col.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < segs; i++) for (let r = 0; r < rows - 1; r++) {
    const a = i * rows + r, b = (i + 1) * rows + r;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, prof, radius, seed, segs };
}

export function createRidges(ctx, { mats }) {
  const { scene, rand, quality } = ctx;
  const segs = quality.tier === 'high' ? 420 : 260;
  const layers = [
    ridgeLayer(330, 14, 42, 1.7, 0.6, segs),
    ridgeLayer(470, 20, 58, 5.3, 0.5, segs),
    ridgeLayer(650, 26, 74, 9.1, 0.35, segs),
    ridgeLayer(880, 32, 92, 13.7, 0.15, segs),
  ];
  const geos = layers.map((l) => l.geo);
  // merge into one draw (all share the ridge material)
  let n = 0; geos.forEach((g) => (n += g.attributes.position.count));
  const pos = new Float32Array(n * 3), colA = new Float32Array(n * 3), nrm = new Float32Array(n * 3), lay = new Float32Array(n);
  const idx = [];
  let o = 0;
  geos.forEach((g, li) => {
    lay.fill(li, o, o + g.attributes.position.count);
    pos.set(g.attributes.position.array, o * 3);
    colA.set(g.attributes.color.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    for (const v of g.index.array) idx.push(v + o);
    o += g.attributes.position.count;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(lay, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  // stepped aerial perspective: each ring a step lighter/cooler, with mist pooling at its foot so the
  // layers separate; wooded texture (canopy mottling, darker hollows) instead of flat paper strips
  const rmat = mats.ridge;
  rmat.defines = { ...(rmat.defines || {}), FOG_EXTRA: 'vFogExtra' };
  rmat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLayer;\nvarying float vFogExtra;\nvarying vec3 vRW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFogExtra = 0.1 * aLayer + 0.3 * (1.0 - smoothstep(-12.0, 30.0 + 12.0 * aLayer, vRW.y)) - 0.06;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFogExtra;\nvarying vec3 vRW;\n' + GLSL_ATMOS)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float az = atan(vRW.x, -vRW.z) * 260.0;
    vec2 q = vec2(az, vRW.y * 1.4);
    float c1 = wNoise(q * 0.09), c2 = wNoise(q * 0.31 + 4.0);
    float canopy = smoothstep(0.3, 0.75, c1 * 0.65 + c2 * 0.35);
    diffuseColor.rgb *= mix(0.55, 1.25, canopy);
    diffuseColor.rgb *= mix(vec3(0.85, 1.0, 0.82), vec3(1.0), smoothstep(0.0, 1.0, c2));
  }`);
  };
  rmat.customProgramCacheKey = () => 'ridge-v2';
  const mesh = new THREE.Mesh(geo, mats.ridge);
  mesh.name = 'ridges';
  mesh.frustumCulled = false;
  scene.add(mesh);

  // pine silhouettes along the crests of the two nearest layers (instanced cones)
  const coneGeo = new THREE.ConeGeometry(1, 1, 5, 1);
  coneGeo.translate(0, 0.5, 0);
  const trees = [];
  for (const L of layers.slice(0, 2)) {
    for (let i = 0; i < L.segs; i++) {
      if (rand() < 0.45) continue;
      const a = ((i + rand()) / L.segs) * Math.PI * 2;
      const fi = Math.floor((a / (Math.PI * 2)) * L.segs);
      const h = L.prof[fi];
      const rr = L.radius + (fbm(Math.cos(a) * 3 + L.seed, Math.sin(a) * 3, 3) - 0.5) * L.radius * 0.18;
      const s = (L.radius / 330) * (3 + rand() * 4);
      const dn = rand() * 6;
      trees.push([Math.sin(a) * rr, h - dn - s * 0.3, -Math.cos(a) * rr, s]);
    }
  }
  const pines = new THREE.InstancedMesh(coneGeo, mats.ridgePine, trees.length);
  const m = new THREE.Matrix4();
  trees.forEach(([x, y, z, s], i) => { m.makeScale(s * 0.45, s * 1.25, s * 0.45); m.setPosition(x, y, z); pines.setMatrixAt(i, m); });
  pines.computeBoundingSphere();
  pines.frustumCulled = false;
  pines.name = 'ridge_pines';
  scene.add(pines);

  // valley mist curtains in front of each ridge layer
  const mistUniforms = { uTime: { value: 0 } };
  const mistMat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec2 vUv;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vW; varying vec2 vUv;
      ${GLSL_ATMOS}
      void main(){
        vec3 d = normalize(vW - cameraPosition);
        float a = atan(vW.x, -vW.z);
        float n = wFbm(vec2(a * 18.0 + uTime * 0.01, vUv.y * 2.5 - uTime * 0.004));
        float body = smoothstep(1.0, 0.0, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
        float alpha = body * smoothstep(0.28, 0.75, n + 0.25 * (1.0 - vUv.y)) * 0.8;
        vec3 c = hazeColor(d) * (0.95 + 0.25 * n);
        c += ${glslVec3(lin(PAL.horizonHot, 0.6))} * pow(max(dot(d, SUN_DIR), 0.0), 8.0) * vUv.y;
        gl_FragColor = vec4(c, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const curtains = [];
  [[300, 30], [440, 46], [610, 60]].forEach(([r, h]) => {
    const g = new THREE.CylinderGeometry(r, r, h, 96, 1, true);
    g.translate(0, h / 2 - 6, 0);
    curtains.push(g);
  });
  // merge curtains
  let cn = 0; curtains.forEach((g) => (cn += g.attributes.position.count));
  const cp = new Float32Array(cn * 3), cu = new Float32Array(cn * 2); const ci = []; let co = 0;
  curtains.forEach((g) => { cp.set(g.attributes.position.array, co * 3); cu.set(g.attributes.uv.array, co * 2); for (const v of g.index.array) ci.push(v + co); co += g.attributes.position.count; });
  const cgeo = new THREE.BufferGeometry();
  cgeo.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  cgeo.setAttribute('uv', new THREE.BufferAttribute(cu, 2));
  cgeo.setIndex(ci);
  const mist = new THREE.Mesh(cgeo, mistMat);
  mist.frustumCulled = false;
  mist.renderOrder = 2;
  mist.name = 'valley_mist';
  scene.add(mist);

  return { update(t) { mistUniforms.uTime.value = t; } };
}
