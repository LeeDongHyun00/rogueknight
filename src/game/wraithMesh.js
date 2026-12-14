// 그림자 무사 (shadow wraith): one merged procedural mesh drawn as a single InstancedMesh.
// Parts are posed in the vertex shader from per-instance pose attributes (arm swings, lean,
// twist), and the fragment shader does the smoky tattered hem, crimson-black cloth, the single
// ember eye, the red blade glint telegraph, hit flash and the burning dissolve into ash.
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FOG_FACTOR, NOISE_GLSL } from './util.js';

// part ids: 0 body/hood, 1 right arm, 2 left arm, 3 eye, 4 blade, 5 cloth, 6 bow
export function buildWraithGeometry(THREE) {
  const tag = (geo, part) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g.attributes.uv) g.deleteAttribute('uv');
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));
    return g;
  };
  const parts = [];
  // robe: lathe profile (radius, height), open bottom hem
  const prof = [[0.46, 0.0], [0.41, 0.18], [0.34, 0.5], [0.28, 0.85], [0.27, 1.05], [0.31, 1.24], [0.30, 1.34], [0.2, 1.43], [0.1, 1.48], [0.07, 1.52]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const robe = new THREE.LatheGeometry(prof, 11);
  robe.scale(1, 1, 0.82);
  parts.push(tag(robe, 0));
  // head + hood
  const head = new THREE.SphereGeometry(0.15, 9, 7); head.scale(1, 1.12, 1.05); head.translate(0, 1.6, 0.02);
  parts.push(tag(head, 0));
  const hood = new THREE.ConeGeometry(0.21, 0.46, 9, 1, true); hood.rotateX(-0.32); hood.translate(0, 1.71, -0.06);
  parts.push(tag(hood, 0));
  const cowl = new THREE.SphereGeometry(0.205, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.62); cowl.scale(1, 1.05, 1.1); cowl.translate(0, 1.58, -0.03);
  parts.push(tag(cowl, 0));
  // arms (pivot at the shoulders, hanging down)
  for (const [side, part] of [[-1, 1], [1, 2]]) {
    const arm = new THREE.CylinderGeometry(0.085, 0.05, 0.64, 7, 3, true);
    arm.translate(0.33 * side, 1.3 - 0.32, 0.0);
    parts.push(tag(arm, part));
    const sleeve = new THREE.ConeGeometry(0.13, 0.34, 7, 1, true); sleeve.rotateX(Math.PI); sleeve.translate(0.33 * side, 1.05, 0);
    parts.push(tag(sleeve, part));
    const hand = new THREE.SphereGeometry(0.055, 6, 4); hand.translate(0.34 * side, 0.68, 0.03);
    parts.push(tag(hand, part));
  }
  // single ember eye
  const eye = new THREE.SphereGeometry(0.046, 8, 6); eye.scale(1.55, 0.8, 0.6); eye.translate(-0.05, 1.615, 0.16);
  parts.push(tag(eye, 3));
  // blade: extension of the right arm, from the hand downward (wrist pose rotates it)
  const blade = new THREE.BoxGeometry(0.022, 1.0, 0.075, 1, 6, 1);
  const bp = blade.attributes.position;
  for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); const k = (y + 0.5); bp.setZ(i, bp.getZ(i) * (1 - k * 0.75) + k * k * 0.04); }
  blade.translate(-0.345, 0.68 - 0.5 - 0.04, 0.03);
  parts.push(tag(blade, 4));
  const guard = new THREE.BoxGeometry(0.03, 0.03, 0.16); guard.translate(-0.345, 0.62, 0.03);
  parts.push(tag(guard, 4));
  // tattered cloth strips (crimson-black), back and front
  const strips = [[-0.16, -0.21, 0.17, 1.05, 0.25], [0.05, -0.24, 0.2, 1.15, -0.05], [0.2, -0.19, 0.15, 0.95, -0.25], [-0.07, 0.2, 0.13, 0.85, 0.1], [0.12, 0.21, 0.1, 0.7, -0.15], [-0.31, -0.02, 0.1, 0.8, 1.45], [0.31, -0.03, 0.1, 0.75, -1.45]];
  for (const [x, z, w, h, ry] of strips) {
    const p = new THREE.PlaneGeometry(w, h, 1, 6);
    p.translate(0, -h / 2, 0); p.rotateY(ry); p.rotateX(z < 0 ? 0.12 : -0.1);
    p.translate(x, 1.36, z);
    parts.push(tag(p, 5));
  }
  // scarf wrap around the neck
  const scarf = new THREE.TorusGeometry(0.17, 0.05, 5, 10); scarf.rotateX(Math.PI / 2); scarf.scale(1, 1, 0.85); scarf.translate(0, 1.42, 0.0);
  parts.push(tag(scarf, 5));
  // bow for archers (left hand), lying along Z in the rest frame -> vertical when aimed forward
  const bow = new THREE.TorusGeometry(0.5, 0.018, 4, 14, 1.9);
  bow.rotateZ(Math.PI - 0.95); bow.translate(0.5, 0, 0);
  bow.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  bow.translate(0.34, 0.66, 0.03);
  parts.push(tag(bow, 6));
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}

