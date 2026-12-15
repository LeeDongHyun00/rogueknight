// 그림자 무사 (shadow wraith): one merged procedural mesh drawn as a single InstancedMesh.
// A tall, gaunt floating shade: a deep forward-hooded cowl over a black void, long thin arms in
// trailing tattered sleeves, a shoulder mantle, and a robe that thins into smoking crimson-black
// tatters. Parts are posed in the vertex shader from per-instance pose attributes (arm swings,
// upper-body bend, twist), and the fragment shader does the smoke texture, ember eyes, the red-hot
// wind-up glow, the rim hit flash and the burning dissolve into ash.
//
// Three looks per archetype (aSt.w): 0 void cowl with a single ember slit eye, 1 gaunt bone mask
// with twin ember eyes and red tear streaks, 2 a torn black 갓 (gat, the reaper's horsehair hat)
// over the cowl with bead strings. Archetype (aMisc.y): 0 hwando blade, 1 long glaive (lunger),
// 2 bow (archer).
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FOG_FACTOR, NOISE_GLSL } from './util.js';

// rest-frame landmarks shared by the geometry, the vertex shader and the enemy attack trail
export const WRAITH = {
  RS: [-0.25, 1.56, 0.0], LS: [0.25, 1.56, 0.0], RH: [-0.26, 0.7, 0.05], ARM: 0.86, BEND_Y: 0.8,
};

