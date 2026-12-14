// Generate docs/status.html from docs/rounds.json (+ docs/captures/best/*, docs/perf.json, docs/smoke.json).
// node tools/status.mjs
import fs from 'node:fs';
import path from 'node:path';

const docs = path.resolve('docs');
const rounds = fs.existsSync(path.join(docs, 'rounds.json')) ? JSON.parse(fs.readFileSync(path.join(docs, 'rounds.json'), 'utf8')) : { tracks: [], rounds: [], open: [], next: [] };
const perf = fs.existsSync(path.join(docs, 'perf.json')) ? JSON.parse(fs.readFileSync(path.join(docs, 'perf.json'), 'utf8')) : null;
const smoke = fs.existsSync(path.join(docs, 'smoke.json')) ? JSON.parse(fs.readFileSync(path.join(docs, 'smoke.json'), 'utf8')) : null;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const bestDir = path.join(docs, 'captures', 'best');
const best = fs.existsSync(bestDir) ? fs.readdirSync(bestDir).filter((f) => f.endsWith('.png')).sort() : [];

const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>흑일의 기사 — status</title>
<style>
body{margin:0;background:#0d0f16;color:#e9e1cc;font:14px/1.55 system-ui,"Noto Sans KR",sans-serif}
main{max-width:1200px;margin:0 auto;padding:24px}
h1{font:600 26px serif;color:#e8c77a;margin:0 0 4px}h2{color:#e8c77a;border-bottom:1px solid #2a2f40;padding-bottom:4px;margin-top:36px}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #2a2f40;padding:6px 8px;vertical-align:top;text-align:left}th{background:#161a26}
.win{color:#7fe0b0}.lose{color:#e08080}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:12px}
figure{margin:0;background:#151926;padding:6px;border-radius:4px}figure img{width:100%;display:block}figcaption{font-size:12px;color:#a9a18c;margin-top:4px}
.muted{color:#8d8a80}code{background:#1b2030;padding:1px 4px;border-radius:3px}
</style></head><body><main>
<h1>흑일의 기사 — Knight of the Black Sun</h1>
<div class="muted">Generated ${new Date().toISOString()} · see also docs/workbench.md</div>

<h2>Tracks</h2>
<table><tr><th>Track</th><th>Goal</th><th>Current best</th><th>Rounds</th><th>Status</th></tr>
${rounds.tracks.map((t) => `<tr><td>${esc(t.id)}</td><td>${esc(t.goal)}</td><td>${esc(t.best)}</td><td>${esc(t.rounds)}</td><td>${esc(t.status)}</td></tr>`).join('')}
</table>

<h2>Current best — real captures</h2>
<div class="grid">${best.map((f) => `<figure><img src="captures/best/${f}" loading="lazy"><figcaption>${esc(f)}</figcaption></figure>`).join('')}</div>

<h2>Judging rounds (blind A/B)</h2>
<table><tr><th>#</th><th>Track</th><th>Candidate vs best</th><th>Critic verdict</th><th>Smoke</th><th>Decision</th><th>Largest gap → next brief</th></tr>
${rounds.rounds.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.track)}</td><td>${esc(r.candidate)}<br><span class="muted">vs ${esc(r.against)}</span></td><td>${esc(r.verdict)}</td><td>${esc(r.smoke)}</td><td class="${r.accepted ? 'win' : 'lose'}">${r.accepted ? 'ACCEPTED' : 'REJECTED'}</td><td>${esc(r.gap)}</td></tr>`).join('')}
</table>

<h2>Open problems</h2><ul>${rounds.open.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
<h2>Next</h2><ul>${rounds.next.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>

<h2>Functional checks (tools/smoke.mjs)</h2>
${smoke ? `<table><tr><th>Check</th><th>Result</th><th>Detail</th></tr>${smoke.checks.map((c) => `<tr><td>${esc(c.name)}</td><td class="${c.pass ? 'win' : 'lose'}">${c.pass ? 'PASS' : 'FAIL'}</td><td>${esc(c.detail)}</td></tr>`).join('')}</table>` : '<p class="muted">not run</p>'}

<h2>Performance (tools/perf.mjs)</h2>
${perf ? `<p class="muted">Environment: ${esc(perf.env.cpu)} · ${esc(perf.env.renderer)} · ${esc(perf.env.note)}</p>
<table><tr><th>Profile</th><th>Draw size</th><th>FPS (SwiftShader)</th><th>p95 ms</th><th>JS step ms</th><th>Draw calls</th><th>Triangles</th></tr>
${perf.runs.map((r) => `<tr><td>${esc(r.profile)}</td><td>${r.drawSize.join('×')}</td><td>${r.fps.toFixed(1)}</td><td>${r.p95.toFixed(1)}</td><td>${r.stepMs.toFixed(2)}</td><td>${r.stats.calls}</td><td>${r.stats.triangles.toLocaleString()}</td></tr>`).join('')}</table>
<p><b>Targets:</b> desktop 1080p 60 fps, mobile real device 30 fps. <b>Not verifiable here</b>: no GPU and no physical phone; numbers above are software-rasterized.</p>` : '<p class="muted">not run</p>'}
</main></body></html>`;
fs.writeFileSync(path.join(docs, 'status.html'), html);
console.log('wrote docs/status.html');
