# Knight of the Black Sun (흑일의 기사) — procedural character builder.
#
# Fully re-runnable. Builds textures (numpy), meshes, armature, skin weights, materials and
# animation actions, saves blender/knight.blend (editable source) and exports public/assets/knight.glb.
#
#   Full rebuild:   blender -b -P blender/build_knight.py
#   Re-export only: blender -b blender/knight.blend -P blender/build_knight.py -- --export-only
#   Options after `--`:
#     --export-only     export the GLB from the currently open .blend (after hand edits)
#     --no-export       build + save the .blend but skip the GLB
#     --preview DIR     also render Cycles preview stills (front/back/side) into DIR
#
# Conventions: metres, Z up, the knight faces -Y in Blender (Blender's "front" view), which the
# glTF exporter maps to +Z in three.js. Feet at the origin, ~1.88 m to the helmet apex.
# Clip phase convention: Walk/Run phase 0 = left heel strike. All clips are in place.

import bpy, bmesh, math, os, sys, json, struct, time
from bisect import bisect_right
import numpy as np
from mathutils import Vector, Matrix, Quaternion

T0 = time.time()


def log(*a):
    print('[knight %5.1fs]' % (time.time() - T0), *a, flush=True)


def _script_path():
    try:
        return os.path.abspath(__file__)
    except NameError:
        pass
    for i, a in enumerate(sys.argv):
        if a in ('-P', '--python') and i + 1 < len(sys.argv):
            return os.path.abspath(sys.argv[i + 1])
    return os.path.abspath('blender/build_knight.py')


