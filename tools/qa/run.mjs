// Phase-3 QA runner (lead-owned): animation + collision accuracy against one checkout.
//   node tools/qa/run.mjs [--root dir] [--only anim|collide] [--json out.json] [--write] [--q low]
//   npm run qa -- --root ../some-worktree
// --write stores the combined result in docs/qa.json of THIS repo (the lead's acceptance record);
// without it nothing under docs/ is touched.
import path from 'node:path';
import { parseArgs, launch, writeJson, pf, REPO, table } from './lib.mjs';
import { runAnimQA } from './anim_qa.mjs';
import { runCollideQA } from './collide_qa.mjs';

const a = parseArgs();
const root = path.resolve(a.root || REPO);
const only = a.only ? String(a.only) : null;
const t0 = Date.now();
const env = await launch(root);
const out = { root, when: new Date().toISOString() };
try {
  if (!only || only === 'anim') { console.log('=== anim_qa ==='); out.anim = await runAnimQA({ root, env, q: a.q || 'low' }); }
  if (!only || only === 'collide') { console.log('\n=== collide_qa ==='); out.collide = await runCollideQA({ root, env, q: a.q || 'low' }); }
} finally {
  await env.close();
}
out.runtimeS = Math.round((Date.now() - t0) / 1000);
const rows = [];
if (out.anim) {
  const M = out.anim.metrics;
  const worstSlide = Math.max(...M.footSliding.perSegment.map((r) => r.driftMax ?? 0));
  const worstContact = Math.max(...M.groundContact.perSegment.map((r) => r.contactMax ?? 0));
  rows.push({ check: 'anim: foot sliding (per-stance drift <= 2 cm)', result: pf(M.footSliding.pass), value: `worst ${worstSlide} cm; ${M.footSliding.perSegment.filter((r) => r.result === 'FAIL').length}/${M.footSliding.perSegment.length} segments fail` });
  rows.push({ check: 'anim: ground contact (<= 2 cm)', result: pf(M.groundContact.pass), value: `worst stance ${worstContact} cm; ${M.groundContact.penetration.frames} penetrating, ${M.groundContact.floating.frames} floating foot-frames` });
  rows.push({ check: 'anim: popping (no pops > 1.5 cm, no > 35 deg/frame)', result: pf(M.popping.pass), value: `${M.popping.popEvents} pop events, ${M.popping.rotJumps} rotation jumps; raw d2 > 1.5 cm in ${M.popping.shareOverPct}% of bone-frames` });
  rows.push({ check: 'anim: secondary motion after swings', result: pf(M.secondary.pass), value: M.secondary.flags.length ? M.secondary.flags.slice(0, 3).join('; ') : 'all groups move and settle' });
  rows.push({ check: 'anim: finisher', result: /MISSING/.test(out.anim.finisher) ? 'MISSING' : 'present', value: '' });
}
if (out.collide) {
  const S = out.collide.summary;
  rows.push({ check: 'collide: colliders within +-2 cm (16 dirs)', result: pf(out.collide.pass), value: `${S.passed}/${S.tested} colliders (${S.passRatePct}%); median gap ${S.gapMedianCm} cm; ${S.phantoms} phantoms, ${S.ghosts} ghosts` });
}
console.log(`\n=== QA summary (${root}, ${out.runtimeS}s) ===`);
console.log(table(rows, ['check', 'result', 'value']));
out.summary = rows;
if (a.json) writeJson(a.json, out);
if (a.write) { const f = path.join(REPO, 'docs', 'qa.json'); writeJson(f, out); console.log(`wrote ${f}`); }
process.exit(0);
