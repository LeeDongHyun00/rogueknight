// Game VFX: one premultiplied particle system (glows + dark smoke/ash), the sword slash ribbon,
// instanced ground decals (blob shadows, rings, telegraphs) and instanced sword-wave crescents.
// Every system is a single draw call; buffers are preallocated.
import { FOG_FACTOR, premulBlend, clamp } from './util.js';

// ---------------------------------------------------------------- particles
// kind 0: additive glow (rgb added, no darkening)   kind 1: dark smoke puff   kind 2: ash flake
export function createParticles(ctx, max = 600) {
  const { THREE } = ctx;
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4);
  const siz = new Float32Array(max);
  const knd = new Float32Array(max);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const size0 = new Float32Array(max);
  const grow = new Float32Array(max);
  const grav = new Float32Array(max);
  const drag = new Float32Array(max);
  const alpha0 = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.BufferAttribute(siz, 1).setUsage(THREE.DynamicDrawUsage);
  const aKind = new THREE.BufferAttribute(knd, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aCol', aCol); geo.setAttribute('aSize', aSize); geo.setAttribute('aKind', aKind);
  geo.setDrawRange(0, 0);
  const mat = premulBlend(THREE, new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 } }]),
    fog: true,
    vertexShader: /* glsl */ `
      attribute vec4 aCol; attribute float aSize; attribute float aKind;
      uniform float uScale;
      varying vec4 vCol; varying float vKind;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uScale / max(0.2, -mvPosition.z);
        vCol = aCol; vKind = aKind;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vCol; varying float vKind;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q) * 2.0;
        if (d > 1.0) discard;
        ${FOG_FACTOR}
        vec4 o;
        if (vKind < 0.5) {
          float a = 1.0 - d; a = a * a * (0.6 + 0.4 * a);
          float core = smoothstep(0.35, 0.0, d);
          o = vec4((vCol.rgb + core * 0.6 * vCol.rgb) * a * vCol.a * (1.0 - fogF), 0.0);
        } else if (vKind < 1.5) {
          float a = smoothstep(1.0, 0.15, d) * vCol.a;
          vec3 c = mix(vCol.rgb, vec3(0.0), 0.0);
          #ifdef USE_FOG
            c = mix(c, fogColor, fogF);
          #endif
          o = vec4(c * a, a);
        } else {
          float a = smoothstep(1.0, 0.6, d) * vCol.a;
          o = vec4(vCol.rgb * a * (1.0 - fogF), a * (1.0 - fogF * 0.7));
        }
        gl_FragColor = o;
      }`,
  }));
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  let head = 0, high = 0;

  function spawn(x, y, z, vx, vy, vz, lifeS, size, r, g, b, a, kind = 0, gravity = 0, dragK = 0, growK = 0) {
    const i = head; head = (head + 1) % max;
    if (i + 1 > high) high = i + 1;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; col[i * 4 + 3] = a;
    alpha0[i] = a; life[i] = lifeS; maxLife[i] = lifeS; size0[i] = size; siz[i] = size; knd[i] = kind;
    grav[i] = gravity; drag[i] = dragK; grow[i] = growK;
    return i;
  }
  function update(dt) {
    for (let i = 0; i < high; i++) {
      if (life[i] <= 0) { siz[i] = 0; continue; }
      life[i] -= dt;
      if (life[i] <= 0) { siz[i] = 0; continue; }
      const k = life[i] / maxLife[i]; // 1 -> 0
      const dk = Math.max(0, 1 - drag[i] * dt);
      vel[i * 3] *= dk; vel[i * 3 + 1] = vel[i * 3 + 1] * dk - grav[i] * dt; vel[i * 3 + 2] *= dk;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      // fade in fast, out slow
      const fin = Math.min(1, (1 - k) * 10);
      col[i * 4 + 3] = alpha0[i] * fin * (knd[i] === 0 ? k : Math.min(1, k * 1.6));
      siz[i] = size0[i] * (1 + grow[i] * (1 - k));
    }
    geo.setDrawRange(0, high);
    aPos.needsUpdate = aCol.needsUpdate = aSize.needsUpdate = aKind.needsUpdate = true;
    const h = ctx.renderer.domElement.height || 720;
    mat.uniforms.uScale.value = h / (2 * Math.tan((ctx.camera.fov * Math.PI) / 360));
    points.visible = high > 0;
  }
  function clear() { life.fill(0); siz.fill(0); high = 0; head = 0; geo.setDrawRange(0, 0); }
  return { points, spawn, update, clear, get live() { let n = 0; for (let i = 0; i < high; i++) if (life[i] > 0) n++; return n; } };
}