HERE = os.path.dirname(_script_path())
ROOT = os.path.dirname(HERE)
TEX_DIR = os.path.join(HERE, 'textures')
BLEND_PATH = os.path.join(HERE, 'knight.blend')
GLB_PATH = os.path.join(ROOT, 'public', 'assets', 'knight.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FPS = 60
D2R = math.pi / 180.0


def has_arg(n):
    return n in ARGS


def arg_val(n, default=None):
    return ARGS[ARGS.index(n) + 1] if n in ARGS and ARGS.index(n) + 1 < len(ARGS) else default


def clamp(x, a, b):
    return a if x < a else b if x > b else x


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def interp_keys(keys, x):
    """Cubic Hermite (Catmull-Rom style, non-uniform knots) through [(x, value_or_tuple), ...]."""
    xs = [k[0] for k in keys]
    vals = [np.atleast_1d(np.array(k[1], dtype=float)) for k in keys]
    scalar = np.ndim(keys[0][1]) == 0
    if x <= xs[0]:
        r = vals[0]
    elif x >= xs[-1]:
        r = vals[-1]
    else:
        i = bisect_right(xs, x) - 1
        x0, x1 = xs[i], xs[i + 1]
        h = x1 - x0
        t = (x - x0) / h
        p0, p1 = vals[i], vals[i + 1]
        m0 = (vals[i + 1] - vals[i - 1]) / (xs[i + 1] - xs[i - 1]) if i > 0 else (p1 - p0) / h
        m1 = (vals[i + 2] - vals[i]) / (xs[i + 2] - xs[i]) if i + 2 < len(xs) else (p1 - p0) / h
        t2, t3 = t * t, t * t * t
        r = (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * h * m1
    return float(r[0]) if scalar else r


# =============================================================================================
# Texture atlases (generated with numpy, deterministic)
# =============================================================================================
# Armor atlas regions (u0, v0, u1, v1) — Blender UV space (v up).
A_STEEL = (0.0, 0.5, 0.5, 1.0)
A_ENGR = (0.5, 0.5, 1.0, 1.0)
A_LEATHER = (0.0, 0.0, 0.5, 0.5)
A_LAMEL = (0.5, 0.25, 0.75, 0.5)
A_DARK = (0.75, 0.25, 1.0, 0.5)
A_JADE = (0.5, 0.0, 0.625, 0.125)
A_LACQ = (0.625, 0.0, 0.75, 0.125)
A_CORD = (0.5, 0.125, 0.625, 0.25)
A_BLUE = (0.625, 0.125, 0.75, 0.25)
A_GOLDT = (0.75, 0.0, 1.0, 0.125)
A_BLADE = (0.75, 0.125, 1.0, 0.25)
# Cloth atlas regions
C_CAPE = (0.0, 0.0, 0.5, 1.0)
C_SCARF = (0.5, 0.5, 1.0, 1.0)
C_SKIRT = (0.5, 0.25, 1.0, 0.5)
C_TROUS = (0.5, 0.0, 1.0, 0.25)
NOTEX = (0.0, 0.0, 0.0, 0.0)


def inset(rect, px=3, size=1024):
    e = px / size
    return (rect[0] + e, rect[1] + e, rect[2] - e, rect[3] - e)


def value_noise(h, w, cell, rng, octaves=1, persistence=0.5):
    out = np.zeros((h, w), np.float32)
    amp, tot, c = 1.0, 0.0, float(cell)
    for _ in range(octaves):
        gh, gw = int(np.ceil(h / c)) + 2, int(np.ceil(w / c)) + 2
        g = rng.random((gh, gw)).astype(np.float32)
        ys, xs = np.arange(h) / c, np.arange(w) / c
        y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
        fy, fx = ys - y0, xs - x0
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a, b = g[y0][:, x0], g[y0][:, x0 + 1]
        cc, d = g[y0 + 1][:, x0], g[y0 + 1][:, x0 + 1]
        top = a + (b - a) * fx[None, :]
        bot = cc + (d - cc) * fx[None, :]
        out += amp * (top + (bot - top) * fy[:, None])
        tot += amp
        amp *= persistence
        c = max(1.0, c / 2)
    return out / tot


def voronoi_f1(h, w, cell, rng):
    gh, gw = h // cell + 4, w // cell + 4
    jit = rng.random((gh, gw, 2)).astype(np.float32)
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    cy, cx = (ys // cell).astype(int), (xs // cell).astype(int)
    best = np.full((h, w), 1e9, np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gy, gx = cy + dy, cx + dx
            j = jit[gy + 1, gx + 1]
            py, px = (gy + j[..., 0]) * cell, (gx + j[..., 1]) * cell
            best = np.minimum(best, np.hypot(ys - py, xs - px))
    return best / cell


class Canvas:
    """Anti-aliased coverage mask; x = column, y = row (row 0 = bottom, matching Blender pixels)."""

    def __init__(self, h, w):
        self.h, self.w = h, w
        self.m = np.zeros((h, w), np.float32)

    def _box(self, x0, x1, y0, y1):
        xa, xb = max(0, int(math.floor(x0))), min(self.w - 1, int(math.ceil(x1)))
        ya, yb = max(0, int(math.floor(y0))), min(self.h - 1, int(math.ceil(y1)))
        if xa > xb or ya > yb:
            return None
        ys, xs = np.mgrid[ya:yb + 1, xa:xb + 1].astype(np.float32)
        return ya, yb, xa, xb, ys, xs

    def seg(self, x0, y0, x1, y1, width, soft=0.8):
        r = width / 2 + soft + 1
        b = self._box(min(x0, x1) - r, max(x0, x1) + r, min(y0, y1) - r, max(y0, y1) + r)
        if b is None:
            return
        ya, yb, xa, xb, ys, xs = b
        dx, dy = x1 - x0, y1 - y0
        L2 = dx * dx + dy * dy + 1e-9
        t = np.clip(((xs - x0) * dx + (ys - y0) * dy) / L2, 0, 1)
        d = np.hypot(xs - (x0 + t * dx), ys - (y0 + t * dy))
        v = np.clip((width / 2 - d) / soft + 0.5, 0, 1)
        sl = self.m[ya:yb + 1, xa:xb + 1]
        np.maximum(sl, v, out=sl)

    def poly(self, pts, width, taper=None):
        n = len(pts)
        for i in range(n - 1):
            w = width
            if taper is not None:
                w = width * lerp(taper[0], taper[1], (i + 0.5) / max(1, n - 1))
            self.seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w)

    def ellipse(self, cx, cy, rx, ry, ang=0.0, soft=0.8):
        r = max(rx, ry) + 2
        b = self._box(cx - r, cx + r, cy - r, cy + r)
        if b is None:
            return
        ya, yb, xa, xb, ys, xs = b
        c, s = math.cos(ang), math.sin(ang)
        lx = (xs - cx) * c + (ys - cy) * s
        ly = -(xs - cx) * s + (ys - cy) * c
        d = np.sqrt((lx / rx) ** 2 + (ly / ry) ** 2)
        v = np.clip((1 - d) * min(rx, ry) / soft + 0.5, 0, 1)
        sl = self.m[ya:yb + 1, xa:xb + 1]
        np.maximum(sl, v, out=sl)


def cloud_scroll(cv, cx, cy, size, flip=1, width=4.0, rot=0.0):
    """Korean cloud (구름) scroll: an outward spiral with a sweeping tail and a small counter-curl."""
    P = []
    n = 60
    for i in range(n):
        t = i / (n - 1)
        th = t * 2.6 * math.pi
        r = size * (0.05 + 0.30 * t)
        P.append((r * math.cos(th), r * math.sin(th)))
    lx, ly = P[-1]
    for i in range(1, 26):
        t = i / 25
        P.append((lx - size * 1.5 * t, ly - size * 0.45 * t + size * 0.28 * math.sin(math.pi * t)))
    ex, ey = P[-1]
    for i in range(1, 22):
        t = i / 21
        th = math.pi * 0.5 + t * 1.6 * math.pi
        r = size * 0.22 * (1 - 0.6 * t)
        P.append((ex + r * math.cos(th) - 0.0, ey + size * 0.22 - r * math.sin(th) - size * 0.22 + size * 0.0))
    c, s = math.cos(rot), math.sin(rot)
    Q = [(cx + flip * (x * c - y * s), cy + (x * s + y * c)) for x, y in P]
    cv.poly(Q, width, taper=(0.8, 1.15))


def barley(cv, x0, y0, ang, L, gw, width=2.0, grains=7, awn=True, curve=0.08):
    dx, dy = math.cos(ang), math.sin(ang)
    nx, ny = -dy, dx
    pts = []
    for i in range(13):
        t = i / 12
        bend = L * curve * t * t
        pts.append((x0 + dx * L * t + nx * bend, y0 + dy * L * t + ny * bend))
    cv.poly(pts, width)

    def at(t):
        bend = L * curve * t * t
        tx = dx + nx * 2 * curve * t
        ty = dy + ny * 2 * curve * t
        a = math.atan2(ty, tx)
        return x0 + dx * L * t + nx * bend, y0 + dy * L * t + ny * bend, a

    for k in range(grains):
        t = 0.42 + 0.55 * k / max(1, grains - 1)
        px, py, a = at(t)
        for side in (-1, 1):
            ga = a + side * 0.55
            gx, gy = px + math.cos(ga) * gw * 0.85, py + math.sin(ga) * gw * 0.85
            cv.ellipse(gx, gy, gw, gw * 0.42, ga)
            if awn:
                tx, ty = gx + math.cos(ga) * gw, gy + math.sin(ga) * gw
                aa = ga - side * 0.35
                cv.seg(tx, ty, tx + math.cos(aa) * gw * 2.2, ty + math.sin(aa) * gw * 2.2, max(1.0, width * 0.45))
    px, py, a = at(1.0)
    cv.ellipse(px + math.cos(a) * gw * 0.7, py + math.sin(a) * gw * 0.7, gw, gw * 0.42, a)


def height_to_normal(hgt, strength):
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return 0.5 + 0.5 * n


def rsl(rect, H, W):
    u0, v0, u1, v1 = rect
    return (slice(int(round(v0 * H)), int(round(v1 * H))), slice(int(round(u0 * W)), int(round(u1 * W))))


def irregular_weave_tone(h, w, p, rng):
    """Non-repeating tonal variation of a hand-loomed cloth: per-yarn-lot weft tone that drifts along the
    height, darker / faded warp streaks along the drop, and soft bleached patches. Returns a multiplier ~1."""
    ys = np.arange(h, dtype=np.float32)
    weft = value_noise(h, 1, p * 3, rng, 3)[:, 0] - 0.5            # yarn lots: uneven row tone
    rowj = rng.normal(0, 1, h // p + 2).astype(np.float32)[(ys // p).astype(int)] * 0.05
    hs = h // 24 + 3
    small = value_noise(hs, w, p * 2.5, rng, 2) - 0.5                # warp streaks, stretched vertically
    fy = ys / 24.0
    i0 = np.floor(fy).astype(int)
    f = (fy - i0)[:, None]
    streak = small[i0] * (1 - f) + small[i0 + 1] * f
    patch = value_noise(h, w, max(60, h // 6), rng, 2)
    blot = value_noise(h, w, p * 5, rng, 3)                        # isotropic coarse-yarn blotching
    # mostly isotropic (blotches, patches, per-thread jitter) so no band crosses another: no plaid
    t = 1 + 0.07 * weft[:, None] + 0.5 * rowj[:, None] + 0.12 * streak + 0.26 * (patch - 0.5) + 0.30 * (blot - 0.5)
    return np.clip(t, 0.55, 1.4).astype(np.float32)


def weave(h, w, p, rng, slub=0.3):
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    sn = value_noise(h, w, max(8, p * 6), rng, 2)
    xs = xs + (sn - 0.5) * p * 0.6
    tx, ty = xs / p, ys / p
    ix, iy = np.floor(tx).astype(int), np.floor(ty).astype(int)
    fx, fy = tx - ix, ty - iy
    rx = rng.random(ix.max() + 3).astype(np.float32)
    ry = rng.random(iy.max() + 3).astype(np.float32)
    px = np.sin(np.pi * fx) ** 0.7
    py = np.sin(np.pi * fy) ** 0.7
    over = ((ix + iy) % 2) == 0
    hgt = np.where(over, px * (0.75 + 0.25 * np.sin(np.pi * fy)), py * (0.75 + 0.25 * np.sin(np.pi * fx)))
    thick = np.where(over, rx[ix], ry[iy])
    hgt = hgt * (1 - slub + slub * thick)
    tid = np.where(over, rx[ix], ry[iy])
    return hgt.astype(np.float32), tid.astype(np.float32), over


def build_armor_textures(N=1024):
    rng = np.random.default_rng(1207)
    H = W = N
    col = np.zeros((H, W, 3), np.float32)
    rough = np.zeros((H, W), np.float32)
    metal = np.zeros((H, W), np.float32)
    hgt = np.zeros((H, W), np.float32)

    f1 = voronoi_f1(H, W, 18, rng)
    f2 = voronoi_f1(H, W, 41, rng)
    hammer = 0.6 * f1 ** 1.5 + 0.4 * f2 ** 1.5
    n1 = value_noise(H, W, 90, rng, 4)
    n2 = value_noise(H, W, 6, rng, 2)
    scr = Canvas(H, W)
    for _ in range(900):
        x, y = rng.random() * W, rng.random() * H
        a, L = rng.random() * math.pi, 4 + rng.random() * 22
        scr.seg(x, y, x + math.cos(a) * L, y + math.sin(a) * L, 0.9, 0.6)
    scratches = scr.m

    # --- blue-black hammered steel (base everywhere first)
    steel = np.array([0.21, 0.24, 0.32], np.float32)
    tarnish = np.array([0.30, 0.235, 0.18], np.float32)
    tm = np.clip((n1 - 0.56) * 2.5, 0, 0.45)[..., None]
    col[:] = steel * (0.82 + 0.36 * n1[..., None] - 0.12 * hammer[..., None]) * (1 - tm) + tarnish * tm
    col += scratches[..., None] * 0.12
    # worn patches: rubbed brighter and smoother; grime in the hammer dents
    rubbed = np.clip((value_noise(H, W, 45, rng, 3) - 0.55) * 3.0, 0, 1)
    col *= (1 + 0.35 * rubbed[..., None]) * (1 - 0.18 * hammer[..., None])
    rough[:] = 0.30 + 0.22 * n1 + 0.16 * hammer - 0.10 * scratches + 0.06 * n2 - 0.10 * rubbed
    metal[:] = 0.72
    hgt[:] = -hammer * 1.0 + n2 * 0.15 - scratches * 0.25

    gold = np.array([0.86, 0.66, 0.33], np.float32)

    def paint_gold(mask, sl, rgh=0.28, raise_=0.6):
        m = mask[..., None]
        col[sl] = col[sl] * (1 - m) + gold * (0.85 + 0.25 * n1[sl][..., None]) * m
        rough[sl] = rough[sl] * (1 - mask) + rgh * mask
        metal[sl] = metal[sl] * (1 - mask) + 1.0 * mask
        hgt[sl] = hgt[sl] + mask * raise_

    # --- engraved steel: gold border bands + cloud scrolls + barley
    sl = rsl(A_ENGR, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    cv = Canvas(h, w)
    cv.seg(0, 13, w, 13, 7)
    cv.seg(0, 27, w, 27, 3)
    cv.seg(0, h - 12, w, h - 12, 4)
    for (x, y, s, f, r) in ((120, 300, 62, 1, 0.2), (380, 170, 58, -1, -0.15), (300, 420, 50, 1, 2.6),
                           (90, 120, 46, -1, 3.0), (440, 400, 44, 1, 1.2), (230, 220, 40, -1, 0.9)):
        cloud_scroll(cv, x, y, s, f, 5.0, r)
    for (x, y, a, L) in ((250, 45, 1.25, 150), (470, 230, 2.0, 120), (30, 380, 0.6, 110), (180, 470, -0.3, 100)):
        barley(cv, x, y, a, L, 9, 3.0, 6)
    paint_gold(cv.m, sl)

    # --- lamellar plate: gold rim along bottom + top line + lacing holes
    sl = rsl(A_LAMEL, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    # one broad gold-lacquered rim along the lower edge only (thin gold frames on every small plate
    # read as dotted lines that shimmer at a distance); the other edges are worn bright steel, and an
    # engraved groove runs under the lacing holes
    ys_, xs_ = np.mgrid[0:h, 0:w].astype(np.float32)
    cv = Canvas(h, w)
    cv.seg(0, 15, w, 15, 16)
    wornrim = np.clip(1.25 - 0.9 * value_noise(h, w, 22, rng, 2), 0, 1)
    paint_gold(cv.m * wornrim, sl, 0.32, 0.45)
    ed = np.minimum(np.minimum(xs_, w - 1 - xs_), np.minimum(ys_, h - 1 - ys_))
    wear = np.clip(1 - ed / 14.0, 0, 1) ** 1.5 * (0.6 + 0.4 * value_noise(h, w, 10, rng, 2)) * (1 - cv.m)
    col[sl] = col[sl] * (1 + 0.85 * wear[..., None])
    rough[sl] = rough[sl] - 0.12 * wear
    hgt[sl] = hgt[sl] - 0.5 * np.clip(1 - ed / 6.0, 0, 1)
    gr = Canvas(h, w)
    gr.seg(18, h * 0.62, w - 18, h * 0.62, 3.0)
    col[sl] = col[sl] * (1 - 0.45 * gr.m[..., None])
    hgt[sl] = hgt[sl] - 0.7 * gr.m
    holes = Canvas(h, w)
    for x in (w * 0.3, w * 0.7):
        holes.ellipse(x, h * 0.78, 9, 9)
    col[sl] = col[sl] * (1 - holes.m[..., None] * 0.85) + np.array([0.12, 0.15, 0.33]) * holes.m[..., None] * 0.85
    hgt[sl] -= holes.m * 0.8
    rough[sl] += holes.m * 0.4
    metal[sl] -= holes.m * 0.9

    # --- leather
    sl = rsl(A_LEATHER, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    g = voronoi_f1(h, w, 5, rng)
    ln = value_noise(h, w, 40, rng, 3)
    col[sl] = np.array([0.105, 0.082, 0.068]) * (0.75 + 0.5 * ln[..., None]) * (0.9 + 0.2 * g[..., None])
    rough[sl] = 0.58 + 0.16 * ln + 0.08 * g
    metal[sl] = 0.0
    hgt[sl] = g * 0.35 + ln * 0.4
    # stitch lines along the v edges
    st = Canvas(h, w)
    for y in (18, h - 18):
        for x in range(0, w, 12):
            st.seg(x, y, x + 6, y, 2.0)
    col[sl] = col[sl] * (1 - st.m[..., None]) + np.array([0.32, 0.26, 0.18]) * st.m[..., None]
    hgt[sl] += st.m * 0.4

    # --- dark under-cloth
    sl = rsl(A_DARK, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    wh, tid, _ = weave(h, w, 4, rng)
    col[sl] = np.array([0.075, 0.085, 0.115]) * (0.8 + 0.4 * tid[..., None]) * (0.8 + 0.3 * wh[..., None])
    rough[sl] = 0.9
    metal[sl] = 0.0
    hgt[sl] = wh * 0.8

    # --- jade (pale, cloudy)
    sl = rsl(A_JADE, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    jn = value_noise(h, w, 24, rng, 4)
    c1, c2 = np.array([0.36, 0.70, 0.56]), np.array([0.70, 0.90, 0.80])
    t = np.clip(jn * 1.4 - 0.2, 0, 1)[..., None]
    col[sl] = c1 * (1 - t) + c2 * t
    rough[sl] = 0.14
    metal[sl] = 0.0
    hgt[sl] = 0.0

    # --- red-black lacquer (scabbard)
    sl = rsl(A_LACQ, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    ln = value_noise(h, w, 20, rng, 3)
    col[sl] = np.array([0.10, 0.035, 0.03]) * (0.8 + 0.4 * ln[..., None])
    rough[sl] = 0.22 + 0.1 * ln
    metal[sl] = 0.0
    hgt[sl] = ln * 0.1

    # --- braided cords
    for rect, c in ((A_CORD, (0.62, 0.07, 0.07)), (A_BLUE, (0.12, 0.16, 0.38))):
        sl = rsl(rect, H, W)
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        br = 0.5 + 0.5 * np.sin((xs + ys) * 0.55) * np.sin((xs - ys) * 0.55)
        col[sl] = np.array(c) * (0.55 + 0.7 * br[..., None])
        rough[sl] = 0.75
        metal[sl] = 0.0
        hgt[sl] = br * 0.8

    # --- engraved gold (fittings)
    sl = rsl(A_GOLDT, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    cv = Canvas(h, w)
    for (x, y, s, f) in ((60, 64, 30, 1), (190, 60, 28, -1)):
        cloud_scroll(cv, x, y, s, f, 3.0)
    gsl = col[sl]
    col[sl] = gold * (0.9 + 0.2 * n1[sl][..., None]) * (1 - 0.55 * cv.m[..., None])
    rough[sl] = 0.26 + 0.25 * cv.m
    metal[sl] = 1.0
    hgt[sl] = -cv.m * 0.6

    # --- polished blade steel (drawn hwando): bright, finely brushed along u, pale temper line
    sl = rsl(A_BLADE, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    brush = value_noise(h, w, 2, rng, 1)
    brush = 0.5 + 0.5 * np.sin(ys * 1.7 + brush * 6.0)
    hamon = np.clip(1 - np.abs((xs / w) - 0.5 - 0.06 * np.sin(ys / h * 40)) * 6, 0, 1)
    col[sl] = np.array([0.66, 0.68, 0.72]) * (0.9 + 0.08 * brush[..., None]) + 0.12 * hamon[..., None]
    rough[sl] = 0.16 + 0.06 * brush
    metal[sl] = 1.0
    hgt[sl] = brush * 0.05

    nrm = height_to_normal(hgt, 1.6)
    orm = np.stack([np.ones_like(rough), np.clip(rough, 0.04, 1), np.clip(metal, 0, 1)], -1)
    return np.clip(col, 0, 1), orm, nrm, hgt


CLOTH_EMBOSS = None


def build_cloth_textures(N=1024):
    rng = np.random.default_rng(1414)
    H = W = N
    col = np.zeros((H, W, 4), np.float32)
    col[..., 3] = 1.0
    rough = np.full((H, W), 0.9, np.float32)
    metal = np.zeros((H, W), np.float32)
    hgt = np.zeros((H, W), np.float32)
    gold = np.array([0.84, 0.63, 0.30], np.float32)

    def gold_thread(sl, mask, wh):
        m = mask[..., None]
        col[sl][..., :3] = col[sl][..., :3]  # noop (keep view semantics clear)
        c = col[sl]
        c[..., :3] = c[..., :3] * (1 - m) + gold * (0.7 + 0.45 * wh[..., None]) * m
        col[sl] = c
        rough[sl] = rough[sl] * (1 - mask) + 0.38 * mask
        metal[sl] = metal[sl] * (1 - mask) + 0.75 * mask
        hgt[sl] = hgt[sl] + mask * 0.9

    # ---------------- cape (512 x 1024): solid deep-crimson fine wool, gold-thread embroidery, ragged hem
    # The colour is one dyed cloth: no thread-group tone (that read as plaid / flannel). Only very soft,
    # large-scale dye unevenness, a wear gradient (duller, slightly desaturated and browner toward the
    # hem) and a fine 3 px twill weave in the normal / roughness. Detail comes from the folds (geometry)
    # and the raised gold embroidery.
    sl = rsl(C_CAPE, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    v = 1.0 - ys / h          # cape param: 0 top .. 1 bottom
    u = xs / w                # 0 right edge .. 1 left edge (cape u=-1..1)
    twill = 0.5 + 0.5 * np.sin((xs * 0.5 + ys) * (2 * math.pi / 3.0))          # diagonal twill ribs
    fib = value_noise(h, w, 2, rng, 1)                                         # fibre fuzz
    wh = 0.65 * twill + 0.35 * fib
    mott = value_noise(h, w, 90, rng, 3)
    dye = value_noise(h, w, 260, rng, 2)
    top_c, bot_c = np.array([0.50, 0.045, 0.050]), np.array([0.40, 0.075, 0.060])
    wear = v[..., None] ** 1.6
    base = top_c * (1 - wear) + bot_c * wear
    lum = base.mean(-1, keepdims=True)
    base = base * (1 - 0.25 * wear) + lum * 0.25 * wear                         # desaturate toward the hem
    tcol = base * (0.92 + 0.12 * (mott[..., None] - 0.5) + 0.10 * (dye[..., None] - 0.5)) * (0.95 + 0.07 * wh[..., None])
    col[sl] = np.concatenate([tcol, np.ones((h, w, 1))], -1)
    rough[sl] = 0.86 + 0.06 * mott - 0.04 * wh
    hgt[sl] = wh * 0.55
    band = np.zeros((h, w), np.float32)
    # emblem: gold ring (eclipse, open at the top-left like the reference) + barley sheaves + hanging threads
    cv = Canvas(h, w)
    ecx, ecy = w * 0.5, h * (1 - 0.215)
    rx, ry = 78, 62
    pts = []
    for i in range(141):
        a = -math.pi / 2 + 0.30 + i / 140 * (2 * math.pi - 0.60)
        pts.append((ecx + rx * math.cos(a), ecy + ry * math.sin(a)))
    cv.poly(pts, 15)
    for side in (-1, 1):
        for k, (a0, L, gw) in enumerate(((2.25, 104, 9.5), (2.62, 116, 10.0), (2.98, 108, 9.5), (3.35, 90, 8.5))):
            ang = a0 if side < 0 else math.pi - a0
            bx = ecx + side * (rx * 0.84)
            by = ecy - ry * 0.5
            barley(cv, bx, by, ang, L, gw, 4.0, 6, True, curve=0.10 * -side)
    for k, (dx, L) in enumerate(((-24, 150), (-16, 215), (-8, 265), (0, 310), (8, 255), (16, 205), (24, 145))):
        x = ecx + dx * 1.3
        y0 = ecy - ry - 2
        cv.seg(x, y0 + 10, x, y0 - L, 4.2)
        cv.ellipse(x, y0 - L - 4, 4.8, 4.8)
    m = np.clip(cv.m, 0, 1)
    # dark couching outline around the gold so it reads against the red
    pad = np.zeros_like(m)
    for dy in range(-4, 5, 2):
        for dx in range(-4, 5, 2):
            pad = np.maximum(pad, np.roll(np.roll(m, dy, 0), dx, 1))
    outline = np.clip(pad - m, 0, 1)
    c = col[sl]
    c[..., :3] *= (1 - 0.55 * outline[..., None])
    col[sl] = c
    # satin stitches: fine diagonal ridges inside the gold for glints
    stitch = 0.5 + 0.5 * np.sin((xs + ys) * 1.9)
    c = col[sl]
    gold_c = np.array([1.0, 0.76, 0.34], np.float32) * (0.78 + 0.3 * stitch[..., None]) * (0.9 + 0.15 * mott[..., None])
    c[..., :3] = c[..., :3] * (1 - m[..., None]) + gold_c * m[..., None]
    col[sl] = c
    rough[sl] = rough[sl] * (1 - m) + (0.26 + 0.12 * stitch) * m
    metal[sl] = metal[sl] * (1 - m) + 1.0 * m
    hgt[sl] = hgt[sl] * (1 - m) + m * (1.5 + 0.35 * stitch) - outline * 0.3
    emb = np.zeros((H, W), np.float32)      # raised-embroidery relief (baked into the normal map)
    emb[sl] = np.maximum(emb[sl], m)
    # ragged hem: sides hang longer than the middle (the back slit is in the geometry), torn notches,
    # long fringe threads (alpha)
    un = np.linspace(0, 1, w)
    n1d = value_noise(1, w, 14, rng, 3)[0]
    n2d = value_noise(1, w, 4, rng, 1)[0]
    cut = 0.975 - 0.045 * n1d - 0.03 * (n2d - 0.5) - 0.05 * np.clip(1 - np.abs(un - 0.5) / 0.30, 0, 1) ** 1.5
    for (uc, dep, wid) in ((0.13, 0.085, 0.045), (0.30, 0.06, 0.03), (0.40, 0.045, 0.02), (0.62, 0.05, 0.025),
                           (0.71, 0.075, 0.04), (0.86, 0.05, 0.03), (0.22, 0.035, 0.015), (0.95, 0.06, 0.035)):
        cut -= dep * np.clip(1 - np.abs(un - uc) / wid, 0, 1) ** 1.3
    cut += 0.02 * np.clip(1 - np.abs(un - 0.04) / 0.05, 0, 1)   # long points at the outer corners
    cut += 0.02 * np.clip(1 - np.abs(un - 0.97) / 0.04, 0, 1)
    cutv = cut[None, :] + (value_noise(h, w, 3, rng, 1) - 0.5) * 0.014
    # gold-thread embroidered border: two couched lines with a running cloud-scroll band between them,
    # following the (untorn) hem line and both front edges; the tears cut through it
    cs = 0.975 - 0.05 * np.clip(1 - np.abs(un - 0.5) / 0.30, 0, 1) ** 1.5 - 0.012
    bd = Canvas(h, w)
    yb = lambda x, dv: (1 - (cs[int(min(w - 1, max(0, x)))] - dv)) * h
    step = 3
    for x in range(0, w - step, step):
        for dv, wd in ((0.020, 2.6), (0.058, 2.6)):
            bd.seg(x, yb(x, dv), x + step, yb(x + step, dv), wd)
    for k in range(int(w / 26)):
        x = 13 + k * 26
        cloud_scroll(bd, x, yb(x, 0.039), 15.0, flip=1 if k % 2 else -1, width=2.2)
    xe0, xe1 = 0.034 * w, 0.090 * w
    ytop, ybot = 0.022 * h, (1 - cs.min() + 0.06) * h
    for xx in (xe0, xe1, w - xe0, w - xe1):
        bd.seg(xx, ybot, xx, h - ytop, 2.6)
    for side in (0, 1):
        xc = (xe0 + xe1) / 2 if side == 0 else w - (xe0 + xe1) / 2
        nseg = int((h - ytop - ybot) / 34)
        for k in range(nseg):
            cloud_scroll(bd, xc, ybot + 17 + k * 34, 13.0, flip=1 if (k + side) % 2 else -1, width=2.0, rot=math.pi / 2)
    for xx0, xx1 in ((xe0, xe1), (w - xe1, w - xe0)):
        bd.seg(xx0, h - ytop, xx1, h - ytop, 2.6)
    mb_ = np.clip(bd.m, 0, 1)
    pad = np.zeros_like(mb_)
    for dy in range(-3, 4, 3):
        for dx in range(-3, 4, 3):
            pad = np.maximum(pad, np.roll(np.roll(mb_, dy, 0), dx, 1))
    outline = np.clip(pad - mb_, 0, 1)
    c = col[sl]
    c[..., :3] *= (1 - 0.45 * outline[..., None])
    stitch = 0.5 + 0.5 * np.sin((xs - ys) * 1.7)
    gold_c = np.array([0.95, 0.70, 0.30], np.float32) * (0.72 + 0.3 * stitch[..., None]) * (0.85 + 0.2 * mott[..., None])
    # worn embroidery toward the hem: some gold thread rubbed off
    keep = mb_ * np.clip(1.25 - 0.55 * v - 0.5 * value_noise(h, w, 18, rng, 2), 0.35, 1.0)
    c[..., :3] = c[..., :3] * (1 - keep[..., None]) + gold_c * keep[..., None]
    col[sl] = c
    rough[sl] = rough[sl] * (1 - keep) + (0.32 + 0.12 * stitch) * keep
    metal[sl] = metal[sl] * (1 - keep) + 0.9 * keep
    hgt[sl] = hgt[sl] * (1 - mb_) + mb_ * (1.2 + 0.3 * stitch) - outline * 0.25
    emb[sl] = np.maximum(emb[sl], mb_ * 0.8)
    alpha = (v < cutv).astype(np.float32)
    # fringe threads hanging from the torn edge
    fr = Canvas(h, w)
    for x in range(1, w - 1, 2):
        if rng.random() < 0.6:
            c0 = cut[x]
            L = 0.008 + rng.random() * 0.05
            fr.seg(x, (1 - c0) * h + 2, x + rng.normal() * 2.5, (1 - c0 - L) * h, 1.4, 0.5)
    alpha = np.maximum(alpha, fr.m)
    # side fray
    e = (0.004 + 0.012 * value_noise(h, 1, 20, rng, 2)[:, 0]) * np.clip((v[:, 0] - 0.6) / 0.3, 0, 1)
    alpha *= ((u > e[:, None]) & (u < 1 - e[:, None])).astype(np.float32)
    # moth / battle holes near the bottom
    ho = Canvas(h, w)
    for _ in range(7):
        hx, hy = rng.random() * w, (0.06 + rng.random() * 0.07) * h
        ho.ellipse(hx, hy, 3 + rng.random() * 5, 2 + rng.random() * 4, rng.random() * 3)
    alpha *= 1 - (ho.m > 0.5)
    # darken / bleach worn edges near the hem and the outer sides
    edge = np.clip(1 - (cutv - v) / 0.07, 0, 1) * (v > 0.55)
    side = np.clip(1 - np.minimum(u, 1 - u) / 0.04, 0, 1)
    c = col[sl]
    c[..., :3] *= (1 - 0.5 * edge[..., None]) * (1 - 0.25 * side[..., None])
    c[..., 3] = alpha
    col[sl] = c

    # ---------------- scarf / hood mantle: the same crimson wool as the cape, a little brighter (it
    # catches the key light at the top of the figure); fine twill, very soft dye unevenness
    sl = rsl(C_SCARF, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    twill = 0.5 + 0.5 * np.sin((xs * 0.5 + ys) * (2 * math.pi / 3.0))
    wh = 0.65 * twill + 0.35 * value_noise(h, w, 2, rng, 1)
    mott = value_noise(h, w, 70, rng, 3)
    base = np.array([0.54, 0.055, 0.055])
    tcol = base * (0.92 + 0.14 * (mott[..., None] - 0.5)) * (0.95 + 0.07 * wh[..., None])
    col[sl] = np.concatenate([tcol, np.ones((h, w, 1))], -1)
    rough[sl] = 0.88 + 0.05 * mott
    hgt[sl] = wh * 0.55

    # ---------------- skirt: indigo-navy weave + gold barley embroidery near the hem (v small)
    sl = rsl(C_SKIRT, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    wh, tid, over = weave(h, w, 4, rng, 0.25)
    mott = value_noise(h, w, 40, rng, 3)
    base = np.array([0.17, 0.17, 0.30])
    tcol = base * (0.8 + 0.3 * tid[..., None]) * (0.75 + 0.4 * mott[..., None]) * (0.8 + 0.3 * wh[..., None])
    col[sl] = np.concatenate([tcol, np.ones((h, w, 1))], -1)
    rough[sl] = 0.82
    hgt[sl] = wh
    cv = Canvas(h, w)
    cv.seg(0, 9, w, 9, 4)
    cv.seg(0, 17, w, 17, 2)
    for k in range(12):
        x = (k + 0.5) * w / 12
        barley(cv, x - 3, 24, math.pi / 2 + 0.22, 40, 3.6, 1.8, 5, True, 0.06)
        barley(cv, x + 3, 24, math.pi / 2 - 0.22, 36, 3.4, 1.8, 5, True, -0.06)
    gold_thread(sl, cv.m, wh)
    c = col[sl]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    c[..., 3] = (ys > 2.5 + 3 * value_noise(h, w, 6, rng, 1)).astype(np.float32)
    col[sl] = c

    # ---------------- trousers: dark charcoal weave
    sl = rsl(C_TROUS, H, W)
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    wh, tid, over = weave(h, w, 3, rng, 0.2)
    mott = value_noise(h, w, 30, rng, 3)
    tcol = np.array([0.085, 0.085, 0.11]) * (0.8 + 0.3 * tid[..., None]) * (0.8 + 0.4 * mott[..., None])
    col[sl] = np.concatenate([tcol, np.ones((h, w, 1))], -1)
    rough[sl] = 0.9
    hgt[sl] = wh * 0.8

    nrm = height_to_normal(hgt, 2.2)
    orm = np.stack([np.ones_like(rough), np.clip(rough, 0.04, 1), np.clip(metal, 0, 1)], -1)
    # relief map for the high-poly: the embroidery stands ~1.5 mm proud of the cloth, softened edges
    for _ in range(3):
        emb = (emb + np.roll(emb, 1, 0) + np.roll(emb, -1, 0) + np.roll(emb, 1, 1) + np.roll(emb, -1, 1)) / 5
    global CLOTH_EMBOSS
    CLOTH_EMBOSS = np.clip(emb * 1.4, 0, 1)
    return np.clip(col, 0, 1), orm, nrm, hgt


def build_plume_texture(w=256, h=1024):
    """Horsehair strip (row h-1 = root at card v=1, row 0 = tip): ~40 separate strands across the strip with
    visible gaps, staggered lengths so the tips thin out, per-strand tone, darker toward the gathered root
    (self-shadowed inside the lock), slightly brighter, translucent-looking tips."""
    rng = np.random.default_rng(77)
    rgb = np.zeros((h, w, 3), np.float32)
    alpha = np.zeros((h, w), np.float32)
    ys = np.arange(h, dtype=np.float32)[:, None] / h          # 0 tip .. 1 root
    xs_ = np.linspace(5, w - 5, 30)
    for k, x0 in enumerate(xs_):
        for layer in range(2):
            cv = Canvas(h, w)
            xx = x0 + rng.normal() * 2.0 + (3.0 if layer else 0.0)
            wid = (3.8 + rng.random() * 1.6) if layer == 0 else (1.5 + rng.random() * 0.8)
            length = (0.62 + rng.random() * 0.38) if layer == 0 else (0.40 + rng.random() * 0.5)
            ph, amp = rng.random() * 6.3, 1.0 + rng.random() * 2.5
            pts = []
            for i in range(48):
                t = i / 47
                y = h - 1 - t * length * (h - 1)
                pts.append((xx + amp * math.sin(t * 3.0 + ph), y))
            cv.poly(pts, wid, taper=(1.0, 0.3))
            m = cv.m
            shade = 0.78 + rng.random() * 0.22
            root = 0.58 + 0.42 * (1 - np.clip((ys - 0.55) / 0.45, 0, 1)) ** 1.2       # darker toward the root
            tip = 1 + 0.06 * (1 - np.clip(ys / 0.3, 0, 1))
            c = np.array([1.0, 0.985, 0.955])[None, None, :] * shade * (root * tip)[..., None]
            rgb = rgb * (1 - m[..., None]) + c * m[..., None]
            alpha = np.maximum(alpha, m)
    rgba = np.concatenate([np.clip(rgb + (1 - alpha[..., None]) * 0.75, 0, 1), alpha[..., None]], -1)
    return rgba


def save_png(name, arr, colorspace):
    os.makedirs(TEX_DIR, exist_ok=True)
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :arr.shape[2]] = arr
    has_alpha = arr.shape[2] == 4
    path = os.path.join(TEX_DIR, name + '.png')
    img = bpy.data.images.new(name + '_tmp', w, h, alpha=has_alpha, float_buffer=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    return path


def load_image(name, colorspace):
    path = os.path.join(TEX_DIR, name + '.png')
    img = bpy.data.images.load(path, check_existing=True)
    img.name = name
    img.colorspace_settings.name = colorspace
    if colorspace != 'sRGB':
        img.alpha_mode = 'NONE'
    return img


def build_textures():
    log('textures: armor')
    c, o, n, hg = build_armor_textures()
    save_png('armor_basecolor', c, 'sRGB')
    save_png('armor_orm', o, 'Non-Color')
    save_png('armor_normal', n, 'Non-Color')
    save_png('armor_height', norm_height(hg), 'Non-Color')
    log('textures: cloth')
    c, o, n, hg = build_cloth_textures()
    save_png('cloth_basecolor', c, 'sRGB')
    save_png('cloth_orm', o, 'Non-Color')
    save_png('cloth_normal', n, 'Non-Color')
    save_png('cloth_height', norm_height(hg), 'Non-Color')
    save_png('cloth_emboss', CLOTH_EMBOSS[..., None].repeat(3, -1), 'Non-Color')
    log('textures: plume')
    pc = build_plume_texture()
    save_png('plume_basecolor', pc, 'sRGB')
    pn, po = build_plume_maps(pc)
    save_png('plume_normal', pn, 'Non-Color')
    save_png('plume_orm', po, 'Non-Color')


def norm_height(hg):
    lo, hi = np.percentile(hg, 0.5), np.percentile(hg, 99.5)
    return np.clip((hg - lo) / max(1e-6, hi - lo), 0, 1)[..., None].repeat(3, -1)


def build_plume_maps(rgba):
    """Strand relief (normal) and ORM for the hair cards from the strand coverage: each strand is a slightly
    raised round fibre; AO darkens towards the clamped root, roughness a little lower along the strand cores."""
    a = rgba[..., 3]
    k = np.ones(5, np.float32) / 5
    hb = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 1, a)
    nrm = height_to_normal(hb, 1.6)
    h = a.shape[0]
    ys = np.arange(h, dtype=np.float32)[:, None] / h          # 0 tip .. 1 root
    ao = np.clip(1.0 - 0.45 * np.clip((ys - 0.80) / 0.2, 0, 1), 0, 1) * np.ones_like(a)
    rough = 0.62 - 0.14 * hb
    orm = np.stack([ao, rough, np.zeros_like(a)], -1)
    return nrm, orm


# =============================================================================================
# Materials
# =============================================================================================
EDGE_NODES = {}


def make_material(name, base=None, orm=None, nrm=None, color=(0.5, 0.5, 0.5, 1), metallic=0.0, roughness=0.5,
                  emission=None, emission_strength=0.0, alpha_clip=False, normal_strength=1.0, vcol=False,
                  occlusion=False, edge_wear=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    out.location = (500, 0)
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.location = (150, 0)
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    y = 300
    if base is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = base
        t.location = (-500, y)
        t.label = 'Base Color'
        if vcol:
            # base colour x vertex colour 'Col' (cape lining darkening and fold occlusion; white elsewhere)
            va = nt.nodes.new('ShaderNodeVertexColor')
            va.layer_name = 'Col'
            va.location = (-500, y + 220)
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.location = (-150, y + 100)
            mix.inputs['Factor'].default_value = 1.0
            nt.links.new(t.outputs['Color'], mix.inputs[6])
            nt.links.new(va.outputs['Color'], mix.inputs[7])
            nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
        elif edge_wear:
            # baked edge wear: convex edges of the high-poly (bevels, plate rims, rivets) rubbed bright and
            # smoother, concave creases darkened with grime (Cycles pointiness; only meaningful in the bake)
            geo = nt.nodes.new('ShaderNodeNewGeometry')
            geo.location = (-800, y + 300)
            edge = nt.nodes.new('ShaderNodeMapRange')
            edge.location = (-550, y + 330)
            edge.inputs['From Min'].default_value = 0.53
            edge.inputs['From Max'].default_value = 0.585
            nt.links.new(geo.outputs['Pointiness'], edge.inputs['Value'])
            cav = nt.nodes.new('ShaderNodeMapRange')
            cav.location = (-550, y + 520)
            cav.inputs['From Min'].default_value = 0.485
            cav.inputs['From Max'].default_value = 0.45
            nt.links.new(geo.outputs['Pointiness'], cav.inputs['Value'])
            lit = nt.nodes.new('ShaderNodeMix')
            lit.data_type = 'RGBA'
            lit.blend_type = 'SCREEN'
            lit.location = (-300, y + 200)
            fk = nt.nodes.new('ShaderNodeMath')
            fk.operation = 'MULTIPLY'
            fk.inputs[1].default_value = 0.4
            nt.links.new(edge.outputs['Result'], fk.inputs[0])
            nt.links.new(fk.outputs[0], lit.inputs['Factor'])
            nt.links.new(t.outputs['Color'], lit.inputs[6])
            lit.inputs[7].default_value = (0.55, 0.58, 0.66, 1)
            dk = nt.nodes.new('ShaderNodeMix')
            dk.data_type = 'RGBA'
            dk.blend_type = 'MULTIPLY'
            dk.location = (-120, y + 200)
            fc = nt.nodes.new('ShaderNodeMath')
            fc.operation = 'MULTIPLY'
            fc.inputs[1].default_value = 0.5
            nt.links.new(cav.outputs['Result'], fc.inputs[0])
            nt.links.new(fc.outputs[0], dk.inputs['Factor'])
            nt.links.new(lit.outputs[2], dk.inputs[6])
            dk.inputs[7].default_value = (0.25, 0.22, 0.2, 1)
            nt.links.new(dk.outputs[2], bsdf.inputs['Base Color'])
            EDGE_NODES[name] = edge
        else:
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha_clip:
            rnd = nt.nodes.new('ShaderNodeMath')
            rnd.operation = 'ROUND'
            rnd.location = (-150, y - 150)
            nt.links.new(t.outputs['Alpha'], rnd.inputs[0])
            nt.links.new(rnd.outputs[0], bsdf.inputs['Alpha'])
        y -= 300
    if orm is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = orm
        t.location = (-500, y)
        t.label = 'ORM (G=rough, B=metal)'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        sep.location = (-200, y)
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        if name in EDGE_NODES:
            rr = nt.nodes.new('ShaderNodeMath')
            rr.operation = 'MULTIPLY_ADD'
            rr.location = (-50, y)
            nt.links.new(EDGE_NODES[name].outputs['Result'], rr.inputs[0])
            rr.inputs[1].default_value = -0.16
            nt.links.new(sep.outputs['Green'], rr.inputs[2])
            nt.links.new(rr.outputs[0], bsdf.inputs['Roughness'])
        else:
            nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        if occlusion:
            # glTF exporter convention: R of the ORM into the 'glTF Material Output' group -> occlusionTexture
            g = nt.nodes.new('ShaderNodeGroup')
            g.node_tree = gltf_output_group()
            g.location = (150, -400)
            nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])
        y -= 300
    if nrm is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = nrm
        t.location = (-500, y)
        t.label = 'Normal'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.location = (-200, y)
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = emission
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    m.use_backface_culling = False
    if alpha_clip:
        m.surface_render_method = 'DITHERED'
    return m


def gltf_output_group():
    ng = bpy.data.node_groups.get('glTF Material Output')
    if ng is None:
        ng = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        ng.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return ng


def build_materials():
    a_base = load_image('armor_basecolor', 'sRGB')
    a_orm = load_image('armor_orm', 'Non-Color')
    a_nrm = load_image('armor_normal', 'Non-Color')
    c_base = load_image('cloth_basecolor', 'sRGB')
    c_orm = load_image('cloth_orm', 'Non-Color')
    c_nrm = load_image('cloth_normal', 'Non-Color')
    p_base = load_image('plume_basecolor', 'sRGB')
    p_orm = load_image('plume_orm', 'Non-Color')
    p_nrm = load_image('plume_normal', 'Non-Color')
    return {
        'armor': make_material('M_Armor', a_base, a_orm, a_nrm, normal_strength=0.8, edge_wear=True),
        'gold': make_material('M_Gold', color=(0.80, 0.56, 0.24, 1), metallic=1.0, roughness=0.27),
        'cloth': make_material('M_Cloth', c_base, c_orm, c_nrm, alpha_clip=True, normal_strength=1.0, vcol=True),
        'plume': make_material('M_Plume', p_base, p_orm, p_nrm, color=(1, 1, 1, 1), roughness=0.55, alpha_clip=True,
                               normal_strength=0.6, occlusion=True),
        'visor': make_material('M_Visor', color=(0.02, 0.05, 0.04, 1), roughness=0.3,
                               emission=(0.38, 1.0, 0.78, 1), emission_strength=5.0),
    }


# =============================================================================================
# Skeleton
# =============================================================================================
# Cape surface: u in [-1, 1] (-1 = knight's right side / -X), v in [0, 1] top -> hem.
CAPE_KEYS = [  # v, z, y_center, half_width, wrap(k)
    (0.00, 1.515, 0.120, 0.205, 0.105),
    (0.10, 1.380, 0.158, 0.250, 0.060),
    (0.25, 1.190, 0.192, 0.292, 0.050),
    (0.50, 0.920, 0.258, 0.336, 0.048),
    (0.75, 0.660, 0.330, 0.372, 0.052),
    (1.00, 0.400, 0.385, 0.405, 0.058),   # hem at mid-calf: the stride and the boots read below it
]
CAPE_SLIT_V = 0.56         # the back slit runs from here down to the hem
CAPE_SLIT_GAP = 0.11       # half-opening at the hem (cape u units)
CAPE_LINING = 0.011        # cloth thickness: lining offset along the outer normal (edges get a rim strip)


def cape_fold(u, v):
    """Signed fold profile (-1 valley .. +1 ridge) and its amplitude in metres: five broad vertical
    folds (centre, two over the shoulder blades, two at the sides) that fan out toward the hem; the
    valleys are narrower than the rounded ridges, as in heavy hanging wool."""
    uf = u * (0.78 + 0.22 * v)
    f = math.cos(math.pi * 4.0 * uf) + 0.30 * math.sin(math.pi * 6.6 * uf + 0.6 + 0.9 * v) + 0.12 * math.sin(math.pi * 10.3 * uf + 2.0)
    f = max(-1.0, min(1.0, f / 1.25))
    f = 1 - 2 * ((1 - f) / 2) ** 0.75
    amp = 0.006 + 0.050 * smoothstep(0.04, 0.9, v) ** 1.05
    return f, amp


def cape_base(u, v):
    z, yc, Wd, k = interp_keys([(c[0], c[1:]) for c in CAPE_KEYS], v)
    return Vector((Wd * u, yc - k * u * u, z)), Wd, k


def cape_point(u, v, fold=True):
    p, Wd, k = cape_base(u, v)
    if fold:
        f, amp = cape_fold(u, v)
        n = Vector((2 * k * u / max(Wd, 1e-3), 1.0, 0.0)).normalized()
        p = p + n * (f * amp)
    return p


SKIRT_TOP = 1.142


def skirt_gap(v):
    return 0.21 * smoothstep(0.42, 1.0, v)


def skirt_point(a, v, pleat=True):
    z = SKIRT_TOP - v * (SKIRT_TOP - (0.53 + 0.025 * math.cos(a)))
    rx = 0.146 + 0.19 * v ** 0.9
    ryf = 0.118 + 0.15 * v ** 0.95
    ryb = 0.112 + 0.150 * v ** 0.95
    ry = lerp(ryb, ryf, 0.5 + 0.5 * math.cos(a))
    cy = 0.012 + 0.03 * v
    pl = 0.011 * math.sin(a * 26) * smoothstep(0.04, 0.35, v) if pleat else 0.0
    return Vector(((rx + pl) * math.sin(a), cy - (ry + pl) * math.cos(a), z))


SKIRT_CHAINS = {'FL': 0.62, 'FR': -0.62, 'L': 1.55, 'R': -1.55, 'BL': 2.35, 'BR': -2.35, 'B': math.pi}
CAPE_COLS = {'RR': -0.78, 'R': -0.26, 'L': 0.26, 'LL': 0.78}
PLUME_PTS = [(0, 0.034, 1.872), (0, 0.050, 1.990), (0, 0.105, 2.078), (0, 0.205, 2.080), (0, 0.300, 2.000),
             (0, 0.360, 1.850), (0, 0.380, 1.665)]   # up out of the crest socket, then back and down
TASSEL_PTS = [(0.062, -0.128, 1.092), (0.062, -0.165, 0.935), (0.062, -0.21, 0.735)]
SCAB_TOP = Vector((0.262, -0.085, 1.075))
SCAB_TIP = Vector((0.445, 0.300, 0.455))


def bone_table():
    B = []  # name, head, tail, parent, connect, deform

    def add(n, h, t, p=None, c=False, d=True):
        B.append((n, Vector(h), Vector(t), p, c, d))

    add('root', (0, 0, 0), (0, 0.25, 0), None, False, False)
    add('hips', (0, 0.01, 1.0), (0, 0.01, 1.10), 'root')
    add('spine_01', (0, 0.01, 1.10), (0, 0.005, 1.22), 'hips', True)
    add('spine_02', (0, 0.005, 1.22), (0, 0.0, 1.36), 'spine_01', True)
    add('spine_03', (0, 0.0, 1.36), (0, 0.01, 1.52), 'spine_02', True)
    add('neck', (0, 0.01, 1.52), (0, 0.0, 1.62), 'spine_03', True)
    add('head', (0, 0.0, 1.62), (0, 0.0, 1.80), 'neck', True)
    for i in range(len(PLUME_PTS) - 1):
        add('plume_%02d' % (i + 1), PLUME_PTS[i], PLUME_PTS[i + 1], 'head' if i == 0 else 'plume_%02d' % i, i > 0)
    e = Vector(PLUME_PTS[-1])
    add('plume_end', e, e + Vector((0, 0, -0.06)), 'plume_%02d' % (len(PLUME_PTS) - 1), True, False)
    for s, sg in (('L', 1), ('R', -1)):
        add('shoulder_' + s, (0.03 * sg, 0.02, 1.475), (0.175 * sg, 0.03, 1.49), 'spine_03')
        up = Vector((0.309 * sg, 0.0, -0.951))
        sh = Vector((0.19 * sg, 0.03, 1.475))
        el = sh + up * 0.30
        fd = Vector((0.309 * sg, -0.132, -0.942)).normalized()
        wr = el + fd * 0.27
        add('upperarm_' + s, sh, el, 'shoulder_' + s)
        add('forearm_' + s, el, wr, 'upperarm_' + s, True)
        add('hand_' + s, wr, wr + fd * 0.17, 'forearm_' + s, True)
        add('thigh_' + s, (0.095 * sg, 0.01, 0.955), (0.105 * sg, -0.01, 0.525), 'hips')
        add('shin_' + s, (0.105 * sg, -0.01, 0.525), (0.11 * sg, 0.02, 0.095), 'thigh_' + s, True)
        add('foot_' + s, (0.11 * sg, 0.02, 0.095), (0.115 * sg, -0.115, 0.03), 'shin_' + s, True)
        add('toe_' + s, (0.115 * sg, -0.115, 0.03), (0.115 * sg, -0.19, 0.025), 'foot_' + s, True)
    for col, u in CAPE_COLS.items():
        pts = [cape_point(u, k / 5, fold=False) for k in range(6)]
        for k in range(5):
            add('cape_%s_%02d' % (col, k + 1), pts[k], pts[k + 1], 'spine_03' if k == 0 else 'cape_%s_%02d' % (col, k), k > 0)
        add('cape_%s_end' % col, pts[5], pts[5] + (pts[5] - pts[4]).normalized() * 0.05, 'cape_%s_05' % col, True, False)
    for ch, a in SKIRT_CHAINS.items():
        pts = [skirt_point(a, v, False) for v in (0.06, 0.5, 1.0)]
        add('skirt_%s_01' % ch, pts[0], pts[1], 'hips')
        add('skirt_%s_02' % ch, pts[1], pts[2], 'skirt_%s_01' % ch, True)
        add('skirt_%s_end' % ch, pts[2], pts[2] + (pts[2] - pts[1]).normalized() * 0.04, 'skirt_%s_02' % ch, True, False)
    add('tassel_01', TASSEL_PTS[0], TASSEL_PTS[1], 'hips')
    add('tassel_02', TASSEL_PTS[1], TASSEL_PTS[2], 'tassel_01', True)
    add('tassel_end', TASSEL_PTS[2], Vector(TASSEL_PTS[2]) + Vector((0, 0, -0.04)), 'tassel_02', True, False)
    add('scabbard', SCAB_TOP, SCAB_TIP, 'hips')
    hd = (SCAB_TOP - SCAB_TIP).normalized()
    guard = SCAB_TOP + hd * 0.012
    # the sword bone hangs off the root so clips can carry it from the scabbard to the hand (grip_R)
    add('weapon', guard, guard + hd * 0.21, 'root')
    return B


# Grip: where the sword handle sits in each gloved fist (hand-bone local: x palm side, y along the hand,
# z thumb side). The blade leaves the fist on the thumb side (+z); the guard sits SWORD_GUARD past the grip.
GRIP_LOCAL = {'L': Vector((0.026, 0.100, 0.0)), 'R': Vector((-0.026, 0.100, 0.0))}
SWORD_GUARD = 0.05
BLADE_LEN = 0.68
GRIP_TAU = 22 * math.pi / 180.0   # the handle crosses the palm diagonally: blade leans toward the fingers


def sword_rest_frame():
    d = (SCAB_TIP - SCAB_TOP).normalized()
    side = (Vector((0, 0, 1)) - d * d.z).normalized()
    return d, side


def sword_matrix(guard, blade, edge, weapon_rest):
    """Armature-space matrix for the 'weapon' bone that puts the guard at `guard`, the blade along `blade`
    and the edge toward `edge` (weapon_rest: the bone's rest matrix, sheathed)."""
    d, side = sword_rest_frame()
    b = blade.normalized()
    e = (edge - b * edge.dot(b)).normalized()
    A = Matrix((b, e, b.cross(e))).transposed()
    A0 = Matrix((d, side, d.cross(side))).transposed()
    Rw = A @ A0.transposed()
    return Matrix.Translation(guard) @ (Rw @ weapon_rest.to_3x3()).to_4x4()


REST = {}


def build_armature(coll):
    data = bpy.data.armatures.new('Knight_Rig')
    data.display_type = 'STICK'
    arm = bpy.data.objects.new('Knight_Rig', data)
    coll.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    ebs = {}
    for (n, h, t, p, c, d) in bone_table():
        eb = data.edit_bones.new(n)
        eb.head, eb.tail = h, t
        eb.use_deform = d
        if p:
            eb.parent = ebs[p]
            eb.use_connect = c
        dirv = (t - h).normalized()
        ref = Vector((0, -1, 0)) if abs(dirv.y) < 0.9 else Vector((0, 0, 1))
        eb.align_roll(ref)
        ebs[n] = eb
    # grip_R: child of hand_R at the exact pose the sword bone takes when held (blade = hand +z, edge = hand +y)
    hm = ebs['hand_R'].matrix.copy()
    X, Y, Z = hm.col[0].xyz, hm.col[1].xyz, hm.col[2].xyz
    G = hm.translation + X * GRIP_LOCAL['R'].x + Y * GRIP_LOCAL['R'].y + Z * GRIP_LOCAL['R'].z
    blade = Z * math.cos(GRIP_TAU) + Y * math.sin(GRIP_TAU)
    edge = Y * math.cos(GRIP_TAU) - Z * math.sin(GRIP_TAU)
    M = sword_matrix(G + blade * SWORD_GUARD, blade, edge, ebs['weapon'].matrix.copy())
    eb = data.edit_bones.new('grip_R')
    eb.head = M.translation
    eb.tail = M.translation + M.col[1].xyz * 0.21
    eb.align_roll(M.col[2].xyz)
    eb.parent = ebs['hand_R']
    eb.use_deform = False
    # weapon_tip: marks the blade tip (sockets.weaponLength = its distance from the guard)
    d, _ = sword_rest_frame()
    wb = ebs['weapon']
    eb = data.edit_bones.new('weapon_tip')
    eb.head = wb.head + d * BLADE_LEN
    eb.tail = eb.head + d * 0.04
    eb.align_roll(wb.z_axis)
    eb.parent = wb
    eb.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in data.bones:
        REST[b.name] = dict(head=b.head_local.copy(), tail=b.tail_local.copy(), m3=b.matrix_local.to_3x3(),
                            len=b.length)
    for s, sg in (('L', 1), ('R', -1)):
        H, A = REST['thigh_' + s]['head'], REST['shin_' + s]['tail']
        a = (A - H).normalized()
        pole = Vector((0.12 * sg, -1, 0))
        n = (pole - a * pole.dot(a)).normalized()
        hinge = n.cross(a).normalized()
        REST['thigh_' + s]['hinge'] = hinge
        REST['shin_' + s]['hinge'] = hinge
        # arm hinge (same construction as the arm IK: elbow offset direction x shoulder->wrist axis)
        S, E, Wr = REST['upperarm_' + s]['head'], REST['forearm_' + s]['head'], REST['hand_' + s]['head']
        a = (Wr - S).normalized()
        n = ((E - S) - a * (E - S).dot(a)).normalized()
        REST['upperarm_' + s]['hinge'] = n.cross(a).normalized()
        REST['forearm_' + s]['hinge'] = n.cross(a).normalized()
    return arm


# =============================================================================================
# Mesh construction helpers
# =============================================================================================
class MB:
    """Accumulates vertices / faces / per-loop UVs / per-vertex weights for one object."""

    def __init__(self):
        self.v, self.f, self.uv, self.w = [], [], [], []
        self.n = None
        self.col = None  # optional per-vertex RGBA (multiplies M_Cloth base colour; white elsewhere)

    def _w(self, W, i, j, p):
        if callable(W):
            return W(i, j, p)
        if isinstance(W, str):
            return {W: 1.0}
        return dict(W)

    def grid(self, P, closed=False, rect=NOTEX, W='root', flip=False):
        base = len(self.v)
        nv, nc = len(P) - 1, len(P[0])
        nu = nc if closed else nc - 1
        for j, row in enumerate(P):
            for i, p in enumerate(row):
                p = Vector(p)
                self.v.append(p)
                self.w.append(self._w(W, i, j, p))
        u0, v0, u1, v1 = rect
        for j in range(nv):
            for i in range(nu):
                i2 = (i + 1) % nc if closed else i + 1
                f = [base + j * nc + i, base + j * nc + i2, base + (j + 1) * nc + i2, base + (j + 1) * nc + i]
                q = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
                if flip:
                    f, q = f[::-1], q[::-1]
                self.f.append(f)
                self.uv.append([(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b) for a, b in q])
        return base

    def fan(self, ring_idx, center, rect=NOTEX, W='root', flip=False):
        c = len(self.v)
        self.v.append(Vector(center))
        self.w.append(self._w(W, 0, 0, Vector(center)))
        n = len(ring_idx)
        u0, v0, u1, v1 = rect
        cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
        for i in range(n):
            f = [ring_idx[i], ring_idx[(i + 1) % n], c]
            if flip:
                f = f[::-1]
            self.f.append(f)
            self.uv.append([(cu, cv)] * 3)


def frames_along(pts, ref):
    n = len(pts)
    T = [(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(n)]
    e1 = (ref - T[0] * ref.dot(T[0])).normalized()
    out = []
    for i in range(n):
        e1 = (e1 - T[i] * e1.dot(T[i])).normalized()
        out.append((T[i], e1, T[i].cross(e1)))
    return out


def tube_rows(pts, radius, nu, ref=Vector((0, -1, 0)), a0=0.0):
    """radius(j, a) -> (r1, r2) or float. Returns rows of points around centre polyline pts."""
    fr = frames_along(pts, ref)
    rows = []
    for j, (c, (T, e1, e2)) in enumerate(zip(pts, fr)):
        row = []
        for i in range(nu):
            a = a0 + 2 * math.pi * i / nu
            r = radius(j, a)
            r1, r2 = (r, r) if not isinstance(r, tuple) else r
            row.append(c + e1 * (r1 * math.cos(a)) + e2 * (r2 * math.sin(a)))
        rows.append(row)
    return rows


def spline_pts(ctrl, n):
    """Catmull-Rom through control points, n samples (by parameter)."""
    keys = [(i / (len(ctrl) - 1), tuple(c)) for i, c in enumerate(ctrl)]
    return [Vector(interp_keys(keys, t / (n - 1))) for t in range(n)]


COLL = None
ARM = None
MATS = {}
PARTS = []
RIVETS, RIVETS_PENDING = [], []


def finalize(name, mb, mat, mirror=False, subsurf=0, solidify=0.0, sharp=None, smooth=True, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in mb.v], [], [tuple(f) for f in mb.f])
    uvl = me.uv_layers.new(name='UVMap')
    flat = []
    for fuv in mb.uv:
        for uv in fuv:
            flat.extend(uv)
    uvl.data.foreach_set('uv', flat)
    me.materials.append(MATS[mat])
    ca = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    cols_ = mb.col if mb.col is not None else [(1.0, 1.0, 1.0, 1.0)] * len(mb.v)
    ca.data.foreach_set('color', [c for rgba in cols_ for c in rgba])
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    obj = bpy.data.objects.new(name, me)
    COLL.objects.link(obj)
    groups = {}
    for vi, wd in enumerate(mb.w):
        tot = sum(wd.values()) or 1.0
        for bn, wt in wd.items():
            if wt <= 1e-4:
                continue
            if bn not in groups:
                groups[bn] = obj.vertex_groups.new(name=bn)
            groups[bn].add([vi], wt / tot, 'REPLACE')
    if solidify or recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        if solidify:
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=solidify)
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
    me.validate()
    if smooth:
        me.shade_smooth()
        if sharp:
            me.set_sharp_from_angle(angle=math.radians(sharp))
    else:
        me.shade_flat()
    if mb.n is not None:
        me.normals_split_custom_set_from_vertices([tuple(n) for n in mb.n])
    obj.parent = ARM
    if mirror:
        # the Mirror modifier only remaps weights into groups that already exist on the object
        for g in list(obj.vertex_groups):
            for a_, b_ in (('_L', '_R'), ('_R', '_L')):
                if g.name.endswith(a_) and g.name[:-2] + b_ not in obj.vertex_groups:
                    obj.vertex_groups.new(name=g.name[:-2] + b_)
        md = obj.modifiers.new('Mirror', 'MIRROR')
        md.use_axis = (True, False, False)
        md.use_mirror_vertex_groups = True
        md.use_mirror_merge = False
    for (q, n) in RIVETS_PENDING:
        RIVETS.append((q, n))
        if mirror:
            RIVETS.append((Vector((-q.x, q.y, q.z)), Vector((-n.x, n.y, n.z))))
    RIVETS_PENDING.clear()
    md = obj.modifiers.new('Armature', 'ARMATURE')
    md.object = ARM
    if subsurf:
        md = obj.modifiers.new('Subdivision', 'SUBSURF')
        md.levels = subsurf
        md.render_levels = subsurf
    PARTS.append(obj)
    return obj


def bone_frame_point(bone, local):
    """local (x, y, z) in the bone's rest frame (y along bone) -> armature space."""
    r = REST[bone]
    return r['head'] + r['m3'] @ Vector(local)


# =============================================================================================
# Parts
# =============================================================================================
HELM = [  # z, rx, ry_front, ry_back
    (1.598, 0.090, 0.098, 0.106), (1.625, 0.101, 0.108, 0.117), (1.660, 0.108, 0.114, 0.124),
    (1.700, 0.110, 0.115, 0.126), (1.740, 0.107, 0.111, 0.122), (1.780, 0.098, 0.101, 0.112),
    (1.812, 0.083, 0.085, 0.095), (1.838, 0.060, 0.062, 0.070), (1.856, 0.033, 0.034, 0.040),
    (1.866, 0.004, 0.004, 0.005)]
HZ0, HZ1 = 1.598, 1.866
VIS_Z = 1.694
HELM_CY = 0.005


def helm_r(z, a):
    rx, ryf, ryb = interp_keys([(h[0], h[1:]) for h in HELM], z)
    ry = lerp(ryb, ryf, 0.5 + 0.5 * math.cos(a))
    return rx, ry


def helm_point(a, z, off=0.0):
    rx, ry = helm_r(z, a)
    return Vector(((rx + off) * math.sin(a), HELM_CY - (ry + off) * math.cos(a), z))


def part_helmet():
    mb = MB()
    nz, nu = 18, 40
    rows = []
    for j in range(nz + 1):
        t = j / nz
        z = HZ0 + (HZ1 - 0.001 - HZ0) * (1 - (1 - t) ** 1.35)
        rows.append([helm_point(math.pi + 2 * math.pi * i / nu, z) for i in range(nu)])
    # inner lip at the neck opening
    lip = [helm_point(math.pi + 2 * math.pi * i / nu, HZ0 + 0.01, -0.016) for i in range(nu)]
    mb.grid([lip] + rows, closed=True, rect=inset(A_STEEL), W='head')
    top = (len(rows)) * nu
    mb.fan(list(range(top, top + nu)), (0, HELM_CY, HZ1 + 0.003), inset(A_STEEL), 'head')
    finalize('Helmet', mb, 'armor', subsurf=1)

    # central ridge: front (above the visor, over the crown) + chin
    mb = MB()

    def ridge(path, W='head'):
        rows = []
        for p, nrm in path:
            lat = Vector((1, 0, 0))
            rows.append([p + nrm * -0.001 - lat * 0.009, p + nrm * 0.008, p + lat * 0.009 + nrm * -0.001])
        mb.grid(rows, rect=inset(A_STEEL), W=W)

    c = Vector((0, HELM_CY, 1.70))
    path = []
    for k in range(26):
        t = k / 25
        if t < 0.5:
            z = lerp(VIS_Z + 0.035, HZ1 - 0.004, (t / 0.5) ** 0.8)
            p = helm_point(0.0, z)
        else:
            z = lerp(HZ1 - 0.004, HZ0 + 0.03, ((t - 0.5) / 0.5) ** 1.2)
            p = helm_point(math.pi, z)
        path.append((p, (p - c).normalized()))
    ridge(path)
    path = []
    for k in range(6):
        z = lerp(HZ0 + 0.006, VIS_Z - 0.012, k / 5)
        p = helm_point(0.0, z)
        path.append((p, (p - c).normalized()))
    ridge(path)
    finalize('Helmet_Ridge', mb, 'armor', sharp=50)

    # visor slit (emissive V)
    mb = MB()
    rows = [[], []]
    ns = 28
    for i in range(ns + 1):
        s = -1 + 2 * i / ns
        a = s * 0.93
        zc = VIS_Z + 0.029 * abs(s) ** 1.15
        hh = 0.0115 * (1 - 0.55 * abs(s) ** 1.6)
        rows[0].append(helm_point(a, zc - hh / 2, 0.0028))
        rows[1].append(helm_point(a, zc + hh / 2, 0.0028))
    mb.grid(rows, W='head')
    finalize('Visor_Glow', mb, 'visor')

    # dark recessed band around the slit (gives the glow a frame)
    mb = MB()
    rows = [[], []]
    for i in range(ns + 1):
        s = -1 + 2 * i / ns
        a = s * 0.97
        zc = VIS_Z + 0.029 * abs(s) ** 1.15
        hh = 0.022 * (1 - 0.45 * abs(s) ** 1.6)
        rows[0].append(helm_point(a, zc - hh / 2, 0.0016))
        rows[1].append(helm_point(a, zc + hh / 2, 0.0016))
    mb.grid(rows, rect=inset(A_LACQ), W='head')
    finalize('Visor_Frame', mb, 'armor')

    # gold brow band following the V, running back to the wing mounts
    mb = MB()
    rows = [[], [], []]
    for i in range(41):
        s = -1 + 2 * i / 40
        a = s * 1.36
        sv = abs(a) / 0.93
        zc = VIS_Z + 0.029 * min(sv, 1.6) ** 1.15 + 0.0175
        hh = 0.0085
        rows[0].append(helm_point(a, zc - hh / 2, 0.0025))
        rows[1].append(helm_point(a, zc, 0.0055))
        rows[2].append(helm_point(a, zc + hh / 2, 0.0025))
    mb.grid(rows, W='head')
    finalize('Helmet_Brow_Gold', mb, 'gold')

    # gold wing ornaments (left built, mirrored)
    mb = MB()
    am, zm = 1.36, VIS_Z + 0.05
    M = helm_point(am, zm, 0.004)
    n = Vector((math.sin(am), -math.cos(am), 0)).normalized()
    up = Vector((0, 0, 1))
    back = (Vector((0, 1, 0)) - n * n.y).normalized()
    for k, (ang, L, wd) in enumerate(((22, 0.092, 0.016), (42, 0.118, 0.019), (62, 0.126, 0.019), (82, 0.098, 0.016))):
        th = ang * D2R
        d = (back * math.cos(th) + up * math.sin(th) + n * 0.50).normalized()
        cdir = n.cross(d).normalized()
        rows = []
        for j in range(9):
            t = j / 8
            hw = wd * math.sin(math.pi * min(1, (t + 0.06)) ** 0.75) * (1 - 0.35 * t)
            c = M + d * (L * t) + n * (0.012 * t * t) + cdir * (0.010 * t * t)
            rows.append([c - cdir * hw, c + n * 0.0025, c + cdir * hw])
        mb.grid(rows, W='head')
    boss = []
    for j, (r, o) in enumerate(((0.016, -0.003), (0.016, 0.004), (0.009, 0.008))):
        boss.append([M + n * o + (back * math.cos(2 * math.pi * i / 12) + up * math.sin(2 * math.pi * i / 12)) * r
                     for i in range(12)])
    mb.grid(boss, closed=True, W='head')
    finalize('Helmet_Wings_Gold', mb, 'gold', mirror=True, solidify=0.0025, sharp=40)

    # crown collar: a short gold tube at the apex that clamps the horsehair, with two raised lips
    mb = MB()
    C = Vector((0, 0.030, 1.846))
    A = (Vector(PLUME_PTS[1]) - Vector(PLUME_PTS[0])).normalized()
    e1 = Vector((1, 0, 0))
    e2 = A.cross(e1).normalized()
    # raised crest socket: base clamp, a tall waisted stem with two raised lips, and a flared mouth the
    # horsehair bursts out of
    prof = [(-0.010, 0.019), (0.000, 0.026), (0.004, 0.0295), (0.009, 0.0295), (0.013, 0.025), (0.026, 0.0215),
            (0.040, 0.0200), (0.052, 0.0215), (0.057, 0.0250), (0.062, 0.0250), (0.067, 0.0215), (0.078, 0.0220),
            (0.086, 0.0270), (0.091, 0.0300), (0.093, 0.0270), (0.090, 0.0200)]
    rows = []
    for (o, r) in prof:
        rows.append([C + A * o + (e1 * math.cos(2 * math.pi * i / 20) + e2 * math.sin(2 * math.pi * i / 20)) * r for i in range(20)])
    mb.grid(rows, closed=True, W='head')
    finalize('Helmet_Crown_Ring_Gold', mb, 'gold', sharp=60)


def chain_weights(names, s, blend_parent=None, parent_until=0.0):
    """s in [0, 1] along a chain of len(names) bones (equal parameter spacing)."""
    nb = len(names)
    t = clamp(s * nb - 0.5, 0, nb - 1)
    k0 = int(math.floor(t))
    f = t - k0
    w = {names[k0]: 1 - f}
    if k0 + 1 < nb:
        w[names[k0 + 1]] = w.get(names[k0 + 1], 0) + f
    if blend_parent and s < parent_until:
        pw = 1 - s / parent_until
        w = {k: v * (1 - pw) for k, v in w.items()}
        w[blend_parent] = w.get(blend_parent, 0) + pw
    return w


def part_plume():
    rng = np.random.default_rng(5)
    ctrl = [Vector(p) for p in PLUME_PTS]
    fine = spline_pts(ctrl, 80)
    seglen = [0.0]
    for i in range(1, len(fine)):
        seglen.append(seglen[-1] + (fine[i] - fine[i - 1]).length)
    total = seglen[-1]
    # cumulative length at each bone joint, for mapping s -> bone
    jl = [0.0]
    for i in range(1, len(ctrl)):
        jl.append(jl[-1] + (ctrl[i] - ctrl[i - 1]).length)
    names = ['plume_%02d' % (i + 1) for i in range(len(ctrl) - 1)]

    def curve(s):
        L = s * total
        i = clamp(bisect_right(seglen, L) - 1, 0, len(fine) - 2)
        f = (L - seglen[i]) / max(1e-6, seglen[i + 1] - seglen[i])
        p = fine[i].lerp(fine[i + 1], f)
        T = (fine[i + 1] - fine[i]).normalized()
        return p, T

    def wfor(s):
        L = s * jl[-1]
        k = clamp(bisect_right(jl, L) - 1, 0, len(names) - 1)
        f = (L - jl[k]) / max(1e-6, jl[k + 1] - jl[k])
        # smooth blend around joints
        w = {names[k]: 1.0}
        if f > 0.6 and k + 1 < len(names):
            b = (f - 0.6) / 0.8
            w = {names[k]: 1 - b, names[k + 1]: b}
        elif f < 0.4 and k > 0:
            b = (0.4 - f) / 0.8
            w = {names[k]: 1 - b, names[k - 1]: b}
        if s < 0.04:
            w = {'head': 1.0}
        return w

    mb = MB()
    mb.n = []
    # A horsehair plume of separate locks: gathered in the crest socket, they burst up out of its mouth, arc
    # back over the crown and fan out wide as they fall behind the shoulders (clear of the cape emblem).
    # Each lock is two crossed alpha cards (an X in section, so it has thickness from every view) carrying
    # a strip of individual strands; a few single thin wisp cards fill the gaps between the locks.
    lat = Vector((1, 0, 0))
    nlocks, nwisp, nseg = 26, 18, 12

    def card(rows, nrms, wts, u0, uw):
        base = len(mb.v)
        for jj, row in enumerate(rows):
            for p in row:
                mb.v.append(p)
                mb.w.append(dict(wts[jj]))
                mb.n.append(nrms[jj])
        for jj in range(nseg):
            f = [base + jj * 2, base + jj * 2 + 1, base + (jj + 1) * 2 + 1, base + (jj + 1) * 2]
            v0, v1 = 1 - jj / nseg, 1 - (jj + 1) / nseg
            mb.f.append(f)
            mb.uv.append([(u0, v0), (u0 + uw, v0), (u0 + uw, v1), (u0, v1)])

    for c in range(nlocks + nwisp):
        wisp = c >= nlocks
        k = (c + 0.5) / nlocks if not wisp else rng.random()
        phi = (k * 2 - 1) * (1.0 if not wisp else 1.15) + rng.normal() * 0.08   # lateral fan position
        psi = rng.normal() * 0.6                                                  # depth (front/back) spread
        Lk = (0.80 + 0.20 * rng.random()) if not wisp else (0.55 + 0.4 * rng.random())
        width0 = (0.034 + 0.016 * rng.random()) if not wisp else (0.010 + 0.008 * rng.random())
        sag = 0.02 + 0.05 * rng.random()
        tw0 = rng.random() * math.pi
        ph = rng.random() * 6.283
        u0 = rng.random() * 0.5
        rows_a, rows_b, wts, nrms = [], [], [], []
        for jj in range(nseg + 1):
            s = Lk * jj / nseg
            p, T = curve(s)
            nn = T.cross(lat).normalized()
            spread = 0.010 + 0.17 * smoothstep(0.12, 1.0, s) ** 1.15
            off = lat * (phi * spread + 0.006 * math.sin(7 * s + ph) * s) + nn * (psi * (0.006 + 0.05 * s))
            off += Vector((0, 0, -1)) * (sag * s * s * (0.3 + abs(phi)))
            # the plume as a whole sweeps a little toward the knight's right shoulder as it falls
            off += Vector((-1, 0, 0)) * (0.05 * smoothstep(0.35, 1.0, s))
            q = p + off
            hw = width0 * 0.5 * (0.35 + 0.65 * smoothstep(0.0, 0.25, s)) * (1 - 0.55 * (jj / nseg) ** 2)
            tw = tw0 + 0.6 * s
            d1 = lat * math.cos(tw) + nn * math.sin(tw)
            d2 = lat * -math.sin(tw) + nn * math.cos(tw)
            rows_a.append([q - d1 * hw, q + d1 * hw])
            rows_b.append([q - d2 * hw, q + d2 * hw])
            wts.append(wfor(s))
            cp, _ = curve(s)
            nr = q - cp
            nr = (nr.normalized() if nr.length > 1e-4 else nn) + Vector((0, 0, 0.5)) + nn * 0.2
            nrms.append(nr.normalized())
        card(rows_a, nrms, wts, u0, 0.5)
        if not wisp:
            card(rows_b, nrms, wts, (u0 + 0.25) % 0.5, 0.5)
    finalize('Plume', mb, 'plume', recalc=False)


def mantle_hem_z(a):
    """Hem height of the hood mantle around the neck (a = 0 front, +-pi/2 sides, pi back)."""
    return 1.420 + 0.040 * math.cos(a) - 0.020 * math.cos(2 * a) + 0.010 * math.sin(5 * a + 0.4) + 0.006 * math.sin(9 * a + 1.3)


def mantle_point(a, t):
    """Hood mantle surface: t = 0 at the lip tucked under the helmet rim, t = 1 at the hem lying over the
    shoulders. A soft rolled cowl round the throat, then the cloth falls over the shoulders (wide at the
    sides, a low U at the back over the cape, a shorter drop at the front so the brooch shows), with a few
    deep diagonal folds instead of a knit texture. Returns (point, fold value -1..1)."""
    front = (1 + math.cos(a)) / 2          # 1 front, 0 back
    side = abs(math.sin(a))
    cy = 0.012
    # profile keys along t: (t, radius_x, radius_y_front, radius_y_back, z)
    zh = mantle_hem_z(a)
    keys = [
        (0.00, 0.104, 0.104, 0.118, 1.640),
        (0.12, 0.138, 0.140, 0.150, 1.618),
        (0.30, 0.178, 0.170, 0.180, 1.572),
        (0.42, 0.176, 0.160, 0.176, 1.548),   # crease under the rolled cowl
        (0.62, 0.232, 0.168, 0.196, lerp(1.540, 1.505, side) - 0.012 * (1 - side)),
        (1.00, 0.285, 0.172, 0.214, zh),   # the sides fall over the pauldron caps (pushed onto them)
    ]
    rx, ryf, ryb, z = interp_keys([(k[0], k[1:]) for k in keys], t)
    # the front of the cowl sags into a soft U under the chin
    z -= 0.022 * front ** 3 * math.sin(math.pi * min(1.0, t / 0.62))
    # deep cloth folds: low-frequency diagonal ridges, strongest toward the hem; the rolled part of the
    # cowl gets its own gentle ripples
    f = (0.70 * math.sin(5 * a + 1.6 * t + 0.3) + 0.42 * math.sin(8 * a - 2.4 * t + 1.1)
         + 0.20 * math.sin(13 * a + 3.0 * t + 0.4))
    f = max(-1.0, min(1.0, f / 1.1))
    amp = 0.0045 + 0.018 * smoothstep(0.38, 1.0, t) + 0.006 * math.exp(-((t - 0.24) / 0.1) ** 2)
    ry = lerp(ryb, ryf, front)
    r_off = f * amp
    # front: a looser wrap with layered swags (2-3 overlapping drapes stepping down the chest, each with
    # a soft roll on top and a shadowed undercut), drooping a little lower on the knight's left
    fw = smoothstep(0.25, 0.85, front)
    lay = 3.0 * t + 0.35 * math.sin(a) + 0.15
    sw = (lay - math.floor(lay))
    swag = (0.020 * sw ** 1.5 - 0.010) * smoothstep(0.15, 0.4, t) * fw
    r_off += swag + 0.010 * fw * smoothstep(0.3, 1.0, t)
    z -= 0.035 * fw * smoothstep(0.5, 1.0, t) * (1 + 0.4 * math.sin(a))
    f = f * (1 - 0.5 * fw) + (2 * sw - 1) * 0.6 * fw
    p = Vector(((rx + r_off) * math.sin(a), cy - (ry + r_off) * math.cos(a), z + 0.25 * r_off * smoothstep(0.4, 1.0, t)))
    return p, f


def part_scarf():
    """Draped crimson hood mantle (the reference's scarf): a soft rolled cowl high round the throat that
    falls over the shoulders and the top of the cape, modelled with real folds and a little thickness
    (solidified), skinned to the chest with the lip following the neck."""
    mb = MB()
    mb.col = []
    nu, nj = 64, 18
    rows = []
    for j in range(nj + 1):
        t = j / nj
        row = []
        for i in range(nu):
            a = 2 * math.pi * i / nu
            p, f = mantle_point(a, t)
            row.append(p)
            ao = 1 - 0.38 * max(0.0, -f) * smoothstep(0.3, 1.0, t)
            ao *= 1 - 0.30 * math.exp(-((t - 0.42) / 0.07) ** 2)        # shadowed crease under the roll
            ao *= 1 - 0.35 * (1 - smoothstep(0.0, 0.1, t))            # lip tucked under the helmet
            mb.col.append((ao, ao, ao, 1.0))
        rows.append(row)

    # lie the cloth over the armour: push any vertex that is inside / too close to the pauldrons, the
    # cuirass or the sleeves out along the armour's normal (the drape keeps its folds, offset outward)
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(o, dg) for o in PARTS if o.name in ('Pauldrons', 'Pauldrons_Trim_Gold', 'Cuirass',
                                                                    'Cuirass_Trim_Gold', 'Rerebrace', 'Sleeves',
                                                                    'Chest_Strap')]
    clear = 0.011

    def push():
        for j in range(1, nj + 1):
            for i in range(nu):
                q = rows[j][i]
                for tr in trees:
                    hit = tr.find_nearest(q, 0.08)
                    if hit[0] is None:
                        continue
                    d = (q - hit[0]).dot(hit[1])
                    if d < clear:
                        q = q + hit[1] * (clear - d)
                rows[j][i] = q
    for _ in range(3):
        push()
        # relax so the push leaves no dents in the drape
        for j in range(1, nj + 1):
            rows[j] = [rows[j][i] * 0.6 + (rows[j][i - 1] + rows[j][(i + 1) % nu]) * 0.2 for i in range(nu)]
    push()

    def W(i, j, p):
        t = j / nj
        a = 2 * math.pi * i / nu
        wn = 0.6 * (1 - smoothstep(0.0, 0.35, t))
        # the part lying on a pauldron rides with the shoulder (clavicle) so the cap cannot poke through
        ws = 0.75 * smoothstep(0.5, 1.0, t) * max(0.0, abs(math.sin(a)) - 0.3) / 0.7
        sb = 'shoulder_L' if math.sin(a) > 0 else 'shoulder_R'
        return {'neck': wn, sb: ws, 'spine_03': max(0.0, 1 - wn - ws)}
    mb.grid(rows, closed=True, rect=inset(C_SCARF), W=W)
    finalize('Scarf', mb, 'cloth', solidify=0.006)


CUIRASS = [  # z, rx, ry_front, ry_back
    (1.200, 0.148, 0.114, 0.105), (1.235, 0.144, 0.110, 0.101), (1.285, 0.152, 0.120, 0.105),
    (1.340, 0.166, 0.136, 0.111), (1.400, 0.173, 0.139, 0.116), (1.460, 0.170, 0.129, 0.116),
    (1.510, 0.150, 0.106, 0.111), (1.548, 0.092, 0.072, 0.082)]


def cuirass_point(a, z, off=0.0):
    rx, ryf, ryb = interp_keys([(c[0], c[1:]) for c in CUIRASS], z)
    ry = lerp(ryb, ryf, 0.5 + 0.5 * math.cos(a))
    p = 2.4
    sa, ca = math.sin(a), math.cos(a)
    k = (abs(sa) ** p + abs(ca) ** p) ** (-1 / p)
    x = (rx + off) * sa * k ** 0.35
    y = 0.008 - (ry + off) * ca * k ** 0.35
    if ca > 0 and 1.25 < z < 1.48:
        y -= 0.007 * math.exp(-(a / 0.13) ** 2) * smoothstep(1.25, 1.32, z) * (1 - smoothstep(1.44, 1.48, z))
    return Vector((x, y, z))


def torso_w(z):
    if z > 1.40:
        return {'spine_03': 1.0}
    if z > 1.30:
        f = (z - 1.30) / 0.10
        return {'spine_03': f, 'spine_02': 1 - f}
    if z > 1.24:
        return {'spine_02': 1.0}
    f = clamp((z - 1.20) / 0.05, 0, 1)
    return {'spine_02': 0.5 + 0.5 * f, 'spine_01': 0.5 - 0.5 * f}


def part_torso():
    mb = MB()
    nu, nz = 36, 16
    rows = []
    for j in range(nz + 1):
        z = lerp(1.20, 1.548, j / nz)
        rows.append([cuirass_point(math.pi + 2 * math.pi * i / nu, z) for i in range(nu)])
    mb.grid(rows, closed=True, rect=inset(A_ENGR), W=lambda i, j, p: torso_w(p.z))
    finalize('Cuirass', mb, 'armor', subsurf=1)

    # gold trims: bottom edge + plastron V
    mb = MB()
    pts = [cuirass_point(math.pi + 2 * math.pi * i / 48, 1.206, 0.004) for i in range(48)]
    rows = tube_rows(pts + [pts[0]], lambda j, a: 0.0045, 6, ref=Vector((0, 0, 1)))
    mb.grid(rows, closed=True, W=lambda i, j, p: torso_w(1.2))
    for sg in (1, -1):
        pts = []
        for k in range(16):
            t = k / 15
            a = sg * 0.98 * (1 - t)
            z = 1.47 - 0.22 * t ** 1.15
            pts.append(cuirass_point(a, z, 0.0035))
        rows = tube_rows(pts, lambda j, a: 0.0032, 6, ref=Vector((0, -1, 0)))
        mb.grid(rows, closed=True, W=lambda i, j, p: torso_w(p.z))
    finalize('Cuirass_Trim_Gold', mb, 'gold')

    # leather chest strap (right shoulder -> left waist)
    mb = MB()
    rows = []
    for k in range(18):
        t = k / 17
        a = lerp(-0.55, 1.05, t)
        z = lerp(1.50, 1.215, t)
        c = cuirass_point(a, z, 0.006)
        nrm = (c - Vector((0, 0.008, z))).normalized()
        dirn = (cuirass_point(lerp(-0.55, 1.05, t + 0.01), lerp(1.50, 1.215, t + 0.01), 0.006) - c).normalized()
        side = nrm.cross(dirn).normalized()
        rows.append([c - side * 0.018, c + nrm * 0.002, c + side * 0.018])
    mb.grid(rows, rect=inset(A_LEATHER), W=lambda i, j, p: torso_w(p.z))
    finalize('Chest_Strap', mb, 'armor', solidify=0.004)

    # jade brooch with gold frame
    a, z = 0.30, 1.405
    c = cuirass_point(a, z, 0.006)
    nrm = (c - Vector((0, 0.008, z))).normalized()
    e1 = Vector((0, 0, 1)).cross(nrm).normalized()
    e2 = nrm.cross(e1)
    mb = MB()
    rows = []
    for j in range(6):
        ph = (j / 5) * math.pi / 2
        r = 0.020 * math.cos(ph) + 1e-4
        h = 0.010 * math.sin(ph)
        rows.append([c + nrm * h + (e1 * math.cos(2 * math.pi * i / 16) + e2 * math.sin(2 * math.pi * i / 16)) * r for i in range(16)])
    mb.grid(rows, closed=True, rect=inset(A_JADE), W='spine_03')
    finalize('Chest_Brooch_Jade', mb, 'armor')
    mb = MB()
    rows = []
    for j in range(16):
        th = 2 * math.pi * j / 16
        rad = 0.0255 + 0.004 * math.cos(6 * th)
        cc = c + (e1 * math.cos(th) + e2 * math.sin(th)) * rad
        rd = (e1 * math.cos(th) + e2 * math.sin(th))
        rows.append([cc + rd * (0.0045 * math.cos(2 * math.pi * i / 6)) + nrm * (0.0045 * math.sin(2 * math.pi * i / 6)) for i in range(6)])
    rows.append(rows[0])
    mb.grid(rows, closed=True, W='spine_03')
    finalize('Chest_Brooch_Gold', mb, 'gold')


def ellipse_pt(a, rx, ryf, ryb, cy, z, p=2.2):
    ry = lerp(ryb, ryf, 0.5 + 0.5 * math.cos(a))
    return Vector((rx * math.sin(a), cy - ry * math.cos(a), z))


def lamellar_plate(mb, a0, a1, z0, z1, rad_fn, rect, W, bulge=0.003, nu=3, nv=2):
    rows = []
    for j in range(nv + 1):
        t = j / nv
        z = lerp(z0, z1, t)
        row = []
        for i in range(nu + 1):
            s = i / nu
            a = lerp(a0, a1, s)
            p = rad_fn(a, z, t)
            b = bulge * math.sin(math.pi * s)
            radial = Vector((p.x, p.y, 0)).normalized()
            row.append(p + radial * b)
            if j == nv and i in (1, nu - 1):
                # two rivets near the top of each plate (lacing/rivet row) -> real domes in the high-poly
                q = rad_fn(a, lerp(z0, z1, 0.8), 0.8)
                RIVETS_PENDING.append((q + radial * b, radial))
        rows.append(row)
    mb.grid(rows, rect=rect, W=W)


def part_waist():
    # abdomen lamellar rows
    mb = MB()
    rows_def = [(1.232, 1.186, 0.995, {'spine_01': 0.6, 'spine_02': 0.4}),
                (1.196, 1.150, 1.005, {'spine_01': 1.0})]
    for (zt, zb, sc, W) in rows_def:
        n = 20
        for k in range(n):
            a0 = 2 * math.pi * k / n + 0.012
            a1 = 2 * math.pi * (k + 1) / n - 0.012

            def rf(a, z, t, zt=zt, zb=zb, sc=sc):
                f = sc * (1.0 + 0.045 * (1 - t))
                return ellipse_pt(a, 0.150 * f, 0.116 * f, 0.108 * f, 0.008, z)
            lamellar_plate(mb, a0, a1, zb, zt, rf, inset(A_LAMEL), W)
    finalize('Lamellar_Abdomen', mb, 'armor', solidify=0.004, sharp=45)

    # belt + buckle + cord
    mb = MB()
    nu = 40
    rows = [[ellipse_pt(math.pi + 2 * math.pi * i / nu, 0.156, 0.123, 0.118, 0.01, z) for i in range(nu)] for z in (1.085, 1.122, 1.160)]
    mb.grid(rows, closed=True, rect=inset(A_LEATHER), W='hips')
    finalize('Belt', mb, 'armor', solidify=0.008, sharp=50)
    mb = MB()
    pts = [ellipse_pt(math.pi + 2 * math.pi * i / 48, 0.152, 0.118, 0.114, 0.01, 1.166 + 0.004 * math.sin(3 * i)) for i in range(48)]
    rows = tube_rows(pts + [pts[0]], lambda j, a: 0.0085, 6, ref=Vector((0, 0, 1)))
    mb.grid(rows, closed=True, rect=inset(A_CORD), W='hips')
    finalize('Belt_Cord', mb, 'armor')
    mb = MB()
    fz, fy = 1.122, 0.01 - 0.123 - 0.010
    outer = [(-0.032, -0.028), (0.032, -0.028), (0.032, 0.028), (-0.032, 0.028)]
    inner = [(-0.019, -0.016), (0.019, -0.016), (0.019, 0.016), (-0.019, 0.016)]
    base = len(mb.v)
    for (x, z) in outer + inner:
        mb.v.append(Vector((x, fy, fz + z)))
        mb.w.append({'hips': 1.0})
    for i in range(4):
        j = (i + 1) % 4
        mb.f.append([base + i, base + j, base + 4 + j, base + 4 + i])
        mb.uv.append([(0, 0)] * 4)
    finalize('Belt_Buckle_Gold', mb, 'gold', solidify=0.006, sharp=40)

    # hip tassets (left built, mirrored): 3 rows x 5 lamellar plates
    mb = MB()
    for r, (zt, zb) in enumerate(((1.100, 1.018), (1.034, 0.952), (0.968, 0.886))):
        for k in range(5):
            a0 = lerp(0.42, 1.95, k / 5) + 0.012
            a1 = lerp(0.42, 1.95, (k + 1) / 5) - 0.012

            def rf(a, z, t):
                d = 1.10 - z
                return ellipse_pt(a, 0.166 + d * 0.36 + 0.006 * (1 - t), 0.130 + d * 0.31 + 0.006 * (1 - t),
                                  0.126 + d * 0.31, 0.01, z)
            W = {'hips': 1.0} if r == 0 else ({'hips': 0.7, 'thigh_L': 0.3} if r == 1 else {'hips': 0.45, 'thigh_L': 0.55})
            lamellar_plate(mb, a0, a1, zb, zt, rf, inset(A_LAMEL), W, bulge=0.004)
    finalize('Tassets', mb, 'armor', mirror=True, solidify=0.0045, sharp=45)

    # skirt (navy pleated, open slit at the front)
    mb = MB()
    nu, nv = 84, 14
    rows = []
    for j in range(nv + 1):
        v = j / nv
        g = skirt_gap(v)
        rows.append([skirt_point(lerp(g + 0.0001, 2 * math.pi - g - 0.0001, i / nu), v) for i in range(nu + 1)])
    chains = sorted(SKIRT_CHAINS.items(), key=lambda kv: kv[1] % (2 * math.pi))
    angs = [(c, a % (2 * math.pi)) for c, a in chains]

    def W(i, j, p):
        v = j / nv
        g = skirt_gap(v)
        a = lerp(g, 2 * math.pi - g, i / nu) % (2 * math.pi)
        # angular interpolation between neighbouring chains
        k = 0
        while k < len(angs) and angs[k][1] < a:
            k += 1
        c1, a1 = angs[(k - 1) % len(angs)]
        c2, a2 = angs[k % len(angs)]
        span = (a2 - a1) % (2 * math.pi) or 2 * math.pi
        f = ((a - a1) % (2 * math.pi)) / span
        f = smoothstep(0, 1, f)
        cw = {}
        for cname, cf in ((c1, 1 - f), (c2, f)):
            for bn, bw in chain_weights(['skirt_%s_01' % cname, 'skirt_%s_02' % cname], clamp((v - 0.06) / 0.94, 0, 1)).items():
                cw[bn] = cw.get(bn, 0) + bw * cf
        hw = 1 - smoothstep(0.0, 0.28, v)
        out = {k2: w2 * (1 - hw) for k2, w2 in cw.items()}
        out['hips'] = out.get('hips', 0) + hw
        return out
    e = 0.003
    mb.grid(rows, rect=(C_SKIRT[0] + e, C_SKIRT[3] - e, C_SKIRT[2] - e, C_SKIRT[1] + e), W=W, flip=True)
    finalize('Skirt', mb, 'cloth')


def part_pauldrons():
    mb = MB()
    C = Vector((0.19, 0.008, 1.405))
    trim = MB()
    for i, (R, th0, th1, ph) in enumerate(((0.112, 24, 64, 74), (0.126, 47, 84, 70), (0.140, 68, 106, 66))):
        nu, nv = 14, 6
        rows = []
        for j in range(nv + 1):
            th = lerp(th1, th0, j / nv) * D2R
            row = []
            for k in range(nu + 1):
                phi = lerp(-ph, ph, k / nu) * D2R
                rr = R + (0.008 if j == 0 else 0.0)
                row.append(C + Vector((rr * math.sin(th) * math.cos(phi), rr * math.sin(th) * math.sin(phi) * 1.12,
                                       rr * math.cos(th))))
            rows.append(row)
        sw = [(0.78, 0.22), (0.58, 0.42), (0.42, 0.58)][i]
        mb.grid(rows, rect=inset(A_ENGR), W={'shoulder_L': sw[0], 'upperarm_L': sw[1]}, flip=True)
        # gold edge along the lower rim
        edge = [r + (r - C).normalized() * 0.004 for r in rows[0]]
        trow = tube_rows(edge, lambda j, a: 0.0042, 6, ref=Vector((0, 0, 1)))
        trim.grid(trow, closed=True, W={'shoulder_L': sw[0], 'upperarm_L': sw[1]})
    finalize('Pauldrons', mb, 'armor', mirror=True, solidify=0.006, sharp=40)
    finalize('Pauldrons_Trim_Gold', trim, 'gold', mirror=True)


def limb_tube(mb, bone, t0, t1, rad, nu, nv, rect, W, ref_local=(0, 0, 1)):
    L = REST[bone]['len']
    pts = [bone_frame_point(bone, (0, L * lerp(t0, t1, j / nv), 0)) for j in range(nv + 1)]
    ref = REST[bone]['m3'] @ Vector(ref_local)
    rows = tube_rows(pts, lambda j, a: rad(j / nv, a), nu, ref=ref)
    mb.grid(rows, closed=True, rect=rect, W=W)
    return rows


def part_arms():
    # sleeve
    mb = MB()
    limb_tube(mb, 'upperarm_L', -0.08, 1.04, lambda t, a: 0.053 - 0.009 * t, 14, 6, inset(A_DARK),
              lambda i, j, p: {'upperarm_L': 1.0} if j > 1 else {'upperarm_L': 0.7, 'shoulder_L': 0.3})
    limb_tube(mb, 'forearm_L', -0.05, 0.25, lambda t, a: 0.046, 12, 2, inset(A_DARK), 'forearm_L')
    finalize('Sleeves', mb, 'armor', mirror=True)
    # rerebrace lamellar rings
    mb = MB()
    L = REST['upperarm_L']['len']
    for r, (t0, t1) in enumerate(((0.36, 0.57), (0.54, 0.75), (0.72, 0.93))):
        n = 10
        for k in range(n):
            a0 = 2 * math.pi * k / n + 0.03
            a1 = 2 * math.pi * (k + 1) / n - 0.03
            rows = []
            for j in range(3):
                tt = lerp(t1, t0, j / 2)
                rad = 0.062 + 0.006 * (1 - j / 2)
                row = []
                for i in range(4):
                    a = lerp(a0, a1, i / 3)
                    loc = (rad * math.cos(a), L * tt, rad * math.sin(a))
                    row.append(bone_frame_point('upperarm_L', loc))
                rows.append(row)
            mb.grid(rows, rect=inset(A_LAMEL), W='upperarm_L')
    finalize('Rerebrace', mb, 'armor', mirror=True, solidify=0.0035, sharp=45)
    # vambrace with ridges + elbow cop
    mb = MB()
    limb_tube(mb, 'forearm_L', 0.06, 0.98,
              lambda t, a: (0.051 - 0.011 * t + 0.0035 * max(0, math.cos(2 * math.pi * 4 * t)) ** 6,
                            (0.047 - 0.010 * t + 0.0035 * max(0, math.cos(2 * math.pi * 4 * t)) ** 6)),
              16, 18, inset(A_STEEL), 'forearm_L')
    finalize('Vambrace', mb, 'armor', mirror=True, sharp=60)
    mb = MB()
    E = REST['forearm_L']['head']
    m3 = REST['forearm_L']['m3']
    back = Vector((0, 1, 0))
    yax = m3.col[1]
    side = yax.cross(back).normalized()
    rows = []
    for j in range(6):
        th = lerp(0.0, 85, j / 5) * D2R
        row = []
        for i in range(14):
            ph = 2 * math.pi * i / 14
            d = back * math.cos(th) + (side * math.cos(ph) + yax * math.sin(ph)) * math.sin(th)
            row.append(E + back * 0.004 + d * 0.054)
        rows.append(row)
    mb.grid(rows, closed=True, rect=inset(A_STEEL), W='forearm_L')
    finalize('Elbow_Cop', mb, 'armor', mirror=True, solidify=0.004, sharp=50)
    # gauntlet cuff
    mb = MB()
    limb_tube(mb, 'hand_L', -0.34, 0.12, lambda t, a: 0.058 - 0.013 * t, 14, 3, inset(A_STEEL), 'hand_L')
    finalize('Gauntlet_Cuff', mb, 'armor', mirror=True, solidify=0.003, sharp=50)
    # gloved hand: palm + curled fingers + thumb (hand-local: y along hand, +x palm side, +z forward)
    mb = MB()
    H = 'hand_L'
    secs = []
    for (y, wz, tx, cx) in ((0.0, 0.070, 0.040, 0.0), (0.035, 0.082, 0.038, 0.0), (0.07, 0.088, 0.034, 0.0), (0.095, 0.084, 0.030, 0.002)):
        secs.append((Vector((cx, y, 0.0)), wz / 2, tx / 2))
    Rc = 0.045
    for k in range(1, 6):
        al = k / 5 * 80 * D2R
        c = Vector((Rc * (1 - math.cos(al)) + 0.002, 0.095 + Rc * math.sin(al), 0.0))
        secs.append((c, (0.082 - 0.012 * k / 5) / 2, (0.028 - 0.006 * k / 5) / 2))
    pts = [s[0] for s in secs]
    fr = frames_along(pts, Vector((0, 0, 1)))
    rows = []
    for (c, wz, tx), (T, e1, e2) in zip(secs, fr):
        row = []
        for i in range(12):
            a = 2 * math.pi * i / 12
            ca, sa = math.cos(a), math.sin(a)
            k = (abs(ca) ** 3 + abs(sa) ** 3) ** (-1 / 3)
            row.append(bone_frame_point(H, c + e1 * (wz * ca * k) + e2 * (tx * sa * k)))
        rows.append(row)
    b = mb.grid(rows, closed=True, rect=inset(A_LEATHER), W=H)
    last = len(rows) - 1
    tip = bone_frame_point(H, pts[-1] + fr[-1][0] * 0.006)
    mb.fan([b + last * 12 + i for i in range(12)], tip, inset(A_LEATHER), H)
    thumb = [Vector((0.012, 0.025, 0.036)), Vector((0.022, 0.055, 0.048)), Vector((0.034, 0.080, 0.042)), Vector((0.040, 0.098, 0.030))]
    rows = tube_rows([bone_frame_point(H, p) for p in thumb], lambda j, a: 0.0125 - 0.002 * j, 8,
                     ref=REST[H]['m3'] @ Vector((1, 0, 0)))
    b = mb.grid(rows, closed=True, rect=inset(A_LEATHER), W=H)
    mb.fan([b + 3 * 8 + i for i in range(8)], bone_frame_point(H, thumb[-1] + Vector((0.004, 0.008, -0.006))), inset(A_LEATHER), H)
    finalize('Gloves', mb, 'armor', mirror=True)
    # articulated back-of-hand plates
    mb = MB()
    for k, (y0, y1, al0, al1) in enumerate(((-0.005, 0.05, 0, 0), (0.04, 0.09, 0, 0), (0.088, 0.12, 0, 35), (0.11, 0.14, 35, 70))):
        rows = []
        for j in range(3):
            t = j / 2
            row = []
            for i in range(4):
                zz = lerp(-0.046, 0.046, i / 3)
                if k < 2:
                    y = lerp(y0, y1, t)
                    loc = Vector((-0.025 - 0.005 * math.cos(zz / 0.046 * 1.2), y, zz))
                else:
                    al = lerp(al0, al1, t) * D2R
                    loc = Vector((Rc - (Rc + 0.019) * math.cos(al) - 0.004 * math.cos(zz / 0.046 * 1.2),
                                  0.095 + (Rc + 0.019) * math.sin(al), zz))
                row.append(bone_frame_point(H, loc))
            rows.append(row)
        mb.grid(rows, rect=inset(A_LAMEL), W=H)
    finalize('Gauntlet_Plates', mb, 'armor', mirror=True, solidify=0.0035, sharp=45)


def leg_w_z(z, s='L'):
    if z > 0.99:
        return {'hips': 1.0}
    if z > 0.92:
        f = (z - 0.92) / 0.07
        return {'hips': f, 'thigh_' + s: 1 - f}
    if z > 0.585:
        return {'thigh_' + s: 1.0}
    if z > 0.47:
        f = (z - 0.47) / 0.115
        f = smoothstep(0, 1, f)
        return {'thigh_' + s: f, 'shin_' + s: 1 - f}
    return {'shin_' + s: 1.0}


def part_legs():
    # baggy trousers
    mb = MB()
    ctrl = [Vector((0.07, 0.012, 1.10)), Vector((0.095, 0.01, 0.955)), Vector((0.101, 0.0, 0.74)),
            Vector((0.105, -0.01, 0.525)), Vector((0.108, 0.005, 0.40))]
    pts = spline_pts(ctrl, 18)
    rad_keys = [(1.10, 0.104), (0.955, 0.096), (0.80, 0.094), (0.66, 0.090), (0.56, 0.086), (0.50, 0.080), (0.40, 0.062)]

    def rad(j, a):
        z = pts[j].z
        r = interp_keys(sorted(rad_keys), z)
        r += 0.006 * math.sin(5 * a + 9 * z) * smoothstep(1.0, 0.75, z)
        return (r, r * 1.03)
    rows = tube_rows(pts, rad, 18, ref=Vector((0, -1, 0)))
    mb.grid(rows, closed=True, rect=inset(C_TROUS), W=lambda i, j, p: leg_w_z(p.z))
    finalize('Trousers', mb, 'cloth', mirror=True)

    # boot shaft
    mb = MB()
    K, A = REST['shin_L']['head'], REST['shin_L']['tail']
    nv, nu = 12, 18
    rk = [(0.07, 0.054), (0.12, 0.052), (0.20, 0.055), (0.30, 0.061), (0.38, 0.063), (0.46, 0.063), (0.52, 0.067), (0.58, 0.071)]
    rows = []
    for j in range(nv + 1):
        t = j / nv
        row = []
        for i in range(nu):
            a = 2 * math.pi * i / nu
            ztop = 0.50 + 0.06 * math.cos(a) ** 3 * (1 if math.cos(a) > 0 else 0.3)
            z = lerp(0.065, ztop, t)
            f = (K.z - z) / (K.z - A.z)
            c = K.lerp(A, clamp(f, 0, 1.1))
            r = interp_keys(rk, z)
            row.append(Vector((c.x + r * math.sin(a), c.y - r * 1.06 * math.cos(a), z)))
        rows.append(row)
    mb.grid(rows, closed=True, rect=inset(A_LEATHER), W=lambda i, j, p: {'shin_L': 1.0})
    finalize('Boot_Shaft', mb, 'armor', mirror=True, solidify=0.004, sharp=55)

    # boot foot + toe
    mb = MB()
    fx = 0.112
    secs = [(0.085, 0.068, 0.11), (0.058, 0.080, 0.13), (0.020, 0.086, 0.128), (-0.030, 0.092, 0.098),
            (-0.075, 0.095, 0.076), (-0.112, 0.096, 0.064)]

    def foot_rows(secs, x0):
        rows = []
        for (y, wd, ht) in secs:
            row = []
            for i in range(14):
                a = 2 * math.pi * i / 14
                ca, sa = math.cos(a), math.sin(a)
                k = (abs(ca) ** 3 + abs(sa) ** 3) ** (-1 / 3)
                x = x0 + wd / 2 * ca * k
                z = ht / 2 + ht / 2 * sa * k
                row.append(Vector((x, y, max(0.0, z))))
            rows.append(row)
        return rows
    rows = foot_rows(secs, fx)
    b = mb.grid(rows, closed=True, rect=inset(A_LEATHER), W='foot_L')
    mb.fan([b + i for i in range(14)], (fx, 0.095, 0.05), inset(A_LEATHER), 'foot_L')
    finalize('Boot_Foot', mb, 'armor', mirror=True, sharp=70)
    mb = MB()
    tsecs = [(-0.105, 0.096, 0.066), (-0.140, 0.092, 0.058), (-0.172, 0.080, 0.048), (-0.194, 0.062, 0.038), (-0.207, 0.034, 0.026)]
    rows = foot_rows(tsecs, fx + 0.003)
    b = mb.grid(rows, closed=True, rect=inset(A_LEATHER), W='toe_L')
    mb.fan([b + 4 * 14 + i for i in range(14)], (fx + 0.003, -0.211, 0.014), inset(A_LEATHER), 'toe_L')
    finalize('Boot_Toe', mb, 'armor', mirror=True, sharp=70)


def part_cape():
    """Outer cloth + an inner lining layer (darker via vertex colour, so the back of the cape never shows
    the bright outer face), with geometric folds and a back slit from CAPE_SLIT_V to the hem. Two
    vertex copies along the slit: the right flap is skinned to the R columns, the left flap to L."""
    mb = MB()
    mb.col = []
    nu, nv = 40, 36
    ic = nu // 2
    js = int(round(CAPE_SLIT_V * nv))
    cols = sorted(CAPE_COLS.items(), key=lambda kv: kv[1])
    e = 0.003
    u0, v0, u1, v1 = (C_CAPE[0] + e, C_CAPE[3] - e, C_CAPE[2] - e, C_CAPE[1] + e)

    def col_weights(u, v):
        if u <= cols[0][1]:
            return [(cols[0][0], 1.0)]
        if u >= cols[-1][1]:
            return [(cols[-1][0], 1.0)]
        k = 0
        while cols[k + 1][1] < u:
            k += 1
        f = (u - cols[k][1]) / (cols[k + 1][1] - cols[k][1])
        return [(cols[k][0], 1 - f), (cols[k + 1][0], f)]

    def W(u, v, side):
        cw = col_weights(u, v)
        if side and abs(u) < CAPE_COLS['L']:
            sp = smoothstep(CAPE_SLIT_V - 0.12, CAPE_SLIT_V + 0.08, v)
            own = 'R' if side == 'R' else 'L'
            d = {}
            for c, cf in cw:
                d[c] = d.get(c, 0) + cf * (1 - sp)
            d[own] = d.get(own, 0) + sp
            cw = list(d.items())
        out = {}
        for c, cf in cw:
            for bn, bw in chain_weights(['cape_%s_%02d' % (c, n + 1) for n in range(5)], v).items():
                out[bn] = out.get(bn, 0) + bw * cf
        top = 1 - smoothstep(0.0, 0.12, v)
        out = {k2: w2 * (1 - top) for k2, w2 in out.items()}
        out['spine_03'] = out.get('spine_03', 0) + top
        return out

    def place(i, j, side):
        u, v = -1 + 2 * i / nu, j / nv
        if v > CAPE_SLIT_V and side:
            gap = CAPE_SLIT_GAP * smoothstep(CAPE_SLIT_V, 1.0, v) ** 1.2
            u = -1 + (u + 1) * (1 - gap) if side == 'R' else 1 - (1 - u) * (1 - gap)
        return u, v

    def outward(u, v):
        # true surface normal of the folded outer cloth (finite differences), oriented away from the
        # body: the lining is offset along it, so it can never poke through the outer layer on fold
        # flanks or over the shoulders (it used to be offset along a horizontal approximation)
        p, Wd, k = cape_base(u, v)
        rough = Vector((2 * k * u / max(Wd, 1e-3), 1.0, 0.0)).normalized()
        h = 1e-3
        du = cape_point(min(u + h, 1.0), v) - cape_point(max(u - h, -1.0), v)
        dv = cape_point(u, min(v + h, 1.0)) - cape_point(u, max(v - h, 0.0))
        n = du.cross(dv)
        if n.length < 1e-9:
            return rough
        n.normalize()
        return n if n.dot(rough) >= 0 else -n

    # vertex table: (i, j, side) -> index; centre column is doubled below the slit
    keys = []
    for j in range(nv + 1):
        for i in range(nu + 1):
            if i == ic and j >= js:
                keys += [(i, j, 'R'), (i, j, 'L')]
            else:
                keys.append((i, j, 'R' if i < ic else ('L' if i > ic else None)))
    indexes = []
    for layer in (0, 1):
        base = len(mb.v)
        index = {}
        indexes.append(index)
        for (i, j, side) in keys:
            u, v = place(i, j, side)
            p = cape_point(u, v)
            f, amp = cape_fold(u, v)
            n = outward(u, v)
            ao = 1 - 0.42 * max(0.0, -f) * smoothstep(0.08, 0.5, v)
            ao *= 1 - 0.18 * (1 - smoothstep(0.0, 0.07, v))
            if layer == 1:
                p = p - n * CAPE_LINING
                ao *= 0.34
            index[(i, j, side)] = len(mb.v)
            mb.v.append(p)
            mb.w.append(W(u, v, side))
            mb.col.append((ao, ao, ao, 1.0))

        def vid(i, j, fside):
            k = (i, j, fside) if (i == ic and j >= js) else (i, j, 'R' if i < ic else ('L' if i > ic else None))
            return index[k]
        for j in range(nv):
            for i in range(nu):
                fside = 'R' if i < ic else 'L'
                f = [vid(i, j, fside), vid(i + 1, j, fside), vid(i + 1, j + 1, fside), vid(i, j + 1, fside)]
                q = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
                if layer == 1:
                    f, q = f[::-1], q[::-1]
                mb.f.append(f)
                mb.uv.append([(u0 + (u1 - u0) * a_, v0 + (v1 - v0) * b_) for a_, b_ in q])
    # rim strips joining the outer cloth and the lining along the side edges, the slit and the top, so
    # the cape shows its thickness at the silhouette (UVs sample just inside the embroidered border)
    O, Ln = indexes

    def rim(keys_, uc):
        for k in range(len(keys_) - 1):
            a_, b_ = keys_[k], keys_[k + 1]
            f = [O[a_], O[b_], Ln[b_], Ln[a_]]
            va, vb = a_[1] / nv, b_[1] / nv
            uu = u0 + (u1 - u0) * uc
            q = [(uu, v0 + (v1 - v0) * va), (uu, v0 + (v1 - v0) * vb), (uu + 0.002, v0 + (v1 - v0) * vb),
                 (uu + 0.002, v0 + (v1 - v0) * va)]
            mb.f.append(f)
            mb.uv.append(q)
    rim([(0, j, 'R') for j in range(nv + 1)][::-1], 0.012)
    rim([(nu, j, 'L') for j in range(nv + 1)], 0.986)
    rim([(i, 0, 'R' if i < ic else ('L' if i > ic else None)) for i in range(nu + 1)], 0.5)
    rim([(ic, j, 'R') for j in range(js, nv + 1)], 0.49)
    rim([(ic, j, 'L') for j in range(js, nv + 1)][::-1], 0.51)
    finalize('Cape', mb, 'cloth', recalc=False)


def part_pendant():
    P0, P1, P2 = (Vector(p) for p in TASSEL_PTS)

    def tw(p):
        # weight by height along the tassel chain
        if p.z > P1.z:
            f = (p.z - P1.z) / (P0.z - P1.z)
            return {'tassel_01': 1.0} if f < 0.85 else {'tassel_01': 0.6, 'hips': 0.4}
        f = (P1.z - p.z) / (P1.z - P2.z)
        return {'tassel_01': clamp(1 - f * 1.5, 0, 1), 'tassel_02': clamp(f * 1.5, 0, 1)}
    mb = MB()
    disc_c = P0.lerp(P1, 0.88)
    cord = [P0 + Vector((0, -0.004, 0)), P0.lerp(disc_c, 0.5), disc_c + Vector((0, 0, 0.034))]
    rows = tube_rows(cord, lambda j, a: 0.0035, 6, ref=Vector((1, 0, 0)))
    mb.grid(rows, closed=True, rect=inset(A_CORD), W=lambda i, j, p: tw(p))
    # knot + tassel below the disc
    kc = disc_c + Vector((0, -0.006, -0.05))
    tas = [kc + Vector((0, 0, 0.012)), kc, kc + Vector((0, -0.004, -0.02)), kc.lerp(P2, 0.5), P2 + Vector((0, 0, 0.0))]
    rk = [0.006, 0.013, 0.008, 0.013, 0.02]
    rows = tube_rows(tas, lambda j, a: rk[j] * (1 + 0.15 * math.sin(10 * a) * (j > 2)), 12, ref=Vector((1, 0, 0)))
    b = mb.grid(rows, closed=True, rect=inset(A_CORD), W=lambda i, j, p: tw(p))
    mb.fan([b + 4 * 12 + i for i in range(12)], P2 + Vector((0, 0, -0.01)), inset(A_CORD), 'tassel_02')
    finalize('Pendant_Cord_Tassel', mb, 'armor')
    # jade disc (bi)
    mb = MB()
    fwd = (P1 - P0).normalized().cross(Vector((1, 0, 0))).normalized() * -1
    e1 = Vector((1, 0, 0))
    e2 = fwd.cross(e1).normalized()
    prof = [(0.034, 0.005), (0.0115, 0.005), (0.0115, -0.005), (0.034, -0.005)]
    rows = []
    for j in range(25):
        th = 2 * math.pi * j / 24
        d = e1 * math.cos(th) + e2 * math.sin(th)
        rows.append([disc_c + d * r + fwd * h for r, h in prof])
    mb.grid(rows, closed=True, rect=inset(A_JADE), W=lambda i, j, p: tw(p))
    finalize('Pendant_Jade', mb, 'armor', sharp=40)
    mb = MB()
    cap = disc_c + e2 * 0.036
    rows = []
    for j in range(5):
        ph = j / 4 * math.pi
        rows.append([cap + e2 * (0.008 * math.cos(ph)) + (e1 * math.cos(2 * math.pi * i / 10) + fwd * math.sin(2 * math.pi * i / 10)) * (0.008 * math.sin(ph) + 1e-4) for i in range(10)])
    mb.grid(rows, closed=True, W=lambda i, j, p: tw(p))
    finalize('Pendant_Cap_Gold', mb, 'gold')


def part_sword():
    d = (SCAB_TIP - SCAB_TOP).normalized()
    L = (SCAB_TIP - SCAB_TOP).length
    side = (Vector((0, 0, 1)) - d * d.z).normalized()  # edge-up direction in the blade plane
    lat = d.cross(side).normalized()

    def path(t):
        return SCAB_TOP + d * (L * t) + side * (0.025 * math.sin(math.pi * t))
    pts = [path(j / 16) for j in range(17)]
    mb = MB()
    rows = []
    for j, p in enumerate(pts):
        t = j / 16
        wdt = 0.021 * (1 - 0.25 * t)
        th = 0.012 * (1 - 0.2 * t)
        rows.append([p + side * (wdt * math.cos(2 * math.pi * i / 10)) + lat * (th * math.sin(2 * math.pi * i / 10)) for i in range(10)])
    b = mb.grid(rows, closed=True, rect=inset(A_LACQ), W='scabbard')
    mb.fan([b + 16 * 10 + i for i in range(10)], path(1.0) + d * 0.012, inset(A_LACQ), 'scabbard')
    finalize('Scabbard', mb, 'armor')
    mb = MB()
    for (t0, t1, grow) in ((0.0, 0.05, 0.004), (0.14, 0.17, 0.003), (0.30, 0.33, 0.003), (0.90, 1.0, 0.003)):
        rows = []
        for k in range(3):
            t = lerp(t0, t1, k / 2)
            p = path(t)
            wdt = 0.021 * (1 - 0.25 * t) + grow
            th = 0.012 * (1 - 0.2 * t) + grow
            rows.append([p + side * (wdt * math.cos(2 * math.pi * i / 10)) + lat * (th * math.sin(2 * math.pi * i / 10)) for i in range(10)])
        mb.grid(rows, closed=True, rect=inset(A_GOLDT), W='scabbard')
    finalize('Scabbard_Fittings', mb, 'armor', sharp=50)
    # sword: guard, grip, pommel, hidden blade (rigid to 'weapon')
    hd = -d
    g = SCAB_TOP + hd * 0.012
    mb = MB()
    rows = []
    for (o, rx, rz) in ((-0.005, 0.040, 0.032), (0.005, 0.040, 0.032), (0.007, 0.030, 0.024)):
        rows.append([g + hd * o + side * (rx * math.cos(2 * math.pi * i / 18)) + lat * (rz * math.sin(2 * math.pi * i / 18)) for i in range(18)])
    mb.grid(rows, closed=True, W='weapon')
    pm = g + hd * 0.215
    rows = []
    for (o, r) in ((-0.012, 0.018), (0.0, 0.020), (0.010, 0.017), (0.016, 0.008)):
        rows.append([pm + hd * o + side * (r * math.cos(2 * math.pi * i / 12)) + lat * (r * 0.8 * math.sin(2 * math.pi * i / 12)) for i in range(12)])
    mb.grid(rows, closed=True, W='weapon')
    finalize('Sword_Gold', mb, 'gold', sharp=50)
    mb = MB()
    rows = []
    for j in range(7):
        t = j / 6
        p = g + hd * lerp(0.007, 0.205, t)
        r = 0.0155 + 0.0015 * math.sin(math.pi * t)
        rows.append([p + side * (r * math.cos(2 * math.pi * i / 10)) + lat * (r * 0.8 * math.sin(2 * math.pi * i / 10)) for i in range(10)])
    mb.grid(rows, closed=True, rect=inset(A_BLUE), W='weapon')
    # blade (inside the scabbard until drawn)
    rows = []
    for j in range(9):
        t = j / 8
        p = g + d * (0.68 * t) + side * (0.018 * math.sin(math.pi * t))
        wd = 0.017 * (1 - 0.35 * t) if t < 1 else 0.001
        rows.append([p - side * wd, p + lat * 0.0035 - side * wd * 0.2, p + side * wd, p - lat * 0.0035 - side * wd * 0.2])
    mb.grid(rows, closed=True, rect=inset(A_BLADE), W='weapon')
    finalize('Sword_Grip_Blade', mb, 'armor', sharp=40)


def build_parts():
    log('mesh: helmet')
    part_helmet()
    log('mesh: plume')
    part_plume()
    log('mesh: torso/waist')
    part_torso()
    part_waist()
    log('mesh: pauldrons/arms/legs')
    part_pauldrons()
    part_arms()
    part_legs()
    log('mesh: mantle')
    part_scarf()   # after the armour: the drape is pushed clear of the pauldrons and cuirass
    log('mesh: cape/pendant/sword')
    part_cape()
    part_pendant()
    part_sword()


# =============================================================================================
# Animation (procedural keyframing with analytic leg IK; feet planted relative to authored speed)
# =============================================================================================
LEG = {}
SIDES = (('L', 1), ('R', -1))
HEEL_OFF = Vector((0.0, 0.055, -0.095))
BALL_OFF = Vector((0.004, -0.135, -0.095))
ANKLE_H = 0.095


def ankle_from(F, theta, psi):
    """F: ground point under the ankle when flat. theta>0 toes up (heel pivot), <0 heel up (ball pivot)."""
    R = Matrix.Rotation(psi, 3, 'Z') @ Matrix.Rotation(-theta, 3, 'X')
    Rz = Matrix.Rotation(psi, 3, 'Z')
    if theta >= 0:
        off = HEEL_OFF
    else:
        off = BALL_OFF
    pivot = Vector(F) + Rz @ Vector((off.x, off.y, 0.0))
    return pivot - R @ off


def rot_arm(name, pitch=0.0, roll=0.0, yaw=0.0):
    R = REST[name]['m3']
    D = Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(roll, 3, 'Y')
    return (R.inverted() @ D @ R).to_quaternion()


def hips_R(P):
    return Matrix.Rotation(P['hyaw'], 3, 'Z') @ Matrix.Rotation(P['hp'], 3, 'X') @ Matrix.Rotation(P['hr'], 3, 'Y')


def smin(a, b, k=0.012):
    return -k * math.log(math.exp(-a / k) + math.exp(-b / k))


def clamp_hips(P):
    """Lower the hips so both ankle targets are reachable (soft-min keeps the motion smooth)."""
    R = hips_R(P)
    hz = P['hz']
    for s, sg in SIDES:
        J0 = R @ (REST['thigh_' + s]['head'] - REST['hips']['head'])
        A = Vector((P[s + '_ax'], P[s + '_ay'], P[s + '_az']))
        Lm = (REST['thigh_' + s]['len'] + REST['shin_' + s]['len']) * 0.992
        dx, dy = A.x - (P['hx'] + J0.x), A.y - (P['hy'] + J0.y)
        dxy2 = dx * dx + dy * dy
        hmax = A.z - J0.z + math.sqrt(max(0.0, Lm * Lm - dxy2))
        hz = smin(hz, hmax)
    P['hz'] = hz
    return P


def set_bone_dir(pb, name, ydir, hinge, head):
    R = REST[name]['m3']
    yr = R.col[1].copy()
    hr = REST[name]['hinge']
    hr_o = (hr - yr * hr.dot(yr)).normalized()
    zr = hr_o.cross(yr)
    h_o = (hinge - ydir * hinge.dot(ydir)).normalized()
    zn = h_o.cross(ydir)
    Fr = Matrix((hr_o, yr, zr)).transposed()
    Fn = Matrix((h_o, ydir, zn)).transposed()
    M = Fn @ Fr.transposed() @ R
    pb.matrix = Matrix.Translation(head) @ M.to_4x4()


def apply_params(arm, P):
    pbs = arm.pose.bones
    for pb in pbs:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    hr = REST['hips']
    pbs['hips'].location = hr['m3'].inverted() @ (Vector((P['hx'], P['hy'], P['hz'])) - hr['head'])
    pbs['hips'].rotation_quaternion = rot_arm('hips', P['hp'], P['hr'], P['hyaw'])
    for b, k in (('spine_01', 'sp1'), ('spine_02', 'sp2'), ('spine_03', 'sp3'), ('neck', 'neck'), ('head', 'head')):
        pbs[b].rotation_quaternion = rot_arm(b, P[k + '_p'], P[k + '_r'], P[k + '_y'])
    for s, sg in SIDES:
        pbs['shoulder_' + s].rotation_quaternion = rot_arm('shoulder_' + s, 0.0, -sg * P[s + '_clav_e'], -sg * P[s + '_clav_f'])
        pbs['upperarm_' + s].rotation_quaternion = rot_arm('upperarm_' + s, -P[s + '_flex'], -sg * P[s + '_abd'], -sg * P[s + '_twist'])
        pbs['forearm_' + s].rotation_quaternion = rot_arm('forearm_' + s, -P[s + '_el'], 0.0, -sg * P[s + '_pron'])
        pbs['hand_' + s].rotation_quaternion = rot_arm('hand_' + s, -P[s + '_hflex'], 0.0, 0.0)
    bpy.context.view_layer.update()
    flex = {}
    for s, sg in SIDES:
        th, sh, ft = pbs['thigh_' + s], pbs['shin_' + s], pbs['foot_' + s]
        H = th.head.copy()
        A = Vector((P[s + '_ax'], P[s + '_ay'], P[s + '_az']))
        L1, L2 = REST['thigh_' + s]['len'], REST['shin_' + s]['len']
        D = A - H
        d = clamp(D.length, abs(L1 - L2) + 0.02, (L1 + L2) * 0.9995)
        LEG.setdefault('maxover', 0.0)
        LEG['maxover'] = max(LEG['maxover'], D.length - (L1 + L2) * 0.9995)
        a = D.normalized()
        pole = Matrix.Rotation(P['hyaw'] * 0.6 + P[s + '_fyaw'] * 0.5, 3, 'Z') @ Vector((0.12 * sg, -1, 0))
        ph = float(P.get('pole_hips', 0.0))
        if ph > 1e-4:
            pole = pole.lerp(hips_R(P) @ Vector((0.12 * sg, -1, 0)), ph)
        n = (pole - a * pole.dot(a)).normalized()
        ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)
        sa = math.sqrt(1 - ca * ca)
        K = H + (a * ca + n * sa) * L1
        Ae = H + a * d
        hinge = n.cross(a).normalized()
        set_bone_dir(th, 'thigh_' + s, (K - H).normalized(), hinge, H)
        bpy.context.view_layer.update()
        set_bone_dir(sh, 'shin_' + s, (Ae - K).normalized(), hinge, K)
        bpy.context.view_layer.update()
        Rf = Matrix.Rotation(P[s + '_fyaw'], 3, 'Z') @ Matrix.Rotation(-P[s + '_pitch'], 3, 'X')
        if ph > 1e-4:
            Rf = Rf.to_quaternion().slerp((hips_R(P) @ Rf).to_quaternion(), ph).to_matrix()
        ft.matrix = Matrix.Translation(Ae) @ (Rf @ REST['foot_' + s]['m3']).to_4x4()
        bpy.context.view_layer.update()
        pbs['toe_' + s].rotation_quaternion = rot_arm('toe_' + s, -P[s + '_toe'], 0, 0)
        # thigh flexion measured in the pelvis frame (a world-frame angle wraps at +-180 deg when the
        # body is upside down in the roll and flicks the skirt panels across in one frame)
        kd = (hips_R(P).inverted() @ (K - H)).normalized()
        flex[s] = math.atan2(-kd.y, -kd.z) - math.atan2(-(REST['thigh_' + s]['tail'] - REST['thigh_' + s]['head']).normalized().y,
                                                     -(REST['thigh_' + s]['tail'] - REST['thigh_' + s]['head']).normalized().z)
    # skirt panels follow the thighs (springs add secondary motion at runtime)
    fl, fr = flex['L'], flex['R']
    sk = {
        'FL': (-0.80 * max(0, fl) + 0.25 * max(0, -fl), 0.35 * max(0, fl)),
        'FR': (-0.80 * max(0, fr) + 0.25 * max(0, -fr), 0.35 * max(0, fr)),
        'L': (-0.40 * fl, 0.1 * abs(fl)),
        'R': (-0.40 * fr, 0.1 * abs(fr)),
        'BL': (0.40 * max(0, -fl) - 0.2 * max(0, fl), -0.15 * max(0, -fl)),
        'BR': (0.40 * max(0, -fr) - 0.2 * max(0, fr), -0.15 * max(0, -fr)),
        'B': (0.25 * max(0, -fl, -fr), -0.08 * max(0, -fl, -fr)),
    }
    for ch, (p1, p2) in sk.items():
        pbs['skirt_%s_01' % ch].rotation_quaternion = rot_arm('skirt_%s_01' % ch, p1, 0, 0)
        pbs['skirt_%s_02' % ch].rotation_quaternion = rot_arm('skirt_%s_02' % ch, p2, 0, 0)
    apply_arms_weapon(arm, P)


def grip_frame(b, f):
    """Hand axes for a fist holding a handle along blade dir b, forearm dir f (elbow->wrist)."""
    y0 = f - b * f.dot(b)
    if y0.length < 1e-4:
        y0 = Vector((0, 0, -1)) - b * b.z
    y0.normalize()
    Zh = b * math.cos(GRIP_TAU) - y0 * math.sin(GRIP_TAU)
    Yh = b * math.sin(GRIP_TAU) + y0 * math.cos(GRIP_TAU)
    return Yh.cross(Zh), Yh, Zh


def arm_ik(arm, s, G, b, pole, w):
    """Two-bone arm IK: put the fist's grip centre at G holding a handle along b; elbow toward `pole`.
    w blends from the FK pose already on the bones (0) to the IK pose (1)."""
    pbs = arm.pose.bones
    names = ('upperarm_' + s, 'forearm_' + s, 'hand_' + s)
    fk = [(pbs[n].rotation_quaternion.copy(), pbs[n].location.copy()) for n in names]
    S = pbs[names[0]].head.copy()
    L1, L2 = REST[names[0]]['len'], REST[names[1]]['len']
    gl = GRIP_LOCAL[s]
    b = b.normalized()
    pole = pole.normalized()
    f = (G - S).normalized()
    for _ in range(5):
        Xh, Yh, Zh = grip_frame(b, f)
        Wp = G - (Xh * gl.x + Yh * gl.y + Zh * gl.z)
        D = Wp - S
        d = clamp(D.length, abs(L1 - L2) + 0.03, (L1 + L2) * 0.999)
        a = D.normalized()
        n = pole - a * pole.dot(a)
        if n.length < 1e-4:
            n = Vector((0, 0, -1)) - a * a.z
        n.normalize()
        ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)
        sa = math.sqrt(max(0.0, 1 - ca * ca))
        K = S + (a * ca + n * sa) * L1
        Wr = S + a * d
        f = (Wr - K).normalized()
    hinge = n.cross(a).normalized()
    set_bone_dir(pbs[names[0]], names[0], (K - S).normalized(), hinge, S)
    bpy.context.view_layer.update()
    set_bone_dir(pbs[names[1]], names[1], f, hinge, K)
    bpy.context.view_layer.update()
    Xh, Yh, Zh = grip_frame(b, f)
    pbs[names[2]].matrix = Matrix.Translation(Wr) @ Matrix((Xh, Yh, Zh)).transposed().to_4x4()
    bpy.context.view_layer.update()
    if w < 0.999:
        for nm, (q, l) in zip(names, fk):
            pb = pbs[nm]
            qi = pb.rotation_quaternion.copy()
            if q.dot(qi) < 0:
                qi.negate()
            pb.rotation_quaternion = q.slerp(qi, w)
            pb.location = l.lerp(pb.location.copy(), w)
            bpy.context.view_layer.update()


def bone_delta(arm, name):
    """Posed armature-space matrix x rest inverse: maps rest-space points of a bone to their posed place."""
    return arm.pose.bones[name].matrix @ arm.data.bones[name].matrix_local.inverted()


def apply_arms_weapon(arm, P):
    pbs = arm.pose.bones
    if P.get('R_ikw', 0.0) > 1e-3:
        G, b = Vector(P['R_g']), Vector(P['R_b']).normalized()
        w = float(P.get('R_scab', 0.0))
        if w > 1e-4:
            # hand on the hilt of the sheathed sword, pulled R_draw metres out along the scabbard axis
            d, _ = sword_rest_frame()
            Ms = bone_delta(arm, 'scabbard')
            dp = (Ms.to_3x3() @ d).normalized()
            guard = Ms @ arm.data.bones['weapon'].head_local
            Gs = guard - dp * SWORD_GUARD - dp * float(P.get('R_draw', 0.0))
            G = G.lerp(Gs, w)
            b = b.slerp(dp, w) if b.dot(dp) > -0.99 else dp
        arm_ik(arm, 'R', G, b, Vector(P['R_p']), float(P['R_ikw']))
    if P.get('L_ikw', 0.0) > 1e-3:
        bpy.context.view_layer.update()
        gm = pbs['grip_R'].matrix
        blade = -gm.col[1].xyz.normalized()
        G_h = gm.translation - blade * (SWORD_GUARD + 0.095)
        d, _ = sword_rest_frame()
        Ms = bone_delta(arm, 'scabbard')
        G_s = Ms @ (SCAB_TOP + d * 0.075)
        b_s = (Ms.to_3x3() @ -d).normalized()
        h = float(P.get('L_hdl', 0.0))
        arm_ik(arm, 'L', G_s.lerp(G_h, h), b_s.lerp(blade, h).normalized(), Vector(P['L_p']), float(P['L_ikw']))
    bpy.context.view_layer.update()
    if P.get('wpn', 0.0) >= 0.5:
        pbs['weapon'].matrix = pbs['grip_R'].matrix.copy()
    else:
        pbs['weapon'].matrix = bone_delta(arm, 'scabbard') @ arm.data.bones['weapon'].matrix_local
    bpy.context.view_layer.update()


PARAM_KEYS = ['hx', 'hy', 'hz', 'hp', 'hr', 'hyaw'] + [b + '_' + c for b in ('sp1', 'sp2', 'sp3', 'neck', 'head') for c in 'pry'] + \
             [s + '_' + k for s in 'LR' for k in ('clav_e', 'clav_f', 'flex', 'abd', 'twist', 'el', 'pron', 'hflex',
                                                    'ax', 'ay', 'az', 'pitch', 'fyaw', 'toe')]


def blank():
    return {k: 0.0 for k in PARAM_KEYS}


def set_foot(P, s, A, theta, psi, toe):
    P[s + '_ax'], P[s + '_ay'], P[s + '_az'] = A.x, A.y, A.z
    P[s + '_pitch'], P[s + '_fyaw'], P[s + '_toe'] = theta, psi, toe


# Idle stance (ground points under the ankles)
IDLE_F = {'L': Vector((0.128, -0.07, 0.0)), 'R': Vector((-0.124, 0.055, 0.0))}
IDLE_YAW = {'L': 11 * D2R, 'R': -15 * D2R}
IDLE_T = 5.0


def idle_params(t):
    P = blank()
    w = 2 * math.pi * t / IDLE_T
    b = math.sin(2 * w)            # breath (2 per loop)
    P['hx'] = 0.014 * math.sin(w)
    P['hy'] = 0.012 + 0.003 * math.sin(w + 1.0)
    P['hz'] = 0.945 + 0.003 * math.sin(2 * w + 0.6)
    P['hp'] = 1.0 * D2R
    P['hr'] = -1.4 * D2R * math.sin(w)
    P['hyaw'] = 2.5 * D2R * math.sin(w + 0.4) + 3 * D2R
    P['sp1_p'], P['sp1_r'], P['sp1_y'] = 0.5 * D2R, 0.9 * D2R * math.sin(w), -1.0 * D2R * math.sin(w + 0.4)
    P['sp2_p'], P['sp2_r'], P['sp2_y'] = (1.0 - 0.9 * b) * D2R, 0.4 * D2R * math.sin(w), -1.0 * D2R * math.sin(w + 0.4) - 2 * D2R
    P['sp3_p'], P['sp3_y'] = (-1.5 - 1.2 * b) * D2R, -0.5 * D2R * math.sin(w + 0.4)
    P['neck_p'] = 3.0 * D2R + 0.6 * D2R * b
    P['head_p'] = -5.0 * D2R + 1.0 * D2R * math.sin(w + 2.2)
    P['head_y'] = 4.0 * D2R * math.sin(w + 2.0) - 1.0 * D2R
    P['head_r'] = 1.0 * D2R * math.sin(w + 1.0)
    for s, sg in SIDES:
        P[s + '_clav_e'] = (1.2 * b + 1.0) * D2R
        P[s + '_clav_f'] = 2 * D2R
        P[s + '_flex'] = (4.0 + 1.5 * math.sin(w + 1.0 + sg)) * D2R
        P[s + '_abd'] = (4.0 if s == 'L' else 0.0) * D2R   # left arm held clear of the sword hilt
        P[s + '_twist'] = 6 * D2R
        P[s + '_el'] = (17.0 + 2.0 * b) * D2R
        P[s + '_pron'] = 10 * D2R
        P[s + '_hflex'] = 9.0 * D2R
        set_foot(P, s, IDLE_F[s] + Vector((0, 0, ANKLE_H)), 0.0, IDLE_YAW[s], 0.0)
    return clamp_hips(P)


class Gait:
    def __init__(self, **kw):
        self.__dict__.update(kw)
        self.S = self.v * self.T
        self.F_on = self.F_center - self.S * self.beta / 2

    def foot(self, psi, s):
        """psi: local phase (0 = heel strike). Returns ankle target, pitch, yaw, toe."""
        sg = 1 if s == 'L' else -1
        x = self.x * sg
        yaw = self.yaw * sg
        psi %= 1.0
        if psi < self.beta:
            tau = psi / self.beta
            if tau < self.tau_flat:
                th = lerp(self.th_on, 0.0, smoothstep(0, 1, tau / self.tau_flat))
            elif tau < self.tau_heel:
                th = 0.0
            else:
                q = (tau - self.tau_heel) / (1 - self.tau_heel)
                th = self.th_off * (q ** 1.6)
            F = Vector((x, self.F_on + self.S * psi, 0.0))
            A = ankle_from(F, th, yaw)
            return A, th, yaw, max(0.0, -th)
        sw = (psi - self.beta) / (1 - self.beta)
        A0 = ankle_from(Vector((x, self.F_on + self.S * self.beta, 0)), self.th_off, yaw)
        A1 = ankle_from(Vector((x, self.F_on, 0)), self.th_on, yaw)
        keys = [(0.0, (A0.y, A0.z, self.th_off))]
        for (ss, fy, dz, th) in self.swing:
            y = lerp(A0.y, A1.y, fy) if isinstance(fy, float) and fy <= 1.5 else fy
            keys.append((ss, (y, dz(A0, A1) if callable(dz) else dz, th)))
        keys.append((1.0, (A1.y, A1.z, self.th_on)))
        y, z, th = interp_keys(keys, sw)
        toe = max(0.0, -self.th_off) * (1 - smoothstep(0.0, 0.35, sw))
        return Vector((x, y, z)), th, yaw, toe


WALK = Gait(T=1.0, v=1.7, beta=0.55, x=0.095, yaw=6 * D2R, th_on=15 * D2R, th_off=-32 * D2R, tau_flat=0.16,
            tau_heel=0.52, F_center=0.06,
            swing=[(0.22, 0.10, lambda a0, a1: a0.z + 0.045, -18 * D2R), (0.5, 0.5, 0.152, -4 * D2R),
                   (0.80, 1.06, lambda a0, a1: a1.z + 0.03, 20 * D2R)])
RUN = Gait(T=41 / 60, v=5.5, beta=0.23, x=0.07, yaw=3 * D2R, th_on=7 * D2R, th_off=-48 * D2R, tau_flat=0.14,
           tau_heel=0.40, F_center=0.13,
           # late swing: reach ahead, then retract the foot backwards (relative to the body) so it meets
           # the ground at close to zero ground speed (no skating touchdown)
           swing=[(0.15, -0.04, lambda a0, a1: a0.z + 0.15, -45 * D2R), (0.38, 0.42, 0.44, -24 * D2R),
                  (0.60, 1.24, 0.30, 4 * D2R), (0.80, 1.27, 0.14, 10 * D2R), (0.93, 1.17, lambda a0, a1: a1.z + 0.03, 9 * D2R)])


def walk_params(ph):
    P = blank()
    c = math.cos(2 * math.pi * ph)
    sn = math.sin(2 * math.pi * ph)
    P['hx'] = 0.016 * math.sin(2 * math.pi * (ph - 0.02))
    P['hy'] = 0.01 + 0.008 * math.cos(4 * math.pi * ph)
    P['hz'] = 0.948 - 0.03 * math.cos(4 * math.pi * (ph - 0.03))
    P['hp'] = 3.0 * D2R + 1.0 * D2R * math.cos(4 * math.pi * (ph - 0.1))
    P['hr'] = -3.2 * D2R * math.sin(2 * math.pi * (ph - 0.02))
    P['hyaw'] = -7.0 * D2R * c
    P['sp1_p'], P['sp1_r'], P['sp1_y'] = 1.0 * D2R, 2.0 * D2R * sn, 2.0 * D2R * c
    P['sp2_p'], P['sp2_r'], P['sp2_y'] = 1.5 * D2R, 0.6 * D2R * sn, 3.0 * D2R * c
    P['sp3_p'], P['sp3_y'] = 0.5 * D2R + 0.8 * D2R * math.cos(4 * math.pi * ph), 3.5 * D2R * c
    P['neck_p'] = 2 * D2R
    P['head_p'] = -(P['hp'] + P['sp1_p'] + P['sp2_p'] + P['sp3_p']) * 0.7 - 2 * D2R
    P['head_y'] = -(P['hyaw'] + P['sp1_y'] + P['sp2_y'] + P['sp3_y']) * 0.85
    P['head_r'] = -(P['hr'] + P['sp1_r'] + P['sp2_r']) * 0.6
    for s, sg in SIDES:
        cc = math.cos(2 * math.pi * (ph - 0.05) + (0 if s == 'L' else math.pi))
        P[s + '_flex'] = (3.0 - 17.0 * cc) * D2R
        P[s + '_el'] = (17.0 + 12.0 * max(0.0, -cc)) * D2R
        P[s + '_abd'] = 0.0 * D2R
        P[s + '_twist'] = 6 * D2R
        P[s + '_pron'] = 25 * D2R
        P[s + '_hflex'] = (8 + 4 * max(0.0, -cc)) * D2R
        P[s + '_clav_f'] = -2.0 * D2R * cc
        P[s + '_clav_e'] = 1.0 * D2R
        A, th, yw, toe = WALK.foot(ph - (0.0 if s == 'L' else 0.5), s)
        set_foot(P, s, A, th, yw, toe)
    return clamp_hips(P)


def run_params(ph):
    P = blank()
    c = math.cos(2 * math.pi * (ph - 0.03))
    sn = math.sin(2 * math.pi * ph)
    P['hx'] = 0.008 * math.sin(2 * math.pi * (ph - 0.04))
    P['hy'] = -0.02
    P['hz'] = 0.94 + 0.03 * math.cos(4 * math.pi * (ph - 0.36))
    P['hp'] = 9.0 * D2R + 1.5 * D2R * math.cos(4 * math.pi * (ph - 0.2))
    P['hr'] = -4.0 * D2R * math.sin(2 * math.pi * (ph - 0.02))
    P['hyaw'] = -11.0 * D2R * c
    P['sp1_p'], P['sp1_r'], P['sp1_y'] = 3.0 * D2R, 2.5 * D2R * sn, 4.0 * D2R * c
    P['sp2_p'], P['sp2_r'], P['sp2_y'] = 3.5 * D2R + 1.0 * D2R * math.cos(4 * math.pi * (ph - 0.15)), 1.0 * D2R * sn, 6.5 * D2R * c
    P['sp3_p'], P['sp3_y'] = 1.5 * D2R, 6.5 * D2R * c
    P['neck_p'] = 1 * D2R
    P['head_p'] = -(P['hp'] + P['sp1_p'] + P['sp2_p'] + P['sp3_p']) * 0.75
    P['head_y'] = -(P['hyaw'] + P['sp1_y'] + P['sp2_y'] + P['sp3_y']) * 0.9
    P['head_r'] = -(P['hr'] + P['sp1_r'] + P['sp2_r']) * 0.6
    for s, sg in SIDES:
        cc = math.cos(2 * math.pi * (ph - 0.03) + (0 if s == 'L' else math.pi))
        flex = 12.0 - 48.0 * cc
        P[s + '_flex'] = flex * D2R
        P[s + '_el'] = (80.0 + 22.0 * (flex - 12.0) / 48.0) * D2R
        P[s + '_abd'] = (9.0 - 5.0 * max(0.0, -cc)) * D2R
        P[s + '_twist'] = (10 + 10 * max(0.0, -cc)) * D2R
        P[s + '_pron'] = 35 * D2R
        P[s + '_hflex'] = 12 * D2R
        P[s + '_clav_f'] = -5.0 * D2R * cc
        P[s + '_clav_e'] = (2.0 + 2.0 * max(0.0, -cc)) * D2R
        A, th, yw, toe = RUN.foot(ph - (0.0 if s == 'L' else 0.5), s)
        set_foot(P, s, A, th, yw, toe)
    return clamp_hips(P)


STOP_T = 0.6


def stop_travel(t):
    D, k = 0.65, 7.0
    return D * (1 - math.exp(-k * t)) / (1 - math.exp(-k * STOP_T))


def runstop_params(t, plant='L'):
    other = 'R' if plant == 'L' else 'L'
    ph0 = 0.0 if plant == 'L' else 0.5
    psg = 1 if plant == 'L' else -1
    R0 = run_params(ph0)
    I0 = idle_params(0.0)

    def mod(base, **kw):
        P = dict(base)
        for k, v in kw.items():
            P[k] = v
        return P
    k1 = mod(I0, hz=0.86, hp=-3 * D2R, sp1_p=0.0, sp2_p=-2 * D2R, sp3_p=-2 * D2R, head_p=4 * D2R, hx=0.03 * psg, hy=0.0,
             L_flex=24 * D2R, R_flex=24 * D2R, L_abd=17 * D2R, R_abd=17 * D2R, L_el=50 * D2R, R_el=50 * D2R,
             L_clav_e=4 * D2R, R_clav_e=4 * D2R)
    k2 = mod(I0, hz=0.875, hp=7 * D2R, sp2_p=5 * D2R, sp3_p=4 * D2R, head_p=-8 * D2R, hx=0.01 * psg,
             L_flex=12 * D2R, R_flex=12 * D2R, L_el=32 * D2R, R_el=32 * D2R)
    k3 = mod(I0, hz=0.93, hp=2.5 * D2R, sp2_p=1.5 * D2R, L_flex=6 * D2R, R_flex=6 * D2R, L_el=21 * D2R, R_el=21 * D2R)
    times = [0.0, 0.13, 0.30, 0.45, STOP_T]
    poses = [R0, k1, k2, k3, I0]
    P = {}
    for k in PARAM_KEYS:
        P[k] = interp_keys(list(zip(times, [p[k] for p in poses])), t)
    # ---- feet
    d = stop_travel
    # plant foot: planted at the run touchdown, then a short repositioning step into the idle stance
    xP, yawP = RUN.x * psg, RUN.yaw * psg
    F0 = Vector((xP, RUN.F_on, 0.0))
    t_lift, t_land = 0.30, 0.46
    if t <= t_lift:
        th = lerp(RUN.th_on, 0.0, smoothstep(0, 0.07, t)) if t < 0.07 else -22 * D2R * smoothstep(0.23, t_lift, t)
        F = F0 + Vector((0, d(t), 0))
        A = ankle_from(F, th, yawP)
        set_foot(P, plant, A, th, yawP, max(0, -th))
    else:
        Fl = IDLE_F[plant] - Vector((0, d(STOP_T) - d(t_land), 0))
        A0 = ankle_from(F0 + Vector((0, d(t_lift), 0)), -22 * D2R, yawP)
        A1 = ankle_from(Fl, 4 * D2R, IDLE_YAW[plant])
        if t < t_land:
            s = (t - t_lift) / (t_land - t_lift)
            y, z, th, x, yw = interp_keys([(0, (A0.y, A0.z, -22 * D2R, A0.x, yawP)),
                                            (0.5, ((A0.y + A1.y) / 2, max(A0.z, A1.z) + 0.06, -4 * D2R, (A0.x + A1.x) / 2, (yawP + IDLE_YAW[plant]) / 2)),
                                            (1, (A1.y, A1.z, 4 * D2R, A1.x, IDLE_YAW[plant]))], s)
            set_foot(P, plant, Vector((x, y, z)), th, yw, 22 * D2R * (1 - smoothstep(0, 0.4, s)))
        else:
            th = 4 * D2R * (1 - smoothstep(t_land, t_land + 0.07, t))
            F = IDLE_F[plant] - Vector((0, d(STOP_T) - d(t), 0))
            set_foot(P, plant, ankle_from(F, th, IDLE_YAW[plant]), th, IDLE_YAW[plant], 0.0)
    # other foot: finishes its run swing, plants beside, rides the remaining travel into the idle stance
    t_pl = 0.22
    osg = -psg
    if t < t_pl:
        a_run, th_run, yw_run, toe_run = RUN.foot(0.5 + 0.0, other)
        a_run2, th_run2, _, _ = RUN.foot(0.5 + 0.06 / RUN.T, other)
        Fp = IDLE_F[other] - Vector((0, d(STOP_T) - d(t_pl), 0))
        A1 = ankle_from(Fp, 9 * D2R, IDLE_YAW[other])
        y, z, th, x, yw = interp_keys([(0.0, (a_run.y, a_run.z, th_run, a_run.x, yw_run)),
                                        (0.06, (a_run2.y, a_run2.z, th_run2, a_run2.x, yw_run)),
                                        (0.15, (lerp(a_run2.y, A1.y, 0.8), A1.z + 0.07, 6 * D2R, lerp(a_run2.x, A1.x, 0.7), IDLE_YAW[other])),
                                        (t_pl, (A1.y, A1.z, 9 * D2R, A1.x, IDLE_YAW[other]))], t)
        set_foot(P, other, Vector((x, y, z)), th, yw, 0.0)
    else:
        th = 9 * D2R * (1 - smoothstep(t_pl, t_pl + 0.07, t))
        F = IDLE_F[other] - Vector((0, d(STOP_T) - d(t), 0))
        set_foot(P, other, ankle_from(F, th, IDLE_YAW[other]), th, IDLE_YAW[other], 0.0)
    return clamp_hips(P)


# ---------------------------------------------------------------------------------------------
# Combat one-shots. Poses are keyed specs (body params + IK targets) interpolated with Catmull-Rom.
# Right-hand sword targets: R_g = grip centre, R_b = blade direction, R_p = elbow pole (armature space:
# +X = knight's left, -Y = forward, +Z = up). R_scab/R_draw pin the hand to the sheathed hilt.
# ---------------------------------------------------------------------------------------------
IK_DEF = dict(R_g=(-0.22, -0.08, 0.93), R_b=(0.10, -0.82, -0.50), R_p=(-0.35, 0.80, -0.30), R_ikw=0.0,
              R_scab=0.0, R_draw=0.0, L_ikw=0.0, L_hdl=0.0, L_p=(0.70, 0.30, -0.50), pole_hips=0.0)
LOW_READY = dict(R_g=(-0.215, -0.10, 0.935), R_b=(0.12, -0.80, -0.52), R_p=(-0.35, 0.80, -0.30), R_ikw=1.0)
ATTACK_HIT = {'Attack1': 0.28, 'Attack2': 0.25, 'Attack3': 0.36, 'Finisher': 0.60}
ATTACK_T = {'Attack1': 0.70, 'Attack2': 0.62, 'Attack3': 0.80, 'Finisher': 1.20}
T_DRAW = 0.13
SHEATHE_T, T_SHEATHED = 0.80, 0.48
DODGE_T, HIT_T, DIE_T = 0.55, 0.35, 1.6


def pose(base, feet=None, sp=None, **kw):
    """Copy of `base` with IK defaults, a spine distribution sp=(pitch, roll, yaw) and foot specs
    feet={'L': (Fx, Fy, yaw, theta, lift)} (ground point under the ankle)."""
    P = dict(base)
    for k, v in IK_DEF.items():
        P.setdefault(k, v)
    if sp is not None:
        for b, f in (('sp1', 0.3), ('sp2', 0.4), ('sp3', 0.3)):
            P[b + '_p'], P[b + '_r'], P[b + '_y'] = sp[0] * f, sp[1] * f, sp[2] * f
    for k, v in kw.items():
        P[k] = v
    for sd, spec in (feet or {}).items():
        Fx, Fy, yaw, th, lift = spec
        A = ankle_from(Vector((Fx, Fy, 0.0)), th, yaw) + Vector((0, 0, lift))
        set_foot(P, sd, A, th, yaw, max(0.0, -th) * 0.6)
    return P


def keyed(keys, post=None):
    names = list(keys[0][1].keys())
    for _, P in keys:
        assert set(P.keys()) == set(names)
    tab = {k: [(t, P[k]) for t, P in keys] for k in names}

    def fn(t):
        P = {k: interp_keys(tab[k], t) for k in names}
        for k in ('R_ikw', 'R_scab', 'L_ikw', 'L_hdl', 'pole_hips'):
            P[k] = clamp(P[k], 0.0, 1.0)
        P['R_draw'] = max(0.0, P['R_draw'])
        if post:
            post(P, t)
        return clamp_hips(P)
    return fn


def D(*v):
    return tuple(Vector(v).normalized())


def idle0():
    return pose(idle_params(0.0))


def low_ready(**kw):
    P = pose(idle_params(0.0), **LOW_READY)
    P.update(kw)
    return P


IR = None  # idle right/left ground points (filled lazily)


def feet_idle(**over):
    f = {s: (IDLE_F[s].x, IDLE_F[s].y, IDLE_YAW[s], 0.0, 0.0) for s in 'LR'}
    f.update(over)
    return f


def attack1_fn():
    Rf = (-0.145, -0.215, -8 * D2R, 0.0, 0.0)          # right foot planted forward
    Rmid = (-0.138, -0.08, -4 * D2R, -8 * D2R, 0.055)    # mid-step
    base = idle_params(0.0)
    K = [
        (0.00, idle0()),
        (0.07, pose(base, feet_idle(R=Rmid), sp=(4 * D2R, 0, 12 * D2R), hz=0.915, hp=4 * D2R, hyaw=6 * D2R, head_y=-12 * D2R,
                    R_g=(0.10, -0.20, 1.05), R_b=D(0.3, 0.4, -0.85), R_p=(-0.6, -0.6, -0.4), R_ikw=0.85, R_scab=0.9,
                    L_ikw=0.8)),
        (0.13, pose(base, feet_idle(R=Rf), sp=(5 * D2R, 0, 22 * D2R), hz=0.885, hp=7 * D2R, hyaw=10 * D2R, head_y=-22 * D2R,
                    head_p=-6 * D2R, R_g=(0.25, -0.11, 1.07), R_b=D(0.24, 0.51, -0.82), R_p=(-0.6, -0.6, -0.4),
                    R_ikw=1.0, R_scab=1.0, L_ikw=1.0)),
        (0.17, pose(base, feet_idle(R=Rf), sp=(5 * D2R, 0, 15 * D2R), hz=0.88, hp=7 * D2R, hyaw=7 * D2R, head_y=-15 * D2R,
                    head_p=-6 * D2R, R_g=(0.19, -0.23, 1.27), R_b=D(0.24, 0.51, -0.82), R_p=(-0.6, -0.5, -0.5),
                    R_ikw=1.0, R_scab=1.0, R_draw=0.25, L_ikw=1.0)),
        (0.205, pose(base, feet_idle(R=Rf), sp=(6 * D2R, 0, 6 * D2R), hz=0.877, hp=8 * D2R, hyaw=2 * D2R, head_y=-6 * D2R,
                     R_g=(0.06, -0.40, 1.30), R_b=D(0.80, 0.20, -0.40), R_p=(-0.5, -0.1, -0.85), R_ikw=1.0, L_ikw=1.0)),
        (0.245, pose(base, feet_idle(R=Rf), sp=(7 * D2R, -1 * D2R, -4 * D2R), hz=0.873, hp=9 * D2R, hyaw=-2 * D2R,
                     head_y=4 * D2R, R_g=(-0.05, -0.52, 1.21), R_b=D(0.85, -0.50, 0.0), R_p=(-0.5, 0.2, -0.85),
                     R_ikw=1.0, L_ikw=0.0, L_flex=-12 * D2R, L_abd=26 * D2R, L_el=30 * D2R, L_twist=0 * D2R)),
        (0.28, pose(base, feet_idle(R=Rf), sp=(7 * D2R, -3 * D2R, -14 * D2R), hz=0.87, hp=9 * D2R, hyaw=-6 * D2R,
                    head_y=10 * D2R, R_g=(-0.24, -0.50, 1.19), R_b=D(0.70, -0.71, 0.0), R_p=(-0.5, 0.3, -0.8),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-30 * D2R, L_abd=38 * D2R, L_el=34 * D2R, L_twist=0 * D2R)),
        (0.33, pose(base, feet_idle(R=Rf), sp=(6 * D2R, -4 * D2R, -24 * D2R), hz=0.87, hp=8 * D2R, hyaw=-10 * D2R,
                    head_y=17 * D2R, R_g=(-0.43, -0.33, 1.23), R_b=D(-0.15, -0.97, 0.08), R_p=(-0.4, 0.5, -0.8),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-40 * D2R, L_abd=46 * D2R, L_el=40 * D2R, L_twist=0 * D2R)),
        (0.40, pose(base, feet_idle(R=Rf), sp=(5 * D2R, -4 * D2R, -30 * D2R), hz=0.872, hp=7 * D2R, hyaw=-12 * D2R,
                    head_y=20 * D2R, R_g=(-0.50, -0.07, 1.27), R_b=D(-0.72, -0.60, 0.26), R_p=(-0.2, 0.6, -0.8),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-36 * D2R, L_abd=42 * D2R, L_el=44 * D2R, L_twist=0 * D2R)),
        (0.48, pose(base, feet_idle(R=Rf), sp=(5 * D2R, -3 * D2R, -27 * D2R), hz=0.875, hp=7 * D2R, hyaw=-11 * D2R,
                    head_y=18 * D2R, R_g=(-0.48, -0.04, 1.27), R_b=D(-0.70, -0.62, 0.20), R_p=(-0.2, 0.6, -0.8),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-26 * D2R, L_abd=34 * D2R, L_el=40 * D2R, L_twist=0 * D2R)),
        (0.58, pose(base, feet_idle(R=Rmid), sp=(3 * D2R, -1 * D2R, -10 * D2R), hz=0.905, hp=4 * D2R, hyaw=-4 * D2R,
                    head_y=8 * D2R, R_g=(-0.33, -0.10, 1.06), R_b=D(0.0, -0.85, -0.40), R_p=(-0.3, 0.7, -0.5),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-8 * D2R, L_abd=20 * D2R, L_el=30 * D2R, L_twist=0 * D2R)),
        (0.70, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})),
    ]
    return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0 if t >= T_DRAW else 0.0))


def attack2_fn():
    Rf = (-0.15, -0.225, -8 * D2R, 0.0, 0.0)
    base = idle_params(0.0)
    K = [
        (0.00, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})),
        (0.06, pose(base, feet_idle(R=(-0.13, -0.02, -5 * D2R, -6 * D2R, 0.035)), sp=(0, 2 * D2R, -10 * D2R), hz=0.93,
                    hyaw=-4 * D2R, head_y=8 * D2R, R_g=(-0.30, -0.12, 1.24), R_b=D(-0.2, -0.25, 0.95),
                    R_p=(-0.9, 0.1, -0.4), R_ikw=1.0, L_ikw=0.0, L_flex=30 * D2R, L_abd=18 * D2R, L_el=70 * D2R, L_twist=20 * D2R)),
        (0.13, pose(base, feet_idle(R=(-0.14, -0.10, -6 * D2R, -6 * D2R, 0.06)), sp=(-3 * D2R, 4 * D2R, -22 * D2R),
                    hz=0.94, hyaw=-10 * D2R, head_y=15 * D2R, R_g=(-0.33, 0.0, 1.62), R_b=D(-0.25, 0.55, 0.80),
                    R_p=(-1.0, 0.3, -0.2), R_ikw=1.0, L_ikw=0.0, L_flex=48 * D2R, L_abd=16 * D2R, L_el=95 * D2R, L_twist=30 * D2R)),
        (0.19, pose(base, feet_idle(R=(-0.15, -0.20, -8 * D2R, 3 * D2R, 0.012)), sp=(0, 2 * D2R, -8 * D2R), hz=0.91,
                    hp=4 * D2R, hyaw=-2 * D2R, head_y=4 * D2R, R_g=(-0.22, -0.40, 1.50), R_b=D(0.2, 0.35, 0.9),
                    R_p=(-0.9, -0.1, -0.4), R_ikw=1.0, L_ikw=0.0, L_flex=30 * D2R, L_abd=22 * D2R, L_el=80 * D2R, L_twist=20 * D2R)),
        (0.25, pose(base, feet_idle(R=Rf), sp=(8 * D2R, -4 * D2R, 12 * D2R), hz=0.87, hp=10 * D2R, hyaw=8 * D2R,
                    head_y=-8 * D2R, R_g=(0.0, -0.55, 1.15), R_b=D(0.70, -0.50, -0.50), R_p=(-0.6, 0.2, -0.8),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-18 * D2R, L_abd=36 * D2R, L_el=40 * D2R, L_twist=0 * D2R)),
        (0.33, pose(base, feet_idle(R=Rf), sp=(9 * D2R, -4 * D2R, 24 * D2R), hz=0.865, hp=11 * D2R, hyaw=12 * D2R,
                    head_y=-14 * D2R, R_g=(0.22, -0.38, 0.92), R_b=D(0.75, 0.10, -0.65), R_p=(-0.4, 0.3, -0.9),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-32 * D2R, L_abd=44 * D2R, L_el=36 * D2R, L_twist=0 * D2R)),
        (0.42, pose(base, feet_idle(R=Rf), sp=(8 * D2R, -3 * D2R, 22 * D2R), hz=0.868, hp=10 * D2R, hyaw=11 * D2R,
                    head_y=-12 * D2R, R_g=(0.24, -0.34, 0.92), R_b=D(0.75, 0.12, -0.65), R_p=(-0.4, 0.3, -0.9),
                    R_ikw=1.0, L_ikw=0.0, L_flex=-28 * D2R, L_abd=40 * D2R, L_el=40 * D2R, L_twist=0 * D2R)),
        (0.52, pose(base, feet_idle(R=(-0.135, -0.07, -4 * D2R, -8 * D2R, 0.05)), sp=(4 * D2R, -1 * D2R, 8 * D2R),
                    hz=0.90, hp=5 * D2R, hyaw=4 * D2R, head_y=-4 * D2R, R_g=(-0.05, -0.25, 0.95),
                    R_b=D(0.40, -0.75, -0.50), R_p=(-0.4, 0.6, -0.6), R_ikw=1.0, L_ikw=0.0, L_flex=-6 * D2R, L_abd=20 * D2R, L_el=30 * D2R, L_twist=0 * D2R)),
        (0.62, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})),
    ]
    return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0))


def attack3_fn():
    Rf = (-0.15, -0.30, -8 * D2R, 0.0, 0.0)
    base = idle_params(0.0)
    two = dict(L_hdl=1.0)
    K = [
        (0.00, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})),
        (0.08, pose(base, feet_idle(), sp=(-2 * D2R, 0, -4 * D2R), hz=0.93, R_g=(-0.16, -0.30, 1.30),
                    R_b=D(0.0, -0.40, 0.92), R_p=(-0.8, 0.3, -0.5), R_ikw=1.0, L_ikw=0.6, L_p=(0.8, 0.3, -0.5), **two)),
        (0.20, pose(base, feet_idle(R=(-0.13, 0.02, -5 * D2R, -10 * D2R, 0.03)), sp=(-6 * D2R, 0, -6 * D2R), hz=0.96,
                    hp=-5 * D2R, head_p=-4 * D2R, R_g=(-0.05, -0.06, 1.86), R_b=D(0.0, 0.75, 0.55),
                    R_p=(-0.8, -0.4, 0.1), R_ikw=1.0, L_ikw=1.0, L_p=(0.8, -0.4, 0.1), **two)),
        (0.29, pose(base, feet_idle(R=(-0.14, -0.13, -6 * D2R, -4 * D2R, 0.08)), sp=(0, 0, -3 * D2R), hz=0.94,
                    hp=2 * D2R, R_g=(-0.04, -0.33, 1.82), R_b=D(0.0, 0.08, 1.0), R_p=(-0.8, -0.2, -0.3),
                    R_ikw=1.0, L_ikw=1.0, L_p=(0.8, -0.2, -0.3), **two)),
        (0.36, pose(base, feet_idle(R=Rf), sp=(18 * D2R, 0, -3 * D2R), hz=0.82, hp=16 * D2R, head_p=-14 * D2R,
                    R_g=(-0.02, -0.62, 1.12), R_b=D(0.0, -0.92, -0.38), R_p=(-0.6, 0.3, -0.8), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.3, -0.8), **two)),
        (0.46, pose(base, feet_idle(R=Rf), sp=(20 * D2R, 0, -2 * D2R), hz=0.80, hp=18 * D2R, head_p=-16 * D2R,
                    R_g=(0.0, -0.52, 0.88), R_b=D(0.05, -0.85, -0.52), R_p=(-0.6, 0.4, -0.7), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.4, -0.7), **two)),
        (0.58, pose(base, feet_idle(R=Rf), sp=(19 * D2R, 0, -2 * D2R), hz=0.81, hp=17 * D2R, head_p=-15 * D2R,
                    R_g=(0.0, -0.50, 0.90), R_b=D(0.05, -0.85, -0.52), R_p=(-0.6, 0.4, -0.7), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.4, -0.7), **two)),
        (0.68, pose(base, feet_idle(R=(-0.135, -0.10, -4 * D2R, -8 * D2R, 0.05)), sp=(6 * D2R, 0, -2 * D2R), hz=0.90,
                    hp=6 * D2R, R_g=(-0.12, -0.30, 1.0), R_b=D(0.1, -0.80, -0.55), R_p=(-0.4, 0.6, -0.6), R_ikw=1.0,
                    L_ikw=0.4, L_p=(0.7, 0.3, -0.6), **two)),
        (0.80, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY}, )),
    ]
    K[-1][1]['L_hdl'] = 1.0
    return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0))


