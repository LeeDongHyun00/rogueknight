// Perf HUD (RENDER track). createPerfHud(ctx) -> { begin(), end(), el }; main.js mounts el with ?perf=1.
// Shows FPS, frame interval avg/p95, CPU ms (simulate+submit), internal render scale,
// draw calls (scene + post), triangles, tier. Text refreshes 4×/s to keep DOM cost negligible.

export function createPerfHud(ctx) {
  const el = document.createElement('div');
  el.id = 'perf-hud';
  el.style.cssText = [
    'position:fixed', 'top:max(6px, env(safe-area-inset-top))', 'left:max(6px, env(safe-area-inset-left))', 'z-index:40',
    'pointer-events:none', 'font:10px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    'color:#e8dcc0', 'background:rgba(8,9,14,0.55)', 'padding:4px 6px', 'border-radius:3px',
    'white-space:pre', 'letter-spacing:0.02em', 'opacity:0.85',
  ].join(';');
  el.textContent = 'perf…';

  const N = 240;
  const intervals = new Float32Array(N);
  const cpu = new Float32Array(N);
  let n = 0, idx = 0, lastBegin = 0, t0 = 0, lastPaint = 0;

  function begin() {
    const now = performance.now();
    if (lastBegin) {
      const d = now - lastBegin;
      if (d < 500) { intervals[idx] = d; n = Math.min(N, n + 1); }
    }
    lastBegin = now;
    t0 = now;
  }

  function end() {
    const now = performance.now();
    cpu[idx] = now - t0;
    idx = (idx + 1) % N;
    if (now - lastPaint < 250 || n < 2) return;
    lastPaint = now;
    const arr = Array.from(intervals.subarray(0, n)).sort((a, b) => a - b);
    const avg = arr.reduce((a, b) => a + b, 0) / n;
    const p95 = arr[Math.min(n - 1, Math.floor(n * 0.95))];
    let cpuAvg = 0; for (let i = 0; i < n; i++) cpuAvg += cpu[i]; cpuAvg /= n;
    const info = ctx.renderer.info.render;
    const rs = ctx.renderStats || {};
    const q = ctx.quality || {};
    const k = (x) => (x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'k' : String(x));
    el.textContent =
      `${(1000 / avg).toFixed(0).padStart(3)} fps  ${q.tier || '?'}${q.isMobile ? ' mob' : ''}  →${q.targetFps || '?'}\n` +
      `${avg.toFixed(1)} avg ${p95.toFixed(1)} p95 ms  cpu ${cpuAvg.toFixed(1)}\n` +
      `scale ${(rs.scale ?? 1).toFixed(2)}  dpr ${(ctx.renderer.getPixelRatio()).toFixed(2)}\n` +
      `calls ${info.calls} (scene ${rs.sceneCalls ?? '?'})  tris ${k(info.triangles)}`;
  }

  return { begin, end, el };
}