// ---------------------------------------------------------------- slash ribbon
export function createTrail(ctx, samples = 26, sub = 3) {
  const { THREE } = ctx;
  const N = samples;                    // history ring
  const hb = new Float32Array(N * 3), ht = new Float32Array(N * 3), hAge = new Float32Array(N);
  let count = 0, headI = 0;
  const M = (N - 1) * sub + 1;          // rendered points
  const pos = new Float32Array(M * 2 * 3);
  const aT = new Float32Array(M * 2 * 2);
  const idx = [];
  for (let i = 0; i < M - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aTa = new THREE.BufferAttribute(aT, 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aT', aTa); geo.setIndex(idx);
  // Additive crescent ribbon: jade-white core, gold outer edge. The inner edge recedes with age so
  // the ribbon reads as a crescent that thins toward its tail.
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCore: { value: new THREE.Color(0.95, 1.7, 1.35) }, uGold: { value: new THREE.Color(3.2, 1.75, 0.36) }, uJade: { value: new THREE.Color(0.1, 0.85, 0.55) }, uHeavy: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `attribute vec2 aT; varying vec2 vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCore, uGold, uJade; uniform float uHeavy, uFade; varying vec2 vT;
      void main(){
        float age = clamp(vT.x, 0.0, 1.0);
        float side = vT.y; // 0 inner .. 1 outer edge of the arc
        float life = 1.0 - age;
        // crescent: full width at the head, only the outer rim survives toward the tail
        float inner = mix(0.0, 0.8, pow(age, 1.3));
        float body = smoothstep(inner, inner + 0.3, side) * (1.0 - smoothstep(0.94, 1.0, side));
        float fillK = smoothstep(inner, 1.0, side);
        float core = exp(-pow((side - mix(0.7, 0.86, age)) / 0.085, 2.0));
        float edge = exp(-pow((side - 0.9) / 0.06, 2.0));
        vec3 c = uJade * (0.12 + 0.3 * fillK * fillK) * body;
        c += uCore * core * (0.45 + 0.55 * life) * 0.8;
        c += uGold * edge * (0.85 + 0.35 * uHeavy);
        float a = body * pow(life, 1.2) * uFade * (0.9 + 0.3 * uHeavy);
        gl_FragColor = vec4(c * a, 1.0);
      }`,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false;
  let maxAge = 0.18;

  function push(base, tip) {
    headI = (headI + 1) % N;
    hb[headI * 3] = base.x; hb[headI * 3 + 1] = base.y; hb[headI * 3 + 2] = base.z;
    ht[headI * 3] = tip.x; ht[headI * 3 + 1] = tip.y; ht[headI * 3 + 2] = tip.z;
    hAge[headI] = 0;
    count = Math.min(N, count + 1);
  }
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  const ri = (k) => (headI - k + N * 4) % N; // k-th most recent sample
  function update(dt) {
    for (let i = 0; i < N; i++) hAge[i] += dt;
    // drop expired from the tail
    while (count > 0 && hAge[ri(count - 1)] > maxAge) count--;
    if (count < 2) { mesh.visible = false; return; }
    mesh.visible = true;
    let v = 0;
    for (let k = 0; k < count - 1; k++) {
      const i0 = ri(Math.max(0, k - 1)), i1 = ri(k), i2 = ri(k + 1), i3 = ri(Math.min(count - 1, k + 2));
      for (let s = 0; s < sub; s++) {
        const t = s / sub;
        for (let c = 0; c < 3; c++) {
          pos[v * 6 + c] = cr(hb[i0 * 3 + c], hb[i1 * 3 + c], hb[i2 * 3 + c], hb[i3 * 3 + c], t);
          pos[v * 6 + 3 + c] = cr(ht[i0 * 3 + c], ht[i1 * 3 + c], ht[i2 * 3 + c], ht[i3 * 3 + c], t);
        }
        const age = (hAge[i1] + (hAge[i2] - hAge[i1]) * t) / maxAge;
        aT[v * 4] = age; aT[v * 4 + 1] = 0; aT[v * 4 + 2] = age; aT[v * 4 + 3] = 1;
        v++;
      }
    }
    const il = ri(count - 1);
    for (let c = 0; c < 3; c++) { pos[v * 6 + c] = hb[il * 3 + c]; pos[v * 6 + 3 + c] = ht[il * 3 + c]; }
    aT[v * 4] = 1; aT[v * 4 + 1] = 0; aT[v * 4 + 2] = 1; aT[v * 4 + 3] = 1;
    v++;
    geo.setDrawRange(0, (v - 1) * 6);
    aPos.needsUpdate = aTa.needsUpdate = true;
  }
  return {
    mesh, push, update,
    setStyle(heavy) { maxAge = heavy ? 0.24 : 0.19; mat.uniforms.uHeavy.value = heavy ? 1 : 0; },
    break() { count = 0; },
    clear() { count = 0; mesh.visible = false; },
  };
}

// ---------------------------------------------------------------- ground decals
// kind: 0 blob shadow, 1 glow ring, 2 progress ring, 3 danger disc (telegraph), 4 thin wall ring
export function createDecals(ctx, max = 48) {
  const { THREE } = ctx;
  const geo = new THREE.PlaneGeometry(2, 2);
  geo.rotateX(-Math.PI / 2);
  const aD = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aC = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aD', aD); geo.setAttribute('aC', aC);
  const mat = premulBlend(THREE, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHole: { value: new THREE.Vector3(0, 0, -1) } },
    vertexShader: /* glsl */ `
      attribute vec4 aD; attribute vec3 aC;
      varying vec2 vUv; varying vec4 vD; varying vec3 vC; varying vec2 vW;
      void main(){
        vUv = position.xz; vD = aD; vC = aC;
        vW = (instanceMatrix * vec4(position, 1.0)).xz;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        // telegraph discs get a depth bias toward the camera so they read through (parted) barley
        if (aD.x > 2.5 && aD.x < 3.5) mv.xyz += normalize(-mv.xyz) * 1.15;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uHole; varying vec2 vUv; varying vec4 vD; varying vec3 vC; varying vec2 vW;
      void main(){
        float d = length(vUv);
        if (d > 1.0) discard;
        float kind = vD.x, prog = vD.y, alpha = vD.z, th = max(0.005, vD.w);
        // feather the quad's outer edge so wide glow rings (the lantern pool) never end in a hard circle
        float rim = smoothstep(1.0, 1.0 - clamp(th * 0.8, 0.02, 0.45), d);
        vec4 o = vec4(0.0);
        if (kind < 0.5) {
          float a = smoothstep(1.0, 0.0, d); a *= a;
          o = vec4(0.0, 0.0, 0.0, a * alpha);
        } else if (kind < 1.5) {
          float r = 1.0 - th; float a = (exp(-pow((d - r) / th, 2.0) * 2.0) + smoothstep(1.0, 0.0, d) * 0.08) * rim;
          o = vec4(vC * a * alpha, 0.0);
        } else if (kind < 2.5) {
          float r = 1.0 - th;
          float ring = exp(-pow((d - r) / th, 2.0) * 2.0);
          float ang = atan(vUv.x, -vUv.y) / 6.2831853 + 0.5;
          float filled = step(ang, prog);
          float a = (ring * (0.25 + 0.75 * filled) + smoothstep(1.0, 0.0, d) * 0.06 * (0.4 + prog)) * rim;
          o = vec4(vC * a * alpha, 0.0);
        } else if (kind < 3.5) {
          // soft telegraph that sits in the trampled straw: a feathered rim, a soft advancing front
          // and a faint fill broken into straw-like streaks (no hard-edged slab)
          vec2 sp = vW * vec2(7.0, 1.6);
          vec2 si = floor(sp), sf = fract(sp); sf = sf * sf * (3.0 - 2.0 * sf);
          float h00 = fract(sin(dot(si, vec2(12.99, 78.23))) * 43758.5), h10 = fract(sin(dot(si + vec2(1.0, 0.0), vec2(12.99, 78.23))) * 43758.5);
          float h01 = fract(sin(dot(si + vec2(0.0, 1.0), vec2(12.99, 78.23))) * 43758.5), h11 = fract(sin(dot(si + vec2(1.0), vec2(12.99, 78.23))) * 43758.5);
          float straw = mix(mix(h00, h10, sf.x), mix(h01, h11, sf.x), sf.y);
          float grain = 0.35 + 0.65 * straw;
          float edge = exp(-pow((d - (1.0 - th * 1.5)) / (th * 1.6), 2.0)) * smoothstep(1.0, 0.86, d);
          float front = exp(-pow((d - prog) / 0.09, 2.0)) * smoothstep(0.02, 0.12, prog);
          float fill = smoothstep(prog + 0.12, prog - 0.2, d) * (0.05 + 0.1 * d);
          float pulse = 0.88 + 0.12 * sin(uTime * 18.0);
          float soft = grain * alpha * pulse * smoothstep(1.0, 0.8, d * 0.9 + 0.1 * straw);
          float glow = (edge * 0.5 + front * 0.35) * soft;           // emissive only at the rim and the front
          float a = (edge * 0.3 + front * 0.2 + fill * 1.6) * soft;  // the fill just darkens the straw
          // the depth bias would draw the disc over the knight's legs: cut a soft hole around his feet
          if (uHole.z > 0.0) a *= mix(0.12, 1.0, smoothstep(uHole.z * 0.6, uHole.z, length(vW - uHole.xy)));
          o = vec4(vC * glow * 0.42 + vec3(0.05, 0.0, 0.0) * a, a * 0.45);
        } else {
          float r = 1.0 - th;
          float a = exp(-pow((d - r) / th, 2.0) * 2.5) * rim;
          float flick = 0.75 + 0.25 * sin(atan(vUv.x, vUv.y) * 24.0 + uTime * 1.5);
          o = vec4(vC * a * alpha * flick, 0.0);
        }
        gl_FragColor = o;
      }`,
    side: THREE.DoubleSide,
  }));
  mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  mesh.count = 0;
  const m4 = new THREE.Matrix4();
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    // returns false when full
    add(x, y, z, radius, kind, r = 1, g = 1, b = 1, alpha = 1, prog = 0, thick = 0.08) {
      if (n >= max) return false;
      m4.makeScale(radius, 1, radius); m4.setPosition(x, y, z);
      mesh.setMatrixAt(n, m4);
      aD.array[n * 4] = kind; aD.array[n * 4 + 1] = prog; aD.array[n * 4 + 2] = alpha; aD.array[n * 4 + 3] = thick;
      aC.array[n * 3] = r; aC.array[n * 3 + 1] = g; aC.array[n * 3 + 2] = b;
      n++;
      return true;
    },
    setHole(x, z, r) { mat.uniforms.uHole.value.set(x, z, r); },
    end(t) {
      mesh.count = n; mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true; aD.needsUpdate = true; aC.needsUpdate = true;
      mat.uniforms.uTime.value = t;
    },
  };
}

