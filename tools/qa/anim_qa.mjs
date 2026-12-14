// Animation quality QA (lead-owned; builders may run it, never edit it).
//   node tools/qa/anim_qa.mjs [--root dir] [--json out.json] [--q low] [--size 480x270] [--dump raw.json] [--from raw.json]
//                              [--render-every-frame]   (slow cross-check: step(1)+render per frame like the live loop)
//
// Drives the knight through scripted, deterministic sequences (capture mode, fixed dt 1/60) via
// __game.input.setScript, records every simulated frame (hooked on input.endFrame, the last call of
// main.js simulate()) and measures:
//   (a) foot sliding      per-stance horizontal drift of sole points            threshold <= 2 cm
//   (b) ground contact    |lowest sole vertex - terrain| during stance           threshold <= 2 cm
//                         + penetration (< -2 cm, any frame) and floating feet
//   (c) popping           per-bone second difference |p[t+1]-2p[t]+p[t-1]| (cm), rotation jumps > 35 deg/frame
//   (d) secondary motion  cape/skirt/plume/tassel tips + both hands relative to the chest after each swing/dodge
import { parseArgs, openGame, writeJson, quantile, median, p95, r2, pf, table, REPO } from './lib.mjs';
import path from 'node:path';
import fs from 'node:fs';

const DT = 1 / 60;
const TH = { drift: 2.0, contact: 2.0, penetrate: 2.0, float: 2.0, pop: 1.5, rotJump: 35, frozen: 1.0 };
// Stance detector (see HEADER below)
const DET = { hMax: 0.04, vyMax: 0.15, minFrames: 6, mergeGap: 2 };

const HEADER = `anim_qa — stance detector
  Sole points: per foot, a HEEL point (centroid of the lowest 1 cm of foot_X-weighted vertices in bind pose)
  rigidly attached to foot_X, and a BALL point (same, toe_X-weighted) attached to toe_X. Ground contact uses
  the lowest of ~300 skinned sole vertices per foot (CPU-skinned each frame), minus world.heightAt(x,z).
  A sole point is in STANCE on frames where   h = y - heightAt(x,z) < ${DET.hMax * 100} cm   and   |dy/dt| < ${DET.vyMax} m/s
  (central difference); runs shorter than ${DET.minFrames} frames are dropped, gaps <= ${DET.mergeGap} frames merged.
  The vertical-speed gate rejects touchdown/lift-off frames; horizontal speed is NOT used, so a sliding
  planted foot is still detected. Drift = max horizontal distance from the point's position at stance start.`;

// ---------------------------------------------------------------- timeline (headings in degrees, relative to start yaw)
function buildTimeline(hasFinisher) {
  const T = [];
  let t = 0;
  const seg = (name, dur, o = {}) => { T.push({ name, t0: t, t1: t + dur, heading: o.heading ?? null, run: !!o.run, press: o.press || [], measure: o.measure !== false, kind: o.kind || name }); t += dur; };
  seg('warmup', 1.0, { measure: false });
  seg('idle', 1.5);
  seg('walk', 2.5, { heading: 0 });
  seg('run', 2.5, { heading: 0, run: true });
  seg('stop', 2.0);
  seg('turn90_walk_pre', 1.2, { heading: 0, kind: 'walk' });
  seg('turn90_walk', 1.8, { heading: 90 });
  seg('turn90_run_pre', 1.5, { heading: 90, run: true, kind: 'run' });
  seg('turn90_run', 1.6, { heading: 180, run: true });
  seg('turn180_run', 2.0, { heading: 0, run: true });
  seg('stop2', 2.0, { kind: 'stop' });
  seg('pre_combo', 0.8, { kind: 'idle' });
  seg('combo', 4.2, { press: [{ at: 0.1, a: 'attack' }, { at: 0.45, a: 'attack' }, { at: 0.8, a: 'attack' }] });
  seg('dodge', 2.6, { press: [{ at: 0.1, a: 'dodge' }] });
  if (hasFinisher) seg('finisher', 3.0, { press: [{ at: 0.1, a: 'finisher' }] });
  return T;
}

// ---------------------------------------------------------------- page side
async function install(page) {
  return page.evaluate(() => {
    const g = window.__game, THREE = g.ctx.THREE, ch = g.character, G = g.game;
    const finisher = !!(G && (G.finisher || G.combat?.finisher || G.combat?.startFinisher || (G.combat?.ATK && G.combat.ATK.length > 3))) || !!(ch.clipInfo && Object.keys(ch.clipInfo).some((k) => /finish/i.test(k)));
    return { finisher, clips: ch.clipInfo ? Object.keys(ch.clipInfo) : [], hasGame: !!G };
  });
}