def finisher_fn(from_sheath=False):
    """Heavy two-handed overhead cleave: settle and gather (anticipation), rise onto the back foot with
    the blade cocked behind the head, a long lunge step and a full-body drop through the cut (hit 0.60 s),
    a held impact with the blade low in front, then a weighty recovery to the low ready."""
    base = idle_params(0.0)
    two = dict(L_hdl=1.0)
    Lb = (0.15, 0.17, 12 * D2R, 0.0, 0.0)               # back (left) foot, braced
    Rlift = (-0.12, -0.12, -6 * D2R, -12 * D2R, 0.10)    # right foot lifting into the lunge
    Rf = (-0.17, -0.44, -10 * D2R, 0.0, 0.0)            # lunge: right foot planted far forward
    lr = low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})
    K = [
        (0.00, lr),
        (0.14, pose(base, feet_idle(), sp=(6 * D2R, 0, 10 * D2R), hz=0.90, hp=5 * D2R, hyaw=6 * D2R, head_p=-4 * D2R,
                    R_g=(-0.22, -0.02, 0.90), R_b=D(-0.15, 0.85, -0.50), R_p=(-0.8, 0.3, -0.5), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.8, 0.3, -0.5), **two)),
        (0.34, pose(base, feet_idle(L=Lb, R=Rlift), sp=(-12 * D2R, 2 * D2R, -6 * D2R), hz=0.97, hp=-8 * D2R,
                    hyaw=-4 * D2R, head_p=-2 * D2R, R_g=(-0.06, 0.06, 1.90), R_b=D(0.05, 0.80, -0.60),
                    R_p=(-0.8, -0.4, 0.2), R_ikw=1.0, L_ikw=1.0, L_p=(0.8, -0.4, 0.2), **two)),
        (0.46, pose(base, feet_idle(L=Lb, R=(-0.14, -0.26, -8 * D2R, -16 * D2R, 0.08)), sp=(-14 * D2R, 2 * D2R, -5 * D2R),
                    hz=0.96, hp=-10 * D2R, head_p=-4 * D2R, R_g=(-0.05, 0.10, 1.92), R_b=D(0.05, 0.62, -0.78),
                    R_p=(-0.8, -0.4, 0.2), R_ikw=1.0, L_ikw=1.0, L_p=(0.8, -0.4, 0.2), **two)),
        (0.53, pose(base, feet_idle(L=Lb, R=Rf), sp=(4 * D2R, 0, -3 * D2R), hz=0.88, hp=6 * D2R, head_p=-8 * D2R,
                    R_g=(-0.03, -0.42, 1.80), R_b=D(0.0, -0.20, 0.98), R_p=(-0.8, -0.2, -0.3), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.8, -0.2, -0.3), **two)),
        (0.60, pose(base, feet_idle(L=Lb, R=Rf), sp=(30 * D2R, 0, -2 * D2R), hz=0.74, hp=24 * D2R, head_p=-18 * D2R,
                    R_g=(-0.02, -0.70, 0.98), R_b=D(0.0, -0.90, -0.44), R_p=(-0.6, 0.3, -0.8), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.3, -0.8), **two)),
        (0.68, pose(base, feet_idle(L=Lb, R=Rf), sp=(34 * D2R, 0, -2 * D2R), hz=0.70, hp=27 * D2R, head_p=-20 * D2R,
                    R_g=(0.0, -0.62, 0.70), R_b=D(0.03, -0.72, -0.70), R_p=(-0.6, 0.4, -0.7), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.4, -0.7), **two)),
        (0.82, pose(base, feet_idle(L=Lb, R=Rf), sp=(32 * D2R, 0, -2 * D2R), hz=0.71, hp=25 * D2R, head_p=-17 * D2R,
                    R_g=(0.0, -0.60, 0.72), R_b=D(0.03, -0.72, -0.70), R_p=(-0.6, 0.4, -0.7), R_ikw=1.0,
                    L_ikw=1.0, L_p=(0.6, 0.4, -0.7), **two)),
        (0.98, pose(base, feet_idle(R=(-0.15, -0.20, -6 * D2R, -10 * D2R, 0.06)), sp=(12 * D2R, 0, -2 * D2R), hz=0.86,
                    hp=9 * D2R, head_p=-6 * D2R, R_g=(-0.12, -0.36, 0.98), R_b=D(0.1, -0.80, -0.55), R_p=(-0.4, 0.6, -0.6),
                    R_ikw=1.0, L_ikw=0.6, L_p=(0.7, 0.3, -0.6), **two)),
        (1.20, lr),
    ]
    K[-1][1]['L_hdl'] = 1.0
    if not from_sheath:
        return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0))
    # Variant played when the finisher starts with the sword still in the scabbard (out of idle or a roll):
    # the same cut and the same hit time, but the right hand first draws across the body (as Attack1) and
    # carries the blade straight up into the overhead cock; the left hand joins on the hilt at the top.
    K = [
        (0.00, idle0()),
        (0.07, pose(base, sp=(4 * D2R, 0, 12 * D2R), hz=0.915, hp=4 * D2R, hyaw=6 * D2R, head_y=-8 * D2R,
                    R_g=(0.10, -0.20, 1.05), R_b=D(0.3, 0.4, -0.85), R_p=(-0.6, -0.6, -0.4), R_ikw=0.85, R_scab=0.9)),
        (0.13, pose(base, sp=(5 * D2R, 0, 18 * D2R), hz=0.90, hp=6 * D2R, hyaw=8 * D2R, head_y=-12 * D2R,
                    head_p=-4 * D2R, R_g=(0.25, -0.11, 1.07), R_b=D(0.24, 0.51, -0.82), R_p=(-0.6, -0.6, -0.4),
                    R_ikw=1.0, R_scab=1.0)),
        (0.18, pose(base, sp=(2 * D2R, 0, 10 * D2R), hz=0.91, hp=3 * D2R, hyaw=4 * D2R, head_y=-6 * D2R,
                    R_g=(0.19, -0.23, 1.27), R_b=D(0.24, 0.51, -0.82), R_p=(-0.6, -0.5, -0.5),
                    R_ikw=1.0, R_scab=1.0, R_draw=0.25)),
        (0.26, pose(base, feet_idle(R=(-0.13, -0.06, -6 * D2R, -6 * D2R, 0.05)), sp=(-6 * D2R, 1 * D2R, 0 * D2R),
                    hz=0.94, hp=-3 * D2R, hyaw=0, head_p=-3 * D2R,
                    R_g=(0.0, -0.10, 1.62), R_b=D(0.10, 0.70, -0.70), R_p=(-0.8, -0.3, 0.0), R_ikw=1.0,
                    L_ikw=0.6, L_p=(0.8, -0.3, 0.0))),
    ] + [k for k in K if k[0] >= 0.34]
    return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0 if t >= T_DRAW else 0.0))


