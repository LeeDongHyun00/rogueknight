// Boss VFX: ground telegraph decals, shock rings, Nova wall, feather-blade projectiles,
// volley lanes, ember particles, halo/chest corona glows and the black-sun beam.
// Every effect is a pooled mesh that is hidden (no draw call) when idle. Peak ≈ 12 calls.
import * as THREE from 'three';

const TAIL = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function addMat(uniforms, vs, fs, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: vs, fragmentShader: fs,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: opts.side ?? THREE.DoubleSide, toneMapped: true, ...opts.extra,
  });
}

const UV_VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// shape: 0 circle, 1 arc (uArc half-angle, uInner inner radius fraction), 2 radiating rings
const DECAL_FS = /* glsl */`
  uniform vec3 uColor; uniform float uProg, uTime, uAlpha, uShape, uArc, uInner;
  varying vec2 vUv;
  void main(){
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.x, -p.y);
    float a = 0.0;
    if (uShape < 0.5) {
      float outline = smoothstep(0.93, 0.975, r) * (1.0 - smoothstep(0.985, 1.0, r));
      float fill = step(r, uProg) * (0.16 + 0.12 * smoothstep(0.0, 1.0, r));
      float front = smoothstep(uProg - 0.06, uProg, r) * step(r, uProg) * 0.9;
      float rings = pow(0.5 + 0.5 * sin(r * 30.0 - uTime * 7.0), 10.0) * 0.12 * step(r, uProg + 0.02);
      a = outline * 1.1 + fill + front + rings + 0.05;
    } else if (uShape < 1.5) {
      if (abs(ang) > uArc || r < uInner) discard;
      float rr = (r - uInner) / (1.0 - uInner);
      float side = 1.0 - smoothstep(0.0, 0.035, (uArc - abs(ang)) * r);
      float outline = max(smoothstep(0.93, 0.975, r) * (1.0 - smoothstep(0.985, 1.0, r)), side);
      outline = max(outline, 1.0 - smoothstep(0.0, 0.04, rr));
      float sweep = (ang / uArc) * 0.5 + 0.5;
      float fill = step(sweep, uProg) * 0.18;
      float front = smoothstep(uProg - 0.05, uProg, sweep) * step(sweep, uProg) * 0.8;
      a = outline * 1.1 + fill + front + 0.05;
    } else {
      float wave = fract(r * 1.2 - uTime * 1.6);
      float rings = smoothstep(0.0, 0.05, wave) * (1.0 - smoothstep(0.05, 0.16, wave));
      float core = (1.0 - smoothstep(0.0, 0.35, r)) * 0.4;
      a = rings * (0.25 + 0.75 * uProg) * (1.0 - r * 0.6) + core * uProg;
    }
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${TAIL}
  }
`;

const SHOCK_FS = /* glsl */`
  uniform vec3 uColor; uniform float uR, uW, uScale, uAlpha;
  varying vec2 vUv;
  void main(){
    float rn = length((vUv - 0.5) * 2.0);
    if (rn > 1.0) discard;
    float r = rn * uScale;
    float b = exp(-pow((r - uR) / uW, 2.0));
    float inner = exp(-pow((r - uR * 0.85) / (uW * 1.8), 2.0)) * 0.18 * (1.0 - smoothstep(0.8, 1.0, rn));
    gl_FragColor = vec4(uColor * (b + inner) * uAlpha, 1.0);
    ${TAIL}
  }
`;

const WALL_FS = /* glsl */`
  uniform vec3 uColor; uniform float uAlpha, uTime;
  varying vec2 vUv;
  void main(){
    float h = vUv.y;
    float a = pow(1.0 - h, 1.6) * (0.7 + 0.3 * sin(vUv.x * 160.0 + uTime * 9.0));
    a += (1.0 - smoothstep(0.0, 0.08, h)) * 0.8;
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${TAIL}
  }
`;

const LANE_FS = /* glsl */`
  uniform vec3 uColor; uniform float uProg, uTime, uAlpha;
  varying vec2 vUv;
  void main(){
    float s = 1.0 - vUv.y;
    float x = abs(vUv.x - 0.5) * 2.0;
    float edge = smoothstep(0.75, 0.95, x) * (1.0 - smoothstep(0.95, 1.0, x));
    float core = (1.0 - smoothstep(0.0, 0.5, x)) * 0.25;
    float fill = step(s, uProg);
    float dash = step(0.5, fract(s * 14.0 - uTime * 3.0)) * 0.4;
    float a = (edge * 0.9 + core * (0.4 + dash)) * mix(0.35, 1.0, fill) * (1.0 - smoothstep(0.8, 1.0, s));
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${TAIL}
  }
`;

