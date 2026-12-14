// Performance probe. node tools/perf.mjs [--root dir] [--json out.json]
// Measures real RAF frame rate + per-frame CPU (simulate+submit) time + draw calls/triangles for:
//   desktop-1080p (q=high, 1920x1080, dpr1) and mobile-emu (q=med, 390x844 @dpr3, touch UA).
// NOTE: in this container WebGL runs on SwiftShader (CPU rasterizer, no GPU). FPS here is a
// relative indicator only; it is NOT a measurement of real desktop GPUs or real phones.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './capture.mjs';
const require = createRequire(import.meta.url);
let pw; for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { pw = require(id); break; } catch {} }
const { chromium, devices } = pw;

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const root = path.resolve(args.root || process.cwd());
const server = await startServer(root);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = { env: { renderer: null, cpu: `${(await import('node:os')).cpus()[0].model} x${(await import('node:os')).cpus().length}`, note: 'SwiftShader software WebGL in a headless cloud container; no GPU' }, runs: [] };
const profiles = [
  { name: 'desktop-1080p-high', ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, q: 'high' },
  { name: 'mobile-emu-med', ctx: { ...devices['Pixel 7'] }, q: 'med' },
];
try {
  for (const prof of profiles) {
    const context = await browser.newContext(prof.ctx);
    const page = await context.newPage();
    await page.goto(`${server.url}?shot=run&q=${prof.q}`);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 180000 });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => new Promise((res) => {
      const g = window.__game; const gl = g.ctx.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
      let frames = 0; const t0 = performance.now(); const dts = [];
      let last = t0;
      const tick = (now) => { frames++; dts.push(now - last); last = now; if (now - t0 < 5000) requestAnimationFrame(tick); else {
        // CPU cost of one simulate+render submit, timed synchronously (includes SwiftShader raster when it blocks).
        const c0 = performance.now(); for (let i = 0; i < 10; i++) g.step(1); const stepMs = (performance.now() - c0) / 10;
        dts.sort((a, b) => a - b);
        res({ rendererName, fps: frames / ((now - t0) / 1000), p50: dts[Math.floor(dts.length * 0.5)], p95: dts[Math.floor(dts.length * 0.95)], stepMs, size: [innerWidth, innerHeight, devicePixelRatio], drawSize: [g.ctx.renderer.domElement.width, g.ctx.renderer.domElement.height], quality: g.ctx.quality.tier, stats: g.stats() });
      } };
      requestAnimationFrame(tick);
    }));
    results.env.renderer = r.rendererName;
    results.runs.push({ profile: prof.name, ...r });
    console.log(`[perf] ${prof.name}: ${r.fps.toFixed(1)} fps (p50 ${r.p50.toFixed(1)}ms, p95 ${r.p95.toFixed(1)}ms) step ${r.stepMs.toFixed(1)}ms draw ${r.drawSize.join('x')} calls ${r.stats.calls} tris ${r.stats.triangles}`);
    await context.close();
  }
} finally { await browser.close(); server.proc.kill(); }
if (args.json) fs.writeFileSync(args.json, JSON.stringify(results, null, 2));