async function setup(page, timeline) {
  return page.evaluate((timeline) => {
    const g = window.__game, THREE = g.ctx.THREE, ch = g.character, G = g.game, W = g.world;
    if (G) { G.startRun({ seed: 1 }); G.directorOn = false; G.enemies?.clear?.(); if (G.combat?.st) G.combat.st.godMode = true; }

    // ---- open spot: a 36 m corridor (+-12 m wide) free of colliders, inside the bounds, near the spawn
    const cols = W.colliders || [], B = W.bounds;
    const clear = (x, z, yaw) => {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (x < B.minX + 15 || x > B.maxX - 15 || z < B.minZ + 15 || z > B.maxZ - 15) return false;
      const ex = x + fx * 36, ez = z + fz * 36;
      if (ex < B.minX + 15 || ex > B.maxX - 15 || ez < B.minZ + 15 || ez > B.maxZ - 15) return false;
      for (const c of cols) {
        const dx = c.x - x, dz = c.z - z;
        const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        if (along > -8 && along < 44 && Math.abs(side) < 14) return false;
      }
      return true;
    };
    const sp = W.spawn || new THREE.Vector3();
    let best = null;
    for (let r = 0; r < 140 && !best; r += 4) {
      for (let k = 0; k < Math.max(1, Math.round(r * 1.5)) && !best; k++) {
        const a = (k / Math.max(1, Math.round(r * 1.5))) * Math.PI * 2;
        const x = sp.x + Math.cos(a) * r, z = sp.z + Math.sin(a) * r;
        for (let h = 0; h < 8; h++) { const yaw = (h / 8) * Math.PI * 2; if (clear(x, z, yaw)) { best = { x, z, yaw }; break; } }
      }
    }
    if (!best) best = { x: sp.x, z: sp.z, yaw: W.spawnYaw || 0 };
    g.player.teleport(new THREE.Vector3(best.x, 0, best.z), best.yaw);
    g.cam.setOrbit(best.yaw + Math.PI, 0.18, true);
    const yaw0 = best.yaw;

    // ---- bones
    const bones = []; ch.root.traverse((o) => { if (o.isBone) bones.push(o); });
    const byName = Object.fromEntries(bones.map((b) => [b.name, b]));

    // ---- foot vertices from the skinned meshes
    const meshes = []; ch.root.traverse((o) => { if (o.isSkinnedMesh && o.visible !== false) meshes.push(o); });
    const feet = ['L', 'R'].map((s) => ({ side: s, foot: byName['foot_' + s], toe: byName['toe_' + s], contact: [], heel: null, ball: null }));
    const v = new THREE.Vector3();
    const patch = { L: { foot: [], toe: [] }, R: { foot: [], toe: [] } };
    for (const m of meshes) {
      const gm = m.geometry, P = gm.attributes.position, SI = gm.attributes.skinIndex, SW = gm.attributes.skinWeight;
      if (!SI || !SW) continue;
      const sb = m.skeleton.bones;
      for (let i = 0; i < P.count; i++) {
        let bi = -1, bw = 0;
        for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
        const bn = sb[bi] && sb[bi].name;
        const f = bn === 'foot_L' || bn === 'toe_L' ? 'L' : bn === 'foot_R' || bn === 'toe_R' ? 'R' : null;
        if (!f) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix);
        const rec = { m, i, y: v.y, x: v.x, z: v.z, w: bw, bone: sb[bi], bi, part: bn.startsWith('toe') ? 'toe' : 'foot' };
        patch[f][rec.part].push(rec);
      }
    }
    const info = { L: {}, R: {} };
    for (const F of feet) {
      const all = [...patch[F.side].foot, ...patch[F.side].toe];
      if (!all.length) continue;
      const minY = Math.min(...all.map((r) => r.y));
      let cand = all.filter((r) => r.y < minY + 0.06);
      const stride = Math.max(1, Math.ceil(cand.length / 300));
      F.contact = cand.filter((_, k) => k % stride === 0);
      // rigid sole points
      for (const part of ['foot', 'toe']) {
        const list = patch[F.side][part];
        if (!list.length) continue;
        const my = Math.min(...list.map((r) => r.y));
        let sel = list.filter((r) => r.y < my + 0.01 && r.w >= 0.9);
        if (!sel.length) sel = list.filter((r) => r.y < my + 0.01);
        const c = new THREE.Vector3();
        for (const r of sel) c.add(new THREE.Vector3(r.x, r.y, r.z));
        c.multiplyScalar(1 / sel.length);
        const mesh = sel[0].m, bone = sel[0].bone;
        const local = c.clone().applyMatrix4(mesh.skeleton.boneInverses[sel[0].bi]);
        F[part === 'foot' ? 'heel' : 'ball'] = { bone, local };
        info[F.side][part] = { n: sel.length, bindY: my };
      }
      info[F.side].contactVerts = F.contact.length;
      info[F.side].minBindY = minY;
    }

    // ---- per-frame recorder (runs after main.js simulate() finished the frame)
    const QA = { on: true, seg: -1, buf: [], timeline, yaw0, start: best, bones: bones.map((b) => b.name), info };
    const tmp = new THREE.Vector3(), q = new THREE.Quaternion();
    const boneMat = new THREE.Matrix4();
    const skinCache = new Map();
    function skinMats(m) {
      // world = bone.matrixWorld * boneInverse * bindMatrix * v
      let c = skinCache.get(m);
      if (!c) { c = m.skeleton.bones.map(() => new THREE.Matrix4()); skinCache.set(m, c); }
      const sb = m.skeleton.bones;
      for (let i = 0; i < sb.length; i++) c[i].multiplyMatrices(sb[i].matrixWorld, m.skeleton.boneInverses[i]).multiply(m.bindMatrix);
      return c;
    }
    function record() {
      ch.root.updateMatrixWorld(true);
      const pos = new Array(bones.length * 3), quat = new Array(bones.length * 4);
      for (let i = 0; i < bones.length; i++) {
        const e = bones[i].matrixWorld.elements;
        pos[i * 3] = e[12]; pos[i * 3 + 1] = e[13]; pos[i * 3 + 2] = e[14];
        bones[i].getWorldQuaternion(q);
        quat[i * 4] = q.x; quat[i * 4 + 1] = q.y; quat[i * 4 + 2] = q.z; quat[i * 4 + 3] = q.w;
      }
      const mats = new Map();
      for (const m of meshes) mats.set(m, skinMats(m));
      const sole = [], clear = [];
      for (const F of feet) {
        for (const pt of [F.heel, F.ball]) {
          if (!pt) { sole.push(null); continue; }
          tmp.copy(pt.local).applyMatrix4(pt.bone.matrixWorld);
          sole.push([tmp.x, tmp.y, tmp.z, W.heightAt(tmp.x, tmp.z)]);
        }
        let mn = Infinity, mx = 0, mz = 0;
        for (const r of F.contact) {
          const gm = r.m.geometry, SI = gm.attributes.skinIndex, SW = gm.attributes.skinWeight;
          const M = mats.get(r.m);
          let x = 0, y = 0, z = 0;
          v.fromBufferAttribute(gm.attributes.position, r.i);
          for (let k = 0; k < 4; k++) {
            const w = SW.getComponent(r.i, k); if (!w) continue;
            const el = M[SI.getComponent(r.i, k)].elements;
            x += w * (el[0] * v.x + el[4] * v.y + el[8] * v.z + el[12]);
            y += w * (el[1] * v.x + el[5] * v.y + el[9] * v.z + el[13]);
            z += w * (el[2] * v.x + el[6] * v.y + el[10] * v.z + el[14]);
          }
          const h = y - W.heightAt(x, z);
          if (h < mn) { mn = h; mx = x; mz = z; }
        }
        clear.push(F.contact.length ? [mn, mx, mz] : null);
      }
      const p = g.player, st = G?.combat?.st;
      QA.buf.push({
        t: g.ctx.time, seg: QA.seg, px: p.position.x, py: p.position.y, pz: p.position.z, yaw: p.yaw, speed: p.speed, state: p.state,
        gs: G ? G.state : 'none', atk: st ? st.atk : -1, swing: st ? st.swingId : 0, dodge: st ? st.dodgeT : -1, hitstop: st ? st.hitstop : 0,
        pos, quat, sole, clear,
      });
    }
    const origEnd = g.input.endFrame;
    g.input.endFrame = () => { origEnd(); if (QA.on) record(); };
    QA.record = record;

    // ---- scripted input: world-space headings converted through the live camera yaw
    const prevPress = {};
    g.input.setScript((t) => {
      let k = timeline.findIndex((s) => t >= s.t0 && t < s.t1);
      if (k < 0) k = timeline.length - 1;
      QA.seg = k;
      const s = timeline[k], o = { move: { x: 0, y: 0 }, run: s.run };
      if (s.heading !== null) {
        const psi = yaw0 + (s.heading * Math.PI) / 180, h = g.cam.yaw + Math.PI;
        const dx = Math.sin(psi), dz = Math.cos(psi);
        o.move = { x: -dx * Math.cos(h) + dz * Math.sin(h), y: dx * Math.sin(h) + dz * Math.cos(h) };
      }
      for (const p of s.press) {
        const lt = t - s.t0;
        if (lt >= p.at && lt < p.at + 0.05) {
          if (p.a === 'finisher') { const f = G.finisher || G.combat?.finisher || G.combat?.startFinisher; if (typeof f === 'function' && !prevPress[s.name]) { prevPress[s.name] = 1; try { f.call(G.combat || G); } catch {} } }
          else o[p.a] = true;
        }
      }
      return o;
    });
    QA.pull = () => { const b = QA.buf; QA.buf = []; return b; };
    window.__qa = QA;
    return { start: best, yaw0, bones: QA.bones, info, meshes: meshes.map((m) => m.name) };
  }, timeline);
}

