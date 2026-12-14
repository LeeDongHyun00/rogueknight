// Browser half of blender/boss_parity.mjs: loads a reference and a candidate boss.glb and compares them
// clip by clip, frame by frame. Pure measurement, no rendering to the screen.
//   bones:   world transform of every bone (model space) - position (m) and rotation (deg) deltas
//   skin:    every candidate vertex is paired with the nearest reference vertex at rest (<= 2 cm, normals agree); per frame
//            the difference of their skinned displacements is measured (a weight / bone-assignment error shows
//            up here even when the bones agree)
//   masks:   white-on-black orthographic silhouettes (front, side, top), XOR / union of the two models
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

async function load(url) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const root = gltf.scene;
  const meshes = []; const bones = {};
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); if (o.isBone) bones[o.name] = o; });
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  // rest pose = the bones' node transforms. (skeleton.pose() would rebuild it from the inverse bind matrices,
  // which carry the KHR_mesh_quantization dequantisation in a meshopt-compressed file.)
  const rest = Object.values(bones).map((b) => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  return { root, meshes, bones, mixer, clips, rest };
}

function pose(M, clip, t) {
  M.mixer.stopAllAction();
  if (clip) { const a = M.mixer.clipAction(M.clips[clip]); a.reset(); a.play(); M.mixer.setTime(t); }
  else M.rest.forEach(([b, p, q, sc]) => { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(sc); });
  M.root.updateMatrixWorld(true);
  M.meshes.forEach((m) => m.skeleton.update());   // getVertexPosition reads skeleton.boneMatrices
}

// skinned vertex positions (model space) of a vertex subset: [{mesh, idx}]
function skinned(M, verts) {
  const out = new Float32Array(verts.length * 3); const v = new THREE.Vector3();
  const inv = new THREE.Matrix4().copy(M.root.matrixWorld).invert();
  verts.forEach(([mi, i], k) => {
    const m = M.meshes[mi]; m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
    out[k * 3] = v.x; out[k * 3 + 1] = v.y; out[k * 3 + 2] = v.z;
  });
  return out;
}

function allVerts(M, stride = 1) {
  const list = [];
  M.meshes.forEach((m, mi) => { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += stride) list.push([mi, i]); });
  return list;
}

function domBone(M, [mi, i]) {
  const g = M.meshes[mi].geometry; const j = g.attributes.skinIndex, w = g.attributes.skinWeight;
  let best = 0, bw = -1;
  for (let c = 0; c < 4; c++) { const x = w.getComponent(i, c); if (x > bw) { bw = x; best = j.getComponent(i, c); } }
  return M.meshes[mi].skeleton.bones[best].name;
}

const _n = new THREE.Vector3();
function nrm(M, [mi, i]) { return _n.fromBufferAttribute(M.meshes[mi].geometry.attributes.normal, i).normalize().clone(); }

function pairVerts(ref, cand, maxDist) {
  pose(ref, null); pose(cand, null);
  const rv = allVerts(ref); const rp = skinned(ref, rv);
  const cell = maxDist; const grid = new Map();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let k = 0; k < rv.length; k++) {
    const kk = key(rp[k * 3], rp[k * 3 + 1], rp[k * 3 + 2]);
    (grid.get(kk) || grid.set(kk, []).get(kk)).push(k);
  }
  const cv = allVerts(cand, 2); const cp = skinned(cand, cv);
  const pairs = []; let unmatched = 0;
  for (let k = 0; k < cv.length; k++) {
    const x = cp[k * 3], y = cp[k * 3 + 1], z = cp[k * 3 + 2];
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell), gz = Math.floor(z / cell);
    let best = -1, bd = maxDist * maxDist;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = grid.get(`${gx + a},${gy + b},${gz + c}`); if (!L) continue;
      for (const r of L) {
        const dx = rp[r * 3] - x, dy = rp[r * 3 + 1] - y, dz = rp[r * 3 + 2] - z; const d = dx * dx + dy * dy + dz * dz;
        if (d < bd && nrm(ref, rv[r]).dot(nrm(cand, cv[k])) > 0.85) { bd = d; best = r; }   // same surface, not a neighbour part
      }
    }
    if (best < 0) { unmatched++; continue; }
    pairs.push([cv[k], rv[best]]);
  }
  return { pairs, unmatched, total: cv.length };
}

