// Functional regression check. node tools/smoke.mjs [--root dir] [--json out.json]
// Exits 1 on failure. Checks: boots without errors/fallbacks, idle/walk/run/stop state machine,
// player actually moves, camera follows at a sane distance and stays above ground, and (if the
// game layer exists) its own self-test `window.__game.game.selfTest?.()`.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './capture.mjs';
const require = createRequire(import.meta.url);
let chromium; for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { ({ chromium } = require(id)); break; } catch {} }

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const root = path.resolve(args.root || process.cwd());
const checks = [];
const ok = (name, pass, detail = '') => { checks.push({ name, pass: !!pass, detail }); };

const server = await startServer(root);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const run = async (shot, fn) => {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[fallback]') || m.text().includes('not loaded')) errors.push(m.text().slice(0, 300)); });
    await page.goto(`${server.url}?capture=1&shot=${shot}&q=med`);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 600000 });
    const r = await fn(page);
    const fb = await page.evaluate(() => ({ fallbacks: window.__game.fallbacks || [], game: !!window.__game.game }));
    if (fb.fallbacks.length) errors.push('fallbacks: ' + fb.fallbacks.join(','));
    if (!fb.game) errors.push('game layer not loaded (__game.game is null)');
    ok(`${shot}: no console errors / fallbacks`, errors.length === 0, errors.slice(0, 5).join(' | '));
    await page.close();
    return r;
  };
  const sample = (page, frames) => page.evaluate((n) => {
    const g = window.__game; g.step(n);
    const p = g.player.position, c = g.ctx.camera.position;
    return { t: g.ctx.time, state: g.player.state, speed: g.player.speed, x: p.x, y: p.y, z: p.z, camDist: c.distanceTo(p), camAbove: c.y - g.world.heightAt(c.x, c.z) };
  }, frames);

  await run('hero_back', async (page) => {
    const s = await sample(page, 60);
    ok('idle: state idle & stationary', s.state === 'idle' && s.speed < 0.05, JSON.stringify(s));
  });
  await run('walk', async (page) => {
    const a = await sample(page, 30), b = await sample(page, 90);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    ok('walk: state walk', b.state === 'walk', b.state);
    ok('walk: moves 1.5–4.5 m in 1.5 s', d > 1.5 && d < 4.5, d.toFixed(2));
    ok('walk: camera 2.5–9 m from player', b.camDist > 2.5 && b.camDist < 9, b.camDist.toFixed(2));
    ok('walk: camera above ground', b.camAbove > 0.3, b.camAbove.toFixed(2));
  });
  await run('run', async (page) => {
    const a = await sample(page, 90), b = await sample(page, 60);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    ok('run: state run', b.state === 'run', b.state);
    ok('run: moves 3.5–9 m in 1 s', d > 3.5 && d < 9, d.toFixed(2));
    ok('run: camera 2.5–10 m from player', b.camDist > 2.5 && b.camDist < 10, b.camDist.toFixed(2));
  });
  await run('stop', async (page) => {
    const a = await sample(page, 156); // t=2.6 still running
    const b = await sample(page, 30);
    const c = await sample(page, 120);
    ok('stop: was running', a.state === 'run', a.state);
    ok('stop: decelerating within 0.5 s', b.speed < a.speed * 0.8, `${a.speed.toFixed(2)} -> ${b.speed.toFixed(2)}`);
    ok('stop: settled to idle within 2.5 s', c.state === 'idle' && c.speed < 0.05, JSON.stringify(c));
  });
  await run('orbit', async (page) => {
    const y0 = await page.evaluate(() => window.__game.cam.yaw);
    await sample(page, 150);
    const y1 = await page.evaluate(() => window.__game.cam.yaw);
    ok('orbit: look input rotates camera', Math.abs(y1 - y0) > 0.3, `${y0.toFixed(2)} -> ${y1.toFixed(2)}`);
  });
  const selfTest = await run('hero_back', async (page) => page.evaluate(async () => (window.__game.game?.selfTest ? await window.__game.game.selfTest() : null)));
  if (selfTest) for (const c of selfTest) ok(`game: ${c.name}`, c.pass, c.detail || '');
} finally {
  await browser.close();
  server.proc.kill();
}
const failed = checks.filter((c) => !c.pass);
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.detail && !c.pass ? '  — ' + c.detail : ''}`);
console.log(`${checks.length - failed.length}/${checks.length} passed`);
if (args.json) fs.writeFileSync(args.json, JSON.stringify({ root, checks }, null, 2));
process.exit(failed.length ? 1 : 0);
