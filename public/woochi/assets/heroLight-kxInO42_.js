import{Yt as e,_ as t,it as n}from"./index-BZHtzLCi.js";var r={W_Persimmon:{rim:.7,sheen:0,rimMax:.24,fill:1.85,wrap:.36,spec:.28,shade:0,trans:0},W_Dugeon:{rim:.94,sheen:0,rimMax:.32,fill:1.5,wrap:.36,spec:.19,shade:0,trans:.015},W_Ramie:{rim:1.05,sheen:0,rimMax:.32,fill:1.35,wrap:.35,spec:.2,shade:0,trans:.025},M_Armor:{rim:.6,sheen:0,rimMax:.1,specMax:.3,envMax:.4,rimTint:[.07,.08,.11],fill:.22,wrap:.15,spec:1.2,shade:0,trans:0},M_Gold:{rim:.5,sheen:0,rimMax:.6,fill:.35,wrap:.2,spec:1,shade:0,trans:0},M_Cloth:{rim:1.3,sheen:0,rimMax:.45,fill:.95,wrap:.1,spec:0,shade:0,trans:.05},M_Plume:{rim:.3,sheen:0,rimMax:.6,fill:.35,wrap:.35,spec:0,shade:1,tint:.62,trans:.1},M_Visor:null},i={rim:.9,sheen:0,rimMax:.6,fill:.6,wrap:.3,spec:.6,shade:0,trans:0},a={rimColor:[1,.84,.6],rimIntensity:11,rimPower:2.5,fillColor:[.74,.8,1],fillIntensity:.4,fillDir:[-.45,.55,.7],visorEmissive:3};function o(o,{world:s,character:c,camera:l}){l||=o.camera;let u={...a};o.quality?.isMobile&&c.root.name===`Woochi`&&(u.fillIntensity=.78,u.rimPower=2);let d={uHeroRimDir:{value:new e(0,0,-1)},uHeroRimColor:{value:new t},uHeroRimPower:{value:u.rimPower},uHeroFillDir:{value:new e},uHeroFillColor:{value:new t},uHeroDbg:{value:Number(o.params&&o.params.get&&o.params.get(`herodbg`))||0}},f=new Set;function p(e){if(!e||f.has(e)||!(e.isMeshStandardMaterial||e.isMeshPhysicalMaterial))return;f.add(e),e.userData.gradeMask=0;let t=e.name in r?r[e.name]:i;if(!t){e.name===`M_Visor`&&(e.emissiveIntensity=u.visorEmissive);return}let n=e.onBeforeCompile,a=e.customProgramCacheKey;t.tint&&e.color&&e.color.setScalar(t.tint);let o=e=>Number(e).toFixed(3);e.onBeforeCompile=(r,i)=>{n&&n.call(e,r,i),Object.assign(r.uniforms,d),r.fragmentShader=r.fragmentShader.replace(`void main() {`,`
uniform vec3 uHeroRimDir;
uniform vec3 uHeroRimColor;
uniform float uHeroRimPower;
uniform vec3 uHeroFillDir;
uniform vec3 uHeroFillColor;
uniform float uHeroDbg;
void main() {`).replace(`#include <lights_physical_fragment>`,`#include <lights_physical_fragment>
#ifdef SPEC_AA_GLOBAL
float saVar = specAAVar;   // global specular AA (specAA.js) already widened the roughness
#else
vec3 saDx = dFdx(normal), saDy = dFdy(normal);
float saVar = 0.5 * (dot(saDx, saDx) + dot(saDy, saDy));
#endif
vec3 saGx = dFdx(nonPerturbedNormal), saGy = dFdy(nonPerturbedNormal);
// sub-pixel geometry (rivets, mail rings): curvature per pixel of the interpolated normal
float saGeo = 0.5 * (dot(saGx, saGx) + dot(saGy, saGy));
#ifndef SPEC_AA_GLOBAL
material.roughness = min(sqrt(sqrt(pow(material.roughness, 4.0) + min(saVar, 0.3))), 1.0);
#endif`).replace(`#include <lights_fragment_end>`,`#include <lights_fragment_end>
{
  float saDS = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
  reflectedLight.directSpecular *= min(1.0, ${o(t.specMax||1.2)} / max(saDS, 1e-4));
  float saIS = max(reflectedLight.indirectSpecular.r, max(reflectedLight.indirectSpecular.g, reflectedLight.indirectSpecular.b));
  reflectedLight.indirectSpecular *= min(1.0, ${o(t.envMax||1.5)} / max(saIS, 1e-4));
}`).replace(`#include <opaque_fragment>`,`
{
  // the stylised terms use a normal filtered toward the interpolated geometric normal where the
  // normal map varies faster than a pixel (rivets / mail), so they cannot sparkle there
  vec3 hN = normalize(mix(normal, nonPerturbedNormal, smoothstep(0.02, 0.4, saVar)));
  vec3 hV = normalize(vViewPosition);
  // abs: some cloth faces carry normals pointing away from their winding (N·V < 0 on a visible
  // face); a clamp would give them fresnel = 1 everywhere and a flat white rim panel
  float hNdV = min(abs(dot(hN, hV)), 1.0);
  // RIM: soft fresnel backlight × how much the normal leans toward the sun. Hue-preserving (tinted
  // by albedo / F0, so crimson cloth gets a deeper red-gold glow, never a grey/white wash).
  float hFres = pow(1.0 - hNdV, uHeroRimPower);
  float hSide = clamp(dot(hN, uHeroRimDir) * 0.7 + 0.3, 0.0, 1.0);
  // rim albedo from a coarse mip (bias +3): texel-scale detail (gold thread, rivets) must not turn
  // the grazing rim into single-pixel sparkles
#ifdef USE_MAP
  vec3 hAlb = diffuse * texture2D(map, vMapUv, 3.0).rgb;
#else
  vec3 hAlb = diffuse;
#endif
  vec3 hRimAlb = ${t.rimTint?`vec3(${t.rimTint.map(o).join(`, `)})`:`hAlb * (1.5 * (1.0 - metalnessFactor) + metalnessFactor) + 0.04 * (1.0 - metalnessFactor) + vec3(${o(t.sheen)} * metalnessFactor)`};
  vec3 hRim = uHeroRimColor * (hFres * hSide * ${o(t.rim)}) * hRimAlb;
  // soft ceiling on the rim's brightest channel (a luminance cap would let a red cloth rim reach
  // R >> 1 and clip to white): linear for a thin rim, asymptotic to rimMax on broad grazing panels
  float hRL = max(hRim.r, max(hRim.g, hRim.b)) / ${o(t.rimMax)};
  hRim *= inversesqrt(1.0 + hRL * hRL);
  // no rim on detail smaller than a pixel (it would crawl as single-pixel sparkles)
  hRim *= 1.0 - 0.9 * smoothstep(0.12, 0.6, saGeo + saVar);
  // FILL: soft camera-side key, mostly Lambert so cloth folds and plate facets shade
  float hNL = clamp(dot(hN, uHeroFillDir) * (1.0 - ${o(t.wrap)}) + ${o(t.wrap)}, 0.0, 1.0);
  vec3 hFill = uHeroFillColor * hNL * material.diffuseColor * ${o(t.fill)};
  // tight, energy-normalised glint on metal (dark steel stays dark, edges catch light)
  vec3 hR = reflect(-hV, hN);
  // (material.roughness is already widened by the specular-AA term below; peak clamped)
  float hPow = mix(6.0, 60.0, pow(1.0 - material.roughness, 2.0));
  float hSp = pow(clamp(dot(hR, uHeroFillDir), 0.0, 1.0), hPow) * (hPow + 2.0) / 8.0;
  vec3 hSpec = uHeroFillColor * min(hSp, 2.0) * material.specularColor * ${o(t.spec)} / (1.0 + 8.0 * saVar);
#if ${+!!t.shade}
  // plume: soft self-shadow — undersides and strands facing away from the light sit darker
  vec3 hNw = inverseTransformDirection(hN, viewMatrix);
  outgoingLight *= mix(0.55, 1.0, clamp(hNw.y * 0.5 + 0.55, 0.0, 1.0));
#endif
  // TRANSMISSION: thin strands / cloth glow warm when looking toward the sun through them
  float hBack = pow(clamp(dot(-hV, uHeroRimDir), 0.0, 1.0), 3.0);
  vec3 hTrans = uHeroRimColor * hBack * material.diffuseColor * ${o(t.trans)} * (0.4 + 0.6 * hFres);
  vec3 hAdd = hRim + hFill + hSpec + hTrans;
  if (uHeroDbg > 0.5) outgoingLight = uHeroDbg < 1.5 ? hRim + hTrans : uHeroDbg < 2.5 ? hFill + hSpec : outgoingLight;
  else outgoingLight += hAdd;
}
#include <opaque_fragment>`).replace(`#include <dithering_fragment>`,`#include <dithering_fragment>
	gl_FragColor.a = 0.0;`)},e.customProgramCacheKey=()=>(a?a.call(e):``)+`|heroLight:`+e.name,e.needsUpdate=!0}let m=c&&c.root;m&&m.traverse(e=>{e.isMesh&&(Array.isArray(e.material)?e.material:[e.material]).forEach(p)});let h=new e;function g(){s&&s.sun?(h.copy(s.sun.position),s.sun.target&&h.sub(s.sun.target.position)):s&&s.sunScreenTarget?h.copy(s.sunScreenTarget):h.set(.1,.25,-1),h.normalize(),l.updateMatrixWorld();let e=l.matrixWorldInverse;d.uHeroRimDir.value.copy(h).transformDirection(e);let t=n.smoothstep(-d.uHeroRimDir.value.z,-.3,.6),r=u.rimIntensity*(.25+.75*t);d.uHeroRimColor.value.setRGB(u.rimColor[0],u.rimColor[1],u.rimColor[2]).multiplyScalar(r),d.uHeroRimPower.value=u.rimPower,d.uHeroFillDir.value.set(u.fillDir[0],u.fillDir[1],u.fillDir[2]).normalize(),d.uHeroFillColor.value.setRGB(u.fillColor[0],u.fillColor[1],u.fillColor[2]).multiplyScalar(u.fillIntensity)}g();let _={update:g,settings:u,materials:f};return o.heroLight=_,_}export{o as createHeroLight};