const INST_VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }
`;

const TRAIL_FS = /* glsl */`
  uniform vec3 uColor;
  varying vec2 vUv;
  void main(){
    float x = abs(vUv.x - 0.5) * 2.0;
    float t = vUv.y;                       // 1 at the blade, 0 at the tail end
    float a = pow(t, 2.2) * (1.0 - x * x);
    vec3 c = mix(uColor, vec3(1.0, 0.95, 0.8), pow(t, 6.0));
    gl_FragColor = vec4(c * a * 1.6, 1.0);
    ${TAIL}
  }
`;

const CORONA_FS = /* glsl */`
  uniform vec3 uColor; uniform float uInt, uTime, uRc, uRays;
  varying vec2 vUv;
  void main(){
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r < uRc * 0.985) discard;
    float ang = atan(p.y, p.x);
    float d = max(r - uRc, 0.0);
    float rim = exp(-d * 70.0);
    float halo = exp(-d * 9.0) * 0.07;   // keep the soft fill tiny so bloom can't flood the black void
    float rays = pow(0.5 + 0.5 * cos(ang * uRays + sin(uTime * 0.7) * 0.6), 14.0) * exp(-d * 5.0) * 0.42 * smoothstep(0.0, 0.08, d);
    rays += pow(0.5 + 0.5 * cos(ang * uRays * 0.5 + 1.3 - uTime * 0.3), 30.0) * exp(-d * 3.0) * 0.35;
    float a = (rim * 0.9 + halo + rays) * (1.0 - smoothstep(0.8, 1.0, r)) * uInt;
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.92, 0.75), rim * 0.6) * a, 1.0);
    ${TAIL}
  }
`;

const BEAM_FS = /* glsl */`
  uniform vec3 uColor; uniform float uAlpha, uTime;
  varying vec2 vUv;
  void main(){
    float h = vUv.y;
    float edge = abs(fract(vUv.x * 2.0) - 0.5) * 2.0;     // fake fresnel around the cylinder
    float a = (0.15 + 0.85 * pow(1.0 - edge, 4.0)) * pow(1.0 - h, 0.8) * smoothstep(0.0, 0.03, h);
    a *= 0.75 + 0.25 * sin(h * 60.0 - uTime * 14.0);
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${TAIL}
  }
`;

const EMBER_VS = /* glsl */`
  attribute float aLife; attribute float aSize;
  varying float vLife;
  uniform float uScale;
  void main(){
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.5, -mv.z) * smoothstep(0.0, 0.15, aLife);
    gl_Position = projectionMatrix * mv;
  }
`;
const EMBER_FS = /* glsl */`
  varying float vLife;
  void main(){
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q);
    if (d > 0.5) discard;
    float a = pow(1.0 - d * 2.0, 1.8);
    vec3 c = mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.82, 0.4), smoothstep(0.1, 0.7, vLife));
    c = mix(c, vec3(1.0, 0.97, 0.85), smoothstep(0.8, 1.0, vLife) * 0.6);
    gl_FragColor = vec4(c * a * 2.2, 1.0);
    ${TAIL}
  }
