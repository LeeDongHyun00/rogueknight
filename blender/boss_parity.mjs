// Pose-parity check of the boss asset against a reference build.
//   git show <rev>:public/assets/boss.glb > /tmp/ref.glb
//   node blender/boss_parity.mjs --ref /tmp/ref.glb [--cand public/assets/boss.glb] [--out dir] [--samples 9]
// For every clip of the reference, at `samples` evenly spaced times it compares (see boss_parity_page.js):
//   bone world transforms, skinned motion of rest-paired vertices (same surface: <= 2 cm, normals agree),
//   and front/side/top silhouette masks.
// Writes <out>/parity.json and, for the worst frame of each clip, mask overlays <out>/<clip>_<view>.png
// (red = reference only, green = candidate only, white = both). Exit code 1 when a limit is exceeded.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium; for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { ({ chromium } = require(id)); break; } catch {} }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const ref = path.resolve(arg('ref'));
const cand = path.resolve(arg('cand', path.join(ROOT, 'public/assets/boss.glb')));
const out = path.resolve(arg('out', path.join(ROOT, 'captures/boss_parity')));
const samples = Number(arg('samples', 9));
// limits: bones must match exactly (same actions); skinned motion and silhouettes within geometry tolerance
const LIM = { boneCm: 0.5, boneDeg: 0.5, skinP99Cm: 5.0, silXorOverRest: 0.05 };

fs.mkdirSync(out, { recursive: true });
const stage = path.join(ROOT, 'captures', '.parity');   // served by vite (captures/ is git-ignored)
fs.mkdirSync(stage, { recursive: true });
fs.copyFileSync(ref, path.join(stage, 'ref.glb'));
fs.copyFileSync(cand, path.join(stage, 'cand.glb'));

const { startServer } = await import(path.join(ROOT, 'tools/capture.mjs'));
const server = await startServer(ROOT);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(server.url + 'blender/README.md');
  const run = (saveMasks) => page.evaluate(async ({ samples, saveMasks }) => {
    const m = await import('/blender/boss_parity_page.js');
    return m.run({ refUrl: '/captures/.parity/ref.glb', candUrl: '/captures/.parity/cand.glb', samples, saveMasks });
  }, { samples, saveMasks });
  const { report } = await run([]);
  // second pass only to save the overlays of each clip's worst silhouette frame
  const worst = Object.entries(report.clips).map(([c, rows]) => {
    let k = 0; rows.forEach((r, i) => { if (Math.max(...Object.values(r.silXor)) > Math.max(...Object.values(rows[k].silXor))) k = i; });
    return `${c}@${k}`;
  });
  const { shots } = await run(worst);
  for (const [k, url] of Object.entries(shots)) fs.writeFileSync(path.join(out, k.replace('@', '_f') + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  const rest = report.restSilhouetteXor;
  console.log(`ref ${ref}\ncand ${cand}`);
  console.log(`bones: missing ${report.missingBones.length} extra ${report.extraBones.length}; clips missing ${report.missingClips.length}`);
  console.log(`vertex pairing (rest, <= 2 cm, same facing): ${report.pairing.paired}/${report.pairing.candVertsSampled} candidate vertices paired`);
  console.log(`rest dominant-bone disagreements (ref -> cand): ${JSON.stringify(report.restBoneDisagreement.slice(0, 8))}`);
  console.log(`rest silhouette XOR/union: ${JSON.stringify(rest)}`);
  console.log('clip        frames  boneMaxCm boneMaxDeg  skinP95cm   skinP99cm  silXor(front/side/top) worst over rest');
  for (const [c, rows] of Object.entries(report.clips)) {
    const bp = Math.max(...rows.map((r) => r.boneMaxPosCm)), br = Math.max(...rows.map((r) => r.boneMaxRotDeg));
    const s95 = Math.max(...rows.map((r) => r.skinP95Cm)), s999 = Math.max(...rows.map((r) => r.skinP99Cm));
    const sil = ['front', 'side', 'top'].map((v) => Math.max(...rows.map((r) => r.silXor[v])));
    const over = Math.max(...['front', 'side', 'top'].map((v, i) => sil[i] - rest[v]));
    const bad = bp > LIM.boneCm || br > LIM.boneDeg || s999 > LIM.skinP99Cm || over > LIM.silXorOverRest;
    fail ||= bad;
    console.log(`${c.padEnd(11)} ${String(rows.length).padStart(6)} ${bp.toFixed(3).padStart(10)} ${br.toFixed(3).padStart(10)} ${s95.toFixed(2).padStart(10)} ${s999.toFixed(2).padStart(11)}  ${sil.map((x) => x.toFixed(3)).join('/').padEnd(22)} ${over.toFixed(3)} ${bad ? 'FAIL' : 'ok'}`);
  }
  report.limits = LIM; report.pass = !fail;
  fs.writeFileSync(path.join(out, 'parity.json'), JSON.stringify(report, null, 1));
  console.log(fail ? 'PARITY FAIL' : 'PARITY OK', '->', out);
} finally {
  await browser.close(); server.proc.kill();
  fs.rmSync(stage, { recursive: true, force: true });
}
process.exit(fail ? 1 : 0);
