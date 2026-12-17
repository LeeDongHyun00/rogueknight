import{A as e,At as t,D as n,E as r,Et as i,Ft as a,I as o,Jt as s,Kt as c,L as l,Mt as u,N as d,Nt as f,Ot as p,P as m,Pt as h,R as g,Rt as _,St as v,T as y,Tt as b,Ut as x,W as S,Wt as C,X as w,Xt as T,Y as E,Yt as D,_ as O,a as k,at as A,b as j,bt as M,ct as ee,d as N,dt as te,f as P,g as ne,h as re,it as ie,j as ae,jt as oe,k as F,lt as se,m as ce,ot as I,p as le,pt as ue,r as de,st as L,u as R,w as fe,x as pe,xt as me,y as he,zt as ge}from"./index-BZHtzLCi.js";import{n as _e,t as ve}from"./BufferGeometryUtils-BkvotbCV.js";var ye=Math.PI/180,be=14*ye,xe=7*ye,z=new D(Math.sin(xe)*Math.cos(be),Math.sin(be),-Math.cos(xe)*Math.cos(be)).normalize(),Se=.04,Ce=new s(.42,-.9).normalize(),we={x:-4.3,z:34},Te=Math.PI,B={x:0,z:-62,r:18,paveR:20.5},V={x0:-15,x1:15,z0:-100,z1:-80,h:1.6},H={x0:-3.6,x1:3.6,z0:-80,z1:-75.4,n:11},U={cx:0,cz:-90,floorH:.12,hx:9,hz:5,colsX:[-8,-4,0,4,8],colsZ:[-4,0,4]},Ee=B.z+B.r-1,De=1.55;function W(e){let t=ie.clamp((e-Ee)/22,0,1);return(1.7*Math.sin(e*.043+.5)+.6*Math.sin(e*.11))*t}var Oe={minX:-120,maxX:120,minZ:-140,maxZ:120},ke=2.75,G={skyTop:1777971,storm:3817301,horizon:0xf2a65a,horizonHot:0xffd59a,corona:0xffcf6b,barleyRipe:0xc9a24a,barleyTip:0xf0d68a,barleyShadow:7035434,barleyBase:5791802,granite:9276035,graniteDark:4868684,tile:3883080,red:9317154,green:3107669,blue:2838394};function K(e,t=1){let n=new O(e);return[n.r*t,n.g*t,n.b*t]}function q(e){return`vec3(${e.map(e=>e.toFixed(5)).join(`, `)})`}var Ae={nx:5,bay:3.3,nz:2,dbay:3,toe:1.5,margin:1.6,P:1,steps:5,colH:3.6,eave:2.1,lift:1.2,ridge:4.2},J={hongsal:{z:58},iljumun:{z:90},jeongja:{x:46,z:116,r:7,rot:-.55},village:{x:-62,z:182,r:34},precinct:{z:-6,x0:-27,x1:27,zBack:-42.81,GW:3.6},hallL:{x:-19.5,z:-24,rot:Math.PI/2,...Ae,glow:1.25,pats:[[1,2],[0,3],[2,2],[0,3],[1,2]]},hallR:{x:20.5,z:-30.5,rot:-Math.PI/2,...Ae,glow:1.2,pats:[[0,2],[3,3],[1,2],[3,3],[0,2]]},midJeongja:{x:-13.5,z:9,rot:Math.PI/2,wall:{x:-20,z0:16,x1:-13,z1:-5.69}},frameWall:{x:6.8,z:12.5,ax:4.5,az:18.19},hallB:{x:25,z:80,rot:Math.PI,wx:13.5,wz:11,...Ae,glow:1.1,pats:[[2,2],[0,3],[1,2],[0,3],[2,2]]},farRoofs:[[-70,-178,.2,7,4.5],[-38,-198,-.1,9,5.5],[-50,-190,.05,5,3.5],[55,-186,.15,8,5],[92,-162,-.4,6,4],[-16,-222,0,10,6],[146,-84,1.3,7,4.5],[-146,-64,-1.4,7,4.5],[-108,-152,.5,6,4],[-150,20,-1.5,6,4]]};function je(e,t){let n=Math.imul(e|0,374761393)+Math.imul(t|0,668265263);return n=Math.imul(n^n>>>13,0x4bf19f61),n^=n>>>16,(n>>>0)/4294967296}var Me=e=>e*e*(3-2*e);function Y(e,t){let n=Math.floor(e),r=Math.floor(t),i=Me(e-n),a=Me(t-r),o=je(n,r),s=je(n+1,r),c=je(n,r+1),l=je(n+1,r+1);return o+(s-o)*i+(c-o)*a+(o-s-c+l)*i*a}function Ne(e,t,n=4){let r=0,i=.5,a=1,o=0;for(let s=0;s<n;s++)r+=i*Y(e*a+s*17.1,t*a-s*9.7),o+=i,i*=.5,a*=2.03;return r/o}function Pe(e,t,n=4){let r=0,i=.5,a=1,o=0;for(let s=0;s<n;s++){let n=1-Math.abs(Y(e*a+s*31.7,t*a)*2-1);r+=i*n*n,o+=i,i*=.5,a*=2.1}return r/o}var X=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)},Fe=(e,t,n)=>e+(t-e)*n,Ie=`
float wHash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(wHash12(i), wHash12(i+vec2(1.0,0.0)), u.x), mix(wHash12(i+vec2(0.0,1.0)), wHash12(i+vec2(1.0,1.0)), u.x), u.y); }
float wFbm(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++){ s += a * wNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.13; a *= 0.5; } return s / 0.96875; }
float wFbm3(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 3; i++){ s += a * wNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.13; a *= 0.5; } return s / 0.875; }
`,Le={cool:K(5134196,.92),warm:K(0xc98f5e,.62),hot:K(G.horizonHot,.75),density:.0014,heightDensity:.0026,heightBase:2,heightFalloff:.06,maxAmount:.985},Re=`
#ifndef WORLD_ATMOS
#define WORLD_ATMOS
const vec3 SUN_DIR = ${q([z.x,z.y,z.z])};
const vec2 WIND_DIR = vec2(${Ce.x.toFixed(5)}, ${Ce.y.toFixed(5)});
const float GUST_SPEED = ${5 .toFixed(3)};
const vec3 FOG_COOL = ${q(Le.cool)};
const vec3 FOG_WARM = ${q(Le.warm)};
const vec3 FOG_HOT = ${q(Le.hot)};
${Ie}
// 0..1 gust strength field that travels with the wind: broad patches + rolling bands.
float windGust(vec2 p, float t){
  vec2 q = p - WIND_DIR * (t * GUST_SPEED);
  float n = wNoise(q * 0.035) * 0.62 + wNoise(q * 0.09 + 5.7) * 0.38;
  float band = 0.5 + 0.5 * sin(dot(q, WIND_DIR) * 0.21 + n * 5.0);
  return smoothstep(0.32, 0.78, n) * (0.35 + 0.65 * band);
}
// Large-scale albedo variation of the crop: darker damp patches and faint furrow rows (shared by the
// stalks and the ground carpet so near and far agree).
float fieldPatch(vec2 p){
  float n = wNoise(p * 0.022 + 3.7) * 0.6 + wNoise(p * 0.061 - 1.3) * 0.4;
  float fur = 0.5 + 0.5 * sin(dot(p, vec2(0.83, 0.55)) * 1.9 + wNoise(p * 0.04) * 4.0);
  return mix(0.74, 1.14, smoothstep(0.28, 0.72, n)) * (0.95 + 0.1 * fur); // mean ~1: value variation, not a darken
}
// Slowly drifting cloud shadows on the ground (0 = shadowed, 1 = sunlit).
float cloudShadow(vec2 p, float t){
  vec2 q = (p + vec2(0.0, 77.0)) * 0.011 - vec2(0.6, -0.35) * t * 0.012; // offset: spawn starts in sunlight
  float n = wNoise(q) * 0.65 + wNoise(q * 2.3 + 4.0) * 0.35;
  return smoothstep(0.38, 0.62, n);
}
// Distant crop seen with the sun behind the viewer sits in the valley's evening shade: it steps down in value
// so field, architecture and woods separate instead of a bright stripe (shared by stalks and ground carpet).
float farFieldDim(vec3 wp, vec3 cam){
  vec2 r = wp.xz - cam.xz;
  float d = length(r);
  float ph = 0.5 + 0.5 * dot(r / max(d, 1e-3), normalize(SUN_DIR.xz));
  return mix(1.0, 0.62, smoothstep(25.0, 140.0, d) * (1.0 - ph * ph));
}
// Colour of the haze / horizon seen along direction d (linear, HDR).
vec3 hazeColor(vec3 d){
  vec2 hz = normalize(d.xz + vec2(1e-5));
  float az = max(dot(hz, normalize(SUN_DIR.xz)), 0.0);
  float s = max(dot(d, SUN_DIR), 0.0);
  vec3 c = mix(FOG_COOL, FOG_WARM, pow(az, 2.2));
  c += FOG_HOT * (pow(s, 40.0) * 0.8 + pow(s, 8.0) * 0.25);
  return c;
}
// Mid-ground haze: cool blue-grey, only faintly warm toward the sun (silhouettes stay dark and layered).
vec3 hazeNearColor(vec3 d){
  vec2 hz = normalize(d.xz + vec2(1e-5));
  float az = max(dot(hz, normalize(SUN_DIR.xz)), 0.0);
  return mix(FOG_COOL, FOG_WARM * 0.75, pow(az, 4.0) * 0.45);
}
#endif
`,ze=`
#ifdef USE_FOG
varying float vFogDepth;
varying vec3 vFogWorldPos;
#endif
`,Be=`
#ifdef USE_FOG
vFogDepth = - mvPosition.z;
vFogWorldPos = cameraPosition + transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz );
#endif
`,Ve=`
#ifdef USE_FOG
uniform vec3 fogColor;
varying float vFogDepth;
varying vec3 vFogWorldPos;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear;
uniform float fogFar;
#endif
${Re}
float worldFogAmount(vec3 wp){
  vec3 r = wp - cameraPosition;
  float dist = length(r);
  float ry = r.y * ${Le.heightFalloff.toFixed(4)};
  float hf = ${Le.heightDensity.toFixed(5)} * exp(-(cameraPosition.y - ${Le.heightBase.toFixed(2)}) * ${Le.heightFalloff.toFixed(4)});
  float heightTerm = hf * dist * (abs(ry) > 1e-3 ? (1.0 - exp(-ry)) / ry : 1.0);
  #ifdef FOG_EXP2
  float dens = fogDensity;
  #else
  float dens = 1.0 / max(fogFar, 1.0);
  #endif
  float amt = min(1.0 - exp(-(dens * dist + heightTerm)), ${Le.maxAmount.toFixed(3)});
  // layered mist: three soft steps of low-lying haze (field -> architecture -> woods -> mountains), each
  // hugging the valley floor so a layer's base is veiled while its top stands out against the next
  {
    float hA = max(wp.y - 1.0, 0.0);
    float bands = 0.12 * smoothstep(14.0, 34.0, dist) * exp(-hA / 2.2) // ground mist under the mid-ground buildings
                + 0.2 * smoothstep(40.0, 72.0, dist) * exp(-hA / 6.0)
                + 0.24 * smoothstep(88.0, 135.0, dist) * exp(-hA / 15.0)
                + 0.26 * smoothstep(185.0, 280.0, dist) * exp(-hA / 40.0);
    amt = 1.0 - (1.0 - amt) * (1.0 - bands);
  }
  // phase: haze reads strongest looking into the sun, thinner with the sun behind the viewer
  vec2 hz = normalize(r.xz + vec2(1e-5));
  float ph = 0.5 + 0.5 * dot(hz, normalize(SUN_DIR.xz));
  amt *= mix(0.72, 1.0, ph * ph);
  #ifdef FOG_SCALE
  amt *= FOG_SCALE;
  #endif
  #ifdef FOG_EXTRA
  amt = clamp(amt + FOG_EXTRA, 0.0, ${Le.maxAmount.toFixed(3)});
  #endif
  return amt;
}
vec3 applyWorldFog(vec3 col){
  vec3 r = vFogWorldPos - cameraPosition;
  vec3 d = normalize(r);
  // fogColor (scene.fog.color) acts as an overall brightness scale relative to the authored cool tone.
  float k = fogColor.g / ${Le.cool[1].toFixed(5)};
  vec3 hc = mix(hazeNearColor(d), hazeColor(d), smoothstep(60.0, 520.0, length(r)));
  return mix(col, hc * k, worldFogAmount(vFogWorldPos));
}
#endif
`,He=!1;function Ue(e,t){if(t.fog=new e.FogExp2(new e.Color().setRGB(...Le.cool),Le.density),He)return;He=!0;let n=e.ShaderChunk;n.fog_pars_vertex=ze,n.fog_vertex=Be,n.fog_pars_fragment=Ve,n.fog_fragment=``,n.opaque_fragment+=`
#ifdef USE_FOG
gl_FragColor.rgb = applyWorldFog( gl_FragColor.rgb );
#endif
`}var We=`
varying vec3 vDir;
varying vec3 vClip;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vClip = p.xyw;
  gl_Position = p.xyww; // on the far plane: drawn only where nothing else is
}`,Ge=`
uniform float uTime;
uniform float uFieldLight;
uniform float uEnvPass; // 1 when rendering the environment map (no dithering, softer sun)
uniform vec3 uSunScr;   // sun position in NDC (xy) + 1 when it is in front of the camera
uniform vec2 uScrK;     // viewport aspect, tan(vfov / 2)
varying vec3 vDir;
varying vec3 vClip;
${Re}
const vec3 SKY_TOP = ${q(K(G.skyTop,1.25))};
const vec3 STORM = ${q(K(G.storm,1))};
const vec3 STORM_DARK = ${q(K(2304064,1))};
const vec3 AMBER = ${q(K(G.horizon,1))};
const vec3 CORONA = ${q(K(G.corona,1))};
const float SUN_R = ${Se.toFixed(5)};

float cloudField(vec2 uv){
  float n = wFbm(uv);
  float d = wFbm(uv * 2.3 + vec2(n * 1.7, -n));
  return n * 0.7 + d * 0.3;
}

void main(){
  vec3 rd = normalize(vDir);
  float y = rd.y;
  float sunCos = dot(rd, SUN_DIR);
  float ang = acos(clamp(sunCos, -1.0, 1.0));

  // tangent frame around the sun (right = screen right when looking at it)
  vec3 sRight = normalize(cross(SUN_DIR, vec3(0.0, 1.0, 0.0)));
  vec3 sUp = cross(sRight, SUN_DIR);
  vec3 tv = rd - SUN_DIR * sunCos;
  float sAz = atan(dot(tv, sUp), dot(tv, sRight));
  // Screen-space sun frame: the disc, corona, streamers and flare are measured on the screen (offset
  // from the sun's projected centre, scaled to the angle it subtends at the view centre), so they stay
  // perfectly round at any FOV, roll or screen position instead of stretching with the perspective.
  vec2 sOff = vec2(dot(tv, sRight), dot(tv, sUp)); // angular offset (radians-ish), for the env pass
  if (uEnvPass < 0.5 && uSunScr.z > 0.5) {
    vec2 ndc = vClip.xy / vClip.z;
    sOff = (ndc - uSunScr.xy) * vec2(uScrK.x, 1.0) * uScrK.y;
    sAz = atan(sOff.y, sOff.x);
    float a2 = atan(length(sOff));
    // far from the disc fall back to the true angle (only the near-sun features need to be round)
    float wS = 1.0 - smoothstep(0.35, 0.6, ang);
    ang = mix(ang, a2, wS);
    sunCos = mix(sunCos, cos(a2), wS);
  }

  // ---- base gradient: amber horizon -> storm -> indigo zenith
  vec3 hz = hazeColor(vec3(rd.x, max(y, 0.0) * 0.2, rd.z));
  float h = clamp(y, 0.0, 1.0);
  float azSun = max(dot(normalize(rd.xz + 1e-5), normalize(SUN_DIR.xz)), 0.0);
  vec3 sky = mix(hz, STORM * 1.1, smoothstep(0.0, 0.16, h));
  sky = mix(sky, SKY_TOP, smoothstep(0.12, 0.6, h));
  // glowing apricot band hugging the horizon, hottest under the sun
  float band = exp(-abs(y - 0.01) * 22.0);
  sky += AMBER * band * (0.12 + 1.1 * pow(azSun, 4.0));
  // opposite the low sun: Earth's-shadow slate under a dusky rose "belt of Venus"
  float azF = dot(normalize(rd.xz + 1e-5), normalize(SUN_DIR.xz));
  float antiK = 1.0 - smoothstep(-0.8, 0.2, azF);
  sky += ${q(K(0x9a6f7e,.42))} * exp(-pow(abs(y - 0.085) / 0.07, 2.0)) * (0.35 + 0.65 * antiK);
  sky += ${q(K(5924484,.22))} * exp(-max(y, 0.0) / 0.05) * antiK;
  // glow around the sun
  sky += AMBER * (0.24 + 0.08 * uFieldLight) * pow(max(sunCos, 0.0), 14.0) + CORONA * (0.20 + 0.10 * uFieldLight) * pow(max(sunCos, 0.0), 160.0);

  // ---- clouds: projected layer, drifting slowly
  float yy = max(y, 0.0);
  vec2 cuv = rd.xz / (yy + 0.09) * 0.5;
  cuv += vec2(0.011, -0.006) * uTime;
  float cf = cloudField(cuv);
  float cover = mix(0.40, 0.47, smoothstep(0.05, 0.6, yy)); // broken near the horizon, heavier overhead
  float clearSun = smoothstep(SUN_R * 1.2, SUN_R * 3.0, ang);
  float cd = smoothstep(cover - 0.06, cover + 0.12, cf) * clearSun;
  cd *= smoothstep(-0.01, 0.03, y);
  // lighting: a sample offset toward the sun gives bright edges on the sun side of each cloud
  vec2 sunUV = normalize(SUN_DIR.xz);
  float cf2 = cloudField(cuv - sunUV * 0.05 * (1.0 + 2.0 * yy));
  float lit = clamp((cf - cf2) * 6.0 + 0.1, 0.0, 1.0);
  float thin = 1.0 - smoothstep(cover, cover + 0.22, cf); // thin cloud edges glow more
  float nearSun = pow(max(sunCos, 0.0), 30.0);
  float sunBroad = pow(max(sunCos, 0.0), 5.0);
  float horiz = 1.0 - smoothstep(0.0, 0.22, yy);
  vec3 cloudDark = mix(STORM_DARK, STORM * 0.9, smoothstep(0.45, 0.9, cf) * 0.6 + 0.2 * lit);
  cloudDark = mix(cloudDark, cloudDark * vec3(1.15, 0.95, 0.9), horiz);
  vec3 rim = mix(AMBER, CORONA, 0.35) * (0.03 + 0.22 * sunBroad + 3.0 * nearSun + 0.8 * horiz * pow(azSun, 3.0)) + ${q(K(6975376,.35))} * (1.0 - azSun);
  vec3 cloudCol = cloudDark + rim * pow(lit, 1.5) * (0.3 + 0.7 * thin);
  // front-lit storm clouds behind the viewer: rose-lavender faces, cool shadowed bellies
  float face = smoothstep(0.35, 0.85, cf) * (0.55 + 0.45 * (1.0 - lit));
  cloudCol += mix(${q(K(7101048,.5))}, ${q(K(0xb88a86,.55))}, face) * antiK * (0.25 + 0.75 * face) * (1.0 - 0.6 * smoothstep(0.1, 0.7, yy));
  cloudCol += CORONA * (0.88 + 0.62 * uFieldLight) * pow(max(sunCos, 0.0), 300.0) * thin; // silver lining next to the disc
  sky = mix(sky, cloudCol, cd);

  // ---- crepuscular rays falling from the cloud gaps below the sun toward the horizon
  float rays = wNoise(vec2(sAz * 11.0, 0.0)) * 0.6 + wNoise(vec2(sAz * 27.0, 3.0)) * 0.4;
  rays = smoothstep(0.5, 0.95, rays);
  float down = 1.0 - smoothstep(-0.85, -0.2, sin(sAz)); // only below the sun
  float rayFall = smoothstep(SUN_R * 2.5, SUN_R * 6.0, ang) * exp(-ang * 2.6);
  sky += ${q(K(G.horizonHot,1))} * rays * down * rayFall * (1.0 - cd * 0.6) * (0.55 + 0.35 * uFieldLight) * (1.0 - uEnvPass * 0.5);

  // ---- black sun
  float edge = ang - SUN_R;
  // Pixel-filter the silhouette and the gold edge. Negative pow() bases
  // are undefined on mobile GPUs, even for a nominally square exponent.
  float aa = max(0.00035, 0.55 * fwidth(edge));
  float outside = smoothstep(-aa, aa, edge);
  float rimCoord = edge / max(0.00155, aa);
  float corona = exp(-rimCoord * rimCoord) * 4.8;
  float innerGlow = exp(-max(edge, 0.0) / 0.004) * 0.88;
  float stream = wNoise(vec2(sAz * 7.0, 1.3)) * 0.55 + wNoise(vec2(sAz * 19.0, 8.1)) * 0.45;
  float streamers = exp(-max(edge, 0.0) / (0.012 + 0.03 * stream)) * (0.12 + 0.6 * stream * stream);
  vec3 sunAdd = CORONA * (corona + innerGlow + streamers * 0.5) * mix(1.0, 0.25, uEnvPass);
  sky += sunAdd;
  // diamond-ring flare at the lower-right rim
  vec2 dv = sOff - vec2(0.62, -0.78) * (SUN_R + 0.0025);
  float dd = length(dv);
  float core = exp(-dd / max(0.0018, aa)) * (10.0 + 11.0 * uFieldLight);
  float flare = exp(-dd / 0.005) * (1.5 + 3.0 * uFieldLight);
  sky = (sky + vec3(1.0, 0.88, 0.62) * (flare + core) * step(0.0, sunCos) * mix(1.0, 0.15, uEnvPass)) * outside;

  // below the horizon: haze (normally hidden by terrain/ridges)
  if (y < 0.0) sky = mix(sky, hazeColor(rd) * 0.8, 1.0 - smoothstep(-0.05, 0.0, y));

  // dithering against banding
  sky += (wHash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * (1.0 - uEnvPass);
  gl_FragColor = vec4(max(sky, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;function Ke(e){let{renderer:t,scene:n}=e,r={uTime:{value:0},uFieldLight:{value:0},uEnvPass:{value:0},uSunScr:{value:new D},uScrK:{value:new s(16/9,.5)}},i=new T,a=e=>{let n=Math.hypot(e.position.x-B.x,e.position.z-B.z);r.uFieldLight.value=ie.smoothstep(n,B.r+8,B.r+46)*(1-ie.smoothstep(t.toneMappingExposure,1,1.8));let a=e.projectionMatrix.elements;if(!e.isPerspectiveCamera||!a[0])return;i.set(z.x,z.y,z.z,0).applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix);let o=i.w;r.uSunScr.value.set(o>1e-4?i.x/o:0,o>1e-4?i.y/o:0,+(o>1e-4)),r.uScrK.value.set(a[5]/a[0],1/a[5])},o=new h({uniforms:r,vertexShader:We,fragmentShader:Ge,depthWrite:!1,side:1,fog:!1}),c=new L(new ge(1e3,48,24),o);c.frustumCulled=!1,c.renderOrder=1e3,c.name=`sky`,n.add(c);try{let e={uTime:{value:0},uFieldLight:{value:0},uEnvPass:{value:1},uSunScr:{value:new D},uScrK:{value:new s(1,1)}},r=new h({uniforms:e,vertexShader:We.replace(`gl_Position = p.xyww;`,`gl_Position = p;`),fragmentShader:Ge,depthWrite:!1,side:1,fog:!1,toneMapped:!1}),i=new f;i.add(new L(new ge(50,48,24),r));let a=new de(t);n.environment=a.fromScene(i,.02,.1,200).texture,n.environmentIntensity=.85,a.dispose(),r.dispose()}catch(e){console.warn(`[world] PMREM env failed`,e)}let l=z.clone().multiplyScalar(800);return{dome:c,projectSun:a,get fieldLight(){return r.uFieldLight.value},sunScreenTarget:l,update(e,t){r.uTime.value=e,c.position.copy(t.position),l.copy(t.position).addScaledVector(z,800),t.updateMatrixWorld(),a(t)}}}function qe(e){let{scene:t,quality:n}=e,r=new d(new O(7898280),new O(3813412),.65);t.add(r);let i=new fe(new O(0xffc589),3.4);i.name=`sun`,i.castShadow=!0;let a=n.shadowMapSize||2048;i.shadow.mapSize.set(a,a);let o=n.tier===`high`?17:14,s=i.shadow.camera;s.left=-o,s.right=o,s.top=o,s.bottom=-o,s.near=1,s.far=260,s.updateProjectionMatrix(),i.shadow.bias=-4e-4,i.shadow.normalBias=.035,i.shadow.radius=2,t.add(i),t.add(i.target);let c=z.clone().negate(),l=new D().crossVectors(new D(0,1,0),c).normalize(),u=new D().crossVectors(c,l).normalize(),f=2*o/a,p=new D;return{sun:i,hemi:r,update(e){if(!e)return;let t=Math.round(e.dot(l)/f)*f,n=Math.round(e.dot(u)/f)*f,r=e.dot(c);p.copy(l).multiplyScalar(t).addScaledVector(u,n).addScaledVector(c,r),i.target.position.copy(p),i.position.copy(p).addScaledVector(z,120),i.target.updateMatrixWorld()}}}function Z(e,t=null,n=!1){let r=e.index?e.toNonIndexed():e;for(let e of Object.keys(r.attributes))[`position`,`normal`,`uv`].includes(e)||r.deleteAttribute(e);if((n||!r.attributes.normal)&&r.computeVertexNormals(),r.attributes.uv||r.setAttribute(`uv`,new F(new Float32Array(r.attributes.position.count*2),2)),t){let e=r.attributes.position.count,n=new Float32Array(e*3),i=new O(t);for(let t=0;t<e;t++)n[t*3]=i.r,n[t*3+1]=i.g,n[t*3+2]=i.b;r.setAttribute(`color`,new N(n,3))}return r.morphAttributes={},r.clearGroups(),r}function Q(e){let t=ve(e,!1);if(!t)throw Error(`merge failed`);return t.computeBoundingSphere(),t.computeBoundingBox(),t}function Je(e,{segs:t=32,oct:n=!0,scallop:r=null,lift:i=null,flat:a=!1}={}){let o=e.map(([e,t])=>new s(Math.max(e,1e-4),t)),c=new S(o,t),l=c.attributes.position,u=new D;for(let e=0;e<l.count;e++){if(u.fromBufferAttribute(l,e),Math.hypot(u.x,u.z)<1e-4)continue;let t=Math.atan2(u.x,u.z),a=1,o=Math.PI/4,s=(t%o+o)%o;if(n&&(a*=Math.cos(Math.PI/8)/Math.cos(s-Math.PI/8)),r&&u.y>=r.y0-1e-4&&u.y<=r.y1+1e-4){let e=Math.abs(Math.cos(t*r.n*.5))**.6;a*=1-r.amp+r.amp*e}let c=0;if(i&&Math.abs(u.y-i.y)<(i.band||.02)){let e=1-(1-Math.abs(s-Math.PI/8)/(Math.PI/8));c=i.amp*e**3,a*=1+(i.out||0)*e**2}l.setXYZ(e,u.x*a,u.y+c,u.z*a)}return c.computeVertexNormals(),a?Z(c,null,!0):c}function $(e,t,n,r=0,i=0,a=0,o=0){let s=new R(e,t,n);return o&&s.rotateY(o),s.translate(r,i,a),s}function Ye(e,t,n,r,i=0,a=0,o=0){let s=new j(e,t,n,r);return s.translate(i,a+n/2,o),s}function Xe(e,t=.5,n=`auto`){let r=e.attributes.position,i=e.attributes.normal,a=new Float32Array(r.count*2);for(let e=0;e<r.count;e++){let o=r.getX(e),s=r.getY(e),c=r.getZ(e),l=Math.abs(i.getX(e)),u=Math.abs(i.getY(e)),d=Math.abs(i.getZ(e)),f,p;n===`y`||n===`auto`&&u>=l&&u>=d?(f=o,p=c):l>=d?(f=c,p=s):(f=o,p=s),a[e*2]=f*t,a[e*2+1]=p*t}return e.setAttribute(`uv`,new N(a,2)),e}var Ze={TTI:0,BIT:1,WANJA:2,GRID:3},Qe=`