// part ids: 0 robe/cowl, 1 right arm, 2 left arm (+claws), 3 single eye, 4 blade, 5 cloth (tatters,
// mantle), 6 bow, 7 bone mask, 9 face void, 10 twin eyes, 11 gat, 12 right sleeve, 13 left sleeve
export function buildWraithGeometry(THREE) {
  const tag = (geo, part) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g.attributes.uv) g.deleteAttribute('uv');
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));
    return g;
  };
  const edit = (geo, fn) => {
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return geo;
  };
  const parts = [];
  const [RSx, RSy] = WRAITH.RS, [LSx] = WRAITH.LS, [RHx, RHy, RHz] = WRAITH.RH;

  // robe: tall and narrow-waisted, broad hunched shoulders, open smoking hem
  const prof = [[0.34, -0.02], [0.33, 0.08], [0.31, 0.2], [0.27, 0.42], [0.22, 0.62], [0.19, 0.8], [0.17, 1.0], [0.2, 1.24], [0.24, 1.44], [0.26, 1.55], [0.21, 1.65], [0.12, 1.73], [0.08, 1.76]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const SEG = 22;
  const robe = new THREE.LatheGeometry(prof, SEG);
  robe.scale(1.0, 1, 0.76);
  const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  edit(robe, (v) => {
    const ang = Math.atan2(v.z, v.x), si = ((Math.round(((ang + Math.PI) / (Math.PI * 2)) * SEG) % SEG) + SEG) % SEG;
    // vertical cloth folds, deeper toward the hem
    const fold = Math.sin(ang * 7 + v.y * 2.5) * 0.016 * (0.4 + Math.max(0, 1.3 - v.y));
    const r = Math.hypot(v.x, v.z) || 1; v.x += (v.x / r) * fold; v.z += (v.z / r) * fold;
    // torn, jagged hem: each panel hangs to its own length
    if (v.y < 0.25) { const k = (0.25 - v.y) / 0.27; v.y -= hash(si) * 0.34 * k; v.x *= 1 + 0.12 * k * hash(si + 7); v.z *= 1 + 0.12 * k * hash(si + 7); }
    if (v.y > 1.3) v.z += (v.y - 1.3) * 0.22;   // hunched: the shoulders roll forward
  });
  parts.push(tag(robe, 0));

  // deep cowl: a hood shell open to the front over a black void, its crown drooping FORWARD over
  // the face (no upward points), its back draping down onto the shoulders
  const cowl = new THREE.SphereGeometry(0.2, 20, 14, 0, Math.PI * 2, 0.78, Math.PI - 0.78);
  cowl.rotateX(Math.PI / 2);
  cowl.scale(1.0, 1.12, 1.22);
  cowl.translate(0, 1.88, -0.03);
  edit(cowl, (v) => {
    if (v.y > 1.88) v.z += (v.y - 1.88) * 0.95;            // crown leans forward into a soft peak
    if (v.z < -0.02 && v.y < 1.86) v.y -= (1.86 - v.y) * 0.55; // back drape
    if (v.y < 1.78) { const k = (1.78 - v.y); v.x *= 1 + k * 0.9; } // flares into the mantle
    const a = Math.atan2(v.x, v.z - 0.0); v.x *= 1 + Math.sin(a * 6 + v.y * 9) * 0.035; // hood folds
  });
  parts.push(tag(cowl, 0));
  // shoulder mantle (tattered by the cloth shader)
  const mantle = new THREE.ConeGeometry(0.3, 0.4, 20, 4, true);
  edit(mantle, (v) => { const a = Math.atan2(v.z, v.x); if (v.y < 0.05) v.y -= hash(Math.round((a + Math.PI) * 3.2)) * 0.14; const f = 1 + Math.sin(a * 9) * 0.04; v.x *= f; v.z *= f; });
  mantle.scale(1.0, 1, 0.82); mantle.translate(0, 1.53, -0.02);
  edit(mantle, (v) => { if (v.z < 0) v.y -= (1.72 - v.y) * 0.35; }); // longer at the back
  parts.push(tag(mantle, 5));
  // face void inside the cowl
  const voidD = new THREE.CircleGeometry(0.16, 12); voidD.scale(0.95, 1.15, 1); voidD.translate(0, 1.86, 0.075);
  parts.push(tag(voidD, 9));
  // single ember slit eye (looks 0, 2)
  const eye = new THREE.SphereGeometry(0.03, 8, 6); eye.scale(2.1, 0.5, 0.5); eye.translate(0.0, 1.87, 0.1);
  parts.push(tag(eye, 3));
  // gaunt bone mask (look 1): long, hollow-cheeked, with twin eyes in deep sockets
  const mask = new THREE.SphereGeometry(0.12, 12, 10, 0, Math.PI);
  mask.scale(0.92, 1.45, 0.55);
  edit(mask, (v) => {
    const ax = Math.abs(v.x);
    if (ax > 0.045 && v.y < 0.0 && v.y > -0.12) v.z -= 0.022 * (1 - Math.abs(v.y + 0.06) / 0.06); // hollow cheeks
    if (v.y < -0.12) { v.x *= 0.8; }                                                                // narrow jaw
  });
  mask.translate(0, 1.85, 0.085);
  parts.push(tag(mask, 7));
  for (const s of [-1, 1]) {
    const te = new THREE.SphereGeometry(0.019, 7, 5); te.scale(1.5, 0.75, 0.5); te.translate(s * 0.046, 1.89, 0.142);
    parts.push(tag(te, 10));
  }
  // gat (look 2): wide brim + tall crown, tilted forward, with bead strings to the chest
  const gat = [];
  const brim = new THREE.RingGeometry(0.07, 0.36, 20, 2); brim.rotateX(-Math.PI / 2); brim.translate(0, 2.0, 0.02);
  gat.push(brim);
  const crown = new THREE.CylinderGeometry(0.105, 0.12, 0.18, 12, 1, false); crown.translate(0, 2.09, 0.02);
  gat.push(crown);
  for (const s of [-1, 1]) {
    const a = new THREE.Vector3(s * 0.15, 1.99, 0.08), b = new THREE.Vector3(s * 0.05, 1.6, 0.17);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(a, b).normalize());
    const g0 = new THREE.CylinderGeometry(0.008, 0.008, a.distanceTo(b), 4, 1, true); g0.applyQuaternion(q);
    const mid = a.clone().add(b).multiplyScalar(0.5); g0.translate(mid.x, mid.y, mid.z);
    gat.push(g0);
  }
  for (const g of gat) { g.translate(0, -2.0, 0); g.rotateX(0.14); g.translate(0, 2.0, 0); parts.push(tag(g, 11)); }

  // arms: long and thin, pivot at the shoulders, hanging down to the hands at ~0.7 m
  for (const [side, part, sleevePart] of [[-1, 1, 12], [1, 2, 13]]) {
    const x = side < 0 ? RSx : LSx;
    const arm = new THREE.CylinderGeometry(0.05, 0.028, WRAITH.ARM, 8, 4, true);
    arm.translate(x, RSy - WRAITH.ARM / 2, 0.0);
    parts.push(tag(arm, part));
    // long trailing sleeve, frayed (cloth shading)
    // bell sleeve: narrow at the shoulder, flaring to a wide frayed cuff that trails behind
    const sleeve = new THREE.CylinderGeometry(0.065, 0.14, 0.66, 14, 6, true);
    edit(sleeve, (v) => {
      const d = 0.33 - v.y, a = Math.atan2(v.z, v.x);
      v.z -= d * d * 0.35; v.x += Math.sign(x) * d * 0.04;
      if (v.y < -0.3) v.y -= hash(Math.round((a + Math.PI) * 2.2) + (x > 0 ? 9 : 0)) * 0.16;   // torn cuff
      const f = 1 + Math.sin(a * 5 + v.y * 6) * 0.08 * d; v.x = (v.x - Math.sign(x) * d * 0.04) * f + Math.sign(x) * d * 0.04; v.z *= f;
    });
    sleeve.translate(x * 1.02, RSy - 0.31, -0.01);
    parts.push(tag(sleeve, sleevePart));
  }
  // right hand (sword grip)
  const hand = new THREE.SphereGeometry(0.045, 6, 4); hand.translate(RHx, RHy, RHz);
  parts.push(tag(hand, 1));
  // left hand: four long claws
  for (let k = 0; k < 4; k++) {
    const c = new THREE.ConeGeometry(0.013, 0.2, 4); c.rotateX(Math.PI); // tip down
    c.translate(0, -0.1, 0); c.rotateZ((k - 1.5) * 0.16); c.rotateX(-0.35);
    c.translate(LSx + (k - 1.5) * 0.018, RHy + 0.02, 0.05);
    parts.push(tag(c, 2));
  }
  // weapons: real blade meshes with a bevelled edge (extruded profiles), hanging from the hand
  // (wrist pose rotates them). 4 = curved hwando (blade wraiths), 14 = long glaive (lungers)
  const bladeShape = (len, w, curve) => {
    // profile in (x = toward the edge/front, y = down the blade); spine at x = 0
    const sh = new THREE.Shape();
    const N = 10;
    sh.moveTo(0, 0);
    for (let i = 1; i <= N; i++) { const t = i / N; sh.lineTo(-curve * t * t, -len * t); }            // spine
    for (let i = N; i >= 0; i--) {                                                                   // edge back up
      const t = i / N, ww = w * (t > 0.82 ? (1 - t) / 0.18 : 1) * (0.85 + 0.15 * (1 - t));
      sh.lineTo(-curve * t * t + ww, -len * t + (t > 0.82 ? (t - 0.82) * w * 1.2 : 0));
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.009, bevelSegments: 1, curveSegments: 4 });
    g.translate(0, 0, -0.003);
    g.rotateY(-Math.PI / 2);   // thickness along X, the edge faces forward (+Z)
    return g;
  };
  // the hwando hangs with its flat turned three-quarters to the front so the curve reads
  const hw = bladeShape(0.95, 0.072, 0.1); hw.rotateY(-0.95); hw.translate(RHx, RHy - 0.1, RHz);
  parts.push(tag(hw, 4));
  const grip = new THREE.CylinderGeometry(0.016, 0.016, 0.2, 6); grip.translate(RHx, RHy, RHz);
  parts.push(tag(grip, 4));
  const guardM = new THREE.CylinderGeometry(0.05, 0.05, 0.016, 10); guardM.scale(1, 1, 1.3); guardM.translate(RHx, RHy - 0.1, RHz + 0.01);
  parts.push(tag(guardM, 4));
  const shaft = new THREE.CylinderGeometry(0.017, 0.017, 1.55, 6); shaft.translate(RHx, RHy - 0.45, RHz);
  parts.push(tag(shaft, 14));
  const gHead = bladeShape(0.55, 0.075, 0.12); gHead.translate(RHx, RHy - 1.2, RHz);
  parts.push(tag(gHead, 14));
  const gCollar = new THREE.CylinderGeometry(0.03, 0.022, 0.07, 8); gCollar.translate(RHx, RHy - 1.2, RHz);
  parts.push(tag(gCollar, 14));

  // tatters: long strips from the waist and hem, longer at the back, thinning into smoke
  const strips = [
    [-0.2, -0.17, 0.16, 1.15, 0.3], [-0.05, -0.21, 0.18, 1.3, 0.05], [0.12, -0.2, 0.15, 1.22, -0.15], [0.24, -0.14, 0.12, 1.05, -0.5],
    [-0.27, -0.03, 0.1, 0.95, 1.4], [0.27, -0.03, 0.1, 0.9, -1.4], [-0.1, 0.17, 0.12, 0.85, 0.15], [0.08, 0.18, 0.1, 0.78, -0.1], [0.0, 0.19, 0.08, 0.95, 0.0],
  ];
  for (const [x, z, w, h, ry] of strips) {
    const p = new THREE.PlaneGeometry(w, h, 1, 8);
    p.translate(0, -h / 2, 0); p.rotateY(ry); p.rotateX(z < 0 ? 0.1 : -0.08);
    p.translate(x, 1.08, z);
    parts.push(tag(p, 5));
  }
  // bow for archers (left hand), lying along Z in the rest frame -> vertical when aimed forward
  const bow = new THREE.TorusGeometry(0.55, 0.017, 4, 16, 1.9);
  bow.rotateZ(Math.PI - 0.95); bow.translate(0.55, 0, 0);
  bow.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  bow.translate(LSx + 0.01, RHy - 0.02, 0.04);
  parts.push(tag(bow, 6));

  for (const g of parts) if (!g.attributes.normal) g.computeVertexNormals();
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}

