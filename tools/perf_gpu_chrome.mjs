// Real-GPU FPS probe for a local desktop (Windows paths). Launches the installed Google Chrome, drives it
// over CDP (no Playwright), 1920x1080 @dpr1, waits 10 s after ready, samples RAF frame times.
// Usage: node tools/perf_gpu_chrome.mjs "http://localhost:5199/?shot=combat&q=high" <tmpUserDataDir> [seconds=20]
// Needs `npm run dev -- --port 5199` running. Prints JSON: avgFps, low1Fps (mean of slowest 1% frames), p50/p99/max ms.
import { spawn } from 'node:child_process';
const [url, udd, secs = '20'] = process.argv.slice(2);
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9333;
const chrome = spawn(CHROME, [`--remote-debugging-port=${port}`, `--user-data-dir=${udd}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1920,1080', '--window-position=0,0', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
try {
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.bringToFront');
  await send('Page.navigate', { url });
  for (let i = 0; i < 600; i++) { if (await evalJs('!!(window.__game && window.__game.ready)').catch(() => false)) break; await sleep(500); }
  await sleep(10000);
  const r = await evalJs(`new Promise((res) => {
    const g = window.__game; const gl = g.ctx.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
    const dts = []; const t0 = performance.now(); let last = t0;
    const tick = (now) => { dts.push(now - last); last = now; if (now - t0 < ${Number(secs) * 1000}) requestAnimationFrame(tick); else {
      dts.shift(); const total = dts.reduce((a, b) => a + b, 0); const avg = 1000 * dts.length / total;
      const sorted = [...dts].sort((a, b) => b - a); const n = Math.max(1, Math.floor(dts.length * 0.01));
      const low1 = 1000 / (sorted.slice(0, n).reduce((a, b) => a + b, 0) / n);
      const asc = [...dts].sort((a, b) => a - b);
      res({ renderer, frames: dts.length, seconds: total / 1000, avgFps: avg, low1Fps: low1, p50: asc[Math.floor(asc.length*0.5)], p99: asc[Math.floor(asc.length*0.99)], maxMs: asc[asc.length-1],
        size: [innerWidth, innerHeight, devicePixelRatio], drawSize: [g.ctx.renderer.domElement.width, g.ctx.renderer.domElement.height], quality: g.ctx.quality.tier, stats: g.stats(), ua: navigator.userAgent });
    } };
    requestAnimationFrame(tick);
  })`);
  console.log(JSON.stringify(r, null, 2));
} finally { ws.close(); chrome.kill(); }
process.exit(0);