`;

const GOLD = new THREE.Color(1.0, 0.5, 0.12);
const RED = new THREE.Color(1.0, 0.22, 0.08);

export function createBossVfx(ctx, { heightAt }) {
  const scene = ctx.scene;
  const tier = ctx.quality?.tier || 'high';
  const group = new THREE.Group();
  group.name = 'BossVFX';
  scene.add(group);
  const ground = (x, z) => (heightAt ? heightAt(x, z) : 0);
  const time = { value: 0 };

  // ---------------- decals ----------------
  const decalGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const decals = [];
  for (let i = 0; i < 3; i++) {
    const u = { uColor: { value: GOLD.clone() }, uProg: { value: 0 }, uTime: time, uAlpha: { value: 1 }, uShape: { value: 0 }, uArc: { value: 1 }, uInner: { value: 0 } };
    const m = new THREE.Mesh(decalGeo, addMat(u, UV_VS, DECAL_FS, { extra: { polygonOffset: true, polygonOffsetFactor: -2 } }));
    m.visible = false; m.renderOrder = 2; m.frustumCulled = false;
    m.userData = { u, life: 0, fade: 0 };
    group.add(m); decals.push(m);
  }
  function decal({ shape = 0, x, z, yaw = 0, radius, arc = Math.PI / 2, inner = 0, color = GOLD }) {
    const m = decals.find((d) => !d.visible) || decals[0];
    const u = m.userData.u;
    u.uShape.value = shape; u.uArc.value = arc; u.uInner.value = inner; u.uProg.value = 0; u.uAlpha.value = 1;
    u.uColor.value.copy(color);
    m.position.set(x, ground(x, z) + 0.05, z); m.rotation.set(0, yaw, 0); m.scale.set(radius, 1, radius);
    m.visible = true; m.userData.fade = 0;
    return {
      mesh: m,
      set(prog, x2, z2, yaw2) { u.uProg.value = prog; if (x2 !== undefined) { m.position.set(x2, ground(x2, z2) + 0.05, z2); m.rotation.y = yaw2; } },
      release(fade = 0.25) { m.userData.fade = fade; m.userData.fadeT = fade; },
    };
  }

  // ---------------- shock rings (flat) ----------------
  const shocks = [];
  for (let i = 0; i < 3; i++) {
    const u = { uColor: { value: GOLD.clone() }, uR: { value: 1 }, uW: { value: 0.5 }, uScale: { value: 1 }, uAlpha: { value: 1 } };
    const m = new THREE.Mesh(decalGeo, addMat(u, UV_VS, SHOCK_FS));
    m.visible = false; m.frustumCulled = false; m.renderOrder = 3;
    m.userData = { u, t: 0, dur: 1, r0: 0, r1: 1, w: 0.5 };
    group.add(m); shocks.push(m);
  }
  function shock(x, z, { r0 = 0.5, r1 = 8, dur = 0.6, w = 0.6, color = GOLD } = {}) {
    const m = shocks.find((s) => !s.visible) || shocks[0];
    Object.assign(m.userData, { t: 0, dur, r0, r1, w });
    m.userData.u.uColor.value.copy(color);
    m.position.set(x, ground(x, z) + 0.08, z);
    m.visible = true;
  }

  // ---------------- Nova wall ----------------
  const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
  const wallU = { uColor: { value: new THREE.Color(1.0, 0.45, 0.14) }, uAlpha: { value: 1 }, uTime: time };
  const wall = new THREE.Mesh(wallGeo, addMat(wallU, UV_VS, WALL_FS));
  wall.visible = false; wall.frustumCulled = false; wall.renderOrder = 4;
  group.add(wall);

  // ---------------- volley lanes ----------------
  const laneGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  const laneU = { uColor: { value: GOLD.clone() }, uProg: { value: 0 }, uTime: time, uAlpha: { value: 1 } };
  const laneMat = addMat(laneU, INST_VS, LANE_FS);
  const lanes = new THREE.InstancedMesh(laneGeo, laneMat, 16);
  lanes.count = 0; lanes.visible = false; lanes.frustumCulled = false; lanes.renderOrder = 2;
  group.add(lanes);

  // ---------------- feather blades ----------------
  const MAXP = 16;
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.55); bladeShape.quadraticCurveTo(0.2, -0.1, 0.05, 0.9); bladeShape.lineTo(0, 1.0);
  bladeShape.lineTo(-0.05, 0.9); bladeShape.quadraticCurveTo(-0.2, -0.1, 0, -0.55);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 4 });
  bladeGeo.translate(0, 0, -0.025).rotateX(Math.PI / 2).scale(1.4, 1.4, 1.4); // length along +Z
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe8b85a, metalness: 1, roughness: 0.25, emissive: 0xffa040, emissiveIntensity: 1.6 });
  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, MAXP);
  blades.count = 0; blades.frustumCulled = false; blades.visible = false;
  group.add(blades);
  // crossed trail quads, along -Z behind the blade (uv.y = 1 at blade)
  const tg = new THREE.BufferGeometry();
  {
    const L = 4.2, W = 0.45, pos = [], uv = [], idx = [];
    const quad = (ax, ay) => {
      const b = pos.length / 3;
      pos.push(-ax, -ay, 0.6, ax, ay, 0.6, ax, ay, -L, -ax, -ay, -L);
      uv.push(0, 1, 1, 1, 1, 0, 0, 0);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    quad(W, 0); quad(0, W);
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    tg.setIndex(idx);
  }
  const trails = new THREE.InstancedMesh(tg, addMat({ uColor: { value: GOLD.clone() } }, INST_VS, TRAIL_FS), MAXP);
  trails.count = 0; trails.frustumCulled = false; trails.visible = false; trails.renderOrder = 5;
  group.add(trails);
  const projs = [];

  // ---------------- embers ----------------
  const NE = tier === 'low' ? 260 : tier === 'med' ? 420 : 700;
  const ePos = new Float32Array(NE * 3), eLife = new Float32Array(NE), eSize = new Float32Array(NE);
  const eVel = new Float32Array(NE * 3), eDecay = new Float32Array(NE);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('aLife', new THREE.BufferAttribute(eLife, 1).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('aSize', new THREE.BufferAttribute(eSize, 1));
  const eU = { uScale: { value: 300 } };
  const embers = new THREE.Points(eGeo, addMat(eU, EMBER_VS, EMBER_FS));
  embers.frustumCulled = false; embers.renderOrder = 6;
  group.add(embers);
  let eCursor = 0, eAlive = 0;
  // deterministic local RNG
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function emit(p, count, { speed = 4, up = 3, spread = 0.6, life = 1.6, size = 0.35, ring = 0 } = {}) {
    const n = Math.max(1, Math.round(count * (tier === 'low' ? 0.4 : tier === 'med' ? 0.65 : 1)));
    for (let k = 0; k < n; k++) {
      const i = eCursor; eCursor = (eCursor + 1) % NE;
      const a = rnd() * Math.PI * 2, rr = ring ? ring : rnd() * spread;
      ePos[i * 3] = p.x + Math.cos(a) * rr; ePos[i * 3 + 1] = p.y + (rnd() - 0.5) * spread; ePos[i * 3 + 2] = p.z + Math.sin(a) * rr;
      const s = speed * (0.4 + rnd() * 0.8);
      eVel[i * 3] = Math.cos(a) * s; eVel[i * 3 + 1] = up * (0.5 + rnd()); eVel[i * 3 + 2] = Math.sin(a) * s;
      eLife[i] = 1; eDecay[i] = 1 / (life * (0.6 + rnd() * 0.8)); eSize[i] = size * (0.5 + rnd());
    }
    eGeo.attributes.aSize.needsUpdate = true;
  }

  // ---------------- corona glows (parented to bones by the boss) ----------------
  function corona(size, rc, rays, color) {
    const u = { uColor: { value: color.clone() }, uInt: { value: 1 }, uTime: time, uRc: { value: rc / (size / 2) }, uRays: { value: rays } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), addMat(u, UV_VS, CORONA_FS));
    m.frustumCulled = false; m.renderOrder = 1; m.userData.u = u;
    return m;
  }
  const haloGlow = corona(7.5, 1.13, 16, new THREE.Color(1.0, 0.62, 0.2));
  const chestGlow = corona(3.2, 0.53, 8, new THREE.Color(1.0, 0.2, 0.06));

  // ---------------- beam ----------------
  const beamU = { uColor: { value: new THREE.Color(1.0, 0.55, 0.2) }, uAlpha: { value: 0 }, uTime: time };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), addMat(beamU, UV_VS, BEAM_FS));
  beam.visible = false; beam.frustumCulled = false; beam.renderOrder = 4;
  group.add(beam);

  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpS = new THREE.Vector3(1, 1, 1), tmpP = new THREE.Vector3(), tmpS2 = new THREE.Vector3(), AXZ = new THREE.Vector3(0, 0, 1);

  function launch(origin, dir, { speed = 17, dmg = 12, targetY = 1.0, delay = 0 }) {
    if (projs.length >= MAXP) projs.shift();
    projs.push({ p: origin.clone(), d: dir.clone().setY(0).normalize(), speed, dmg, y0: origin.y, ty: targetY, s: 0, hit: false, delay, spin: rnd() * 6 });
  }

  function update(dt, t) {
    time.value = t;
    // decals
    for (const m of decals) {
      if (!m.visible) continue;
      const ud = m.userData;
      if (ud.fade > 0) {
        ud.fade -= dt;
        ud.u.uAlpha.value = Math.max(0, ud.fade / ud.fadeT);
        if (ud.fade <= 0) m.visible = false;
      }
    }
    // shocks
    for (const m of shocks) {
      if (!m.visible) continue;
      const ud = m.userData; ud.t += dt;
      const k = Math.min(1, ud.t / ud.dur);
      const e = 1 - Math.pow(1 - k, 2.2);
      const R = ud.r0 + (ud.r1 - ud.r0) * e;
      const sc = R + ud.w * 3;
      m.scale.set(sc, 1, sc);
      ud.u.uR.value = R; ud.u.uW.value = ud.w * (1 + k); ud.u.uScale.value = sc; ud.u.uAlpha.value = 1.4 * (1 - k);
      if (k >= 1) m.visible = false;
    }
    // projectiles
    let n = 0;
    for (let i = projs.length - 1; i >= 0; i--) {
      const q = projs[i];
      if (q.delay > 0) { q.delay -= dt; continue; }
      const step = q.speed * dt;
      q.s += step;
      q.p.addScaledVector(q.d, step);
      const k = Math.min(1, q.s / 9);
      q.p.y = q.y0 + (q.ty - q.y0) * (1 - Math.pow(1 - k, 2));
      if (q.s > 36 || q.dead) { projs.splice(i, 1); continue; }
      if (rnd() < 0.5) emit(q.p, 1, { speed: 0.6, up: 0.6, spread: 0.2, life: 0.6, size: 0.25 });
    }
    for (const q of projs) {
      if (q.delay > 0) continue;
      q.spin += dt * 9;
      tmpE.set(-0.0, Math.atan2(q.d.x, q.d.z), 0);
      tmpQ.setFromEuler(tmpE);
      tmpQ.multiply(tmpQ2.setFromAxisAngle(AXZ, q.spin));
      tmpM.compose(q.p, tmpQ, tmpS);
      blades.setMatrixAt(n, tmpM); trails.setMatrixAt(n, tmpM);
      n++;
    }
    blades.count = trails.count = n;
    blades.visible = trails.visible = n > 0;
    if (n) { blades.instanceMatrix.needsUpdate = true; trails.instanceMatrix.needsUpdate = true; }
    // embers
    eAlive = 0;
    for (let i = 0; i < NE; i++) {
      if (eLife[i] <= 0) continue;
      eLife[i] -= dt * eDecay[i];
      if (eLife[i] <= 0) { eLife[i] = 0; continue; }
      eAlive++;
      const j = i * 3;
      eVel[j] *= 1 - dt * 1.4; eVel[j + 2] *= 1 - dt * 1.4; eVel[j + 1] += dt * (1.2 - eVel[j + 1] * 0.8);
      eVel[j] += Math.sin(t * 1.7 + i) * dt * 0.8;
      ePos[j] += eVel[j] * dt; ePos[j + 1] += eVel[j + 1] * dt; ePos[j + 2] += eVel[j + 2] * dt;
    }
    embers.visible = eAlive > 0;
    if (eAlive) { eGeo.attributes.position.needsUpdate = true; eGeo.attributes.aLife.needsUpdate = true; }
    eU.uScale.value = (ctx.renderer?.domElement?.height || 720) * 0.5;
  }

  function setLanes(list, prog, alpha = 1) {
    // list: [{x, z, yaw, len, width}]
    lanes.count = list.length; lanes.visible = list.length > 0;
    list.forEach((l, i) => {
      tmpE.set(0, l.yaw, 0); tmpQ.setFromEuler(tmpE);
      tmpP.set(l.x, ground(l.x, l.z) + 0.06, l.z);
      tmpM.compose(tmpP, tmpQ, tmpS2.set(l.width, 1, l.len));
      lanes.setMatrixAt(i, tmpM);
    });
    lanes.instanceMatrix.needsUpdate = true;
    laneU.uProg.value = prog; laneU.uAlpha.value = alpha;
  }

  function setWall(x, z, R, h, alpha) {
    wall.visible = alpha > 0.001;
    wall.position.set(x, ground(x, z) - 0.05, z);
    wall.scale.set(R, h, R);
    wallU.uAlpha.value = alpha;
  }

  function setBeam(pos, alpha, radius = 1.3) {
    beam.visible = alpha > 0.001;
    beam.position.copy(pos);
    beam.scale.set(radius, 90, radius);
    beamU.uAlpha.value = alpha;
  }

  function clear() {
    decals.forEach((d) => (d.visible = false));
    shocks.forEach((s) => (s.visible = false));
    projs.length = 0; blades.count = trails.count = 0; blades.visible = trails.visible = false;
    lanes.count = 0; lanes.visible = false;
    wall.visible = false; beam.visible = false;
    eLife.fill(0); embers.visible = false;
  }

  function drawCalls() {
    let c = 0;
    group.traverseVisible((o) => { if (o.isMesh || o.isPoints) c++; });
    return c;
  }

  return { group, decal, shock, emit, launch, projs, setLanes, setWall, setBeam, haloGlow, chestGlow, update, clear, drawCalls, time };
}