def sheathe_fn():
    """Right arm returns the sword to the scabbard (played masked to the right arm at runtime)."""
    base = idle_params(0.0)
    K = [
        (0.00, low_ready(**{k: v for k, v in IK_DEF.items() if k not in LOW_READY})),
        (0.13, pose(base, R_g=(-0.04, -0.40, 1.42), R_b=D(0.55, 0.05, -0.83), R_p=(-0.7, -0.2, 0.7), R_ikw=1.0)),
        (0.28, pose(base, R_g=(0.07, -0.45, 1.62), R_b=D(0.24, 0.51, -0.82), R_p=(-0.5, -0.4, 0.8), R_ikw=1.0,
                    R_scab=1.0, R_draw=0.73)),
        (0.48, pose(base, R_g=(0.25, -0.11, 1.07), R_b=D(0.24, 0.51, -0.82), R_p=(-0.5, -0.6, -0.6), R_ikw=1.0,
                    R_scab=1.0, R_draw=0.0)),
        (0.56, pose(base, R_g=(0.25, -0.11, 1.07), R_b=D(0.24, 0.51, -0.82), R_p=(-0.5, -0.6, -0.6), R_ikw=1.0,
                    R_scab=1.0, R_draw=0.0)),
        (0.80, pose(base, R_g=(0.20, -0.15, 1.10), R_b=D(0.24, 0.51, -0.82), R_p=(-0.5, -0.6, -0.6), R_ikw=0.0,
                    R_scab=1.0)),
    ]
    return keyed(K, lambda P, t: P.__setitem__('wpn', 1.0 if t < T_SHEATHED else 0.0))