export function createWraithMaterial(THREE, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.3, 0.6, -0.7).normalize() },
    }]),
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aPart;
      attribute vec4 aPose;   // rightArm, rightWrist, leftArm, lean
      attribute vec4 aSt;     // dissolve, flash, glint, burn
      attribute vec4 aMisc;   // seed, variant, twist, bladeLen
      uniform float uTime;
      varying vec3 vN; varying vec3 vRest; varying vec3 vWorld; varying float vPart; varying vec4 vSt; varying vec4 vMisc;
      #include <fog_pars_vertex>
      vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
      vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
      void main() {
        vec3 p = position; vec3 n = normal; float part = aPart;
        vRest = position;
        float archer = step(1.5, aMisc.y);
        bool isBlade = part > 3.5 && part < 4.5;
        bool isBow = part > 5.5;
        if ((isBlade && archer > 0.5) || (isBow && archer < 0.5)) p = vec3(0.0, 0.9, 0.0);
        const vec3 RS = vec3(-0.33, 1.30, 0.0);
        const vec3 LS = vec3(0.33, 1.30, 0.0);
        const vec3 RH = vec3(-0.345, 0.66, 0.03);
        if (isBlade) {
          p.y = RH.y + (p.y - RH.y) * aMisc.w;
          p -= RH; p = rotX(p, aPose.y); n = rotX(n, aPose.y); p += RH;
        }
        if ((part > 0.5 && part < 1.5) || isBlade) { p -= RS; p = rotX(p, aPose.x); n = rotX(n, aPose.x); p += RS; }
        if ((part > 1.5 && part < 2.5) || isBow) { p -= LS; p = rotX(p, aPose.z); n = rotX(n, aPose.z); p += LS; }
        float seed = aMisc.x;
        if (part > 4.5 && part < 5.5) {
          float w = clamp(1.45 - p.y, 0.0, 1.4);
          p.z += (sin(uTime * 3.1 + p.y * 4.0 + seed * 6.0) * 0.07 - 0.06) * w;
          p.x += sin(uTime * 2.3 + p.y * 3.0 + seed * 3.0) * 0.035 * w;
        }
        float up = smoothstep(0.45, 1.2, p.y);
        p = rotY(p, aMisc.z * up); n = rotY(n, aMisc.z * up);
        float low = 1.0 - smoothstep(0.0, 0.75, p.y);
        p.x += sin(uTime * 2.0 + p.z * 3.0 + seed * 10.0) * 0.06 * low;
        p.z += cos(uTime * 1.7 + p.x * 3.0 + seed * 7.0) * 0.06 * low;
        p.xz *= 1.0 + low * 0.18 * (0.5 + 0.5 * sin(uTime * 1.3 + seed * 5.0));
        p = rotX(p, aPose.w); n = rotX(n, aPose.w);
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
        bool isBody = vPart < 0.5 || (vPart > 0.5 && vPart < 2.5);
        bool isCloth = vPart > 4.5 && vPart < 5.5;
        bool isEye = vPart > 2.5 && vPart < 3.5;
        bool isBlade = (vPart > 3.5 && vPart < 4.5) || vPart > 5.5;
        float n = fbm3(vRest * vec3(7.0, 4.0, 7.0) + seed * 13.0 + vec3(0.0, -uTime * 0.7, 0.0));
        // tattered, smoking hem
        if (isBody || isCloth) {
          float hem = smoothstep(0.0, isCloth ? 0.9 : 0.6, vRest.y - (isCloth ? 0.25 : 0.0));
          if (n > hem + 0.32) discard;
        }
        float rip0 = 0.0;
        if (isCloth) {
          float rip = vnoise(vRest * vec3(22.0, 3.0, 22.0) + seed * 5.0);
          rip0 = rip;
          if (rip > 0.78 + smoothstep(0.3, 1.2, vRest.y) * 0.3) discard;
        }
        // dissolve into ash (burning edge)
        float dn = fbm3(vRest * 4.2 + seed * 7.0);
        float th = vSt.x * 1.25 - 0.12;
        if (dn < th) discard;
        float burn = (1.0 - smoothstep(0.0, 0.09, dn - th)) * step(0.002, vSt.x);
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        float ndl = max(dot(N, uSunDir), 0.0);
        float lowShade = mix(0.35, 1.0, smoothstep(0.0, 0.7, vRest.y));
        vec3 col;
        if (isEye) {
          col = vec3(4.2, 0.5, 0.1) * (1.0 + vSt.z * 3.6);
        } else if (isBlade) {
          col = vec3(0.035, 0.034, 0.04) + vec3(0.35, 0.3, 0.28) * pow(ndl, 6.0) + vec3(0.12, 0.05, 0.04) * fres;
          float stripe = exp(-pow((vRest.y - mix(0.65, -0.35, vSt.z)) * 7.0, 2.0));
          col += vec3(4.5, 0.45, 0.14) * vSt.z * (0.35 + 0.65 * stripe + fres * 0.5);
        } else if (isCloth) {
          vec3 base = vec3(0.15, 0.012, 0.018) * (0.5 + 0.9 * n);
          col = base * (0.45 + ndl * 1.3) + vec3(0.9, 0.09, 0.04) * pow(fres, 1.5) * 0.4;
          col *= lowShade;
          // smouldering frayed edges
          col += vec3(1.4, 0.22, 0.04) * smoothstep(0.62, 0.78, rip0) * (1.0 - smoothstep(0.2, 1.1, vRest.y)) * 0.5;
        } else {
          vec3 base = vec3(0.0085, 0.0072, 0.011) * (0.55 + 0.9 * n);
          col = base * (0.5 + ndl * 1.4);
          float flick = 0.65 + 0.35 * sin(uTime * 2.2 + seed * 10.0 + vRest.y * 3.0);
          col *= lowShade;
          // ember ink-edge: a hot rim that separates the silhouette from the knight and the barley
          col += vec3(1.7, 0.3, 0.06) * pow(fres, 2.2) * flick * (0.55 + 0.45 * lowShade);
          // ember veins in the smoke
          float vein = smoothstep(0.68, 0.75, vnoise(vRest * 9.0 + vec3(0.0, uTime * 0.4, seed)));
          col += vec3(1.3, 0.2, 0.035) * vein * (1.0 - smoothstep(0.1, 1.2, vRest.y)) * 0.55;
        }
        // wind-up: the whole wraith stokes up red (body glow build + brighter rim)
        if (!isEye && !isBlade) col += vec3(0.9, 0.07, 0.02) * vSt.z * vSt.z * (0.022 + pow(fres, 1.6) * 1.3);
        // wind-up: the weapon arms burn red-hot from the hand up (every attack telegraph)
        bool isArm = vPart > 0.5 && vPart < 2.5;
        if (isArm) {
          float hand = 1.0 - smoothstep(0.7, 1.55, vRest.y);
          col += vec3(2.8, 0.2, 0.04) * vSt.z * (0.12 + 0.88 * hand) * (0.25 + pow(fres, 1.3) * 1.4);
        }
        // hit flash: a white-hot outer rim over an ember-red inner rim (<= 0.08 s); the body keeps
        // its smoke texture (no flat fill)
        if (!isEye) {
          float f = vSt.y;
          col += vec3(1.7, 1.6, 1.45) * f * pow(fres, 2.6) * 1.5;
          col += vec3(1.6, 0.16, 0.04) * f * (pow(fres, 1.1) - pow(fres, 2.6)) * 1.1;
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
