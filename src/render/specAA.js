// Global shading anti-aliasing (RENDER track): patches three's shader chunks once, before any
// program compiles (createPost runs before renderer.compile), so EVERY MeshStandard / Physical
// material and every directional shadow lookup gets it without per-material work.
//
//  - specular AA (Kaplanyan & Hoffman 2016 / Toksvig-style): roughness is widened by the
//    screen-space variance of the *shading* normal (normal maps included; three already widens by
//    the geometric normal only). Derivatives feed roughness only; shading keeps interpolated normals,
//    so no faceting. Exposes `float specAAVar` for later patches (heroLight).
//  - specular peak clamp: hue-preserving ceiling on direct specular (single-pixel white glints off
//    the low sun on thin plate edges / rivets).
//  - directional shadow PCF: more Vogel-disk taps over a wider radius on high tier, with a fixed
//    (not per-pixel IGN-rotated) pattern, so alpha-tested barley shadows resolve to soft edges
//    instead of stair-stepped zig-zags and dotted noise (med keeps three's 5 taps).
//
// export function installShadingAA({ shadowTaps, shadowRadiusScale, specPeak }) — idempotent.
import * as THREE from 'three';

let installed = false;

export function installShadingAA({ shadowTaps = 5, shadowRadiusScale = 1, specPeak = 4.0 } = {}) {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;

  // 1) specular AA on the PBR roughness (after three's own geometric widening)
  const lp = C.lights_physical_fragment;
  const anchor = 'material.roughness = min( material.roughness, 1.0 );';
  if (lp.includes(anchor)) {
    C.lights_physical_fragment = lp.replace(anchor, `${anchor}
#define SPEC_AA_GLOBAL
vec3 specAADx = dFdx( normal ), specAADy = dFdy( normal );
float specAAVar = 0.5 * ( dot( specAADx, specAADx ) + dot( specAADy, specAADy ) );
material.roughness = min( sqrt( sqrt( pow4( material.roughness ) + min( specAAVar, 0.3 ) ) ), 1.0 );`);
  } else console.warn('[specAA] lights_physical_fragment anchor not found; specular AA off');

  // 2) specular peak clamp (direct light only; IBL is already prefiltered)
  C.lights_fragment_end = C.lights_fragment_end + `
#if defined( PHYSICAL ) || defined( STANDARD )
{
	float specAAPeak = max( reflectedLight.directSpecular.r, max( reflectedLight.directSpecular.g, reflectedLight.directSpecular.b ) );
	reflectedLight.directSpecular *= min( 1.0, ${Number(specPeak).toFixed(2)} / max( specAAPeak, 1e-4 ) );
}
#endif
`;

  // 3) wider, denser hardware-PCF for directional/spot shadows (sampler2DShadow path)
  if (shadowTaps > 5 || shadowRadiusScale !== 1) {
    const sp = C.shadowmap_pars_fragment;
    const re = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/;
    const n = Math.max(5, shadowTaps | 0);
    if (re.test(sp)) {
      C.shadowmap_pars_fragment = sp.replace(re, `shadow = 0.0;
				radius *= ${Number(shadowRadiusScale).toFixed(2)};
				for ( int i = 0; i < ${n}; i ++ ) {
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${n}, 0.7 ) * radius, shadowCoord.z ) );
				}
				shadow *= ${(1 / n).toFixed(6)};`);
    } else console.warn('[specAA] shadow PCF block not found; shadow filter unchanged');
  }
}