// ---------------------------------------------------------------- analysis
const hyp = (a, b) => Math.hypot(a, b);

export function detectStances(h, y, minFrames = DET.minFrames) {
  // h: height above terrain per frame, y: world y per frame. Returns [{f0, f1}] inclusive.
  const n = h.length, on = new Array(n).fill(false);
  for (let f = 0; f < n; f++) {
    if (h[f] == null) continue;
    const a = y[Math.max(0, f - 1)], b = y[Math.min(n - 1, f + 1)];
    const vy = (b - a) / (DT * (Math.min(n - 1, f + 1) - Math.max(0, f - 1) || 1));
    on[f] = h[f] < DET.hMax && Math.abs(vy) < DET.vyMax;
  }
  // merge short gaps
  for (let f = 0; f < n; f++) {
    if (on[f]) continue;
    let g = f; while (g < n && !on[g]) g++;
    if (f > 0 && g < n && g - f <= DET.mergeGap) for (let k = f; k < g; k++) on[k] = true;
    f = g - 1;
  }
  const out = [];
  for (let f = 0; f < n; f++) {
    if (!on[f]) continue;
    let g = f; while (g + 1 < n && on[g + 1]) g++;
    if (g - f + 1 >= minFrames) out.push({ f0: f, f1: g });
    f = g;
  }
  return out;
}

function detectorSelfTest() {
  // synthetic sole track: 40 planted frames (no drift) / 20 swing frames / 30 planted frames sliding 0.1 cm per frame
  const x = [], y = [], h = [];
  let px = 0;
  for (let f = 0; f < 40; f++) { x.push(px); y.push(0.005); }
  for (let f = 0; f < 20; f++) { px += 0.03; y.push(0.12 * Math.sin((Math.PI * (f + 1)) / 21) + 0.005); x.push(px); }
  for (let f = 0; f < 30; f++) { px += f ? 0.001 : 0; x.push(px); y.push(0.005); }
  for (let f = 0; f < y.length; f++) h.push(y[f]);
  const st = detectStances(h, y);
  const drifts = st.map((s) => { let m = 0; for (let f = s.f0; f <= s.f1; f++) m = Math.max(m, Math.abs(x[f] - x[s.f0])); return m * 100; });
  const ok = st.length === 2 && drifts[0] < 0.01 && Math.abs(drifts[1] - 2.9) < 0.11;
  return { pass: ok, stances: st.length, driftsCm: drifts.map((d) => r2(d)), expected: [0, 2.9] };
}