function makeMasker(size) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(size, size); renderer.setPixelRatio(1);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0);
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const R = 13; // half extent (m): wings span ~ 24 m, the halo tops out ~ 11 m
  const views = {
    front: [new THREE.Vector3(0, 6, 60), new THREE.Vector3(0, 6, 0)],
    side: [new THREE.Vector3(60, 6, 0), new THREE.Vector3(0, 6, 0)],
    top: [new THREE.Vector3(0, 60, 0.001), new THREE.Vector3(0, 0, 0)],
  };
  const buf = new Uint8Array(size * size * 4);
  const gl = renderer.getContext();
  function mask(M, view) {
    const cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 200);
    cam.position.copy(views[view][0]); cam.lookAt(views[view][1]);
    scene.add(M.root); renderer.render(scene, cam); scene.remove(M.root);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const m = new Uint8Array(size * size); for (let i = 0; i < m.length; i++) m[i] = buf[i * 4] > 127 ? 1 : 0;
    return m;
  }
  return { mask, views: Object.keys(views), canvas: renderer.domElement };
}

export async function run({ refUrl, candUrl, samples = 9, size = 320, maxPair = 0.02, saveMasks = [] }) {
  const ref = await load(refUrl), cand = await load(candUrl);
  const report = { clips: {}, missingBones: [], extraBones: [], missingClips: [] };
  report.missingBones = Object.keys(ref.bones).filter((b) => !cand.bones[b]);
  report.extraBones = Object.keys(cand.bones).filter((b) => !ref.bones[b]);
  report.missingClips = Object.keys(ref.clips).filter((c) => !cand.clips[c]);
  const P = pairVerts(ref, cand, maxPair);
  report.pairing = { candVertsSampled: P.total, paired: P.pairs.length, unmatched: P.unmatched };
  // rest-pose dominant-bone agreement of paired vertices
  const dis = {};
  for (const [c, r] of P.pairs) { const a = domBone(ref, r), b = domBone(cand, c); if (a !== b) { const k = `${a} -> ${b}`; dis[k] = (dis[k] || 0) + 1; } }
  report.restBoneDisagreement = Object.entries(dis).sort((a, b) => b[1] - a[1]).slice(0, 20);
  const cp = P.pairs.map((p) => p[0]), rpv = P.pairs.map((p) => p[1]);
  pose(ref, null); pose(cand, null);
  const r0 = skinned(ref, rpv), c0 = skinned(cand, cp);
  const masker = makeMasker(size);
  const shots = {};
  const restMask = {};
  for (const v of masker.views) {
    const a = masker.mask(ref, v), b = masker.mask(cand, v); let x = 0, u = 0;
    for (let i = 0; i < a.length; i++) { x += a[i] ^ b[i]; u += a[i] | b[i]; }
    restMask[v] = +(x / Math.max(u, 1)).toFixed(4);
  }
  report.restSilhouetteXor = restMask;
  const qm = new THREE.Quaternion(), qa = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), s = new THREE.Vector3();
  for (const name of Object.keys(ref.clips)) {
    if (!cand.clips[name]) continue;
    const dur = ref.clips[name].duration; const rows = [];
    for (let k = 0; k < samples; k++) {
      const t = Math.min(dur - 1e-3, (dur * k) / (samples - 1));
      pose(ref, name, t); pose(cand, name, t);
      // bones
      const ir = new THREE.Matrix4().copy(ref.root.matrixWorld).invert(), ic = new THREE.Matrix4().copy(cand.root.matrixWorld).invert();
      let bp = 0, br = 0, bpName = '', brName = '';
      for (const b of Object.keys(ref.bones)) {
        if (!cand.bones[b]) continue;
        new THREE.Matrix4().multiplyMatrices(ir, ref.bones[b].matrixWorld).decompose(pa, qm, s);
        new THREE.Matrix4().multiplyMatrices(ic, cand.bones[b].matrixWorld).decompose(pb, qa, s);
        const dp = pa.distanceTo(pb), dr = THREE.MathUtils.radToDeg(qm.angleTo(qa));
        if (dp > bp) { bp = dp; bpName = b; } if (dr > br) { br = dr; brName = b; }
      }
      // skin: displacement difference of paired vertices
      const rr = skinned(ref, rpv), cc = skinned(cand, cp);
      const d = new Float32Array(cp.length);
      for (let i = 0; i < cp.length; i++) {
        const dx = (cc[i * 3] - c0[i * 3]) - (rr[i * 3] - r0[i * 3]);
        const dy = (cc[i * 3 + 1] - c0[i * 3 + 1]) - (rr[i * 3 + 1] - r0[i * 3 + 1]);
        const dz = (cc[i * 3 + 2] - c0[i * 3 + 2]) - (rr[i * 3 + 2] - r0[i * 3 + 2]);
        d[i] = Math.hypot(dx, dy, dz);
      }
      const sorted = Float32Array.from(d).sort();
      const top = Array.from(d.keys()).sort((a, b) => d[b] - d[a]).slice(0, 12).map((i) => ({
        cm: +(d[i] * 100).toFixed(1), ref: domBone(ref, rpv[i]), cand: domBone(cand, cp[i]),
        at: [c0[i * 3], c0[i * 3 + 1], c0[i * 3 + 2]].map((x) => +x.toFixed(2)) }));
      let worst = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[worst]) worst = i;
      // silhouettes
      const sil = {};
      for (const v of masker.views) {
        const a = masker.mask(ref, v), b = masker.mask(cand, v); let x = 0, u = 0;
        for (let i = 0; i < a.length; i++) { x += a[i] ^ b[i]; u += a[i] | b[i]; }
        sil[v] = +(x / Math.max(u, 1)).toFixed(4);
        if (saveMasks.includes(`${name}@${k}`)) {
          const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const im = g.createImageData(size, size);
          for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) {
            const i = (size - 1 - y) * size + xx, o = (y * size + xx) * 4;
            im.data[o] = a[i] * 255; im.data[o + 1] = b[i] * 255; im.data[o + 2] = (a[i] & b[i]) * 255; im.data[o + 3] = 255;
          }
          g.putImageData(im, 0, 0); shots[`${name}@${k}_${v}`] = c.toDataURL('image/png');
        }
      }
      rows.push({
        t: +t.toFixed(3),
        boneMaxPosCm: +(bp * 100).toFixed(3), boneMaxPos: bpName, boneMaxRotDeg: +br.toFixed(3), boneMaxRot: brName,
        skinP95Cm: +(sorted[Math.floor(sorted.length * 0.95)] * 100).toFixed(2), skinP99Cm: +(sorted[Math.floor(sorted.length * 0.99)] * 100).toFixed(2), skinP999Cm: +(sorted[Math.floor(sorted.length * 0.999)] * 100).toFixed(2),
        skinMaxCm: +(d[worst] * 100).toFixed(2), skinMaxAt: domBone(ref, rpv[worst]), silXor: sil, top,
        skinOver10cm: Array.from(d).filter((x) => x > 0.1).length,
      });
    }
    report.clips[name] = rows;
  }
  return { report, shots };
}

export async function diag(url) {
  const M = await load(url); pose(M, null);
  const v = allVerts(M, 5000); const p = skinned(M, v);
  return { meshes: M.meshes.length, counts: M.meshes.map((m) => m.geometry.attributes.position.count), sample: Array.from(p.slice(0, 12)) };
}
