// Build a blind A/B judging packet.
// node tools/ab_packet.mjs --a <capDirA> --b <capDirB> --refs <refDir> --out <packetDir> --key <keyFile> [--shots a,b] [--seed N]
// The packet contains only anonymized images: pairs/<NN>_<view>_X.png & _Y.png (X/Y randomly mapped per pair,
// pair order shuffled) and target_look/ref_NN.<ext> (shuffled, renamed). The mapping goes to --key, which
// must be stored outside anything the critic is told about.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
let seed = Number(args.seed || crypto.randomInt(1, 2 ** 31));
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const out = path.resolve(args.out);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'pairs'), { recursive: true });
const pngs = (d) => fs.readdirSync(d).filter((f) => f.endsWith('.png'));
const wanted = args.shots ? new Set(String(args.shots).split(',')) : null;
const common = pngs(args.a).filter((f) => fs.existsSync(path.join(args.b, f)) && (!wanted || wanted.has(f.replace('.png', ''))));
const key = { seed, pairs: {}, refs: {} };
shuffle(common).forEach((f, i) => {
  const id = String(i + 1).padStart(2, '0');
  const view = f.replace('.png', '');
  const aIsX = rnd() < 0.5;
  fs.copyFileSync(path.join(args.a, f), path.join(out, 'pairs', `${id}_${view}_X.png`));
  fs.copyFileSync(path.join(args.b, f), path.join(out, 'pairs', `${id}_${view}_Y.png`));
  if (!aIsX) { // swap so X is B
    const x = path.join(out, 'pairs', `${id}_${view}_X.png`), y = path.join(out, 'pairs', `${id}_${view}_Y.png`), t = x + '.tmp';
    fs.renameSync(x, t); fs.renameSync(y, x); fs.renameSync(t, y);
  }
  key.pairs[`${id}_${view}`] = { X: aIsX ? 'A' : 'B', Y: aIsX ? 'B' : 'A' };
});
if (args.refs) {
  fs.mkdirSync(path.join(out, 'target_look'), { recursive: true });
  const refs = fs.readdirSync(args.refs).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
  shuffle(refs).forEach((f, i) => {
    const name = `ref_${String(i + 1).padStart(2, '0')}${path.extname(f)}`;
    fs.copyFileSync(path.join(args.refs, f), path.join(out, 'target_look', name));
    key.refs[name] = f;
  });
}
fs.mkdirSync(path.dirname(path.resolve(args.key)), { recursive: true });
fs.writeFileSync(path.resolve(args.key), JSON.stringify({ a: path.resolve(args.a), b: path.resolve(args.b), ...key }, null, 2));
console.log(`packet: ${out} (${common.length} pairs)`);
