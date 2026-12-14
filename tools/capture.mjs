// Deterministic screenshot capture for the Gauntlet loop.
// node tools/capture.mjs --out <dir> [--root <projectDir>] [--shots walk,run] [--size 1920x1080] [--q high] [--port 5199]
// Writes <out>/<name>.png, motion strips as <out>/<name>.png (tiled 4x2), and <out>/capture.json (errors, fallbacks, stats).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { ({ chromium } = require(id)); break; } catch {} }
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
const root = path.resolve(args.root || process.cwd());
const out = path.resolve(args.out || 'captures/latest');
const [W, H] = String(args.size || '1920x1080').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

export async function startServer(rootDir, port) {
  port = port || (await freePort());
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const bin = fs.existsSync(viteBin) ? viteBin : path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
  const proc = spawn(process.execPath, [bin, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: rootDir, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  return { url, proc, log: () => log };
}

async function main() {
  const server = await startServer(root, args.port && Number(args.port));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const report = { root, size: `${W}x${H}`, q: args.q || 'high', shots: {}, when: new Date().toISOString() };
  try {
    const page0 = await browser.newPage();
    await page0.goto(server.url + 'src/dev/scenarios.js');
    await page0.close();
    // Discover scenario list from the module itself.
    const listPage = await browser.newPage();
    await listPage.goto(server.url);
    const all = await listPage.evaluate(async () => Object.keys((await import('/src/dev/scenarios.js')).scenarios));
    await listPage.close();
    const shots = args.shots ? String(args.shots).split(',') : all;
    for (const shot of shots) {
     try {
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[fallback]')) errors.push(m.type() + ': ' + m.text().slice(0, 400)); });
      const t0 = Date.now();
      await page.goto(`${server.url}?capture=1&shot=${shot}&q=${args.q || 'high'}`);
      await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: Number(args.timeout || 600000) });
      const loadMs = Date.now() - t0;
      const caps = await page.evaluate(async (s) => (await import('/src/dev/scenarios.js')).scenarios[s].captures, shot);
      let simT = 0;
      const stepTo = async (t) => {
        const frames = Math.max(0, Math.round((t - simT) * 60));
        if (frames > 0 || simT === 0) simT = await page.evaluate((n) => window.__game.step(Math.max(1, n)), frames);
      };
      const shotInfo = { loadMs, errors, files: [] };
      for (const c of caps) {
        if (c.at !== undefined) {
          await stepTo(c.at);
          const f = path.join(out, c.name + '.png');
          await page.screenshot({ path: f });
          shotInfo.files.push(path.basename(f));
        } else if (c.strip) {
          const [a, b, n] = c.strip;
          const tmp = fs.mkdtempSync(path.join(out, '.strip-'));
          for (let i = 0; i < n; i++) {
            await stepTo(a + ((b - a) * i) / (n - 1));
            await page.screenshot({ path: path.join(tmp, `f${String(i).padStart(2, '0')}.png`) });
          }
          const f = path.join(out, c.name + '.png');
          execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(tmp, 'f%02d.png'), '-vf', `scale=${Math.round(W / 2)}:-1,tile=4x${Math.ceil(n / 4)}`, '-frames:v', '1', f]);
          fs.rmSync(tmp, { recursive: true, force: true });
          shotInfo.files.push(path.basename(f));
        }
      }
      shotInfo.stats = await page.evaluate(() => window.__game.stats());
      shotInfo.fallbacks = await page.evaluate(() => window.__game.fallbacks);
      shotInfo.totalMs = Date.now() - t0;
      report.shots[shot] = shotInfo;
      console.log(`[capture] ${shot}: ${shotInfo.files.join(', ')} ${errors.length ? `(${errors.length} errors)` : ''} ${shotInfo.totalMs}ms`);
      await page.close();
     } catch (e) {
      report.shots[shot] = { failed: String(e).slice(0, 300) };
      console.log(`[capture] ${shot}: FAILED ${String(e).slice(0, 120)}`);
     }
    }
  } finally {
    await browser.close();
    server.proc.kill();
  }
  fs.writeFileSync(path.join(out, 'capture.json'), JSON.stringify(report, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
