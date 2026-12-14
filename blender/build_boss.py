# 일식의 수호자 (Guardian of the Eclipse) — procedural boss build.
# Run:  /opt/blender/blender-4.5.17-linux-x64/blender -b -P blender/build_boss.py
# Produces: blender/textures/boss_*.jpg, blender/boss.blend (editable: named parts,
# per-part armature modifiers, cloth Solidify modifiers not applied, armature + actions),
# public/assets/boss.glb (single joined skinned mesh, 6 materials, 8 clips).
#
# Conventions: Blender Z-up, the boss faces -Y (glTF +Z). Character's left = +X.
# All bones point +Z with roll 0, so pose rotations are authored as world-axis eulers:
#   rx>0: up-pointing parts tilt forward / down-pointing parts swing back
#   ry>0 (about the front axis): up-pointing parts tilt toward +X; left-wing feathers rotate down
#   rz>0 (about vertical): the front turns toward +X; the left wing sweeps back
import bpy, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TEX_DIR = os.path.join(HERE, 'textures')
BLEND_PATH = os.path.join(HERE, 'boss.blend')
GLB_PATH = os.path.join(ROOT, 'public', 'assets', 'boss.glb')
FPS = 30
TEX = 1024
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
rnd = random.Random(1214)
rad = math.radians

# ---------------------------------------------------------------------------------------------
# Procedural textures (numpy). Arrays are (rows=v from bottom, cols=u), sRGB for colour maps.
# ---------------------------------------------------------------------------------------------
def tile_noise(n, scale, seed):
    r = np.random.default_rng(seed).standard_normal((n, n))
    k = np.fft.fftfreq(n)
    k2 = k[:, None] ** 2 + k[None, :] ** 2
    g = np.exp(-2 * np.pi ** 2 * k2 * scale ** 2)
    o = np.real(np.fft.ifft2(np.fft.fft2(r) * g))
    o -= o.min(); o /= max(o.max(), 1e-9)
    return o.astype(np.float32)


def _stamp(out, cx, cy, pad, fn):
    n = out.shape[0]
    xs = np.arange(int(cx) - pad, int(cx) + pad + 1)
    ys = np.arange(int(cy) - pad, int(cy) + pad + 1)
    dx = (xs - cx)[None, :].astype(np.float32)
    dy = (ys - cy)[:, None].astype(np.float32)
    val = fn(dx, dy)
    ix = np.ix_(ys % n, xs % n)
    out[ix] = np.maximum(out[ix], val)


def spiral_fn(R, width, turns, sgn, rot):
    a = R / (turns * 2 * np.pi)
    def f(dx, dy):
        r = np.sqrt(dx * dx + dy * dy) + 1e-6
        th = np.arctan2(dy, dx) + rot
        ph = np.mod(r / a - sgn * th, 2 * np.pi)
        d = np.minimum(ph, 2 * np.pi - ph) * a
        fade = np.clip((R - r) / (width * 2.0), 0, 1)
        return np.clip(1.2 - d / width, 0, 1) * fade
    return f


def sun_fn(R, width, nrays, rot):
    def f(dx, dy):
        r = np.sqrt(dx * dx + dy * dy) + 1e-6
        th = np.arctan2(dy, dx) + rot
        ring = np.clip(1.2 - np.abs(r - 0.42 * R) / width, 0, 1)
        ring = np.maximum(ring, np.clip(1.2 - np.abs(r - 0.25 * R) / width, 0, 1))
        disc = np.clip((0.12 * R - r) / width + 0.5, 0, 1)
        fr = np.mod(th * nrays / (2 * np.pi), 1.0)
        dang = np.minimum(fr, 1 - fr) * 2 * np.pi / nrays
        dist = dang * r
        t = np.clip((r - 0.5 * R) / (0.5 * R), 0, 1)
        halfw = (1 - t) * R * 0.09
        ray = np.clip((halfw - dist) / 1.5 + 0.5, 0, 1) * (r > 0.5 * R) * (r < R)
        return np.maximum(np.maximum(ring, disc), ray)
    return f


def ring_fn(R, width):
    def f(dx, dy):
        r = np.sqrt(dx * dx + dy * dy)
        return np.maximum(np.clip(1.2 - np.abs(r - R) / width, 0, 1), np.clip(1.2 - np.abs(r - 0.7 * R) / width, 0, 1))
    return f


def motif_field(n, count, seed, rmin, rmax, width, p_spiral=0.62, p_sun=0.24):
    rng = np.random.default_rng(seed)
    out = np.zeros((n, n), np.float32)
    for _ in range(count):
        cx, cy = rng.uniform(0, n, 2)
        R = rng.uniform(rmin, rmax)
        k = rng.random()
        pad = int(R + width + 3)
        if k < p_spiral:
            fn = spiral_fn(R, width, rng.uniform(1.5, 2.6), 1 if rng.random() < .5 else -1, rng.uniform(0, 6.28))
        elif k < p_spiral + p_sun:
            fn = sun_fn(R, width, int(rng.choice([8, 12, 16])), rng.uniform(0, 6.28))
        else:
            fn = ring_fn(R * 0.5, width)
        _stamp(out, cx, cy, pad, fn)
    return out


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny = -dx * strength, -dy * strength
    l = np.sqrt(nx * nx + ny * ny + 1)
    return np.stack([nx / l * .5 + .5, ny / l * .5 + .5, 1 / l * .5 + .5], -1).astype(np.float32)


def blur(a, s):
    k = np.fft.fftfreq(a.shape[0])
    k2 = k[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None, :] ** 2
    g = np.exp(-2 * np.pi ** 2 * k2 * s ** 2)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g)).astype(np.float32)


def lerp(a, b, t):
    t = t[..., None] if (hasattr(t, 'ndim') and t.ndim == 2) else t
    return a + (b - a) * t


def save_img(name, arr, noncolor=False):
    h, w = arr.shape[:2]
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, -1)
    rgba = np.concatenate([np.clip(arr, 0, 1), np.ones((h, w, 1), np.float32)], -1).astype(np.float32)
    img = bpy.data.images.new('boss_' + name, w, h, alpha=False)
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(TEX_DIR, 'boss_%s.jpg' % name)
    img.filepath_raw = path
    img.file_format = 'JPEG'
    try:
        img.save(quality=90)
    except TypeError:
        img.save()
    img.source = 'FILE'
    img.filepath = path
    img.reload()
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    return img


def C(*c):
    return np.array(c, np.float32)


def build_textures():
    N = TEX
    T = {}
    big = tile_noise(N, 90, 3)
    mid = tile_noise(N, 14, 4)
    fine = tile_noise(N, 1.2, 5)

    # GOLD: engraved scrollwork + suns, cavity-darkened grooves.
    g = motif_field(N, 150, 11, 40, 105, 2.6)
    g = np.maximum(g, motif_field(N, 120, 12, 14, 34, 1.6) * 0.8)
    gold = C(0.96, 0.76, 0.40) * (0.86 + 0.26 * big[..., None]) * (0.95 + 0.1 * mid[..., None])
    groove = C(0.30, 0.19, 0.08)
    alb = lerp(gold, groove, g * 0.9)
    T['gold_albedo'] = save_img('gold_albedo', alb)
    rough = 0.2 + 0.22 * g + 0.12 * big + 0.05 * fine
    metal = 1.0 - 0.15 * g
    T['gold_orm'] = save_img('gold_orm', np.stack([np.ones_like(g), rough, metal], -1), True)
    h = -blur(g, 0.8) * 1.0 + (fine - 0.5) * 0.06 + (mid - .5) * 0.6
    T['gold_normal'] = save_img('gold_normal', normal_from_height(h, 2.6), True)

    # ARMOR: hammered blue-black steel with sparse gold filigree inlay.
    # ARMOR: polished slate-blue plate steel; a few sparse engraved suns (grooves, not wallpaper)
    inl = motif_field(N, 9, 21, 70, 120, 1.3, p_spiral=0.3, p_sun=0.7)
    yy = np.arange(N)[:, None] / N
    brush = blur(tile_noise(N, 2, 31), 0.6)
    base = C(0.21, 0.25, 0.35) * (0.9 + 0.2 * big[..., None]) * (0.96 + 0.08 * brush[..., None])
    alb = lerp(base, C(0.09, 0.11, 0.15), inl * 0.55)
    T['armor_albedo'] = save_img('armor_albedo', alb)
    rough = 0.26 + 0.1 * big + 0.05 * brush + 0.22 * inl
    metal = 0.92 - 0.2 * inl
    T['armor_orm'] = save_img('armor_orm', np.stack([np.ones_like(inl), rough, metal], -1), True)
    ham = blur(tile_noise(N, 5, 22), 1.0)
    h = (ham - 0.5) * 0.5 - blur(inl, 0.7) * 0.9 + (big - .5) * 0.8 + (brush - 0.5) * 0.15
    T['armor_normal'] = save_img('armor_normal', normal_from_height(h, 2.0), True)

    # FEATHER: u = across blade, v = along blade. Gold edges + rib, dark engraved centre.
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N; v = (yy + 0.5) / N
    a = np.abs(u - 0.5) * 2.0
    edge = np.clip((a - 0.64) / 0.03, 0, 1)
    rib = np.clip(1 - np.abs(u - 0.5) / 0.022, 0, 1) * np.clip((0.97 - v) / 0.05, 0, 1)
    inner_line = np.clip(1 - np.abs(a - 0.56) / 0.012, 0, 1)
    fil = motif_field(N, 110, 31, 26, 60, 1.9, p_spiral=0.75, p_sun=0.15)
    barbs = (np.sin((v * 46.0 - a * 7.0) * 2 * np.pi) * 0.5 + 0.5) ** 6
    dark = C(0.13, 0.105, 0.085) * (0.8 + 0.4 * mid[..., None])
    goldf = C(0.84, 0.64, 0.32) * (0.88 + 0.24 * big[..., None])
    inner = lerp(dark, goldf * 0.95, fil * (1 - edge) * 0.95)
    gmask = np.clip(edge + rib + inner_line, 0, 1)
    alb = lerp(inner, goldf * (1 - 0.35 * barbs[..., None] * edge[..., None]), gmask)
    T['feather_albedo'] = save_img('feather_albedo', alb)
    rough = 0.44 - 0.1 * gmask - 0.04 * fil + 0.06 * barbs * edge
    metal = 0.85 + 0.15 * np.clip(gmask + fil, 0, 1)
    T['feather_orm'] = save_img('feather_orm', np.stack([np.ones_like(u), rough, metal], -1), True)
    h = edge * 0.9 + rib * 0.8 - fil * 0.35 * (1 - edge) - barbs * edge * 0.15 + inner_line * 0.4
    h = blur(h, 1.2)
    T['feather_normal'] = save_img('feather_normal', normal_from_height(h, 3.0), True)

    # CLOTH: crimson tabard, gold borders, suns, scattered stars. Whole panel maps to 0..1.
    crim = C(0.50, 0.06, 0.08) * (0.75 + 0.5 * big[..., None])
    crim = lerp(crim, C(0.26, 0.03, 0.05), np.clip((0.35 - v) / 0.35, 0, 1) * 0.6 + (1 - mid) * 0.25)
    gmask = np.zeros((N, N), np.float32)
    def band(lo, hi, arr):
        return np.clip(np.minimum(arr - lo, hi - arr) * N / 2.0, 0, 1)
    gmask = np.maximum(gmask, band(0.035, 0.075, u)); gmask = np.maximum(gmask, band(0.925, 0.965, u))
    gmask = np.maximum(gmask, band(0.09, 0.098, u)); gmask = np.maximum(gmask, band(0.902, 0.91, u))
    gmask = np.maximum(gmask, band(0.93, 0.965, v) * (u > 0.035) * (u < 0.965))
    tmp = np.zeros((N, N), np.float32)
    _stamp(tmp, 0.5 * N, 0.68 * N, int(0.2 * N), sun_fn(0.19 * N, 5.0, 16, 0.0))
    _stamp(tmp, 0.5 * N, 0.32 * N, int(0.13 * N), sun_fn(0.12 * N, 3.5, 12, 0.2))
    rng = np.random.default_rng(41)
    for _ in range(26):
        cx, cy = rng.uniform(0.14, 0.86) * N, rng.uniform(0.1, 0.9) * N
        if abs(cx - 0.5 * N) < 0.22 * N and (abs(cy - 0.68 * N) < 0.22 * N or abs(cy - 0.32 * N) < 0.15 * N):
            continue
        _stamp(tmp, cx, cy, 24, sun_fn(20, 1.8, 8, rng.uniform(0, 6)))
    gmask = np.maximum(gmask, tmp)
    weave = (np.sin(xx * np.pi / 2.0) * np.sin(yy * np.pi / 2.0)) * 0.5 + 0.5
    goldc = C(0.88, 0.66, 0.30) * (0.8 + 0.3 * mid[..., None])
    alb = lerp(crim * (0.9 + 0.12 * weave[..., None]), goldc, gmask * 0.95)
    T['cloth_albedo'] = save_img('cloth_albedo', alb)
    rough = 0.82 - 0.35 * gmask
    metal = 0.6 * gmask
    T['cloth_orm'] = save_img('cloth_orm', np.stack([np.ones_like(u), rough, metal], -1), True)
    folds = tile_noise(N, 30, 44)
    h = weave * 0.25 + gmask * 0.5 + (np.sin(u * 2 * np.pi * 7 + folds * 6) * 0.5 + 0.5) * 3.0
    T['cloth_normal'] = save_img('cloth_normal', normal_from_height(blur(h, 0.8), 1.6), True)

    # GLOW palette: 8 swatches (black void, eye, corona, red rim, ember gold, ...)
    pal = np.zeros((64, 64, 3), np.float32)
    sw = [C(0, 0, 0), C(0.75, 0.7, 0.6), C(1.0, 0.8, 0.45), C(1.0, 0.10, 0.04), C(1.0, 0.78, 0.32),
          C(0.54, 0.45, 0.29), C(0.55, 0.06, 0.025), C(0, 0, 0)]   # 5: thin corona line, 6: chest red rim (kept low so bloom can't flood the voids)
    for i, c in enumerate(sw):
        pal[:, i * 8:(i + 1) * 8] = c
    img = bpy.data.images.new('boss_glow', 64, 64, alpha=False)
    img.pixels.foreach_set(np.concatenate([pal, np.ones((64, 64, 1), np.float32)], -1).ravel())
    img.filepath_raw = os.path.join(TEX_DIR, 'boss_glow.png'); img.file_format = 'PNG'; img.save()
    img.source = 'FILE'; img.filepath = os.path.join(TEX_DIR, 'boss_glow.png'); img.reload()
    T['glow'] = img
    return T