def hit_fn():
    base = idle_params(0.0)
    arms = lambda ab, el, fl: {'L_abd': ab, 'R_abd': ab, 'L_el': el, 'R_el': el, 'L_flex': fl, 'R_flex': fl}
    K = [
        (0.00, idle0()),
        (0.06, pose(base, sp=(-24 * D2R, 5 * D2R, 9 * D2R), hy=0.07, hz=0.915, hp=-9 * D2R, hr=4 * D2R, hyaw=6 * D2R,
                    head_p=-22 * D2R, head_r=9 * D2R, head_y=-8 * D2R, **arms(26 * D2R, 55 * D2R, -14 * D2R))),
        (0.16, pose(base, sp=(14 * D2R, -2 * D2R, 2 * D2R), hy=0.03, hz=0.90, hp=7 * D2R, head_p=10 * D2R,
                    **arms(14 * D2R, 38 * D2R, 10 * D2R))),
        (0.35, idle0()),
    ]
    return keyed(K)


def dodge_fn():
    """Forward roll, in place: the curled body turns about a ball centre C, legs tucked to the pelvis."""
    base = idle_params(0.0)
    C, c_loc = Vector((0.0, -0.04, 0.41)), Vector((0.0, -0.12, 0.22))
    tuck = arms = None
    arms = {s + k: v for s in 'LR' for k, v in (('_flex', 55 * D2R), ('_abd', 22 * D2R), ('_el', 100 * D2R), ('_hflex', 20 * D2R))}
    crouch_feet = feet_idle(L=(0.13, 0.03, 12 * D2R, 0.0, 0.0), R=(-0.13, -0.05, -12 * D2R, 0.0, 0.0))
    K = [
        (0.00, idle0()),
        (0.07, pose(base, crouch_feet, sp=(36 * D2R, 0, 0), hz=0.72, hy=0.02, hp=28 * D2R, neck_p=8 * D2R, head_p=-6 * D2R,
                    **{s + k: v for s in 'LR' for k, v in (('_flex', 45 * D2R), ('_abd', 15 * D2R), ('_el', 70 * D2R))})),
        (0.12, pose(base, crouch_feet, sp=(45 * D2R, 0, 0), hz=0.60, hp=70 * D2R, neck_p=14 * D2R, head_p=22 * D2R, pole_hips=1.0, **arms)),
        (0.20, pose(base, crouch_feet, sp=(48 * D2R, 0, 0), hz=0.50, hp=160 * D2R, neck_p=16 * D2R, head_p=28 * D2R, pole_hips=1.0, **arms)),
        (0.28, pose(base, crouch_feet, sp=(48 * D2R, 0, 0), hz=0.45, hp=245 * D2R, neck_p=16 * D2R, head_p=28 * D2R, pole_hips=1.0, **arms)),
        (0.35, pose(base, crouch_feet, sp=(42 * D2R, 0, 0), hz=0.45, hp=310 * D2R, neck_p=12 * D2R, head_p=20 * D2R, pole_hips=1.0, **arms)),
        (0.42, pose(base, crouch_feet, sp=(24 * D2R, 0, 0), hz=0.62, hy=0.0, hp=(360 + 22) * D2R, head_p=-4 * D2R, pole_hips=0.0,
                    **{s + k: v for s in 'LR' for k, v in (('_flex', 30 * D2R), ('_abd', 18 * D2R), ('_el', 55 * D2R))})),
        (0.55, pose(base, feet_idle(), sp=(4 * D2R, 0, 0), hz=0.90, hp=(360 + 4) * D2R, head_p=-4 * D2R,
                    **{s + k: v for s in 'LR' for k, v in (('_flex', 8 * D2R), ('_abd', 12 * D2R), ('_el', 28 * D2R))})),
    ]
    # wide blend windows: the hips path hands over to the ball centre (and the legs tuck) over 6-8
    # frames, not 3, so the legs do not snap into the tuck
    roll_w = lambda t: smoothstep(0.06, 0.16, t) * (1 - smoothstep(0.32, 0.45, t))
    tuck_w = lambda t: smoothstep(0.05, 0.17, t) * (1 - smoothstep(0.29, 0.43, t))

    def post(P, t):
        R = hips_R(P)
        w = roll_w(t)
        if w > 0:
            H = C - R @ c_loc
            P['hx'], P['hy'], P['hz'] = lerp(P['hx'], H.x, w), lerp(P['hy'], H.y, w), lerp(P['hz'], H.z, w)
        u = tuck_w(t)
        if u > 0:
            Hp = Vector((P['hx'], P['hy'], P['hz']))
            for sd, sg in SIDES:
                Atuck = Hp + R @ Vector((0.11 * sg, 0.10, -0.24))
                A = Vector((P[sd + '_ax'], P[sd + '_ay'], P[sd + '_az'])).lerp(Atuck, u)
                P[sd + '_ax'], P[sd + '_ay'], P[sd + '_az'] = A.x, A.y, A.z
                P[sd + '_pitch'] = lerp(P[sd + '_pitch'], -50 * D2R, u)
        P['wpn'] = 0.0

    def fn(t):
        P = keyed(K)(t)
        post(P, t)
        return P
    return fn


