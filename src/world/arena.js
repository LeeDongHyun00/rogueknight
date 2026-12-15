// Boss arena dressing: four iron braziers on granite pedestals at the plaza rim (live flame cards, glowing coals),
// and a few soft, slowly drifting low haze cards over the paving. Cheap: 3 draws in total.
import * as THREE from 'three';
import { prep, merge } from './geom.js';
import { PLAZA } from './config.js';

const BR_R = 0.66; // footing radius = widest part (collider)
const polyR = (r, n) => (r * (1 + Math.cos(Math.PI / n))) / 2;

export function brazierSpots() {
  return [62, -62, 118, -118].map((a) => {
    const th = (a * Math.PI) / 180, r = PLAZA.r + 0.6;
    return { x: PLAZA.x + Math.sin(th) * r, z: PLAZA.z + Math.cos(th) * r };
  });
}

export function createArena(ctx, { heightAt, mats, colliders }) {
  const { scene } = ctx;
  const spots = brazierSpots();
  const stone = [], iron = [], fire = [];
  const flames = [];
  for (const s of spots) {
    const y = heightAt(s.x, s.z);
    const add = (arr, g) => { g.translate(s.x, y, s.z); arr.push(prep(g)); };
    // octagonal stepped pedestal
    let g = new THREE.CylinderGeometry(BR_R, BR_R, 0.4, 16); g.translate(0, 0.08, 0); add(stone, g); // footing = the collider
    g = new THREE.CylinderGeometry(0.42, 0.52, 0.78, 8); g.translate(0, 0.59, 0); add(stone, g);
    g = new THREE.CylinderGeometry(0.56, 0.44, 0.16, 8); g.translate(0, 1.06, 0); add(stone, g);
    // iron bowl on three short legs
    g = new THREE.CylinderGeometry(0.58, 0.34, 0.42, 16, 1, true); // bowl stays inside the footing radius g.translate(0, 1.35, 0); add(iron, g);
    g = new THREE.TorusGeometry(0.58, 0.035, 4, 16); g.rotateX(Math.PI / 2); g.translate(0, 1.56, 0); add(iron, g);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      g = new THREE.BoxGeometry(0.07, 0.3, 0.07); g.translate(Math.cos(a) * 0.38, 1.2, Math.sin(a) * 0.38); add(iron, g);
    }
    colliders.push({ x: s.x, z: s.z, r: polyR(BR_R, 16) });
    flames.push(new THREE.Vector3(s.x, y + 2.0, s.z));
    // coals disc + three crossed flame cards (aF: x = card u 0..1, y = height 0..1, z = seed)
    const seed = flames.length * 1.37;
    const coal = new THREE.CircleGeometry(0.52, 12); coal.rotateX(-Math.PI / 2); coal.translate(s.x, y + 1.5, s.z);
    const cp = coal.attributes.position.count;
    coal.setAttribute('aF', new THREE.Float32BufferAttribute(new Array(cp).fill(0).flatMap(() => [0.5, -1, seed]), 3));
    fire.push(coal.deleteAttribute('uv').deleteAttribute('normal'));
    for (let k = 0; k < 3; k++) {
      const q = new THREE.PlaneGeometry(1.0, 1.5, 1, 1);
      const uvs = q.attributes.uv.array;
      const aF = [];
      for (let i = 0; i < q.attributes.position.count; i++) aF.push(uvs[i * 2], uvs[i * 2 + 1], seed + k * 0.31);
      q.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 3));
      q.translate(0, 0.75, 0); q.rotateY((k * Math.PI) / 3); q.translate(s.x, y + 1.48, s.z);
      fire.push(q.deleteAttribute('uv').deleteAttribute('normal'));
    }
  }
  const stoneMesh = new THREE.Mesh(merge(stone), mats.terrace);
  const ironMesh = new THREE.Mesh(merge(iron), mats.iron);
  stoneMesh.castShadow = ironMesh.castShadow = true;
  stoneMesh.receiveShadow = ironMesh.receiveShadow = true;
  stoneMesh.name = 'arena_braziers'; ironMesh.name = 'arena_iron';

  const fg = merge(fire.map((g) => (g.index ? g.toNonIndexed() : g)));
  const uTime = { value: 0 };
  const fireMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aF; varying vec3 vF; uniform float uTime;
      void main() {
        vF = aF;
        vec3 p = position;
        if (aF.y > 0.0) { // flame card: sway and stretch with height
          float h = aF.y;
          p.x += sin(uTime * 7.0 + aF.z * 5.0 + h * 3.0) * 0.08 * h;
          p.z += cos(uTime * 6.1 + aF.z * 3.0 + h * 2.0) * 0.08 * h;
          p.y += h * 0.25 * sin(uTime * 4.3 + aF.z * 7.0);
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vF; uniform float uTime;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = h1(dot(i, vec2(1.0, 57.0))), b = h1(dot(i + vec2(1.0, 0.0), vec2(1.0, 57.0)));
        float c = h1(dot(i + vec2(0.0, 1.0), vec2(1.0, 57.0))), d = h1(dot(i + vec2(1.0, 1.0), vec2(1.0, 57.0)));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      void main() {
        if (vF.y < 0.0) { gl_FragColor = vec4(vec3(2.2, 0.75, 0.18) * (0.7 + 0.3 * sin(uTime * 5.0 + vF.z)), 1.0); return; }
        vec2 uv = vF.xy;
        float n = vn(vec2(uv.x * 4.0 + vF.z * 3.0, uv.y * 3.0 - uTime * 3.2)) * 0.6 + vn(vec2(uv.x * 9.0, uv.y * 7.0 - uTime * 5.0)) * 0.4;
        float w = (1.0 - uv.y) * 0.42 + 0.04;
        float body = smoothstep(w, w * 0.35, abs(uv.x - 0.5) + (n - 0.5) * 0.22);
        body *= smoothstep(1.0, 0.25, uv.y + n * 0.35) * smoothstep(0.0, 0.08, uv.y);
        vec3 col = mix(vec3(2.4, 0.55, 0.08), vec3(3.0, 1.9, 0.7), smoothstep(0.3, 0.9, body) * (1.0 - uv.y));
        gl_FragColor = vec4(col * body, 1.0);
      }`,
  });
  const fireMesh = new THREE.Mesh(fg, fireMat);
  fireMesh.name = 'arena_fire';
  fireMesh.frustumCulled = false;

  // low haze: large soft cards hugging the paving, drifting slowly (one draw)
  const hz = [];
  const rand = ctx.rand;
  const nH = ctx.quality.tier === 'high' ? 10 : 6;
  for (let i = 0; i < nH; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * PLAZA.r * 0.9;
    const x = PLAZA.x + Math.cos(a) * r, z = PLAZA.z + Math.sin(a) * r;
    const q = new THREE.PlaneGeometry(9 + rand() * 6, 2.4, 1, 1);
    const uv = q.attributes.uv.array, sd = rand() * 10, aH = [];
    for (let k = 0; k < 4; k++) aH.push(uv[k * 2], uv[k * 2 + 1], sd);
    q.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 3));
    q.translate(0, 1.0, 0); q.rotateY(rand() * Math.PI); q.translate(x, heightAt(x, z), z);
    q.deleteAttribute('normal'); q.deleteAttribute('uv');
    hz.push(q.toNonIndexed());
  }
  const hzGeo = merge(hz);
  const hazeMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aH; varying vec3 vH; varying float vD;
      void main() { vH = aH; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vH; varying float vD; uniform float uTime;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = h1(dot(i, vec2(1.0, 57.0))), b = h1(dot(i + vec2(1.0, 0.0), vec2(1.0, 57.0)));
        float c = h1(dot(i + vec2(0.0, 1.0), vec2(1.0, 57.0))), d = h1(dot(i + vec2(1.0, 1.0), vec2(1.0, 57.0)));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      void main() {
        vec2 uv = vH.xy;
        float n = vn(vec2(uv.x * 5.0 + uTime * 0.12 + vH.z, uv.y * 2.0 + vH.z)) * 0.65 + vn(vec2(uv.x * 11.0 - uTime * 0.2, uv.y * 4.0)) * 0.35;
        float a = smoothstep(0.0, 0.25, uv.x) * smoothstep(1.0, 0.75, uv.x) * smoothstep(1.0, 0.1, uv.y) * smoothstep(0.0, 0.08, uv.y);
        a *= smoothstep(0.3, 0.75, n) * 0.22 * smoothstep(1.5, 5.0, vD);
        gl_FragColor = vec4(vec3(0.55, 0.42, 0.34), a);
      }`,
  });
  const hazeMesh = new THREE.Mesh(hzGeo, hazeMat);
  hazeMesh.name = 'arena_haze';
  hazeMesh.renderOrder = 2;
  scene.add(stoneMesh, ironMesh, fireMesh, hazeMesh);
  return { flames, update(t) { uTime.value = t; } };
}