SW_BLACK, SW_EYE, SW_CORONA, SW_RED, SW_EMBER, SW_RIM, SW_RIMRED = 0, 1, 2, 3, 4, 5, 6

# ---------------------------------------------------------------------------------------------
# Materials (6): armor, gold, feather, cloth, glow, down
# ---------------------------------------------------------------------------------------------
def make_mat(name, alb=None, col=(1, 1, 1), orm=None, rough=0.5, metal=0.0, nrm=None, nstr=1.0,
             emis=None, estr=0.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    def tex(img, x, y):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; n.location = (x, y)
        if img.size[0] <= 64: n.interpolation = 'Closest'
        return n
    if alb:
        t = tex(alb, -700, 300); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*col, 1)
    if orm:
        t = tex(orm, -700, 0)
        sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = (-400, 0)
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    else:
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
    if nrm:
        t = tex(nrm, -700, -300)
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.location = (-400, -300)
        nm.inputs['Strength'].default_value = nstr
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emis:
        t = tex(emis, -700, -600); t.interpolation = 'Closest'
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = estr
    m.use_backface_culling = not double
    return m


# ---------------------------------------------------------------------------------------------
# Geometry kernel
# ---------------------------------------------------------------------------------------------
class Geo:
    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def av(self, co):
        self.v.append(Vector(co)); return len(self.v) - 1

    def af(self, idx, uvs=None):
        self.f.append(tuple(idx)); self.uv.append(uvs)

    def xf(self, M):
        M = M if M.__class__ is Matrix and len(M) == 4 else M.to_4x4()
        for i, p in enumerate(self.v):
            self.v[i] = M @ p
        return self

    def add(self, o):
        off = len(self.v)
        self.v += [p.copy() for p in o.v]
        self.f += [tuple(i + off for i in f) for f in o.f]
        self.uv += o.uv
        return self

    def copy(self):
        g = Geo(); g.add(self); return g

    def mirrored(self):
        g = Geo()
        g.v = [Vector((-p.x, p.y, p.z)) for p in self.v]
        g.f = [tuple(reversed(f)) for f in self.f]
        g.uv = [tuple(reversed(u)) if u else None for u in self.uv]
        return g

    def setuv(self, uv):
        self.uv = [tuple([uv] * len(f)) for f in self.f]
        return self


def se(c, p):
    return math.copysign(abs(c) ** p, c)


def lathe(profile, segs=24, p=1.0, sx=1.0, sy=1.0, arc=None, closed=False, caps=True, uvr=None):
    """Revolve profile [(r, z)] (bottom->top, CCW in (r,z) for closed loops) around local Z.
    uvr=(u0,v0,u1,v1) gives cylindrical UVs mapped into that rect, else box-projected later."""
    g = Geo()
    full = arc is None
    a0, a1 = (0.0, 2 * math.pi) if full else (rad(arc[0]), rad(arc[1]))
    n = segs if full else segs + 1
    rings = []
    for (r, z) in profile:
        if r <= 1e-6 and not closed:
            rings.append([g.av((0, 0, z))]); continue
        ring = []
        for i in range(n):
            a = a0 + (a1 - a0) * i / segs
            ring.append(g.av((sx * r * se(math.cos(a), p), sy * r * se(math.sin(a), p), z)))
        rings.append(ring)
    nprof = len(profile)
    pairs = [(j, j + 1) for j in range(nprof - 1)] + ([(nprof - 1, 0)] if closed else [])
    def uvf(i, j):
        if not uvr: return None
        u0, v0, u1, v1 = uvr
        return (u0 + (u1 - u0) * i / segs, v0 + (v1 - v0) * j / (nprof - (0 if closed else 1)))
    for (ja, jb) in pairs:
        A, B = rings[ja], rings[jb]
        jbv = jb if jb != 0 else nprof
        for i in range(segs):
            i2 = (i + 1) % n if full else i + 1
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                g.af((A[0], B[i2], B[i]), (uvf(i, ja), uvf(i + 1, jbv), uvf(i, jbv)) if uvr else None)
            elif len(B) == 1:
                g.af((A[i], A[i2], B[0]), (uvf(i, ja), uvf(i + 1, ja), uvf(i, jbv)) if uvr else None)
            else:
                g.af((A[i], A[i2], B[i2], B[i]),
                     (uvf(i, ja), uvf(i + 1, ja), uvf(i + 1, jbv), uvf(i, jbv)) if uvr else None)
    if caps and full and not closed:
        if len(rings[0]) > 1:
            g.af(tuple(reversed(rings[0])), None)
        if len(rings[-1]) > 1:
            g.af(tuple(rings[-1]), None)
    if uvr:
        g.uv = [u if u is not None else tuple([(uvr[0], uvr[1])] * len(f)) for u, f in zip(g.uv, g.f)]
    return g


def torus(R, r, segs=32, rsegs=8, sx=1.0, sy=1.0, arc=None, z=0.0):
    prof = [(R + r * math.cos(2 * math.pi * k / rsegs), z + r * math.sin(2 * math.pi * k / rsegs)) for k in range(rsegs)]
    return lathe(prof, segs, sx=sx, sy=sy, arc=arc, closed=True)


def band(rin, rout, z0, z1, segs=32, p=1.0, sx=1.0, sy=1.0, arc=None):
    return lathe([(rin, z0), (rout, z0), (rout, z1), (rin, z1)], segs, p=p, sx=sx, sy=sy, arc=arc, closed=True)


def cyl(r, z0, z1, segs=24, p=1.0, sx=1.0, sy=1.0):
    return lathe([(0, z0), (r, z0), (r, z1), (0, z1)], segs, p=p, sx=sx, sy=sy)


def tube(path, radii, sides=8, p=1.0, sx=1.0, sy=1.0, caps=True, up=None):
    path = [Vector(q) for q in path]
    n = len(path)
    T = [(path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized() for i in range(n)]
    a = Vector(up) if up else (Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0)))
    Nn = T[0].cross(a).normalized()
    g = Geo(); rings = []
    for i in range(n):
        if i > 0:
            Nn = T[i - 1].rotation_difference(T[i]) @ Nn
        B = T[i].cross(Nn)
        r = radii[i]
        if r < 1e-5:
            rings.append([g.av(path[i])]); continue
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            ring.append(g.av(path[i] + (Nn * se(math.cos(ang), p) * sx + B * se(math.sin(ang), p) * sy) * r))
        rings.append(ring)
    for j in range(n - 1):
        A, Bq = rings[j], rings[j + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            if len(A) == 1 and len(Bq) == 1: continue
            if len(A) == 1: g.af((A[0], Bq[k2], Bq[k]))
            elif len(Bq) == 1: g.af((A[k], A[k2], Bq[0]))
            else: g.af((A[k], A[k2], Bq[k2], Bq[k]))
    if caps:
        if len(rings[0]) > 1: g.af(tuple(reversed(rings[0])))
        if len(rings[-1]) > 1: g.af(tuple(rings[-1]))
    return g


def blade(L, W, T, nseg=10, wfn=None, bend=0.0, cup=0.0, base_w=0.3, asym=0.0, twist=0.0, uv=True, tipcurl=0.0):
    """Diamond-section blade along +Y (width X, thickness Z). u across -> U, length -> V."""
    if wfn is None:
        def wfn(t):
            rise = base_w + (1 - base_w) * min(1.0, t / 0.28) ** 0.6
            return rise * (1 - t) ** 0.62
    xs = [-1, -0.5, 0, 0.5, 1]
    g = Geo(); rows = []
    for j in range(nseg + 1):
        t = j / nseg
        w = W * wfn(t)
        y = L * t
        xo = bend * L * t * t
        zo = cup * L * t * t + tipcurl * L * max(0, t - 0.7) ** 2
        tw = rad(twist) * t
        if w < 1e-4:
            rows.append([g.av((xo, y, zo))]); continue
        pts = []
        loop = [(-1, 0), (-0.5, 1), (0, 1), (0.5, 1), (1, 0), (0.5, -1), (0, -1), (-0.5, -1)]
        for (x, s) in loop:
            ww = w * (1 - asym if x < 0 else 1 + asym)
            th = T * (1 - abs(x)) ** 0.7 * (0.35 + 0.65 * (1 - t))
            px, pz = x * ww, s * th
            c, sn = math.cos(tw), math.sin(tw)
            pts.append(g.av((xo + px * c - pz * sn, y, zo + px * sn + pz * c)))
        rows.append(pts)
    loopu = [0.0, 0.25, 0.5, 0.75, 1.0, 0.75, 0.5, 0.25]
    for j in range(nseg):
        A, B = rows[j], rows[j + 1]
        va, vb = j / nseg, (j + 1) / nseg
        for k in range(8):
            k2 = (k + 1) % 8
            if len(B) == 1:
                g.af((A[k], A[k2], B[0]), ((loopu[k], va), (loopu[k2], va), (0.5, vb)) if uv else None)
            else:
                g.af((A[k], A[k2], B[k2], B[k]), ((loopu[k], va), (loopu[k2], va), (loopu[k2], vb), (loopu[k], vb)) if uv else None)
    if len(rows[0]) > 1:
        g.af(tuple(reversed(rows[0])), tuple((0.5, 0.0) for _ in rows[0]) if uv else None)
    return g


def spike(L, W, T, nseg=3):
    return blade(L, W, T, nseg=nseg, wfn=lambda t: (1 - t), uv=False)


def frame(Y, Z):
    """Rotation matrix with given Y axis and approx Z axis (right-handed)."""
    Y = Vector(Y).normalized(); Z = Vector(Z)
    X = Y.cross(Z).normalized(); Z = X.cross(Y).normalized()
    return Matrix((X, Y, Z)).transposed().to_4x4()


def zframe(Z, X):
    Z = Vector(Z).normalized(); X = Vector(X)
    Y = Z.cross(X).normalized(); X = Y.cross(Z).normalized()
    return Matrix((X, Y, Z)).transposed().to_4x4()


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def R(rx=0, ry=0, rz=0):
    return Euler((rad(rx), rad(ry), rad(rz)), 'XYZ').to_matrix().to_4x4()


def S(x, y=None, z=None):
    y = x if y is None else y; z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1))


