// Post pipeline (RENDER track). See docs/CONTRACTS.md: createPost(ctx, world) -> { render(dt), setSize(w,h) }.
//
//   scene ──► HDR half-float RT (+ depth texture; 4x MSAA + alpha-to-coverage on high)
//     ├─► GTAO (half res, depth-reconstructed normals) ─► depth-aware blur ×2          [ao]
//     ├─► bloom: Karis prefilter ─► 13-tap down chain ─► tent up chain (dual filter)    [bloom]
//     ├─► god rays: sky/brightness mask around the black sun ─► radial blur ×1–2        [godRays]
//     └─► composite: camera motion blur, AO, bloom, rays, exposure, white balance,
//                    ACES/AgX tonemap, lift/gamma/gain, split tone, sat, contrast ─► sRGB 8-bit RT
//   ─► SMAA (high) ─► final: FXAA (med/low), chromatic aberration (high), vignette, grain ─► canvas
//
// Tone mapping happens exactly once, here: renderer.toneMapping is set to NoToneMapping (three
// never tonemaps into render targets anyway; this guards the final fullscreen pass).
// Deterministic in capture mode: no wall clock, noise derived from pixel coords and ctx.time.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOShader, generateMagicSquareNoise } from 'three/addons/shaders/GTAOShader.js';
import * as S from './shaders.js';
import { markGradeExempt } from './gradeMask.js';
import { installShadingAA } from './specAA.js';

const DEFAULT_SETTINGS = {
  exposure: 1.0,
  tonemap: 'aces',                      // 'aces' | 'agx'
  hueProtect: 0.85,                     // keep hue of bright cool emissives (jade)
  whiteBalance: [1.06, 1.0, 0.9],       // linear multipliers (warm)
  lift: [-0.014, -0.004, 0.02],         // display-space: teal-indigo shadows
  gamma: [1.0, 1.0, 0.98],
  gain: [1.03, 1.0, 0.95],              // amber highlights
  shadowTint: [0.84, 0.96, 1.16],
  highlightTint: [1.07, 1.0, 0.88],
  splitStrength: 0.85,
  saturation: 1.1,
  highlightSat: 1.06,
  contrast: 0.36,
  aoStrength: 0.85,
  aoRadius: 0.8,
  aoThickness: 0.9,
  aoFadeStart: 35,
  aoFadeEnd: 90,
  bloomStrength: 0.32,
  bloomThreshold: 1.6,
  bloomKnee: 0.8,
  bloomScatter: 0.55,
  raysStrength: 1.1,
  raysTint: [1.0, 0.78, 0.5],
  raysThreshold: 0.9,
  raysRadius: 0.4,
  raysAirDist: 45,
  raysLength: 0.95,
  raysDecay: 0.9,
  raysFalloff: 0.35,
  vignette: 0.3,
  grain: 0.022,
  chromatic: 0.008,
  contactStrength: 0.55,                // blob contact shadows under knight / enemies / boss
  fieldDesat: 0.36,                     // desaturation of hot orange/gold surfaces (barley)
  fieldDarken: 0.55,                    // their mid-value compression (sheen above fieldHi is kept)
  fieldHi: 0.75,
  hazeColor: [0.07, 0.085, 0.14],       // cool slate haze (linear)
  hazeAmount: 0.38,
  hazeStart: 14,
  hazeEnd: 140,
  heroLift: 0.12,
  nightDarken: 0.62,                    // 'light and darkness of the eclipse': dim, unlit areas sink further
  nightKnee: 0.4,
  mbShutter: 0.5,                       // fraction of a 60 Hz frame
  mbMax: 0.035,                         // max blur length (uv)
};

