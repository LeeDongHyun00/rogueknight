// Small procedural canvas textures for props (granite, giwa roof tiles, dancheong, pine bark, ashlar).
import * as THREE from 'three';
import { vnoise, fbm } from './noise.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function finish(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function noiseFill(g, w, h, fn) {
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b] = fn(x, y);
    const k = (y * w + x) * 4;
    img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
// tileable value noise (period p)
function tnoise(x, y, p) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const s = (v) => v * v * (3 - 2 * v);
  const h = (a, b) => { const aa = ((a % p) + p) % p, bb = ((b % p) + p) % p; return vnoise(aa * 1.0001 + 0.5, bb * 1.0001 + 0.5); };
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  const u = s(fx), v = s(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tfbm(x, y, p, oct = 4) {
  let s = 0, a = 0.5, n = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += a * tnoise(x * f, y * f, p * f); n += a; a *= 0.5; f *= 2; }
  return s / n;
}

export function graniteTexture() {
  const S = 256;
  const [c, g] = canvas(S, S);
  noiseFill(g, S, S, (x, y) => {
    const n = tfbm(x / 32, y / 32, 8, 4);
    const speck = vnoise(x * 1.7, y * 1.7);
    let v = 118 + (n - 0.5) * 70;
    if (speck > 0.82) v -= 45; else if (speck < 0.1) v += 30;
    return [v * 1.02, v, v * 0.95];
  });
  return finish(c);
}

export function ashlarTexture() {
  const W = 512, H = 256;
  const [c, g] = canvas(W, H);
  noiseFill(g, W, H, (x, y) => {
    const n = tfbm(x / 40, y / 40, 12.8, 4);
    const v = 112 + (n - 0.5) * 60 + (vnoise(x * 1.3, y * 1.3) - 0.5) * 22;
    return [v * 1.03, v, v * 0.94];
  });
  // block courses
  g.strokeStyle = 'rgba(30,28,26,0.85)';
  g.lineWidth = 3;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const y = (r * H) / rows;
    g.beginPath(); g.moveTo(0, y + 1.5); g.lineTo(W, y + 1.5); g.stroke();
    let x = r % 2 ? 0 : 60;
    const seed = r * 13;
    for (let k = 0; x < W + 10; k++) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + H / rows); g.stroke();
      x += 110 + vnoise(seed + k * 3.1, 0.5) * 90;
    }
  }
  return finish(c);
}

export function rubbleTexture() {
  // dol-dam: rounded field stones in clay mortar
  const S = 512;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#5a4c3a'; g.fillRect(0, 0, S, S);
  let k = 0;
  for (let y = -20; y < S + 20; y += 46) {
    for (let x = -30 + (k++ % 2) * 30; x < S + 30; x += 62) {
      const rx = 26 + vnoise(x, y) * 14, ry = 18 + vnoise(y, x) * 8;
      const v = 95 + vnoise(x * 0.3, y * 0.3) * 70;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        g.fillStyle = `rgb(${v + 6},${v + 2},${v - 6})`;
        g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, vnoise(x, 7) - 0.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,250,235,0.10)';
        g.beginPath(); g.ellipse(x + dx - 4, y + dy - 5, rx * 0.6, ry * 0.5, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  return finish(c);
}

export function tileTexture() {
  // giwa: convex cover-tile ridges running down the slope (u across, v down the slope)
  const W = 256, H = 256;
  const [c, g] = canvas(W, H);
  noiseFill(g, W, H, (x, y) => {
    const u = (x / W) * 8; // 8 tile rows per texture width
    const f = u - Math.floor(u);
    const ridge = Math.pow(Math.max(0, Math.sin(f * Math.PI)), 0.6);
    const gap = f < 0.12 || f > 0.88 ? 0.45 : 1.0;
    const lap = ((y / H) * 6) % 1; // overlapping courses
    const lapShade = 0.82 + 0.18 * Math.min(1, lap * 3);
    const n = vnoise(x * 0.2, y * 0.2) * 0.15 + 0.85;
    const v = (46 + 50 * ridge) * gap * lapShade * n;
    return [v * 0.95, v * 1.0, v * 1.08];
  });
  return finish(c);
}

export function dancheongTexture() {
  // Beam band: green body, meori-cho (end motifs) with blue/red/white/ochre bands, lotus roundel.
  const W = 512, H = 128;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#2f6b55'; g.fillRect(0, 0, W, H);
  // borders
  g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, W, 6); g.fillRect(0, H - 6, W, 6);
  g.fillStyle = '#8e2b22'; g.fillRect(0, 6, W, 6); g.fillRect(0, H - 12, W, 6);
  // meori-cho at both ends of the repeat
  const motif = (cx) => {
    const bands = ['#2b4f7a', '#e8dcc0', '#8e2b22', '#c9a14e', '#2b4f7a', '#e8dcc0'];
    bands.forEach((col, i) => { g.fillStyle = col; g.fillRect(cx - 70 + i * 10, 12, 8, H - 24); });
    // lotus roundel
    g.save(); g.translate(cx + 20, H / 2);
    for (let r = 44; r > 6; r -= 9) {
      g.fillStyle = ['#e8dcc0', '#8e2b22', '#2b4f7a', '#c9a14e', '#e8dcc0'][Math.round((44 - r) / 9) % 5];
      g.beginPath();
      for (let a = 0; a <= 16; a++) { const th = (a / 16) * Math.PI * 2; const rr = r * (a % 2 ? 0.86 : 1); g.lineTo(Math.cos(th) * rr * 0.9, Math.sin(th) * rr * 0.9); }
      g.fill();
    }
    g.restore();
    bands.slice().reverse().forEach((col, i) => { g.fillStyle = col; g.fillRect(cx + 76 + i * 10, 12, 8, H - 24); });
  };
  motif(110);
  motif(W - 120);
  // fine white line pattern in the green body
  g.strokeStyle = 'rgba(232,220,192,0.5)'; g.lineWidth = 2;
  for (let x = 250; x < 300; x += 10) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x, H - 16); g.stroke(); }
  return finish(c);
}

export function barkTexture() {
  // Korean red pine: plated bark, grey-brown at the base, orange-red higher up (v = height)
  const W = 128, H = 256;
  const [c, g] = canvas(W, H);
  noiseFill(g, W, H, (x, y) => {
    const n = tfbm(x / 16, y / 32, 8, 3);
    const plate = Math.abs(Math.sin((x / W) * Math.PI * 10 + n * 4)) * Math.abs(Math.sin((y / H) * Math.PI * 14 + n * 3));
    const t = 1 - y / H; // 0 bottom .. 1 top (canvas y down -> flipY maps v=1 to top)
    const r = 70 + t * 95, gg = 52 + t * 38, b = 42 + t * 10;
    const k = 0.6 + 0.5 * plate + (n - 0.5) * 0.3;
    return [r * k, gg * k, b * k];
  });
  return finish(c);
}

export function woodTexture() {
  const W = 64, H = 256;
  const [c, g] = canvas(W, H);
  noiseFill(g, W, H, (x, y) => {
    const n = fbm(x * 0.5, y * 0.03, 3);
    const v = 0.85 + (n - 0.5) * 0.35;
    return [142 * v, 43 * v, 34 * v];
  });
  return finish(c);
}
