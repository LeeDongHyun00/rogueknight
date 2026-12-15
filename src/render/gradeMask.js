// Grade mask (RENDER track): opaque materials tag their pixels in the HDR scene target's alpha so
// the post composite can keep the scene-integration grade (field desaturation, night darkening,
// haze, contact shadows) off hero subjects.
//
//   alpha >= 0.75  graded scene (default for every opaque material; alpha-to-coverage edges of
//                  barley resolve to >= 0.75 under 4x MSAA, so they stay graded)
//   alpha 0.375 GRADE_EXEMPT: untouched by the scene grade (the boss: its gold must read bright)
//   alpha 0.0  GRADE_HERO:   exempt + hero lift (the knight; written by heroLight.js)
//
// export function markGradeExempt(object3D, { level } = {}) -> number of materials patched
// Any track can call it (also available as post.markGradeExempt). Patches are chained onto any
// existing onBeforeCompile / customProgramCacheKey, applied once per material, and only to opaque,
// non-alpha-to-coverage built-in materials (transparent blending uses alpha as its blend factor).
// Cost: one extra instruction in the patched fragment shaders; no passes, no draw calls.

export const GRADE_HERO = 0.0;
export const GRADE_EXEMPT = 0.375;

export function patchGradeMaterial(m, level = GRADE_EXEMPT) {
  if (!m || m.transparent || m.alphaToCoverage || m.userData.a2c || m.isShaderMaterial || m.isRawShaderMaterial) return false;
  if (m.userData.gradeMask !== undefined) return false;
  m.userData.gradeMask = level;
  const prevCompile = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  const a = Number(level).toFixed(3);
  m.onBeforeCompile = function (sh, r) {
    if (prevCompile) prevCompile.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n\tgl_FragColor.a = ${a};`);
  };
  m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|grade:' + a; };
  m.needsUpdate = true;
  return true;
}

export function markGradeExempt(object3D, { level = GRADE_EXEMPT } = {}) {
  let n = 0;
  if (!object3D || !object3D.traverse) return n;
  object3D.traverse((o) => {
    if (!(o.isMesh || o.isSkinnedMesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (patchGradeMaterial(m, level)) n++;
  });
  return n;
}