def displace(g, fn):
    for i, p in enumerate(g.v):
        g.v[i] = fn(p)
    return g


# ---------------------------------------------------------------------------------------------
# Rig definition
# ---------------------------------------------------------------------------------------------
RW = Vector((3.3, 0.95, 7.45))   # left wing ring-hub centre (above/outside the pauldron)
WING_YAW = 14.0
WS = 1.0                          # wing scale (span ~30 m)
_PHI = rad(WING_YAW)
W_OUT = Vector((math.cos(_PHI), math.sin(_PHI), 0)); W_UP = Vector((0, 0, 1)); W_FRONT = Vector((math.sin(_PHI), -math.cos(_PHI), 0))
# leading-edge arm in the wing plane (out, up) relative to the ring: rises to the wrist, falls to the hand tip
ARM_CP = [(1.0, 0.55), (2.0, 1.45), (3.3, 2.25), (4.8, 2.8), (6.3, 3.05), (7.6, 3.1)]


def _interp(tab, x):
    for (a0, v0), (a1, v1) in zip(tab, tab[1:]):
        if x <= a1:
            t = max(0.0, (x - a0) / (a1 - a0)); return v0 + (v1 - v0) * t
    return tab[-1][1]


def arm2d(s):
    P = ARM_CP; n = len(P) - 1
    u = min(max(s, 0.0), 1.0) * n; i = min(int(u), n - 1); t = u - i
    p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, n)]
    f = lambda a, b, c, d: 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3)
    return (f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]))


def arm3d(s, front_off=0.0):
    x, y = arm2d(s)
    return RW + (W_OUT * x + W_UP * y) * WS + W_FRONT * front_off


FAN_S = [0.88, 0.65, 0.4, 0.12]   # fan0..fan3 pivots along the arm
BONES = [  # name, head, parent
    ('root', (0, 0, 0), None),
    ('hips', (0, 0, 3.45), 'root'),
    ('spine', (0, 0, 4.1), 'hips'),
    ('chest', (0, 0, 4.9), 'spine'),
    ('neck', (0, -0.2, 6.35), 'chest'),
    ('head', (0, -0.5, 7.15), 'neck'),
    ('halo', (0, 0.6, 9.95), 'chest'),
    ('tabardF', (0, -1.27, 3.8), 'hips'), ('tabardF2', (0, -1.35, 2.6), 'tabardF'),
    ('tabardB', (0, 1.22, 3.8), 'hips'), ('tabardB2', (0, 1.3, 2.6), 'tabardB'),
]
SIDE = [
    ('shoulder', (1.65, 0.0, 6.05), 'chest'),
    ('upperarm', (2.4, 0.05, 5.75), 'shoulder'),
    ('forearm', (2.7, -0.05, 4.55), 'upperarm'),
    ('hand', (2.85, -0.12, 3.6), 'forearm'),
    ('thigh', (0.9, 0.05, 3.3), 'hips'),
    ('shin', (1.2, 0.0, 1.85), 'thigh'),
    ('foot', (1.35, 0.05, 0.6), 'shin'),
    ('wing', tuple(RW), 'chest'),
    ('fan0', tuple(arm3d(FAN_S[0])), 'wing'), ('fan1', tuple(arm3d(FAN_S[1])), 'wing'),
    ('fan2', tuple(arm3d(FAN_S[2])), 'wing'), ('fan3', tuple(arm3d(FAN_S[3])), 'wing'),
    ('scarf', (1.65, 0.35, 6.5), 'chest'), ('scarf2', (2.35, 1.3, 4.8), 'scarf'),
]
for s in ('L', 'R'):
    for (n, h, par) in SIDE:
        hh = h if s == 'L' else (-h[0], h[1], h[2])
        pp = par if par in ('chest', 'hips') else par + '_' + s
        BONES.append((n + '_' + s, hh, pp))
BONE_NAMES = [b[0] for b in BONES]


def flipname(n):
    return n[:-2] + '_R' if n.endswith('_L') else (n[:-2] + '_L' if n.endswith('_R') else n)


# ---------------------------------------------------------------------------------------------
# Model parts
# ---------------------------------------------------------------------------------------------
PARTS = []  # dict(name, geo, mat, w (bone or fn), mirror(bool), solid(float), uvs(float))


def part(name, g, mat, w, mirror=False, solid=0.0, uvs=0.55):
    PARTS.append(dict(name=name, geo=g, mat=mat, w=w, mirror=mirror, solid=solid, uvs=uvs))


def glow(g, sw):
    return g.setuv(((sw + 0.5) / 8.0, 0.5))


def star(center_M, n, r0, Llong, Lshort, Wl, Ws, Th, rot0=90.0, alt=True):
    """Flat star of spikes in local XY plane (facing local +Z)."""
    g = Geo()
    for k in range(n):
        a = rad(rot0 + 360.0 * k / n)
        longk = (k % 2 == 0) if alt else True
        L, W = (Llong, Wl) if longk else (Lshort, Ws)
        d = Vector((math.cos(a), math.sin(a), 0))
        s = spike(L, W, Th).xf(T(*(d * r0)) @ frame(d, (0, 0, 1)))
        g.add(s)
    return g.xf(center_M)


