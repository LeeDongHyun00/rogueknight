// Shared helpers for the lead-owned QA tools (tools/qa/*). Builders may run these, never edit them.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../capture.mjs';

const require = createRequire(import.meta.url);
let chromium;
for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { ({ chromium } = require(id)); break; } catch {} }

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SWIFTSHADER = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// --flag value | --flag (boolean)
export function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[a.slice(2)] = next; i++; } else out[a.slice(2)] = true;
  }
  return out;
}

// Boot the game in deterministic capture mode and return { page, errors, close }.
// query: extra URL params (shot, q, ...). Server/browser can be shared across calls via `env`.
export async function openGame({ root = REPO, query = {}, size = '480x270', env = null, timeout = 600000 } = {}) {
  const own = !env;
  if (!env) env = await launch(root);
  const [W, H] = String(size).split('x').map(Number);
  const page = await env.browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[fallback]')) errors.push(m.type() + ': ' + m.text().slice(0, 300)); });
  const qs = new URLSearchParams({ capture: '1', q: 'low', ...query }).toString();
  const t0 = Date.now();
  await page.goto(`${env.server.url}?${qs}`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout });
  const loadMs = Date.now() - t0;
  return {
    page, errors, loadMs, env,
    async close() { await page.close(); if (own) await env.close(); },
  };
}

export async function launch(root = REPO) {
  if (!chromium) throw new Error('playwright not found (tried node resolution and /opt/node-tools)');
  const server = await startServer(root);
  const browser = await chromium.launch({ args: SWIFTSHADER });
  return { server, browser, async close() { await browser.close(); server.proc.kill(); } };
}

// ---------------------------------------------------------------- stats
export function quantile(arr, q) {
  if (!arr.length) return null;
  const s = Float64Array.from(arr).sort();
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export const median = (a) => quantile(a, 0.5);
export const p95 = (a) => quantile(a, 0.95);
export const max = (a) => (a.length ? a.reduce((m, v) => (v > m ? v : m), -Infinity) : null);
export const r2 = (v, d = 2) => (v == null || !Number.isFinite(v) ? v : Number(v.toFixed(d)));
export const pf = (pass) => (pass ? 'PASS' : 'FAIL');

export function writeJson(file, data) {
  if (!file) return;
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
}

export function table(rows, cols) {
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  const line = (r) => cols.map((c, i) => String(r[c] ?? '').padEnd(w[i])).join('  ');
  return [line(Object.fromEntries(cols.map((c) => [c, c]))), w.map((n) => '-'.repeat(n)).join('  '), ...rows.map(line)].join('\n');
}