attribute vec4 aLat;  // u, v (m from the panel's lower left), pattern, lamp glow
attribute vec3 aTu;   // panel u axis (object space)
attribute vec2 aSize; // panel width, height (m)
attribute vec3 aBar;  // bar colour (linear)
varying vec4 vLat; varying vec3 vTuW; varying vec3 vNW; varying vec2 vSize; varying vec3 vBar; varying vec3 vLW;
`,$e=`
vLat = aLat; vSize = aSize; vBar = aBar;
vTuW = normalize(mat3(modelMatrix) * aTu);
vNW = normalize(mat3(modelMatrix) * objectNormal);
vLW = (modelMatrix * vec4(position, 1.0)).xyz;
`,et=`
varying vec4 vLat; varying vec3 vTuW; varying vec3 vNW; varying vec2 vSize; varying vec3 vBar; varying vec3 vLW;
uniform vec3 uPaper; uniform vec3 uLamp; uniform vec3 uSunCol; uniform vec3 uSunW;
// integral of a unit-period pulse train with duty w (pulse on [0,w))
float pI(float x, float w) { return floor(x) * w + min(fract(x), w); }
// box-filtered coverage of bars of width wm (m) every p (m), centred on multiples of p; h = half filter (m)
float train(float x, float p, float wm, float h) {
  float w = wm / p, hh = max(h / p, 1e-4), q = x / p + 0.5 * w;
  return clamp((pI(q + hh, w) - pI(q - hh, w)) / (2.0 * hh), 0.0, 1.0);
}
// sharp signed distance (m) to the nearest bar of such a train; g = side (+-1) for the bevel normal
float trainD(float x, float p, float wm, out float g) {
  float q = x / p; float f = q - floor(q + 0.5); g = f >= 0.0 ? 1.0 : -1.0;
  return abs(f) * p - 0.5 * wm;
}
float sdSegH(vec2 q, float y, float a, float b, float w) {
  vec2 c = vec2(0.5 * (a + b), y), e = vec2(0.5 * (b - a) + 0.5 * w, 0.5 * w);
  vec2 d = abs(q - c) - e; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdSegV(vec2 q, float x, float a, float b, float w) { return sdSegH(q.yx, x, a, b, w); }
// 완자살 (interlocking 卍 fret) in one cell, cell units; arms of every cell hook into the neighbours'
float wanjaD(vec2 f, float w) {
  float d = sdSegV(f, 0.5, 0.2, 0.8, w);
  d = min(d, sdSegH(f, 0.5, 0.2, 0.8, w));
  d = min(d, sdSegH(f, 0.8, 0.5, 1.0, w)); d = min(d, sdSegH(f, 0.8, 0.0, 0.2, w));
  d = min(d, sdSegH(f, 0.2, 0.0, 0.5, w)); d = min(d, sdSegH(f, 0.2, 0.8, 1.0, w));
  d = min(d, sdSegV(f, 0.8, 0.0, 0.5, w)); d = min(d, sdSegV(f, 0.8, 0.8, 1.0, w));
  d = min(d, sdSegV(f, 0.2, 0.5, 1.0, w)); d = min(d, sdSegV(f, 0.2, 0.0, 0.2, w));
  return d;
}
// coverage (filtered), sharp distance + bevel direction (uv) for the panel's pattern
float lattice(vec2 uv, float h, out float dS, out vec2 gS) {
  float pat = vLat.z;
  vec2 c = uv - 0.5 * vSize;
  float g1, g2; dS = 1.0; gS = vec2(0.0);
  if (pat < 0.5) {
    // 띠살: dense verticals + three bands of four horizontals (top, middle, bottom)
    const float P = 0.058, W = 0.017, PH = 0.03, WH = 0.014;
    float cv = train(c.x, P, W, h);
    float dv = trainD(c.x, P, W, g1);
    dS = dv; gS = vec2(g1, 0.0);
    float ch = 0.0;
    for (int k = 0; k < 3; k++) {
      float vc = vSize.y * (k == 0 ? 0.1 : k == 1 ? 0.52 : 0.9);
      float y = uv.y - vc;
      float m = 1.0 - step(2.0 * PH, abs(y));
      ch = max(ch, train(y + 0.5 * PH, PH, WH, h) * m);
      float dh = trainD(y + 0.5 * PH, PH, WH, g2);
      if (m > 0.5 && dh < dS) { dS = dh; gS = vec2(0.0, g2); }
    }
    return 1.0 - (1.0 - cv) * (1.0 - ch);
  } else if (pat < 1.5) {
    // 빗살: diagonal lattice
    const float P = 0.085, W = 0.017;
    float s = (c.x + c.y) * 0.7071, t = (c.x - c.y) * 0.7071;
    float cs = train(s, P, W, h), ct = train(t, P, W, h);
    float ds = trainD(s, P, W, g1), dt = trainD(t, P, W, g2);
    if (ds < dt) { dS = ds; gS = vec2(0.7071, 0.7071) * g1; } else { dS = dt; gS = vec2(0.7071, -0.7071) * g2; }
    return 1.0 - (1.0 - cs) * (1.0 - ct);
  } else if (pat < 2.5) {
    // 완자살: analytic shape up close, its exact mean coverage once a cell nears pixel size
    const float C = 0.16, W = 0.017;
    vec2 q = c / C + 0.5;
    vec2 f = fract(q);
    float d = wanjaD(f, W / C) * C;
    float e = 0.01;
    vec2 gr = vec2(wanjaD(fract(q + vec2(e, 0.0)), W / C) - wanjaD(fract(q - vec2(e, 0.0)), W / C),
                   wanjaD(fract(q + vec2(0.0, e)), W / C) - wanjaD(fract(q - vec2(0.0, e)), W / C));
    dS = d; gS = normalize(gr + 1e-5);
    float sharp = 1.0 - smoothstep(-h, h, d);
    return mix(sharp, 0.38, smoothstep(0.12, 0.45, h / C));
  }
  // 정자살: square grid
  const float P = 0.11, W = 0.017;
  float cx = train(c.x, P, W, h), cy = train(c.y, P, W, h);
  float dx = trainD(c.x, P, W, g1), dy = trainD(c.y, P, W, g2);
  if (dx < dy) { dS = dx; gS = vec2(g1, 0.0); } else { dS = dy; gS = vec2(0.0, g2); }
  return 1.0 - (1.0 - cx) * (1.0 - cy);
}
float latCov; vec3 latPert; vec3 latEmit;
`,tt=`
#include <color_fragment>
{
  vec2 uv = vLat.xy;
  float h = 0.6 * max(length(dFdx(uv)), length(dFdy(uv))) + 1e-4;
  float dS; vec2 gS;
  latCov = lattice(uv, h, dS, gS);
  // bevelled bars: tilt the normal across each bar (fades out as bars fall below a few pixels)
  float sharp = 1.0 - smoothstep(0.25, 0.9, h / 0.0085);
  float t = clamp(-dS / 0.0085, 0.0, 1.0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  latPert = (gS.x * vTuW + gS.y * up) * (1.0 - t) * step(dS, 0.0) * 0.85 * sharp;
  // the bars sit ~1.5 cm proud of the paper: their sun shadow lands offset on it
  vec3 nW = normalize(vNW) * (gl_FrontFacing ? 1.0 : -1.0);
  float sn = dot(uSunW, nW);
  float paperShade = 1.0;
  if (sn > 0.04) {
    vec2 o = -vec2(dot(uSunW, vTuW), uSunW.y) / sn * 0.015;
    o = clamp(o, vec2(-0.05), vec2(0.05));
    float d2; vec2 g2;
    paperShade = 1.0 - 0.45 * lattice(uv + o, h, d2, g2);
  }
  vec3 paper = uPaper * paperShade;
  diffuseColor.rgb = mix(paper, vBar, latCov);
  // light through the paper: low sun behind the panel, and the lamp-lit rooms
  float open = 1.0 - latCov;
  // lamp light through hanji is never flat: brightest low-centre where the lamp stands, each panel its own
  // lamp strength, each pane a slightly different paper thickness, warmer at the dim edges
  vec2 q = vLat.xy / max(vSize, vec2(0.05));
  vec3 po = vLW - vTuW * vLat.x - vec3(0.0, vLat.y, 0.0);
  float ph = fract(sin(dot(floor(po * 2.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float lampF = (0.6 + 0.45 * ph) * (0.45 + 0.85 * exp(-(pow((q.x - 0.5) * 2.2, 2.0) + pow((q.y - 0.35) * 1.8, 2.0))));
  float ch = fract(sin(dot(floor(vLat.xy / 0.12), vec2(41.3, 289.1)) + ph * 17.0) * 15731.7);
  lampF *= 0.82 + 0.3 * ch;
  vec3 lampC = uLamp * mix(vec3(1.0, 0.72, 0.5), vec3(1.0, 1.05, 1.1), clamp(lampF - 0.5, 0.0, 1.0));
  latEmit = uSunCol * uPaper * 0.22 * max(-sn, 0.0) * open + lampC * vLat.w * open * lampF;
}
`;function nt(){let e=[],t=[],n=[],r=[],i=[],a=[],o=new D,s=new A,c=e=>{let t=new O(e);return[t.r,t.g,t.b]};function l(l,u,d,f,p,m,h,g=0,_=3807762){s.getNormalMatrix(l);let v=new D(0,0,1).applyMatrix3(s).normalize(),y=new D(1,0,0).transformDirection(l),b=c(_),x=[[0,0],[p,0],[p,m],[0,0],[p,m],[0,m]];for(let[s,c]of x)o.set(u+s,d+c,f).applyMatrix4(l),e.push(o.x,o.y,o.z),t.push(v.x,v.y,v.z),n.push(s,c,h,g),r.push(y.x,y.y,y.z),i.push(p,m),a.push(...b)}function u(o){if(!e.length)return null;let s=new P;s.setAttribute(`position`,new F(e,3)),s.setAttribute(`normal`,new F(t,3)),s.setAttribute(`aLat`,new F(n,4)),s.setAttribute(`aTu`,new F(r,3)),s.setAttribute(`aSize`,new F(i,2)),s.setAttribute(`aBar`,new F(a,3)),s.computeBoundingSphere();let c=new te({color:0xffffff,roughness:.9,metalness:0,side:2}),l={uPaper:{value:new O().setRGB(...K(0xe6dcc6))},uLamp:{value:new O(1.5,.78,.36)},uSunCol:{value:new O(1,.62,.32).multiplyScalar(2.2)},uSunW:{value:new D(z.x,z.y,z.z).normalize()}};c.onBeforeCompile=e=>{Object.assign(e.uniforms,l),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
`+Qe).replace(`#include <beginnormal_vertex>`,`#include <beginnormal_vertex>
`+$e),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
`+et).replace(`#include <color_fragment>`,tt).replace(`#include <roughnessmap_fragment>`,`#include <roughnessmap_fragment>
roughnessFactor = mix(0.92, 0.62, latCov);`).replace(`#include <normal_fragment_maps>`,`#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(latPert, 0.0)).xyz * (gl_FrontFacing ? 1.0 : -1.0));`).replace(`#include <emissivemap_fragment>`,`#include <emissivemap_fragment>
totalEmissiveRadiance += latEmit;`)},c.customProgramCacheKey=()=>`lattice-v2`;let u=new L(s,c);return u.name=`lattice`,u.receiveShadow=!0,o.add(u),u}return{panel:l,build:u}}function rt(e,t,n,{x0:r,x1:i,y0:a,y1:o,leaves:s=4,sill:c=.2,transom:l=.62,pat:u=Ze.TTI,tpat:d=Ze.WANJA,glow:f=0,tglow:p=f,open:m=!1,bar:h}){let g=e=>{e.applyMatrix4(n),t.push(e)},_=.16,v=i-r,y=o-l;g($(.12,o-a,_,r+.06,(a+o)/2,0)),g($(.12,o-a,_,i-.06,(a+o)/2,0)),g($(v,.1,_,(r+i)/2,o-.05,0)),g($(v,.12,_,(r+i)/2,y+.06,0)),m||g($(v,c,_,(r+i)/2,a+c/2,0));let b=r+.12,x=i-.12-b,S=Math.max(2,s),C=x/S,w=y+.12,T=o-.1;for(let t=0;t<S;t++){let r=b+t*C;t>0&&g($(.05,T-w,.1,r,(w+T)/2,0)),e.panel(n,r+(t>0?.025:0),w,-.01,C-(t>0?.025:0)-(t<S-1?.025:0),T-w,d,p,h)}if(m)return;let E=x/s,D=a+c,O=y,k=.055,A=Math.min(.42,(O-D)*.2);for(let t=0;t<s;t++){let r=b+t*E,i=r+E;g($(k,O-D,.07,r+k/2,(D+O)/2,0)),g($(k,O-D,.07,i-k/2,(D+O)/2,0)),g($(E-2*k,k,.07,(r+i)/2,O-k/2,0)),g($(E-2*k,k,.07,(r+i)/2,D+A+k/2,0)),g($(E-2*k,A,.04,(r+i)/2,D+A/2,0));let a=D+A+k,o=O-k;e.panel(n,r+k,a,0,E-2*k,o-a,u,f,h)}}function it(e,t,n,{x:r,y:i,w:a,h:o,pat:s=Ze.GRID,glow:c=0,leaves:l=2,bar:u}){let d=e=>{e.applyMatrix4(n),t.push(e)},f=.08,p=.1;d($(a+2*f,f,p,r+a/2,i+o+f/2,.02)),d($(a+2*f,f,p,r+a/2,i-f/2,.02)),d($(f,o,p,r-f/2,i+o/2,.02)),d($(f,o,p,r+a+f/2,i+o/2,.02));let m=a/l;for(let e=1;e<l;e++)d($(.05,o,.07,r+e*m,i+o/2,.02));for(let t=0;t<l;t++)e.panel(n,r+t*m+(t?.025:0),i,.012,m-(t?.025:0)-(t<l-1?.025:0),o,s,c,u)}var at=12,ot=Array.from({length:at},()=>new T(0,-1e4,0,1)),st=Array.from({length:at},()=>new T(0,0,0,0)),ct=0,lt={uBncA:{value:ot},uBncB:{value:st},uBncCol:{value:new O(1,.5,.2)},uFadeN:{value:new s(.9,2.6)}};function ut(){ct=0;for(let e=0;e<at;e++)ot[e].set(0,-1e4,0,1),st[e].set(0,0,0,0)}function dt(e,t,n,r,i,a=.4){ct>=at||(ot[ct].set(e,t,n,r),st[ct].set(i,a,0,0),ct++)}var ft=`
#include <project_vertex>
{
  vec4 bw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  bw = instanceMatrix * bw;
  #endif
  vBncW = (modelMatrix * bw).xyz;
}
`,pt=`
varying vec3 vBncW;
uniform vec4 uBncA[${at}]; uniform vec4 uBncB[${at}]; uniform vec3 uBncCol; uniform vec2 uFadeN;
`,mt=`
#include <clipping_planes_fragment>
{
  float fa = smoothstep(uFadeN.x, uFadeN.y, distance(vBncW, cameraPosition));
  if (fa < 0.999) {
    float bn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (bn > fa) discard;
  }
}
`,ht=`
#include <lights_fragment_end>
#if BN > 0
{
  vec3 nW = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < BN; i++) {
    vec3 d = uBncA[i].xyz - vBncW;
    float r = length(d);
    float f = clamp(1.0 - r / uBncA[i].w, 0.0, 1.0);
    f *= f;
    float w = 0.3 + 0.7 * max(dot(nW, d / max(r, 1e-3)), 0.0);
    acc += uBncB[i].x * f * w * mix(uBncCol, vec3(1.0, 0.78, 0.5), uBncB[i].y);
  }
  reflectedLight.indirectDiffuse += acc * diffuseColor.rgb;
}
#endif
`;function gt(e,{bounce:t=!0,fade:n=!0}={}){let r=e.onBeforeCompile;e.onBeforeCompile=(e,i)=>{r&&r(e,i),Object.assign(e.uniforms,lt),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
varying vec3 vBncW;`).replace(`#include <project_vertex>`,ft);let a=e.fragmentShader.replace(`#include <common>`,`#include <common>\n#define BN ${t?ct:0}\n`+pt);n&&(a=a.replace(`#include <clipping_planes_fragment>`,mt)),a=a.replace(`#include <lights_fragment_end>`,ht),e.fragmentShader=a};let i=e.customProgramCacheKey.bind(e);e.customProgramCacheKey=()=>i()+`|arch-${t?ct:0}-${+!!n}`}var _t=.45,vt=(e,t)=>e*(1+Math.cos(Math.PI/t))/2,yt={A:10.6,B:6.7,OUT:.65,YE:4.7,LIFT:.95,H:9.3,XG:5.6,VB:.5,LP:4},bt=10.6,xt=6.7,St=.65,Ct=4.7,wt=.95,Tt=9.3,Et=5.6,Dt=.5,Ot=4,kt=1,At=e=>Math.max(2,Math.round(e*kt)),jt=e=>.28*e+.72*e*e;function Mt(e,t,n=new D){let r=Math.min(t/Dt,1),i=Ct+wt*Math.abs(e)**Ot,a=e*bt+St*e**3;return n.set(a*(1-r)+e*Et*r,i+(Tt-i)*jt(t),(xt+St*e*e)*(1-t)),n}function Nt(e,t,n=new D){let r=t/Dt,i=Ct+wt*Math.abs(e)**Ot;return n.set((bt+St*e*e)*(1-r)+Et*r,i+(Tt-i)*jt(t),(e*xt+St*e**3)*(1-t)),n}function Pt(e,t,n,r,i=!1){let a=[],o=[],s=[],c=new D;for(let i=0;i<=n;i++)for(let s=0;s<=t;s++){e(s/t,i/n,c),a.push(c.x,c.y,c.z);let[l,u]=r(s/t,i/n,c);o.push(l,u)}for(let e=0;e<n;e++)for(let n=0;n<t;n++){let r=e*(t+1)+n,a=r+1,o=r+t+1,c=o+1;i?s.push(r,a,o,a,c,o):s.push(r,o,a,a,o,c)}let l=new P;return l.setAttribute(`position`,new F(a,3)),l.setAttribute(`uv`,new F(o,2)),l.setIndex(s),l.computeVertexNormals(),l}function Ft(e,t){let n=e.clone(),r=new D(1,1,1);r[t]=-1,n.scale(r.x,r.y,r.z);let i=n.index.array;for(let e=0;e<i.length;e+=3){let t=i[e+1];i[e+1]=i[e+2],i[e+2]=t}return n.computeVertexNormals(),n}function It(e,t,n){let r=[],i=[],a=new D(0,1,0);for(let i=0;i<e.length;i++){let o=e[Math.max(0,i-1)],s=e[Math.min(e.length-1,i+1)].clone().sub(o).normalize(),c=new D().crossVectors(s,a).normalize(),l=e[i],u=[c.clone().multiplyScalar(-t/2),c.clone().multiplyScalar(t/2)];r.push(...l.clone().add(u[0]).toArray(),...l.clone().add(u[1]).toArray(),...l.clone().add(u[1]).addScaledVector(a,n).toArray(),...l.clone().add(u[0]).addScaledVector(a,n).toArray())}for(let t=0;t<e.length-1;t++){let e=t*4,n=e+4;for(let t=0;t<4;t++){let r=(t+1)%4;i.push(e+t,e+r,n+r,e+t,n+r,n+t)}}let o=(e.length-1)*4;i.push(0,2,1,0,3,2,o,o+1,o+2,o,o+2,o+3);let s=new P;s.setAttribute(`position`,new F(r,3)),s.setIndex(i);let c=s.toNonIndexed();return c.computeVertexNormals(),c.setAttribute(`uv`,new F(new Float32Array(c.attributes.position.count*2),2)),c}function Lt(){let e=2.4,t=Pt((e,t,n)=>Mt(e*2-1,t,n),At(28),At(14),(t,n,r)=>[r.x/e,n*7.5/2]),n=Pt((e,t,n)=>Nt(e*2-1,t*Dt,n),At(18),At(8),(t,n,r)=>[r.z/e,n*Dt*7.5/2],!0),r=[t,Ft(t,`z`),n,Ft(n,`x`)],i=.3*Math.min(1,bt/8),a=Pt((e,t,n)=>{Mt(e*2-1,t,n),n.y-=i},At(28),At(10),()=>[0,0],!0),o=Pt((e,t,n)=>{Nt(e*2-1,t*Dt,n),n.y-=i},At(18),At(6),()=>[0,0]),s=[a,Ft(a,`z`),o,Ft(o,`x`)],c=[],l=new D,u=At(20),d=At(12);for(let e=0;e<=2*u;e++)c.push(Mt(e/u-1,0,l).clone());for(let e=1;e<=2*d;e++){let t=1-e/d;c.push(Nt(t,0,l).clone())}let f=[],p=[];[...c,...c.map(e=>new D(-e.x,e.y,-e.z)).slice(1)].forEach((e,t)=>{if(f.push(e.x,e.y,e.z,e.x,e.y-i-.02,e.z),t){let e=(t-1)*2;p.push(e,e+1,e+2,e+1,e+3,e+2)}});let m=new P;m.setAttribute(`position`,new F(f,3)),m.setIndex(p),m.computeVertexNormals(),s.push(m);let h=[],g=[];for(let e=0;e<=10;e++){let t=Dt+(1-Dt)*(e/10);g.push(Mt(1,t,new D).clone())}let _=Nt(0,Dt,new D).y,v=[new D(0,_-.35,-g[0].z+.08),new D(0,_-.35,g[0].z-.08)];for(let e of g)v.push(new D(0,e.y-.12,Math.max(e.z-.08,0)));for(let e=g.length-2;e>=0;e--)v.push(new D(0,g[e].y-.12,-Math.max(g[e].z-.08,0)));let y=new D(0,(_+Tt)/2,0);for(let e=0;e<v.length;e++){let t=v[e],n=v[(e+1)%v.length];h.push(y.x,y.y,y.z,t.x,t.y,t.z,n.x,n.y,n.z)}let b=new P;b.setAttribute(`position`,new F(h,3)),b.computeVertexNormals();let x=b.clone();x.translate(Et-.2,0,0);let S=b.clone();S.scale(-1,1,1),S.translate(-(Et-.2),0,0);let C=e=>{let t=e.clone(),n=t.attributes.position.array;for(let e=0;e<n.length;e+=9)for(let t=0;t<3;t++){let r=n[e+3+t];n[e+3+t]=n[e+6+t],n[e+6+t]=r}return t.computeVertexNormals(),t},w=[x,C(x),S,C(S)],T=[],E=[];for(let e=0;e<=16;e++){let t=-Et-.5+(2*Et+1)*e/16,n=Math.abs(t)/(Et+.5);E.push(new D(t,Tt-.05+.32*n**5,0))}let O=bt>=10?1:.45+bt/20;T.push(It(E,.5*O,.62*O));for(let e of[-1,1])for(let t of[-1,1]){let n=[];for(let r=0;r<=12;r++){let i=Mt(e,Dt*(1-r/12),new D);i.z*=t,n.push(i.add(new D(0,-.02,0)))}let r=n[n.length-1],i=n[n.length-2],a=r.clone().sub(i).normalize();n.push(r.clone().addScaledVector(a,.45*O).add(new D(0,.22*O,0))),T.push(It(n,.32*O,.36*O));let o=g.map(n=>new D(e*(Et+.05),n.y-.02,n.z*t));T.push(It(o.reverse(),.26*O,.3*O))}for(let e of[-1,1]){let t=new R(.55*O,+O,.62*O);t.translate(e*(Et+.55*O),Tt+.75*O,0),T.push(t)}return{top:r,under:s,gables:w,ridges:T}}function Rt(e,t=1){let n={A:bt,B:xt,OUT:St,YE:Ct,LIFT:wt,H:Tt,XG:Et,VB:Dt,LP:Ot,RES:kt};({A:bt,B:xt,OUT:St,YE:Ct,LIFT:wt,H:Tt,XG:Et,VB:Dt,LP:Ot}={...yt,...e}),kt=t;try{return Lt()}finally{({A:bt,B:xt,OUT:St,YE:Ct,LIFT:wt,H:Tt,XG:Et,VB:Dt,LP:Ot,RES:kt}=n)}}function zt(){let e=[],t=[-8,8],n=[-4,4],r=(e,t,n,r,i,a,o)=>{let s=t===`x`?new R(e,a,o):new R(o,a,e),c=s.attributes.uv,l=s.attributes.normal;for(let t=0;t<c.count;t++){let n=Math.abs(l.getY(t))>.5?0:1;c.setXY(t,c.getX(t)*(e/4)*n+(1-n)*.02,c.getY(t)*.95+.02)}return s.translate(n,i,r),s};for(let t of n)e.push(r(16.8,`x`,0,t,3.75,.42,.34)),e.push(r(17.2,`x`,0,t*1.01,4.12,.24,.46));for(let n of t)e.push(r(8.8,`z`,n,0,3.75,.42,.34)),e.push(r(9.2,`z`,n*1.005,0,4.12,.24,.46));let i=[];for(let e=-8;e<=8.01;e+=2)i.push([e,4,0,1]),i.push([e,-4,0,-1]);for(let e=-2;e<=2.01;e+=2)i.push([8,e,1,0]),i.push([-8,e,-1,0]);for(let[t,n,r,a]of i)for(let i=0;i<3;i++){let o=.7+i*.45,s=4.34+i*.2,c=r?new R(o,.19,.2):new R(.2,.19,o);c.translate(t+r*(o/2-.2),s,n+a*(o/2-.2)),e.push(c);let l=r?new R(.2,.17,.5+i*.25):new R(.5+i*.25,.17,.2);l.translate(t+i*.35*r,s+.02,n+i*.35*a),e.push(l)}let a=new R(2.2,.8,.08);return a.translate(0,4.95,4.55),{dc:e,board:a}}function Bt(e,{heightAt:t,terrainHeight:n,stoneMat:r,colliders:a,plazaH:o,terraceTop:s,lattice:c}){let{scene:l}=e,u=new ae;u.name=`pavilion`;let d=U.cx,f=U.cz,p=[],m=s-(o-.8),h=V.z0,_=V.z1;for(let[e,t]of[[V.x0,H.x0],[H.x0,H.x1],[H.x1,V.x1]]){let n=e===V.x0?.015:0,r=t===V.x1?.015:0;p.push($(t-e,m,_-h,(e+t)/2,o-.8+m/2,(h+_)/2));let i=e===H.x0?0:.015;p.push($(t-e+n+r,.14,_-h+.015+i,(e+t+r-n)/2,s-.07,(h+_-.015+i)/2))}let v=(H.z1-H.z0)/H.n;for(let e=0;e<H.n;e++){let t=o+V.h*(e+1)/(H.n+1),n=H.z1-e*v;p.push($(H.x1-H.x0,t-o+.4,n-H.z0,(H.x0+H.x1)/2,(t+o-.4)/2,(H.z0+n)/2))}for(let e of[H.x0-.25,H.x1+.25]){let t=new R(.5,1,H.z1-H.z0+.2),n=t.attributes.position;for(let e=0;e<n.count;e++)n.getY(e)>0?n.setY(e,n.getZ(e)>0?.25:V.h+.5):n.setY(e,-.4);t.computeVertexNormals(),t.translate(e,o,(H.z0+H.z1)/2),p.push(t)}let y=s,b=[[[V.x0+.3,V.z1-.3],[H.x0-.3,V.z1-.3]],[[H.x1+.3,V.z1-.3],[V.x1-.3,V.z1-.3]],[[V.x0+.3,V.z0+.3],[V.x0+.3,V.z1-.3]],[[V.x1-.3,V.z0+.3],[V.x1-.3,V.z1-.3]],[[V.x0+.3,V.z0+.3],[V.x1-.3,V.z0+.3]]];for(let[[e,t],[n,r]]of b){let i=Math.hypot(n-e,r-t),a=Math.max(1,Math.round(i/2.2));for(let i=0;i<=a;i++){let o=e+(n-e)*i/a,s=t+(r-t)*i/a;p.push($(.22,.85,.22,o,y+.42,s)),p.push($(.22,.12,.22,o,y+.9,s)),p.push($(.16,.06,.16,o,y+.99,s))}let o=Math.atan2(n-e,r-t);p.push($(.22,.12,i,(e+n)/2,y+.7,(t+r)/2,o)),p.push($(.22,.3,i,(e+n)/2,y+.15,(t+r)/2,o))}let x=s;p.push($(U.hx*2,U.floorH,U.hz*2,d,x+U.floorH/2,f));let S=[];for(let e of U.colsX)for(let t of U.colsZ)(Math.abs(e)===8||Math.abs(t)===4)&&S.push([e,t]);for(let[e,t]of S)p.push(Ye(_t,_t,.3,16,d+e,x+U.floorH,f+t));let C=Q(p.map(e=>Xe(Z(e),.45))),w=new L(C,r.terrace);w.castShadow=!0,w.receiveShadow=!0,u.add(w);let T=x+U.floorH+.3;for(let e of[-1,1])dt(d+e*4.5,T+1.9,f+.5,11,1.6,.35);let E=[];for(let[e,t]of S){let n=new j(.25,.28,3.75,16);n.translate(d+e,T+1.875,f+t),E.push(n)}if(c){let e=x+U.floorH,t=T+3.24,n=[{o:[d,f+4],rot:0,pts:[-8,-4,0,4,8].map(e=>[d+e,f+4]),kind:e=>e===1||e===2?`open`:`tti`},{o:[d,f-4],rot:Math.PI,pts:[-8,-4,0,4,8].map(e=>[d+e,f-4]),kind:()=>`tti`},{o:[d+8,f],rot:Math.PI/2,pts:[-4,0,4].map(e=>[d+8,f+e]),kind:()=>`bit`},{o:[d-8,f],rot:-Math.PI/2,pts:[-4,0,4].map(e=>[d-8,f+e]),kind:()=>`bit`}],r=new i;for(let i of n){let n=new I().compose(new D(i.o[0],0,i.o[1]),r.setFromAxisAngle(new D(0,1,0),i.rot),new D(1,1,1)),o=[Math.cos(i.rot),-Math.sin(i.rot)];for(let r=0;r<i.pts.length-1;r++){let s=(i.pts[r][0]-i.o[0])*o[0]+(i.pts[r][1]-i.o[1])*o[1],l=(i.pts[r+1][0]-i.o[0])*o[0]+(i.pts[r+1][1]-i.o[1])*o[1],u=i.kind(r),d=i.rot===Math.PI,f=Math.min(s,l)+.25,p=Math.max(s,l)-.25;if(u!==`open`){let e=new D((f+p)/2,0,0).applyMatrix4(n);a.push({type:`box`,x:e.x,z:e.z,hx:(p-f)/2,hz:.08,yaw:i.rot})}rt(c,E,n,{x0:f,x1:p,y0:e,y1:t,sill:.44,open:u===`open`,pat:u===`bit`?Ze.BIT:Ze.TTI,tpat:Ze.WANJA,glow:d?r===1||r===2?.9:.5:u===`bit`?.35:.6,tglow:d?.6:.4,bar:4856852})}}}let O=Lt(),k=T-.3;for(let e of O.gables){let t=e.clone();t.translate(d,k,f),E.push(t)}let A=Q(E.map(e=>Xe(Z(e),.6))),M=r.red,ee=new L(A,M);ee.castShadow=!0,ee.receiveShadow=!0,u.add(ee);let{dc:N,board:te}=zt(),P=Q(N.map(e=>(e.translate(d,k,f),Z(e)))),ne=new L(P,r.dancheong);ne.castShadow=!0,u.add(ne),te.translate(d,k,f);let re=Q(O.top.map(e=>(e.translate(d,k,f),Z(e)))),ie=new L(re,r.tile);ie.castShadow=!0,ie.receiveShadow=!0,u.add(ie);let oe=new R(16.3,.06,8.3);oe.translate(d,k+4+.3,f);let F=Q([...O.under.map(e=>(e.translate(d,k,f),Z(e))),Z(te),Z(oe)]),se=new L(F,r.soffit);u.add(se);let ce=Q(O.ridges.map(e=>(e.translate(d,k,f),Z(e)))),le=new L(ce,r.ridge);le.castShadow=!0,u.add(le);let ue=[],de=[],fe=new D,pe=new D,me=(e,t)=>{for(let n=0;n<=t;n++){let r=n/t*2-1;e(r,0,fe),e(r,.06,pe),ue.push([fe.clone(),pe.clone()]),n%1==0&&(e(r,0,fe),e(r,.3,pe),de.push([fe.clone(),pe.clone()]))}};me(Mt,72),me((e,t,n)=>(Mt(e,t,n),n.z=-n.z,n),72),me(Nt,44),me((e,t,n)=>(Nt(e,t,n),n.x=-n.x,n),44);let he=new j(.12,.12,.2,8);he.rotateX(Math.PI/2);let ge=new g(he,r.tile,ue.length),_e=new j(.06,.06,1,6);_e.rotateX(Math.PI/2),_e.translate(0,0,.5);let ve=new g(_e,r.rafter,de.length),ye=new I,be=new i,xe=new D(0,0,1),z=new D(d,k,f);ue.forEach(([e,t],n)=>{let r=e.clone().sub(t).normalize();be.setFromUnitVectors(xe,r),ye.compose(e.clone().add(z).addScaledVector(r,.06).add(new D(0,.02,0)),be,new D(1,1,1)),ge.setMatrixAt(n,ye)}),de.forEach(([e,t],n)=>{let r=e.clone().sub(t),i=r.length()+.15;r.normalize(),be.setFromUnitVectors(xe,r);let a=t.clone().add(z).add(new D(0,-.36,0));ye.compose(a,be,new D(1,1,i)),ve.setMatrixAt(n,ye)}),ge.computeBoundingSphere(),ve.computeBoundingSphere(),u.add(ge,ve);let Se=.41,Ce=(e,t,n,r)=>a.push({type:`box`,x:(e+n)/2,z:(t+r)/2,hx:Math.abs(n-e)/2,hz:Math.abs(r-t)/2,yaw:0});Ce(V.x0,V.z1-Se,H.x0-.19,V.z1),Ce(H.x1+.19,V.z1-Se,V.x1,V.z1),Ce(V.x0,V.z0,V.x0+Se,V.z1-Se),Ce(V.x1-Se,V.z0,V.x1,V.z1-Se),Ce(V.x0+Se,V.z0,V.x1-Se,V.z0+Se);for(let e of[H.x0-.25,H.x1+.25])a.push({type:`box`,x:e,z:(H.z0+H.z1)/2,hx:.25,hz:(H.z1-H.z0+.2)/2,yaw:0});for(let[e,t]of S)a.push({x:d+e,z:f+t,r:vt(_t,16)});return l.add(u),{group:u,roofTop:k+Tt}}var Vt=new D(0,1,0),Ht=(e,t,n,r,i=0,a=0,o=0)=>Ye(e,t,n,r,i,a-n/2,o),Ut=(e,t)=>e*(1+Math.cos(Math.PI/t))/2,Wt=1.85,Gt=.62;function Kt(e,t,n,r){let i=Rt(t,n);for(let t of i.top)e(`tile`,t,r,0);for(let t of i.under)e(`soffit`,t,r,0);for(let t of i.ridges)e(`ridge`,t,r,.5);for(let t of i.gables)e(`wood`,t,r,.6)}var qt=(e,t,n,r=0)=>new I().compose(new D(e,t,n),new i().setFromAxisAngle(Vt,r),new D(1,1,1));function Jt(e,t){let r=new a;r.moveTo(-.52,0),r.lineTo(.52,0),r.lineTo(.05,.3),r.lineTo(-.05,.3),r.closePath();let i=new n(r,{depth:e,bevelEnabled:!1,curveSegments:1});i.clearGroups(),i.translate(0,t,-e/2);let o=new R(1.04,.07,e);o.translate(0,t,0);let s=new R(.16,.1,e+.02);return s.translate(0,t+.33,0),[i,o,s]}function Yt(e,t,n,r,i,a,o,{H:s=Wt,collide:c=!0}={}){let l=Math.hypot(a-r,o-i),u=Math.atan2(a-r,o-i),d=Math.max(1,Math.round(l/2.4)),f=l/d;for(let t=0;t<d;t++){let c=(t+.5)/d,l=r+(a-r)*c,p=i+(o-i)*c,m=qt(l,n(l,p),p,u);e(`rubble`,$(Gt,s+.7,f+.02,0,(s-.7)/2,0),m,.6);for(let t of Jt(f+.04,s))e(`wallTile`,t,m,.5)}c&&t.push({type:`box`,x:(r+a)/2,z:(i+o)/2,hx:Gt/2,hz:l/2+.01,yaw:u})}function Xt(e){let t=e.nx*e.bay/2,n=e.nz*e.dbay/2,r=n+e.toe,i=e.margin;return{hx:t,hzW:n,zF:r,px0:-t-i,px1:t+i,pz0:-n-i,pz1:r+i}}function Zt(e,t,n,r,i){let a=Xt(r),{hx:o,hzW:s,zF:c}=a,l=r.P,u=i>=.5?14:8,d=r.steps,f=.3,p=Math.min(r.bay*.95,3.4),m=a.pz1-d*f;a.px1-a.px0;let h=(t,r,i,a)=>{e(`stone`,$(r-t,l*.55+.6,a-i,(t+r)/2,(l*.55-.6)/2,(i+a)/2),n,.45),e(`stone`,$(r-t,l*.45,a-i,(t+r)/2,l*.55+l*.225,(i+a)/2),n,.45)};h(a.px0,a.px1,a.pz0,m),h(a.px0,-p/2,m,a.pz1),h(p/2,a.px1,m,a.pz1);for(let t=0;t<d;t++){let r=l*(t+1)/(d+1);e(`stone`,$(p,r+.6,a.pz1-t*f-m,0,(r-.6)/2,(a.pz1-t*f+m)/2),n,.45)}let g=Array.from({length:r.nx+1},(e,t)=>-o+t*r.bay),_=Array.from({length:r.nz+1},(e,t)=>-s+t*r.dbay),v=r.colH,y=.25,b=.24,x=[];for(let e of g)x.push([e,c]),x.push([e,s]),x.push([e,-s]);for(let e of _)Math.abs(Math.abs(e)-s)>.001&&(x.push([-o,e]),x.push([o,e]));let S=l+b;for(let e of[-1,1]){let t=new D(e*o*.42,l+1.9,s+1.1).applyMatrix4(n);dt(t.x,t.y,t.z,9.5,1.7*r.glow,.3)}for(let[t,r]of x)e(`stone`,$(.66,b,.66,t,l+b/2,r),n,.45),e(`red`,Ht(y*.86,y,v,u,t,S+v/2,r),n,.6);let C=S+v,w=(t,r)=>{e(`dc`,$(2*o+.5,.42,.32,0,C-.21,t),n,.9),e(`dc`,$(2*o+.8,.22,.42,0,C+.11,t),n,.9)};w(c),w(-s),e(`dc`,$(2*o+.3,.38,.3,0,C-.19,s),n,.9);for(let t of[-o,o])e(`dc`,$(.32,.42,c+s+.5,t,C-.21,(c-s)/2),n,.9),e(`dc`,$(.42,.22,c+s+.8,t,C+.11,(c-s)/2),n,.9);for(let t of g)e(`dc`,$(.24,.3,c-s+.3,t,C-.55,(c+s)/2),n,.9);let T=i>=.5?3:2,E=(t,r,i,a)=>{for(let o=0;o<T;o++){let s=.62+o*.4,c=C+.3+o*.19;e(`dc`,$(i?s:.2,.17,a?s:.2,t+i*(s/2-.12),c,r+a*(s/2-.12)),n,.9),e(`dc`,$(i?.2:.4+o*.16,.15,a?.2:.4+o*.16,t+i*o*.15,c+.02,r+a*o*.15),n,.9)}};for(let e of g)E(e,c,0,1),E(e,-s,0,-1);for(let e of[..._,c])E(o,e,1,0),E(-o,e,-1,0);for(let t=0;t<r.nx;t++)e(`dc`,$(.5,.36,.22,g[t]+r.bay/2,C+.42,c),n,.9),e(`dc`,$(.5,.36,.22,g[t]+r.bay/2,C+.42,-s),n,.9);let O=[],k=n.clone().multiply(qt(0,0,s)),A=r.pats;for(let e=0;e<r.nx;e++){let n=g[e],i=g[e+1],a=A[e%A.length],o=Math.abs(e-(r.nx-1)/2)<.6;rt(t,O,k,{x0:n+y,x1:i-y,y0:l+.06,y1:C-.42,sill:.42,leaves:o?4:e%2?3:4,transom:.58,pat:a[0],tpat:a[1],glow:r.glow*(o?1:.45+.4*(e*7%3)/2),tglow:r.glow*.7,bar:4856852})}let j=(n,r,i,a,o,s)=>{let c=l+.06,u=C-.42;e(`plaster`,$(i-r-2*y+.04,u-c,.18,(r+i)/2,(c+u)/2,0),n,.8),e(`wood`,$(i-r-2*y+.04,.14,.22,(r+i)/2,c+.9,0),n,.6),a&&it(t,O,n.clone().multiply(qt(0,0,.1)),{x:(r+i)/2-.55,y:c+1.25,w:1.1,h:.95,pat:o,glow:s,leaves:2,bar:4856852})},M=n.clone().multiply(qt(0,0,-s,Math.PI));for(let e=0;e<r.nx;e++)j(M,-g[e+1],-g[e],e===1||e===3,Ze.GRID,e===1?r.glow*.25:0);for(let e of[-1,1]){let t=n.clone().multiply(qt(e*o,0,0,e*Math.PI/2));for(let n=0;n<r.nz;n++){let i=_[n],a=_[n+1];j(t,e>0?-a:i,e>0?-i:a,n===0,n%2?Ze.BIT:Ze.GRID,e>0?r.glow*.4:0)}}for(let t of O)e(`red`,t,null,.6);e(`dc`,$(1.9,.72,.08,0,C+.62,c+.34),n,.9);let ee=(c-s)/2,N=C+.78,te=n.clone().multiply(qt(0,0,ee));return Kt(e,{A:o+r.eave,B:(c+s)/2+r.eave,OUT:1,YE:N,LIFT:r.lift,LP:2.4,H:N+r.ridge,XG:Math.max(1.2,o-r.bay*1.15),VB:.5},i,te),a}function Qt(e){let t=Xt(e),n=Math.cos(e.rot),r=Math.sin(e.rot),i=(t.px0+t.px1)/2,a=(t.pz0+t.pz1)/2;return{x:e.x+i*n+a*r,z:e.z-i*r+a*n,hx:(t.px1-t.px0)/2,hz:(t.pz1-t.pz0)/2,yaw:e.rot}}function $t(e,t,n,r,i,a,o){let s=Math.cos(a),c=Math.sin(a),l=(e,t)=>[r+e*s+t*c,i-e*c+t*s],u=J.precinct.GW,d=.3;e(`stone`,$(2*u+1.4,.4,2.2,0,-.14,0),n,.45);for(let r of[-1,1]){e(`stone`,$(.9,.06,.9,r*u,.09,0),n,.45),e(`red`,Ht(d*.9,d,3.2,16,r*u,1.7200000000000002,0),n,.6);let[i,a]=l(r*u,0);t.push({x:i,z:a,r:Ut(d,16)})}e(`dc`,$(2*u+1.2,.38,.36,0,3.22,0),n,.9),e(`dc`,$(2*u+1.5,.2,.62,0,3.5100000000000002,0),n,.9);for(let t=-3;t<=3;t++){let r=t*(u+.6)/3;for(let t=0;t<3;t++)e(`dc`,$(.22,.17,.75+t*.45,r,3.7+t*.17,0),n,.9),e(`dc`,$(.42+t*.16,.15,.22,r,3.7100000000000004+t*.17,0),n,.9)}e(`wood`,$(1.5,.62,.07,0,2.72,.24),n,.6),e(`dc`,$(1.32,.46,.03,0,2.72,.28),n,.9),Kt(e,{A:u+2,B:2.4,OUT:.55,YE:4.220000000000001,LIFT:.5,LP:2.4,H:5.5200000000000005,XG:u-.2,VB:.5},o,n);let f=new D(0,2.6,2.2).applyMatrix4(n);dt(f.x,f.y,f.z,7.5,1.1,.35)}function en(){return[J.hallL,J.hallR]}function tn(){let e=J.precinct;return{x:W(e.z),z:e.z}}function nn(){let e=J.precinct,t=tn(),n=J.frameWall,r=J.midJeongja.wall;return[[e.x0-.31,e.z,t.x-e.GW,e.z],[t.x+e.GW,e.z,e.x1+.31,e.z],[e.x0,e.z-.31,e.x0,e.zBack],[e.x1,e.z-.31,e.x1,e.zBack],[n.x-.31,n.z,n.x+n.ax,n.z],[n.x,n.z-.31,n.x,n.z-n.az],[r.x-.31,r.z0,r.x1,r.z0],[r.x,r.z0-.31,r.x,r.z1]]}function rn(){let e=J.midJeongja,t=Math.cos(e.rot),n=Math.sin(e.rot);return{x:e.x+.5*n,z:e.z+.5*t,hx:3.9,hz:3.9,yaw:e.rot}}var an=()=>[...en().map(Qt),rn()];function on(e,t){let n=0;for(let r of an()){let i=Math.cos(r.yaw),a=Math.sin(r.yaw),o=e-r.x,s=t-r.z,c=o*i-s*a,l=o*a+s*i,u=Math.hypot(Math.max(Math.abs(c)-r.hx,0),Math.max(Math.abs(l)-r.hz,0));n=Math.max(n,1-ie.smoothstep(u,1.5,4.5))}for(let[r,i,a,o]of nn()){let s=a-r,c=o-i,l=s*s+c*c,u=Math.min(1,Math.max(0,((e-r)*s+(t-i)*c)/l)),d=Math.hypot(e-r-s*u,t-i-c*u);n=Math.max(n,1-ie.smoothstep(d,.7,1.7))}let r=tn(),i=Math.hypot(Math.max(Math.abs(e-r.x)-J.precinct.GW-.6,0),Math.max(Math.abs(t-r.z)-1.2,0));return n=Math.max(n,1-ie.smoothstep(i,.5,2))}function sn(){let e=tn();return[...an(),{x:e.x,z:e.z,hx:J.precinct.GW+1,hz:1.4,yaw:0}]}function cn(e,t,n=1.5){for(let r of an()){let i=Math.cos(r.yaw),a=Math.sin(r.yaw),o=e-r.x,s=t-r.z;if(Math.abs(o*i-s*a)<r.hx+n&&Math.abs(o*a+s*i)<r.hz+n)return!0}for(let[r,i,a,o]of nn()){let s=a-r,c=o-i,l=s*s+c*c,u=Math.min(1,Math.max(0,((e-r)*s+(t-i)*c)/l));if(Math.hypot(e-r-s*u,t-i-c*u)<.31+n)return!0}let r=tn();return Math.abs(e-r.x)<J.precinct.GW+.6+n&&Math.abs(t-r.z)<1+n}function ln(e,t,n,r,{terrainHeight:i,res:a,resFar:o,rand:s}){for(let[t,n,a,o]of nn())Yt(e,r,i,t,n,a,o);let c=tn();$t(e,r,qt(c.x,i(c.x,c.z),c.z,0),c.x,c.z,0,a);for(let t of en()){let o=i(t.x,t.z);Zt(e,n,qt(t.x,o,t.z,t.rot),t,a);let s=Qt(t);r.push({type:`box`,x:s.x,z:s.z,hx:s.hx,hz:s.hz,yaw:s.yaw})}let l=J.farRoofs;for(let[e,n,r,a,c]of l){let l=qt(e,i(e,n)-.3,n,r+(s()-.5)*.2);t(`plaster`,$(2*a-3.2,4.2,2*c-3,0,2.1,0),l,.8),t(`stone`,$(2*a-1.6,1,2*c-1.4,0,.3,0),l,.45);let u=4.6;Kt(t,{A:a,B:c,OUT:.8,YE:u,LIFT:1.1,LP:2.4,H:u+c*.85,XG:Math.max(1,a-c-.6),VB:.5},o,l)}}var un=new D(0,1,0),dn=(e,t,n,r,i=0,a=0,o=0)=>Ye(e,t,n,r,i,a-n/2,o),fn=(e,t)=>e*(1+Math.cos(Math.PI/t))/2,pn=.22;function mn(e,t,n,r){let i=Rt(t,n);for(let t of i.top)e(`tile`,t,r,0);for(let t of i.under)e(`soffit`,t,r,0);for(let t of i.ridges)e(`ridge`,t,r,.5);for(let t of i.gables)e(`wood`,t,r,.6)}function hn(e,t,r,i,o,s=`x`){let c=Math.abs(i-r),l=Math.max(1,Math.round(c/2.4));for(let n=0;n<l;n++){let a=Math.min(r,i)+(n+.5)*c/l,u=c/l+.02;e(`rubble`,s===`x`?$(u,2.4,.62,a,.8,o):$(.62,2.4,u,o,.8,a),t,.6)}let u=new a;u.moveTo(-.52,0),u.lineTo(.52,0),u.lineTo(.05,.3),u.lineTo(-.05,.3),u.closePath();let d=new n(u,{depth:c+.1,bevelEnabled:!1,curveSegments:1});d.clearGroups(),d.translate(0,2,-(c+.1)/2);let f=new R(1.04,.07,c+.1);f.translate(0,2,0);let p=new R(.16,.1,c+.14);p.translate(0,2.33,0);let m=(r+i)/2;for(let n of[d,f,p])s===`x`&&n.rotateY(Math.PI/2),n.translate(s===`x`?m:o,0,s===`x`?o:m),e(`wallTile`,n,t,.5)}function gn(e,t,n,r,a,o){let{x:s,z:c,rot:l,wx:u,wz:d}=r,f=new I().compose(new D(s,a,c),new i().setFromAxisAngle(un,l),new D(1,1,1)),p=Math.cos(l),m=Math.sin(l),h=(e,t)=>[s+e*p+t*m,c-e*m+t*p],g=(e,t,r,i)=>{let[a,o]=h(e,t);n.push({type:`box`,x:a,z:o,hx:r,hz:i,yaw:l})},_=4.3;hn(e,f,-d-.31,d+.31,-u,`z`),hn(e,f,-d-.31,d+.31,u,`z`),hn(e,f,-u,u,-d,`x`),hn(e,f,-u,-4.3,d,`x`),hn(e,f,_,u,d,`x`),g(-u,0,.31,d+.31+.01),g(u,0,.31,d+.31+.01),g(0,-d,u+.01,.31),g(-(u+_)/2,d,(u-_)/2+.01,.31),g((u+_)/2,d,(u-_)/2+.01,.31);{let t=f.clone().multiply(new I().makeTranslation(0,0,d)),r=[-4.3,-1.7,1.7,_],i=[-1.3,0,1.3];e(`stone`,$(9.6,.4,3.6,0,-.14,0),t,.45);for(let a of r)for(let r of i){let i=Math.abs(a)<2?4.4:3.8;e(`red`,dn(pn,pn,i,16,a,i/2,r),t,.6);let[o,s]=h(a,d+r);n.push({x:o,z:s,r:fn(pn,16)})}e(`wood`,$(2*_,.26,.3,0,.13,0),t,.6);for(let n of[-1,1])e(`plaster`,$(2.1999999999999997,2.9,.26,n*6/2,1.71,0),t,.8),e(`wood`,$(2.5999999999999996,.18,.3,n*6/2,3.2,0),t,.6);e(`red`,$(2.96,3.5,.12,0,2.01,0),t,.6),e(`wood`,$(.05,3.5,.14,0,2.01,0),t,.6),e(`wood`,$(3.4,.22,.3,0,3.86,0),t,.6);for(let n of[-1,1])for(let r of[-.7,.7])for(let i of[.9,1.9,2.9])e(`wallTile`,$(.12,.12,.04,r,i,n*.07),t,0);n.push((()=>{let[e,t]=h(0,d);return{type:`box`,x:e,z:t,hx:_,hz:.15,yaw:l}})());for(let n of i)n&&(e(`dc`,$(9,.32,.28,0,3.75,n),t,.9),e(`dc`,$(3.8,.32,.28,0,4.36,n),t,.9));for(let n of r)e(`dc`,$(.28,.3,2.9,n,Math.abs(n)<2?4.4:3.8,0),t,.9);mn(e,{A:2.75,B:2.55,OUT:.4,YE:4.75,LIFT:.45,H:6.9,XG:1.4,VB:.5},o,t);for(let n of[-1,1])mn(e,{A:1.75,B:2.3,OUT:.3,YE:4.05,LIFT:.3,H:5.55,XG:.7,VB:.5},o*.7,t.clone().multiply(new I().makeTranslation(n*3.05,0,0)))}let v=Xt(r);Zt(e,t,f.clone().multiply(new I().makeTranslation(0,0,-d+1.81-v.pz0)),r,o)}function _n(e,t=0){return{x:e.x,z:e.z,hx:e.wx+.31+t,hz:e.wz+1.6+.31+t}}function vn(e,t,n,r=0){return e.some(e=>{let i=_n(e,r);return Math.abs(t-i.x)<i.hx&&Math.abs(n-i.z)<i.hz})}var yn=.35;function bn(e,t){return t>95?Math.hypot(e-W(95),t-95):t<Ee?Math.hypot(e-W(Ee),t-Ee):Math.abs(e-W(t))}var xn=null;function Sn(e,t){let n=Cn(e,t),r=J.jeongja,i=Math.hypot(e-r.x,t-r.z);i<r.r+12&&(n=Fe(n,Cn(r.x,r.z)+.3,1-X(r.r,r.r+12,i)));for(let r of[J.hallB]){let i=_n(r),a=Math.hypot(Math.max(Math.abs(e-i.x)-i.hx,0),Math.max(Math.abs(t-i.z)-i.hz,0));a<24&&(n=Fe(n,Cn(r.x,r.z)+.15,1-X(8,24,a)))}xn||=sn().map(e=>({...e,c:Math.cos(e.yaw),s:Math.sin(e.yaw),h:Cn(e.x,e.z)+.05}));for(let r of xn){let i=e-r.x,a=t-r.z,o=i*r.c-a*r.s,s=i*r.s+a*r.c,c=Math.hypot(Math.max(Math.abs(o)-r.hx,0),Math.max(Math.abs(s)-r.hz,0));c<14&&(n=Fe(n,r.h,1-X(1.5,14,c)))}return n}function Cn(e,t){let n=Math.abs(e-W(Math.max(Math.min(t,95),Ee))*.6),r=.35+.65*X(12,70,n),i=(Ne(e*.011+3.1,t*.011-1.7,4)-.5)*7*r;i+=Math.sin(e*.027+1.3)*.5+Math.sin(t*.021+.4)*.7;let a=X(70,250,n)**1.4;i+=a*(22+30*Ne(e*.007,t*.007+9,3))+a*Pe(e*.018,t*.018,4)**1.5*26,i+=X(-125,-230,t)*(7+9*Ne(e*.012,t*.012,3))*(1-.6*X(80,10,Math.abs(e+25))),i+=X(80,260,t)*(24+10*Ne(e*.012+4,t*.012,3));let o=Math.hypot(e-B.x,t-B.z),s=Math.max(V.x0-6-e,0,e-V.x1-6),c=Math.max(V.z0-6-t,0,t-(B.z+6)),l=Math.hypot(s,c),u=Math.max(1-X(B.paveR+1,B.paveR+14,o),1-X(0,12,l));i=Fe(i,yn,u);let d=bn(e,t);return i-=.12*(1-X(De,De+2.5,d))}function wn(n){let{scene:r,quality:i}=n,a=i.tier===`high`?200:i.tier===`med`?120:96,o=a+1,s=640/a,l=new Float32Array(o*o);for(let e=0;e<o;e++)for(let t=0;t<o;t++)l[e*o+t]=Sn(-320+t*s,-320+e*s);function u(e,t){let n=(e+320)/s,r=(t+320)/s;n=Math.min(Math.max(n,0),a-1e-6),r=Math.min(Math.max(r,0),a-1e-6);let i=Math.floor(n),c=Math.floor(r),u=n-i,d=r-c,f=l[c*o+i],p=l[(c+1)*o+i],m=l[(c+1)*o+i+1],h=l[c*o+i+1];return u+d<=1?f+(h-f)*u+(p-f)*d:m+(p-m)*(1-u)+(h-m)*(1-d)}let d=yn+V.h;function f(e,t){let n=u(e,t);if(e>=V.x0&&e<=V.x1&&t>=V.z0&&t<=V.z1)n=Math.max(n,d),Math.abs(e-U.cx)<=U.hx&&Math.abs(t-U.cz)<=U.hz&&(n=Math.max(n,d+U.floorH));else if(e>=H.x0&&e<=H.x1&&t>H.z0&&t<=H.z1){let e=Math.floor((H.z1-t)/((H.z1-H.z0)/H.n));n=Math.max(n,yn+V.h*(e+1)/(H.n+1))}return n}let m=new Float32Array(o*o*3);for(let e=0;e<o;e++)for(let t=0;t<o;t++){let n=(e*o+t)*3;m[n]=-320+t*s,m[n+1]=l[e*o+t],m[n+2]=-320+e*s}let h=new Uint32Array(a*a*6),g=0;for(let e=0;e<a;e++)for(let t=0;t<a;t++){let n=e*o+t,r=(e+1)*o+t,i=(e+1)*o+t+1,a=e*o+t+1;h[g++]=n,h[g++]=r,h[g++]=a,h[g++]=r,h[g++]=i,h[g++]=a}let _=new P;_.setAttribute(`position`,new N(m,3)),_.setIndex(new N(h,1)),_.computeVertexNormals(),_.computeBoundingSphere();let v=new pe(l,o,o,t,e);v.minFilter=v.magFilter=ue,v.needsUpdate=!0;let y=new Uint8Array(1048576),b=new Uint8Array(262144);for(let e=0;e<512;e++)for(let t=0;t<512;t++){let n=-320+(t+.5)/512*640,r=-320+(e+.5)/512*640,i=u(n,r),a=Math.abs(u(n+2,r)-u(n-2,r))+Math.abs(u(n,r+2)-u(n,r-2)),o=Ne(n*.03,r*.03,2),s=Ne(n*.011+5,r*.011-2,3),c=1-X(6,13,i+(o-.5)*7+(s-.5)*5);c*=1-X(1.8,3.8,a),c*=1-X(255,300,Math.max(Math.abs(n),Math.abs(r)));let l=Math.max(-31-n,0,n-31),d=Math.max(-111-r,0,r+39),f=1-X(0,9+o*6,Math.hypot(l,d));c*=1-f,c*=X(-122,-112,r+(o-.5)*14)+X(45,60,Math.abs(n))*(1-X(-122,-112,r));let p=bn(n,r),m=X(De+.35,De+1.6+Ne(n*.4,r*.4,2)*.8,p),h=Math.hypot(n-B.x,r-B.z),g=X(B.paveR+1.5,B.paveR+7,h),_=c;c*=m*g;let v=(1-X(.25,.6,_))*(1-X(2.6,4.4,a))*(.45+.55*X(.3,.5,Ne(n*.045+9,r*.045,3)*.7+s*.5));v*=(1-f*.85)*m*g,v*=1-X(285,315,Math.max(Math.abs(n),Math.abs(r))),v=0;let x=X(6,20,i),S=X(.45,.66,Ne(n*.017+2,r*.017-7,4)*.75+x*.42+(o-.5)*.12);S*=(1-X(4.5,7.5,a))*(1-X(.05,.45,c))*(1-f)*m,S*=1-(1-X(16,40,Math.hypot(n-we.x,r-we.z)));let C=J.jeongja,w=J.village,T=1-X(C.r-1,C.r+5,Math.hypot(n-C.x,r-C.z)),E=1-X(w.r-6,w.r+8,Math.hypot(n-w.x,r-w.z)),D=(1-X(4,9,Math.abs(r-J.hongsal.z)))*(1-X(4,7,Math.abs(n-W(J.hongsal.z))))+(1-X(4,9,Math.abs(r-J.iljumun.z)))*(1-X(5,8,Math.abs(n-W(J.iljumun.z)))),O=0;O=on(n,r);for(let e of[J.hallB]){let t=_n(e),i=Math.hypot(Math.max(Math.abs(n-t.x)-t.hx,0),Math.max(Math.abs(r-t.z)-t.hz,0));O=Math.max(O,1-X(2.5,6+o*3,i))}let k=Math.min(1,Math.max(T,E,D,O));S*=1-k,v*=1-.7*S,v*=1-.6*T-.5*E,c*=1-k,b[e*512+t]=Math.round(Math.max(0,Math.min(1,S))*255);let A=1-X(De-.2,De+1.2,p),j=1-X(B.paveR-.3,B.paveR+.3,h),M=(e*512+t)*4;y[M]=Math.round(Math.max(0,Math.min(1,c))*255),y[M+1]=Math.round(A*255),y[M+2]=Math.round(j*255),y[M+3]=Math.round(Math.max(0,Math.min(1,v))*255)}let x=new pe(y,512,512,p,c);x.minFilter=x.magFilter=E,x.needsUpdate=!0;let S=(e,t)=>{let n=Math.min(511,Math.max(0,Math.floor((e+320)/640*512))),r=Math.min(511,Math.max(0,Math.floor((t+320)/640*512)));return y[(r*512+n)*4]/255},C=new pe(b,512,512,t,c);C.minFilter=C.magFilter=E,C.needsUpdate=!0;let w=(e,t)=>{let n=Math.min(511,Math.max(0,Math.floor((e+320)/640*512))),r=Math.min(511,Math.max(0,Math.floor((t+320)/640*512)));return b[r*512+n]/255},T=(e,t)=>{let n=Math.min(511,Math.max(0,Math.floor((e+320)/640*512))),r=Math.min(511,Math.max(0,Math.floor((t+320)/640*512)));return y[(r*512+n)*4+3]/255},k={uTime:{value:0},uMask:{value:x},uForest:{value:C},uHalf:{value:320},uSunCol:{value:new O(1,.8,.55)},uFocus:{value:new D(0,-999,0)}},A=new se({color:0xffffff});A.onBeforeCompile=e=>{Object.assign(e.uniforms,k),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
varying vec3 vWPos;
varying vec3 vWNrm;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normal;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
varying vec3 vWPos;
varying vec3 vWNrm;
uniform float uTime;
uniform sampler2D uMask;
uniform sampler2D uForest;
uniform float uHalf;
uniform vec3 uSunCol;
uniform vec3 uFocus;
vec3 gCarpetGlow = vec3(0.0);
${Re}
vec3 groundColor(vec3 wp, vec3 wn){
  vec2 p = wp.xz;
  vec4 m = texture2D(uMask, (p + uHalf) / (2.0 * uHalf));
  float n1 = wNoise(p * 0.08), n2 = wNoise(p * 0.55 + 3.0), n3 = wNoise(p * 2.9 + 1.0);
  float dC = distance(cameraPosition.xz, p);
  // dry hill grass / scrub
  vec3 grass = mix(${q(K(5919794))}, ${q(K(8219708))}, n1);
  grass = mix(grass, ${q(K(4409900))}, smoothstep(0.55, 0.8, n2) * 0.7);
  grass *= 0.8 + 0.35 * n3;
  // granite on steep slopes and high ground
  float slope = 1.0 - wn.y;
  vec3 rock = mix(${q(K(G.graniteDark))}, ${q(K(G.granite))}, n2 * 0.8 + n3 * 0.2);
  vec3 col = mix(grass, rock, smoothstep(0.18, 0.38, slope + (n1 - 0.5) * 0.2));
  // dirt path band
  vec3 dirt = mix(${q(K(5194032))}, ${q(K(8021320))}, n2 * 0.7 + n3 * 0.3);
  col = mix(col, dirt, m.g);
  // barley carpet: dark straw under the near stalks, matching the field's colour further out
  float g = windGust(p, uTime);
  vec3 farB = mix(${q(K(G.barleyShadow))}, ${q(K(G.barleyRipe))}, 0.6 + 0.25 * n1 + 0.15 * n2) * (0.72 + 0.75 * g);
  vec3 nearB = mix(${q(K(2893335))}, ${q(K(4865314))}, n2 * 0.6 + n3 * 0.4);
  farB *= fieldPatch(p);
  vec3 carpet = mix(nearB, farB, smoothstep(10.0, 55.0, dC));
  // trampled straw under the hero: pale flattened stalks instead of a dark hole
  float dF = distance(p, uFocus.xz);
  // trampled straw bed under the hero: pale flattened stalks, lit (no dark hole)
  float trK = (1.0 - smoothstep(0.6, 2.8, dF)) * m.r;
  carpet = mix(carpet, ${q(K(0x9a8250))} * (0.85 + 0.25 * n3) * (0.85 + 0.3 * smoothstep(0.3, 0.7, n2)), (1.0 - smoothstep(0.6, 2.8, dF)) * 0.75);
  carpet *= farFieldDim(wp, cameraPosition);
  col = mix(col, carpet, m.r);
  // silver-grass meadow: tawny with pale plume sheen further out
  vec3 meadowC = mix(${q(K(4078626))}, ${q(K(6970938))}, 0.35 + 0.4 * n1 + 0.25 * n2) * (0.8 + 0.4 * g);
  meadowC = mix(meadowC, ${q(K(6962726))}, smoothstep(0.6, 0.85, n2) * 0.5);
  col = mix(col, meadowC, m.a * (1.0 - m.r) * 0.85);
  // woods seen from afar: mottled canopy (dark pine greens, rusty/amber autumn oaks) over a dark floor
  float fo = texture2D(uForest, (p + uHalf) / (2.0 * uHalf)).r;
  if (fo > 0.003) {
    float cn = wNoise(p * 0.21) * 0.6 + wNoise(p * 0.6 + 7.0) * 0.4;
    float au = smoothstep(0.55, 0.75, wNoise(p * 0.035 + 11.0));
    vec3 canopy = mix(${q(K(1844246))}, ${q(K(3424298))}, smoothstep(0.35, 0.75, cn));
    canopy = mix(canopy, mix(${q(K(5909016))}, ${q(K(9069350))}, cn), au * 0.7);
    canopy *= 0.55 + 0.6 * smoothstep(0.25, 0.7, cn);
    float cover = smoothstep(0.0, 0.6, fo) * smoothstep(25.0, 90.0, dC);
    col = mix(col, mix(${q(K(2762264))}, canopy, cover), smoothstep(0.0, 0.35, fo));
  }
  col *= mix(0.62, 1.0, cloudShadow(p, uTime));
  // the lit/backlit barley canopy brightness the flat ground cannot get from its up-facing normal
  vec3 V = normalize(wp - cameraPosition);
  float front = max(-dot(V, SUN_DIR), 0.0);
  float back = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
  gCarpetGlow = m.r * smoothstep(12.0, 45.0, dC) * farB * uSunCol * (0.06 * front + 0.4 * back + 0.06);
  // bounce off the surrounding lit crop keeps the straw bed readable inside the hero's own shadow
  gCarpetGlow += trK * ${q(K(0x9a8250))} * uSunCol * 0.1;
  // plaza flagstones (running bond granite slabs)
  if (m.b > 0.001) {
    vec2 q = p * vec2(0.85, 1.15);
    float row = floor(q.y);
    q.x += fract(row * 0.618) * 1.7;
    vec2 cell = floor(q); vec2 f = fract(q);
    float s = wHash12(cell + row * 7.1);
    float grout = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.05, f.y) * smoothstep(1.0, 0.95, f.y);
    vec3 slab = mix(${q(K(6973023))}, ${q(K(0x9a958a))}, s) * (0.85 + 0.25 * n3);
    // worn edges: chipped, paler arrises and a dished, darker centre from centuries of feet
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    slab *= mix(1.12, 0.9, smoothstep(0.04, 0.3, edge));
    // a hairline crack across about half the slabs
    float ca = wHash12(cell + 3.7) * 6.2831;
    vec2 cd = vec2(cos(ca), sin(ca));
    float crk = abs(dot(f - 0.5 - (wHash12(cell + 9.1) - 0.5) * 0.4, vec2(-cd.y, cd.x)) + 0.03 * sin(dot(f, cd) * 23.0));
    slab *= 1.0 - 0.55 * (1.0 - smoothstep(0.004, 0.016, crk)) * step(0.5, wHash12(cell + 1.3));
    // joints: pale ash, with embers smouldering in some of them
    float joint = 1.0 - grout;
    vec3 ash = mix(${q(K(3814962))}, ${q(K(9078144))}, smoothstep(0.3, 0.8, n3));
    slab = mix(slab, ash, joint);
    float emb = joint * smoothstep(0.86, 0.96, fract(wHash12(floor(p * 1.3)) + n1 * 0.25)) * (0.55 + 0.45 * sin(uTime * 2.3 + wHash12(floor(p * 3.1)) * 30.0));
    gCarpetGlow += m.b * emb * vec3(1.6, 0.42, 0.08) * 0.8;
    // the eclipse corona and the braziers keep the worn stone readable (no black void under the boss)
    gCarpetGlow += m.b * slab * vec3(0.55, 0.36, 0.22) * 0.16;
    // weathering: moss/dirt at the rim
    slab = mix(slab, dirt * 0.8, smoothstep(0.5, 1.0, n1) * 0.35);
    col = mix(col, slab, m.b);
    // warm pools of brazier light on the rim paving
    for (int i = 0; i < 4; i++) {
      float a = radians(i == 0 ? 62.0 : i == 1 ? -62.0 : i == 2 ? 118.0 : -118.0);
      vec2 bp = vec2(${B.x.toFixed(2)}, ${B.z.toFixed(2)}) + vec2(sin(a), cos(a)) * ${(B.r+.6).toFixed(2)};
      float bd = length(p - bp);
      gCarpetGlow += m.b * slab * vec3(1.0, 0.5, 0.2) * pow(max(1.0 - bd / 7.0, 0.0), 2.0) * 1.4;
    }
  }
  return col;
}`).replace(`#include <color_fragment>`,`#include <color_fragment>
diffuseColor.rgb *= groundColor(vWPos, normalize(vWNrm));
totalEmissiveRadiance += gCarpetGlow;`)};let j=new L(_,A);return j.receiveShadow=!0,j.name=`terrain`,r.add(j),{mesh:j,heightAt:f,terrainHeight:u,maskAt:S,meadowAt:T,forestAt:w,forestTex:C,heightTex:v,maskTex:x,cells:a,half:320,step:s,N:o,plazaH:yn,terraceTop:d,setSunColor(e){k.uSunCol.value.copy(e)},update(e,t){k.uTime.value=e,t&&k.uFocus.value.copy(t)}}}function Tn(e,t,n,r){let{data:i,width:a}=r.maskTex.image,o=e.size,s=o*.5,c=o*.045,l=e.fade[3]+c,u=a/(2*r.half),d=1.12*(e.boost||1)/255,f=n.array,p=1/0,m=1/0,h=1/0,g=1/0,_=0;function v(t,n,o){let s=t-h,c=n-g;if(s*s+c*c>l*l)return!1;let f=Math.max(0,Math.min(a-1,Math.floor((t+r.half)*u-.5))),p=Math.max(0,Math.min(a-1,Math.floor((n+r.half)*u-.5))),m=4*(p*a+f),_=f<a-1?m+4:m,v=p<a-1?a*4:0,y=Math.max(i[m],i[_],i[m+v],i[_+v]),b=e.billboard?0:Math.max(i[m+3],i[_+3],i[m+v+3],i[_+v+3]);return Math.max(y,b)*d+.01>=o}return(e,r)=>{let i=r.x-h,a=r.z-g;if(Math.abs(e.x-p)<c&&Math.abs(e.y-m)<c&&i*i+a*a<c*c)return _;p=e.x,m=e.y,h=r.x,g=r.z;let l=0;for(let e=0;e<t.length;e+=4){let n=t[e],r=t[e+1],i=t[e+2],a=n-o*Math.floor((n-p+s)/o),u=r-o*Math.floor((r-m+s)/o);if(!v(a,u,i)){let e=Math.abs(a-p)>=s-c-.001?a<p?o:-o:0,t=Math.abs(u-m)>=s-c-.001?u<m?o:-o:0;if(!(e&&v(a+e,u,i))&&!(t&&v(a,u+t,i))&&!(e&&t&&v(a+e,u+t,i)))continue}f[l++]=n,f[l++]=r,f[l++]=i,f[l++]=t[e+3]}return n.clearUpdateRanges(),l&&(n.addUpdateRange(0,l),n.needsUpdate=!0),_=l/4}}function En(e){let t=1024,n=document.createElement(`canvas`);n.width=1536,n.height=t;let r=n.getContext(`2d`),i=e=>`#`+e.toString(16).padStart(6,`0`),a=(e,t,n)=>{let r=e>>16&255,i=e>>8&255,a=e&255,o=t>>16&255,s=t>>8&255,c=t&255;return`rgb(${Math.round(r+(o-r)*n)},${Math.round(i+(s-i)*n)},${Math.round(a+(c-a)*n)})`};for(let n=0;n<2;n++){let o=n*512;r.save(),r.beginPath(),r.rect(o+4,0,504,t),r.clip();for(let n=0;n<4;n++){let n=o+512*(.12+.76*e()),s=t*(.22+.22*e()),c=(e()-.5)*2,l=7+e()*6;r.beginPath();let u=n+c*512*.32,d=t-s,f=n+c*512*.05,p=t-s*.7;r.moveTo(n-l/2,t),r.quadraticCurveTo(f-l*.4,p,u,d+s*.15*Math.abs(c)),r.quadraticCurveTo(f+l*.4,p,n+l/2,t),r.closePath();let m=r.createLinearGradient(0,t,0,d);m.addColorStop(0,i(3291938)),m.addColorStop(.6,a(5068080,8022068,e())),m.addColorStop(1,i(9863231)),r.fillStyle=m,r.fill()}for(let n=0;n<5;n++){let s=o+512*(.1+.8*(n+.2+.6*e())/5),c=115+e()*30,l=(e()-.5)*.7+(s-o-256)/512*.5,u=t*(.17+e()*.16),d=s+Math.sin(l)*(t-u)*.25,f=r.createLinearGradient(0,t,0,u);f.addColorStop(0,i(3818022)),f.addColorStop(.5,i(7299634)),f.addColorStop(1,i(9991734)),r.strokeStyle=f,r.lineWidth=4.5,r.lineCap=`round`,r.beginPath(),r.moveTo(s,t),r.quadraticCurveTo(s,u+(t-u)*.4,d,u+c*Math.cos(l)*.95),r.stroke();let p=Math.sin(l),m=-Math.cos(l),h=d,g=u+c*Math.cos(l)*.95,_=150+e()*60;r.lineCap=`round`;for(let t=0;t<9;t++){let n=(t+.5)/9;for(let t of[-1,1]){let i=h+p*c*n+-m*t*5,o=g+m*c*n+p*t*5,s=t*(.1+.12*(1-n))+(e()-.5)*.08,u=Math.sin(l+s),d=-Math.cos(l+s),f=_*(.75+.35*n);r.strokeStyle=a(0xc49a4c,0xe6c274,e()),r.globalAlpha=.95,r.lineWidth=2.2,r.beginPath(),r.moveTo(i,o),r.quadraticCurveTo(i+u*f*.5,o+d*f*.5,i+u*f+t*6,o+d*f),r.stroke()}}r.globalAlpha=1;for(let t=0;t<9;t++){let n=t/9;for(let t of[-1,1]){let i=h+p*c*(n+.04*(t+1))+-m*t*6,o=g+m*c*(n+.04*(t+1))+p*t*6,s=1-n*.35;r.save(),r.translate(i,o),r.rotate(l+t*.25),r.fillStyle=a(0xb07f34,0xd8a84e,e()),r.beginPath(),r.ellipse(0,0,8.5*s,13.5*s,0,0,Math.PI*2),r.fill(),r.fillStyle=`rgba(255,230,160,0.4)`,r.beginPath(),r.ellipse(-t*1.5,-2,2.2*s,6*s,0,0,Math.PI*2),r.fill(),r.restore()}}}r.restore()}{let n=1024;r.save(),r.beginPath(),r.rect(1028,0,504,t),r.clip();for(let o=0;o<11;o++){let o=n+512*(.2+.6*e()),s=t*(.35+.35*e()),c=(e()-.5)*2.2,l=6+e()*5,u=o+c*512*.42,d=t-s+s*.25*Math.abs(c),f=o+c*512*.1,p=t-s*.95;r.beginPath(),r.moveTo(o-l/2,t),r.quadraticCurveTo(f-l*.4,p,u,d),r.quadraticCurveTo(f+l*.4,p,o+l/2,t),r.closePath();let m=r.createLinearGradient(0,t,0,t-s);m.addColorStop(0,i(3817252)),m.addColorStop(.55,a(7038516,9071162,e())),m.addColorStop(1,a(0xa08850,0xb07a52,e())),r.fillStyle=m,r.fill()}for(let o=0;o<4;o++){let s=n+512*(.18+.64*(o+.5*e())/4),c=t*(.04+.14*e()),l=(e()-.5)*.5+(s-n-256)/512*.6,u=s+Math.sin(l)*(t-c)*.3;r.strokeStyle=i(9075274),r.lineWidth=3.2,r.lineCap=`round`,r.beginPath(),r.moveTo(s,t),r.quadraticCurveTo(s,c+(t-c)*.45,u,c+40),r.stroke();let d=e()<.5?-1:1,f=190+e()*70,p=u,m=c+40;for(let t=0;t<26;t++){let n=t/25,i=p+n*n*d*55+Math.sin(l)*n*30,o=m-n*f*.62+n*n*f*.35;for(let t=0;t<9;t++){let t=(e()-.5)*1.3+d*.5*n,s=(36+e()*46)*(1-.45*n),c=-Math.PI/2+t+d*.6*n,l=e();r.strokeStyle=l<.55?a(0xe9e2d2,0xfaf6ec,e()):l<.85?a(0xd8c4ae,0xe6d0c0,e()):a(0xb89a7a,0xc8ab8a,e()),r.lineWidth=2+e()*1.3,r.beginPath(),r.moveTo(i,o),r.quadraticCurveTo(i+Math.cos(c)*s*.5,o+Math.sin(c)*s*.5,i+Math.cos(c)*s+d*8,o+Math.sin(c)*s+s*.2),r.stroke()}}}r.restore()}let o=r.getImageData(0,0,1536,t).data,s=new Uint8Array(1536*t*4);for(let e=0;e<t;e++){let t=1023-e;for(let n=0;n<1536;n++){let r=(t*512*3+n)*4,i=(e*512*3+n)*4,a=o[r+3];a<8?(s[i]=150,s[i+1]=122,s[i+2]=60,s[i+3]=0):(s[i]=o[r],s[i+1]=o[r+1],s[i+2]=o[r+2],s[i+3]=a)}}let l=(e=>{let t=0;for(let n=3;n<e.length;n+=4)e[n]>=128&&t++;return t/(e.length/4)})(s),d=[{data:s,width:1536,height:t}];for(let e=1536,n=t;e>1||n>1;){let t=d[d.length-1],r=Math.max(1,e>>1),i=Math.max(1,n>>1),a=new Uint8Array(r*i*4),o=new Uint32Array(256);for(let e=0;e<i;e++)for(let n=0;n<r;n++){let i=Math.min(t.width-1,n*2),s=Math.min(t.width-1,n*2+1),c=Math.min(t.height-1,e*2),l=Math.min(t.height-1,e*2+1),u=(e*r+n)*4;for(let e=0;e<4;e++)a[u+e]=t.data[(c*t.width+i)*4+e]+t.data[(c*t.width+s)*4+e]+t.data[(l*t.width+i)*4+e]+t.data[(l*t.width+s)*4+e]+2>>2;o[a[u+3]]++}let s=l*r*i,c=0,u=255;for(;u>1&&(c+=o[u],!(c>=s));u--);let f=128/Math.max(u,1);for(let e=3;e<a.length;e+=4)a[e]=Math.min(255,Math.round(a[e]*f));d.push({data:a,width:r,height:i}),e=r,n=i}let f=new pe(s,1536,t,p,c);return f.colorSpace=u,f.mipmaps=d,f.generateMipmaps=!1,f.minFilter=w,f.magFilter=E,f.wrapS=f.wrapT=ne,f.anisotropy=4,f.needsUpdate=!0,f}function Dn(e,t,n){let r=[],i=[],a=[],o=[],s=t?[[1,0],[0,1]]:[[1,0]];for(let[t,c]of s){let s=r.length/3;for(let o of e)for(let e of[-.5,.5])r.push(t*e*n,o,c*e*n),i.push(e+.5,o),a.push(c,0,-t);for(let t=0;t<e.length-1;t++){let e=s+t*2;o.push(e,e+1,e+2,e+1,e+3,e+2)}}let c=new l;return c.setAttribute(`position`,new F(r,3)),c.setAttribute(`uv`,new F(i,2)),c.setAttribute(`normal`,new F(a,3)),c.setIndex(o),c}var On=`
uniform float uTime;
uniform vec2 uCenter;
uniform float uSize;
uniform vec4 uFade;
uniform sampler2D uHeight;
uniform sampler2D uMask;
uniform float uHalf;
uniform float uCells;
uniform float uStep;
uniform vec4 uPush[4];
uniform vec4 uPushV[4];
uniform vec4 uTrail[8];
uniform vec4 uSight;
uniform float uHeightScale;
uniform float uWidthScale;
uniform float uBillboard;
uniform float uFieldBoost;
uniform float uMeadow;
uniform float uNormUp;
varying float vIsG;
varying float vPush;
attribute vec4 aInst;
varying float vH;
varying float vGust;
varying vec3 vTint;
varying vec3 vBWPos;
varying float vCloud;
${Re}
float terrainH(vec2 p){
  vec2 f = clamp((p + uHalf) / uStep, vec2(0.0), vec2(uCells - 0.001));
  ivec2 c = ivec2(floor(f)); vec2 w = f - vec2(c);
  float a = texelFetch(uHeight, c, 0).r;
  float b = texelFetch(uHeight, c + ivec2(0, 1), 0).r;
  float cc = texelFetch(uHeight, c + ivec2(1, 1), 0).r;
  float d = texelFetch(uHeight, c + ivec2(1, 0), 0).r;
  if (w.x + w.y <= 1.0) return a + (d - a) * w.x + (b - a) * w.y;
  return cc + (b - cc) * (1.0 - w.x) + (d - cc) * (1.0 - w.y);
}
`,kn=`
vec2 rel = mod(aInst.xy - uCenter + 0.5 * uSize, uSize) - 0.5 * uSize;
vec2 wxz = uCenter + rel;
float seed = aInst.w;
float rank = aInst.z;
float dC = distance(wxz, cameraPosition.xz);
float dens = smoothstep(uFade.x, uFade.y, dC) * (1.0 - smoothstep(uFade.z, uFade.w, dC));
vec4 mk = textureLod(uMask, (wxz + uHalf) / (2.0 * uHalf), 0.0);
float isG = step(fract(seed * 5.77) * (mk.r + mk.a) + 1e-4, mk.a) * uMeadow; // silver grass where the meadow channel wins
float fm = mix(mk.r, mk.a * 0.92, isG);
vIsG = isG;
float keep = smoothstep(rank, rank + 0.12, dens * min(fm * uFieldBoost, 1.0) * 1.12);
float hs = (0.8 + 0.42 * fract(seed * 7.31) + uBillboard * (fract(seed * 3.17) - 0.5) * 0.16) * uHeightScale * mix(0.72, 1.0, fm) * mix(0.55, 1.0, keep) * mix(1.0, 1.25, isG);
float Ht = 1.08 * hs * step(0.001, keep);
float rot = seed * 6.2831853;
float cr = cos(rot), sr = sin(rot);
float wsc = uWidthScale * (0.85 + 0.3 * fract(seed * 3.71)) * step(0.001, keep);
float baseY = terrainH(wxz);
{
  // blades right at the lens (low orbit cameras) shrink away instead of crossing the screen
  float dh = distance(wxz, cameraPosition.xz);
  float vg = max(cameraPosition.y - (baseY + Ht), 0.0);
  float nf = smoothstep(0.45, 1.1, length(vec2(dh, vg)));
  // thin the crop near the follow camera so large blurred blades never fill the lower frame
  float thin = (1.0 - smoothstep(1.5, 4.5, dh)) * (1.0 - uBillboard);
  nf *= step(0.6 * thin, fract(seed * 5.77)) * mix(1.0, 0.75, thin);
  Ht *= nf; wsc *= nf;
}
vec2 lp; vec3 cn;
vec2 toC = normalize(cameraPosition.xz - wxz + 1e-4);
if (uBillboard > 0.5) {
  vec2 sideV = vec2(-toC.y, toC.x);
  lp = sideV * position.x * wsc;
  cn = vec3(toC.x, 0.0, toC.y);
} else {
  lp = mat2(cr, -sr, sr, cr) * position.xz * wsc;
  vec2 n2 = mat2(cr, -sr, sr, cr) * normal.xz;
  n2 *= sign(dot(n2, toC) + 1e-4); // face the viewer (two-sided cards, no flipped lighting)
  cn = vec3(n2.x, 0.0, n2.y);
}
float hN = position.y;
float gust = windGust(wxz, uTime);
float ph = seed * 41.0 + uv.x * 7.0;
vec2 flutter = vec2(sin(uTime * 2.9 + ph), cos(uTime * 2.3 + ph * 1.37)) * (0.03 + 0.05 * gust);
vec2 bend = WIND_DIR * (0.05 + 0.4 * gust + 0.03 * sin(uTime * 0.8 + seed * 13.0)) + flutter;
vPush = 0.0;
for (int i = 0; i < 4; i++) {
  vec4 P = uPush[i];
  if (P.w > 0.0) {
    // trample: stalks around the body are pushed well aside (knight stays readable to the knees),
    // a little further ahead of the motion so the parting leads the walk
    vec2 d = wxz - P.xz; // per stalk (base), so a card bends as one smooth unit, never twisted/criss-crossed
    float r = length(d);
    float k = 1.0 - smoothstep(P.w * 0.25, P.w, r);
    vec2 dir = d / max(r, 0.05);
    vec2 v = uPushV[i].xy;
    float sp = min(length(v) / 3.0, 1.0);
    vec2 vd = v / max(length(v), 1e-3);
    bend += dir * k * (1.6 + 0.35 * sp * dot(dir, vd));
    vPush = max(vPush, k);
    if (i == 0) {
      // around the hero: half the stalks drop away and the rest stay low, so boots and stride read
      float hk = 1.0 - smoothstep(0.7, 2.6, r);
      Ht *= (1.0 - 0.4 * hk) * step(0.55 * hk, fract(seed * 9.31));
    }
  }
}
// the hero's wake (recent footsteps) and a soft parting toward the follow camera keep legs and cape readable
for (int i = 0; i < 8; i++) {
  vec4 T = uTrail[i];
  if (T.w > 0.0) {
    vec2 d = wxz - T.xy;
    float r = length(d);
    float k = (1.0 - smoothstep(T.z * 0.3, T.z, r)) * T.w;
    bend += d / max(r, 0.05) * k;
    vPush = max(vPush, k * 0.8);
  }
}
if (uSight.w > 0.0) {
  vec2 A = uSight.xy, ax = vec2(cos(uSight.z), sin(uSight.z));
  vec2 d = wxz - A;
  float t = clamp(dot(d, ax), 0.0, uSight.w);
  vec2 perp = d - ax * t;
  float r = length(perp);
  float k = (1.0 - smoothstep(0.22, 0.95, r)) * (1.0 - 0.55 * t / uSight.w) * step(0.0, dot(d, ax));
  bend += perp / max(r, 0.05) * k * 1.25;
  vPush = max(vPush, k * 0.7);
}
float bl = length(bend);
if (bl > 0.92) { bend *= 0.92 / bl; bl = 0.92; }
// pressed stalks are also lower: a soft, low swath instead of tall splayed planes
Ht *= 1.0 - 0.32 * vPush;
{
  // pressed stalks never lie across the stone path (no slivers on the paving): shorten those whose tip lands on it
  vec2 tipXZ = wxz + bend * Ht * 0.9;
  float pT = textureLod(uMask, (tipXZ + uHalf) / (2.0 * uHalf), 0.0).g;
  Ht *= 1.0 - 0.9 * pT * smoothstep(0.05, 0.4, vPush);
}
float curve = hN * hN * (0.6 + 0.4 * hN);
vec3 bTransformed = vec3(wxz.x + lp.x + bend.x * curve * Ht, baseY + hN * Ht * (1.0 - 0.5 * bl * bl * hN), wxz.y + lp.y + bend.y * curve * Ht);
vec3 upN = vec3(0.0, 1.0, 0.0);
if (uBillboard > 0.5) {
  // far cards take the ground's slope normal so they light exactly like the carpet under them (no stipple)
  upN = normalize(vec3(terrainH(wxz - vec2(2.0, 0.0)) - terrainH(wxz + vec2(2.0, 0.0)), 4.0, terrainH(wxz - vec2(0.0, 2.0)) - terrainH(wxz + vec2(0.0, 2.0))));
}
vec3 objectNormal = normalize(mix(cn, upN, uNormUp) + vec3(bend.x, 0.0, bend.y) * 0.7 * hN * (1.0 - uNormUp));
// flattened straw faces the sky: lit like a straw bed, not a shadowed pit
objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), vPush * 0.75));
float tv = fract(seed * 13.37);
vTint = mix(vec3(1.0), vec3(0.78, 0.92, 0.62), smoothstep(0.75, 1.0, tv)) * (0.82 + 0.3 * fract(seed * 5.13));
vTint *= mix(vec3(1.0), vec3(1.08, 1.0, 0.86), step(tv, 0.18)); // a few warmer, riper clumps
vTint = mix(vTint, vec3(0.95 + 0.1 * fract(seed * 9.1)), isG);
vTint *= mix(1.0, fieldPatch(wxz), 1.0 - isG);
vH = hN;
vGust = gust;
vBWPos = bTransformed;
vCloud = cloudShadow(wxz, uTime);
#ifdef USE_MAP
vMapUv.x = (vMapUv.x + mix(step(0.5, fract(seed * 2.71)), 2.0, isG)) / 3.0;
#endif
`,An=`
uniform vec3 uSunColor;
varying float vH;
varying float vGust;
varying vec3 vTint;
varying vec3 vBWPos;
varying float vCloud;
varying float vIsG;
varying float vPush;
`;function jn(e,t){let{scene:n,quality:r,rand:i,camera:a}=e,c=Math.max(.05,r.grassDensity??1),l=En(i.fork?i.fork(7):i),u=i.fork?i.fork(31):i,d=new s(l.image.width,l.image.height),f=[0,1,2,3].map(()=>new T(0,0,0,0)),p=[0,1,2,3].map(()=>new T(0,0,0,0)),m=Array.from({length:8},()=>new T(0,0,0,0)),h=[],g=new T(0,0,0,0),v={uTime:{value:0},uHeight:{value:t.heightTex},uMask:{value:t.maskTex},uHalf:{value:t.half},uCells:{value:t.cells},uStep:{value:t.step},uPush:{value:f},uPushV:{value:p},uTrail:{value:m},uSight:{value:g},uSunColor:{value:new O(1,.8,.55)}},b=(1/c)**.3,x=r.tier===`high`,S=x?[{name:`near`,size:36,perM2:22,segs:[0,.3,.55,.78,1],crossed:!0,width:.55,fade:[-2,-1,12,20],ahead:11,hScale:1,aoMin:.28},{name:`mid`,size:124,perM2:3,segs:[0,.55,1],crossed:!0,width:.85,fade:[10,18,52,80],ahead:50,hScale:1,aoMin:.55,boost:1.3},{name:`far`,size:330,perM2:.9,segs:[0,1],crossed:!1,width:.7,fade:[48,74,150,205],ahead:150,hScale:1,billboard:!0,aoMin:.95,boost:1.8}]:[{name:`near`,size:30,perM2:17.5,segs:[0,.4,.75,1],crossed:!0,width:.55,fade:[-2,-1,9,15],ahead:9,hScale:1,aoMin:.28},{name:`mid`,size:120,perM2:.95,segs:[0,.55,1],crossed:!0,width:.95,fade:[7,13,50,76],ahead:48,hScale:1,aoMin:.55,boost:1.3},{name:`far`,size:320,perM2:.3,segs:[0,1],crossed:!1,width:1.1,fade:[46,72,150,205],ahead:150,hScale:1,billboard:!0,aoMin:.95,boost:1.8}],C=[];for(let i of S){let a=Math.max(64,Math.round(i.size*i.size*i.perM2*c)),f=Dn(i.segs,i.crossed,i.width),p=new Float32Array(a*4),m=Math.ceil(Math.sqrt(a)),h=i.size/m;for(let e=0;e<a;e++){let t=e%m,n=Math.floor(e/m);p[e*4]=(t+u())*h,p[e*4+1]=(n+u())*h,p[e*4+2]=u(),p[e*4+3]=u()}f.setAttribute(`aInst`,new o(p,4)),f.instanceCount=a,f.boundingSphere=new _(new D,1e5);let g={uCenter:{value:new s},uSize:{value:i.size},uFade:{value:new T(...i.fade)},uHeightScale:{value:i.hScale},uWidthScale:{value:b},uBillboard:{value:+!!i.billboard},uFieldBoost:{value:i.boost||1},uMeadow:{value:i.name===`far`?0:1},uConv:{value:i.name===`far`?.95:.6},uNormUp:{value:i.name===`far`?.95:.5},uGlow:{value:i.name===`far`?.75:i.name===`mid`?.45:0},uAOMin:{value:i.aoMin},uFarMatch:{value:i.name===`near`?1:.58}},S=new se({map:l,side:2,alphaTest:.5});S.onBeforeCompile=e=>{Object.assign(e.uniforms,v,g),e.uniforms.uTexSize={value:d},e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
`+On).replace(`#include <beginnormal_vertex>`,kn).replace(`#include <begin_vertex>`,`vec3 transformed = bTransformed;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
uniform vec2 uTexSize;
uniform float uAOMin;
uniform float uConv;
uniform float uGlow;
uniform float uFarMatch;
`+An+Re).replace(`#include <alphatest_fragment>`,`
  diffuseColor.rgb *= vTint;
  float dFar = smoothstep(28.0, 110.0, distance(vBWPos.xz, cameraPosition.xz));
  // AO toward the base (lifted on trampled stalks so the parting reads as pale straw, not a dark crater)
  // AO toward the base; trampled stalks settle to an even, shadowed mid-tone (a darker swath, no bright
  // flat cards and no black pit)
  float ao = mix(uAOMin, 1.0, smoothstep(0.0, 0.8, vH));
  ao = mix(ao, 1.0, vPush);
  diffuseColor.rgb *= 1.0 + 0.3 * vPush; // pale flattened straw
  diffuseColor.rgb *= mix(ao, 1.0, dFar * 0.8);
  // bases slightly cooler/darker than the sunlit heads; a touch less saturation overall
  diffuseColor.rgb *= mix(vec3(0.88, 0.9, 0.97), vec3(1.0), smoothstep(0.0, 0.75, vH));
  {
    // far stalks converge on the field's carpet albedo so the distant field reads as one continuous crop
    vec2 fp = vBWPos.xz;
    vec3 farA = mix(${q(K(G.barleyShadow))}, ${q(K(G.barleyRipe))}, 0.6 + 0.25 * wNoise(fp * 0.08) + 0.15 * wNoise(fp * 0.55 + 3.0)) * 1.2;
    farA *= fieldPatch(fp);
    farA = mix(farA, ${q(K(8022600))}, vIsG);
    diffuseColor.rgb = mix(diffuseColor.rgb, farA * mix(vec3(1.0), vTint, 0.4), dFar * uConv);
  }
  diffuseColor.rgb *= 0.78 + 0.75 * vGust * smoothstep(0.3, 1.0, vH);
  diffuseColor.rgb *= mix(0.6, 1.0, vCloud);
  diffuseColor.rgb *= farFieldDim(vBWPos, cameraPosition);
  {
    // away from the sun the far cards settle to the carpet's value so the distant crop reads as one
    // continuous surface under the mist (no bright stipple, no ragged top edge)
    vec2 r = vBWPos.xz - cameraPosition.xz;
    float ph = 0.5 + 0.5 * dot(normalize(r + 1e-4), normalize(SUN_DIR.xz));
    diffuseColor.rgb *= mix(1.0, uFarMatch, smoothstep(30.0, 130.0, length(r)) * (1.0 - ph * ph));
  }
  // coverage is preserved in the mip chain itself; sharpen the test edge to about one pixel
  diffuseColor.a = (diffuseColor.a - 0.5) / max(fwidth(diffuseColor.a), 1e-4) + 0.5;
  if (diffuseColor.a < 0.5) discard;`).replace(`#include <normal_fragment_begin>`,`float faceDirection = 1.0;
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;`).replace(`#include <opaque_fragment>`,`
  {
    float sMask = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    {
      DirectionalLightShadow dls0 = directionalLightShadows[ 0 ];
      sMask = getShadow( directionalShadowMap[ 0 ], dls0.shadowMapSize, dls0.shadowIntensity, dls0.shadowBias, dls0.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    }
    #endif
    vec3 V = normalize(vBWPos - cameraPosition);
    float fs = pow(max(dot(V, SUN_DIR), 0.0), 3.0);
    float tip = smoothstep(0.35, 1.0, vH);
    outgoingLight += uSunColor * diffuseColor.rgb * (fs * 1.1 + 0.05) * tip * (0.6 + 0.8 * vGust) * mix(0.3, 1.0, vCloud) * sMask * (1.0 - 0.5 * vPush);
    // match the ground carpet's canopy glow so far stalks melt into it instead of reading as cards
    float dF = smoothstep(28.0, 110.0, distance(vBWPos.xz, cameraPosition.xz));
    outgoingLight += diffuseColor.rgb * uSunColor * 2.2 * (0.05 * max(-dot(V, SUN_DIR), 0.0) + 0.06) * dF * uGlow * mix(0.35, 1.0, sMask);
  }
  #include <opaque_fragment>`)},S.customProgramCacheKey=()=>`barley-v2`;let w=new L(f,S);w.frustumCulled=!1,w.receiveShadow=!0,w.castShadow=!1,w.name=`barley_`+i.name;let E=e.params&&e.params.get(`barley`);E&&E!==i.name&&(w.visible=!1),n.add(w);let O=r.isMobile&&!x&&e.params?.get(`cropCull`)!==`0`?Tn(i,p.slice(),f.attributes.aInst.setUsage(y),t):null;C.push({mesh:w,L:i,u:g,count:a,filter:O})}let w=new D,E=new T(0,0,0,0),k=new s,A=0,j=[];return{meshes:C,beforeRender(){for(let{mesh:e,filter:t,u:n}of C)t&&(e.geometry.instanceCount=t(n.uCenter.value,a.position))},setSunColor(e){v.uSunColor.value.copy(e)},setInteraction(e){j=e||[]},update(e,t){v.uTime.value=e,w.set(0,0,-1).applyQuaternion(a.quaternion),w.y=0,w.lengthSq()<1e-6&&w.set(0,0,-1),w.normalize();for(let{L:e,u:t}of C)t.uCenter.value.set(a.position.x+w.x*e.ahead,a.position.z+w.z*e.ahead);let n=0,r=Math.max(.001,e-A);if(t&&(E.w&&(k.x+=((t.x-E.x)/r-k.x)*Math.min(1,r*8),k.y+=((t.z-E.z)/r-k.y)*Math.min(1,r*8)),k.length()>20&&k.set(0,0),E.set(t.x,t.y,t.z,1),p[n].set(k.x,k.y,0,0),f[n++].set(t.x,t.y,t.z,1.5)),A=e,t){let n=h[0];(!n||Math.hypot(t.x-n.x,t.z-n.z)>.45)&&(h.unshift({x:t.x,z:t.z,t:e}),h.length>8&&h.pop());for(let t=0;t<8;t++){let n=h[t];if(!n||t===0){m[t].w=0;continue}let r=e-n.t;m[t].set(n.x,n.z,1,Math.max(0,1.2*(1-r/5)))}let r=a.position.x-t.x,i=a.position.z-t.z,o=Math.hypot(r,i);o>.5?g.set(t.x,t.z,Math.atan2(i,r),Math.min(2.2,o*.55)):g.w=0}else g.w=0;for(let e of j){if(n>=4)break;e&&(p[n].set(e.vx||0,e.vz||0,0,0),f[n++].set(e.x,e.y,e.z,e.r||1.3))}for(;n<4;n++)f[n].w=0}}}function Mn(e=32){let t=Je([[0,.2],[.64,.2],[.64,.28],[.62,.31],[.56,.37],[.46,.44],[.32,.5],[.22,.54],[.2,.58],[.155,.6],[.145,1.38],[.19,1.41],[.24,1.44],[.36,1.5],[.47,1.57],[.53,1.63],[.53,1.67],[.44,1.69],[.31,1.69],[.31,2.14],[.37,2.15],[.62,2.19],[.7,2.23],[.7,2.28],[.6,2.31],[.44,2.36],[.3,2.42],[.2,2.47],[.14,2.5],[.12,2.55],[.145,2.58],[.1,2.61],[.13,2.66],[.135,2.72],[.1,2.8],[.045,2.86],[0,2.89]],{segs:e,oct:!0,lift:{y:2.255,band:.05,amp:.075,out:.06}}),n=t.attributes.position;for(let e=0;e<n.count;e++){let t=n.getX(e),r=n.getY(e),i=n.getZ(e);if(!(r>.29&&r<.53)&&!(r>1.43&&r<1.66))continue;let a=.9+.1*Math.abs(Math.cos(Math.atan2(t,i)*8))**.7;n.setXYZ(e,t*a,r,i*a)}t.computeVertexNormals();let r=new R(Nn*2,.62,Nn*2,2,1,2);return r.translate(0,-.05,0),Q([Z(t),Z(r)])}var Nn=.74;function Pn(){let e=[],t=.31*Math.cos(Math.PI/8)+.004;for(let n=0;n<4;n++){let r=Math.PI/8+n*Math.PI/2,i=new M(.15,.25);i.translate(0,1.92,t),i.rotateY(r),e.push(i)}let n=new j(.2,.2,.3,8,1,!0);n.translate(0,1.92,0);let r=[...e.map(e=>e.toNonIndexed()),n.toNonIndexed()];for(let e of r)for(let t of Object.keys(e.attributes))t!==`position`&&e.deleteAttribute(t);let i=0;r.forEach(e=>i+=e.attributes.position.count);let a=new Float32Array(i*3),o=0;r.forEach(e=>{a.set(e.attributes.position.array,o),o+=e.attributes.position.array.length});let s=new P;return s.setAttribute(`position`,new N(a,3)),s}function Fn(e,{heightAt:t,stoneMat:n,colliders:r}){let{scene:a,rand:o}=e,s=[];for(let e of[23,-25,-36])for(let t of[-1,1])s.push({x:W(e)+t*ke,z:e,yaw:o()*.2-.1});let c=W(J.precinct.z),l=J.precinct.z;for(let e of[-1,1])s.push({x:c+e*(J.precinct.GW+1.3),z:l+2.2,yaw:o()*.2-.1});{let e=J.midJeongja;for(let t of[-1,1])s.push({x:e.x+6,z:e.z+t*2.9,yaw:Math.PI/2})}for(let e of[-1,1])s.push({x:-11.6,z:-24+e*4.6,yaw:Math.PI/2});for(let e of[-1,1])s.push({x:12.6,z:-30.5+e*4.6,yaw:-Math.PI/2});for(let e of[35,-35,148,-148]){let t=e>90||e<-90?19.6:19.2,n=e*Math.PI/180;s.push({x:B.x+Math.sin(n)*t,z:B.z+Math.cos(n)*t,yaw:n})}let u=new Set([3,11]),d=Mn(e.quality.tier===`high`?32:16),f=new g(d,n,s.length);f.castShadow=!0,f.receiveShadow=!0,f.name=`lanterns`;let p=new ee({color:0xffffff,side:2}),m=new g(Pn(),p,s.length);m.name=`lantern_glow`;let h=new I,_=new i,v=new D,y=[];s.forEach((e,n)=>{let i=-1e9;for(let n=-1;n<=1;n++)for(let r=-1;r<=1;r++)i=Math.max(i,t(e.x+n*Nn*1.08,e.z+r*Nn*1.08));let a=i-.05,s=e.k??.95+o()*.12,c=e.yaw+(o()-.5)*.1;_.setFromAxisAngle(new D(0,1,0),c),v.set(s,s,s),h.compose(new D(e.x,a,e.z),_,v),f.setMatrixAt(n,h),m.setMatrixAt(n,h);let l=!u.has(n);m.setColorAt(n,l?new O(2.6,1.05,.3):new O(.035,.03,.025)),l&&y.push(new D(e.x,a+1.92*s,e.z)),r.push({type:`box`,x:e.x,z:e.z,hx:Nn*s,hz:Nn*s,yaw:c})}),f.computeBoundingSphere(),m.computeBoundingSphere(),a.add(f,m);let b=e.quality.tier===`low`?2:4,x=[];for(let e=0;e<b;e++){let e=new me(0xffa04a,5.5,10,1.6);e.castShadow=!1,a.add(e),x.push(e)}let S=y.map((e,t)=>t);return{lit:y,body:f,glow:m,addLit(e){for(let t of e)S.push(y.length),y.push(t)},update(e,t){e&&(S.sort((t,n)=>y[t].distanceToSquared(e)-y[n].distanceToSquared(e)),x.forEach((e,n)=>{let r=y[S[n]];e.position.copy(r),e.intensity=5.5*(.92+.08*Math.sin(t*9+n*2.1)*Math.sin(t*5.3+n))}))}}}var In=.66,Ln=(e,t)=>e*(1+Math.cos(Math.PI/t))/2;function Rn(){return[62,-62,118,-118].map(e=>{let t=e*Math.PI/180,n=B.r+.6;return{x:B.x+Math.sin(t)*n,z:B.z+Math.cos(t)*n}})}function zn(e,{heightAt:t,mats:n,colliders:r}){let{scene:i}=e,a=Rn(),o=[],s=[],c=[],l=[];for(let e of a){let n=t(e.x,e.z),i=(t,r)=>{r.translate(e.x,n,e.z),t.push(Z(r))},a=new j(In,In,.4,16);a.translate(0,.08,0),i(o,a),a=new j(.42,.52,.78,8),a.translate(0,.59,0),i(o,a),a=new j(.56,.44,.16,8),a.translate(0,1.06,0),i(o,a),a=new j(.58,.34,.42,16,1,!0),a=new x(.58,.035,4,16),a.rotateX(Math.PI/2),a.translate(0,1.56,0),i(s,a);for(let e=0;e<3;e++){let t=e/3*Math.PI*2;a=new R(.07,.3,.07),a.translate(Math.cos(t)*.38,1.2,Math.sin(t)*.38),i(s,a)}r.push({x:e.x,z:e.z,r:Ln(In,16)}),l.push(new D(e.x,n+2,e.z));let u=l.length*1.37,d=new re(.52,12);d.rotateX(-Math.PI/2),d.translate(e.x,n+1.5,e.z);let f=d.attributes.position.count;d.setAttribute(`aF`,new F(Array(f).fill(0).flatMap(()=>[.5,-1,u]),3)),c.push(d.deleteAttribute(`uv`).deleteAttribute(`normal`));for(let t=0;t<3;t++){let r=new M(1,1.5,1,1),i=r.attributes.uv.array,a=[];for(let e=0;e<r.attributes.position.count;e++)a.push(i[e*2],i[e*2+1],u+t*.31);r.setAttribute(`aF`,new F(a,3)),r.translate(0,.75,0),r.rotateY(t*Math.PI/3),r.translate(e.x,n+1.48,e.z),c.push(r.deleteAttribute(`uv`).deleteAttribute(`normal`))}}let u=new L(Q(o),n.terrace),d=new L(Q(s),n.iron);u.castShadow=d.castShadow=!0,u.receiveShadow=d.receiveShadow=!0,u.name=`arena_braziers`,d.name=`arena_iron`;let f=Q(c.map(e=>e.index?e.toNonIndexed():e)),p={value:0},m=new h({uniforms:{uTime:p},transparent:!0,depthWrite:!1,blending:2,side:2,fog:!1,vertexShader:`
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
      }`,fragmentShader:`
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
      }`}),g=new L(f,m);g.name=`arena_fire`,g.frustumCulled=!1;let _=[],v=e.rand,y=e.quality.tier===`high`?10:6;for(let e=0;e<y;e++){let e=v()*Math.PI*2,n=Math.sqrt(v())*B.r*.9,r=B.x+Math.cos(e)*n,i=B.z+Math.sin(e)*n,a=new M(9+v()*6,2.4,1,1),o=a.attributes.uv.array,s=v()*10,c=[];for(let e=0;e<4;e++)c.push(o[e*2],o[e*2+1],s);a.setAttribute(`aH`,new F(c,3)),a.translate(0,1,0),a.rotateY(v()*Math.PI),a.translate(r,t(r,i),i),a.deleteAttribute(`normal`),a.deleteAttribute(`uv`),_.push(a.toNonIndexed())}let b=Q(_),S=new h({uniforms:{uTime:p},transparent:!0,depthWrite:!1,side:2,fog:!1,vertexShader:`
      attribute vec3 aH; varying vec3 vH; varying float vD;
      void main() { vH = aH; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,fragmentShader:`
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
      }`}),C=new L(b,S);return C.name=`arena_haze`,C.renderOrder=2,i.add(u,d,g,C),{flames:l,update(e){p.value=e}}}function Bn(e,{heightAt:t,terrainHeight:n,mats:a}){let{scene:o,rand:s}=e,c=[],l=95;for(;l>Ee+.5;){let e=.7+s()*.55,t=W(l-e/2),n=s()<.55?[[-De*.5,De*.95],[De*.5,De*.95]]:[[0,De*1.9]];for(let[r,i]of n)c.push({x:t+r+(s()-.5)*.12,z:l-e/2,w:i-.08-s()*.1,d:e-.08,r:(s()-.5)*.12});l-=e+.04}let u=new R(1,1,1,2,1,2),d=u.attributes.position;for(let e=0;e<d.count;e++)d.getY(e)>0&&(d.setX(e,d.getX(e)*.94),d.setZ(e,d.getZ(e)*.94));u.computeVertexNormals();let f=new g(u,a.path,c.length),p=new I,m=new i,h=new r,_=new O;return c.forEach((e,r)=>{let i=t(e.x,e.z),a=n(e.x+.5,e.z)-n(e.x-.5,e.z),o=n(e.x,e.z+.5)-n(e.x,e.z-.5);h.set(-Math.atan(o),e.r,Math.atan(a)),m.setFromEuler(h),p.compose(new D(e.x,i-.055,e.z),m,new D(e.w,.16,e.d)),f.setMatrixAt(r,p);let c=.75+s()*.4;f.setColorAt(r,_.setRGB(c,c*.98,c*.93))}),f.receiveShadow=!0,f.castShadow=!1,f.computeBoundingSphere(),f.name=`path`,o.add(f),f}var Vn=.62,Hn=2;function Un(e,{heightAt:t,mats:n,colliders:r}){let{scene:a,rand:o}=e,s=[[[-27,-42.5],[-6.5,-42.5]],[[6.5,-42.5],[27,-42.5]],[[-27,-42.81],[-27,-107.31]],[[27,-42.81],[27,-107.31]],[[-27,-107],[27,-107]]],c=[];for(let[[e,t],[n,i]]of s){let a=Math.hypot(n-e,i-t),o=Math.max(1,Math.round(a/2.6)),s=Math.atan2(n-e,i-t);for(let r=0;r<o;r++){let l=(r+.5)/o,u=e+(n-e)*l,d=t+(i-t)*l;c.push({x:u,z:d,ang:s,len:a/o+.02})}r.push({type:`box`,x:(e+n)/2,z:(t+i)/2,hx:a/2+.01,hz:Vn/2,yaw:s+Math.PI/2})}let l=new R(1,2.25,Vn,3,3,1);l.translate(0,.875,0);let u=l.attributes.position,d=l.attributes.uv,f=l.attributes.normal;for(let e=0;e<d.count;e++){let t=u.getX(e),n=u.getY(e),r=u.getZ(e);d.setXY(e,(Math.abs(f.getX(e))>.5?r:t)/1.6,n/1.6)}let p=new P,m=.34,h=[[-.5,0,-.49],[.5,0,-.49],[.5,m,0],[-.5,m,0],[-.5,m,0],[.5,m,0],[.5,0,.49],[-.5,0,.49]],_=[],v=(e,t,n,r)=>_.push(...h[e],...h[t],...h[n],...h[e],...h[n],...h[r]);v(0,3,2,1),v(4,7,6,5),_.push(-.5,0,-.49,.5,0,-.49,.5,0,.49,-.5,0,-.49,.5,0,.49,-.5,0,.49),p.setAttribute(`position`,new F(_,3)),p.computeVertexNormals();let y=[];for(let e=0;e<_.length/3;e++)y.push(_[e*3]*2.2,_[e*3+2]*2);p.setAttribute(`uv`,new F(y,2));let b=new R(1,.12,.2);b.translate(0,.37,0);let x=Q([Z(p),Z(b)]);x.translate(0,Hn,0);let S=new g(l,n.rubble,c.length),C=new g(x,n.wallTile,c.length),w=new I,T=new i;c.forEach((e,n)=>{let r=Math.min(t(e.x-Math.sin(e.ang)*e.len/2,e.z-Math.cos(e.ang)*e.len/2),t(e.x+Math.sin(e.ang)*e.len/2,e.z+Math.cos(e.ang)*e.len/2),t(e.x,e.z));T.setFromAxisAngle(new D(0,1,0),e.ang+Math.PI/2),w.compose(new D(e.x,r,e.z),T,new D(e.len,.95+o()*.1,1)),S.setMatrixAt(n,w),C.setMatrixAt(n,w)}),S.castShadow=C.castShadow=!0,S.receiveShadow=C.receiveShadow=!0,S.computeBoundingSphere(),C.computeBoundingSphere(),S.name=`walls`,C.name=`wall_caps`,a.add(S,C)}function Wn(e,t){let n=new m(1,t),r=n.attributes.position,i=new D;for(let t=0;t<r.count;t++){i.fromBufferAttribute(r,t);let n=.75+Ne(i.x*1.3+e,i.y*1.3+i.z*.7-e,4)*.55;i.multiplyScalar(n),i.y*=.62,i.y<-.15&&(i.y=-.15+(i.y+.15)*.3),r.setXYZ(t,i.x,i.y,i.z)}let a=n.index?n.toNonIndexed():n;return a.computeVertexNormals(),a}var Gn=(e,t,n=0)=>e>Oe.minX-n&&e<Oe.maxX+n&&t>Oe.minZ-n&&t<Oe.maxZ+n;function Kn(e,{heightAt:t,maskAt:n,mats:a,colliders:o}){let{scene:s,rand:c}=e,l=[Wn(1.3,1),Wn(7.7,1),Wn(4.1,2)],u=[[],[],[]],d=[[],[],[]],f=(e,t)=>Math.abs(e-W(Math.max(Math.min(t,95),Ee)))>3.5&&Math.hypot(e-B.x,t-B.z)>B.paveR+2&&!(e>V.x0-3&&e<V.x1+3&&t>V.z0-3&&t<V.z1+5);for(let e=0;e<70;e++){let t=(c()-.5)*220,n=-100+c()*210;if(!f(t,n)||Math.hypot(t-we.x,n-we.z)<6||vn([J.hallB],t,n,2)||cn(t,n,2))continue;let r=.35+c()**2.5*1.6,i=Gn(t,n,3);i&&(r=Math.min(r,.6)),u[e%3].push({x:t,z:n,s:r,ry:c()*6.28,sink:.25,flat:i})}for(let e=0;e<90;e++){let t=(c()<.5?-1:1)*(75+c()*170),n=-230+c()*430;if(c()<.55)continue;let r=1.5+c()*4.5;Gn(t,n,r*1.6+1)||d[e%3].push({x:t,z:n,s:r,ry:c()*6.28,sink:.35})}for(let e=0;e<6;e++){let n=e<3?u[e]:d[e-3],o=e<3,f=new g(l[e%3],a.rock,n.length),p=new I,m=new i,h=l[e%3].boundingBox||(l[e%3].computeBoundingBox(),l[e%3].boundingBox);n.forEach((e,n)=>{let i=(c()-.5)*.3,a=(c()-.5)*.3,o=.9+c()*.4,s=.8+c()*.5;if(e.flat){let r=e.s*.14,i=e.s*2.4,a=1/0;for(let n=0;n<9;n++){let r=n/8*Math.PI*2,o=n===8?0:i;a=Math.min(a,t(e.x+Math.cos(r)*o,e.z+Math.sin(r)*o))}m.setFromAxisAngle(new D(0,1,0),e.ry),p.compose(new D(e.x,a+.07-h.max.y*r,e.z),m,new D(e.s*o,r,e.s)),f.setMatrixAt(n,p);return}let l=t(e.x,e.z)-e.s*e.sink;m.setFromEuler(new r(i,e.ry,a)),p.compose(new D(e.x,l,e.z),m,new D(e.s*o,e.s*s,e.s)),f.setMatrixAt(n,p)}),f.castShadow=o,f.receiveShadow=!0,f.computeBoundingSphere(),f.name=`rocks`+e,s.add(f)}}var qn=3.8,Jn=.391,Yn=e=>e?12:10,Xn=(e,t)=>Jn*t*(1+Math.cos(Math.PI/Yn(e)))/2;function Zn(e,t,n=1,r={}){let i=[],a=[],o=9+e()*5,s=[],c=0,l=0,u=e()*Math.PI*2,d=.25+e()*.35;for(let e of[0,1.6,3.2,qn])s.push(new D(0,e,0));for(let e=3;e<=8;e++){let n=e/8;c+=Math.cos(u)*d*(1.2-n)*1.4+(Y(t+e*.9,1)-.5)*.9,l+=Math.sin(u)*d*(1.2-n)*1.4+(Y(t-e*.9,4)-.5)*.9,s.push(new D(c,qn+(n-.25)/.75*(o-qn),l))}let f=new ce(s),p=n?16:7,h=Yn(n),g=qn/f.getLength(),_=new C(f,p,.34,h,!1),v=_.attributes.position,y=_.attributes.uv;for(let e=0;e<v.count;e++){let t=Math.floor(e/(h+1))/p,n=f.getPointAt(Math.min(1,t)),r=1.15-.85*Math.max(0,(t-g)/(1-g));v.setXYZ(e,n.x+(v.getX(e)-n.x)*r,n.y+(v.getY(e)-n.y)*r,n.z+(v.getZ(e)-n.z)*r),y.setXY(e,y.getX(e)*2,t*4)}_.computeVertexNormals(),i.push(_);let x=5+Math.floor(e()*4),S=e()*Math.PI*2;for(let t=0;t<x;t++){let r=.4+t/x*.58+(e()-.5)*.05,o=f.getPointAt(Math.min(.98,r)),s=S+t*2.4+(e()-.5)*.9,c=(2+e()*2.6)*(1.2-r*.65),l=o.clone().add(new D(Math.cos(s)*c,.4+e()*.9,Math.sin(s)*c)),u=o.clone().lerp(l,.5).add(new D(0,-.3,0)),d=new b(o,u,l),p=new C(d,n?4:2,.1*(1.2-r*.5),n?5:3,!1),m=p.attributes.uv;for(let e=0;e<m.count;e++)m.setXY(e,m.getX(e),3.2+m.getY(e)*.5);i.push(p),a.push({c:l.clone().add(new D(0,.25,0)),r:1.4+c*.35}),n&&c>2.6&&a.push({c:d.getPoint(.6).add(new D(0,.35,0)),r:.9+c*.2})}if(r.bough){let n=f.getPointAt(.36),{ang:o,len:s}=r.bough,c=new D(Math.cos(o),0,Math.sin(o)),l=[n.clone()];for(let e=1;e<=6;e++){let r=e/6;l.push(n.clone().addScaledVector(c,s*r).add(new D((Y(t+e,2)-.5)*.8,.9*Math.sin(r*2.2)-.9*r*r,(Y(t-e,5)-.5)*.8)))}let u=new ce(l),d=new C(u,14,.2,6,!1),p=d.attributes.position;for(let e=0;e<p.count;e++){let t=Math.floor(e/7)/14,n=u.getPointAt(Math.min(1,t)),r=1-.7*t;p.setXYZ(e,n.x+(p.getX(e)-n.x)*r,n.y+(p.getY(e)-n.y)*r,n.z+(p.getZ(e)-n.z)*r)}let m=d.attributes.uv;for(let e=0;e<m.count;e++)m.setXY(e,m.getX(e),3+m.getY(e)*1.5);d.computeVertexNormals(),i.push(d);for(let t=2;t<=6;t++){let n=u.getPointAt(t/6.4);a.push({c:n.clone().add(new D(0,.3,0)),r:1.3+.35*t});let r=new D(-c.z,0,c.x).multiplyScalar((t%2?1:-1)*(.8+e()*.8)),o=n.clone().add(r).add(new D(0,.4,0));i.push(new C(new b(n,n.clone().lerp(o,.5).add(new D(0,-.15,0)),o),3,.06,4,!1)),a.push({c:o.clone().add(new D(0,.2,0)),r:1+.2*t})}}let w=f.getPointAt(1);a.push({c:w.clone().add(new D(0,.3,0)),r:2.3+e()*.8});let T=[];if(n)for(let e of a){let n=new m(1,1),r=n.attributes.position,i=new D;for(let e=0;e<r.count;e++)i.fromBufferAttribute(r,e),i.multiplyScalar(.8+.35*Y(i.x*2.1+t,i.z*2.1+i.y)),i.y<0&&(i.y*=.5),r.setXYZ(e,i.x,i.y,i.z);n.scale(e.r*.42,e.r*.22,e.r*.42),n.translate(e.c.x,e.c.y,e.c.z),n.deleteAttribute(`normal`),n.deleteAttribute(`uv`),n=_e(n),n.computeVertexNormals(),T.push(n)}let E=[],O=[],k=[],A=[],j=[];for(let t of a){let r=n?6:3;for(let n=0;n<r;n++){let r=n<2,i=r?.45:1.05,a=t.c.x+(e()-.5)*t.r*i,o=t.c.y+(e()-.5)*t.r*(r?.2:.55),s=t.c.z+(e()-.5)*t.r*i,c=t.r*(r?1.8+e()*.5:.85+e()*.6),l=c*(.38+e()*.14),u=(e()-.5)*.25,d=e()<.5?0:.5,f=.8+e()*.35,p=E.length/3;for(let[e,t]of[[-1,-1],[1,-1],[1,1],[-1,1]]){let n=e*c/2,r=t*l/2;E.push(a,o,s),O.push(n*Math.cos(u)-r*Math.sin(u),n*Math.sin(u)+r*Math.cos(u)),k.push(d+(e+1)*.25,(t+1)*.5),A.push(f,f,f)}j.push(p,p+1,p+2,p,p+2,p+3)}}let M=new P;M.setAttribute(`position`,new F(E,3)),M.setAttribute(`aCorner`,new F(O,2)),M.setAttribute(`uv`,new F(k,2)),M.setAttribute(`color`,new F(A,3)),M.setAttribute(`normal`,new F(new Float32Array(E.length).fill(0),3)),M.setIndex(j),M.computeBoundingSphere(),M.boundingSphere.radius+=6;let ee=Q(i.map(e=>Z(e))),te=null;if(T.length){te=Q(T.map(e=>Z(e)));let e=te.attributes.position,t=new Float32Array(e.count*3);for(let n=0;n<e.count;n++)t[n*3]=.045,t[n*3+1]=.065,t[n*3+2]=.035;te.setAttribute(`color`,new N(t,3))}return{trunk:ee,foliage:te,cards:M}}function Qn(e){let t=document.createElement(`canvas`);t.width=512,t.height=256;let n=t.getContext(`2d`);for(let t=0;t<2;t++){let r=t*256,i=[];for(let t=0;t<7;t++)i.push([r+128+(e()-.5)*130,128+(e()-.5)*40-6,40+e()*48,15+e()*14]);let a=(e,t)=>i.some(([n,r,i,a])=>((e-n)/i)**2+((t-r)/a)**2<1);n.lineCap=`round`;for(let t=0;t<2600;t++){let t=r+8+e()*240,i=8+e()*240;if(!a(t,i))continue;let o=-Math.PI/2+(e()-.5)*2.6,s=9+e()*16,c=1-(i-40)/180,l=Math.max(0,Math.min(1,c*.7+e()*.45));n.strokeStyle=`rgb(${Math.round(20+52*l)},${Math.round(30+58*l)},${Math.round(18+26*l)})`,n.lineWidth=1.6+e()*1.4,n.beginPath(),n.moveTo(t,i),n.lineTo(t+Math.cos(o)*s,i+Math.sin(o)*s),n.stroke()}}let r=new le(t);return r.colorSpace=u,r.anisotropy=4,r}var $n=`
attribute vec2 aCorner;
varying vec3 vSunView;
`,er={value:0};function tr(e,t){let n=new se({map:e,vertexColors:!0,alphaTest:.5,side:2});return n.onBeforeCompile=e=>{e.uniforms.uSunColor={value:t},e.uniforms.uTime=er,e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
uniform float uTime;
`+$n+Re).replace(`#include <begin_vertex>`,`#include <begin_vertex>
{
  // gentle wind: the crown leans downwind with the passing gusts, pads flutter a little out of phase
  #ifdef USE_INSTANCING
  vec3 ip = instanceMatrix[3].xyz;
  #else
  vec3 ip = vec3(0.0);
  #endif
  float hg = max(transformed.y - 3.0, 0.0);
  float g = windGust(ip.xz, uTime);
  float ph = dot(ip.xz, vec2(0.13, 0.071)) + transformed.x * 0.4 + transformed.z * 0.3;
  vec2 sw = WIND_DIR * (0.25 + 0.75 * g) * (0.75 + 0.25 * sin(uTime * 0.8 + ph)) * 0.014 * hg;
  sw += vec2(sin(uTime * 1.9 + ph * 3.1), cos(uTime * 1.6 + ph * 2.3)) * (0.004 + 0.01 * g) * hg;
  transformed.xz += sw;
}`).replace(`#include <normal_vertex>`,`#include <normal_vertex>
vNormal = normalize(vec3(normalize(aCorner + 1e-4) * 0.7, 0.7));
vSunView = normalize((viewMatrix * vec4(SUN_DIR, 0.0)).xyz);`).replace(`#include <project_vertex>`,`
vec4 mvPosition = vec4(transformed, 1.0);
float bbScale = 1.0;
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
bbScale = length(instanceMatrix[0].xyz);
#endif
mvPosition = modelViewMatrix * mvPosition;
mvPosition.xy += aCorner * bbScale;
gl_Position = projectionMatrix * mvPosition;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
varying vec3 vSunView;
uniform vec3 uSunColor;`).replace(`#include <normal_fragment_begin>`,`float faceDirection = 1.0;
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;`).replace(`#include <opaque_fragment>`,`
  {
    float fs = pow(max(dot(normalize(-vViewPosition), vSunView), 0.0), 6.0);
    outgoingLight += uSunColor * diffuseColor.rgb * fs * 1.4;
  }
  #include <opaque_fragment>`)},n.customProgramCacheKey=()=>`pine-card-v2`,n}function nr(e,{heightAt:t,maskAt:n,mats:r,colliders:a}){let{scene:o,rand:s}=e,c=[[-22,-50,1.1],[19,-47,.95],[-31,-96,1.25],[33,-88,1.15],[-12,-118,1.3],[14,-121,1.2],[-39,4,1],[-46,40,1.15],[41,-20,1.05],[52,26,1.2],[-8,-132,1.25],[28,-125,1.1],[-30,52,1],[-8.5,-36,.9],[9.5,-18,.85],[-34,-30,1.1],[34,-8,1]].map(([e,t,n])=>({x:e,z:t,s:n})).filter(e=>!cn(e.x,e.z,3.5)),l=[],u=e.quality.tier===`high`?140:e.quality.tier===`med`?50:30;for(let e=0;e<u;e++){let e=(s()<.5?-1:1)*(68+s()**1.6*150),t=-270+s()*500;n(e,t)>.3||l.push({x:e,z:t,s:.8+s()*.7})}for(let e=0;e<50;e++)l.push({x:(s()-.5)*140,z:-128-s()*130,s:.9+s()*.6});let d=e.quality.tier===`high`?70:25;for(let e=0;e<d;e++){let e=(s()-.5)*260,t=105+s()*150;n(e,t)<.3&&l.push({x:e,z:t,s:.85+s()*.6})}let f=new I,p=new i,m=(n,i,c,l,u)=>{let d=Array.from({length:c},(e,t)=>Zn(s,t*11.3+2+i*50,i,u)),m=d.map(()=>[]);n.forEach((e,t)=>m[t%c].push(e)),d.forEach((n,c)=>{let d=m[c];if(!d.length)return;let h=new g(n.trunk,r.bark,d.length),_=n.foliage?new g(n.foliage,r.pine,d.length):null,v=new g(n.cards,r.pineCard,d.length);d.forEach((e,n)=>{let r=s()*6.28;p.setFromAxisAngle(new D(0,1,0),e.rot??r),f.compose(new D(e.x,t(e.x,e.z)-.2,e.z),p,new D(e.s,e.s*(.9+s()*.25),e.s)),h.setMatrixAt(n,f),v.setMatrixAt(n,f),_&&_.setMatrixAt(n,f),Gn(e.x,e.z,5)&&a.push({x:e.x,z:e.z,r:Xn(i,e.s)})}),h.castShadow=l,h.receiveShadow=v.receiveShadow=!0,v.castShadow=!1,h.computeBoundingSphere(),v.computeBoundingSphere();let y=u?`b`:``;h.name=`pine_trunk`+y+i+c,v.name=`pine_cards`+y+i+c,o.add(h,v),_&&(_.castShadow=l&&e.quality.tier===`high`,_.receiveShadow=!0,_.computeBoundingSphere(),_.name=`pine_core`+y+i+c,o.add(_))})};m(c,1,e.quality.tier===`high`?5:3,!0),m(l,0,3,!1)}var rr=Math.atan2(z.x,-z.z);function ir(e,t,n,r,i,a,o=7){let s=[],c=[],l=[],u=[];for(let e=0;e<=a;e++){let o=e/a*Math.PI*2,s=Math.atan2(Math.sin(o-rr),Math.cos(o-rr)),c=1-i*(1-X(.05,.75,Math.abs(s))),l=e/a*40,d=t+n*c*(.35+.65*Pe(l*.55+r,r*.3,4));d+=n*.14*Y(l*1.6+r,2)**2,u.push(d)}for(let t=0;t<=a;t++){let n=t/a*Math.PI*2,i=e+(Ne(Math.cos(n)*3+r,Math.sin(n)*3,3)-.5)*e*.18,l=Math.sin(n)*i,d=-Math.cos(n)*i,f=u[t];for(let e=0;e<o;e++){let n=e/(o-1),i=1-n*.04*(.5+Y(t*.7,e)),a=-25+(f+25)*n**.9;s.push(l*i,a,d*i);let u=Y(t*.35+r,n*1.2)*.65+Y(t*1.3,n*2+r)*.35,p=(.5+.5*n)*(.8+.4*u);e===o-1&&(p*=.45),c.push(p,p,p)}}for(let e=0;e<a;e++)for(let t=0;t<o-1;t++){let n=e*o+t,r=(e+1)*o+t;l.push(n,r,n+1,r,r+1,n+1)}let d=new P;return d.setAttribute(`position`,new F(s,3)),d.setAttribute(`color`,new F(c,3)),d.setIndex(l),d.computeVertexNormals(),{geo:d,prof:u,radius:e,seed:r,segs:a}}function ar(e,{mats:t}){let{scene:n,rand:r,quality:i}=e,a=i.tier===`high`?420:260,o=[ir(330,14,42,1.7,.6,a),ir(470,20,58,5.3,.5,a),ir(650,26,74,9.1,.35,a),ir(880,32,92,13.7,.15,a)],s=o.map(e=>e.geo),c=0;s.forEach(e=>c+=e.attributes.position.count);let l=new Float32Array(c*3),u=new Float32Array(c*3),d=new Float32Array(c*3),f=new Float32Array(c),p=[],m=0;s.forEach((e,t)=>{f.fill(t,m,m+e.attributes.position.count),l.set(e.attributes.position.array,m*3),u.set(e.attributes.color.array,m*3),d.set(e.attributes.normal.array,m*3);for(let t of e.index.array)p.push(t+m);m+=e.attributes.position.count});let _=new P;_.setAttribute(`position`,new N(l,3)),_.setAttribute(`color`,new N(u,3)),_.setAttribute(`normal`,new N(d,3)),_.setAttribute(`aLayer`,new N(f,1)),_.setIndex(p),_.computeBoundingSphere();let v=t.ridge;v.defines={...v.defines||{},FOG_EXTRA:`vFogExtra`},v.onBeforeCompile=e=>{e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
attribute float aLayer;
varying float vFogExtra;
varying vec3 vRW;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFogExtra = 0.1 * aLayer + 0.3 * (1.0 - smoothstep(-12.0, 30.0 + 12.0 * aLayer, vRW.y)) - 0.06;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
varying float vFogExtra;
varying vec3 vRW;
`+Re).replace(`#include <color_fragment>`,`#include <color_fragment>
  {
    float az = atan(vRW.x, -vRW.z) * 260.0;
    vec2 q = vec2(az, vRW.y * 1.4);
    float c1 = wNoise(q * 0.09), c2 = wNoise(q * 0.31 + 4.0);
    float canopy = smoothstep(0.3, 0.75, c1 * 0.65 + c2 * 0.35);
    diffuseColor.rgb *= mix(0.55, 1.25, canopy);
    diffuseColor.rgb *= mix(vec3(0.85, 1.0, 0.82), vec3(1.0), smoothstep(0.0, 1.0, c2));
  }`)},v.customProgramCacheKey=()=>`ridge-v2`;let y=new L(_,t.ridge);y.name=`ridges`,y.frustumCulled=!1,n.add(y);let b=new he(1,1,5,1);b.translate(0,.5,0);let x=[];for(let e of o.slice(0,2))for(let t=0;t<e.segs;t++){if(r()<.45)continue;let n=(t+r())/e.segs*Math.PI*2,i=Math.floor(n/(Math.PI*2)*e.segs),a=e.prof[i],o=e.radius+(Ne(Math.cos(n)*3+e.seed,Math.sin(n)*3,3)-.5)*e.radius*.18,s=e.radius/330*(3+r()*4),c=r()*6;x.push([Math.sin(n)*o,a-c-s*.3,-Math.cos(n)*o,s])}let S=new g(b,t.ridgePine,x.length),C=new I;x.forEach(([e,t,n,r],i)=>{C.makeScale(r*.45,r*1.25,r*.45),C.setPosition(e,t,n),S.setMatrixAt(i,C)}),S.computeBoundingSphere(),S.frustumCulled=!1,S.name=`ridge_pines`,n.add(S);let w={uTime:{value:0}},T=new h({uniforms:w,transparent:!0,depthWrite:!1,side:2,fog:!1,vertexShader:`
      varying vec3 vW; varying vec2 vUv;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,fragmentShader:`
      uniform float uTime; varying vec3 vW; varying vec2 vUv;
      ${Re}
      void main(){
        vec3 d = normalize(vW - cameraPosition);
        float a = atan(vW.x, -vW.z);
        float n = wFbm(vec2(a * 18.0 + uTime * 0.01, vUv.y * 2.5 - uTime * 0.004));
        float body = smoothstep(1.0, 0.0, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
        float alpha = body * smoothstep(0.28, 0.75, n + 0.25 * (1.0 - vUv.y)) * 0.8;
        vec3 c = hazeColor(d) * (0.95 + 0.25 * n);
        c += ${q(K(G.horizonHot,.6))} * pow(max(dot(d, SUN_DIR), 0.0), 8.0) * vUv.y;
        gl_FragColor = vec4(c, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}),E=[];[[300,30],[440,46],[610,60]].forEach(([e,t])=>{let n=new j(e,e,t,96,1,!0);n.translate(0,t/2-6,0),E.push(n)});let D=0;E.forEach(e=>D+=e.attributes.position.count);let O=new Float32Array(D*3),k=new Float32Array(D*2),A=[],M=0;E.forEach(e=>{O.set(e.attributes.position.array,M*3),k.set(e.attributes.uv.array,M*2);for(let t of e.index.array)A.push(t+M);M+=e.attributes.position.count});let ee=new P;ee.setAttribute(`position`,new N(O,3)),ee.setAttribute(`uv`,new N(k,2)),ee.setIndex(A);let te=new L(ee,T);return te.frustumCulled=!1,te.renderOrder=2,te.name=`valley_mist`,n.add(te),{update(e){w.uTime.value=e}}}function or(e,{lanternPoints:t=[]}){let{scene:n,rand:r,quality:i,camera:a,renderer:o}=e,c=i.tier===`high`?900:i.tier===`med`?450:220,l=Math.min(t.length,12)*6,u=c+l,d=new Float32Array(u*4),f=new Float32Array(u*4);for(let e=0;e<c;e++){let t=r(),n=t<.62?0:t<.75?1:2;d.set([r()*44,r()*3.4,r()*44,n],e*4),f.set([r(),n===2?.05+r()*.05:.035+r()*.04,r()*6.28,.6+r()*.8],e*4)}for(let e=0;e<l;e++){let n=t[Math.floor(e/6)],i=c+e;d.set([n.x+(r()-.5)*1.6,n.y-.6+r()*1.6,n.z+(r()-.5)*1.6,3],i*4),f.set([r(),.035+r()*.03,r()*6.28,.5+r()],i*4)}let p=new P;p.setAttribute(`position`,new N(new Float32Array(u*3),3)),p.setAttribute(`aA`,new N(d,4)),p.setAttribute(`aB`,new N(f,4)),p.boundingSphere=new _(new D,1e5);let m={uTime:{value:0},uCenter:{value:new D},uScale:{value:400},uHeight:{value:null}},g=new h({uniforms:m,transparent:!0,depthWrite:!1,blending:2,vertexShader:`
      uniform float uTime; uniform vec3 uCenter; uniform float uScale;
      attribute vec4 aA; attribute vec4 aB;
      varying vec3 vCol; varying float vAlpha; varying float vType;
      ${Re}
      void main(){
        float type = aA.w; float seed = aB.x; float size = aB.y; float ph = aB.z; float spd = aB.w;
        vec3 wp;
        if (type < 2.5) {
          vec3 S = vec3(44.0, 3.4, 44.0);
          vec3 drift = vec3(WIND_DIR.x, 0.0, WIND_DIR.y) * uTime * (1.6 + 1.4 * spd);
          drift.y = uTime * (type > 1.5 ? 0.35 : 0.05) * spd;
          vec3 p = aA.xyz + drift + vec3(sin(uTime * 0.9 * spd + ph), sin(uTime * 1.3 + ph * 2.0) * 0.5, cos(uTime * 0.7 * spd + ph)) * 0.8;
          vec3 base = uCenter - S * 0.5;
          wp = base + mod(p - base, S);
          wp.y = uCenter.y - 1.8 + mod(p.y, S.y);
        } else {
          wp = aA.xyz + vec3(sin(uTime * 0.7 * spd + ph), sin(uTime * 0.9 * spd + ph * 1.7) * 0.6, cos(uTime * 0.6 * spd + ph * 1.3)) * 0.45;
        }
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        vec3 V = normalize(wp - cameraPosition);
        float fwd = pow(max(dot(V, SUN_DIR), 0.0), 4.0);
        float flick = 0.6 + 0.4 * sin(uTime * (3.0 + 4.0 * seed) + ph * 3.0);
        if (type < 0.5) { vCol = vec3(1.0, 0.78, 0.42) * (0.18 + 2.0 * fwd); }
        else if (type < 1.5) { vCol = vec3(1.0, 0.75, 0.72) * (0.2 + 1.4 * fwd); }
        else if (type < 2.5) { vCol = vec3(1.0, 0.45, 0.12) * (1.4 + 1.0 * flick); }
        else { vCol = vec3(1.0, 0.62, 0.25) * (1.6 + 1.6 * flick); }
        // fade near the camera and with distance (box edges)
        vAlpha = smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(16.0, 24.0, dist));
        if (type > 2.5) vAlpha = smoothstep(0.6, 2.0, dist) * (1.0 - smoothstep(40.0, 70.0, dist));
        vType = type;
        gl_PointSize = clamp(size * uScale / max(dist, 0.1), 1.0, 12.0);
      }`,fragmentShader:`
      varying vec3 vCol; varying float vAlpha; varying float vType;
      void main(){
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float d = dot(q, q);
        if (d > 1.0) discard;
        float core = exp(-d * 4.0);
        gl_FragColor = vec4(vCol * core * vAlpha, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}),y=new v(p,g);y.frustumCulled=!1,y.renderOrder=5,y.name=`particles`,n.add(y);let b=new D,x=new s;return{update(e){m.uTime.value=e,b.set(0,0,-1).applyQuaternion(a.quaternion),m.uCenter.value.copy(a.position).addScaledVector(b,14),m.uCenter.value.y=a.position.y-.5,o.getDrawingBufferSize(x),m.uScale.value=x.y/(2*Math.tan(a.fov*Math.PI/360))}}}var sr=e=>W(Math.max(Math.min(e,95),Ee)),cr=9,lr=256,ur=512;function dr(e){let t=document.createElement(`canvas`);t.width=lr*cr,t.height=ur;let n=t.getContext(`2d`),r=(e,t,n)=>`rgb(${Math.round(e)},${Math.round(t)},${Math.round(n)})`,i=(e,t,n)=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n,e[2]+(t[2]-e[2])*n],a=(e,t,r,i,a,o)=>{n.strokeStyle=o,n.lineCap=`round`;let s=t,c=ur;for(let o=0;o<10;o++){let l=(o+1)/10,u=t+a*l*l*60+Math.sin(l*6+t)*8*l,d=ur-(ur-r)*l;n.lineWidth=i*(1-.7*l),n.beginPath(),n.moveTo(e+s,c),n.lineTo(e+u,d),n.stroke(),s=u,c=d}return[s,c]},o=(t,i,a,o,s,c=.35,l=22,u=.55)=>{n.fillStyle=r(...s),n.beginPath();let d=e()*6.28;for(let r=0;r<=l;r++){let s=r/l*Math.PI*2,f=1+c*(Math.sin(s*3+d)*.35+Math.sin(s*7+d*2)*.25+(e()-.5)*.8),p=Math.sin(s)*o*f;p>0&&(p*=u);let m=t+Math.cos(s)*a*f;r===0?n.moveTo(m,i+p):n.lineTo(m,i+p)}n.closePath(),n.fill()},s=(t,a,s,c,l,u,d=1)=>{o(t,a+c*.15,s*.8,c*.55,l,.45,26,.45);let f=Math.round(s*c*.34*d);for(let o=0;o<f;o++){let o=e()*Math.PI*2,d=e()**.7*1.05,f=t+Math.cos(o)*s*d,p=a+Math.sin(o)*c*d*.8,m=1-(p-(a-c))/(2*c),h=i(l,u,Math.min(1,Math.max(0,m*.95-.1+(e()-.5)*.45)));n.strokeStyle=r(...h),n.lineWidth=1.3+e()*1.5;let g=Math.min(1,d),_=-Math.PI/2+(e()-.5)*1.6+Math.sign(Math.cos(o))*g*.9,v=5+e()*9+g*6;n.beginPath(),n.moveTo(f,p),n.lineTo(f+Math.cos(_)*v,p+Math.sin(_)*v),n.stroke()}},l=(t,a,s,c,l)=>{let u=[],d=3+Math.floor(e()*3);for(let n=0;n<d;n++){let r=-Math.PI*(.1+.8*(n+e()*.6)/d),i=t+Math.cos(r)*s*.55,o=a+Math.sin(r)*s*.45,c=Math.max(3,Math.round(l/d+1));for(let t=0;t<c;t++){let t=e()*Math.PI*2,n=Math.sqrt(e())*s*.38;u.push([i+Math.cos(t)*n,o+Math.sin(t)*n*.75,s*(.16+e()*.14)])}}for(let n=0;n<l;n++){let n=e()*Math.PI*2,r=Math.sqrt(e());u.push([t+Math.cos(n)*r*s*.75,a+Math.sin(n)*r*s*.42+s*.08,s*(.15+e()*.12)])}u.sort((e,t)=>t[1]-e[1]);for(let[e,t,n]of u)o(e,t,n*1.35,n*.85,c[0],.5,18,.6);for(let[t,a,o]of u)for(let s=0;s<o*o*.55;s++){let s=e()*Math.PI*2,l=Math.sqrt(e()),u=t+Math.cos(s)*l*o*1.25,d=a+Math.sin(s)*l*o*.75,f=Math.min(1,Math.max(0,.7-(d-a)/o*.8+(e()-.5)*.5)),p=f<.5?i(c[0],c[1],f*2):i(c[1],c[2],(f-.5)*2);n.fillStyle=r(...p),n.fillRect(u,d,2+e()*3.5,1.5+e()*2.5)}n.save(),n.globalCompositeOperation=`destination-out`;for(let n=0;n<5;n++)o(t+(e()*2-1)*s*.6,a+(e()-.5)*s*.8,s*(.05+e()*.06),s*(.03+e()*.04),[0,0,0],.5,12,1);n.restore()},d=[34,46,28],f=[128,146,76];for(let t=0;t<cr;t++){let r=t*lr;if(n.save(),n.beginPath(),n.rect(r+2,0,252,ur),n.clip(),t<4){let i=(e()-.5)*1.6,o=60+e()*60,[c,l]=a(r,128+(e()-.5)*30,o,16+e()*6,i,t%2?`#7a3f2a`:`#8a4a30`),u=[],p=5+Math.floor(e()*4);for(let t=0;t<p;t++){let i=t/(p-1),a=l+20+i*(ur*(.38+e()*.12))*(.4+.6*i),o=c+(t===0?0:e()<.5?-1:1)*(20+e()*50)*(.5+i),s=(t===0?95:40+e()*45)*(1-.25*i),d=s*(.2+e()*.1);u.push([Math.min(Math.max(o,s*.6+4),lr-s*.6-4),a,s,d]),n.strokeStyle=`#4a2e22`,n.lineWidth=3.5,n.beginPath(),n.moveTo(r+c+(e()-.5)*6,a+30),n.quadraticCurveTo(r+(c+u[t][0])/2,a+10,r+u[t][0],a+d*.3),n.stroke()}u.sort((e,t)=>t[1]-e[1]);for(let[e,t,n,i]of u)s(r+e,t,n,i,d,f)}else if(t<6){let n=t===4;a(r,128,260,14,(e()-.5)*.6,`#3a2c22`);let i=n?[[58,18,12],[124,40,22],[184,88,40]]:[[70,48,18],[140,98,32],[200,156,62]];l(r+128,200,112,i,11)}else if(t===6)a(r,128,300,12,(e()-.5)*.5,`#33291f`),l(r+128,230,108,[[18,26,14],[40,56,28],[78,96,46]],12);else if(t===8)l(r+128,390,118,[[30,34,18],[78,74,34],[150,112,52]],14);else{a(r,128,70,10,0,`#6a3a28`);for(let t=0;t<6;t++){let n=t/5;s(r+128+(e()-.5)*16,110+n*300,30+n*80,22+n*14,d,f,1.2)}}n.restore()}let m=lr*cr,h=n.getImageData(0,0,m,ur).data,g=new Uint8Array(m*ur*4);for(let e=0;e<ur;e++){let t=511-e;for(let n=0;n<m;n++){let r=(t*m+n)*4,i=(e*m+n)*4,a=h[r+3];a<8?(g[i]=30,g[i+1]=38,g[i+2]=24,g[i+3]=0):(g[i]=h[r],g[i+1]=h[r+1],g[i+2]=h[r+2],g[i+3]=a)}}let _=new pe(g,m,ur,p,c);return _.colorSpace=u,_.generateMipmaps=!0,_.minFilter=w,_.magFilter=E,_.anisotropy=4,_.needsUpdate=!0,_}var fr=`
attribute vec4 aOff;   // x, y, z, height
attribute vec4 aInfo;  // slot, width/height, tint, seed
uniform float uTime;
varying vec3 vTint;
varying vec2 vQ;
varying vec3 vWP;
${Re}
`,pr=`
vec2 toC = normalize(cameraPosition.xz - aOff.xz + 1e-4);
vec3 right = vec3(-toC.y, 0.0, toC.x);
float Hh = aOff.w, Ww = aOff.w * aInfo.y;
// gentle wind: slow lean with the travelling gusts + a little out-of-phase rocking per tree
float gw = windGust(aOff.xz, uTime);
float sway = (sin(uTime * 0.7 + aInfo.w * 17.0) * 0.6 + gw * 0.9) * 0.014 * position.y * position.y * Hh * (0.6 + 0.4 * sign(dot(WIND_DIR, vec2(right.x, right.z))));
vec3 fwp = aOff.xyz + right * (position.x * Ww + sway) + vec3(0.0, position.y * Hh, 0.0);
vec3 objectNormal = normalize(vec3(toC.x, 0.0, toC.y) * 0.55 + right * position.x * 0.9 + vec3(0.0, 0.75, 0.0));
// per-tree tint: value + a warm/cool hue shift, so repeated sprites read as different trees
float hs = fract(aInfo.w * 7.31);
vTint = vec3(aInfo.z) * mix(vec3(0.9, 1.0, 1.08), vec3(1.1, 1.0, 0.84), hs);
vQ = position.xy;
vWP = fwp;
`;function mr(e,{terrain:t,colliders:n,sunColor:r,extra:i=[]}){let{scene:a,rand:s,quality:c}=e,u=dr(s.fork?s.fork(23):s),d=c.tier,f=d===`high`?5200:d===`med`?2600:1500,{forestAt:p,maskAt:m,heightAt:h}=t,g=[],v=[],y=[.62,.55,.66,.58,.9,.9,.82,.5,1],b=0;for(;g.length/4<f&&b<f*14;){b++;let e=(s()-.5)*630,t=(s()-.5)*630,n=p(e,t);if(n<.04||s()>n||m(e,t)>.2||e>Oe.minX-3&&e<Oe.maxX+3&&t>Oe.minZ-3&&t<Oe.maxZ+3)continue;let r=s(),i=Math.sin(e*.021+1.3)*Math.sin(t*.017-.4)>.25,a;a=i&&r<.32?r<.14?4:5:r<.68?Math.floor(s()*4):r<.85?6:7;let o=(a<4?11+s()*7:a===7?6+s()*4:8+s()*4)*(.85+n*.3),c=h(e,t)-.4;g.push(e,c,t,o),v.push(a,y[a]*(.9+s()*.25),.85+s()*.45,s())}let x=[...i];for(let e=0,t=d===`high`?700:d===`med`?350:200;e<t;e++){let e=(s()-.5)*560,t=(s()-.5)*560,n=m(e,t),r=p(e,t);n>.55||n<.02&&r<.05&&s()<.7||Math.abs(e-sr(t))<4||Math.hypot(e-we.x,t-we.z)<8||e>-33&&e<33&&t>-113&&t<-37||vn([J.hallB],e,t,1.5)||cn(e,t,2.5)||x.push({x:e,z:t,h:1+s()*1.6,slot:8})}for(let e of x)g.push(e.x,h(e.x,e.z)-.25,e.z,e.h),v.push(e.slot,y[e.slot]*(e.slot===8?1.2+s()*.5:1),.75+s()*.35,s());let S=g.length/4,C=new l;C.setAttribute(`position`,new F([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3)),C.setAttribute(`normal`,new F([0,0,1,0,0,1,0,0,1,0,0,1],3)),C.setAttribute(`uv`,new F([0,0,1,0,1,1,0,1],2)),C.setIndex([0,1,2,0,2,3]),C.setAttribute(`aOff`,new o(new Float32Array(g),4)),C.setAttribute(`aInfo`,new o(new Float32Array(v),4)),C.instanceCount=S,C.boundingSphere=new _(new D,1e5);let w={uTime:{value:0},uSunColor:{value:r}},T=new se({map:u,alphaTest:.5,side:2});T.defines={FOG_EXTRA:`(smoothstep(110.0, 340.0, dist) * 0.22 - 0.12 * (1.0 - smoothstep(70.0, 190.0, dist)))`},T.onBeforeCompile=e=>{Object.assign(e.uniforms,w),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
`+fr).replace(`#include <beginnormal_vertex>`,pr).replace(`#include <begin_vertex>`,`vec3 transformed = fwp;`).replace(`#include <uv_vertex>`,`#include <uv_vertex>
#ifdef USE_MAP
vMapUv = vec2(((fract(aInfo.w * 3.7) < 0.5 ? 1.0 - uv.x : uv.x) + aInfo.x) / ${cr.toFixed(1)}, uv.y); // random mirror
#endif`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
uniform vec3 uSunColor;
uniform float uTime;
varying vec3 vTint;
varying vec2 vQ;
varying vec3 vWP;
`+Re).replace(`#include <alphatest_fragment>`,`
  diffuseColor.rgb *= vTint;
  diffuseColor.rgb *= mix(0.65, 1.0, cloudShadow(vWP.xz, uTime));
  #include <alphatest_fragment>`).replace(`#include <normal_fragment_begin>`,`float faceDirection = 1.0;
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;`).replace(`#include <opaque_fragment>`,`
  {
    vec3 V = normalize(vWP - cameraPosition);
    float fs = pow(max(dot(V, SUN_DIR), 0.0), 5.0);
    float rim = smoothstep(0.15, 0.5, abs(vQ.x)) + smoothstep(0.75, 1.0, vQ.y);
    outgoingLight += uSunColor * diffuseColor.rgb * fs * (0.4 + 1.2 * rim);
    float front = max(-dot(V, SUN_DIR), 0.0);
    outgoingLight += uSunColor * diffuseColor.rgb * front * front * 0.9 * smoothstep(0.2, 0.9, vQ.y);
  }
  #include <opaque_fragment>`)},T.customProgramCacheKey=()=>`forest-imp-v4`;let E=new L(C,T);return E.frustumCulled=!1,E.name=`forest_impostors`,a.add(E),{mesh:E,count:S,update(e){w.uTime.value=e}}}var hr=new D(0,1,0),gr=.22,_r=.38,vr=(e,t,n,r,i=0,a=0,o=0)=>Ye(e,t,n,r,i,a-n/2,o),yr=(e,t)=>e*(1+Math.cos(Math.PI/t))/2;function br(){let e={};return{b:e,add:(t,n,r,i=.5)=>{let a=Z(n);r&&a.applyMatrix4(r),i&&(a=Xe(a,i)),(e[t]||=[]).push(a)}}}function xr(e,t,n,r){let i=Rt(t,n);for(let t of i.top)e(`tile`,t,r,0);for(let t of i.under)e(`soffit`,t,r,0);for(let t of i.ridges)e(`ridge`,t,r,.5);for(let t of i.gables)e(`wood`,t,r,.6)}var Sr=(e,t,n,r=0,a=1)=>new I().compose(new D(e,t,n),new i().setFromAxisAngle(hr,r),new D(a,a,a));function Cr(e,t,n,r,i){for(let a of[-1,1])e(`red`,vr(gr,gr,8.4,16,a*3.3,4,0),t),e(`stone`,$(.95,.4,.95,a*3.3,-.14,0),t),n.push({x:r+a*3.3,z:i,r:yr(gr,16)});e(`red`,$(7.7,.3,.3,0,6.15,0),t),e(`red`,$(8.1,.34,.34,0,7.35,0),t);for(let n=-6;n<=6;n++){if(n===0)continue;let r=n*.47;e(`red`,vr(.035,.035,2.25,5,r,6.15+1.12,0),t);let i=new he(.075,.32,5);i.translate(r,8.42,0),e(`red`,i,t)}let a=new j(.52,.52,.1,18);a.rotateX(Math.PI/2),a.translate(0,7.95,0),e(`dc`,a,t,.9),e(`red`,vr(.04,.04,1.2,5,0,8.9,0),t);for(let n of[-1,0,1]){let r=new he(.06,.45,5);r.translate(n*.22,9.55+(n?-.12:0),0),e(`red`,r,t)}e(`red`,$(.5,.06,.06,0,9.3,0),t)}function wr(e,t,n,r,i,a){for(let a of[-1,1])e(`red`,vr(_r,_r,4.6,16,a*2.7,2.3,0),t),e(`stone`,vr(.6,.66,.3,16,a*2.7,-.09,0),t),n.push({x:r+a*2.7,z:i,r:yr(_r,16)});e(`dc`,$(6.6,.45,.42,0,4.15,0),t,.9),e(`dc`,$(7,.26,.58,0,4.5,0),t,.9);for(let n=-3;n<=3.01;n+=.75)for(let r=0;r<3;r++)e(`dc`,$(.2,.18,.7+r*.5,n,4.75+r*.2,0),t,.9),e(`dc`,$(.45+r*.15,.16,.2,n,4.77+r*.2,0),t,.9);let o=new R(1.6,.62,.08);o.translate(0,4.45,.36),e(`soffit`,o,t,0),xr(e,{A:4.9,B:2.5,OUT:.55,YE:5.05,LIFT:.6,H:7.4,XG:2.9,VB:.5},a,t)}function Tr(e,t,n,r,i,a,o){e(`stone`,$(7.8,1.2,6.8,0,-.1,0),t),e(`stone`,$(7.8,.85,1,0,-.2,3.9),t);let s=[-2.8,0,2.8],c=[-2.2,2.2],l=[];for(let e of s)for(let t of c)l.push([e,t]);l.push([-2.8,0],[2.8,0]);let u=Math.cos(a),d=Math.sin(a);for(let[n,r]of l)e(`stone`,vr(.3,.36,.35,8,n,.65,r),t),e(`red`,vr(.17,.19,4,12,n,2.8,r),t);n.push({type:`box`,x:r+.5*d,z:i+.5*u,hx:3.9,hz:3.9,yaw:a}),e(`wood`,$(6,.18,4.8,0,1.7,0),t,.6);let f=(n,r,i,a)=>{let o=Math.hypot(i-n,a-r),s=Math.atan2(i-n,a-r);e(`red`,$(.09,.08,o,(n+i)/2,2.45,(r+a)/2,s),t);let c=Math.round(o/.45);for(let o=1;o<c;o++)e(`red`,$(.04,.6,.04,n+(i-n)*o/c,2.1,r+(a-r)*o/c),t)};f(-2.8,-2.2,2.8,-2.2),f(-2.8,-2.2,-2.8,2.2),f(2.8,-2.2,2.8,2.2),f(-2.8,2.2,-.7,2.2),f(.7,2.2,2.8,2.2),e(`dc`,$(6,.32,.3,0,4.65,2.2),t,.9),e(`dc`,$(6,.32,.3,0,4.65,-2.2),t,.9),e(`dc`,$(.3,.32,4.7,2.8,4.65,0),t,.9),e(`dc`,$(.3,.32,4.7,-2.8,4.65,0),t,.9);for(let[n,r]of l)e(`dc`,$(.55,.3,.55,n,4.95,r),t,.9);xr(e,{A:4.6,B:3.7,OUT:.5,YE:4.45,LIFT:.65,H:7,XG:2.2,VB:.5},o,t.clone().multiply(new I().makeTranslation(0,.8,0)))}function Er(e,t,n,r,i,a){let o=6.5+r()*2.5,s=3.6+r()*.8;if(a){let i=[],c=t.clone().multiply(new I().makeTranslation(0,0,s/2+.005)),l=r()<.55?.6+r()*.5:0;it(a,i,c,{x:-o/4-.6,y:.36,w:1.2,h:1.75,pat:Ze.TTI,glow:l,leaves:2,bar:3023128}),it(a,i,c,{x:o/4-.55,y:1.15,w:1.1,h:.8,pat:n===`tile`?Ze.WANJA:Ze.GRID,glow:l*+(r()<.7),leaves:2,bar:3023128});for(let t of i)e(`wood`,t,null,.6)}e(`stone`,$(o+.7,1.6,s+.7,0,-.5,0),t),e(`plaster`,$(o,2.3,s,0,1.45,0),t,.8);for(let n of[-1,0,1])for(let r of[-1,1])e(`wood`,$(.2,2.35,.2,n*(o/2-.05),1.45,r*(s/2+.03)),t,.6);if(e(`wood`,$(o+.1,.22,s+.1,0,2.55,0),t,.6),n===`tile`){let n=t.clone().multiply(new I().makeTranslation(0,.25,0));xr(e,{A:o/2+1.1,B:s/2+1,OUT:.35,YE:2.35,LIFT:.35,H:4.5,XG:o/2-.6,VB:.5},i,n)}else{let n=new ge(1,14,6,0,Math.PI*2,0,Math.PI/2),r=n.attributes.position;for(let e=0;e<r.count;e++){let t=r.getY(e);r.setY(e,t**.8)}n.computeVertexNormals(),n.scale(o/2+.9,1.9,s/2+.9),n.translate(0,2.5,0),e(`thatch`,n,t,0)}}function Dr(e,t,r,i,o,s,c,l,u=!0){let d=Math.hypot(s-i,c-o),f=Math.atan2(s-i,c-o),p=Math.max(1,Math.round(d/2.4));for(let t=0;t<p;t++){let u=(t+.5)/p,m=i+(s-i)*u,h=o+(c-o)*u,g=Sr(m,r(m,h),h,f),_=l?1.25:.85;if(e(`rubble`,$(.62,_+.4,d/p+.03,0,_/2-.2,0),g,.6),l){let t=new a;t.moveTo(-.52,0),t.lineTo(.52,0),t.lineTo(.05,.3),t.lineTo(-.05,.3),t.closePath();let r=new n(t,{depth:d/p+.04,bevelEnabled:!1,curveSegments:1});r.clearGroups(),r.translate(0,_,-(d/p+.04)/2),e(`wallTile`,r,g,.5)}}u&&t.push({type:`box`,x:(i+s)/2,z:(o+c)/2,hx:.31,hz:d/2+.015,yaw:f})}function Or(e,{heightAt:t,terrainHeight:n,mats:r,colliders:i,lattice:a}){let{scene:o,rand:s,quality:c}=e,l=c.tier===`high`,u=br(),d=br(),f=[];{let e=J.hongsal.z,n=W(e);Cr(u.add,Sr(n,t(n,e),e),i,n,e)}{let e=J.iljumun.z,n=W(e);wr(u.add,Sr(n,t(n,e)-.05,e),i,n,e,l?.6:.4);for(let t of[-1,1])f.push({x:n+t*(4.5+s()*1.5),z:e+(s()-.5)*3,h:1.6+s(),slot:6})}{let e=J.jeongja,t=n(e.x,e.z)+.55;Tr(u.add,Sr(e.x,t,e.z,e.rot),i,e.x,e.z,e.rot,l?.55:.35);for(let t=0;t<6;t++){let t=s()*6.28,n=e.r+1+s()*3;f.push({x:e.x+Math.cos(t)*n,z:e.z+Math.sin(t)*n,h:1.4+s()*1.4,slot:s()<.5?6:4})}}{let e=J.village,r=[];for(let t=0;r.length<(l?11:8)&&t<300;t++){let t=s()*Math.PI*2,n=Math.sqrt(s())*(e.r-9),i=e.x+Math.cos(t)*n,a=e.z+Math.sin(t)*n;r.some(e=>Math.hypot(e.x-i,e.z-a)<11)||r.push({x:i,z:a})}for(let e of r){let r=n(e.x+2,e.z)-n(e.x-2,e.z),i=n(e.x,e.z+2)-n(e.x,e.z-2),o=Math.atan2(r,i)+Math.PI/2+(s()-.5)*.3,c=Math.min(t(e.x-2,e.z),t(e.x+2,e.z),t(e.x,e.z-2),t(e.x,e.z+2))+.25;Er(d.add,Sr(e.x,c,e.z,o),s()<.55?`tile`:`thatch`,s,l?.32:.22,a);for(let t=0;t<2;t++)f.push({x:e.x+(s()-.5)*12,z:e.z+(s()-.5)*12,h:2+s()*3,slot:[4,5,6][Math.floor(s()*3)]})}for(let n=0;n<26;n++){if(n>=17&&n<=19)continue;let r=n/26*Math.PI*2,a=(n+1)/26*Math.PI*2,o=e.r-2;Dr(d.add,i,t,e.x+Math.cos(r)*o,e.z+Math.sin(r)*o*.8,e.x+Math.cos(a)*o,e.z+Math.sin(a)*o*.8,!0,!1)}}for(let[[e,n],[r,a]]of[[[44,64],[62,70]],[[-14,74],[-40,80]],[[-40,80],[-58,98]],[[-46,18],[-50,50]],[[52,6],[56,40]],[[70,96],[84,120]],[[24,102],[36,110]],[[-70,-30],[-58,-60]],[[64,-36],[80,-70]]]){Dr(u.add,i,t,e,n,r,a,!1);for(let t=0;t<3;t++){let t=s();f.push({x:e+(r-e)*t+(s()-.5)*2,z:n+(a-n)*t+(s()-.5)*2,h:1.2+s()*1.6,slot:s()<.6?6:5})}}ln(u.add,d.add,a,i,{terrainHeight:n,res:l?.6:.3,resFar:l?.3:.2,rand:s});{let e=J.midJeongja,t=n(e.x,e.z)+.55,r=Sr(e.x,t,e.z,e.rot);Tr(u.add,r,i,e.x,e.z,e.rot,l?.55:.35),u.add(`wood`,$(.46,.08,.46,0,3.36,0),r,0),u.add(`wood`,$(.46,.08,.46,0,3.94,0),r,0),u.add(`red`,$(.03,.62,.03,0,4.28,0),r,0);for(let e=0;e<4;e++){let t=r.clone().multiply(new I().makeRotationY(e*Math.PI/2)).multiply(new I().makeTranslation(0,0,.2));a.panel(t,-.2,3.4,0,.4,.5,Ze.GRID,1.6)}let o=new D(0,3.6,0).applyMatrix4(r);dt(o.x,o.y,o.z,8,1.5,.45)}for(let e of[J.hallB]){gn(u.add,a,i,e,n(e.x,e.z),l?.6:.3);for(let t=0;t<7;t++){let t=Math.floor(s()*3),n=s()*2-1,r=Math.cos(e.rot),i=Math.sin(e.rot),a=t===0?-e.wx-3-s()*3:t===1?e.wx+3+s()*3:n*e.wx,o=t===2?-e.wz-3-s()*3:n*e.wz;f.push({x:e.x+a*r+o*i,z:e.z-a*i+o*r,h:1.1+s()*1,slot:8})}}let p={red:r.red,stone:r.terrace,tile:r.tile,soffit:r.soffit,ridge:r.roofRidge,dc:r.dancheong,wood:r.wood,plaster:r.plaster,thatch:r.thatch,rubble:r.rubble,wallTile:r.wallTile},m=(e,t,n)=>{for(let[r,i]of Object.entries(e.b)){if(!i.length)continue;let e=Q(i),a=new L(e,p[r]);a.castShadow=n,a.receiveShadow=!0,a.name=`struct_${t}_${r}`,o.add(a)}};return m(u,`near`,!0),m(d,`far`,!1),{shrubs:f}}function kr(e,t){let n=document.createElement(`canvas`);return n.width=e,n.height=t,[n,n.getContext(`2d`)]}function Ar(e,t=!0,n=!0){let r=new le(e);return t&&(r.colorSpace=u),n&&(r.wrapS=r.wrapT=oe),r.anisotropy=4,r.needsUpdate=!0,r}function jr(e,t,n,r){let i=e.createImageData(t,n);for(let e=0;e<n;e++)for(let n=0;n<t;n++){let[a,o,s]=r(n,e),c=(e*t+n)*4;i.data[c]=a,i.data[c+1]=o,i.data[c+2]=s,i.data[c+3]=255}e.putImageData(i,0,0)}function Mr(e,t,n){let r=Math.floor(e),i=Math.floor(t),a=e-r,o=t-i,s=e=>e*e*(3-2*e),c=(e,t)=>{let r=(e%n+n)%n,i=(t%n+n)%n;return Y(r*1.0001+.5,i*1.0001+.5)},l=c(r,i),u=c(r+1,i),d=c(r,i+1),f=c(r+1,i+1),p=s(a),m=s(o);return l+(u-l)*p+(d-l)*m+(l-u-d+f)*p*m}function Nr(e,t,n,r=4){let i=0,a=.5,o=0,s=1;for(let c=0;c<r;c++)i+=a*Mr(e*s,t*s,n*s),o+=a,a*=.5,s*=2;return i/o}function Pr(){let[e,t]=kr(256,256);return jr(t,256,256,(e,t)=>{let n=Nr(e/32,t/32,8,4),r=Y(e*1.7,t*1.7),i=118+(n-.5)*70;return r>.82?i-=45:r<.1&&(i+=30),[i*1.02,i,i*.95]}),Ar(e)}function Fr(){let[e,t]=kr(512,256);jr(t,512,256,(e,t)=>{let n=112+(Nr(e/40,t/40,12.8,4)-.5)*60+(Y(e*1.3,t*1.3)-.5)*22;return[n*1.03,n,n*.94]}),t.strokeStyle=`rgba(30,28,26,0.85)`,t.lineWidth=3;for(let e=0;e<4;e++){let n=e*256/4;t.beginPath(),t.moveTo(0,n+1.5),t.lineTo(512,n+1.5),t.stroke();let r=e%2?0:60,i=e*13;for(let e=0;r<522;e++)t.beginPath(),t.moveTo(r,n),t.lineTo(r,n+64),t.stroke(),r+=110+Y(i+e*3.1,.5)*90}return Ar(e)}function Ir(){let[e,t]=kr(512,512);t.fillStyle=`#5a4c3a`,t.fillRect(0,0,512,512);let n=0;for(let e=-20;e<532;e+=46)for(let r=-30+n++%2*30;r<542;r+=62){let n=26+Y(r,e)*14,i=18+Y(e,r)*8,a=95+Y(r*.3,e*.3)*70;for(let o of[-512,0,512])for(let s of[-512,0,512])t.fillStyle=`rgb(${a+6},${a+2},${a-6})`,t.beginPath(),t.ellipse(r+o,e+s,n,i,Y(r,7)-.5,0,Math.PI*2),t.fill(),t.fillStyle=`rgba(255,250,235,0.10)`,t.beginPath(),t.ellipse(r+o-4,e+s-5,n*.6,i*.5,0,0,Math.PI*2),t.fill()}return Ar(e)}function Lr(){let[e,t]=kr(256,256);return jr(t,256,256,(e,t)=>{let n=e/256*8,r=n-Math.floor(n),i=Math.max(0,Math.sin(r*Math.PI))**.6,a=r<.12||r>.88?.45:1,o=t/256*6%1,s=.82+.18*Math.min(1,o*3),c=Y(e*.2,t*.2)*.15+.85,l=(46+50*i)*a*s*c;return[l*.95,+l,l*1.08]}),Ar(e)}function Rr(){let[e,t]=kr(512,128);t.fillStyle=`#2f6b55`,t.fillRect(0,0,512,128),t.fillStyle=`#e8dcc0`,t.fillRect(0,0,512,6),t.fillRect(0,122,512,6),t.fillStyle=`#8e2b22`,t.fillRect(0,6,512,6),t.fillRect(0,116,512,6);let n=e=>{let n=[`#2b4f7a`,`#e8dcc0`,`#8e2b22`,`#c9a14e`,`#2b4f7a`,`#e8dcc0`];n.forEach((n,r)=>{t.fillStyle=n,t.fillRect(e-70+r*10,12,8,104)}),t.save(),t.translate(e+20,64);for(let e=44;e>6;e-=9){t.fillStyle=[`#e8dcc0`,`#8e2b22`,`#2b4f7a`,`#c9a14e`,`#e8dcc0`][Math.round((44-e)/9)%5],t.beginPath();for(let n=0;n<=16;n++){let r=n/16*Math.PI*2,i=e*(n%2?.86:1);t.lineTo(Math.cos(r)*i*.9,Math.sin(r)*i*.9)}t.fill()}t.restore(),n.slice().reverse().forEach((n,r)=>{t.fillStyle=n,t.fillRect(e+76+r*10,12,8,104)})};n(110),n(392),t.strokeStyle=`rgba(232,220,192,0.5)`,t.lineWidth=2;for(let e=250;e<300;e+=10)t.beginPath(),t.moveTo(e,16),t.lineTo(e,112),t.stroke();return Ar(e)}function zr(){let[e,t]=kr(128,256);return jr(t,128,256,(e,t)=>{let n=Nr(e/16,t/32,8,3),r=Math.abs(Math.sin(e/128*Math.PI*10+n*4))*Math.abs(Math.sin(t/256*Math.PI*14+n*3)),i=1-t/256,a=70+i*95,o=52+i*38,s=42+i*10,c=.6+.5*r+(n-.5)*.3;return[a*c,o*c,s*c]}),Ar(e)}function Br(){let[e,t]=kr(64,256);return jr(t,64,256,(e,t)=>{let n=.85+(Ne(e*.5,t*.03,3)-.5)*.35;return[142*n,43*n,34*n]}),Ar(e)}function Vr(){let e=Pr(),t=Fr(),n=Lr(),r=n.clone();r.needsUpdate=!0;let i=e=>new te({roughness:.9,metalness:0,...e}),a={lantern:i({map:e,color:0xb2aea4,roughness:.88}),terrace:i({map:t,color:0xb8b2a6,roughness:.9}),red:i({map:Br(),color:0xd06050,roughness:.62}),dancheong:i({map:Rr(),color:0xffffff,roughness:.75}),tile:i({map:n,bumpMap:n,bumpScale:2.5,color:9082022,roughness:.55,metalness:.15,side:2}),soffit:i({color:2376764,roughness:.92,side:2}),rafter:i({color:3103824,roughness:.8}),path:i({map:e,color:0x9a968c,roughness:.92}),rubble:i({map:Ir(),color:0xc8c0b0,roughness:1}),wallTile:i({map:r,color:9082022,roughness:.6,metalness:.1,side:2}),rock:i({map:e,color:0x9d998f,roughness:.95}),bark:new se({map:zr(),color:0xffffff}),pine:new se({vertexColors:!0,color:0xffffff}),ridge:new se({vertexColors:!0,color:8027270}),ridgePine:new se({color:2502698})};return a.wood=i({map:Br(),color:5914156,roughness:.8}),a.plaster=i({color:0xcfc6b4,roughness:.95}),a.thatch=i({map:Ir(),color:0x9a8662,roughness:1}),a.roofRidge=i({color:0xcfc8ba,roughness:.85}),a.iron=i({color:2762276,roughness:.55,metalness:.6}),a.ridge.defines={FOG_SCALE:`0.62`},a}async function Hr(e){let{scene:t,camera:n}=e;ut(),Ue(k,t),t.background=null;let r=Ke(e),i=qe(e),a=wn(e),{heightAt:o,terrainHeight:s,maskAt:c}=a,l=Vr();l.pineCard=tr(Qn(e.rand.fork?e.rand.fork(11):e.rand),new O().copy(i.sun.color).multiplyScalar(i.sun.intensity*.5));let u=[],d=nt(),f=t=>e.rand.fork?{...e,rand:e.rand.fork(1e3+t)}:e;Bn(f(1),{heightAt:o,terrainHeight:s,mats:l});let p=Fn(f(2),{heightAt:o,stoneMat:l.lantern,colliders:u});Bt(f(3),{heightAt:o,terrainHeight:s,colliders:u,plazaH:a.plazaH,terraceTop:a.terraceTop,lattice:d,stoneMat:{terrace:l.terrace,red:l.red,dancheong:l.dancheong,tile:l.tile,soffit:l.soffit,ridge:l.roofRidge,rafter:l.rafter}}),Un(f(4),{heightAt:o,mats:l,colliders:u});let m=zn(f(12),{heightAt:o,mats:l,colliders:u});p.addLit(m.flames),Kn(f(5),{heightAt:o,maskAt:c,mats:l,colliders:u}),nr(f(6),{heightAt:o,maskAt:c,mats:l,colliders:u});let h=Or(f(7),{heightAt:o,terrainHeight:s,mats:l,colliders:u,lattice:d});d.build(t);let g=mr(f(8),{terrain:a,colliders:u,extra:h.shrubs,sunColor:new O().copy(i.sun.color).multiplyScalar(i.sun.intensity*.5)}),_=ar(f(9),{mats:l}),v=jn(e,a);v.setSunColor(new O().copy(i.sun.color).multiplyScalar(i.sun.intensity*.45)),a.setSunColor(new O().copy(i.sun.color).multiplyScalar(i.sun.intensity));for(let e of[`red`,`dancheong`,`tile`,`soffit`,`rafter`,`terrace`,`rubble`,`wallTile`,`wood`,`plaster`,`roofRidge`,`lantern`,`iron`])gt(l[e]);for(let e of[`rock`,`bark`,`pine`,`thatch`])gt(l[e],{bounce:!1});let y=or(f(10),{lanternPoints:p.lit}),b=new D(we.x,o(we.x,we.z),we.z),x={center:new D(B.x,o(B.x,B.z),B.z),radius:B.r};return i.update(b),r.dome.onBeforeRender=(e,t,n)=>{r.dome.position.copy(n.position),r.dome.updateMatrixWorld(),r.projectSun(n)},{update(e,t,o){r.update(t,n),i.update(o||b),a.update(t,o),v.update(t,o),p.update(o||b,t),_.update(t),g.update(t),er.value=t,y.update(t),m.update(t)},beforeRender:v.beforeRender,heightAt:o,colliders:u,bounds:{...Oe},spawn:b,spawnYaw:Te,sun:i.sun,sunScreenTarget:r.sunScreenTarget,sunDirection:z.clone(),sunAngularRadius:Se,get fieldLight(){return r.fieldLight},arena:x,setGrassInteraction(e){v.setInteraction(e)}}}export{Hr as createWorld};