def die_fn():
    base = idle_params(0.0)
    hang = {s + k: v for s in 'LR' for k, v in (('_flex', 10 * D2R), ('_abd', 6 * D2R), ('_el', 18 * D2R), ('_hflex', 12 * D2R))}
    kneel_feet = {s: (IDLE_F[s].x, IDLE_F[s].y, IDLE_YAW[s], -70 * D2R, 0.0) for s in 'LR'}
    flat_feet = {s: (IDLE_F[s].x, IDLE_F[s].y + 0.06, IDLE_YAW[s], -85 * D2R, -0.02) for s in 'LR'}
    K = [
        (0.00, idle0()),
        (0.10, pose(base, feet_idle(), sp=(-20 * D2R, 4 * D2R, 6 * D2R), hy=0.06, hz=0.93, hp=-10 * D2R, hr=4 * D2R,
                    head_p=-20 * D2R, head_r=8 * D2R,
                    **{s + k: v for s in 'LR' for k, v in (('_flex', -10 * D2R), ('_abd', 24 * D2R), ('_el', 45 * D2R))})),
        (0.30, pose(base, feet_idle(), sp=(24 * D2R, 2 * D2R, 4 * D2R), hy=0.0, hz=0.84, hp=12 * D2R, head_p=22 * D2R,
                    **{s + k: v for s in 'LR' for k, v in (('_flex', 16 * D2R), ('_abd', 10 * D2R), ('_el', 32 * D2R))})),
        (0.55, pose(base, feet_idle(L=(IDLE_F['L'].x, IDLE_F['L'].y, IDLE_YAW['L'], -30 * D2R, 0.0),
                                    R=(IDLE_F['R'].x, IDLE_F['R'].y, IDLE_YAW['R'], -30 * D2R, 0.0)),
                    sp=(26 * D2R, 3 * D2R, 3 * D2R), hy=-0.16, hz=0.66, hp=8 * D2R, head_p=26 * D2R, **hang)),
        (0.78, pose(base, kneel_feet, sp=(30 * D2R, 4 * D2R, 2 * D2R), hy=-0.32, hz=0.53, hp=4 * D2R, head_p=30 * D2R,
                    head_r=6 * D2R, **hang)),
        (0.95, pose(base, kneel_feet, sp=(32 * D2R, 5 * D2R, 2 * D2R), hy=-0.33, hz=0.53, hp=8 * D2R, head_p=32 * D2R,
                    head_r=8 * D2R, **hang)),
        (1.12, pose(base, kneel_feet, sp=(26 * D2R, 6 * D2R, 4 * D2R), hy=-0.45, hz=0.46, hp=38 * D2R, head_p=10 * D2R,
                    pole_hips=0.5, **{s + k: v for s in 'LR' for k, v in (('_flex', 40 * D2R), ('_abd', 14 * D2R), ('_el', 30 * D2R))})),
        (1.30, pose(base, flat_feet, sp=(2 * D2R, 8 * D2R, 6 * D2R), hy=-0.80, hz=0.19, hp=86 * D2R, neck_p=-6 * D2R,
                    head_p=-10 * D2R, head_y=55 * D2R, pole_hips=1.0, R_flex=172 * D2R, R_abd=28 * D2R, R_el=12 * D2R,
                    L_flex=12 * D2R, L_abd=20 * D2R, L_el=30 * D2R)),
        (1.42, pose(base, flat_feet, sp=(5 * D2R, 8 * D2R, 6 * D2R), hy=-0.80, hz=0.215, hp=84 * D2R, neck_p=-4 * D2R,
                    head_p=-8 * D2R, head_y=60 * D2R, pole_hips=1.0, R_flex=174 * D2R, R_abd=30 * D2R, R_el=10 * D2R,
                    L_flex=10 * D2R, L_abd=20 * D2R, L_el=28 * D2R)),
        (1.60, pose(base, flat_feet, sp=(1 * D2R, 8 * D2R, 6 * D2R), hy=-0.80, hz=0.185, hp=86 * D2R, neck_p=-6 * D2R,
                    head_p=-10 * D2R, head_y=62 * D2R, pole_hips=1.0, R_flex=174 * D2R, R_abd=30 * D2R, R_el=10 * D2R,
                    L_flex=10 * D2R, L_abd=20 * D2R, L_el=28 * D2R)),
    ]
    return keyed(K, lambda P, t: P.__setitem__('wpn', 0.0))


