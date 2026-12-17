import{t as e}from"./GLTFLoader-CSp4-0V-.js";import{t}from"./meshopt_decoder.module-DDLmvpjg.js";import{D as n,E as r,Et as i,Ft as a,Nt as o,Pt as s,R as c,St as l,T as u,Yt as d,_ as f,b as ee,bt as p,d as m,dt as h,f as g,it as _,j as te,k as v,nt as ne,ot as re,pt as y,r as ie,s as ae,st as oe,tt as se,zt as ce}from"./index-C7fMs-nR.js";var b=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;function x(e,t,n,r={}){return new s({uniforms:e,vertexShader:t,fragmentShader:n,transparent:!0,depthWrite:!1,blending:2,side:r.side??2,toneMapped:!0,...r.extra})}var le=`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`,ue=`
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
    ${b}
  }
`,de=`
  uniform vec3 uColor; uniform float uR, uW, uScale, uAlpha;
  varying vec2 vUv;
  void main(){
    float rn = length((vUv - 0.5) * 2.0);
    if (rn > 1.0) discard;
    float r = rn * uScale;
    float b = exp(-pow((r - uR) / uW, 2.0));
    float inner = exp(-pow((r - uR * 0.85) / (uW * 1.8), 2.0)) * 0.18 * (1.0 - smoothstep(0.8, 1.0, rn));
    gl_FragColor = vec4(uColor * (b + inner) * uAlpha, 1.0);
    ${b}
  }
`,fe=`
  uniform vec3 uColor; uniform float uAlpha, uTime;
  varying vec2 vUv;
  void main(){
    float h = vUv.y;
    float a = pow(1.0 - h, 1.6) * (0.7 + 0.3 * sin(vUv.x * 160.0 + uTime * 9.0));
    a += (1.0 - smoothstep(0.0, 0.08, h)) * 0.8;
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${b}
  }
`,pe=`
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
    ${b}
  }
`,me=`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }
`,he=`
  uniform vec3 uColor;
  varying vec2 vUv;
  void main(){
    float x = abs(vUv.x - 0.5) * 2.0;
    float t = vUv.y;                       // 1 at the blade, 0 at the tail end
    float a = pow(t, 2.2) * (1.0 - x * x);
    vec3 c = mix(uColor, vec3(1.0, 0.95, 0.8), pow(t, 6.0));
    gl_FragColor = vec4(c * a * 1.6, 1.0);
    ${b}
  }
`,S=`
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
    ${b}
  }
`,C=`
  uniform vec3 uColor; uniform float uAlpha, uTime;
  varying vec2 vUv;
  void main(){
    float h = vUv.y;
    float edge = abs(fract(vUv.x * 2.0) - 0.5) * 2.0;     // fake fresnel around the cylinder
    float a = (0.15 + 0.85 * pow(1.0 - edge, 4.0)) * pow(1.0 - h, 0.8) * smoothstep(0.0, 0.03, h);
    a *= 0.75 + 0.25 * sin(h * 60.0 - uTime * 14.0);
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
    ${b}
  }
`,ge=`
  attribute float aLife; attribute float aSize;
  varying float vLife;
  uniform float uScale;
  void main(){
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.5, -mv.z) * smoothstep(0.0, 0.15, aLife);
    gl_Position = projectionMatrix * mv;
  }
`,_e=`
  varying float vLife;
  void main(){
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q);
    if (d > 0.5) discard;
    float a = pow(1.0 - d * 2.0, 1.8);
    vec3 c = mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.82, 0.4), smoothstep(0.1, 0.7, vLife));
    c = mix(c, vec3(1.0, 0.97, 0.85), smoothstep(0.8, 1.0, vLife) * 0.6);
    gl_FragColor = vec4(c * a * 2.2, 1.0);
    ${b}
  }
`,ve=new f(1,.5,.12);new f(1,.22,.08);function ye(e,{heightAt:t}){let o=e.scene,s=e.quality?.tier||`high`,_=new te;_.name=`BossVFX`,o.add(_);let ne=(e,n)=>t?t(e,n):0,y={value:0},ie=new p(2,2).rotateX(-Math.PI/2),ae=[];for(let e=0;e<3;e++){let e={uColor:{value:ve.clone()},uProg:{value:0},uTime:y,uAlpha:{value:1},uShape:{value:0},uArc:{value:1},uInner:{value:0}},t=new oe(ie,x(e,le,ue,{extra:{polygonOffset:!0,polygonOffsetFactor:-2}}));t.visible=!1,t.renderOrder=2,t.frustumCulled=!1,t.userData={u:e,life:0,fade:0},_.add(t),ae.push(t)}function se({shape:e=0,x:t,z:n,yaw:r=0,radius:i,arc:a=Math.PI/2,inner:o=0,color:s=ve}){let c=ae.find(e=>!e.visible)||ae[0],l=c.userData.u;return l.uShape.value=e,l.uArc.value=a,l.uInner.value=o,l.uProg.value=0,l.uAlpha.value=1,l.uColor.value.copy(s),c.position.set(t,ne(t,n)+.05,n),c.rotation.set(0,r,0),c.scale.set(i,1,i),c.visible=!0,c.userData.fade=0,{mesh:c,set(e,t,n,r){l.uProg.value=e,t!==void 0&&(c.position.set(t,ne(t,n)+.05,n),c.rotation.y=r)},release(e=.25){c.userData.fade=e,c.userData.fadeT=e}}}let ce=[];for(let e=0;e<3;e++){let e={uColor:{value:ve.clone()},uR:{value:1},uW:{value:.5},uScale:{value:1},uAlpha:{value:1}},t=new oe(ie,x(e,le,de));t.visible=!1,t.frustumCulled=!1,t.renderOrder=3,t.userData={u:e,t:0,dur:1,r0:0,r1:1,w:.5},_.add(t),ce.push(t)}function b(e,t,{r0:n=.5,r1:r=8,dur:i=.6,w:a=.6,color:o=ve}={}){let s=ce.find(e=>!e.visible)||ce[0];Object.assign(s.userData,{t:0,dur:i,r0:n,r1:r,w:a}),s.userData.u.uColor.value.copy(o),s.position.set(e,ne(e,t)+.08,t),s.visible=!0}let ye=new ee(1,1,1,72,1,!0).translate(0,.5,0),w={uColor:{value:new f(1,.45,.14)},uAlpha:{value:1},uTime:y},T=new oe(ye,x(w,le,fe));T.visible=!1,T.frustumCulled=!1,T.renderOrder=4,_.add(T);let E=new p(1,1).rotateX(-Math.PI/2).translate(0,0,.5),be={uColor:{value:ve.clone()},uProg:{value:0},uTime:y,uAlpha:{value:1}},D=x(be,me,pe),O=new c(E,D,16);O.count=0,O.visible=!1,O.frustumCulled=!1,O.renderOrder=2,_.add(O);let k=new a;k.moveTo(0,-.55),k.quadraticCurveTo(.2,-.1,.05,.9),k.lineTo(0,1),k.lineTo(-.05,.9),k.quadraticCurveTo(-.2,-.1,0,-.55);let xe=new n(k,{depth:.05,bevelEnabled:!0,bevelThickness:.03,bevelSize:.03,bevelSegments:1,curveSegments:4});xe.translate(0,0,-.025).rotateX(Math.PI/2).scale(1.4,1.4,1.4);let Se=new h({color:0xe8b85a,metalness:1,roughness:.25,emissive:0xffa040,emissiveIntensity:1.6}),A=new c(xe,Se,16);A.count=0,A.frustumCulled=!1,A.visible=!1,_.add(A);let j=new g;{let e=.45,t=[],n=[],r=[],i=(e,i)=>{let a=t.length/3;t.push(-e,-i,.6,e,i,.6,e,i,-4.2,-e,-i,-4.2),n.push(0,1,1,1,1,0,0,0),r.push(a,a+1,a+2,a,a+2,a+3)};i(e,0),i(0,e),j.setAttribute(`position`,new v(t,3)),j.setAttribute(`uv`,new v(n,2)),j.setIndex(r)}let M=new c(j,x({uColor:{value:ve.clone()}},me,he),16);M.count=0,M.frustumCulled=!1,M.visible=!1,M.renderOrder=5,_.add(M);let N=[],P=s===`low`?260:s===`med`?420:700,F=new Float32Array(P*3),I=new Float32Array(P),Ce=new Float32Array(P),L=new Float32Array(P*3),R=new Float32Array(P),z=new g;z.setAttribute(`position`,new m(F,3).setUsage(u)),z.setAttribute(`aLife`,new m(I,1).setUsage(u)),z.setAttribute(`aSize`,new m(Ce,1));let B={uScale:{value:300}},V=new l(z,x(B,ge,_e));V.frustumCulled=!1,V.renderOrder=6,_.add(V);let H=0,U=0,W=0x9e3779b9,G=()=>{W=W+0x6d2b79f5>>>0;let e=W;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296};function we(e,t,{speed:n=4,up:r=3,spread:i=.6,life:a=1.6,size:o=.35,ring:c=0}={}){let l=Math.max(1,Math.round(t*(s===`low`?.4:s===`med`?.65:1)));for(let t=0;t<l;t++){let t=H;H=(H+1)%P;let s=G()*Math.PI*2,l=c||G()*i;F[t*3]=e.x+Math.cos(s)*l,F[t*3+1]=e.y+(G()-.5)*i,F[t*3+2]=e.z+Math.sin(s)*l;let u=n*(.4+G()*.8);L[t*3]=Math.cos(s)*u,L[t*3+1]=r*(.5+G()),L[t*3+2]=Math.sin(s)*u,I[t]=1,R[t]=1/(a*(.6+G()*.8)),Ce[t]=o*(.5+G())}z.attributes.aSize.needsUpdate=!0}function K(e,t,n,r){let i={uColor:{value:r.clone()},uInt:{value:1},uTime:y,uRc:{value:t/(e/2)},uRays:{value:n}},a=new oe(new p(e,e),x(i,le,S));return a.frustumCulled=!1,a.renderOrder=1,a.userData.u=i,a}let Te=K(7.5,1.13,16,new f(1,.62,.2)),Ee=K(3.2,.53,8,new f(1,.2,.06)),q={uColor:{value:new f(1,.55,.2)},uAlpha:{value:0},uTime:y},J=new oe(new ee(1,1,1,24,1,!0).translate(0,.5,0),x(q,le,C));J.visible=!1,J.frustumCulled=!1,J.renderOrder=4,_.add(J);let Y=new re,X=new i,De=new i,Z=new r(0,0,0,`YXZ`),Oe=new d(1,1,1),ke=new d,Ae=new d,Q=new d(0,0,1);function je(e,t,{speed:n=17,dmg:r=12,targetY:i=1,delay:a=0}){N.length>=16&&N.shift(),N.push({p:e.clone(),d:t.clone().setY(0).normalize(),speed:n,dmg:r,y0:e.y,ty:i,s:0,hit:!1,delay:a,spin:G()*6})}function Me(t,n){y.value=n;for(let e of ae){if(!e.visible)continue;let n=e.userData;n.fade>0&&(n.fade-=t,n.u.uAlpha.value=Math.max(0,n.fade/n.fadeT),n.fade<=0&&(e.visible=!1))}for(let e of ce){if(!e.visible)continue;let n=e.userData;n.t+=t;let r=Math.min(1,n.t/n.dur),i=1-(1-r)**2.2,a=n.r0+(n.r1-n.r0)*i,o=a+n.w*3;e.scale.set(o,1,o),n.u.uR.value=a,n.u.uW.value=n.w*(1+r),n.u.uScale.value=o,n.u.uAlpha.value=1.4*(1-r),r>=1&&(e.visible=!1)}let r=0;for(let e=N.length-1;e>=0;e--){let n=N[e];if(n.delay>0){n.delay-=t;continue}let r=n.speed*t;n.s+=r,n.p.addScaledVector(n.d,r);let i=Math.min(1,n.s/9);n.p.y=n.y0+(n.ty-n.y0)*(1-(1-i)**2),n.s>36||n.dead?N.splice(e,1):G()<.5&&we(n.p,1,{speed:.6,up:.6,spread:.2,life:.6,size:.25})}for(let e of N)e.delay>0||(e.spin+=t*9,Z.set(-0,Math.atan2(e.d.x,e.d.z),0),X.setFromEuler(Z),X.multiply(De.setFromAxisAngle(Q,e.spin)),Y.compose(e.p,X,Oe),A.setMatrixAt(r,Y),M.setMatrixAt(r,Y),r++);A.count=M.count=r,A.visible=M.visible=r>0,r&&(A.instanceMatrix.needsUpdate=!0,M.instanceMatrix.needsUpdate=!0),U=0;for(let e=0;e<P;e++){if(I[e]<=0)continue;if(I[e]-=t*R[e],I[e]<=0){I[e]=0;continue}U++;let r=e*3;L[r]*=1-t*1.4,L[r+2]*=1-t*1.4,L[r+1]+=t*(1.2-L[r+1]*.8),L[r]+=Math.sin(n*1.7+e)*t*.8,F[r]+=L[r]*t,F[r+1]+=L[r+1]*t,F[r+2]+=L[r+2]*t}V.visible=U>0,U&&(z.attributes.position.needsUpdate=!0,z.attributes.aLife.needsUpdate=!0),B.uScale.value=(e.renderer?.domElement?.height||720)*.5}function Ne(e,t,n=1){O.count=e.length,O.visible=e.length>0,e.forEach((e,t)=>{Z.set(0,e.yaw,0),X.setFromEuler(Z),ke.set(e.x,ne(e.x,e.z)+.06,e.z),Y.compose(ke,X,Ae.set(e.width,1,e.len)),O.setMatrixAt(t,Y)}),O.instanceMatrix.needsUpdate=!0,be.uProg.value=t,be.uAlpha.value=n}function Pe(e,t,n,r,i){T.visible=i>.001,T.position.set(e,ne(e,t)-.05,t),T.scale.set(n,r,n),w.uAlpha.value=i}function Fe(e,t,n=1.3){J.visible=t>.001,J.position.copy(e),J.scale.set(n,90,n),q.uAlpha.value=t}function Ie(){ae.forEach(e=>e.visible=!1),ce.forEach(e=>e.visible=!1),N.length=0,A.count=M.count=0,A.visible=M.visible=!1,O.count=0,O.visible=!1,T.visible=!1,J.visible=!1,I.fill(0),V.visible=!1}function $(){let e=0;return _.traverseVisible(t=>{(t.isMesh||t.isPoints)&&e++}),e}return{group:_,decal:se,shock:b,emit:we,launch:je,projs:N,setLanes:Ne,setWall:Pe,setBeam:Fe,haloGlow:Te,chestGlow:Ee,update:Me,clear:Ie,drawCalls:$,time:y}}var w=`
  float bossHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float bossNoise(vec3 x){
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bossHash(i + vec3(0,0,0)), bossHash(i + vec3(1,0,0)), f.x),
                   mix(bossHash(i + vec3(0,1,0)), bossHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(bossHash(i + vec3(0,0,1)), bossHash(i + vec3(1,0,1)), f.x),
                   mix(bossHash(i + vec3(0,1,1)), bossHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;function T(){return{uBossTime:{value:0},uDissolve:{value:0},uHit:{value:0},uGlow:{value:0},uShimmer:{value:.6}}}function E(e){e.updateMatrixWorld(!0);let t=new re().copy(e.matrixWorld).invert(),n=new d,r=new re;e.traverse(e=>{if(!e.isMesh||e.geometry.getAttribute(`bossRest`))return;e.isSkinnedMesh&&e.skeleton.update(),r.multiplyMatrices(t,e.matrixWorld);let i=e.geometry.getAttribute(`position`).count,a=new Float32Array(i*3);for(let t=0;t<i;t++)e.getVertexPosition(t,n).applyMatrix4(r),a[t*3]=n.x,a[t*3+1]=n.y,a[t*3+2]=n.z;e.geometry.setAttribute(`bossRest`,new m(a,3))})}function be(e,t,n){E(e);let r=new Map;e.traverse(e=>{e.isMesh&&(Array.isArray(e.material)?e.material:[e.material]).forEach(e=>r.set(e.uuid,e))});for(let e of r.values()){let r=/Feather/.test(e.name),i=/Gold|Feather/.test(e.name)?`gold`:/Glow/.test(e.name)?`glow`:`base`;if(n&&(e.envMap=n,e.envMapIntensity=r?1:i===`gold`?1.1:i===`glow`?.3:(/Armor/.test(e.name),.9)),!/^Magpie_(Spirit|Husk)$/.test(e.name)){if(e.name===`Magpie_Void`&&(e.envMapIntensity=0),e.name===`Magpie_Gold`&&(e.emissive.setRGB(.28,.11,.019),e.emissiveIntensity=.6),i===`glow`){e.userData.baseEmissive=e.emissiveIntensity;for(let t of[e.map,e.emissiveMap])t&&(t.minFilter=y,t.magFilter=y,t.generateMipmaps=!1,t.needsUpdate=!0)}e.onBeforeCompile=e=>{Object.assign(e.uniforms,t),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
attribute vec3 bossRest;
varying vec3 vBossP;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vBossP = bossRest;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
          varying vec3 vBossP;
          uniform float uBossTime, uDissolve, uHit, uGlow, uShimmer;
          ${w}`).replace(`#include <clipping_planes_fragment>`,`#include <clipping_planes_fragment>
          float bossH = clamp(vBossP.y / 10.5, 0.0, 1.0);
          float bossN = bossNoise(vBossP * 1.6) * 0.65 + bossNoise(vBossP * 5.0) * 0.2;
          float bossD = 0.06 + bossN * 0.6 + (1.0 - bossH) * 0.5 - uDissolve * 1.35;
          if (uDissolve > 0.0 && bossD < 0.0) discard;`).replace(`#include <emissivemap_fragment>`,`#include <emissivemap_fragment>
          ${i===`gold`?`
            float bossSw = pow(max(0.0, sin(dot(vBossP, vec3(0.33, 0.21, 0.07)) * 2.3 - uBossTime * 1.8)), 16.0);
            bossSw += pow(max(0.0, sin(dot(vBossP, vec3(-0.27, 0.3, 0.0)) * 1.7 - uBossTime * 1.1 + 1.7)), 22.0) * 0.6;
            // a travelling glint, not a flat glow: the metal's look comes from the env/backlight specular
            totalEmissiveRadiance += diffuseColor.rgb * bossSw * uShimmer * ${r?`0.06`:`0.14`};`:``}
          ${i===`glow`?`float bossVoid = 1.0 - step(0.004, dot(totalEmissiveRadiance, vec3(1.0)));
          // attack tells only pump the red chest rim; the halo corona line stays thin so bloom never floods the void
          float bossRed = step(totalEmissiveRadiance.g * 3.0, totalEmissiveRadiance.r);
          totalEmissiveRadiance *= 1.0 + uGlow * 2.2 * bossRed;`:``}
          // Keep the black feathers and red sash legible through the hit cue.
          totalEmissiveRadiance += vec3(1.0, 0.5, 0.2) * uHit * (0.032 + diffuseColor.rgb * 0.40);
          if (uDissolve > 0.0) totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * 9.0 * (1.0 - smoothstep(0.0, 0.07, bossD));`),i===`glow`&&(e.fragmentShader=e.fragmentShader.replace(`#include <opaque_fragment>`,`#include <opaque_fragment>
          gl_FragColor.rgb *= 1.0 - bossVoid;`))},e.customProgramCacheKey=()=>`boss-`+i+(r?`-f`:``),e.needsUpdate=!0}}return[...r.values()]}var D=new WeakMap;function O(e){if(!e)return null;if(D.has(e))return D.get(e);let t=new o,n=new s({side:1,depthWrite:!1,vertexShader:`varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 sky = mix(vec3(0.22, 0.24, 0.33), vec3(0.16, 0.15, 0.17), smoothstep(0.0, 0.85, y));
        vec3 hor = vec3(1.0, 0.6, 0.28) * 1.5 * exp(-abs(y - 0.04) * 9.0);
        vec3 gnd = vec3(0.13, 0.1, 0.08);
        vec3 c = (y > 0.0 ? sky : gnd) + hor * (y > 0.0 ? 1.0 : 0.45);
        c += vec3(1.0, 0.8, 0.5) * pow(max(dot(d, normalize(vec3(0.0, 1.0, 0.25))), 0.0), 3.0) * 0.9;
        c += vec3(1.0, 0.82, 0.55) * pow(max(dot(d, normalize(vec3(0.6, 0.55, 0.75))), 0.0), 18.0) * 3.2;
        c += vec3(1.0, 0.82, 0.55) * pow(max(dot(d, normalize(vec3(-0.6, 0.55, 0.75))), 0.0), 18.0) * 3.2;
        c += vec3(0.6, 0.68, 0.95) * pow(max(dot(d, normalize(vec3(-0.7, 0.4, -0.6))), 0.0), 10.0) * 1.6;
        c += vec3(1.0, 0.7, 0.45) * pow(max(dot(d, normalize(vec3(0.7, 0.4, -0.6))), 0.0), 10.0) * 1.6;
        // eclipse corona behind the boss: a bright, near-white rim source for strong grazing gold specular
        c += vec3(1.0, 0.86, 0.62) * pow(max(dot(d, normalize(vec3(0.0, 0.45, -1.0))), 0.0), 24.0) * 2.6;
        gl_FragColor = vec4(c, 1.0);
      }`});t.add(new oe(new ce(10,32,16),n));let r=new ie(e),i=r.fromScene(t,0,.1,50).texture;return r.dispose(),n.dispose(),D.set(e,i),i}var k={Descend:{dur:2.5,hit:1.2},Slam:{dur:1.6,hit:.767,active:.15,dmg:30,radius:3.7,reach:3.4},Sweep:{dur:1.4,hit:.55,active:.27,dmg:22,radius:7.8,inner:1.6,half:_.degToRad(82)},WingVolley:{dur:1.6,hit:.7,dmg:12},Nova:{dur:2.4,hit:1.2,dmg:25,speed:11,width:1.3},Stagger:{dur:1},Death:{dur:3}},xe=1600,Se=new f(1,.5,.12),A=new f(1,.18,.06),j=new d,M=new d;function N(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var P=e=>Math.atan2(Math.sin(e),Math.cos(e));async function F(n,{world:r,player:a,events:o}={}){let s=o||n.events||{emit(){},on(){},off(){}},c=r?.arena||{center:new d(0,0,0),radius:24},l=typeof r?.heightAt==`function`?(e,t)=>r.heightAt(e,t):()=>c.center.y||0,u=n.params?.get?.(`bossUrl`)||`/rogueknight/woochi/assets/magpie.glb`,ee=await new e().setMeshoptDecoder(t).loadAsync(u),p=N(0xec11b5e),m=ee.scene,h=!!m.getObjectByName(`MagpieGuardian`),g=new te;g.name=`GuardianOfEclipse`,g.add(m);let v=T(),y=O(n.renderer),ie=[];m.traverse(e=>{e.isMesh&&(e.frustumCulled=!1,e.castShadow=!0,e.receiveShadow=!0,ie.push(e))});let oe=ie.filter(e=>/^Magpie_(Spirit|Husk)$/.test(e.material.name)),ce=be(m,v,y),b=new d,x=ce.find(e=>/Glow/.test(e.name)),le=e=>m.getObjectByName(e),ue=le(`halo`),de=new d,fe=new d,pe=new i,me=new i,he=new i;m.updateMatrixWorld(!0);let S=(e,t,n,r)=>{let i=le(e);return i?{b:i,local:i.worldToLocal(new d(t,n,r))}:null},C=(e,t)=>t.copy(e.local).applyMatrix4(e.b.matrixWorld),ge=(h?[[`hips`,0,2.25,.08,1.23],[`chest`,0,5.28,.1,.78],[`head`,0,7.08,.31,.61],[`hips`,0,3.63,0,.8],[`shin_L`,.62,1.07,.18,.88],[`shin_R`,-.62,1.07,.18,.88],[`foot_L`,.37,.4,1.29,.57],[`foot_R`,-.37,.4,1.36,.57],[`hand_L`,.78,6.28,.61,.42],[`hand_R`,-.19,4.32,.59,.42],[`forearm_L`,1.12,5.47,.45,.47],[`forearm_R`,-.77,4.71,.25,.47]]:[[`hips`,0,3.4,0,1.45],[`chest`,0,5.4,.15,1.8],[`head`,0,7.75,.75,1],[`thigh_L`,1.05,2.65,0,.85],[`thigh_R`,-1.05,2.65,0,.85],[`shin_L`,1.27,1.25,0,.7],[`shin_R`,-1.27,1.25,0,.7],[`foot_L`,1.35,.35,.5,.6],[`foot_R`,-1.35,.35,.5,.6],[`hand_L`,2.87,3.2,.12,.75],[`hand_R`,-2.87,3.2,.12,.75],[`forearm_L`,2.78,4.1,.08,.72],[`forearm_R`,-2.78,4.1,.08,.72]]).map(([e,t,n,r,i])=>({a:S(e,t,n,r),r:i,out:{center:new d,r:i}})).filter(e=>e.a),_e=h?[0,5.2,.46]:[0,5.2,2.1],ve=h?[0,6.62,-.79]:[0,9.95,-.6],w={a:S(`chest`,..._e),out:{center:new d,r:.65,weak:!0,mult:1.5}},E={wingL:S(`wing_L`,...h?[1.89,5.27,.36]:[8.45,8.4,-2.35]),wingR:S(`wing_R`,...h?[-1.89,5.27,.36]:[-8.45,8.4,-2.35]),handL:S(`hand_L`,...h?[.7,6.32,.66]:[2.87,2.95,.4]),handR:S(`hand_R`,...h?[-.16,4.31,.63]:[-2.87,2.95,.4]),halo:S(`halo`,...ve),chest:S(`chest`,..._e)},D=ye(n,{heightAt:l}),F=(e,t,n,r,i)=>{let a=le(t);if(!a)return;let o=new re().makeTranslation(n,r,i);new re().copy(a.matrixWorld).invert().multiply(o).decompose(e.position,e.quaternion,e.scale),a.add(e)};F(D.haloGlow,`halo`,...ve),F(D.chestGlow,`chest`,..._e),h&&(D.chestGlow.scale.multiplyScalar(.38),D.haloGlow.scale.multiplyScalar(.86));let I=new ae(m),Ce={};for(let e of ee.animations)Ce[e.name]=I.clipAction(e);let L=null;function R(e,{fade:t=.2,loop:n=!1,ts:r=1}={}){let i=Ce[e];if(i){if(L===i&&n)i.timeScale=r;else{i.reset(),i.setLoop(n?ne:se,1/0),i.clampWhenFinished=!n,i.timeScale=r,i.setEffectiveWeight(1),i.play(),L&&L!==i&&t>0?L.crossFadeTo(i,t,!1):L&&L!==i&&L.stop();for(let t of oe)t.visible=e===`Death`;L=i}}}let z={root:g,hp:xe,maxHp:xe,phase:1,alive:!0,state:`dormant`,radius:h?1.46:2.7,magpie:h,mixer:I,actions:Ce,debug:{forceAttack:null,hold:!1,lastDamage:0}},B=0,V=0,H=0,U=0,W=1,G=0,we=0,K=[],Te=0,Ee=0,q=null,J=[],Y=null,X=0,De=0,Z=0,Oe=0,ke=0,Ae=!1,Q=null,je=()=>j.set(Math.sin(H),0,Math.cos(H)),Me=()=>a?.position||null,Ne=e=>s.emit(`cam:shake`,{amount:e});function Pe(){g.position.y=l(g.position.x,g.position.z),g.rotation.set(0,H,0)}function Fe(){let e=Me();e&&(H=Math.atan2(e.x-g.position.x,e.z-g.position.z))}function Ie(e,t){let n=Me();if(!n)return 0;let r=P(Math.atan2(n.x-g.position.x,n.z-g.position.z)-H);return H+=_.clamp(r,-e*t,e*t),r}function $(e){z.state=e,V=0}function Le(e){return e.hit=!1,J.push(e),e}let Re={Slam:{begin(e){e.d=D.decal({shape:0,x:g.position.x,z:g.position.z,radius:k.Slam.radius,color:Se})},tick(e,t){let n=k.Slam;V<.38&&Ie(z.phase===2?2.6:1.9,t);let r=je();e.cx=g.position.x+r.x*n.reach,e.cz=g.position.z+r.z*n.reach,e.fired||e.d.set(Math.min(1,V/n.hit),e.cx,e.cz,H)},hit(e){let t=k.Slam;Le({kind:`circle`,x:e.cx,z:e.cz,r:t.radius,dmg:t.dmg,t1:B+t.active/e.ts}),e.d.release(.25),D.shock(e.cx,e.cz,{r0:.6,r1:7.5,dur:.55,w:.55}),D.shock(e.cx,e.cz,{r0:.3,r1:4.2,dur:.35,w:.35,color:new f(1,.9,.7)}),C(E.handL,M),D.emit(M,40,{speed:7,up:4,spread:.6,life:1.4,size:.4}),C(E.handR,M),D.emit(M,40,{speed:7,up:4,spread:.6,life:1.4,size:.4}),Ne(.9),s.emit(`hitstop`,{seconds:.05})},end(e){if(z.phase===2&&p()<.6&&Ve()<9)return`Sweep`}},Sweep:{begin(e){e.d=D.decal({shape:1,x:g.position.x,z:g.position.z,yaw:H,radius:k.Sweep.radius,arc:k.Sweep.half,inner:k.Sweep.inner/k.Sweep.radius,color:Se})},tick(e,t){let n=k.Sweep;V<.3&&Ie(z.phase===2?2.6:2,t),e.fired||e.d.set(Math.min(1,V/n.hit),g.position.x,g.position.z,H),e.fired&&V<n.hit+n.active&&(C(E.handR,M),D.emit(M,2,{speed:1.5,up:1,spread:.5,life:.7,size:.35})),e.fired&&!e.shook&&V>n.hit+.12&&(e.shook=!0,Ne(.45))},hit(e){let t=k.Sweep;Le({kind:`arc`,x:g.position.x,z:g.position.z,r0:t.inner,r1:t.radius,yaw:H,half:t.half,dmg:t.dmg,t1:B+t.active/e.ts}),e.d.release(.3)}},WingVolley:{begin(e){let t=z.phase===2?9:7,n=z.phase===2?6.5:5;Fe(),g.rotation.y=H,g.updateMatrixWorld(!0);let r=Me(),i=je().clone(),a=r?r.x:g.position.x+i.x*12,o=r?r.z:g.position.z+i.z*12,s=i.z,c=-i.x;e.shots=[],e.lanes=[];for(let r=0;r<t;r++){let i=r/(t-1)*2-1,l=i>.01?E.wingL:i<-.01?E.wingR:p()<.5?E.wingL:E.wingR;C(l,M);let u=a-s*i*n,d=o-c*i*n,f=u-M.x,ee=d-M.z,m=Math.hypot(f,ee)||1,h=M.x+f/m*(m+14),g=M.z+ee/m*(m+14);e.lanes.push({x:M.x,z:M.z,yaw:Math.atan2(f,ee),len:m+14,width:1.1}),e.shots.push({side:l,tx:h,tz:g,delay:Math.abs(i)*.12})}D.setLanes(e.lanes,0,1)},tick(e){let t=k.WingVolley;e.fired?D.setLanes(e.lanes,1,Math.max(0,1-(V-t.hit)/.35)):D.setLanes(e.lanes,Math.min(1,V/t.hit),1)},hit(e){for(let t of e.shots){C(t.side,M);let e=new d(t.tx-M.x,0,t.tz-M.z).normalize();D.launch(M,e,{speed:z.phase===2?19:16.5,dmg:k.WingVolley.dmg,delay:t.delay}),D.emit(M,6,{speed:3,up:1,spread:.6,life:.8,size:.4})}Ne(.35)},end(){D.setLanes([],0,0)}},Nova:{begin(e){e.d=D.decal({shape:2,x:g.position.x,z:g.position.z,radius:12,color:A})},tick(e){let t=k.Nova;e.fired||(e.d.set(Math.min(1,V/t.hit)),C(E.chest,M),p()<.6&&D.emit(M,1,{speed:-6,up:.4,spread:.2,ring:5,life:.75,size:.45}))},hit(e){let t=k.Nova;e.d.release(.2),ze(t.speed,t.dmg,A),D.shock(g.position.x,g.position.z,{r0:1,r1:6,dur:.4,w:.8,color:new f(1,.5,.2)}),C(E.chest,M),D.emit(M,70,{speed:10,up:2,spread:.8,life:1.3,size:.45}),Ne(1)}}};function ze(e,t,n){Q={x:g.position.x,z:g.position.z,t0:B,speed:e,max:c.radius+6,dmg:t,hit:!1,width:k.Nova.width,color:n}}function Be(){return Q?1.5+(B-Q.t0)*Q.speed:0}function Ve(){let e=Me();return e?Math.hypot(e.x-g.position.x,e.z-g.position.z):99}function He(e){let t=Re[e];q={name:e,spec:t,fired:!1,ts:z.phase===2?1.15:1},$(`attack`),R(e,{fade:.18,ts:q.ts}),t.begin(q),s.emit(`boss:windup`,{name:e}),K.push(e),K.length>3&&K.shift(),we=e===`Nova`?0:we+1}function Ue(){if(z.debug.forceAttack&&Re[z.debug.forceAttack])return z.debug.forceAttack;let e=Me();if(!e)return null;let t=Ve(),n=Math.atan2(e.x-g.position.x,e.z-g.position.z),r=Math.abs(P(n-H));if(z.phase===2&&we>=3&&t<18)return`Nova`;if(t<7.4&&r<.7){let e=e=>K.length>=2&&K[K.length-1]===e&&K[K.length-2]===e,t=p()<.55?`Slam`:`Sweep`;return e(t)&&(t=t===`Slam`?`Sweep`:`Slam`),t}return t>10.5||G>3.2?`WingVolley`:null}function We(){z.phase=2,s.emit(`boss:phase`,{phase:2}),q?.d&&q.d.release(.15),D.setLanes([],0,0),J=[],q={d:D.decal({shape:2,x:g.position.x,z:g.position.z,radius:14,color:Se}),fired:!1},$(`phase`),R(`Nova`,{fade:.15,ts:1}),v.uShimmer.value=1}function Ge(){q?.d&&q.d.release(.15),q?.spec===Re.WingVolley&&!q.fired&&D.setLanes([],0,0),J=[],q=null,Te=0,Ee=5,$(`stagger`),s.emit(`boss:stagger`),R(`Stagger`,{fade:.1}),Ne(.3)}function Ke(){z.alive=!1,z.hp=0,q?.d&&q.d.release(.15),D.setLanes([],0,0),J=[],q=null,Q=null,Ae=!1;for(let e of D.projs)e.hit=!0;D.setWall(0,0,1,1,0),$(`dead`),R(`Death`,{fade:.15})}function qe(){I.stopAllAction(),L=null,h&&(ue.scale.setScalar(1),D.haloGlow.visible=!0),D.clear(),J=[],q=null,Q=null,Y=null,Object.assign(z,{hp:z.maxHp,phase:1,alive:!0}),v.uDissolve.value=0,v.uShimmer.value=.6,v.uGlow.value=0,v.uHit.value=0,ie.forEach(e=>e.castShadow=!0),B=0,U=0,W=1,G=0,we=0,Te=0,Ee=0,Z=0,Oe=0,De=0,K=[],Ae=!1,g.position.set(c.center.x,0,c.center.z),H=0,Pe(),g.visible=!1,$(`dormant`),R(`Idle`,{fade:0,loop:!0}),I.update(0)}return z.debug.startAttack=e=>{Re[e]&&z.alive&&He(e)},z.debug.appear=()=>{g.visible=!0,g.position.set(c.center.x,0,c.center.z),Fe(),Pe(),$(`idle`),R(`Idle`,{fade:0,loop:!0}),I.update(0)},z.debug.setPhase=e=>{z.phase=e,v.uShimmer.value=e===2?1:.6,e===2&&z.hp>z.maxHp*.5&&(z.hp=z.maxHp*.45)},z.debug.kill=()=>{z.alive&&Ke()},z.debug.playClip=(e,t=!0)=>{$(`clip`),R(e,{fade:0,loop:t})},z.debug.drawCalls=()=>{let e=0;return g.traverseVisible(t=>{(t.isMesh||t.isPoints)&&(e+=Array.isArray(t.material)?t.material.length:1)}),e+D.drawCalls()},z.debug.vfx=D,z.debug.U=v,z.debug.setYaw=e=>{H=e,Pe()},z.update=function(e){if(!e)return;B+=e,V+=e*(q?.ts||1),X=Math.max(0,X-e*5),Ee=Math.max(0,Ee-e),v.uBossTime.value=n.time??B;let t=z.state,r=0;if(t===`dormant`){D.update(e,B);return}if(t===`descend`){let e=k.Descend;q.fired||(q.d.set(Math.min(1,V/e.hit)),V>=e.hit&&(q.fired=!0,q.d.release(.3),s.emit(`boss:impact`,{name:`Descend`}),Le({kind:`circle`,x:g.position.x,z:g.position.z,r:4.6,dmg:20,t1:B+.12}),D.shock(g.position.x,g.position.z,{r0:1,r1:11,dur:.8,w:.8}),D.shock(g.position.x,g.position.z,{r0:.5,r1:6,dur:.45,w:.5,color:new f(1,.9,.7)}),M.copy(g.position),M.y+=.4,D.emit(M,120,{speed:11,up:3,spread:2.5,life:1.6,size:.5}),Ne(1.3))),r=V<e.hit?.6:.2,V>=e.dur&&(q=null,$(`idle`),R(`Idle`,{fade:.3,loop:!0}),W=1.2,Y&&=(Y(),null))}else if(t===`idle`){if(Me()&&!z.debug.hold){let t=Ie(z.phase===2?1.9:1.35,e),n=Ve()>6.2&&Math.abs(t)<.9?z.phase===2?3.4:2.5:0;U+=(n-U)*Math.min(1,e*3),G+=e}else U*=Math.max(0,1-e*4);let t=je();if(g.position.x+=t.x*U*e,g.position.z+=t.z*U*e,W-=e,W<=0){let e=Ue();e&&(G=0,U=0,He(e))}L===Ce.Idle&&(L.timeScale=1+U*.12)}else if(t===`attack`){let t=k[q.name];if(q.spec.tick(q,e),q.fired||(r=Math.min(1,V/t.hit)),!q.fired&&V>=t.hit&&(q.fired=!0,s.emit(`boss:impact`,{name:q.name}),q.spec.hit(q)),V>=t.dur){let e=q.spec.end?.(q);q=null,e?He(e):($(`idle`),R(`Idle`,{fade:.3,loop:!0}),W=z.phase===2?.75:1.35)}}else if(t===`stagger`)r=0,V>=k.Stagger.dur&&($(`idle`),R(`Idle`,{fade:.25,loop:!0}),W=.6);else if(t===`phase`){let e=k.Nova;Z=Math.min(1,V/e.hit)*2.5,q.fired||(q.d.set(Math.min(1,V/e.hit)),r=Math.min(1,V/e.hit),C(E.halo,M),p()<.7&&D.emit(M,1,{speed:-4,up:0,spread:.2,ring:3,life:.7,size:.5}),V>=e.hit&&(q.fired=!0,q.d.release(.25),s.emit(`boss:impact`,{name:`Nova`}),ze(9,15,Se),Oe=1.4,Z=4,C(E.halo,M),D.emit(M,90,{speed:9,up:3,spread:1,life:1.8,size:.55}),D.shock(g.position.x,g.position.z,{r0:1,r1:9,dur:.6,w:1}),Ne(1.4))),V>=e.dur&&(q=null,$(`idle`),R(`Idle`,{fade:.3,loop:!0}),W=.6,we=0)}else if(t===`dead`&&(V>.85&&V-e<=.85&&Ne(.8),V>1.75)){let t=Math.min(1,(V-1.75)/2.6);if(v.uDissolve.value===0&&ie.forEach(e=>e.castShadow=!1),v.uDissolve.value=Math.max(1e-4,t),ke-=e,ke<=0&&t<1){ke=h?.105:.03;let e=[E.chest,E.halo,E.wingL,E.wingR,E.handL,E.handR],t=e[Math.floor(p()*e.length)];C(t,M),h?D.emit(M,3,{speed:1.3,up:1.2,spread:1.5,life:.82,size:.12}):D.emit(M,10,{speed:2,up:3.5,spread:1.8,life:2.2,size:.45})}t>=1&&!Ae&&(Ae=!0,g.visible=!1,s.emit(`boss:died`,{boss:z}))}if(Q){let e=Be();if(D.setWall(Q.x,Q.z,e,2.4,Math.max(0,1-e/Q.max)*1.2+.15),Math.floor(B*30)%2==0){let t=p()*Math.PI*2;M.set(Q.x+Math.cos(t)*e,l(Q.x,Q.z)+.3,Q.z+Math.sin(t)*e),D.emit(M,2,{speed:1,up:2,spread:.3,life:.8,size:.4})}e>Q.max&&(Q=null,D.setWall(0,0,1,1,0))}j.set(g.position.x-c.center.x,0,g.position.z-c.center.z);let i=Math.max(2,c.radius-4.5);if(j.length()>i&&(j.setLength(i),g.position.x=c.center.x+j.x,g.position.z=c.center.z+j.z),Pe(),m.rotation.x=h?0:U*.025,y&&n.camera){n.camera.getWorldPosition(b),b.sub(g.position);let e=Math.atan2(b.x,b.z);for(let t of ce)t.envMapRotation&&(t.envMapRotation.y=-e)}De+=(r-De)*Math.min(1,e*6),v.uGlow.value=De,v.uHit.value=X,Z=Math.max(0,Z-e*(t===`phase`?0:1.2));let a=z.phase===2?1.35:.8,o=t!==`dead`,u=o?1:Math.max(0,1-Math.max(0,V-1.2)/2);D.haloGlow.userData.u.uInt.value=(a+Z+.08*Math.sin(B*3.1))*u;let d=q?.name===`Nova`&&!q.fired?(.5+.5*Math.sin(V*(8+V*12)))*(V/k.Nova.hit)*3:0;D.chestGlow.userData.u.uInt.value=(.55+De*1.2+d+(z.phase===2?.3:0))*u,x&&(x.emissiveIntensity=(x.userData.baseEmissive??6)*(1+d*.3)*(o?1:u)),Oe=Math.max(0,Oe-e*.6),Oe>0?(C(E.halo,M),D.setBeam(M,Math.min(1,Oe))):D.setBeam(M,0),z.phase===2&&o&&(ke-=e,ke<=0&&(ke=.09,C(E.halo,M),D.emit(M,1,{speed:.6,up:1.2,spread:1.6,life:1.8,size:.4})));let ee=h&&t===`dead`?Math.min(e,Math.max(0,V-1.5)):0;if(I.update(e-ee*(1-1.5/2.85)),h&&t===`dead`){let e=_.smoothstep(V,.36,1.68);ue.scale.setScalar(1-.99999*e),D.haloGlow.visible=e<.92}if(g.updateMatrixWorld(!0),!h&&ue&&n.camera){n.camera.getWorldPosition(de),g.worldToLocal(de);let e=_.clamp(Math.atan2(de.x,de.z)*.6,-.8,.8);ue.parent.getWorldQuaternion(pe).invert(),g.getWorldQuaternion(me),fe.set(0,1,0).applyQuaternion(me).applyQuaternion(pe),ue.quaternion.premultiply(he.setFromAxisAngle(fe,e)),ue.updateMatrixWorld(!0)}D.update(e,B);for(let e=J.length-1;e>=0;e--)B>J[e].t1&&J.splice(e,1)},z.spawn=function(){return z.hp=z.maxHp,z.alive=!0,z.phase=1,g.visible=!0,g.position.set(c.center.x,0,c.center.z),Fe(),Pe(),$(`descend`),R(`Descend`,{fade:0}),I.update(0),q={d:D.decal({shape:0,x:g.position.x,z:g.position.z,radius:4.6,color:Se}),fired:!1},s.emit(`boss:spawned`,{boss:z}),new Promise(e=>{Y=e})},z.takeDamage=function(e,t){let n=z.state;if(!z.alive||n===`dormant`||n===`descend`||n===`phase`||n===`dead`||!(e>0))return!1;let r=1;t&&w.a&&(C(w.a,M),M.distanceTo(t)<1.9&&(r=1.5));let i=e*r;z.hp=Math.max(0,z.hp-i),X=1;let a=t||(C(E.chest,M),M);return D.emit(a,r>1?22:10,{speed:4,up:2,spread:.3,life:.7,size:.35}),Te+=i,z.hp<=0?Ke():z.phase===1&&z.hp<=z.maxHp*.5?We():Te>=z.maxHp*.12&&n!==`stagger`&&Ee<=0&&!(n===`attack`&&q?.fired&&V<k[q.name].hit+.3)&&Ge(),!0},z.hurtSpheres=function(){if(z.state===`dormant`||z.state===`dead`||!g.visible)return[];let e=[];for(let t of ge)C(t.a,t.out.center),e.push(t.out);return w.a&&(C(w.a,w.out.center),e.push(w.out)),e},z.hazards=function(e,t=.5){if(!e)return 0;let n=0,r=e.x,i=e.z,a=t;for(let e of J){if(e.hit||B>e.t1)continue;let t=r-e.x,o=i-e.z,s=Math.hypot(t,o),c=!1;e.kind===`circle`?c=s<e.r+a:e.kind===`arc`&&s>e.r0-a&&s<e.r1+a&&(c=Math.abs(P(Math.atan2(t,o)-e.yaw))<e.half+Math.asin(Math.min(1,a/Math.max(s,.01)))),c&&(e.hit=!0,n+=e.dmg)}if(Q&&!Q.hit){let e=Math.hypot(r-Q.x,i-Q.z);Math.abs(e-Be())<Q.width/2+a&&(Q.hit=!0,n+=Q.dmg)}for(let t of D.projs){if(t.hit||t.delay>0)continue;let o=e.y+.9-t.p.y;Math.hypot(r-t.p.x,o*.7,i-t.p.z)<.7+a&&(t.hit=!0,t.dead=!0,n+=t.dmg,D.emit(t.p,14,{speed:4,up:2,spread:.3,life:.6,size:.35}))}return z.debug.lastDamage=n,n},z.reset=qe,n.scene.add(g),qe(),z}export{k as BOSS_TIMING,F as createBoss};