// ---------------------------------------------------------------- sword-wave crescents
export function createCrescents(ctx, max = 8) {
  const { THREE } = ctx;
  // flat crescent in the XZ plane, opening toward -Z, travelling along +Z
  const shape = new THREE.Shape();
  const R = 1, r = 0.72, span = 1.15;
  shape.absarc(0, 0, R, Math.PI / 2 - span, Math.PI / 2 + span, false);
  shape.absarc(0, -0.28, r, Math.PI / 2 + span * 0.92, Math.PI / 2 - span * 0.92, true);
  const geo = new THREE.ShapeGeometry(shape, 16);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  const uvA = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); uvA[i * 2] = x; uvA[i * 2 + 1] = Math.hypot(x, z + 0.0); }
  geo.setAttribute('aUv', new THREE.BufferAttribute(uvA, 2));
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aA', aA);
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `attribute vec2 aUv; attribute float aA; varying vec2 vUv; varying float vA;
      void main(){ vUv = aUv; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vA;
      void main(){
        float e = smoothstep(0.72, 1.0, vUv.y);
        float tipFade = 1.0 - smoothstep(0.55, 0.95, abs(vUv.x));
        float a = (0.35 + e * 0.9) * tipFade * vA;
        vec3 c = mix(vec3(1.2, 0.18, 0.08), vec3(3.4, 2.6, 1.5), e);
        gl_FragColor = vec4(c, a);
      }`,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 7;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(x, y, z, yaw, scale, alpha, tilt = 0) {
      if (n >= max) return;
      e.set(0, yaw, tilt, 'YXZ'); q.setFromEuler(e); s.set(scale, scale, scale); p.set(x, y, z);
      m4.compose(p, q, s); mesh.setMatrixAt(n, m4); aA.array[n] = clamp(alpha, 0, 1); n++;
    },
    end() { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; aA.needsUpdate = true; },
  };
}