def build_parts():
    # ---------------- torso ----------------
    part('Pelvis', lathe([(0.0, 2.95), (0.8, 2.98), (0.97, 3.15), (1.0, 3.5), (0.97, 3.85), (0.0, 3.9)], 22, p=0.7, sx=1.34, sy=1.12), 'armor', 'hips')
    part('Belt', lathe([(1.0, 3.8), (1.07, 3.85), (1.07, 4.1), (1.0, 4.15)], 32, p=0.75, sx=1.34, sy=1.16, caps=False), 'armor', 'hips')
    belt_trim = Geo()
    for z in (3.86, 4.09):
        belt_trim.add(band(1.065, 1.1, z - 0.025, z + 0.025, 32, p=0.75, sx=1.34, sy=1.16))
    part('BeltTrim', belt_trim, 'gold', 'hips')
    buck = cyl(0.3, -0.05, 0.06, 20).add(torus(0.3, 0.04, 20, 6, z=0.06)).add(star(Matrix(), 12, 0.3, 0.2, 0.12, 0.1, 0.08, 0.04))
    part('Buckle', buck.xf(T(0, -1.27, 3.98) @ R(90)), 'gold', 'hips')
    # tassets (side hip plates), 2 layers
    tas = Geo(); tastrim = Geo()
    for (z0, z1, rr, flare) in [(3.2, 3.92, 1.06, 0.08), (2.72, 3.42, 1.12, 0.1)]:
        tas.add(lathe([(rr + flare, z0), (rr + flare * 0.5, (z0 + z1) / 2), (rr, z1)], 12, p=0.75, sx=1.34, sy=1.16, arc=(-38, 38), caps=False))
        tas.add(lathe([(rr + flare - 0.04, z0), (rr - 0.04, z1)], 12, p=0.75, sx=1.34, sy=1.16, arc=(38, -38), caps=False))
        tastrim.add(band(rr + flare - 0.01, rr + flare + 0.03, z0, z0 + 0.06, 12, p=0.75, sx=1.34, sy=1.16, arc=(-38, 38)))
    part('Tasset_L', tas, 'armor', 'hips', mirror=True)
    part('TassetTrim_L', tastrim, 'gold', 'hips', mirror=True)
    # abdomen bands
    ab = Geo(); abt = Geo()
    for (z0, z1, rr) in [(4.0, 4.38, 1.08), (4.28, 4.66, 1.14), (4.55, 4.95, 1.2)]:
        ab.add(lathe([(rr * 0.92, z0), (rr, z0 + 0.07), (rr, z1 - 0.03), (rr * 0.94, z1)], 28, p=0.75, sx=1.24, sy=1.14, caps=False).xf(T(0, -0.06, 0)))
        abt.add(lathe([(rr * 0.92 - 0.01, z0 - 0.02), (rr * 0.92 + 0.06, z0 - 0.01), (rr * 0.92 + 0.07, z0 + 0.05), (rr * 0.96 - 0.01, z0 + 0.07)], 28, p=0.75, sx=1.24, sy=1.14, closed=True).xf(T(0, -0.06, 0)))
    part('Abdomen', ab, 'armor', 'spine')
    part('AbdomenTrim', abt, 'gold', 'spine')
    # chest barrel + breastplate
    # deep barrel chest (forward-biased), layered breastplate and pectoral plates
    part('Chest', lathe([(0.0, 4.7), (1.0, 4.74), (1.16, 5.0), (1.26, 5.4), (1.3, 5.8), (1.22, 6.18), (1.02, 6.45), (0.6, 6.6), (0.0, 6.63)],
                        30, p=0.7, sx=1.42, sy=1.3).xf(T(0, -0.12, 0)), 'armor', 'chest')
    BP = T(0, -1.5, 5.4) @ R(90)
    part('Breastplate', lathe([(1.0, -0.05), (1.06, 0.03), (0.98, 0.2), (0.76, 0.37), (0.42, 0.48), (0.0, 0.52)], 30, p=0.9, sx=1.3, sy=1.02).xf(BP), 'armor', 'chest')
    pec = Geo(); pect = Geo()
    for sx_ in (1, -1):
        PM = T(0.78 * sx_, -1.62, 5.95) @ R(90) @ R(0, -16 * sx_, 0)
        pec.add(lathe([(0.0, -0.05), (0.66, -0.04), (0.7, 0.04), (0.55, 0.16), (0.0, 0.22)], 18, p=0.8, sx=1.15, sy=0.62).xf(PM))
        pect.add(torus(0.69, 0.04, 26, 5, sx=1.15, sy=0.62, z=0.02).xf(PM))
    part('Pectorals', pec, 'armor', 'chest')
    part('PecTrim', pect, 'gold', 'chest')
    part('BreastTrim', torus(1.05, 0.06, 36, 6, sx=1.3, sy=1.02, z=0.04).xf(BP), 'gold', 'chest')
    keel = tube([(0, -2.0, 5.95), (0, -1.88, 6.25), (0, -1.6, 6.45)], [0.07, 0.06, 0.04], 6)
    part('BreastKeel', keel, 'gold', 'chest')
    PK = T(0, -1.62, 4.9) @ R(90)
    part('Plackart', lathe([(1.12, -0.05), (1.14, 0.12), (1.02, 0.3)], 24, p=0.9, sx=1.22, sy=0.6, arc=(200, 340), caps=False).xf(PK), 'armor', 'chest', solid=0.05)
    part('PlackartTrim', torus(1.15, 0.05, 30, 6, sx=1.22, sy=0.6, z=0.0, arc=(200, 340)).xf(PK), 'gold', 'chest')
    # back plate ridge + gold spine studs
    part('BackPlate', lathe([(1.0, -0.05), (1.04, 0.03), (0.9, 0.16), (0.5, 0.26), (0.0, 0.29)], 24, p=0.85, sx=1.1, sy=0.95).xf(T(0, 1.3, 5.45) @ R(-90)), 'armor', 'chest')
    # eclipse ensemble on chest
    E = T(0, -2.07, 5.2) @ R(90) @ S(0.92)
    part('ChestDisc', glow(cyl(0.5, -0.05, 0.05, 32).xf(E), SW_BLACK), 'glow', 'chest')
    part('ChestRim', glow(torus(0.52, 0.03, 32, 6, z=0.05).xf(E), SW_RIMRED), 'glow', 'chest')
    cg = torus(0.63, 0.075, 36, 8, z=0.0)
    cg.add(lathe([(0.66, -0.06), (0.86, -0.06), (0.86, 0.0), (0.66, 0.05)], 36, closed=True))
    cg.add(star(Matrix(), 8, 0.74, 0.46, 0.26, 0.3, 0.22, 0.1))
    cg.add(star(T(0, 0, -0.04), 8, 0.74, 0.22, 0.22, 0.15, 0.15, 0.06, rot0=112.5, alt=False))
    for k in range(8):
        a = rad(22.5 + 45 * k)
        cg.add(lathe([(0, 0), (0.06, 0.0), (0.05, 0.05), (0, 0.07)], 8).xf(T(math.cos(a) * 0.78, math.sin(a) * 0.78, 0.0)))
    part('ChestStar', cg.xf(E), 'gold', 'chest')
    # gorget + neck
    part('Neck', lathe([(0.0, 6.2), (0.6, 6.22), (0.56, 6.7), (0.5, 7.2), (0.0, 7.22)], 16).xf(T(0, -0.35, 0)), 'armor', 'neck')
    # scarf collar (cloth, bunched)
    col = torus(0.8, 0.3, 36, 8, sx=1.45, sy=1.3, z=6.6)
    def bunch(p):
        a = math.atan2(p.y, p.x)
        k = 1 + 0.07 * math.sin(7 * a) + 0.04 * math.sin(13 * a + 1.3)
        return Vector((p.x * k, p.y * k, p.z + 0.05 * math.sin(5 * a)))
    displace(col, bunch)
    col.uv = [tuple((0.3 + 0.4 * ((math.atan2(col.v[i].y, col.v[i].x) / (2 * math.pi)) % 1.0), 0.05 + 0.15 * (col.v[i].z - 6.3)) for i in f) for f in col.f]
    part('Collar', col.xf(T(0, -0.15, 0)), 'cloth', 'chest')

    # ---------------- helm ----------------
    helm = lathe([(0.0, 6.28), (0.42, 6.3), (0.5, 6.5), (0.53, 6.78), (0.5, 7.02), (0.42, 7.2), (0.28, 7.33), (0.12, 7.4), (0.0, 7.41)], 22, p=0.85, sx=1.0, sy=1.25).xf(T(0, -0.08, 0))
    HO = T(0, -0.5, 0.62) @ T(0, 0, 6.3) @ S(1.6) @ T(0, 0, -6.3)
    part('Helm', helm.xf(HO), 'armor', 'head')
    hg = Geo()
    # big hooked beak from the brow, curving forward and down in front of the face
    hg.add(tube([(0, -0.55, 7.12), (0, -0.84, 7.0), (0, -1.06, 6.74), (0, -1.14, 6.46), (0, -1.06, 6.22), (0, -0.92, 6.1)], [0.27, 0.26, 0.21, 0.14, 0.07, 0.0], sides=8, p=1.4, sx=0.8, sy=1.3))
    # brow visor ridges framing the eyes
    for s in (1, -1):
        hg.add(tube([(0.06 * s, -0.8, 6.98), (0.3 * s, -0.74, 6.95), (0.5 * s, -0.55, 6.98), (0.6 * s, -0.3, 7.05)], [0.07, 0.065, 0.05, 0.03], 6))
        hg.add(tube([(0.12 * s, -0.78, 6.58), (0.34 * s, -0.7, 6.6), (0.52 * s, -0.48, 6.66)], [0.05, 0.045, 0.03], 6))
    # tall swept crest fin
    hg.add(spike(0.72, 0.28, 0.08, 5).xf(T(0, -0.1, 7.3) @ frame((0, 0.85, 1.0), (1, 0, 0))))
    for s in (1, -1):
        hg.add(tube([(0.04 * s, -0.66, 6.9), (0.25 * s, -0.62, 6.94), (0.47 * s, -0.46, 7.0)], [0.045, 0.04, 0.02], 6))
        hg.add(tube([(0.5 * s, -0.25, 6.5), (0.53 * s, -0.05, 6.62), (0.5 * s, 0.25, 6.66)], [0.05, 0.05, 0.04], 6))
        hg.add(spike(0.95, 0.24, 0.05, 4).xf(T(0.46 * s, 0.05, 6.95) @ frame((0.4 * s, 0.75, 0.6), (s, 0, 0))))
    hg.add(tube([(0, -0.6, 7.2), (0, -0.2, 7.4), (0, 0.3, 7.33), (0, 0.66, 7.0)], [0.06, 0.07, 0.06, 0.03], 6))
    hg.add(band(0.52, 0.56, 6.3, 6.38, 24, p=0.85, sy=1.25).xf(T(0, -0.08, 0)))
    part('HelmGold', hg.xf(HO), 'gold', 'head')
    eyes = Geo()
    for s in (1, -1):
        eyes.add(blade(0.36, 0.1, 0.03, 4, wfn=lambda t: 0.2 + 0.8 * math.sin(math.pi * min(t, 1.0)) ** 0.7 if t < 1 else 0.0, uv=False)
                 .xf(T(0.1 * s, -0.75, 6.8) @ frame((0.92 * s, -0.3, 0.22), (0, -1, 0))))
    part('Eyes', glow(eyes.xf(HO), SW_EYE), 'glow', 'head')

    # ---------------- halo ----------------
    H = T(0, 0.6, 9.95) @ R(90)
    # black-sun void: a shallow drum (dished black faces) inside a deep gold rim band, thin corona lines on both faces
    void = lathe([(0.0, -0.1), (0.6, -0.12), (1.0, -0.17), (1.036, -0.2), (1.036, 0.2), (1.0, 0.17), (0.6, 0.12), (0.0, 0.1)], 40)  # black inner wall hides the band's inside at grazing angles
    part('HaloDisc', glow(void.xf(H), SW_BLACK), 'glow', 'halo')
    part('HaloRim', glow(torus(0.985, 0.026, 56, 6, z=0.19).add(torus(0.985, 0.026, 56, 6, z=-0.19)).xf(H), SW_RIM), 'glow', 'halo')
    hs = torus(1.15, 0.045, 48, 6)
    # drum band in dark steel: a bright gold band right at the void's edge would bloom into it
    part('HaloBand', lathe([(1.03, -0.22), (1.1, -0.24), (1.14, -0.12), (1.15, 0.0), (1.14, 0.12), (1.1, 0.24), (1.03, 0.22)], 48, closed=True).xf(H), 'armor', 'halo')
    for k in range(16):
        a = rad(90 + 22.5 * k)
        d = Vector((math.cos(a), math.sin(a), 0))
        if k % 4 == 0: L, W = 1.25, 0.2
        elif k % 2 == 0: L, W = 0.85, 0.16
        else: L, W = 0.42, 0.11
        hs.add(spike(L, W, 0.13).xf(T(*(d * 1.12)) @ frame(d, (0, 0, 1))))
    part('HaloSpikes', hs.xf(H), 'gold', 'halo')

    # ---------------- arms (left; mirrored) ----------------
    PD = T(2.4, 0.0, 6.0) @ R(0, 30, 0) @ S(1.3, 1.3, 0.9)
    PL = [  # (profile top->bottom as (r, z)) for cap + 3 lames; each tucks under the one above
        [(0.0, 0.97), (0.36, 0.93), (0.58, 0.8), (0.7, 0.62)],
        [(0.6, 0.7), (0.78, 0.55), (0.86, 0.4)],
        [(0.78, 0.47), (0.92, 0.3), (0.98, 0.15)],
        [(0.9, 0.23), (1.03, 0.05), (1.08, -0.1)],
    ]
    pl = Geo(); pg = Geo()
    for prof in PL:
        pl.add(lathe(list(reversed(prof)), 24, p=0.85, sy=1.1, caps=False).xf(PD))
        r0, z0 = prof[-1]
        pg.add(torus(r0 + 0.01, 0.05, 36, 6, sy=1.1, z=z0).xf(PD))
    part('Pauldron_L', pl, 'armor', 'shoulder_L', mirror=True, solid=0.05)
    md = cyl(0.3, 0, 0.06, 20).add(star(T(0, 0, 0.03), 8, 0.28, 0.24, 0.14, 0.1, 0.08, 0.03))
    dirm = Vector((math.sin(rad(50)), 0, math.cos(rad(50))))
    pg.add(md.xf(PD @ T(*(dirm * 0.97)) @ zframe(dirm, (0, 1, 0))))
    part('PauldronGold_L', pg, 'gold', 'shoulder_L', mirror=True)
    lam = Geo(); lamt = Geo()
    for i, z in enumerate([-0.12, -0.38, -0.62]):
        rr = 0.96 - 0.07 * i
        LM = T(2.5, 0.0, 5.92) @ R(0, 12, 0) @ S(1.25)
        lam.add(lathe([(rr + 0.04, z - 0.22), (rr + 0.02, z - 0.05), (rr - 0.04, z + 0.06)], 14, p=0.9, sy=1.05, arc=(-120, 120), caps=False).xf(LM))
        lam.add(lathe([(rr - 0.03, z - 0.22), (rr - 0.09, z + 0.06)], 14, p=0.9, sy=1.05, arc=(120, -120), caps=False).xf(LM))
        lamt.add(band(rr + 0.02, rr + 0.065, z - 0.23, z - 0.17, 14, p=0.9, sy=1.05, arc=(-120, 120)).xf(LM))
    part('Lames_L', lam, 'armor', 'shoulder_L', mirror=True)
    part('LamesTrim_L', lamt, 'gold', 'shoulder_L', mirror=True)
    part('UpperArm_L', tube([(2.15, 0.05, 5.75), (2.24, 0.03, 5.4), (2.36, 0.0, 4.95), (2.45, -0.05, 4.6)], [0.52, 0.6, 0.58, 0.52], 14, p=0.85), 'armor', 'upperarm_L', mirror=True)
    ua_g = Geo()
    ua_g.add(spike(0.3, 0.18, 0.06).xf(T(2.85, 0.0, 5.0) @ frame((1, 0, 0.1), (0, 0, 1))))
    part('UpperArmGold_L', ua_g, 'gold', 'upperarm_L', mirror=True)
    part('Elbow_L', lathe([(0.0, -0.05), (0.4, 0.0), (0.38, 0.18), (0.2, 0.34), (0.0, 0.38)], 14).xf(T(2.52, 0.05, 4.55) @ zframe((0.5, 0.75, 0.0), (0, 0, 1))), 'armor', 'forearm_L', mirror=True)
    part('ElbowSpike_L', spike(0.55, 0.22, 0.07).xf(T(2.62, 0.3, 4.6) @ frame((0.45, 0.85, -0.1), (0, 0, 1))), 'gold', 'forearm_L', mirror=True)
    fa_path = [(2.45, -0.05, 4.62), (2.5, -0.08, 4.3), (2.56, -0.1, 3.95), (2.6, -0.12, 3.62)]
    vb = Geo(); vg = Geo()
    def fa_at(t):
        a = Vector(fa_path[0]); b = Vector(fa_path[-1]); return a + (b - a) * t
    for (t0, t1, r0, r1) in [(0.0, 0.4, 0.52, 0.64), (0.33, 0.72, 0.6, 0.72), (0.65, 1.0, 0.68, 0.8)]:
        vb.add(tube([fa_at(t0), fa_at((t0 + t1) / 2), fa_at(t1)], [r0, (r0 + r1) / 2 + 0.01, r1], 16, p=0.8))
        vg.add(tube([fa_at(t1 - 0.025), fa_at(t1 + 0.01)], [r1 + 0.04, r1 + 0.04], 16, p=0.8))
    part('Vambrace_L', vb, 'armor', 'forearm_L', mirror=True)
    sd = cyl(0.26, 0, 0.05, 18).add(star(T(0, 0, 0.025), 12, 0.25, 0.2, 0.12, 0.08, 0.06, 0.03))
    vg.add(sd.xf(T(3.3, -0.12, 4.05) @ zframe((1, -0.05, 0.08), (0, 0, 1))))
    part('VambraceGold_L', vg, 'gold', 'forearm_L', mirror=True)
    # fist
    fist = lathe([(0.0, 2.8), (0.4, 2.82), (0.5, 2.98), (0.52, 3.3), (0.47, 3.56), (0.0, 3.6)], 18, p=0.55, sx=0.95, sy=1.1).xf(T(2.62, -0.12, 0))
    for i, dx in enumerate([-0.3, -0.1, 0.1, 0.3]):
        x = 2.62 + dx
        fist.add(tube([(x, -0.55, 3.38), (x, -0.73, 3.28), (x, -0.78, 3.08), (x, -0.7, 2.9), (x, -0.52, 2.86)], [0.12, 0.12, 0.115, 0.11, 0.1], 8))
    fist.add(tube([(2.2, -0.35, 3.35), (2.16, -0.62, 3.22), (2.24, -0.8, 3.12)], [0.15, 0.13, 0.1], 8))
    part('Fist_L', fist, 'armor', 'hand_L', mirror=True)
    fg = Geo()
    for dx in [-0.3, -0.1, 0.1, 0.3]:
        fg.add(lathe([(0.0, 0.0), (0.12, 0.0), (0.11, 0.07), (0.0, 0.11)], 10).xf(T(2.62 + dx, -0.72, 3.33) @ R(70)))
    fg.add(tube([(2.62, -0.12, 3.58), (2.62, -0.12, 3.66)], [0.62, 0.62], 16, p=0.6, sx=0.95, sy=1.1))
    part('FistGold_L', fg, 'gold', 'hand_L', mirror=True)
    # broader stance: arm chain sits further out under the bigger pauldrons; gauntlets are heavier
    FS = T(2.62, -0.12, 3.25) @ S(1.3) @ T(-2.62, 0.12, -3.25)
    for pp in PARTS:
        if pp['name'] in ('Fist_L', 'FistGold_L'):
            pp['geo'].xf(FS)
        if pp['name'] in ('UpperArm_L', 'UpperArmGold_L', 'Elbow_L', 'ElbowSpike_L', 'Vambrace_L', 'VambraceGold_L', 'Fist_L', 'FistGold_L'):
            pp['geo'].xf(T(0.25, 0, 0))

    # ---------------- legs (left; mirrored) ----------------
    part('Thigh_L', tube([(0.9, 0.05, 3.4), (1.0, 0.04, 3.0), (1.12, 0.02, 2.4), (1.2, 0.0, 1.95)], [0.68, 0.8, 0.74, 0.6], 16, p=0.8), 'armor', 'thigh_L', mirror=True)
    TH = T(1.05, 0.03, 2.75) @ zframe((0.2, -0.02, 1.0), (1, 0, 0))
    part('Cuisse_L', lathe([(0.88, -0.65), (0.9, 0.0), (0.84, 0.6)], 14, p=0.85, sy=1.05, arc=(-170, -10), caps=False).xf(TH)
         .add(lathe([(0.82, -0.65), (0.78, 0.6)], 14, p=0.85, sy=1.05, arc=(-10, -170), caps=False).xf(TH)), 'armor', 'thigh_L', mirror=True)
    part('CuisseTrim_L', band(0.88, 0.92, -0.68, -0.6, 14, p=0.85, sy=1.05, arc=(-170, -10)).xf(TH), 'gold', 'thigh_L', mirror=True)
    part('Knee_L', lathe([(0.0, -0.05), (0.52, 0.0), (0.47, 0.22), (0.27, 0.37), (0.0, 0.41)], 16).xf(T(1.2, -0.4, 1.88) @ R(90)), 'armor', 'shin_L', mirror=True)
    kn = star(Matrix(), 8, 0.1, 0.42, 0.22, 0.2, 0.14, 0.06).add(cyl(0.14, 0, 0.06, 16))
    part('KneeStar_L', kn.xf(T(1.2, -0.82, 1.9) @ R(90)), 'gold', 'shin_L', mirror=True)
    gv = Geo(); gg = Geo()
    for (z0, z1, r0, r1) in [(1.98, 1.42, 0.56, 0.66), (1.5, 0.98, 0.55, 0.64), (1.06, 0.48, 0.56, 0.72)]:
        x0 = 1.2 + (1.98 - z0) * 0.09; x1 = 1.2 + (1.98 - z1) * 0.09
        gv.add(tube([(x0, 0.0, z0), ((x0 + x1) / 2, 0.02, (z0 + z1) / 2), (x1, 0.04, z1)], [r0, (r0 + r1) / 2 + 0.02, r1], 16, p=0.8))
        gg.add(tube([(x1, 0.04, z1 + 0.04), (x1, 0.04, z1 - 0.02)], [r1 + 0.045, r1 + 0.045], 16, p=0.8))
    part('Greave_L', gv, 'armor', 'shin_L', mirror=True)
    gg.add(tube([(1.22, -0.63, 1.6), (1.28, -0.6, 1.1), (1.33, -0.66, 0.65)], [0.05, 0.05, 0.04], 6))
    part('GreaveGold_L', gg, 'gold', 'shin_L', mirror=True)
    part('Sabaton_L', lathe([(0.0, 0.0), (0.55, 0.02), (0.6, 0.25), (0.5, 0.58), (0.0, 0.64)], 18, p=0.6, sx=0.75, sy=1.2).xf(T(1.35, -0.25, 0)), 'armor', 'foot_L', mirror=True)
    toes = Geo(); claws = Geo()
    for dx, sp in [(-0.3, -0.25), (0.0, 0.0), (0.3, 0.25)]:
        x = 1.35 + dx
        toes.add(tube([(x, -0.75, 0.32), (x + sp * 0.4, -1.15, 0.3), (x + sp * 0.7, -1.42, 0.16)], [0.17, 0.155, 0.13], 8))
        claws.add(tube([(x + sp * 0.65, -1.38, 0.2), (x + sp * 0.8, -1.62, 0.17), (x + sp * 0.95, -1.82, 0.07), (x + sp, -1.9, 0.0)], [0.14, 0.11, 0.05, 0.0], 8))
    claws.add(tube([(1.35, 0.4, 0.28), (1.35, 0.68, 0.15), (1.35, 0.82, 0.0)], [0.13, 0.07, 0.0], 8))
    part('Toes_L', toes, 'armor', 'foot_L', mirror=True)
    part('Claws_L', claws, 'gold', 'foot_L', mirror=True)

    # ---------------- cloth ----------------
    def panel(nx, ny, top, bot, wtop, wbot, ycen, flare, sign, seed, notch):
        rng = random.Random(seed)
        g = Geo(); idx = []
        tear = [rng.uniform(0, notch) * (1.0 if i % 2 else 0.45) for i in range(nx + 1)]
        tear[0] *= 0.3; tear[-1] *= 0.3
        for j in range(ny + 1):
            t = j / ny
            row = []
            for i in range(nx + 1):
                s = i / nx
                b = bot + tear[i]
                z = b + (top - b) * t
                w = wbot + (wtop - wbot) * t
                x = (s - 0.5) * 2 * w
                y = ycen + sign * (0.06 * math.cos(math.pi * (s - 0.5)) + flare * (1 - t) ** 2 + 0.05 * math.sin(s * 9 + seed) * (1 - t))
                row.append(g.av((x if sign < 0 else -x, y, z)))
            idx.append(row)
        for j in range(ny):
            for i in range(nx):
                g.af((idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i]),
                     ((i / nx, j / ny), ((i + 1) / nx, j / ny), ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny)))
        return g
    def tab_w(top, mid, bot, b1, b2):
        def w(p):
            t = min(1, max(0, (p.z - bot) / (top - bot)))
            return [(b1, t), (b2, 1 - t)] if 0 < t < 1 else ([(b1, 1.0)] if t >= 1 else [(b2, 1.0)])
        return w
    def tab_w2(b1, b2):
        inner = tab_w(3.4, 0, 1.9, b1, b2)
        def w(p):
            if p.z >= 3.85: return [('hips', 1.0)]
            if p.z > 3.55:
                t = (p.z - 3.55) / 0.3; return [('hips', t), (b1, 1 - t)]
            return inner(p)
        return w
    part('TabardFront', panel(11, 14, 3.98, 1.2, 0.85, 1.0, -1.29, 0.25, -1, 3, 0.55), 'cloth', tab_w2('tabardF', 'tabardF2'), solid=0.035)
    part('TabardBack', panel(11, 14, 3.98, 0.9, 0.95, 1.1, 1.24, 0.3, 1, 7, 0.6), 'cloth', tab_w2('tabardB', 'tabardB2'), solid=0.035)
    clasp = Geo()
    for sg, yc, w in ((-1, -1.29, 0.85), (1, 1.24, 0.95)):
        pts = [(x, yc + sg * 0.06 * math.cos(math.pi * (x / (2 * w))) + sg * 0.03, 3.98) for x in [w * (k / 6.0 - 1) * 1.04 for k in range(13)]]
        clasp.add(tube(pts, [0.08] * len(pts), 8))
    part('TabardClasp', clasp, 'gold', 'hips')
    # side strips
    strips = Geo()
    for k, (x, y, w, bot) in enumerate([(1.5, -0.55, 0.22, 2.15), (1.55, 0.45, 0.26, 1.85)]):
        p = panel(2, 8, 3.8, bot, w, w * 0.8, 0.0, 0.0, -1, 20 + k, 0.35)
        p.xf(T(x, y, 0) @ R(0, 0, 90 + (k * 30 - 15)))
        strips.add(p)
    part('SideStrips_L', strips, 'cloth', 'hips', mirror=True, solid=0.03)
    # scarf drape (left shoulder, falling behind the arm)
    rng = random.Random(9)
    path = [Vector(q) for q in [(0.85, -0.85, 6.78), (1.5, -0.3, 6.9), (2.0, 0.45, 6.62), (2.3, 1.1, 5.8), (2.5, 1.4, 4.9), (2.75, 1.55, 4.0), (3.05, 1.7, 3.1)]]
    nx = 5; ny = len(path) - 1
    sc = Geo(); rows = []
    widths = [0.55, 0.7, 0.78, 0.78, 0.72, 0.66, 0.6]
    tear = [rng.uniform(0.0, 0.7) for _ in range(nx + 1)]
    for j, p in enumerate(path):
        tdir = (path[min(j + 1, ny)] - path[max(j - 1, 0)]).normalized()
        side = tdir.cross(Vector((0.3, -1, 0.2))).normalized()
        row = []
        for i in range(nx + 1):
            s = i / nx - 0.5
            q = p + side * s * 2 * widths[j]
            if j == ny:
                q = q - tdir * tear[i]
            q = q + Vector((0, 0.08 * math.sin(i * 2.1 + j), 0))
            row.append(sc.av(q))
        rows.append(row)
    for j in range(ny):
        for i in range(nx):
            sc.af((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]),
                  ((0.15 + 0.7 * i / nx, 1 - j / ny), (0.15 + 0.7 * (i + 1) / nx, 1 - j / ny), (0.15 + 0.7 * (i + 1) / nx, 1 - (j + 1) / ny), (0.15 + 0.7 * i / nx, 1 - (j + 1) / ny)))
    def scarf_w(p):
        t = min(1, max(0, (6.45 - p.z) / 1.8))
        return [('scarf_L', 1 - t), ('scarf2_L', t)] if 0 < t < 1 else ([('scarf_L', 1.0)] if t <= 0 else [('scarf2_L', 1.0)])
    part('Scarf_L', sc, 'cloth', scarf_w, mirror=True, solid=0.03)

    # ---------------- wings (left; mirrored) ----------------
    phi = rad(WING_YAW)
    out = Vector((math.cos(phi), math.sin(phi), 0)); up = Vector((0, 0, 1))
    front = Vector((math.sin(phi), -math.cos(phi), 0))
    # big ornate ring hub (gear rim, engraved bands, sun rays, domed boss) facing forward at each shoulder
    RM = T(*(RW + front * 0.28)) @ zframe(front, out)
    def gear_hub(Ro, teeth):
        g = torus(Ro, 0.12 * Ro / 1.3 + 0.02, 44, 8)
        g.add(torus(Ro * 0.83, 0.065, 40, 6, z=0.05))
        g.add(torus(Ro * 0.52, 0.08 * Ro / 1.3 + 0.015, 32, 6, z=0.09))
        for k in range(teeth):
            a = rad(360.0 * k / teeth); d = Vector((math.cos(a), math.sin(a), 0))
            g.add(spike(0.24 * Ro / 1.3 + (0.1 if k % 2 == 0 else 0.0), 0.16 * Ro / 1.3, 0.06, 2).xf(T(*(d * (Ro + 0.08))) @ frame(d, (0, 0, 1))))
        for k in range(12):
            a = rad(15 + 30 * k); d = Vector((math.cos(a), math.sin(a), 0))
            L = (0.3 if k % 2 else 0.22) * Ro / 1.3 * 1.3
            g.add(spike(L, 0.1 * Ro / 1.3 + 0.02, 0.05, 2).xf(T(*(d * Ro * 0.55)) @ frame(d, (0, 0, 1)) @ T(0, 0, 0.06)))
        g.add(lathe([(0.0, 0.0), (0.36 * Ro / 1.3 + 0.04, 0.0), (0.33 * Ro / 1.3, 0.12), (0.18 * Ro / 1.3, 0.22), (0.0, 0.26)], 16).xf(T(0, 0, 0.08)))
        return g
    part('WingMech_L', gear_hub(1.3, 24).xf(RM), 'gold', 'wing_L', mirror=True)
    part('WingHub_L', cyl(1.2, -0.16, 0.04, 28).xf(RM), 'armor', 'wing_L', mirror=True)
    # inner ring near the neck linking the hub to the back
    RM2 = T(1.75, 0.72, 6.55) @ zframe(front, out)
    m2 = torus(0.46, 0.06, 28, 6).add(torus(0.3, 0.045, 24, 6))
    for k in range(10):
        a = rad(36 * k); d = Vector((math.cos(a), math.sin(a), 0))
        m2.add(spike(0.13, 0.08, 0.04, 2).xf(T(*(d * 0.5)) @ frame(d, (0, 0, 1))))
    part('WingMech2_L', m2.xf(RM2), 'gold', 'chest', mirror=True)

    # ---- structured wing: gold arm from the shoulder ring, tiered leaf-blade feathers along it ----
    PHI_T = [(0.0, -80), (0.15, -68), (0.35, -50), (0.55, -32), (0.72, -15), (0.86, 0), (1.0, 12)]
    LEN_T = [(0.0, 4.6), (0.2, 5.6), (0.45, 6.6), (0.7, 6.8), (0.85, 6.0), (1.0, 4.8)]
    def wdir(deg):
        a = rad(deg); return (out * math.cos(a) + up * math.sin(a)).normalized(), (-out * math.sin(a) + up * math.cos(a)).normalized()
    def fan_of_s(sv):
        return 'fan%d_L' % min(range(4), key=lambda i: abs(FAN_S[i] - sv))
    def fan_blend(sv):
        c = [(FAN_S[3], 'fan3_L'), (FAN_S[2], 'fan2_L'), (FAN_S[1], 'fan1_L'), (FAN_S[0], 'fan0_L')]
        if sv <= c[0][0]: return [(c[0][1], 1.0)]
        if sv >= c[-1][0]: return [(c[-1][1], 1.0)]
        for (s0, b0), (s1, b1) in zip(c, c[1:]):
            if sv <= s1:
                t = (sv - s0) / (s1 - s0); return [(b0, 1 - t), (b1, t)]
    def leaf(t, base=0.28):
        rise = base + (1 - base) * min(1.0, t / 0.25) ** 0.5
        return rise * max(0.0, 1 - t ** 2.6) ** 0.62
    rngw = random.Random(77)
    ARM_SAMPLES = [arm3d(i / 80.0, -0.2) for i in range(81)]
    def s_of(p):
        return min(range(81), key=lambda i: (ARM_SAMPLES[i] - p).length_squared) / 80.0
    # arm tube (in front of the feather roots), joint rings, wrist curl, hand finial
    apath = [arm3d(i / 24.0, -0.2) for i in range(25)]
    apath.insert(0, RW + (W_OUT * 0.25 + W_UP * 0.3) * WS + W_FRONT * -0.2)
    arad = [0.3] + [0.29 - 0.16 * (i / 24.0) for i in range(25)] + [0.0]
    apath.append(arm3d(1.0, -0.2) + (W_OUT * 0.45 - W_UP * 0.08) * WS)
    armg = tube(apath, arad, 10, p=1.25, sx=1.0, sy=0.75, up=tuple(front))
    for sj in (0.3, 0.62, 0.86):
        pj = arm3d(sj, -0.2); tj = (arm3d(sj + 0.01, -0.2) - arm3d(sj - 0.01, -0.2)).normalized()
        rj = 0.29 - 0.16 * sj + 0.06
        armg.add(torus(rj, 0.045, 16, 6).xf(T(*pj) @ zframe(tj, front)))
    armg.add(gear_hub(0.62, 14).xf(T(*arm3d(0.33, -0.36)) @ zframe(front, out)))
    part('WingArm_L', armg, 'gold', lambda co: fan_blend(s_of(co)), mirror=True)
    feathers = {}
    def add_feather(sv, deg, L, hw, back, k, nseg=10, tw=0.0, bend=0.05, roll=0.0):
        d, perp = wdir(deg)
        if roll:
            q = Quaternion(d, rad(roll)); perp = q @ perp
        g = blade(L, hw, 0.035 + 0.004 * L, nseg=nseg, wfn=leaf, bend=bend, cup=-0.03, asym=0.08, twist=tw)
        M = Matrix((perp, d, perp.cross(d))).transposed().to_4x4()
        base = arm3d(sv) + d * 0.12 + front * (-back) + front * (0.01 * k)
        g.xf(T(*base) @ M)
        feathers.setdefault(fan_of_s(sv), Geo()).add(g)
    tiers = [  # n, s0, s1, length scale, angle offset, back offset, hw ratio (half-width / length)
        (18, 0.0, 1.0, 1.0, 0.0, 0.2, 1 / 8.6),
        (15, 0.04, 0.97, 0.58, 7.0, 0.04, 1 / 8.0),
        (12, 0.05, 0.92, 0.32, 13.0, -0.1, 1 / 7.5),
    ]
    for ti, (n, s0, s1, ls, da, back, ratio) in enumerate(tiers):
        for k in range(n):
            sv = s0 + (s1 - s0) * k / (n - 1)
            L = max(1.0 if ti == 2 else 1.6, _interp(LEN_T, sv) * ls) * WS * rngw.uniform(0.95, 1.04)
            add_feather(sv, _interp(PHI_T, sv) + da + rngw.uniform(-1.5, 1.5), L, L * ratio, back, k,
                        nseg=10 if ti < 2 else 7, tw=rngw.uniform(-6, 6), roll=(-9, 2, 10)[ti] + rngw.uniform(-5, 5))
    for k, (sv, deg, L) in enumerate([(0.42, 58, 1.7), (0.55, 50, 2.1), (0.68, 42, 2.3), (0.8, 34, 2.0), (0.92, 26, 1.6)]):  # upper coverts on the arm
        add_feather(sv, deg, L * WS, L * WS / 9.0, -0.12, k, nseg=6, bend=-0.04)
    for b, g in feathers.items():
        part('Feathers_%s' % b, g, 'feather', b, mirror=True)
    # soft cream down clustered at the blade roots
    sph = lathe([(0, -1), (0.62, -0.78), (0.97, -0.25), (0.97, 0.25), (0.62, 0.78), (0, 1)], 8)
    down = {}
    def puff_cluster(center, dvec, n, rmin, rmax, fan):
        cg = Geo()
        for m in range(n):
            r = rngw.uniform(rmin, rmax)
            off = dvec * rngw.uniform(-0.15, 0.35) + W_OUT * rngw.uniform(-0.2, 0.2) * WS + front * rngw.uniform(-0.04, 0.06)
            e = sph.copy().xf(T(*(center + off)) @ zframe(dvec, front) @ S(r, r * 0.8, r * 1.7))
            cg.add(e)
        down.setdefault(fan, Geo()).add(cg)
    for k in range(18):
        sv = 0.03 + 0.92 * k / 17
        d, _ = wdir(_interp(PHI_T, sv) + 8)
        rr = (0.45 if k % 2 else 0.85) * WS
        puff_cluster(arm3d(sv) + d * rr + front * 0.02, d, 5, 0.12, 0.22, fan_of_s(sv))
    for k in range(4):  # fluff gathering at the shoulder ring
        d, _ = wdir(-75 + 30 * k)
        puff_cluster(RW + d * 1.35 + front * 0.12, d, 4, 0.12, 0.2, 'wing_L')
    for b, g in down.items():
        part('Down_%s' % b, g, 'down', b, mirror=True)