const MAX_CASTERS = 8;
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createPost(ctx, world) {
  const { renderer, scene, camera, quality } = ctx;
  const P = quality.post || {};
  const fx = {
    ao: !!P.ao, bloom: !!P.bloom, godRays: P.godRays !== false, motionBlur: !!P.motionBlur,
    smaa: P.aa === 'smaa', fxaa: P.aa === 'fxaa', integrate: P.integrate !== false, grain: P.grain !== false, chromatic: !!P.chromatic, vignette: P.vignette !== false,
  };
  const settings = { ...DEFAULT_SETTINGS };

  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;
  // global specular AA + soft shadow PCF (patches shader chunks before anything compiles)
  installShadingAA({ shadowTaps: P.shadowTaps || 5, shadowRadiusScale: P.shadowSoft || 1 });

  const halfOk = renderer.capabilities.isWebGL2 !== false &&
    (!!renderer.extensions.get('EXT_color_buffer_float') || !!renderer.extensions.get('EXT_color_buffer_half_float'));
  const HDR = halfOk ? THREE.HalfFloatType : THREE.UnsignedByteType;
  if (!halfOk) console.warn('[post] half-float render targets unsupported; HDR effects degraded');

  const mkRT = (type = HDR, extra = {}) => {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...extra });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  };

  // ---- targets
  const depthTex = new THREE.DepthTexture(1, 1);
  depthTex.type = THREE.UnsignedIntType;
  depthTex.format = THREE.DepthFormat;
  // MSAA scene target (high tier): resolves sub-pixel geometry (rivets, blade tips) and, with
  // alpha-to-coverage on alpha-tested materials, the barley card edges. Depth is resolved too.
  const maxSamples = renderer.capabilities.maxSamples || 0;
  const msaa = halfOk && renderer.capabilities.isWebGL2 !== false ? Math.min(P.msaa | 0, maxSamples) : 0;
  const sceneRT = mkRT(HDR, { depthBuffer: true, depthTexture: depthTex, samples: msaa });
  sceneRT.texture.name = 'post.scene';
  const ldrA = mkRT(THREE.UnsignedByteType);
  const ldrB = mkRT(THREE.UnsignedByteType);
  const aoA = mkRT(THREE.UnsignedByteType);
  const aoB = mkRT(THREE.UnsignedByteType);
  const raysA = mkRT(HDR);
  const raysB = mkRT(HDR);
  const bloomLevels = Math.max(2, P.bloomLevels || 5);
  const bloomDown = Array.from({ length: bloomLevels }, () => mkRT(HDR));
  const bloomUp = Array.from({ length: bloomLevels - 1 }, () => mkRT(HDR));

  // ---- materials
  const quad = new FullScreenQuad(null);
  const mat = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({
    vertexShader: S.fsVert, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const v2 = () => new THREE.Vector2();

  const gtaoMat = new THREE.ShaderMaterial({
    defines: { ...GTAOShader.defines, NORMAL_VECTOR_TYPE: 0, SAMPLES: P.aoSamples || 16 },
    uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms),
    vertexShader: S.fsVertRaw,
    // - sky / cleared depth: write "unoccluded" instead of discarding (no clear needed)
    // - half-res: snap the sample position to a full-res depth texel centre, otherwise the
    //   reconstructed point sits off the surface on grazing ground and self-occludes (bands)
    fragmentShader: GTAOShader.fragmentShader
      .replace(/discard;\s*return;/g, 'gl_FragColor = vec4(1.0); return;')
      .replace('varying vec2 vUv;', 'varying vec2 vUvRaw;\nvec2 vUv;')
      .replace('void main() {', 'void main() {\n\t\t\tvec2 dsz = vec2(textureSize(tDepth, 0));\n\t\t\tvUv = (floor(vUvRaw * dsz) + 0.5) / dsz;'),
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  gtaoMat.uniforms.tNoise.value = generateMagicSquareNoise();
  gtaoMat.uniforms.tDepth.value = depthTex;
  gtaoMat.uniforms.distanceExponent.value = 1.6;
  gtaoMat.uniforms.distanceFallOff.value = 1.0;
  gtaoMat.uniforms.scale.value = 1.0;

  const aoBlurMat = mat(S.aoBlurFrag, { tAO: { value: null }, tDepth: { value: depthTex }, dir: { value: v2() }, fade: { value: v2() }, cameraNear: { value: 0.1 }, cameraFar: { value: 1000 } });

  const bloomPreMat = mat(S.bloomPrefilterFrag, { tSrc: { value: sceneRT.texture }, texel: { value: v2() }, threshold: { value: 1 }, knee: { value: 0.5 } });
  const bloomDownMat = mat(S.bloomDownFrag, { tSrc: { value: null }, texel: { value: v2() } });
  const bloomUpMat = mat(S.bloomUpFrag, { tLow: { value: null }, tHigh: { value: null }, texel: { value: v2() }, scatter: { value: 0.7 } });

  const raysMaskMat = mat(S.raysMaskFrag, {
    tScene: { value: sceneRT.texture }, tDepth: { value: depthTex }, sunUv: { value: v2() }, aspect: { value: 1 },
    cameraNear: { value: 0.1 }, cameraFar: { value: 1000 }, threshold: { value: 0.5 }, radius: { value: 0.5 },
  });
  const raySamples = P.raySamples || 12;
  const raysU = () => ({ tSrc: { value: null }, sunUv: { value: v2() }, ratio: { value: 0.9 }, decay: { value: 0.97 }, seed: { value: 0 }, aspect: { value: 1 }, falloff: { value: 0 } });
  const raysBlurMat = mat(S.raysBlurFrag, raysU(), { SAMPLES: raySamples, JITTER: '1.0' });
  const raysBlurMat2 = mat(S.raysBlurFrag, raysU(), { SAMPLES: raySamples, JITTER: '1.0' });

  const cu = {
    tScene: { value: sceneRT.texture }, tDepth: { value: depthTex }, tAO: { value: aoA.texture }, tBloom: { value: null }, tRays: { value: raysA.texture },
    aoStrength: { value: 1 }, bloomStrength: { value: 1 }, raysStrength: { value: 0 }, raysTint: { value: new THREE.Vector3() }, raysAirDist: { value: 40 }, cameraNear: { value: 0.1 }, cameraFar: { value: 1000 },
    exposure: { value: 1 }, hueProtect: { value: 0.8 }, whiteBalance: { value: new THREE.Vector3() }, lift: { value: new THREE.Vector3() }, gammaAdj: { value: new THREE.Vector3() },
    gain: { value: new THREE.Vector3() }, shadowTint: { value: new THREE.Vector3() }, highlightTint: { value: new THREE.Vector3() },
    splitStrength: { value: 1 }, saturation: { value: 1 }, contrast: { value: 0 }, highlightSat: { value: 1 },
    reproj: { value: new THREE.Matrix4() }, mbAmount: { value: 0 }, mbMax: { value: 0.03 },
    invViewProj: { value: new THREE.Matrix4() }, casters: { value: Array.from({ length: MAX_CASTERS }, () => new THREE.Vector4()) },
    casterOffset: { value: new THREE.Vector2() }, contactStrength: { value: 0.6 },
    fieldDesat: { value: 0 }, fieldDarken: { value: 1 }, fieldHi: { value: 1 },
    hazeColor: { value: new THREE.Vector3() }, hazeAmount: { value: 0 }, hazeRange: { value: new THREE.Vector2(15, 150) }, heroLift: { value: 0 }, nightDarken: { value: 1 }, nightKnee: { value: 0.4 },
  };
  const compositeMat = mat(S.compositeFrag, cu);

  const fu = {
    tDiffuse: { value: null }, resolution: { value: v2() }, screenSize: { value: v2() },
    caAmount: { value: 0 }, vignette: { value: 0 }, grainAmount: { value: 0 }, grainSeed: { value: 0 },
  };
  const finalMat = mat(S.finalFrag, fu);

  const smaa = new SMAAPass();

  // ?postdbg=ao|bloom|rays shows that buffer instead of the graded image (dev aid)
  let debugView = { ao: 1, bloom: 2, rays: 3, hero: 4, luma: 5 }[ctx.params && ctx.params.get && ctx.params.get('postdbg')] || 0;
  function applyDefines() {
    const setD = (m, d) => {
      let changed = false;
      for (const k in d) if (m.defines[k] !== d[k]) { m.defines[k] = d[k]; changed = true; }
      if (changed) m.needsUpdate = true;
    };
    setD(compositeMat, {
      USE_AO: fx.ao ? 1 : 0, USE_BLOOM: fx.bloom ? 1 : 0, USE_RAYS: fx.godRays ? 1 : 0,
      MOTION_BLUR: fx.motionBlur ? 1 : 0, MB_SAMPLES: P.mbSamples || 8, TONEMAP: settings.tonemap === 'agx' ? 1 : 0,
      DEBUG_VIEW: debugView, SCENE_INTEGRATION: fx.integrate ? 1 : 0, MAX_CASTERS,
    });
    setD(finalMat, { USE_FXAA: fx.fxaa ? 1 : 0, USE_CA: fx.chromatic ? 1 : 0, USE_GRAIN: fx.grain ? 1 : 0 });
  }
  applyDefines();

  // ---- sizing / dynamic resolution
  const buf = new THREE.Vector2();
  let W = 1, H = 1, iw = 1, ih = 1;
  let scale = quality.renderScale || 1;
  const minScale = quality.minRenderScale || 0.6;
  const maxScale = quality.maxRenderScale || 1;
  const dynEnabled = !ctx.capture && quality.dynamicRes !== false;

  function allocate() {
    renderer.getDrawingBufferSize(buf);
    W = Math.max(1, buf.x); H = Math.max(1, buf.y);
    iw = Math.max(1, Math.round(W * scale)); ih = Math.max(1, Math.round(H * scale));
    sceneRT.setSize(iw, ih);
    ldrA.setSize(iw, ih);
    ldrB.setSize(iw, ih);
    if (fx.smaa) smaa.setSize(iw, ih);
    const aw = Math.max(1, iw >> 1), ah = Math.max(1, ih >> 1);
    aoA.setSize(aw, ah); aoB.setSize(aw, ah);
    const rd = P.rayDiv || 2;
    raysA.setSize(Math.max(1, Math.round(iw / rd)), Math.max(1, Math.round(ih / rd)));
    raysB.setSize(raysA.width, raysA.height);
    const bs = P.bloomStart || 2;
    let bw = Math.max(1, Math.round(iw / bs)), bh = Math.max(1, Math.round(ih / bs));
    for (let i = 0; i < bloomLevels; i++) {
      bloomDown[i].setSize(bw, bh);
      if (i < bloomLevels - 1) bloomUp[i].setSize(bw, bh);
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    }
  }

  const dyn = { last: 0, acc: [], windowStart: 0, goodWindows: 0, cooldownUntil: 0, upBlockedUntil: 0, lastUpAt: -1e9, upFails: 0 };
  function updateDynRes() {
    if (!dynEnabled) return;
    const now = performance.now();
    if (dyn.last) {
      const d = now - dyn.last;
      if (d < 250) dyn.acc.push(d); // ignore hidden-tab gaps
    }
    dyn.last = now;
    if (!dyn.windowStart) dyn.windowStart = now;
    if (now - dyn.windowStart < 1000 || dyn.acc.length < 10) return;
    const budget = 1000 / (quality.targetFps || 60);
    const avg = dyn.acc.reduce((a, b) => a + b, 0) / dyn.acc.length;
    dyn.acc.length = 0;
    dyn.windowStart = now;
    let next = scale;
    if (avg > budget * 1.15 && now > dyn.cooldownUntil && scale > minScale) {
      next = Math.max(minScale, scale - (avg > budget * 1.5 ? 0.15 : 0.08));
      dyn.cooldownUntil = now + 1500;
      dyn.goodWindows = 0;
      if (now - dyn.lastUpAt < 4000) { dyn.upFails++; dyn.upBlockedUntil = now + 4000 * Math.pow(2, Math.min(dyn.upFails, 5)); }
    } else if (avg <= budget * 1.05) {
      dyn.goodWindows++;
      if (dyn.goodWindows >= 3 && now > dyn.upBlockedUntil && now > dyn.cooldownUntil && scale < maxScale) {
        next = Math.min(maxScale, scale + 0.05);
        dyn.lastUpAt = now; dyn.goodWindows = 0; dyn.cooldownUntil = now + 2000;
      }
    } else {
      dyn.goodWindows = 0;
    }
    next = Math.round(next * 20) / 20;
    if (Math.abs(next - scale) > 1e-3) { scale = next; allocate(); }
  }

  // ---- sun / camera state
  const sunWorld = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const curVP = new THREE.Matrix4();
  const prevVP = new THREE.Matrix4();
  const tmpMat = new THREE.Matrix4();
  const prevQuat = new THREE.Quaternion();
  const prevPos = new THREE.Vector3();
  let hasPrev = false, prevTime = 0;

  function sunState() {
    if (world && world.sunScreenTarget) sunWorld.copy(world.sunScreenTarget);
    else if (world && world.sun) sunWorld.copy(world.sun.position).normalize().multiplyScalar(1000).add(camera.position);
    else return { visible: 0 };
    tmpV.subVectors(sunWorld, camera.position).normalize();
    camera.getWorldDirection(camFwd);
    const cosA = camFwd.dot(tmpV);
    if (cosA <= 0.02) return { visible: 0 };
    // project the direction (distance-independent; works even beyond the far plane)
    sunNdc.copy(camera.position).addScaledVector(tmpV, 10).project(camera);
    const edge = Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y));
    const visible = smoothstep(0.02, 0.3, cosA) * (1 - smoothstep(1.0, 1.6, edge));
    return { visible, u: sunNdc.x * 0.5 + 0.5, v: sunNdc.y * 0.5 + 0.5 };
  }

  // Contact-shadow casters: the knight, live enemies, the boss. Read-only lookups on the game
  // objects main.js exposes; post.setCasters(fn) can replace this (fn(out: Vector4[]) -> count).
  let casterFn = null;
  function gatherCasters(out) {
    for (const v of out) v.set(0, 0, 0, 0);
    stats.casters = 0;
    if (casterFn) { casterFn(out); return; }
    const G = typeof window !== 'undefined' ? window.__game : null;
    if (!G) return;
    let n = 0;
    const put = (x, y, z, r) => { if (n < out.length) { out[n++].set(x, y, z, r); stats.casters = n; } };
    const pl = G.player && G.player.position;
    if (pl) put(pl.x, pl.y, pl.z, 0.8);
    const game = G.game;
    try {
      const boss = game && game.bossActiveOrDying && game.bossActiveOrDying();
      if (boss && boss.root && boss.root.visible !== false) { const p = boss.root.position; put(p.x, p.y, p.z, 3.0); }
      const list = game && game.enemies && game.enemies.list;
      if (list && (!game.root || game.root.visible !== false)) {
        for (const e of list) if (e.alive && e.state !== 'dying' && e.state !== 'none') put(e.x, e.y, e.z, 0.7 * (e.scale || 1));
      }
    } catch { /* game layer optional */ }
  }

  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); quad.render(renderer); };
  const setV3 = (u, a) => u.value.set(a[0], a[1], a[2]);

  const stats = { scale, sceneCalls: 0, sceneTris: 0, postCalls: 0, tier: quality.tier, fx, msaa };
  ctx.renderStats = stats;

  // Grade-exempt subjects: the boss (gold wings / trim must stay bright against the dark sky) is
  // found through the game objects main.js exposes and its opaque materials are tagged once (and
  // re-checked now and then for meshes added later). Other tracks can call post.markGradeExempt.
  let exemptRoot = null, exemptTick = 0;
  function autoExempt() {
    if (!fx.integrate) return;
    const G = typeof window !== 'undefined' ? window.__game : null;
    const root = G && G.game && G.game.boss && G.game.boss.root;
    if (!root) return;
    if (root !== exemptRoot || (++exemptTick % 120) === 0) { exemptRoot = root; markGradeExempt(root); }
  }

  // Alpha-to-coverage for alpha-tested opaque materials (barley cards, foliage) when MSAA is on:
  // smooth card edges instead of alpha-test stair steps. Materials carrying a grade mask (knight,
  // boss) are skipped: their alpha output is the mask. Re-scanned now and then for new materials.
  let a2cTick = 0;
  const a2cSeen = new WeakSet();
  function applyA2C() {
    if (!msaa || (a2cTick++ % 240) !== 0) return;
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (a2cSeen.has(m)) continue;
        a2cSeen.add(m);
        if (!(m.alphaTest > 0) || m.transparent || m.alphaToCoverage || m.isShaderMaterial || m.isRawShaderMaterial) continue;
        if (m.userData.gradeMask !== undefined) continue;
        m.alphaToCoverage = true; m.userData.a2c = true; m.needsUpdate = true;
        // materials that replace three's alpha test with their own hard discard (the barley) get
        // the same coverage ramp three uses for alpha-to-coverage, so their edges resolve too
        const prevCompile = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
        m.onBeforeCompile = function (sh, r) {
          if (prevCompile) prevCompile.call(this, sh, r);
          sh.fragmentShader = sh.fragmentShader.replace(/if\s*\(\s*diffuseColor\.a\s*<\s*([0-9.]+)\s*\)\s*discard;/g,
            (_, t) => `{ float a2cW = max(fwidth(diffuseColor.a), 1e-4); diffuseColor.a = smoothstep(${t} - 0.5 * a2cW, ${t} + 0.5 * a2cW, diffuseColor.a); if (diffuseColor.a <= 0.0) discard; }`);
        };
        m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|a2c'; };
      }
    });
  }

  function render(dt) {
    renderer.info.reset();
    updateDynRes();
    autoExempt();
    applyA2C();
    const s = settings;
    const prevTarget = renderer.getRenderTarget();

    // 1) scene → HDR
    renderer.setRenderTarget(sceneRT);
    if (!renderer.autoClear) renderer.clear();
    renderer.render(scene, camera);
    stats.sceneCalls = renderer.info.render.calls;
    stats.sceneTris = renderer.info.render.triangles;

    const near = camera.near, far = camera.far;

    // 2) AO
    if (fx.ao) {
      const u = gtaoMat.uniforms;
      u.resolution.value.set(aoA.width, aoA.height);
      u.cameraNear.value = near; u.cameraFar.value = far;
      u.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      u.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
      u.cameraWorldMatrix.value.copy(camera.matrixWorld);
      u.radius.value = s.aoRadius;
      u.thickness.value = s.aoThickness;
      pass(gtaoMat, aoA);
      const b = aoBlurMat.uniforms;
      b.cameraNear.value = near; b.cameraFar.value = far;
      b.tAO.value = aoA.texture; b.dir.value.set(1 / aoA.width, 0); b.fade.value.set(0, 0); pass(aoBlurMat, aoB);
      b.tAO.value = aoB.texture; b.dir.value.set(0, 1 / aoA.height); b.fade.value.set(s.aoFadeStart, s.aoFadeEnd); pass(aoBlurMat, aoA);
    }

    // 3) bloom
    if (fx.bloom) {
      bloomPreMat.uniforms.texel.value.set(1 / iw, 1 / ih);
      bloomPreMat.uniforms.threshold.value = s.bloomThreshold;
      bloomPreMat.uniforms.knee.value = s.bloomKnee;
      pass(bloomPreMat, bloomDown[0]);
      for (let i = 1; i < bloomLevels; i++) {
        const src = bloomDown[i - 1];
        bloomDownMat.uniforms.tSrc.value = src.texture;
        bloomDownMat.uniforms.texel.value.set(1 / src.width, 1 / src.height);
        pass(bloomDownMat, bloomDown[i]);
      }
      let low = bloomDown[bloomLevels - 1];
      bloomUpMat.uniforms.scatter.value = s.bloomScatter;
      for (let i = bloomLevels - 2; i >= 0; i--) {
        bloomUpMat.uniforms.tLow.value = low.texture;
        bloomUpMat.uniforms.tHigh.value = bloomDown[i].texture;
        bloomUpMat.uniforms.texel.value.set(1 / low.width, 1 / low.height);
        pass(bloomUpMat, bloomUp[i]);
        low = bloomUp[i];
      }
      cu.tBloom.value = low.texture;
    }

    // 4) god rays from the black sun
    let raysVis = 0;
    if (fx.godRays) {
      const sun = sunState();
      raysVis = sun.visible;
      if (raysVis > 0.002) {
        const m = raysMaskMat.uniforms;
        m.sunUv.value.set(sun.u, sun.v);
        m.aspect.value = iw / ih;
        m.cameraNear.value = near; m.cameraFar.value = far;
        m.threshold.value = s.raysThreshold;
        m.radius.value = s.raysRadius;
        pass(raysMaskMat, raysA);
        // long span then short span (= one sample step of the first) → raySamples² taps
        const b1 = raysBlurMat.uniforms;
        const r1 = Math.pow(Math.max(0.01, 1 - s.raysLength), 1 / raySamples);
        b1.tSrc.value = raysA.texture; b1.sunUv.value.set(sun.u, sun.v); b1.ratio.value = r1; b1.decay.value = s.raysDecay; b1.seed.value = 0; b1.falloff.value = 0;
        pass(raysBlurMat, raysB);
        const b2 = raysBlurMat2.uniforms;
        b2.tSrc.value = raysB.texture; b2.sunUv.value.set(sun.u, sun.v); b2.ratio.value = Math.pow(r1, 1 / raySamples); b2.decay.value = 1.0; b2.seed.value = 71; b2.aspect.value = iw / ih; b2.falloff.value = s.raysFalloff;
        pass(raysBlurMat2, raysA);
        cu.tRays.value = raysA.texture;
      }
    }

    // 5) camera motion blur parameters (sim-time based → deterministic in capture)
    camera.updateMatrixWorld();
    curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let mb = 0;
    if (fx.motionBlur && hasPrev) {
      const elapsed = ctx.time - prevTime;
      if (elapsed > 1e-5) {
        const ang = 2 * Math.acos(Math.min(1, Math.abs(camera.quaternion.dot(prevQuat))));
        const angSpeed = ang / elapsed;
        const lin = camera.position.distanceTo(prevPos);
        // Camera cut / teleport / too far apart to reproject linearly → no smear.
        const cut = ang > 0.6 || lin > 4 || angSpeed > 18;
        if (!cut) mb = (s.mbShutter / 60 / elapsed) * smoothstep(0.5, 2.2, angSpeed);
      }
      cu.reproj.value.copy(prevVP).multiply(tmpMat.copy(curVP).invert());
    }
    if (fx.motionBlur) {
      prevVP.copy(curVP); prevQuat.copy(camera.quaternion); prevPos.copy(camera.position); prevTime = ctx.time; hasPrev = true;
    }

    // 6) composite (tonemap + grade) → LDR
    cu.aoStrength.value = s.aoStrength;
    cu.bloomStrength.value = s.bloomStrength;
    cu.raysStrength.value = s.raysStrength * raysVis;
    setV3(cu.raysTint, s.raysTint);
    cu.raysAirDist.value = s.raysAirDist;
    cu.cameraNear.value = near; cu.cameraFar.value = far;
    cu.hueProtect.value = s.hueProtect;
    cu.exposure.value = s.exposure * (renderer.toneMappingExposure || 1);
    setV3(cu.whiteBalance, s.whiteBalance);
    setV3(cu.lift, s.lift); setV3(cu.gammaAdj, s.gamma); setV3(cu.gain, s.gain);
    setV3(cu.shadowTint, s.shadowTint); setV3(cu.highlightTint, s.highlightTint);
    cu.splitStrength.value = s.splitStrength;
    cu.saturation.value = s.saturation; cu.highlightSat.value = s.highlightSat; cu.contrast.value = s.contrast;
    cu.mbAmount.value = mb; cu.mbMax.value = s.mbMax;
    if (fx.integrate) {
      cu.invViewProj.value.copy(curVP).invert();
      gatherCasters(cu.casters.value);
      cu.contactStrength.value = s.contactStrength;
      if (world && world.sun) { tmpV.copy(world.sun.position).sub(world.sun.target ? world.sun.target.position : tmpV.set(0, 0, 0)).normalize(); cu.casterOffset.value.set(-tmpV.x, -tmpV.z).normalize(); }
      cu.fieldDesat.value = s.fieldDesat; cu.fieldDarken.value = s.fieldDarken; cu.fieldHi.value = s.fieldHi;
      setV3(cu.hazeColor, s.hazeColor); cu.hazeAmount.value = s.hazeAmount; cu.hazeRange.value.set(s.hazeStart, s.hazeEnd);
      cu.heroLift.value = s.heroLift; cu.nightDarken.value = s.nightDarken; cu.nightKnee.value = s.nightKnee;
    }
    pass(compositeMat, ldrA);

    // 7) AA
    let src = ldrA;
    if (fx.smaa) { smaa.render(renderer, ldrB, ldrA); src = ldrB; }

    // 8) final → canvas
    fu.tDiffuse.value = src.texture;
    fu.resolution.value.set(1 / iw, 1 / ih);
    fu.screenSize.value.set(W, H);
    fu.caAmount.value = s.chromatic;
    fu.vignette.value = fx.vignette ? s.vignette : 0;
    fu.grainAmount.value = s.grain;
    fu.grainSeed.value = (ctx.time * 60.0) % 1024;
    pass(finalMat, null);
    renderer.setRenderTarget(prevTarget);

    stats.scale = scale;
    stats.postCalls = renderer.info.render.calls - stats.sceneCalls;
  }
  function setSize() { allocate(); }
  allocate();

  return {
    render,
    setSize,
    settings,
    fx,
    stats,
    /** Toggle an effect at runtime: post.setEffect('ao', false). */
    setEffect(name, on) {
      if (!(name in fx)) return;
      fx[name] = !!on;
      if (name === 'smaa' && on) fx.fxaa = false;
      if (name === 'fxaa' && on) fx.smaa = false;
      applyDefines();
      allocate();
    },
    setCasters(fn) { casterFn = fn; },
    /** Keep an object's opaque materials out of the scene grade (boss, set pieces). See gradeMask.js. */
    markGradeExempt(object3D, opts) { return markGradeExempt(object3D, opts); },
    setTonemap(kind) { settings.tonemap = kind; applyDefines(); },
    get renderScale() { return scale; },
    dispose() {
      [sceneRT, ldrA, ldrB, aoA, aoB, raysA, raysB, ...bloomDown, ...bloomUp].forEach((r) => r.dispose());
      [gtaoMat, aoBlurMat, bloomPreMat, bloomDownMat, bloomUpMat, raysMaskMat, raysBlurMat, raysBlurMat2, compositeMat, finalMat].forEach((m) => m.dispose());
      smaa.dispose(); quad.dispose();
    },
  };
}