function analyze(frames, meta, timeline) {
  const F = frames.length;
  const bones = meta.bones, nb = bones.length, bi = Object.fromEntries(bones.map((n, i) => [n, i]));
  const segName = (f) => timeline[frames[f].seg]?.name ?? '?';
  const measured = (f) => timeline[frames[f].seg]?.measure;
  const firstMeasured = frames.findIndex((fr, f) => measured(f));

  // ---------- (a)+(b) stances
  const pts = ['L_heel', 'L_ball', 'R_heel', 'R_ball'];
  const stances = [];
  pts.forEach((name, k) => {
    const h = frames.map((fr) => (fr.sole[k] ? fr.sole[k][1] - fr.sole[k][3] : null));
    const y = frames.map((fr) => (fr.sole[k] ? fr.sole[k][1] : 0));
    // a stance that crosses a segment boundary is split there (the drift reference restarts), so a slide
    // during e.g. idle->walk is charged to 'walk' and flagged as carried over from the previous segment
    const pieces = [];
    for (const s of detectStances(h, y)) {
      let a = Math.max(s.f0, firstMeasured);
      for (let f = a; f <= s.f1; f++) {
        if (f === s.f1 || frames[f + 1].seg !== frames[a].seg) { pieces.push({ f0: a, f1: f, carried: a > s.f0 }); a = f + 1; }
      }
    }
    for (const s of pieces) {
      if (s.f1 - s.f0 + 1 < (s.carried ? 3 : DET.minFrames)) continue;
      const s0 = frames[s.f0].sole[k];
      let drift = 0, worstF = s.f0;
      const foot = k < 2 ? 0 : 1, cerr = [];
      for (let f = s.f0; f <= s.f1; f++) {
        const p = frames[f].sole[k];
        const d = hyp(p[0] - s0[0], p[2] - s0[2]);
        if (d > drift) { drift = d; worstF = f; }
        const c = frames[f].clear[foot];
        if (c) cerr.push(Math.abs(c[0]));
      }
      stances.push({ point: name, foot: foot ? 'R' : 'L', f0: s.f0, f1: s.f1, t0: r2(frames[s.f0].t, 3), dur: r2((s.f1 - s.f0 + 1) * DT, 3), seg: segName(s.f0), carried: s.carried,
        driftCm: drift * 100, worstFrame: worstF, contactErrCm: median(cerr) * 100, contactMaxCm: Math.max(...cerr) * 100 });
    }
  });

  // floating / penetration
  const pen = [], flo = [];
  for (let f = firstMeasured; f < F; f++) {
    const fr = frames[f], seg = timeline[fr.seg];
    for (let s = 0; s < 2; s++) {
      const c = fr.clear[s]; if (!c) continue;
      if (c[0] < -TH.penetrate / 100) pen.push({ f, t: r2(fr.t, 3), seg: seg.name, foot: s ? 'R' : 'L', cm: c[0] * 100 });
    }
    const still = fr.speed < 0.05 && fr.atk < 0 && fr.dodge < 0 && (seg.kind === 'idle');
    if (still) for (let s = 0; s < 2; s++) { const c = fr.clear[s]; if (c && c[0] > TH.float / 100) flo.push({ f, t: r2(fr.t, 3), seg: seg.name, foot: s ? 'R' : 'L', cm: c[0] * 100, why: 'standing foot above ground' }); }
    if (seg.kind === 'walk' && fr.clear[0] && fr.clear[1] && Math.min(fr.clear[0][0], fr.clear[1][0]) > 2 * TH.float / 100) flo.push({ f, t: r2(fr.t, 3), seg: seg.name, foot: 'both', cm: Math.min(fr.clear[0][0], fr.clear[1][0]) * 100, why: 'walk with both feet airborne' });
  }

  const segRows = [];
  for (const s of timeline.filter((s) => s.measure)) {
    const st = stances.filter((x) => x.seg === s.name);
    const d = st.map((x) => x.driftCm), c = st.map((x) => x.contactErrCm);
    const worst = st.reduce((a, b) => (!a || b.driftCm > a.driftCm ? b : a), null);
    const pens = pen.filter((x) => x.seg === s.name), flos = flo.filter((x) => x.seg === s.name);
    segRows.push({
      seg: s.name, stances: st.length,
      driftMax: r2(d.length ? Math.max(...d) : null), driftP95: r2(p95(d)), driftMed: r2(median(d)),
      worst: worst ? `${worst.point}@${worst.t0}s${worst.carried ? '(carried)' : ''}` : '',
      contactMax: r2(c.length ? Math.max(...c) : null), contactP95: r2(p95(c)), contactMed: r2(median(c)),
      penFrames: pens.length, penWorst: r2(pens.length ? Math.min(...pens.map((x) => x.cm)) : null), floatFrames: flos.length,
      slide: st.length ? pf(Math.max(...d) <= TH.drift) : 'n/a',
      contact: pf((!c.length || Math.max(...c) <= TH.contact) && !pens.length && !flos.length),
    });
  }

  // ---------- (c) popping
  // raw metric (spec): second difference |p[t+1] - 2p[t] + p[t-1]| per bone (cm). Large values also occur for fast
  // but smooth limbs (a running foot reaches ~100 m/s^2 = 2.8 cm), so PASS/FAIL uses POPS: single-frame
  // displacement outliers  |d[t] - (d[t-1] + d[t+1])/2| > 1.5 cm  with d[t] = p[t+1]-p[t]  (zero for any motion
  // with smooth acceleration; equals J for a jump of J), plus world-rotation jumps > 35 deg in one frame.
  const spikes = [], rot = [], popsRaw = [];
  let over = 0, total = 0;
  const overSeg = {};
  const f0 = Math.max(1, firstMeasured);
  for (let f = f0; f < F - 1; f++) {
    const a = frames[f - 1].pos, b = frames[f].pos, c = frames[f + 1].pos, d = f + 2 < F ? frames[f + 2].pos : null;
    const sname = segName(f);
    overSeg[sname] ||= { over: 0, total: 0 };
    for (let i = 0; i < nb; i++) {
      const j = i * 3;
      const v = Math.hypot(c[j] - 2 * b[j] + a[j], c[j + 1] - 2 * b[j + 1] + a[j + 1], c[j + 2] - 2 * b[j + 2] + a[j + 2]) * 100;
      total++; overSeg[sname].total++;
      if (v > TH.pop) { over++; overSeg[sname].over++; }
      spikes.push({ bone: bones[i], f, t: frames[f].t, seg: sname, cm: v });
      if (d) {
        // step f->f+1 against the mean of steps f-1->f and f+1->f+2
        const dev = Math.hypot((c[j] - b[j]) - ((b[j] - a[j]) + (d[j] - c[j])) / 2, (c[j + 1] - b[j + 1]) - ((b[j + 1] - a[j + 1]) + (d[j + 1] - c[j + 1])) / 2, (c[j + 2] - b[j + 2]) - ((b[j + 2] - a[j + 2]) + (d[j + 2] - c[j + 2])) / 2) * 100;
        if (dev > TH.pop) popsRaw.push({ bone: bones[i], i, f, t: frames[f].t, seg: sname, cm: dev });
      }
    }
  }
  for (let f = f0; f < F; f++) {
    const a = frames[f - 1].quat, b = frames[f].quat;
    for (let i = 0; i < nb; i++) {
      const dot = Math.abs(a[i * 4] * b[i * 4] + a[i * 4 + 1] * b[i * 4 + 1] + a[i * 4 + 2] * b[i * 4 + 2] + a[i * 4 + 3] * b[i * 4 + 3]);
      const deg = (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
      if (deg > TH.rotJump) rot.push({ bone: bones[i], f, t: r2(frames[f].t, 3), seg: segName(f), deg: r2(deg, 1) });
    }
  }
  spikes.sort((a, b) => b.cm - a.cm);
  const top10 = spikes.slice(0, 10).map((s) => ({ ...s, t: r2(s.t, 3), cm: r2(s.cm) }));
  // group pops into events: per bone, consecutive frames (gap <= 2) form one event; then merge bones that pop
  // in the same frames into one event listing the bones
  const runs = [];
  const byBone = {};
  for (const p of popsRaw) (byBone[p.bone] ||= []).push(p);
  for (const [bone, list] of Object.entries(byBone)) {
    let cur = null;
    for (const p of list) {
      if (cur && p.f - cur.f1 <= 2) { cur.f1 = p.f; cur.n++; if (p.cm > cur.cm) { cur.cm = p.cm; cur.fmax = p.f; } }
      else { if (cur) runs.push(cur); cur = { bone, f0: p.f, f1: p.f, fmax: p.f, cm: p.cm, n: 1, seg: p.seg }; }
    }
    if (cur) runs.push(cur);
  }
  runs.sort((a, b) => a.f0 - b.f0);
  // merge runs of bones of the same body region that overlap in time into one event
  const region = (b) => (/^cape/.test(b) ? 'cape' : /^skirt/.test(b) ? 'skirt' : /^plume/.test(b) ? 'plume' : /^tassel/.test(b) ? 'tassel'
    : /(_R$|^weapon|^grip)/.test(b) && /(shoulder|arm|hand|grip|weapon)/.test(b) ? 'arm_R+sword' : /_L$/.test(b) && /(shoulder|arm|hand)/.test(b) ? 'arm_L'
    : /(thigh|shin|foot|toe)/.test(b) ? 'legs' : b === 'scabbard' ? 'scabbard' : 'torso/head');
  const evs = [];
  for (const r of runs) {
    const rg = region(r.bone);
    const e = evs.find((e) => e.region === rg && r.f0 <= e.f1 + 2 && r.f1 >= e.f0 - 2);
    if (e) { e.f0 = Math.min(e.f0, r.f0); e.f1 = Math.max(e.f1, r.f1); e.bones.add(r.bone); if (r.cm > e.cm) { e.cm = r.cm; e.worstBone = r.bone; e.fmax = r.fmax; } }
    else evs.push({ region: rg, f0: r.f0, f1: r.f1, fmax: r.fmax, cm: r.cm, worstBone: r.bone, bones: new Set([r.bone]), seg: r.seg });
  }
  const popEvents = evs.map((e) => ({ region: e.region, seg: segName(e.fmax), t: r2(frames[e.f0].t, 3), frames: e.f1 - e.f0 + 1, kind: e.f1 - e.f0 + 1 >= 8 ? 'jitter' : 'pop', maxCm: r2(e.cm), worstBone: e.worstBone, atT: r2(frames[e.fmax].t, 3), nBones: e.bones.size, bones: [...e.bones].slice(0, 8).join(',') + (e.bones.size > 8 ? ',...' : '') }))
    .sort((a, b) => b.maxCm - a.maxCm);
  const perBone = {};
  for (const s of spikes) if (s.cm > TH.pop) perBone[s.bone] = (perBone[s.bone] || 0) + 1;
  const pop = {
    shareOverPct: r2((100 * over) / Math.max(1, total), 3), boneFrames: total, over,
    perSegShareOverPct: Object.fromEntries(Object.entries(overSeg).map(([k, v]) => [k, r2((100 * v.over) / Math.max(1, v.total), 3)])),
    top10,
    popBoneFrames: popsRaw.length, popEvents: popEvents.length, popEventsPerSeg: popEvents.reduce((m, e) => ((m[e.seg] = (m[e.seg] || 0) + 1), m), {}),
    popEventTop: popEvents.slice(0, 15),
    popEventsPerRegion: popEvents.reduce((m, e) => ((m[e.region] = (m[e.region] || 0) + 1), m), {}),
    bonesOver: Object.entries(perBone).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([b, n]) => `${b}:${n}`),
    rotJumps: rot.length, rotJumpTop: rot.sort((a, b) => b.deg - a.deg).slice(0, 10),
  };
  pop.pass = popEvents.length === 0 && rot.length === 0;

  // ---------- (d) secondary motion
  const groups = {
    cape: ['cape_L_end', 'cape_M_end', 'cape_R_end'],
    skirt: ['skirt_FL_end', 'skirt_FR_end', 'skirt_L_end', 'skirt_R_end', 'skirt_BL_end', 'skirt_BR_end', 'skirt_B_end'],
    plume: ['plume_end'], tassel: ['tassel_end'], hand_L: ['hand_L'], hand_R: ['hand_R'],
  };
  const chest = bi.spine_03 ?? bi.spine_02;
  const rel = (f, b) => {
    // bone position in the chest's local frame
    const P = frames[f].pos, Q = frames[f].quat;
    let x = P[b * 3] - P[chest * 3], y = P[b * 3 + 1] - P[chest * 3 + 1], z = P[b * 3 + 2] - P[chest * 3 + 2];
    // rotate by the conjugate chest quaternion: t = 2 q.xyz x v ; v' = v + w t + q.xyz x t
    const qx = -Q[chest * 4], qy = -Q[chest * 4 + 1], qz = -Q[chest * 4 + 2], qw = Q[chest * 4 + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
  };
  const events = [];
  for (let f = Math.max(1, firstMeasured); f < F; f++) {
    if (frames[f].swing !== frames[f - 1].swing) events.push({ kind: `Attack${frames[f].atk + 1}`, f, seg: segName(f) });
    if (frames[f].dodge >= 0 && frames[f - 1].dodge < 0) events.push({ kind: 'Dodge', f, seg: segName(f) });
  }
  const clipDur = meta.clipDur || {};
  const secondary = { events: events.map((e) => ({ kind: e.kind, t: r2(frames[e.f].t, 3), seg: e.seg })), groups: {}, flags: [] };
  for (const [gname, names] of Object.entries(groups)) {
    const ids = names.map((n) => bi[n]).filter((i) => i !== undefined);
    if (!ids.length || chest === undefined) { secondary.groups[gname] = { missing: true }; secondary.flags.push(`${gname}: bones missing`); continue; }
    const gOut = { perEvent: [], settle: [] };
    for (const segN of [...new Set(events.map((e) => e.seg))]) {
      const ev = events.filter((e) => e.seg === segN);
      const segEnd = frames.findLastIndex((fr) => timeline[fr.seg]?.name === segN);
      // rest baseline: the 0.5 s idle window just before the first event of this sequence
      const b0 = Math.max(firstMeasured, ev[0].f - 30), b1 = ev[0].f - 1;
      for (const id of ids) {
        const base = []; for (let f = b0; f <= b1; f++) base.push(rel(f, id));
        const mean = [0, 1, 2].map((k) => base.reduce((s, v) => s + v[k], 0) / Math.max(1, base.length));
        const noise = Math.max(0, ...base.map((v) => Math.hypot(v[0] - mean[0], v[1] - mean[1], v[2] - mean[2])));
        const peaks = [];
        ev.forEach((e, k) => {
          const end = k + 1 < ev.length ? ev[k + 1].f - 1 : Math.min(segEnd, e.f + 60);
          let pk = 0, pf_ = e.f;
          for (let f = e.f; f <= end; f++) { const r = rel(f, id); const d = Math.hypot(r[0] - mean[0], r[1] - mean[1], r[2] - mean[2]); if (d > pk) { pk = d; pf_ = f; } }
          peaks.push(pk);
          gOut.perEvent.push({ bone: bones[id], event: e.kind, t: r2(frames[e.f].t, 3), peakCm: r2(pk * 100), peakAfterS: r2((pf_ - e.f) * DT, 3) });
        });
        // settle after the last action of the sequence: windowed (0.25 s) deviation back to idle level
        const last = ev[ev.length - 1];
        const actEnd = Math.min(segEnd, last.f + Math.round((clipDur[last.kind] || 0.6) / DT));
        const winEnd = Math.min(segEnd, actEnd + 120);
        const peakAll = Math.max(0, ...peaks);
        const tol = Math.max(TH.frozen / 100, 2 * noise, 0.1 * peakAll);
        const W = 15;
        const dev = (f0) => { const r = []; for (let f = f0; f < f0 + W; f++) r.push(rel(f, id)); const m = [0, 1, 2].map((k) => r.reduce((s, v) => s + v[k], 0) / W); return Math.max(...r.map((v) => Math.hypot(v[0] - m[0], v[1] - m[1], v[2] - m[2]))); };
        let settledAt = null;
        for (let f = actEnd; f + W <= winEnd; f++) {
          let ok = true;
          for (let g2 = f; g2 + W <= winEnd; g2 += 3) if (dev(g2) > tol) { ok = false; break; }
          if (ok) { settledAt = f; break; }
        }
        const finalOff = (() => { const r = rel(winEnd - 1, id); return Math.hypot(r[0] - mean[0], r[1] - mean[1], r[2] - mean[2]); })();
        gOut.settle.push({ bone: bones[id], seq: segN, settleS: settledAt === null ? null : r2((settledAt - actEnd) * DT, 3), tolCm: r2(tol * 100), idleNoiseCm: r2(noise * 100), finalOffsetCm: r2(finalOff * 100) });
      }
    }
    // group summary
    const byEvent = {};
    for (const p of gOut.perEvent) { const k = `${p.event}@${p.t}`; (byEvent[k] ||= []).push(p.peakCm); }
    gOut.summary = Object.entries(byEvent).map(([k, v]) => ({ event: k, maxPeakCm: Math.max(...v), minPeakCm: Math.min(...v) }));
    const frozen = gOut.summary.filter((s) => s.maxPeakCm < TH.frozen);
    const partFrozen = gOut.perEvent.filter((p) => p.peakCm < TH.frozen);
    const unsettled = gOut.settle.filter((s) => s.settleS === null);
    gOut.frozenEvents = frozen.map((s) => s.event);
    gOut.frozenBones = [...new Set(partFrozen.map((p) => `${p.bone}@${p.event}`))];
    gOut.unsettled = unsettled.map((s) => `${s.bone}(${s.seq})`);
    gOut.pass = !frozen.length && !partFrozen.length && !unsettled.length;
    for (const f of gOut.frozenEvents) secondary.flags.push(`${gname}: FROZEN after ${f}`);
    if (partFrozen.length && !frozen.length) secondary.flags.push(`${gname}: some bones frozen (${gOut.frozenBones.slice(0, 4).join(', ')})`);
    for (const u of gOut.unsettled) secondary.flags.push(`${gname}: ${u} did not settle within 2 s of the action end`);
    secondary.groups[gname] = gOut;
  }
  secondary.pass = Object.values(secondary.groups).every((g) => g.pass);

  return { stances, segRows, penetration: { frames: pen.length, worst: pen.sort((a, b) => a.cm - b.cm).slice(0, 5).map((p) => ({ ...p, cm: r2(p.cm) })) }, floating: { frames: flo.length, worst: flo.sort((a, b) => b.cm - a.cm).slice(0, 5).map((p) => ({ ...p, cm: r2(p.cm) })) }, pop, secondary };
}

// ---------------------------------------------------------------- main
async function record({ root, q, size, env, perFrameRender = false }) {
  const game = await openGame({ root, query: { q }, size, env });
  try {
    const { page } = game;
    const caps = await install(page);
    const timeline = buildTimeline(caps.finisher);
    const meta = await setup(page, timeline);
    meta.clipDur = await page.evaluate(() => Object.fromEntries(Object.entries(window.__game.character.clipInfo || {}).map(([k, v]) => [k, v.duration])));
    const total = Math.round(timeline[timeline.length - 1].t1 / DT);
    const frames = [];
    const CH = 120;
    for (let done = 0; done < total; done += CH) {
      const n = Math.min(CH, total - done);
      // default: one render per chunk, frames recorded from the input.endFrame hook (end of simulate()).
      // perFrameRender: step(1) + render every frame like the live RAF loop, recorded after the render.
      frames.push(...(await page.evaluate(([n, pfr]) => {
        const g = window.__game, QA = window.__qa;
        if (!pfr) { g.step(n); return QA.pull(); }
        QA.on = false;
        for (let i = 0; i < n; i++) { g.step(1); QA.record(); }
        return QA.pull();
      }, [n, perFrameRender])));
    }
    return { frames, meta, timeline, caps, errors: game.errors };
  } finally {
    await game.close();
  }
}

// dump: write raw frames to a file; from: analyse a previous dump instead of running the game
export async function runAnimQA({ root = REPO, q = 'low', size = '480x270', env = null, log = console.log, dump = null, from = null, perFrameRender = false } = {}) {
  const t0 = Date.now();
  const rec = from ? JSON.parse(fs.readFileSync(from, 'utf8')) : await record({ root, q, size, env, perFrameRender });
  rec.mode = rec.mode || (perFrameRender ? 'render-every-frame' : 'hook (render per 120 frames)');
  if (dump) fs.writeFileSync(dump, JSON.stringify(rec));
  const { frames, meta, timeline, caps } = rec;
  const game = { errors: rec.errors || [] };
  {
    const res = analyze(frames, meta, timeline);
    // detector robustness: re-run with perturbed thresholds, count verdict flips per segment
    const sens = [{ hMax: 0.03 }, { hMax: 0.05 }, { vyMax: 0.10 }, { vyMax: 0.25 }].map((v) => {
      const saved = { ...DET }; Object.assign(DET, v);
      const r = analyze(frames, meta, timeline); Object.assign(DET, saved);
      let flips = 0, dmax = 0; const flipped = [];
      for (const row of r.segRows) {
        const n0 = res.segRows.find((x) => x.seg === row.seg);
        if (n0.slide !== row.slide) { flips++; flipped.push(`${row.seg}.slide ${n0.slide}->${row.slide} (${n0.driftMax}->${row.driftMax} cm)`); }
        if (n0.contact !== row.contact) { flips++; flipped.push(`${row.seg}.contact ${n0.contact}->${row.contact}`); }
        if (row.driftMax != null && n0.driftMax != null) dmax = Math.max(dmax, Math.abs(row.driftMax - n0.driftMax));
      }
      return { variant: v, verdictFlips: flips, flipped, maxDriftChangeCm: r2(dmax), failingSlideSegs: r.segRows.filter((x) => x.slide === 'FAIL').length };
    });
    const selfTest = detectorSelfTest();
    const slidePass = res.segRows.every((r) => r.slide !== 'FAIL');
    const contactPass = res.segRows.every((r) => r.contact !== 'FAIL') && res.penetration.frames === 0 && res.floating.frames === 0;
    const idleRow = res.segRows.find((r) => r.seg === 'idle');
    const report = {
      tool: 'anim_qa', root, when: new Date().toISOString(), runtimeS: r2((Date.now() - t0) / 1000, 1), frames: frames.length, mode: rec.mode,
      detector: { ...DET, header: HEADER }, thresholds: TH, start: meta.start, footInfo: meta.info,
      finisher: caps.finisher ? 'present' : 'MISSING (no finisher exposed on game/combat/character; segment skipped)',
      errors: game.errors,
      detectorSensitivity: sens,
      sanity: { detectorSelfTest: selfTest, idleDriftMaxCm: idleRow?.driftMax ?? null, idlePass: idleRow ? (idleRow.driftMax ?? 0) <= 0.2 : false },
      metrics: {
        footSliding: { pass: slidePass, threshold_cm: TH.drift, perSegment: res.segRows.map(({ seg, stances, driftMax, driftP95, driftMed, worst, slide }) => ({ seg, stances, driftMax, driftP95, driftMed, worst, result: slide })) },
        groundContact: { pass: contactPass, threshold_cm: TH.contact, perSegment: res.segRows.map(({ seg, contactMax, contactP95, contactMed, penFrames, penWorst, floatFrames, contact }) => ({ seg, contactMax, contactP95, contactMed, penFrames, penWorst, floatFrames, result: contact })), penetration: res.penetration, floating: res.floating },
        popping: { ...res.pop, threshold_cm: TH.pop, rotThreshold_deg: TH.rotJump },
        secondary: res.secondary,
      },
      stances: res.stances.map((s) => ({ ...s, driftCm: r2(s.driftCm), contactErrCm: r2(s.contactErrCm), contactMaxCm: r2(s.contactMaxCm) })),
    };
    const states = [...new Set(frames.map((f) => f.gs))];
    report.gameStates = states;
    if (states.some((x) => x !== 'playing' && x !== 'none')) report.warnings = [`game left 'playing' during the run (${states.join(',')}); sequences may be invalid`];
    report.pass = slidePass && contactPass && res.pop.pass && res.secondary.pass;
    printReport(report, log);
    return report;
  }
}

function printReport(R, log) {
  log(HEADER);
  log(`\nstart (${r2(R.start.x)}, ${r2(R.start.z)}) yaw ${r2(R.start.yaw)}  frames ${R.frames}  runtime ${R.runtimeS}s  finisher: ${R.finisher}`);
  if (R.errors.length) log(`page errors: ${R.errors.slice(0, 3).join(' | ')}`);
  for (const w of R.warnings || []) log('WARNING: ' + w);
  log(`sanity: detector self-test ${pf(R.sanity.detectorSelfTest.pass)} (drifts ${R.sanity.detectorSelfTest.driftsCm} cm, expected ${R.sanity.detectorSelfTest.expected}); idle standing drift max ${R.sanity.idleDriftMaxCm} cm ${pf(R.sanity.idlePass)}`);
  log('detector sensitivity (verdict flips across ' + R.metrics.footSliding.perSegment.length + ' segments x 2 metrics): ' + R.detectorSensitivity.map((x) => `\n    ${Object.entries(x.variant).map(([k, v]) => `${k}=${v}`).join(',')}: ${x.verdictFlips} flips${x.flipped.length ? ' [' + x.flipped.join('; ') + ']' : ''}, max driftMax change ${x.maxDriftChangeCm} cm`).join(''));
  const M = R.metrics;
  log(`\n(a) FOOT SLIDING  (per-stance drift, cm; threshold <= ${TH.drift})  ${pf(M.footSliding.pass)}`);
  log(table(M.footSliding.perSegment, ['seg', 'stances', 'driftMax', 'driftP95', 'driftMed', 'worst', 'result']));
  log(`\n(b) GROUND CONTACT  (median |lowest sole vertex - terrain| per stance, cm; threshold <= ${TH.contact})  ${pf(M.groundContact.pass)}`);
  log(table(M.groundContact.perSegment, ['seg', 'contactMax', 'contactP95', 'contactMed', 'penFrames', 'penWorst', 'floatFrames', 'result']));
  log(`penetration < -${TH.penetrate} cm: ${M.groundContact.penetration.frames} foot-frames; floating: ${M.groundContact.floating.frames} foot-frames`);
  for (const p of M.groundContact.floating.worst.slice(0, 3)) log(`  float ${p.foot} ${p.cm} cm @${p.t}s ${p.seg} (${p.why})`);
  for (const p of M.groundContact.penetration.worst.slice(0, 3)) log(`  penetrate ${p.foot} ${p.cm} cm @${p.t}s ${p.seg}`);
  const P = M.popping;
  log(`\n(c) POPPING  (second difference of bone world position, cm)  ${pf(P.pass)}`);
  log(`raw: share of bone-frames with second difference > ${TH.pop} cm: ${P.shareOverPct}% (${P.over}/${P.boneFrames})`);
  log(`POPS (single-frame displacement outlier > ${TH.pop} cm): ${P.popEvents} events (${P.popBoneFrames} bone-frames); rotation jumps > ${TH.rotJump} deg/frame: ${P.rotJumps}`);
  log('pop events per segment: ' + Object.entries(P.popEventsPerSeg).map(([k, v]) => `${k} ${v}`).join(', '));
  log('pop events per region:  ' + Object.entries(P.popEventsPerRegion).map(([k, v]) => `${k} ${v}`).join(', '));
  log('per segment % over: ' + Object.entries(P.perSegShareOverPct).map(([k, v]) => `${k} ${v}`).join(', '));
  log('bones most often over: ' + P.bonesOver.join(', '));
  log('top 10 raw second-difference spikes:');
  log(table(P.top10, ['bone', 'seg', 't', 'f', 'cm']));
  if (P.popEventTop.length) { log('worst pop events (frames = duration; jitter = >= 8 consecutive frames):'); log(table(P.popEventTop, ['region', 'seg', 't', 'frames', 'kind', 'maxCm', 'worstBone', 'atT', 'nBones'])); }
  if (P.rotJumpTop.length) { log('rotation jumps:'); log(table(P.rotJumpTop, ['bone', 'seg', 't', 'f', 'deg'])); }
  const S = M.secondary;
  log(`\n(d) SECONDARY MOTION after swings (peak displacement vs chest, cm; frozen < ${TH.frozen} cm)  ${pf(S.pass)}`);
  log('events: ' + S.events.map((e) => `${e.kind}@${e.t}`).join(', '));
  const rows = [];
  for (const [g, G] of Object.entries(S.groups)) {
    if (G.missing) { rows.push({ group: g, note: 'missing' }); continue; }
    const row = { group: g };
    for (const s of G.summary) row[s.event.split('@')[0]] = s.minPeakCm === s.maxPeakCm ? `${s.maxPeakCm}` : `${s.minPeakCm}-${s.maxPeakCm}`;
    const st = G.settle.map((x) => x.settleS);
    row.settleS = st.some((x) => x === null) ? 'NO' : Math.max(...st).toFixed(2);
    row.result = pf(G.pass);
    rows.push(row);
  }
  log(table(rows, ['group', ...[...new Set(S.events.map((e) => e.kind))], 'settleS', 'result']));
  for (const f of S.flags) log('  flag: ' + f);
  log(`\nANIM QA OVERALL: ${pf(R.pass)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  const R = await runAnimQA({ root: path.resolve(a.root || REPO), q: a.q || 'low', size: a.size || '480x270', dump: a.dump || null, from: a.from || null, perFrameRender: !!a['render-every-frame'] });
  writeJson(a.json, R);
  process.exit(0);
}