def combat_specs():
    return [
        ('Attack1', ATTACK_T['Attack1'], attack1_fn()),
        ('Attack2', ATTACK_T['Attack2'], attack2_fn()),
        ('Attack3', ATTACK_T['Attack3'], attack3_fn()),
        ('Finisher', ATTACK_T['Finisher'], finisher_fn()),
        ('FinisherDraw', ATTACK_T['Finisher'], finisher_fn(True)),
        ('Dodge', DODGE_T, dodge_fn()),
        ('Hit', HIT_T, hit_fn()),
        ('Die', DIE_T, die_fn()),
        ('Sheathe', SHEATHE_T, sheathe_fn()),
    ]



KEYED_BONES = None


def smooth_hips_z(Ps, loop, r=4):
    """Round off the reach-limit corners of the hips height (clamp_hips) that read as a one-frame
    drop at heel strike: min-filter then Gaussian over the same radius, so the result never rises
    above the reachable height (no leg overreach)."""
    n = len(Ps)
    per = n - 1 if loop else None
    raw = [P['hz'] for P in Ps]

    def at(i):
        if loop:
            return raw[i % per]
        return raw[min(max(i, 0), n - 1)]
    mn = [min(at(i + k) for k in range(-r, r + 1)) for i in range(-r, n + r)]   # index shifted by r
    sig = r / 2.0
    wts = [math.exp(-0.5 * (k / sig) ** 2) for k in range(-r, r + 1)]
    tw = sum(wts)
    for i in range(n):
        Ps[i]['hz'] = sum(w * mn[i + r + k] for w, k in zip(wts, range(-r, r + 1))) / tw
    return Ps


LOOPS = ('Idle', 'Walk', 'Run')


def bake_action(arm, name, nframes, fn):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    prev = {}
    LEG['maxover'] = 0.0
    hzs = []
    Ps = smooth_hips_z([fn(f / FPS) for f in range(nframes + 1)], name in LOOPS, 4 if name in LOOPS else 3)
    for f in range(nframes + 1):
        P = Ps[f]
        hzs.append(P['hz'])
        apply_params(arm, P)
        bpy.context.view_layer.update()
        for pb in arm.pose.bones:
            q = pb.rotation_quaternion.copy()
            if pb.name in prev and prev[pb.name].dot(q) < 0:
                q.negate()
                pb.rotation_quaternion = q
            prev[pb.name] = q
            pb.keyframe_insert('rotation_quaternion', frame=f, group=pb.name)
            if pb.name in ('hips', 'weapon'):
                pb.keyframe_insert('location', frame=f, group=pb.name)
    arm.animation_data.action = None
    log('action %-10s frames=%d  hips z %.3f..%.3f  max IK overreach=%.3f m' % (name, nframes, min(hzs), max(hzs), LEG['maxover']))
    return act