# ---------------------------------------------------------------------------------------------
# Blender objects
# ---------------------------------------------------------------------------------------------
def box_uv(me, scale):
    uvl = me.uv_layers.active.data
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 0: uv = (co.y, co.z)
            elif ax == 1: uv = (co.x, co.z)
            else: uv = (co.x, co.y)
            uvl[li].uv = (uv[0] * scale, uv[1] * scale)


def make_object(name, g, mat, weights, coll, arm, solid=0.0, uvs=0.55):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in g.v], [], [list(f) for f in g.f])
    me.validate(clean_customdata=False)
    me.update()
    me.uv_layers.new(name='UVMap')
    if all(u is None for u in g.uv):
        box_uv(me, uvs)
    else:
        uvl = me.uv_layers.active.data
        need_box = False
        for poly, u in zip(me.polygons, g.uv):
            if u is None:
                need_box = True; continue
            for k, li in enumerate(poly.loop_indices):
                uvl[li].uv = u[k]
        if need_box:
            # fill faces without uvs with box projection
            for poly, u in zip(me.polygons, g.uv):
                if u is None:
                    for li in poly.loop_indices:
                        co = me.vertices[me.loops[li].vertex_index].co
                        uvl[li].uv = (co.x * uvs, co.z * uvs)
    for p in me.polygons:
        p.use_smooth = True
    if mat != 'down':
        try:
            me.set_sharp_from_angle(angle=rad(38))
        except Exception:
            pass
    me.materials.append(MATS[mat])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if isinstance(weights, str):
        vg = ob.vertex_groups.new(name=weights)
        vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    else:
        groups = {}
        for v in me.vertices:
            for (b, w) in weights(v.co):
                if b not in groups:
                    groups[b] = ob.vertex_groups.new(name=b)
                groups[b].add([v.index], w, 'REPLACE')
    if solid > 0:
        m = ob.modifiers.new('Solidify', 'SOLIDIFY'); m.thickness = solid; m.offset = 0.0
    m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    ob.parent = arm
    return ob