// GLSL pose helpers shared with the enemy attack trail
export const WRAITH_POSE_GLSL = /* glsl */ `
  vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
  vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
  // upper-body bend (around the waist) + a little whole-body lean (around the hem)
  vec3 wraithBend(vec3 p, float lean, float w) {
    const vec3 PV = vec3(0.0, ${WRAITH.BEND_Y.toFixed(2)}, 0.0);
    p = rotX(p - PV, lean * 0.85 * w) + PV;
    return rotX(p, lean * 0.3);
  }
`;

export function createWraithMaterial(THREE) {
  const f = (a) => a.map((v) => v.toFixed(3)).join(', ');
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.3, 0.6, -0.7).normalize() },
    }]),
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aPart;
      attribute vec4 aPose;   // rightArm, rightWrist, leftArm, lean
      attribute vec4 aSt;     // dissolve, flash, glint, right-arm roll (diagonal swing plane)
      attribute vec4 aMisc;   // seed, archetype + 3 * look, twist, speed (local forward, for trailing cloth)
      uniform float uTime;
      varying vec3 vN; varying vec3 vRest; varying vec3 vWorld; varying float vPart; varying vec4 vSt; varying vec4 vMisc;
      #include <fog_pars_vertex>
      ${WRAITH_POSE_GLSL}
      void main() {
        vec3 p = position; vec3 n = normal; float part = aPart;
        vRest = position;
        float look = floor(aMisc.y / 3.0 + 0.01), arch = aMisc.y - look * 3.0;
        bool isBlade = (part > 3.5 && part < 4.5) || (part > 13.5);
        bool isBow = part > 5.5 && part < 6.5;
        bool hide = (part > 3.5 && part < 4.5 && arch > 0.5) || (part > 13.5 && abs(arch - 1.0) > 0.5) || (isBow && arch < 1.5)
          || (part > 6.5 && part < 7.5 && abs(look - 1.0) > 0.5)      // mask
          || (part > 9.5 && part < 10.5 && abs(look - 1.0) > 0.5)     // twin eyes
          || (part > 2.5 && part < 3.5 && abs(look - 1.0) < 0.5)      // single eye
          || (part > 10.5 && part < 11.5 && abs(look - 2.0) > 0.5);   // gat
        if (hide) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        const vec3 RS = vec3(${f(WRAITH.RS)});
        const vec3 LS = vec3(${f(WRAITH.LS)});
        const vec3 RH = vec3(${f(WRAITH.RH)});
        // the gat flattens the cowl crown under its brim
        if (look > 1.5 && part < 0.5 && p.y > 1.97) p.y = 1.97 + (p.y - 1.97) * 0.15;
        if (isBlade) {
          p -= RH; p = rotX(p, aPose.y); n = rotX(n, aPose.y); p += RH;
        }
        float seed = aMisc.x;
        bool isSleeve = part > 11.5 && part < 13.5;
        // cloth: flutter + trail behind the motion
        bool isCloth = (part > 4.5 && part < 5.5) || isSleeve;
        if (isCloth) {
          float top = isSleeve ? RS.y : 1.5;
          float w = clamp((top - p.y) / 1.2, 0.0, 1.2);
          p.z += (sin(uTime * 3.4 + p.y * 4.0 + seed * 6.0 + p.x * 3.0) * 0.07 - 0.05 - aMisc.w * 0.09) * w;
          p.x += sin(uTime * 2.5 + p.y * 3.0 + seed * 3.0) * 0.04 * w;
          p.y += aMisc.w * 0.04 * w * w;
        }
        bool rightArm = (part > 0.5 && part < 1.5) || isBlade || (part > 11.5 && part < 12.5);
        bool leftArm = (part > 1.5 && part < 2.5) || isBow || (part > 12.5 && part < 13.5);
        if (rightArm) { p -= RS; p = rotX(p, aPose.x); n = rotX(n, aPose.x); p = rotZ(p, aSt.w); n = rotZ(n, aSt.w); p += RS; }
        if (leftArm) { p -= LS; p = rotX(p, aPose.z); n = rotX(n, aPose.z); p += LS; }
        // smoky lower robe swirl
        float low = 1.0 - smoothstep(0.1, 0.8, vRest.y);
        if (!rightArm && !leftArm) {
          p.x += sin(uTime * 2.0 + p.z * 3.0 + seed * 10.0) * 0.06 * low;
          p.z += cos(uTime * 1.7 + p.x * 3.0 + seed * 7.0) * 0.06 * low - aMisc.w * 0.08 * low;
          p.xz *= 1.0 + low * 0.2 * (0.5 + 0.5 * sin(uTime * 1.3 + seed * 5.0));
        }
        // upper body: twist and bend; the arms ride with their shoulders
        float wUp = (rightArm || leftArm) ? 1.0 : smoothstep(0.75, 1.5, vRest.y);
        p = rotY(p, aMisc.z * wUp); n = rotY(n, aMisc.z * wUp);
        p = wraithBend(p, aPose.w, wUp);
        n = rotX(n, aPose.w * (0.85 * wUp + 0.3));
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);
        vPart = part; vSt = aSt; vMisc = aMisc;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSunDir;
      varying vec3 vN; varying vec3 vRest; varying vec3 vWorld; varying float vPart; varying vec4 vSt; varying vec4 vMisc;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main() {
        float seed = vMisc.x;
        float P = vPart;
        bool isRobe = P < 0.5;
        bool isArm = P > 0.5 && P < 2.5;
        bool isEye = (P > 2.5 && P < 3.5) || (P > 9.5 && P < 10.5);
        bool isBlade = (P > 3.5 && P < 4.5) || (P > 5.5 && P < 6.5) || P > 13.5;
        bool isCloth = (P > 4.5 && P < 5.5) || (P > 11.5 && P < 13.5);
        bool isMask = P > 6.5 && P < 7.5;
        bool isVoid = P > 8.5 && P < 9.5;
        bool isGat = P > 10.5 && P < 11.5;
        float n = fbm3(vRest * vec3(7.0, 4.0, 7.0) + seed * 13.0 + vec3(0.0, -uTime * 0.8, 0.0));
        // the robe thins into smoke toward the hem
        if (isRobe) { float hem = smoothstep(0.12, 0.75, vRest.y); if (n > hem + 0.3) discard; }
        float rip0 = 0.0;
        if (isCloth) {
          float rip = vnoise(vRest * vec3(24.0, 3.2, 24.0) + seed * 5.0);
          rip0 = rip;
          float hang = (P > 11.5 && P < 13.5) ? smoothstep(${WRAITH.RS[1].toFixed(2)}, 0.85, vRest.y) : smoothstep(1.3, 0.0, vRest.y);
          if (rip > 0.8 - hang * 0.28) discard;              // frayed, more holes toward the ends
          if (n > 1.05 - hang * 0.55) discard;               // ends burn away into smoke
        }
        if (isGat) {
          float r = length(vRest.xz - vec2(0.0, 0.02));
          if (r > 0.2 && vnoise(vRest * vec3(16.0, 1.0, 16.0) + seed * 9.0) > 0.86 - (r - 0.2) * 0.5) discard; // torn brim
        }
        // dissolve into ash (burning edge)
        float dn = fbm3(vRest * 4.2 + seed * 7.0);
        float th = vSt.x * 1.25 - 0.12;
        if (dn < th) discard;
        float burn = (1.0 - smoothstep(0.0, 0.09, dn - th)) * step(0.002, vSt.x);
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float fres = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        // edge masks (the scene runs at a high exposure: broad fresnel terms would flood the body)
        float rimHi = pow(smoothstep(0.55, 1.0, fres), 3.5), rimLo = smoothstep(0.4, 0.88, fres);
        // ember cracks: thin glowing fissures in the dark material, slowly breathing
        float ck = abs(vnoise(vRest * vec3(7.5, 3.4, 7.5) + seed * 17.0) - 0.5);
        float ck2 = abs(vnoise(vRest * vec3(15.0, 7.0, 15.0) + seed * 5.0 + 3.1) - 0.5);
        float patchM = smoothstep(0.26, 0.52, vnoise(vRest * vec3(2.4, 1.6, 2.4) + seed * 3.7));   // cracks run in patches
        float crack = (smoothstep(0.024, 0.0, ck) * 0.8 + smoothstep(0.012, 0.0, ck2) * 0.35) * patchM;
        float breathe = 0.65 + 0.35 * sin(uTime * 1.6 + seed * 9.0 + vRest.y * 2.0);
        float ndl = max(dot(N, uSunDir), 0.0);
        float lowShade = mix(0.4, 1.0, smoothstep(0.0, 0.8, vRest.y));
        float g = vSt.z;                                   // wind-up glow 0..1
        float flick = 0.7 + 0.3 * sin(uTime * 2.2 + seed * 10.0 + vRest.y * 3.0);
        vec3 col;
        if (isEye) {
          col = vec3(4.6, 0.55, 0.1) * (1.0 + g * 4.0);
        } else if (isVoid) {
          col = vec3(0.004, 0.0, 0.0) + vec3(0.5, 0.04, 0.01) * g * 0.25;
        } else if (isBlade) {
          // dark blued steel; the bevelled edge catches a cold highlight
          col = vec3(0.035, 0.035, 0.042) + vec3(0.45, 0.42, 0.4) * pow(ndl, 8.0) + vec3(0.32, 0.3, 0.3) * pow(fres, 4.0) * 0.5;
          float stripe = exp(-pow((vRest.y - mix(0.65, -0.6, g)) * 5.0, 2.0));
          col += vec3(2.0, 0.4, 0.08) * g * (0.08 + rimLo * 0.5 + stripe * 0.45);
        } else if (isMask) {
          vec2 q = vRest.xy - vec2(0.0, 1.89);
          float sock = min(length((q - vec2(0.046, 0.0)) * vec2(1.0, 1.5)), length((q + vec2(0.046, 0.0)) * vec2(1.0, 1.5)));
          float crack = smoothstep(0.03, 0.0, abs(vnoise(vRest * vec3(40.0, 14.0, 20.0) + seed) - 0.5));
          vec3 bone = vec3(0.34, 0.31, 0.27) * (0.3 + ndl * 0.9) * (0.75 + 0.35 * n);
          bone *= 1.0 - crack * 0.6;
          bone *= smoothstep(0.018, 0.04, sock);                         // deep black sockets
          float tear = smoothstep(0.012, 0.0, abs(abs(vRest.x) - 0.048)) * smoothstep(1.88, 1.84, vRest.y) * smoothstep(1.7, 1.8, vRest.y);
          col = mix(bone, vec3(0.5, 0.03, 0.02), tear * 0.9);
          col += vec3(1.2, 0.15, 0.03) * g * smoothstep(0.07, 0.02, sock);
        } else if (isGat) {
          col = vec3(0.01, 0.009, 0.011) * (0.6 + n) + vec3(0.2, 0.19, 0.18) * pow(ndl, 10.0) * 0.5 + vec3(0.5, 0.07, 0.03) * pow(fres, 5.0) * 0.35;
        } else if (isCloth) {
          vec3 base = vec3(0.11, 0.008, 0.014) * (0.45 + 0.9 * n);
          col = base * (0.4 + ndl * 1.2) + vec3(0.6, 0.05, 0.02) * rimHi * 0.3;
          col *= lowShade;
          col += vec3(1.1, 0.16, 0.03) * smoothstep(0.7, 0.8, rip0) * (1.0 - smoothstep(0.1, 0.8, vRest.y)) * 0.16;  // smouldering ends
          col += vec3(0.9, 0.22, 0.04) * crack * breathe * 0.07;
        } else {
          // the shade itself: near-black smoke with a thin ember ink-edge so it separates from the barley
          vec3 base = vec3(0.026, 0.018, 0.022) * (0.5 + 0.9 * n);
          col = base * (0.45 + ndl * 1.4) + vec3(0.03, 0.03, 0.04) * pow(ndl, 6.0);
          col *= lowShade;
          col += vec3(1.1, 0.2, 0.04) * rimHi * flick * 0.28;
          col += vec3(1.3, 0.3, 0.05) * crack * breathe * (0.14 + 0.3 * (1.0 - smoothstep(0.2, 1.4, vRest.y)));
          float vein = smoothstep(0.7, 0.76, vnoise(vRest * 9.0 + vec3(0.0, uTime * 0.4, seed)));
          col += vec3(1.2, 0.18, 0.03) * vein * (1.0 - smoothstep(0.1, 1.1, vRest.y)) * 0.5;
        }
        // wind-up: the shade stokes up red; the weapon arm and claws burn red-hot from the hand up
        if (!isEye && !isBlade && !isVoid) col += vec3(1.2, 0.25, 0.04) * g * g * crack * 0.6;   // the cracks flare
        if (isArm) {
          float hand = 1.0 - smoothstep(0.6, 0.95, vRest.y);        // only the hand and claws burn
          col += vec3(2.4, 0.35, 0.06) * g * hand * (0.2 + rimLo * 0.7);
        }
        // hit flash: white-hot outer rim over an ember inner rim (<= 0.08 s); keeps the smoke texture
        if (!isEye) {
          float fl = vSt.y;
          // kept under the bloom threshold so the flash stays an edge, not a glow over the body
          // a brief gold flash over the body, ember-red at the edge (no white)
          col += vec3(0.32, 0.17, 0.04) * fl * (0.35 + 0.65 * n);
          col += vec3(1.0, 0.42, 0.08) * fl * rimLo * 0.5;
          col += vec3(1.2, 0.7, 0.2) * fl * crack * 0.5;
        }
        col += vec3(3.2, 0.75, 0.14) * burn;
        ${FOG_FACTOR}
        #ifdef USE_FOG
          col = mix(col, fogColor, fogF);
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Enemy attack trail: one additive InstancedMesh of ribbons, posed with the same rest-frame
// landmarks. mode 0: the blade arc from the raised angle down to the current arm angle (melee
// chop); mode 1: a straight streak behind a lunging glaive.
export function createWraithTrail(THREE, max = 8) {
  const SEG = 18;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2), idx = [];
  for (let i = 0; i <= SEG; i++) for (let j = 0; j < 2; j++) { const k = i * 2 + j; uv[k * 2] = i / SEG; uv[k * 2 + 1] = j; }
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const aT = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aT', aT); geo.setAttribute('aB', aB);
  const f = (a) => a.map((v) => v.toFixed(3)).join(', ');
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aT;  // a0 (tail angle / streak length), a1 (head angle), alpha (+2 = white snap), mode
                          // mode: 0 strike arc, 1 lunge streak, 2 wind-up preview arc, 3 lunge preview
      attribute vec4 aB;  // lean, twist, reach (blade length), arm roll
      varying vec2 vUv; varying float vA; varying float vW; varying float vM;
      ${WRAITH_POSE_GLSL}
      void main() {
        vUv = uv; vW = step(1.5, aT.z); vA = aT.z - 2.0 * vW; vM = aT.w;
        const vec3 RS = vec3(${f(WRAITH.RS)});
        vec3 p;
        if (aT.w < 0.5 || (aT.w > 1.5 && aT.w < 2.5)) {
          float a = mix(aT.x, aT.y, uv.x);
          float r = mix(${(WRAITH.ARM - 0.3).toFixed(2)}, ${WRAITH.ARM.toFixed(2)} + aB.z * 1.05, uv.y);
          p = RS + rotZ(rotX(vec3(0.0, -r, 0.0), a), aB.w);
        } else {
          if (aT.w < 1.5) p = vec3(RS.x, 1.05 + (uv.y - 0.5) * 0.36, mix(-aT.x, ${WRAITH.ARM.toFixed(2)} + aB.z, uv.x));
          else p = vec3(RS.x, 0.7 + (uv.y - 0.5) * 0.22, mix(0.6, aT.x, uv.x));
        }
        // the wind-up preview follows the body through the coming strike (it twists and pitches
        // forward as the blade comes down), so the arc curves across the body instead of lying
        // in one flat plane that reads edge-on from the front
        float tw = aB.y, ln = aB.x;
        if (aT.w > 1.5 && aT.w < 2.5) { tw = mix(aB.y, 0.55, uv.x); ln = mix(aB.x, 0.55, uv.x); }
        p = rotY(p, tw);
        p = wraithBend(p, ln, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vA; varying float vW; varying float vM;
      void main() {
        vec3 crimson = vec3(1.6, 0.08, 0.04), gold = vec3(2.2, 1.25, 0.32);
        float a; vec3 c;
        if (vM > 1.5) {
          // wind-up: a thin curved glow along the path the weapon will take, crimson at the
          // raised end warming to gold where it will land; soft ends
          float band = exp(-pow((vUv.y - 0.8) / 0.2, 2.0));
          float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
          a = band * ends * vA;
          c = mix(crimson, gold, smoothstep(0.2, 1.0, vUv.x));
        } else {
          float head = pow(vUv.x, 1.6);
          float edge = smoothstep(0.0, 0.45, vUv.y) * (0.35 + 0.65 * smoothstep(0.5, 0.97, vUv.y)) * (1.0 - smoothstep(0.97, 1.0, vUv.y) * 0.6);
          a = head * edge * vA * (1.0 - smoothstep(0.95, 1.0, vUv.x) * 0.4);
          c = mix(crimson * 1.4, gold, smoothstep(0.45, 1.0, vUv.y) * vUv.x);
        }
        c = mix(c, vec3(2.4, 2.2, 1.9), vW);    // the strike snaps white for a frame
        gl_FragColor = vec4(c * a, a);
      }`,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 6; mesh.name = 'wraithTrails';
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(m4, a0, a1, alpha, mode, lean, twist, reach, roll = 0) {
      if (n >= max) return;
      mesh.setMatrixAt(n, m4);
      aT.array[n * 4] = a0; aT.array[n * 4 + 1] = a1; aT.array[n * 4 + 2] = alpha; aT.array[n * 4 + 3] = mode;
      aB.array[n * 4] = lean; aB.array[n * 4 + 1] = twist; aB.array[n * 4 + 2] = reach; aB.array[n * 4 + 3] = roll;
      n++;
    },
    end() { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; aT.needsUpdate = aB.needsUpdate = true; },
  };
}