def build_animations(arm):
    bpy.context.scene.render.fps = FPS
    acts = [
        bake_action(arm, 'Idle', int(IDLE_T * FPS), idle_params),
        bake_action(arm, 'Walk', int(round(WALK.T * FPS)), lambda t: walk_params(t / WALK.T)),
        bake_action(arm, 'Run', int(round(RUN.T * FPS)), lambda t: run_params(t / RUN.T)),
        bake_action(arm, 'RunStop', int(STOP_T * FPS), lambda t: runstop_params(t, 'L')),
        bake_action(arm, 'RunStopR', int(STOP_T * FPS), lambda t: runstop_params(t, 'R')),
    ]
    for name, T, fn in combat_specs():
        acts.append(bake_action(arm, name, int(round(T * FPS)), fn))
    ad = arm.animation_data
    for a in acts:
        tr = ad.nla_tracks.new()
        tr.name = a.name
        st = tr.strips.new(a.name, 0, a)
        tr.mute = True
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()


# =============================================================================================
# High-poly source + bake (tangent normal, AO, base colour, roughness, metal, alpha) onto unique game UVs
# =============================================================================================
BAKE_DIR = os.path.join(TEX_DIR, 'baked')
HP_COLL = 'HighPoly'
# material -> (atlas size, cage extrusion, max ray distance). The cloth uses a short ray so the cape lining
# (8 mm under the outer layer) never picks up the outer surface.
BAKE_SETS = {'M_Armor': (2048, 0.012, 0.030), 'M_Gold': (1024, 0.010, 0.026),
             'M_Cloth': (2048, 0.004, 0.009), 'M_Visor': (256, 0.006, 0.016)}
BAKE_MAPS = ('basecolor', 'orm', 'normal')


def baked_path(mat, kind):
    return os.path.join(BAKE_DIR, '%s_%s.png' % (mat, kind))


def have_bakes():
    return all(os.path.exists(baked_path(m, k)) for m in BAKE_SETS for k in BAKE_MAPS)


def build_highpoly():
    """The high-poly sculpt source, kept in the .blend (collection 'HighPoly', hidden, never exported).
    Every opaque low-poly part is copied (hair cards excluded) with: bevelled hard edges (armour/gold),
    two more subdivision levels, displacement from the procedural height maps (hammered dents, engraved
    trim + cloud scrolls, lamellar rows and lacing on the armour atlas), a Voronoi hammer-dimple layer on
    metal, wrinkle folds on cloth, and real rivet domes on the lamellar plates. --bake transfers it onto
    the game mesh. Edit freely: the modifiers stay live."""
    hp = bpy.data.collections.new(HP_COLL)
    bpy.context.scene.collection.children.link(hp)
    tex_h = {}
    for key, img in (('armor', 'armor_height'), ('emboss', 'cloth_emboss')):
        t = bpy.data.textures.new('HP_%s_height' % key, 'IMAGE')
        t.image = load_image(img, 'Non-Color')
        t.extension = 'EXTEND'
        tex_h[key] = t
    hammer = bpy.data.textures.new('HP_hammer_dimples', 'VORONOI')
    hammer.noise_scale = 0.011
    hammer.distance_metric = 'DISTANCE_SQUARED'
    folds = bpy.data.textures.new('HP_cloth_wrinkles', 'STUCCI')
    folds.noise_scale = 0.045
    folds.stucci_type = 'PLASTIC'
    folds.noise_type = 'SOFT_NOISE'
    hp_objs = []
    for o in PARTS:
        mat = o.data.materials[0].name if o.data.materials else ''
        if mat not in BAKE_SETS:
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.name = 'HP_' + o.name
        c.data.name = c.name
        c.parent = None
        c.matrix_world = o.matrix_world
        hp.objects.link(c)
        for md in list(c.modifiers):
            if md.type == 'ARMATURE':
                c.modifiers.remove(md)
        metal = mat in ('M_Armor', 'M_Gold', 'M_Visor')
        if metal:
            bv = c.modifiers.new('HP_Bevel', 'BEVEL')
            bv.width = 0.0011
            bv.segments = 2
            bv.limit_method = 'ANGLE'
            bv.angle_limit = math.radians(38)
            bv.harden_normals = False
        sd = c.modifiers.new('HP_Subdiv', 'SUBSURF')
        sd.levels = sd.render_levels = 2
        sd.quality = 3
        if mat == 'M_Armor':
            d = c.modifiers.new('HP_Engrave', 'DISPLACE')
            d.texture = tex_h['armor']
            d.texture_coords = 'UV'
            d.uv_layer = 'UVMap'
            d.mid_level = 0.6
            d.strength = 0.0015
        if metal:
            d = c.modifiers.new('HP_Hammer', 'DISPLACE')
            d.texture = hammer
            d.texture_coords = 'LOCAL'
            d.mid_level = 0.5
            d.strength = -0.0011 if mat == 'M_Armor' else -0.0003
        else:
            d = c.modifiers.new('HP_Wrinkles', 'DISPLACE')
            d.texture = folds
            d.texture_coords = 'LOCAL'
            d.mid_level = 0.5
            d.strength = 0.0022
        if o.name == 'Cape':
            # raised gold embroidery (emblem + border): one more subdivision level so the relief resolves
            sd.levels = sd.render_levels = 3
            d = c.modifiers.new('HP_Embroidery', 'DISPLACE')
            d.texture = tex_h['emboss']
            d.texture_coords = 'UV'
            d.uv_layer = 'UVMap'
            d.mid_level = 0.0
            d.strength = 0.0016
        hp_objs.append(c)
    # rivet domes on the lamellar plates, snapped onto the outer plate surface
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    mb = MB()
    nr, nu = 3, 8
    rect = inset(A_STEEL)
    cu, cv = (rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2
    placed = 0
    for (q, n) in RIVETS:
        n = Vector(n).normalized()
        hit, loc, nrm, _, ob, _ = bpy.context.scene.ray_cast(dg, q + n * 0.02, -n, distance=0.035)
        if not hit or ob is None or 'Lamellar' not in ob.name:
            continue
        e1 = n.cross(Vector((0, 0, 1)))
        e1 = e1.normalized() if e1.length > 1e-4 else Vector((1, 0, 0))
        e2 = n.cross(e1)
        r = 0.0032
        rows = []
        for j in range(nr + 1):
            th = (math.pi / 2) * j / nr
            row = []
            for i in range(nu):
                ph = 2 * math.pi * i / nu
                row.append(loc - nrm * 0.0008 + (e1 * math.cos(ph) + e2 * math.sin(ph)) * (r * math.cos(th)) + nrm * (r * 0.75 * math.sin(th)))
            rows.append(row)
        base = mb.grid(rows, closed=True, rect=(cu, cv, cu + 1e-4, cv + 1e-4), W='root')
        mb.fan([base + nr * nu + i for i in range(nu)], loc - nrm * 0.0008 + nrm * (r * 0.75), (cu, cv, cu, cv), 'root')
        placed += 1
    if placed:
        me = bpy.data.meshes.new('HP_Rivets')
        me.from_pydata([tuple(v) for v in mb.v], [], [tuple(f) for f in mb.f])
        uvl = me.uv_layers.new(name='UVMap')
        uvl.data.foreach_set('uv', [c_ for fuv in mb.uv for uv in fuv for c_ in uv])
        me.materials.append(MATS['armor'])
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        ro = bpy.data.objects.new('HP_Rivets', me)
        hp.objects.link(ro)
        hp_objs.append(ro)
    log('high-poly: %d objects, %d of %d rivets placed' % (len(hp_objs), placed, len(RIVETS)))
    for o in hp_objs:
        o.hide_set(True)
        o.hide_render = True
    return hp_objs


def unwrap_bake_uvs(objs):
    """Unique, non-overlapping 'UVBake' layout per material (every material gets its own 0-1 atlas). Hair-card
    faces keep their strand UVs. Deterministic for a given mesh."""
    for o in objs:
        src = o.data.uv_layers['UVMap']
        uvb = o.data.uv_layers.new(name='UVBake', do_init=False)
        buf = [0.0] * (2 * len(src.data))
        src.data.foreach_get('uv', buf)
        uvb.data.foreach_set('uv', buf)
        o.data.uv_layers.active = uvb
    view = bpy.context.view_layer
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    view.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    for mname in BAKE_SETS:
        has = False
        for o in objs:
            idx = {i for i, m in enumerate(o.data.materials) if m and m.name == mname}
            bm = bmesh.from_edit_mesh(o.data)
            for f in bm.faces:
                f.select_set(f.material_index in idx)
                has = has or f.material_index in idx
            bmesh.update_edit_mesh(o.data)
        if has:
            bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0035, area_weight=0.0,
                                     correct_aspect=True, scale_to_bounds=False)
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        for f in bm.faces:
            f.select_set(False)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.object.mode_set(mode='OBJECT')


def _img_pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def _emit_rewire(mats, socket):
    """Temporarily drive each material's output with an Emission of what feeds the BSDF input `socket`."""
    saved = []
    for m in mats:
        nt = m.node_tree
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        em = nt.nodes.new('ShaderNodeEmission')
        em.inputs['Strength'].default_value = 1.0
        inp = bsdf.inputs[socket]
        if inp.is_linked:
            nt.links.new(inp.links[0].from_socket, em.inputs['Color'])
        else:
            v = inp.default_value
            em.inputs['Color'].default_value = tuple(v) if hasattr(v, '__len__') else (v, v, v, 1.0)
        old = out.inputs['Surface'].links[0].from_socket
        nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
        saved.append((nt, em, old, out))
    return saved


def _emit_restore(saved):
    for nt, em, old, out in saved:
        nt.links.new(old, out.inputs['Surface'])
        nt.nodes.remove(em)


def bake_highpoly(lowpolys, hp_objs):
    """Cycles selected-to-active bake from the HighPoly collection onto the game mesh's 'UVBake' layout.
    Writes blender/textures/baked/<material>_{basecolor,orm,normal}.png (ORM: R = baked AO, G = roughness,
    B = metal). Only runs with --bake (slow on CPU); normal builds reuse the saved bakes."""
    t0 = time.time()
    scene = bpy.context.scene
    view = bpy.context.view_layer
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new('BakeWorld')
    scene.world.light_settings.distance = 0.09
    rb = scene.render.bake
    rb.use_selected_to_active = True
    rb.use_cage = False
    rb.margin = 12
    rb.margin_type = 'EXTEND'
    rb.use_clear = True
    os.makedirs(BAKE_DIR, exist_ok=True)
    # proxies: one object per baked material, carrying UVBake
    proxies = {}
    for lp in lowpolys:
        for mi, m in enumerate(lp.data.materials):
            if not m or m.name not in BAKE_SETS:
                continue
            c = lp.copy()
            c.data = lp.data.copy()
            scene.collection.objects.link(c)
            c.modifiers.clear()
            bm = bmesh.new()
            bm.from_mesh(c.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != mi], context='FACES')
            bm.to_mesh(c.data)
            bm.free()
            c.data.uv_layers.active = c.data.uv_layers['UVBake']
            proxies.setdefault(m.name, []).append(c)
    # Cycles is invoked once per high-poly source object (with a full scene sync each time): bake from one
    # merged, modifier-applied copy per material instead of the ~40 live, editable HP_ objects.
    dg = bpy.context.evaluated_depsgraph_get()
    for o in hp_objs:
        o.hide_set(False)
        o.hide_render = False
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    merged = []
    for mname in BAKE_SETS:
        bm = bmesh.new()
        for o in hp_objs:
            if not o.data.materials or o.data.materials[0].name != mname:
                continue
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            me.transform(o.matrix_world)
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
        if not bm.faces:
            bm.free()
            continue
        me = bpy.data.meshes.new('BAKE_HP_' + mname)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(bpy.data.materials[mname])
        for poly in me.polygons:
            poly.material_index = 0
        ob = bpy.data.objects.new('BAKE_HP_' + mname, me)
        scene.collection.objects.link(ob)
        merged.append(ob)
        log('bake source %s: %d faces' % (mname, len(me.polygons)))
    for o in hp_objs:
        o.hide_render = True
    live_hp = hp_objs
    hp_objs = merged
    hidden = []
    for o in scene.objects:
        if o.type == 'MESH' and o not in hp_objs and not o.hide_render:
            is_proxy = any(o in v for v in proxies.values())
            if not is_proxy:
                o.hide_render = True
                hidden.append(o)
    for v in proxies.values():
        for c in v:
            for attr in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'):
                setattr(c, attr, False)
    src_mats = [bpy.data.materials[n] for n in BAKE_SETS if n in bpy.data.materials]

    def run(mname, objs, kind, size, colorspace, bake_type, samples, emit_socket=None, pass_filter=None):
        img = bpy.data.images.new('BK_%s_%s' % (mname, kind), size, size, alpha=False, float_buffer=True)
        img.colorspace_settings.name = colorspace
        mat = bpy.data.materials[mname]
        nd = mat.node_tree.nodes.new('ShaderNodeTexImage')
        nd.image = img
        mat.node_tree.nodes.active = nd
        saved = _emit_rewire(src_mats, emit_socket) if emit_socket else None
        scene.cycles.samples = samples
        size_, ext, ray = BAKE_SETS[mname]
        rb.cage_extrusion = ext
        rb.max_ray_distance = ray
        for o in scene.objects:
            o.select_set(False)
        sel = [h for h in hp_objs if h.data.materials and h.data.materials[0].name == mname]
        for h in sel:
            h.select_set(True)
        for c in objs:
            c.select_set(True)
        # bake each proxy in turn as the active object (they share one image)
        for k, c in enumerate(objs):
            view.objects.active = c
            rb.use_clear = (k == 0)
            kw = dict(type=bake_type, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ray,
                      margin=12, use_clear=(k == 0))
            if bake_type == 'NORMAL':
                kw.update(normal_space='TANGENT')
            if pass_filter:
                kw.update(pass_filter=pass_filter)
            others = [x for x in objs if x is not c]
            for x in others:
                x.select_set(False)
            bpy.ops.object.bake(**kw)
            for x in others:
                x.select_set(True)
        if saved:
            _emit_restore(saved)
        px = _img_pixels(img).copy()
        mat.node_tree.nodes.remove(nd)
        bpy.data.images.remove(img)
        log('bake %-8s %-9s %dpx %.1fs' % (mname, kind, size, time.time() - t0))
        return px

    for mname, objs in proxies.items():
        size = BAKE_SETS[mname][0]
        nrm = run(mname, objs, 'normal', size, 'Non-Color', 'NORMAL', 4)
        ao = run(mname, objs, 'ao', size, 'Non-Color', 'AO', 16)
        col = run(mname, objs, 'color', size, 'sRGB', 'EMIT', 6, emit_socket='Base Color')
        rough = run(mname, objs, 'rough', size, 'Non-Color', 'EMIT', 2, emit_socket='Roughness')
        metal = run(mname, objs, 'metal', size, 'Non-Color', 'EMIT', 2, emit_socket='Metallic')
        alpha = run(mname, objs, 'alpha', size, 'Non-Color', 'EMIT', 2, emit_socket='Alpha') if mname == 'M_Cloth' else None
        # colour is baked as linear radiance: convert to display (sRGB) values for the PNG
        cover = (nrm[..., 2] > 0.1).astype(np.float32)     # texels the bake wrote (islands + margin)
        c = np.clip(col[..., :3], 0, 1)
        c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
        c = push_pull_fill(c, cover)
        a = np.ones(c.shape[:2], np.float32)
        if alpha is not None:
            a = np.where(cover > 0, (alpha[..., 0] > 0.5).astype(np.float32), 1.0)
        save_png_dir(baked_path(mname, 'basecolor'), np.concatenate([c, a[..., None]], -1))
        aoc = np.clip(ao[..., 0], 0, 1) * 0.85 + 0.15      # keep a little bounce light in the crevices
        orm = np.stack([aoc, np.clip(rough[..., 0], 0.04, 1), np.clip(metal[..., 0], 0, 1)], -1)
        orm = push_pull_fill(orm, cover)
        if size >= 2048:      # AO / roughness / metal are low-frequency: half resolution keeps the GLB small
            orm = orm.reshape(size // 2, 2, size // 2, 2, 3).mean(axis=(1, 3))
        save_png_dir(baked_path(mname, 'orm'), orm)
        save_png_dir(baked_path(mname, 'normal'), push_pull_fill(np.clip(nrm[..., :3], 0, 1), cover))
    for v in proxies.values():
        for c in v:
            me = c.data
            bpy.data.objects.remove(c)
            bpy.data.meshes.remove(me)
    for o in hidden:
        o.hide_render = False
    for o in merged:
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
    for o in live_hp:
        o.hide_set(True)
        o.hide_render = True
    log('bake done in %.1fs' % (time.time() - t0))


def push_pull_fill(img, mask):
    """Fill texels outside the UV islands (mask == 0) with a smooth pull-push average of the nearest baked
    texels, so mip-mapping never blends the black background into seams (and alpha-tested cloth never
    opens cracks along island borders)."""
    levels = []
    c = img * mask[..., None]
    w = mask.astype(np.float32)
    while min(w.shape) > 1:
        levels.append((c, w))
        h2, w2 = w.shape[0] // 2, w.shape[1] // 2
        c = c[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2, -1).sum(axis=(1, 3))
        w = w[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2).sum(axis=(1, 3))
    fill = c / np.maximum(w, 1e-6)[..., None]
    for c, w in reversed(levels):
        up = np.repeat(np.repeat(fill, 2, 0), 2, 1)[:w.shape[0], :w.shape[1]]
        fill = np.where((w > 0)[..., None], c / np.maximum(w, 1e-6)[..., None], up)
    return np.where((mask > 0)[..., None], img, fill)


def save_png_dir(path, arr):
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :arr.shape[2]] = arr
    img = bpy.data.images.new('save_tmp', w, h, alpha=arr.shape[2] == 4, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def game_materials():
    """Export materials (fake users in the .blend): baked atlases on UVBake. Named GAME_<M_x>; swapped in
    under the runtime names M_x for the glTF export."""
    out = {}
    for mname in BAKE_SETS:
        b = bpy.data.images.load(baked_path(mname, 'basecolor'), check_existing=True)
        b.colorspace_settings.name = 'sRGB'
        o = bpy.data.images.load(baked_path(mname, 'orm'), check_existing=True)
        o.colorspace_settings.name = 'Non-Color'
        n = bpy.data.images.load(baked_path(mname, 'normal'), check_existing=True)
        n.colorspace_settings.name = 'Non-Color'
        src = bpy.data.materials[mname]
        bsdf = next(x for x in src.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        em = tuple(bsdf.inputs['Emission Color'].default_value)
        es = bsdf.inputs['Emission Strength'].default_value
        m = make_material('GAME_' + mname, b, o, n, alpha_clip=(mname == 'M_Cloth'), normal_strength=1.0,
                          emission=em if es > 0 else None, emission_strength=es, occlusion=True)
        m.use_fake_user = True
        out[mname] = m
    return out


# =============================================================================================
# Export
# =============================================================================================
def export_glb():
    scene = bpy.context.scene
    arm = bpy.data.objects['Knight_Rig']
    src = [o for o in scene.objects if o.type == 'MESH' and o.parent == arm and not o.name.startswith(('EXPORT_', 'HP_'))]
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    tmp = []
    for o in src:
        c = o.copy()
        c.data = o.data.copy()
        scene.collection.objects.link(c)
        for md in list(c.modifiers):
            if md.type == 'ARMATURE':
                c.modifiers.remove(md)
        for md in list(c.modifiers):
            with bpy.context.temp_override(object=c, active_object=c, selected_objects=[c], selected_editable_objects=[c]):
                bpy.ops.object.modifier_apply(modifier=md.name)
        tmp.append(c)
    sword = [c for c in tmp if c.name.startswith(('Sword_Gold', 'Sword_Grip'))]
    body = [c for c in tmp if c not in sword]

    def join(objs, name):
        act = objs[0]
        with bpy.context.temp_override(active_object=act, object=act, selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
        act.name = name
        act.data.name = name
        md = act.modifiers.new('Armature', 'ARMATURE')
        md.object = arm
        act.parent = arm
        return act
    j_body = join(body, 'EXPORT_Knight_Body')
    j_sword = join(sword, 'EXPORT_Knight_Sword')
    lows = [j_body, j_sword]
    log('export: unique bake UVs')
    unwrap_bake_uvs(lows)
    if has_arg('--bake'):
        hp = bpy.data.collections.get(HP_COLL)
        bake_highpoly(lows, list(hp.objects) if hp else [])
    use_baked = have_bakes()
    swapped = []
    if use_baked:
        G = {n: (bpy.data.materials.get('GAME_' + n) or None) for n in BAKE_SETS}
        if has_arg('--bake') or any(v is None for v in G.values()):
            for v in G.values():
                if v is not None:
                    bpy.data.materials.remove(v)
            G = game_materials()
        for n, gm in G.items():
            bpy.data.materials[n].name = n + '_SRC'
            gm.name = n
            swapped.append((n, gm))
        for o in lows:
            for sl in o.material_slots:
                if sl.material and sl.material.name.endswith('_SRC'):
                    sl.material = G[sl.material.name[:-4]]
            o.data.uv_layers.remove(o.data.uv_layers['UVMap'])
            o.data.uv_layers['UVBake'].active_render = True
    else:
        log('export: no baked textures in %s (run with --bake); exporting the tiled source materials' % BAKE_DIR)
        for o in lows:
            o.data.uv_layers.remove(o.data.uv_layers['UVBake'])
    for o in scene.objects:
        o.select_set(False)
    arm.select_set(True)
    j_body.select_set(True)
    j_sword.select_set(True)
    bpy.context.view_layer.objects.active = arm
    os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH, export_format='GLB', use_selection=True, export_apply=False,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
        export_optimize_animation_size=False, export_anim_slide_to_zero=True,
        export_def_bones=False, export_leaf_bone=False, export_skins=True, export_morph=False,
        export_image_format='WEBP', export_image_quality=88, export_tangents=use_baked, export_yup=True,
        export_vertex_color='MATERIAL', export_rest_position_armature=True, export_reset_pose_bones=True)
    for o in (j_body, j_sword):
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
    for n, gm in swapped:
        gm.name = 'GAME_' + n
        bpy.data.materials[n + '_SRC'].name = n
    report_glb()
    optimize_glb()


def optimize_glb():
    """Post-process with glTF-Transform: weld/dedup, animation resample (lossless within 1e-4),
    KHR_mesh_quantization and EXT_meshopt_compression (three.js: GLTFLoader.setMeshoptDecoder).
    Skipped with --no-optimize or when npx is unavailable (the raw Blender GLB still loads)."""
    if has_arg('--no-optimize'):
        return
    import shutil
    import subprocess
    npx = shutil.which('npx')
    if not npx:
        log('optimize: npx not found, keeping the raw export')
        return
    raw = GLB_PATH[:-4] + '.raw.glb'
    os.replace(GLB_PATH, raw)
    cmd = [npx, '-y', '@gltf-transform/cli@4', 'optimize', raw, GLB_PATH, '--compress', 'meshopt',
           '--texture-compress', 'false', '--simplify', 'false', '--instance', 'false', '--join', 'false',
           '--flatten', 'false', '--palette', 'false']
    try:
        subprocess.run(cmd, check=True, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=600)
        os.remove(raw)
        log('optimize: meshopt GLB %d bytes' % os.path.getsize(GLB_PATH))
    except Exception as ex:  # keep a loadable asset whatever happens
        log('optimize failed (%s), keeping the raw export' % ex)
        os.replace(raw, GLB_PATH)


def report_glb():
    with open(GLB_PATH, 'rb') as fh:
        data = fh.read()
    jlen = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + jlen])
    tris = 0
    for m in js['meshes']:
        for p in m['primitives']:
            if 'indices' in p:
                tris += js['accessors'][p['indices']]['count'] // 3
    anims = [(a['name'], max(js['accessors'][s['input']]['max'][0] for s in a['samplers'])) for a in js.get('animations', [])]
    info = dict(bytes=len(data), triangles=tris, materials=[m['name'] for m in js['materials']],
                meshes=[m['name'] for m in js['meshes']], nodes=len(js['nodes']), images=len(js.get('images', [])),
                animations=anims, alphaModes={m['name']: m.get('alphaMode', 'OPAQUE') for m in js['materials']})
    log('GLB', json.dumps(info))
    return info


# =============================================================================================
# Preview renders (Cycles CPU)
# =============================================================================================
def preview(outdir):
    os.makedirs(outdir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = int(arg_val('--samples', 24))
    scene.cycles.use_denoising = False
    scene.render.resolution_x = int(arg_val('--res', 640))
    scene.render.resolution_y = int(int(arg_val('--res', 640)) * 1.25)
    scene.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('PreviewWorld')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.32, 0.30, 0.28, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    scene.world = w
    sun = bpy.data.objects.new('PreviewSun', bpy.data.lights.new('PreviewSun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam'))
    cam.data.lens = 70
    scene.collection.objects.link(cam)
    scene.camera = cam
    arm = bpy.data.objects['Knight_Rig']
    pose = arg_val('--pose', None)
    if pose:
        act_name, frame = pose.split(':')
        arm.animation_data.action = bpy.data.actions[act_name]
        scene.frame_set(int(frame))
    views = arg_val('--views', 'front,back,side,face')
    for vname in views.split(','):
        if vname == 'front':
            loc, tgt = Vector((1.3, -4.6, 1.35)), Vector((0, 0, 0.98))
        elif vname == 'back':
            loc, tgt = Vector((-1.2, 4.6, 1.5)), Vector((0, 0, 0.98))
        elif vname == 'side':
            loc, tgt = Vector((4.8, -0.3, 1.2)), Vector((0, 0, 0.98))
        else:
            loc, tgt = Vector((0.55, -1.5, 1.72)), Vector((0, 0, 1.55))
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(outdir, 'preview_%s.png' % vname)
        bpy.ops.render.render(write_still=True)
        log('preview', scene.render.filepath)
    bpy.data.objects.remove(sun)
    bpy.data.objects.remove(cam)


# =============================================================================================
def main():
    global COLL, ARM, MATS
    if has_arg('--export-only'):
        export_glb()
        if arg_val('--preview'):
            preview(arg_val('--preview'))
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.render.fps = FPS
    COLL = bpy.data.collections.new('Knight')
    scene.collection.children.link(COLL)
    if not has_arg('--skip-textures') or not os.path.exists(os.path.join(TEX_DIR, 'armor_basecolor.png')):
        build_textures()
    MATS = build_materials()
    ARM = build_armature(COLL)
    log('animations')
    build_animations(ARM)
    log('meshes')
    build_parts()
    log('high-poly source')
    build_highpoly()
    ntri = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in PARTS)
    log('base-cage triangles (before modifiers): %d, objects: %d' % (ntri, len(PARTS)))
    os.makedirs(os.path.dirname(BLEND_PATH), exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0  # no knight.blend1 backups next to the source
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    log('saved', BLEND_PATH)
    if not has_arg('--no-export'):
        export_glb()
        bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    if arg_val('--preview'):
        preview(arg_val('--preview'))
    log('done')


main()