def build_armature(coll):
    ad = bpy.data.armatures.new('BossRig')
    ad.display_type = 'STICK'
    arm = bpy.data.objects.new('BossRig', ad)
    coll.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for (n, h, par) in BONES:
        b = ad.edit_bones.new(n)
        b.head = Vector(h); b.tail = Vector(h) + Vector((0, 0, 0.35)); b.roll = 0.0
        if par:
            b.parent = eb[par]
        eb[n] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


# ---------------------------------------------------------------------------------------------
# Animation
# ---------------------------------------------------------------------------------------------
def q_world(r):
    return Euler((rad(r[0]), rad(r[1]), rad(r[2])), 'XYZ').to_quaternion()


def expand(pose, sym=True):
    out = dict(pose)
    if sym:
        for k, v in pose.items():
            if k.endswith('_L') and flipname(k) not in pose:
                if isinstance(v, dict):
                    nv = {}
                    if 'r' in v: nv['r'] = (v['r'][0], -v['r'][1], -v['r'][2])
                    if 't' in v: nv['t'] = (-v['t'][0], v['t'][1], v['t'][2])
                    out[flipname(k)] = nv
                else:
                    out[flipname(k)] = (v[0], -v[1], -v[2])
    return out


def apply_pose(arm, pose, frame, rest_q):
    for n in BONE_NAMES:
        pb = arm.pose.bones[n]
        v = pose.get(n, (0, 0, 0))
        r = v.get('r', (0, 0, 0)) if isinstance(v, dict) else v
        t = v.get('t', (0, 0, 0)) if isinstance(v, dict) else (0, 0, 0)
        rq = rest_q[n]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = rq.inverted() @ q_world(r) @ rq
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=n)
        if n in ('root', 'hips'):
            pb.location = rq.inverted() @ Vector(t)
            pb.keyframe_insert('location', frame=frame, group=n)


def lerp_pose(a, b, t):
    out = {}
    for k in set(a) | set(b):
        va, vb = a.get(k, (0, 0, 0)), b.get(k, (0, 0, 0))
        ra = va.get('r', (0, 0, 0)) if isinstance(va, dict) else va
        rb = vb.get('r', (0, 0, 0)) if isinstance(vb, dict) else vb
        ta = va.get('t', (0, 0, 0)) if isinstance(va, dict) else (0, 0, 0)
        tb = vb.get('t', (0, 0, 0)) if isinstance(vb, dict) else (0, 0, 0)
        out[k] = {'r': tuple(x + (y - x) * t for x, y in zip(ra, rb)), 't': tuple(x + (y - x) * t for x, y in zip(ta, tb))}
    return out


def clips():
    C = {}
    # ---------- Idle (4 s loop) ----------
    idle = []
    for f in range(0, 121, 6):
        ph = 2 * math.pi * f / 120.0
        s, c = math.sin(ph), math.cos(ph)
        p = {
            'root': {'t': (0, 0, 0.07 * s)},
            'hips': (0.6 * s, 0, 0),
            'spine': (0.8 * s, 0, 0),
            'chest': (-1.6 * s, 0, 0.8 * math.sin(ph + 1)),
            'neck': (0.6 * s, 0, 0),
            'head': (2.0 * c, 0, 2.5 * math.sin(ph * 2 + 0.5) * 0.5),
            'halo': (0, 90.0 * f / 120.0, 0),
            'upperarm_L': (2.5 * s, -2.0 - 1.2 * c, 0),
            'forearm_L': (-4 - 2.5 * s, 0, 0),
            'hand_L': (3 * c, 0, 0),
            'thigh_L': (-1.5 - 1.5 * s, -1.0, 0), 'shin_L': (3 + 3 * s, 0, 0), 'foot_L': (-1.5 - 1.5 * s, 0, 0),
            'wing_L': (0, -3.5 * s, 2.5 * c),
            'tabardF': (2 * math.sin(ph + 0.6), 0, 0), 'tabardF2': (3 * math.sin(ph + 1.2), 0, 0),
            'tabardB': (-2 * math.sin(ph + 0.4), 0, 0), 'tabardB2': (-3 * math.sin(ph + 1.0), 0, 0),
            'scarf_L': (3 * math.sin(ph + 0.3), 0, 0), 'scarf2_L': (5 * math.sin(ph + 1.1), 2 * c, 0),
        }
        for i in range(4):
            p['fan%d_L' % i] = (0, 2.4 * math.sin(2 * ph - i * 1.1), 1.2 * math.sin(2 * ph - i * 0.9 + 0.5))
        idle.append((f, expand(p)))
    C['Idle'] = dict(keys=idle, loop=True)

    N = {}
    # ---------- Descend (2.5 s) — impact at frame 36 (1.2 s) ----------
    fall = {
        'root': {'t': (0, 0.3, 16), 'r': (10, 0, 0)}, 'chest': (-6, 0, 0), 'head': (-12, 0, 0),
        'upperarm_L': (-25, -38, 0), 'forearm_L': (-30, 0, 0),
        'thigh_L': (-25, -6, 0), 'shin_L': (40, 0, 0), 'foot_L': (-15, 0, 0),
        'wing_L': (0, -22, 6), 'fan0_L': (0, -12, 0), 'fan1_L': (0, -5, 0), 'fan2_L': (0, 5, 0), 'fan3_L': (0, 12, 0),
        'tabardF': (-50, 0, 0), 'tabardF2': (-25, 0, 0), 'tabardB': (50, 0, 0), 'tabardB2': (25, 0, 0),
        'scarf_L': (20, 0, -10), 'scarf2_L': (30, 0, 0),
    }
    def fallat(z, k=1.0):
        p = dict(fall); p['root'] = {'t': (0, 0.3 * k, z), 'r': (10 * k, 0, 0)}; return p
    land = {
        'root': {'t': (0, -0.15, -1.0)}, 'hips': (10, 0, 0), 'spine': (8, 0, 0), 'chest': (16, 0, 0), 'head': (-22, 0, 0),
        'upperarm_L': (-55, -22, 0), 'forearm_L': (-15, 0, 0), 'hand_L': (10, 0, 0),
        'thigh_L': (-60, -10, 0), 'shin_L': (100, 0, 0), 'foot_L': (-40, 0, 0),
        'wing_L': (0, 14, -12), 'fan0_L': (0, -14, 0), 'fan1_L': (0, -6, 0), 'fan2_L': (0, 6, 0), 'fan3_L': (0, 14, 0),
        'tabardF': (12, 0, 0), 'tabardF2': (8, 0, 0), 'tabardB': (-12, 0, 0), 'tabardB2': (-6, 0, 0),
        'scarf_L': (-10, 0, 0), 'scarf2_L': (-12, 0, 0),
    }
    rise = lerp_pose(expand(land), {}, 0.55)
    C['Descend'] = dict(keys=[(0, expand(fallat(16))), (14, expand(fallat(12.5))), (24, expand(fallat(6.5, 0.6))), (31, expand(fallat(1.6, 0.2))),
                              (36, expand(land)), (46, expand(lerp_pose(expand(land), {}, 0.15))), (60, rise), (75, N)])
    # ---------- Slam (1.6 s) — wind-up to 0.6 s, impact at frame 23 (0.767 s) ----------
    raise_ = {
        'root': {'t': (0, 0.15, 0.25)}, 'spine': (-6, 0, 0), 'chest': (-16, 0, 0), 'head': (-14, 0, 0),
        'upperarm_L': (-168, -14, 0), 'forearm_L': (-28, 0, 0), 'hand_L': (-10, 0, 0),
        'wing_L': (0, -18, 10), 'fan0_L': (0, -10, 0), 'fan1_L': (0, -6, 0), 'fan2_L': (0, -2, 0), 'fan3_L': (0, 4, 0),
        'thigh_L': (-4, -4, 0), 'shin_L': (6, 0, 0),
    }
    pre = dict(raise_); pre['upperarm_L'] = (-176, -10, 0); pre['chest'] = (-19, 0, 0)
    smash = {
        'root': {'t': (0, -0.35, -1.0)}, 'hips': (20, 0, 0), 'spine': (18, 0, 0), 'chest': (26, 0, 0), 'head': (-34, 0, 0),
        'upperarm_L': (-64, -8, 0), 'forearm_L': (-6, 0, 0), 'hand_L': (5, 0, 0),
        'thigh_L': (-60, -8, 0), 'shin_L': (100, 0, 0), 'foot_L': (-38, 0, 0),
        'wing_L': (-42, 8, -4), 'fan0_L': (0, -14, 0), 'fan1_L': (0, -5, 0), 'fan2_L': (0, 6, 0), 'fan3_L': (0, 14, 0),
        'tabardF': (-58, 0, 0), 'tabardF2': (30, 0, 0), 'tabardB': (12, 0, 0),
    }
    C['Slam'] = dict(keys=[(0, N), (8, expand(lerp_pose(expand(raise_), {}, 0.45))), (17, expand(raise_)), (20, expand(pre)),
                           (23, expand(smash)), (32, expand(lerp_pose(expand(smash), {}, 0.08))), (40, expand(lerp_pose(expand(smash), {}, 0.55))), (48, N)])
    # ---------- Sweep (1.4 s) — wind-up to 0.5 s, strike 0.55–0.8 s ----------
    wind = {
        'root': {'t': (0, 0.1, -0.2), 'r': (0, 0, -6)}, 'spine': (0, 0, -12), 'chest': (4, 0, -30), 'head': (0, 0, 18),
        'upperarm_R': (-10, 80, -45), 'forearm_R': (-20, 0, 0), 'hand_R': (0, 0, 0),
        'upperarm_L': (-30, -18, 0), 'forearm_L': (-35, 0, 0),
        'thigh_L': (-12, -10, 0), 'shin_L': (22, 0, 0), 'thigh_R': (-8, 10, 0), 'shin_R': (15, 0, 0),
        'wing_L': (0, -6, 14), 'wing_R': (0, 8, -18),
    }
    strike = {
        'root': {'t': (0, -0.25, -0.3), 'r': (0, 0, 8)}, 'spine': (4, 0, 14), 'chest': (8, 0, 34), 'head': (0, 0, -8),
        'upperarm_R': (-12, 86, 70), 'forearm_R': (-6, 0, 0), 'hand_R': (0, 0, 0),
        'upperarm_L': (-12, -30, 0), 'forearm_L': (-20, 0, 0),
        'thigh_L': (-14, -12, 0), 'shin_L': (24, 0, 0), 'thigh_R': (-10, 12, 0), 'shin_R': (18, 0, 0),
        'wing_L': (0, 4, 10), 'wing_R': (0, -6, -16),
    }
    follow = dict(strike); follow['chest'] = (10, 0, 48); follow['upperarm_R'] = (-5, 84, 105); follow['spine'] = (4, 0, 20)
    C['Sweep'] = dict(keys=[(0, N), (14, wind), (17, lerp_pose(wind, strike, 0.15)), (21, lerp_pose(wind, strike, 0.75)), (24, strike), (30, follow), (42, N)])
    # ---------- WingVolley (1.6 s) — throw at frame 21 (0.7 s) ----------
    draw = {
        'root': {'t': (0, 0.1, 0.15)}, 'chest': (-9, 0, 0), 'head': (-8, 0, 0),
        'upperarm_L': (-12, -34, 0), 'forearm_L': (-20, 0, 0),
        'wing_L': (0, -18, 32), 'fan0_L': (0, 8, 0), 'fan1_L': (0, 4, 0), 'fan2_L': (0, -3, 0), 'fan3_L': (0, -8, 0),
    }
    flare = {
        'root': {'t': (0, -0.15, -0.1)}, 'chest': (10, 0, 0), 'head': (-4, 0, 0),
        'upperarm_L': (-55, -22, 0), 'forearm_L': (-24, 0, 0),
        'wing_L': (0, -6, -30), 'fan0_L': (0, -16, 0), 'fan1_L': (0, -7, 0), 'fan2_L': (0, 7, 0), 'fan3_L': (0, 16, 0),
    }
    C['WingVolley'] = dict(keys=[(0, N), (16, expand(draw)), (19, expand(lerp_pose(expand(draw), expand(flare), 0.6))), (21, expand(flare)),
                                 (30, expand(lerp_pose(expand(flare), {}, 0.2))), (48, N)])
    # ---------- Nova (2.4 s) — gather to 1.1 s, release at frame 36 (1.2 s) ----------
    gather = {
        'root': {'t': (0, 0.0, -0.6)}, 'hips': (6, 0, 0), 'chest': (18, 0, 0), 'head': (18, 0, 0),
        'upperarm_L': (-78, 0, -38), 'forearm_L': (-50, 0, 0),
        'thigh_L': (-34, -6, 0), 'shin_L': (60, 0, 0), 'foot_L': (-26, 0, 0),
        'wing_L': (0, 14, -38), 'fan0_L': (0, 10, 0), 'fan1_L': (0, 4, 0), 'fan2_L': (0, -4, 0), 'fan3_L': (0, -10, 0),
        'tabardF': (6, 0, 0),
    }
    release = {
        'root': {'t': (0, 0.1, 0.35)}, 'chest': (-22, 0, 0), 'head': (-28, 0, 0), 'spine': (-6, 0, 0),
        'upperarm_L': (-18, -96, 0), 'forearm_L': (-10, 0, 0), 'hand_L': (0, -10, 0),
        'thigh_L': (2, -8, 0), 'shin_L': (0, 0, 0),
        'wing_L': (0, -26, 14), 'fan0_L': (0, -16, 0), 'fan1_L': (0, -7, 0), 'fan2_L': (0, 8, 0), 'fan3_L': (0, 18, 0),
        'tabardF': (-22, 0, 0), 'tabardF2': (-14, 0, 0), 'tabardB': (22, 0, 0), 'tabardB2': (14, 0, 0), 'scarf2_L': (25, 0, 10),
    }
    C['Nova'] = dict(keys=[(0, N), (12, expand(lerp_pose(expand(gather), {}, 0.4))), (30, expand(gather)), (33, expand(lerp_pose(expand(gather), {}, -0.05))),
                           (36, expand(release)), (46, expand(release)), (58, expand(lerp_pose(expand(release), {}, 0.55))), (72, N)])
    # ---------- Stagger (1.0 s) ----------
    reel = {
        'root': {'t': (0, 0.4, -0.25), 'r': (-4, 0, 6)}, 'chest': (-20, 4, 10), 'head': (-26, 0, -12), 'spine': (-6, 0, 0),
        'upperarm_L': (12, -42, 0), 'forearm_L': (-25, 0, 0), 'upperarm_R': (6, 30, 0), 'forearm_R': (-30, 0, 0),
        'thigh_L': (-18, -6, 0), 'shin_L': (30, 0, 0), 'thigh_R': (-6, 6, 0), 'shin_R': (12, 0, 0),
        'wing_L': (0, 12, 14), 'wing_R': (0, -8, -10), 'fan0_L': (0, 6, 0), 'fan3_L': (0, -6, 0),
        'fan0_R': (0, -6, 0), 'fan3_R': (0, 6, 0),
    }
    C['Stagger'] = dict(keys=[(0, N), (5, reel), (14, lerp_pose(reel, {}, 0.4)), (30, N)])
    # ---------- Death (3.0 s) — knees hit at frame 26 ----------
    d1 = dict(reel)
    kneel = {
        'root': {'t': (0, 0.1, -1.8)}, 'hips': (-4, 0, 0), 'chest': (-12, 0, 0), 'head': (-24, 0, 0),
        'upperarm_L': (-20, -40, 0), 'forearm_L': (-20, 0, 0),
        'thigh_L': (-12, -6, 0), 'shin_L': (94, 0, 0), 'foot_L': (30, 0, 0),
        'wing_L': (0, 12, 22), 'fan0_L': (0, 8, 0), 'fan1_L': (0, 4, 0), 'fan2_L': (0, -2, 0), 'fan3_L': (0, -6, 0),
        'halo': (8, 0, 0),
    }
    slump = {
        'root': {'t': (0, 0.0, -2.0)}, 'hips': (12, 0, 0), 'spine': (16, 0, 0), 'chest': (34, 0, 0), 'neck': (10, 0, 0), 'head': (30, 0, 0),
        'upperarm_L': (-28, -10, 0), 'forearm_L': (-10, 0, 0), 'hand_L': (20, 0, 0),
        'thigh_L': (-18, -6, 0), 'shin_L': (100, 0, 0), 'foot_L': (34, 0, 0),
        'wing_L': (0, 42, 48), 'fan0_L': (0, 26, 0), 'fan1_L': (0, 16, 0), 'fan2_L': (0, 6, 0), 'fan3_L': (0, -4, 0),
        'halo': (30, 0, 0), 'tabardF': (-10, 0, 0),
    }
    slump2 = dict(slump); slump2['wing_L'] = (0, 55, 62); slump2['fan0_L'] = (0, 34, 0); slump2['chest'] = (40, 0, 0); slump2['head'] = (36, 0, 0)
    C['Death'] = dict(keys=[(0, N), (8, d1), (26, expand(kneel)), (32, expand(lerp_pose(expand(kneel), expand(slump), 0.2))),
                            (55, expand(slump)), (90, expand(slump2))])
    return C


def build_actions(arm):
    rest_q = {n: arm.data.bones[n].matrix_local.to_quaternion() for n in BONE_NAMES}
    bpy.context.view_layer.objects.active = arm
    arm.animation_data_create()
    made = []
    for name, spec in clips().items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        for (f, pose) in spec['keys']:
            apply_pose(arm, pose, f + 1, rest_q)
        fcs = act.fcurves if hasattr(act, 'fcurves') and len(act.fcurves) else None
        if fcs is None:
            try:
                fcs = act.layers[0].strips[0].channelbag(act.slots[0]).fcurves
            except Exception:
                fcs = []
        for fc in fcs:
            if name == 'Idle' and 'halo' in fc.data_path:
                for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
            if spec.get('loop'):
                fc.modifiers.new('CYCLES')
        trk = arm.animation_data.nla_tracks.new()
        trk.name = name
        st = trk.strips.new(name, 1, act)
        trk.mute = True
        arm.animation_data.action = None
        made.append(act)
    # rest pose
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = Quaternion(); pb.location = Vector()
    return made


# ---------------------------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------------------------
TEXS = build_textures()
MATS = {
    'armor': make_mat('M_Armor', TEXS['armor_albedo'], orm=TEXS['armor_orm'], nrm=TEXS['armor_normal'], nstr=0.8),
    'gold': make_mat('M_Gold', TEXS['gold_albedo'], orm=TEXS['gold_orm'], nrm=TEXS['gold_normal'], nstr=1.0),
    'feather': make_mat('M_Feather', TEXS['feather_albedo'], orm=TEXS['feather_orm'], nrm=TEXS['feather_normal'], nstr=1.0),
    'cloth': make_mat('M_Cloth', TEXS['cloth_albedo'], orm=TEXS['cloth_orm'], nrm=TEXS['cloth_normal'], nstr=0.9, double=True),
    'glow': make_mat('M_Glow', TEXS['glow'], rough=0.45, metal=0.0, emis=TEXS['glow'], estr=3.5),
    'down': make_mat('M_Down', col=(0.93, 0.89, 0.8), rough=0.95, metal=0.0, double=True),
}

col_rig = bpy.data.collections.new('Boss_Rig'); scene.collection.children.link(col_rig)
col_parts = bpy.data.collections.new('Boss_Parts'); scene.collection.children.link(col_parts)
col_exp = bpy.data.collections.new('Boss_Export'); scene.collection.children.link(col_exp)
arm = build_armature(col_rig)
build_parts()

objs = []
for p in PARTS:
    objs.append(make_object(p['name'], p['geo'], p['mat'], p['w'], col_parts, arm, p['solid'], p['uvs']))
    if p['mirror']:
        w = p['w']
        wm = flipname(w) if isinstance(w, str) else (lambda co, w=w: [(flipname(b), x) for (b, x) in w(Vector((-co.x, co.y, co.z)))])
        nm = flipname(p['name']) if p['name'].endswith('_L') else p['name'].replace('_L', '_R') if '_L' in p['name'] else p['name'] + '_R'
        objs.append(make_object(nm, p['geo'].mirrored(), p['mat'], wm, col_parts, arm, p['solid'], p['uvs']))

build_actions(arm)

# --- joined export mesh (non-armature modifiers applied) ---
dg = bpy.context.evaluated_depsgraph_get()
dups = []
for ob in objs:
    for m in ob.modifiers:
        if m.type == 'ARMATURE': m.show_viewport = False
dg.update()
for ob in objs:
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    d = bpy.data.objects.new(ob.name + '_x', me)
    for vg in ob.vertex_groups:
        d.vertex_groups.new(name=vg.name)
    col_exp.objects.link(d)
    dups.append(d)
for ob in objs:
    for m in ob.modifiers:
        if m.type == 'ARMATURE': m.show_viewport = True
for o in bpy.context.view_layer.objects:
    o.select_set(False)
for d in dups:
    d.select_set(True)
bpy.context.view_layer.objects.active = dups[0]
with bpy.context.temp_override(active_object=dups[0], object=dups[0], selected_objects=dups, selected_editable_objects=dups):
    bpy.ops.object.join()
boss = dups[0]
boss.name = 'Guardian'; boss.data.name = 'Guardian'
boss.parent = arm
mod = boss.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
col_parts.hide_render = True
bpy.context.view_layer.layer_collection.children['Boss_Parts'].hide_viewport = True

# --- stats ---
tris = sum(len(p.vertices) - 2 for p in boss.data.polygons)
print('[boss] parts=%d verts=%d tris=%d materials=%d bones=%d' % (len(objs), len(boss.data.vertices), tris, len(boss.data.materials), len(BONES)))

scene.frame_start = 1; scene.frame_end = 121
bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH, relative_remap=True)
bpy.ops.file.make_paths_relative()
bpy.ops.wm.save_mainfile()

# --- export ---
for o in bpy.context.view_layer.objects:
    o.select_set(False)
arm.select_set(True); boss.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(
    filepath=GLB_PATH, export_format='GLB', use_selection=True,
    export_animations=True, export_animation_mode='ACTIONS', export_skins=True,
    export_force_sampling=True, export_optimize_animation_size=True,
    export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False,
    export_materials='EXPORT', export_image_format='AUTO', export_cameras=False, export_lights=False,
    export_apply=False, export_def_bones=False, export_frame_step=1,
)
print('[boss] exported', GLB_PATH, os.path.getsize(GLB_PATH))
