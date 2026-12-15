# 일식의 수호자 (Guardian of the Eclipse) — procedural boss build, stage 1 of 2.
#
#   blender -b --factory-startup -P blender/build_boss.py            # model + UVs + high-poly + rig + actions -> boss.blend
#   blender -b blender/boss.blend -P blender/bake_boss.py            # stage 2: bake high->low, compose PBR maps, export glb
#
# This file is also imported as a library by bake_boss.py (nothing runs on import; main() runs only when executed).
#
# Asset layout (see blender/README.md):
#   Boss_Parts     low-poly game mesh, one object per part (L side + centre parts + mirrored R twins), skinned to BossRig.
#                  UV 'UVMap' = unique atlas per material (R twins share the L island), UV 'Design' = parametric design UV.
#                  Face attrs: 'fw' atlas texel weight, 'bk' 1 = baked (0 = shares texels with a baked twin).
#   Boss_HighPoly  high-poly source (HP_<part>): low-poly copy + Bevel -> Subdivision -> Displace(height map via UVMap),
#                  plus HP-only detail (rivets). Never exported. Live modifiers, so it stays editable.
#   Boss_Rig       BossRig armature + 8 actions on muted NLA tracks.
#
# Conventions: Blender Z-up, the boss faces -Y (glTF +Z). Character's left = +X.
# All bones point +Z with roll 0, so pose rotations are authored as world-axis eulers:
#   rx>0: up-pointing parts tilt forward / down-pointing parts swing back
#   ry>0 (about the front axis): up-pointing parts tilt toward +X; left-wing feathers rotate down
#   rz>0 (about vertical): the front turns toward +X; the left wing sweeps back
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TEX_DIR = os.path.join(HERE, 'textures')
BLEND_PATH = os.path.join(HERE, 'boss.blend')
GLB_PATH = os.path.join(ROOT, 'public', 'assets', 'boss.glb')
FPS = 30
BAKED = ('armor', 'gold', 'feather', 'cloth')          # materials with baked atlases
ATLAS = {'armor': 2048, 'gold': 2048, 'feather': 2048, 'cloth': 2048}
MAT_NAMES = {'armor': 'M_Armor', 'gold': 'M_Gold', 'feather': 'M_Feather', 'cloth': 'M_Cloth', 'glow': 'M_Glow'}
DISP_RANGE = 0.04          # height maps: 0.5 = surface, 0/1 = -/+2 cm (Displace strength)
PAD = 8                    # atlas island margin in texels
rad = math.radians


def tex_path(mat, kind):
    ext = 'png' if kind == 'height' else 'webp'
    return os.path.join(TEX_DIR, 'boss_%s_%s.%s' % (mat, kind, ext))


# ---------------------------------------------------------------------------------------------
# Procedural 2D helpers (numpy). Arrays are (rows = v from bottom, cols = u), sRGB for colour maps.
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


def C(*c):
    return np.array(c, np.float32)


def smooth01(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def write_img(path, arr, noncolor=False, quality=90):
    """Write (H, W[, C]) float array in 0..1 (rows bottom-up) as WEBP/PNG and return the reloaded bpy image."""
    arr = np.asarray(arr, np.float32)
    h, w = arr.shape[:2]
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, -1)
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), np.float32)], -1)
    name = os.path.basename(path)
    old = bpy.data.images.get(name)
    tmp = bpy.data.images.new(name + '.tmp', w, h, alpha=False)
    tmp.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
    tmp.pixels.foreach_set(np.clip(arr, 0, 1).ravel())
    tmp.filepath_raw = path
    tmp.file_format = 'WEBP' if path.endswith('.webp') else 'PNG'
    try:
        tmp.save(quality=quality)
    except TypeError:
        tmp.save()
    bpy.data.images.remove(tmp)
    if old is not None:
        old.filepath = path
        old.reload()
        img = old
    else:
        img = bpy.data.images.load(path)
        img.name = name
    img.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
    return img


def load_img(path, noncolor=False, placeholder=(0.5, 0.5, 1.0), size=64):
    name = os.path.basename(path)
    img = bpy.data.images.get(name)
    if img is None:
        if not os.path.exists(path):
            write_img(path, np.ones((size, size, 3), np.float32) * C(*placeholder), noncolor)
            img = bpy.data.images.get(name)
        else:
            img = bpy.data.images.load(path); img.name = name
    img.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
    return img


def gltf_output_group():
    """Node group the glTF exporter recognises for the occlusion input (ORM red channel)."""
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.interface.new_socket('Thickness', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def make_mat(key, double=False, estr=0.0):
    """PBR material: baseColor (sRGB), ORM (R occlusion, G roughness, B metallic) and tangent-space normal,
    all on UVMap. Glow also feeds its palette into emission."""
    m = bpy.data.materials.new(MAT_NAMES[key])
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    def tex(img, x, y, nearest=False):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; n.location = (x, y)
        if nearest: n.interpolation = 'Closest'
        return n
    glow = key == 'glow'
    base = load_img(os.path.join(TEX_DIR, 'boss_glow.png') if glow else tex_path(key, 'basecolor'), False, (0.5, 0.5, 0.5))
    orm = load_img(tex_path(key, 'orm'), True, (1.0, 0.5, 0.0))
    nrm = load_img(tex_path(key, 'normal'), True, (0.5, 0.5, 1.0))
    tb = tex(base, -700, 300, glow); tb.name = 'BaseColor'
    nt.links.new(tb.outputs['Color'], b.inputs['Base Color'])
    to = tex(orm, -900, 0); to.name = 'ORM'
    sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = (-600, 0)
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    go = nt.nodes.new('ShaderNodeGroup'); go.node_tree = gltf_output_group(); go.location = (-300, -150); go.name = 'glTF Material Output'
    nt.links.new(sep.outputs['Red'], go.inputs['Occlusion'])
    tn = tex(nrm, -900, -350); tn.name = 'Normal'
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.location = (-500, -350); nm.uv_map = 'UVMap'
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if glow:
        nt.links.new(tb.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = estr
    m.use_backface_culling = not double
    return m


def build_materials():
    write_glow_textures()
    return {
        'armor': make_mat('armor'), 'gold': make_mat('gold'), 'feather': make_mat('feather'),
        'cloth': make_mat('cloth', double=True), 'glow': make_mat('glow', estr=3.5),
    }


def write_glow_textures():
    # GLOW palette: 8 swatches (black void, eye, corona, red rim, ember gold, thin corona line, chest red rim, -)
    pal = np.zeros((64, 64, 3), np.float32)
    sw = [C(0, 0, 0), C(0.75, 0.7, 0.6), C(1.0, 0.8, 0.45), C(1.0, 0.10, 0.04), C(1.0, 0.78, 0.32),
          C(0.54, 0.45, 0.29), C(0.55, 0.06, 0.025), C(0, 0, 0)]   # 6 kept low so bloom can't flood the voids
    for i, c in enumerate(sw):
        pal[:, i * 8:(i + 1) * 8] = c
    write_img(os.path.join(TEX_DIR, 'boss_glow.png'), pal)
    write_img(tex_path('glow', 'orm'), np.ones((8, 8, 3), np.float32) * C(1.0, 0.45, 0.0), True)
    write_img(tex_path('glow', 'normal'), np.ones((8, 8, 3), np.float32) * C(0.5, 0.5, 1.0), True)


SW_BLACK, SW_EYE, SW_CORONA, SW_RED, SW_EMBER, SW_RIM, SW_RIMRED = 0, 1, 2, 3, 4, 5, 6
# feather atlas (2048^2) slots, normalised (x0, y0, x1, y1): every feather of a tier shares its slot;
# one representative per slot is baked in place (its neighbours give it real inter-feather AO).
FEATHER_SLOTS = {k: tuple(c / 2048.0 for c in v) for k, v in {
    't0': (8, 16, 1000, 2040), 't1': (1016, 16, 1660, 1296), 't2': (1016, 1320, 1352, 2040),
    'cv': (1368, 1320, 1660, 2040), 'down': (1680, 16, 2040, 560)}.items()}

# ---------------------------------------------------------------------------------------------
# Geometry kernel
# ---------------------------------------------------------------------------------------------
class Geo:
    """Face soup with per-face design UVs (uv), explicit atlas UVs (auv, None = unwrap later),
    texel-weight (fw: <1 shrinks the face's island in the atlas, e.g. hidden inner shells) and
    bake flag (bk: 0 = shares atlas space with a baked twin, excluded from the bake target)."""
    def __init__(self):
        self.v, self.f, self.uv, self.auv, self.fw, self.bk = [], [], [], [], [], []
        self.suv = []   # metric strip UVs of revolved / swept surfaces (None = smart-project); rescaled and packed like any island

    def av(self, co):
        self.v.append(Vector(co)); return len(self.v) - 1

    def af(self, idx, uvs=None, auv=None, suv=None):
        self.f.append(tuple(idx)); self.uv.append(uvs); self.auv.append(auv); self.fw.append(1.0); self.bk.append(1)
        self.suv.append(suv)

    def xf(self, M):
        M = M if M.__class__ is Matrix and len(M) == 4 else M.to_4x4()
        for i, p in enumerate(self.v):
            self.v[i] = M @ p
        return self

    def add(self, o):
        off = len(self.v)
        self.v += [p.copy() for p in o.v]
        self.f += [tuple(i + off for i in f) for f in o.f]
        self.uv += o.uv; self.auv += o.auv; self.fw += o.fw; self.bk += o.bk; self.suv += o.suv
        return self

    def copy(self):
        g = Geo(); g.add(self); return g

    def mirrored(self):
        g = Geo()
        g.v = [Vector((-p.x, p.y, p.z)) for p in self.v]
        g.f = [tuple(reversed(f)) for f in self.f]
        g.uv = [tuple(reversed(u)) if u else None for u in self.uv]
        g.auv = [tuple(reversed(u)) if u else None for u in self.auv]
        g.fw = list(self.fw); g.bk = list(self.bk)
        g.suv = [tuple(reversed(u)) if u else None for u in self.suv]
        return g

    def setuv(self, uv):
        self.uv = [tuple([uv] * len(f)) for f in self.f]
        return self

    def mark(self, fw=None, bk=None):
        if fw is not None: self.fw = [fw] * len(self.f)
        if bk is not None: self.bk = [bk] * len(self.f)
        return self


def spl(pts, k=2, closed=False):
    """Catmull-Rom resample of a 2D/3D polyline: k sub-segments per input segment."""
    P = [tuple(p) for p in pts]; n = len(P)
    if n < 3 or k <= 1:
        return P
    out = []
    segs = n if closed else n - 1
    for i in range(segs):
        p0 = P[(i - 1) % n] if closed else P[max(i - 1, 0)]
        p1, p2 = P[i], P[(i + 1) % n]
        p3 = P[(i + 2) % n] if closed else P[min(i + 2, n - 1)]
        for j in range(k):
            t = j / k
            out.append(tuple(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    if not closed:
        out.append(P[-1])
    return out


def se(c, p):
    return math.copysign(abs(c) ** p, c)


STRIP = 1.2   # max strip-island length (m): long rings are cut into chunks so they pack into the atlas


def strip_uv(ulen, vlen, nu, nv):
    """Metric strip UVs for an nu x nv quad grid with cumulative lengths ulen[0..nu], vlen[0..nv]:
    returns f(i, j, di, dj) -> uv of corner (i+di, j+dj) of quad (i, j). Each chunk restarts at u=0 / v=0
    so chunks are separate UV islands."""
    def chunks(L):
        n = len(L) - 1; nc = max(1, math.ceil((L[-1] - L[0]) / STRIP - 1e-6))
        st = [min(n, round(n * c / nc)) for c in range(nc + 1)]
        idx = []
        for c in range(nc):
            idx += [st[c]] * (st[c + 1] - st[c])
        return idx
    cu, cv = chunks(ulen), chunks(vlen)
    def f(i, j, di, dj):
        return (ulen[i + di] - ulen[cu[i]], vlen[j + dj] - vlen[cv[j]])
    return f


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
    sf = None
    if uvr is None and all(r > 1e-6 for r, _ in profile):   # ring-like revolution: unrolled strips, not flat annuli
        rref = sum(r for r, _ in profile) / nprof * 0.5 * (sx + sy)
        ul = [rref * (a1 - a0) * i / segs for i in range(segs + 1)]
        pl = list(profile) + ([profile[0]] if closed else [])
        vl = [0.0]
        for (r0, z0), (r1, z1) in zip(pl, pl[1:]):
            vl.append(vl[-1] + math.hypot(r1 - r0, z1 - z0))
        sf = strip_uv(ul, vl, segs, len(pl) - 1)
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
                     (uvf(i, ja), uvf(i + 1, ja), uvf(i + 1, jbv), uvf(i, jbv)) if uvr else None,
                     suv=(sf(i, ja, 0, 0), sf(i, ja, 1, 0), sf(i, ja, 1, 1), sf(i, ja, 0, 1)) if sf else None)
    if caps and full and not closed:
        if len(rings[0]) > 1:
            g.af(tuple(reversed(rings[0])), None)
        if len(rings[-1]) > 1:
            g.af(tuple(rings[-1]), None)
    if uvr:
        g.uv = [u if u is not None else tuple([(uvr[0], uvr[1])] * len(f)) for u, f in zip(g.uv, g.f)]
    return g


def torus(R, r, segs=32, rsegs=8, sx=1.0, sy=1.0, arc=None, z=0.0):
    if r < 0.07:   # thin trims: 6 smooth-shaded sides are enough, the baked normal rounds them
        rsegs = min(rsegs, 6)
    prof = [(R - r * math.cos(2 * math.pi * k / rsegs), z - r * math.sin(2 * math.pi * k / rsegs)) for k in range(rsegs)]   # strip seam on the inner side
    return lathe(prof, segs, sx=sx, sy=sy, arc=arc, closed=True)


def band(rin, rout, z0, z1, segs=32, p=1.0, sx=1.0, sy=1.0, arc=None):
    """Gold edge lip: a raised band with chamfered outer edges (reads as a thick bevelled rim, not a flat strip)."""
    c = min(0.4 * (rout - rin), 0.3 * (z1 - z0))
    return lathe([(rin, z0), (rout - c, z0), (rout, z0 + c), (rout, z1 - c), (rout - c, z1), (rin, z1)], segs, p=p, sx=sx, sy=sy, arc=arc, closed=True)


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
    live = [i for i in range(n) if radii[i] >= 1e-5]
    rm = sum(radii[i] for i in live) / max(1, len(live)) * 0.5 * (sx + sy)
    ul = [2 * math.pi * rm * k / sides for k in range(sides + 1)]
    vl = [0.0]
    for i in range(n - 1):
        vl.append(vl[-1] + (path[i + 1] - path[i]).length)
    sf = strip_uv(ul, vl, sides, n - 1)
    for j in range(n - 1):
        A, Bq = rings[j], rings[j + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            if len(A) == 1 and len(Bq) == 1: continue
            if len(A) == 1: g.af((A[0], Bq[k2], Bq[k]))
            elif len(Bq) == 1: g.af((A[k], A[k2], Bq[0]))
            else: g.af((A[k], A[k2], Bq[k2], Bq[k]), suv=(sf(k, j, 0, 0), sf(k, j, 1, 0), sf(k, j, 1, 1), sf(k, j, 0, 1)))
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
    # atlas UV unfolds the section: top face 0..0.5, bottom face 0.5..1 (seam on the -X edge)
    la = [k / 8.0 for k in range(8)] + [1.0]
    for j in range(nseg):
        A, B = rows[j], rows[j + 1]
        va, vb = j / nseg, (j + 1) / nseg
        for k in range(8):
            k2 = (k + 1) % 8
            if len(B) == 1:
                g.af((A[k], A[k2], B[0]), ((loopu[k], va), (loopu[k2], va), (0.5, vb)) if uv else None,
                     ((la[k], va), (la[k + 1], va), ((la[k] + la[k + 1]) / 2, vb)))
            else:
                g.af((A[k], A[k2], B[k2], B[k]), ((loopu[k], va), (loopu[k2], va), (loopu[k2], vb), (loopu[k], vb)) if uv else None,
                     ((la[k], va), (la[k + 1], va), (la[k + 1], vb), (la[k], vb)))
    if len(rows[0]) > 1:
        loop = [(-1, 0), (-0.5, 1), (0, 1), (0.5, 1), (1, 0), (0.5, -1), (0, -1), (-0.5, -1)]
        g.af(tuple(reversed(rows[0])), tuple((0.5, 0.0) for _ in rows[0]) if uv else None,
             tuple((0.46 + 0.04 * loop[k][0], -0.008 + 0.003 * loop[k][1]) for k in reversed(range(8))))
    return g


def spike(L, W, T, nseg=3):
    g = blade(L, W, T, nseg=1, wfn=lambda t: (1 - t), uv=False)   # linear taper: one segment is exact, nseg is ignored
    g.auv = [None] * len(g.f)   # trim spikes are unwrapped into the gold atlas, not laid out like feathers
    return g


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
PARTS = []  # dict(name, geo, mat, w (bone or fn), mirror, solid, uvs, sharp, hp, shellw)


def part(name, g, mat, w, mirror=False, solid=0.0, uvs=0.55, sharp=61.0, hp=None, shellw=1.0):
    """sharp: auto-smooth angle (deg) for hard edges; hp: extra high-poly-only Geo (rivets...);
    shellw: atlas texel weight of the Solidify back shell (inner faces of plates get less texture)."""
    PARTS.append(dict(name=name, geo=g, mat=mat, w=w, mirror=mirror, solid=solid, uvs=uvs, sharp=sharp, hp=hp, shellw=shellw))


def dome(s):
    return lathe([(0.0, -0.3 * s), (s, -0.3 * s), (0.92 * s, 0.25 * s), (0.62 * s, 0.6 * s), (0.0, 0.72 * s)], 12)


def rivets_at(pts, s=0.035, sink=0.006):
    """Small domed rivets (high-poly only) at [(point, outward normal)]."""
    g = Geo()
    for (p, n) in pts:
        n = Vector(n).normalized()
        g.add(dome(s).xf(T(*(Vector(p) - n * sink)) @ zframe(n, (0, 0, 1) if abs(n.z) < 0.9 else (1, 0, 0))))
    return g


def lathe_ring(M, r, z, n, p=1.0, sx=1.0, sy=1.0, arc=None, dz=0.0):
    """n points (with outward normals) on a lathe surface at profile point (r, z); dz tilts the normal."""
    out = []
    a0, a1 = (0.0, 2 * math.pi) if arc is None else (rad(arc[0]), rad(arc[1]))
    for i in range(n):
        a = a0 + (a1 - a0) * (i + (0.5 if arc is not None else 0.0)) / n
        x, y = sx * r * se(math.cos(a), p), sy * r * se(math.sin(a), p)
        q = M @ Vector((x, y, z))
        nn = (M.to_3x3() @ Vector((x / (sx * sx), y / (sy * sy), dz))).normalized()
        out.append((q, nn))
    return out


def tube_ring(path, radii, j, n, p=1.0, sx=1.0, sy=1.0, up=None, frac=1.0):
    """n points (with outward normals) on ring j of a tube() built with the same arguments."""
    g = tube(path, [rr * frac for rr in radii], n, p=p, sx=sx, sy=sy, up=up, caps=False)
    c = Vector(path[j])
    return [(g.v[j * n + k], (g.v[j * n + k] - c)) for k in range(n)]


def glow(g, sw):
    g.setuv(((sw + 0.5) / 8.0, 0.5)); g.glow = sw
    return g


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
    part('Pelvis', lathe(spl([(0.0, 2.95), (0.8, 2.98), (0.97, 3.15), (1.0, 3.5), (0.97, 3.85), (0.0, 3.9)], 2), 32, p=0.7, sx=1.34, sy=1.12), 'armor', 'hips')
    part('Belt', lathe([(1.0, 3.8), (1.07, 3.85), (1.07, 4.1), (1.0, 4.15)], 48, p=0.75, sx=1.34, sy=1.16, caps=False), 'armor', 'hips',
         hp=rivets_at(lathe_ring(Matrix(), 1.07, 3.975, 28, p=0.75, sx=1.34, sy=1.16), 0.035))
    belt_trim = Geo()
    for z in (3.86, 4.09):
        belt_trim.add(band(1.065, 1.1, z - 0.025, z + 0.025, 48, p=0.75, sx=1.34, sy=1.16))
    part('BeltTrim', belt_trim, 'gold', 'hips')
    buck = cyl(0.3, -0.05, 0.06, 32).add(torus(0.3, 0.04, 32, 8, z=0.06)).add(star(Matrix(), 12, 0.3, 0.2, 0.12, 0.1, 0.08, 0.04))
    part('Buckle', buck.xf(T(0, -1.27, 3.98) @ R(90)), 'gold', 'hips')
    # tassets (side hip plates), 2 layers
    tas = Geo(); tastrim = Geo()
    tasr = []
    for (z0, z1, rr, flare) in [(3.2, 3.92, 1.06, 0.08), (2.72, 3.42, 1.12, 0.1)]:
        tas.add(lathe(spl([(rr + flare, z0), (rr + flare * 0.5, (z0 + z1) / 2), (rr, z1)], 2), 18, p=0.75, sx=1.34, sy=1.16, arc=(-38, 38), caps=False))
        tas.add(lathe([(rr + flare - 0.04, z0), (rr - 0.04, z1)], 18, p=0.75, sx=1.34, sy=1.16, arc=(38, -38), caps=False).mark(fw=0.35))
        tastrim.add(band(rr + flare - 0.01, rr + flare + 0.03, z0, z0 + 0.06, 18, p=0.75, sx=1.34, sy=1.16, arc=(-38, 38)))
        tasr += lathe_ring(Matrix(), rr + flare * 0.78, z0 + 0.14, 7, p=0.75, sx=1.34, sy=1.16, arc=(-38, 38), dz=0.1)
    part('Tasset_L', tas, 'armor', 'hips', mirror=True, hp=rivets_at(tasr, 0.032))
    part('TassetTrim_L', tastrim, 'gold', 'hips', mirror=True)
    # abdomen bands
    ab = Geo(); abt = Geo()
    abr = []
    for (z0, z1, rr) in [(4.0, 4.38, 1.08), (4.28, 4.66, 1.14), (4.55, 4.95, 1.2)]:
        ab.add(lathe(spl([(rr * 0.92, z0), (rr, z0 + 0.07), (rr, z1 - 0.03), (rr * 0.94, z1)], 2), 40, p=0.75, sx=1.24, sy=1.14, caps=False).xf(T(0, -0.06, 0)))
        abt.add(lathe([(rr * 0.92 - 0.01, z0 - 0.02), (rr * 0.92 + 0.06, z0 - 0.01), (rr * 0.92 + 0.07, z0 + 0.05), (rr * 0.96 - 0.01, z0 + 0.07)], 40, p=0.75, sx=1.24, sy=1.14, closed=True).xf(T(0, -0.06, 0)))
        abr += lathe_ring(T(0, -0.06, 0), rr, z0 + 0.16, 24, p=0.75, sx=1.24, sy=1.14)
    part('Abdomen', ab, 'armor', 'spine', hp=rivets_at(abr, 0.03))
    part('AbdomenTrim', abt, 'gold', 'spine')
    # chest barrel + breastplate
    # deep barrel chest (forward-biased), layered breastplate and pectoral plates
    part('Chest', lathe(spl([(0.0, 4.7), (1.0, 4.74), (1.16, 5.0), (1.26, 5.4), (1.3, 5.8), (1.22, 6.18), (1.02, 6.45), (0.6, 6.6), (0.0, 6.63)], 2),
                        40, p=0.7, sx=1.42, sy=1.3).xf(T(0, -0.12, 0)), 'armor', 'chest')
    BP = T(0, -1.5, 5.4) @ R(90)
    part('Breastplate', lathe(spl([(1.0, -0.05), (1.06, 0.03), (0.98, 0.2), (0.76, 0.37), (0.42, 0.48), (0.0, 0.52)], 2), 40, p=0.9, sx=1.3, sy=1.02).xf(BP), 'armor', 'chest',
         hp=rivets_at(lathe_ring(BP, 0.99, 0.1, 22, p=0.9, sx=1.3, sy=1.02, dz=0.5), 0.04))
    pec = Geo(); pect = Geo()
    for sx_ in (1, -1):
        PM = T(0.78 * sx_, -1.62, 5.95) @ R(90) @ R(0, -16 * sx_, 0)
        pec.add(lathe([(0.0, -0.05), (0.66, -0.04), (0.71, 0.03), (0.6, 0.1), (0.3, 0.135), (0.0, 0.14)], 28, p=0.55, sx=1.15, sy=0.62).xf(PM))   # flat, squared plate
        pect.add(torus(0.69, 0.04, 40, 8, sx=1.15, sy=0.62, z=0.02).xf(PM))
    part('Pectorals', pec, 'armor', 'chest')
    part('PecTrim', pect, 'gold', 'chest')
    part('BreastTrim', torus(1.05, 0.06, 56, 8, sx=1.3, sy=1.02, z=0.04).xf(BP), 'gold', 'chest')
    keel = tube(spl([(0, -2.0, 5.95), (0, -1.88, 6.25), (0, -1.6, 6.45)], 3), [0.07, 0.068, 0.065, 0.06, 0.055, 0.05, 0.04], 10)
    part('BreastKeel', keel, 'gold', 'chest')
    PK = T(0, -1.62, 4.9) @ R(90)
    part('Plackart', lathe(spl([(1.12, -0.05), (1.14, 0.12), (1.02, 0.3)], 2), 32, p=0.9, sx=1.22, sy=0.6, arc=(200, 340), caps=False).xf(PK), 'armor', 'chest', solid=0.05, shellw=0.35)
    part('PlackartTrim', torus(1.15, 0.05, 40, 8, sx=1.22, sy=0.6, z=0.0, arc=(200, 340)).xf(PK), 'gold', 'chest')
    # backplate: three overlapping lames over the back of the barrel (upper lame outside the lower one),
    # real thickness (solidify), raised gold lip on each lower edge, rivets along the lips
    bk = Geo(); bkt = Geo(); bkr = []
    BA = (28, 152)   # +Y = the back
    for (z0, z1, r0, r1) in [(4.82, 5.42, 1.3, 1.36), (5.3, 5.92, 1.38, 1.4), (5.8, 6.38, 1.41, 1.3)]:
        zm = 0.5 * (z0 + z1)
        bk.add(lathe(spl([(r0 + 0.04, z0), (0.5 * (r0 + r1) + 0.05, zm), (r1, z1)], 2), 28, p=0.7, sx=1.42, sy=1.3, arc=BA, caps=False))
        bkt.add(lathe([(r0 + 0.01, z0 - 0.02), (r0 + 0.065, z0 - 0.02), (r0 + 0.085, z0 + 0.01), (r0 + 0.085, z0 + 0.05), (r0 + 0.06, z0 + 0.07), (r0 + 0.02, z0 + 0.07)],
                      28, p=0.7, sx=1.42, sy=1.3, arc=BA, closed=True))
        bkr += lathe_ring(T(0, -0.12, 0), r0 + 0.085, z0 + 0.025, 9, p=0.7, sx=1.42, sy=1.3, arc=(BA[0] + 8, BA[1] - 8))
    part('Backplate', bk.xf(T(0, -0.12, 0)), 'armor', 'chest', solid=0.05, shellw=0.35,
         hp=rivets_at(bkr, 0.03))
    part('BackplateTrim', bkt.xf(T(0, -0.12, 0)), 'gold', 'chest')
    # eclipse ensemble on chest
    E = T(0, -2.07, 5.2) @ R(90) @ S(0.92)
    part('ChestDisc', glow(cyl(0.5, -0.05, 0.05, 48).xf(E), SW_BLACK), 'glow', 'chest')
    part('ChestRim', glow(torus(0.52, 0.03, 48, 6, z=0.05).xf(E), SW_RIMRED), 'glow', 'chest')
    cg = torus(0.63, 0.075, 48, 8, z=0.0)
    cg.add(lathe([(0.66, -0.06), (0.86, -0.06), (0.86, 0.0), (0.66, 0.05)], 48, closed=True))
    cg.add(star(Matrix(), 8, 0.74, 0.46, 0.26, 0.3, 0.22, 0.1))
    cg.add(star(T(0, 0, -0.04), 8, 0.74, 0.22, 0.22, 0.15, 0.15, 0.06, rot0=112.5, alt=False))
    for k in range(8):
        a = rad(22.5 + 45 * k)
        cg.add(lathe([(0, 0), (0.06, 0.0), (0.05, 0.05), (0, 0.07)], 10).xf(T(math.cos(a) * 0.78, math.sin(a) * 0.78, 0.0)))
    part('ChestStar', cg.xf(E), 'gold', 'chest')
    # gorget + neck
    part('Neck', lathe([(0.0, 6.2), (0.6, 6.22), (0.56, 6.7), (0.5, 7.2), (0.0, 7.22)], 24).xf(T(0, -0.35, 0)), 'armor', 'neck')
    # scarf collar (cloth, bunched)
    col = torus(0.8, 0.3, 56, 10, sx=1.45, sy=1.3, z=6.6)
    def bunch(p):
        a = math.atan2(p.y, p.x)
        k = 1 + 0.07 * math.sin(7 * a) + 0.04 * math.sin(13 * a + 1.3)
        return Vector((p.x * k, p.y * k, p.z + 0.05 * math.sin(5 * a)))
    displace(col, bunch)
    col.uv = [tuple((0.3 + 0.4 * ((math.atan2(col.v[i].y, col.v[i].x) / (2 * math.pi)) % 1.0), 0.05 + 0.15 * (col.v[i].z - 6.3)) for i in f) for f in col.f]
    part('Collar', col.xf(T(0, -0.15, 0)), 'cloth', 'chest')

    # ---------------- helm ----------------
    helm = lathe(spl([(0.0, 6.28), (0.42, 6.3), (0.5, 6.5), (0.53, 6.78), (0.5, 7.02), (0.42, 7.2), (0.28, 7.33), (0.12, 7.4), (0.0, 7.41)], 2), 40, p=0.85, sx=1.0, sy=1.25).xf(T(0, -0.08, 0))
    HO = T(0, -0.5, 0.62) @ T(0, 0, 6.3) @ S(1.6) @ T(0, 0, -6.3)
    part('Helm', helm.xf(HO), 'armor', 'head')
    hg = Geo()
    # big hooked beak from the brow, curving forward and down in front of the face
    bpath = spl([(0, -0.55, 7.12), (0, -0.84, 7.0), (0, -1.06, 6.74), (0, -1.14, 6.46), (0, -1.06, 6.22), (0, -0.92, 6.1)], 2)
    hg.add(tube(bpath, [max(0.0, q[0]) for q in spl([(0.27,), (0.26,), (0.21,), (0.14,), (0.07,), (0.0,)], 2)], sides=16, p=1.4, sx=0.8, sy=1.3))
    # brow visor ridges framing the eyes
    for s in (1, -1):
        hg.add(tube(spl([(0.06 * s, -0.8, 6.98), (0.3 * s, -0.74, 6.95), (0.5 * s, -0.55, 6.98), (0.6 * s, -0.3, 7.05)], 2), [0.07, 0.068, 0.065, 0.058, 0.05, 0.04, 0.03], 10))
        hg.add(tube(spl([(0.12 * s, -0.78, 6.58), (0.34 * s, -0.7, 6.6), (0.52 * s, -0.48, 6.66)], 2), [0.05, 0.048, 0.045, 0.038, 0.03], 10))
    # tall swept crest fin
    hg.add(spike(0.72, 0.28, 0.08, 5).xf(T(0, -0.1, 7.3) @ frame((0, 0.85, 1.0), (1, 0, 0))))
    for s in (1, -1):
        hg.add(tube(spl([(0.04 * s, -0.66, 6.9), (0.25 * s, -0.62, 6.94), (0.47 * s, -0.46, 7.0)], 2), [0.045, 0.043, 0.04, 0.03, 0.02], 8))
        hg.add(tube(spl([(0.5 * s, -0.25, 6.5), (0.53 * s, -0.05, 6.62), (0.5 * s, 0.25, 6.66)], 2), [0.05, 0.05, 0.05, 0.045, 0.04], 8))
        hg.add(spike(0.95, 0.24, 0.05, 4).xf(T(0.46 * s, 0.05, 6.95) @ frame((0.4 * s, 0.75, 0.6), (s, 0, 0))))
    hg.add(tube(spl([(0, -0.6, 7.2), (0, -0.2, 7.4), (0, 0.3, 7.33), (0, 0.66, 7.0)], 2), [0.06, 0.065, 0.07, 0.066, 0.06, 0.045, 0.03], 10))
    hg.add(band(0.52, 0.56, 6.3, 6.38, 40, p=0.85, sy=1.25).xf(T(0, -0.08, 0)))
    part('HelmGold', hg.xf(HO), 'gold', 'head')
    eyes = Geo()
    for s in (1, -1):
        eyes.add(blade(0.36, 0.1, 0.03, 4, wfn=lambda t: 0.2 + 0.8 * math.sin(math.pi * min(t, 1.0)) ** 0.7 if t < 1 else 0.0, uv=False)
                 .xf(T(0.1 * s, -0.75, 6.8) @ frame((0.92 * s, -0.3, 0.22), (0, -1, 0))))
    part('Eyes', glow(eyes.xf(HO), SW_EYE), 'glow', 'head')

    # ---------------- halo ----------------
    H = T(0, 0.6, 9.95) @ R(90)
    # black-sun void: a shallow drum (dished black faces) inside a deep gold rim band, thin corona lines on both faces
    void = lathe([(0.0, -0.1), (0.6, -0.12), (1.0, -0.17), (1.036, -0.2), (1.036, 0.2), (1.0, 0.17), (0.6, 0.12), (0.0, 0.1)], 72)  # black inner wall hides the band's inside at grazing angles
    part('HaloDisc', glow(void.xf(H), SW_BLACK), 'glow', 'halo')
    part('HaloRim', glow(torus(0.985, 0.026, 72, 6, z=0.19).add(torus(0.985, 0.026, 72, 6, z=-0.19)).xf(H), SW_RIM), 'glow', 'halo')
    hs = torus(1.15, 0.045, 56, 8)
    # drum band in dark steel: a bright gold band right at the void's edge would bloom into it
    part('HaloBand', lathe(spl([(1.03, -0.22), (1.1, -0.24), (1.14, -0.12), (1.15, 0.0), (1.14, 0.12), (1.1, 0.24), (1.03, 0.22)], 2, closed=True), 80, closed=True).xf(H), 'armor', 'halo',
         hp=rivets_at([(H @ Vector((1.15 * math.cos(rad(11.25 + 22.5 * k)), 1.15 * math.sin(rad(11.25 + 22.5 * k)), zz)),
                        H.to_3x3() @ Vector((math.cos(rad(11.25 + 22.5 * k)), math.sin(rad(11.25 + 22.5 * k)), 0))) for k in range(16) for zz in (-0.1, 0.1)], 0.035))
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
    plr = []
    for li, prof in enumerate(PL):
        pl.add(lathe(spl(list(reversed(prof)), 2), 32, p=0.85, sy=1.1, caps=False).xf(PD))
        r0, z0 = prof[-1]
        pg.add(torus(r0 + 0.01, 0.05, 44, 6, sy=1.1, z=z0).xf(PD))
        if li > 0:
            ra, za = prof[-2]
            plr += lathe_ring(PD, (r0 * 0.7 + ra * 0.3), z0 * 0.7 + za * 0.3, 18, p=0.85, sy=1.1, dz=0.6)
    part('Pauldron_L', pl, 'armor', 'shoulder_L', mirror=True, solid=0.05, shellw=0.35, hp=rivets_at(plr, 0.034))
    md = cyl(0.3, 0, 0.06, 32).add(star(T(0, 0, 0.03), 8, 0.28, 0.24, 0.14, 0.1, 0.08, 0.03))
    dirm = Vector((math.sin(rad(50)), 0, math.cos(rad(50))))
    pg.add(md.xf(PD @ T(*(dirm * 0.97)) @ zframe(dirm, (0, 1, 0))))
    part('PauldronGold_L', pg, 'gold', 'shoulder_L', mirror=True)
    lam = Geo(); lamt = Geo(); lamr = []
    for i, z in enumerate([-0.12, -0.38, -0.62]):
        rr = 0.96 - 0.07 * i
        LM = T(2.5, 0.0, 5.92) @ R(0, 12, 0) @ S(1.25)
        lam.add(lathe(spl([(rr + 0.04, z - 0.22), (rr + 0.02, z - 0.05), (rr - 0.04, z + 0.06)], 2), 24, p=0.9, sy=1.05, arc=(-120, 120), caps=False).xf(LM))
        lam.add(lathe([(rr - 0.03, z - 0.22), (rr - 0.09, z + 0.06)], 24, p=0.9, sy=1.05, arc=(120, -120), caps=False).xf(LM).mark(fw=0.35))
        lamt.add(band(rr + 0.02, rr + 0.065, z - 0.23, z - 0.17, 24, p=0.9, sy=1.05, arc=(-120, 120)).xf(LM))
        lamr += lathe_ring(LM, rr + 0.03, z - 0.11, 9, p=0.9, sy=1.05, arc=(-120, 120), dz=0.2)
    part('Lames_L', lam, 'armor', 'shoulder_L', mirror=True, hp=rivets_at(lamr, 0.026))
    part('LamesTrim_L', lamt, 'gold', 'shoulder_L', mirror=True)
    part('UpperArm_L', tube(spl([(2.15, 0.05, 5.75), (2.24, 0.03, 5.4), (2.36, 0.0, 4.95), (2.45, -0.05, 4.6)], 2), [q[0] for q in spl([(0.52,), (0.6,), (0.58,), (0.52,)], 2)], 24, p=0.85), 'armor', 'upperarm_L', mirror=True)
    ua_g = Geo()
    ua_g.add(spike(0.3, 0.18, 0.06).xf(T(2.85, 0.0, 5.0) @ frame((1, 0, 0.1), (0, 0, 1))))
    part('UpperArmGold_L', ua_g, 'gold', 'upperarm_L', mirror=True)
    part('Elbow_L', lathe(spl([(0.0, -0.05), (0.4, 0.0), (0.38, 0.18), (0.2, 0.34), (0.0, 0.38)], 2), 24).xf(T(2.52, 0.05, 4.55) @ zframe((0.5, 0.75, 0.0), (0, 0, 1))), 'armor', 'forearm_L', mirror=True)
    part('ElbowSpike_L', spike(0.55, 0.22, 0.07).xf(T(2.62, 0.3, 4.6) @ frame((0.45, 0.85, -0.1), (0, 0, 1))), 'gold', 'forearm_L', mirror=True)
    fa_path = [(2.45, -0.05, 4.62), (2.5, -0.08, 4.3), (2.56, -0.1, 3.95), (2.6, -0.12, 3.62)]
    vb = Geo(); vg = Geo(); vbr = []
    def fa_at(t):
        a = Vector(fa_path[0]); b = Vector(fa_path[-1]); return a + (b - a) * t
    for (t0, t1, r0, r1) in [(0.0, 0.4, 0.52, 0.64), (0.33, 0.72, 0.6, 0.72), (0.65, 1.0, 0.68, 0.8)]:
        vpath = [fa_at(t0 + (t1 - t0) * k / 4) for k in range(5)]
        vrad = [r0 + (r1 - r0) * k / 4 + 0.01 * math.sin(math.pi * k / 4) for k in range(5)]
        vb.add(tube(vpath, vrad, 28, p=0.8))
        vg.add(tube([fa_at(t1 - 0.025), fa_at(t1 + 0.01)], [r1 + 0.04, r1 + 0.04], 28, p=0.8))
        vbr += tube_ring(vpath, vrad, 1, 10, p=0.8)
    part('Vambrace_L', vb, 'armor', 'forearm_L', mirror=True, hp=rivets_at(vbr, 0.03))
    sd = cyl(0.26, 0, 0.05, 28).add(star(T(0, 0, 0.025), 12, 0.25, 0.2, 0.12, 0.08, 0.06, 0.03))
    vg.add(sd.xf(T(3.3, -0.12, 4.05) @ zframe((1, -0.05, 0.08), (0, 0, 1))))
    part('VambraceGold_L', vg, 'gold', 'forearm_L', mirror=True)
    # fist
    fist = lathe(spl([(0.0, 2.8), (0.4, 2.82), (0.5, 2.98), (0.52, 3.3), (0.47, 3.56), (0.0, 3.6)], 2), 28, p=0.55, sx=0.95, sy=1.1).xf(T(2.62, -0.12, 0))
    for i, dx in enumerate([-0.3, -0.1, 0.1, 0.3]):
        x = 2.62 + dx
        fist.add(tube(spl([(x, -0.55, 3.38), (x, -0.73, 3.28), (x, -0.78, 3.08), (x, -0.7, 2.9), (x, -0.52, 2.86)], 2),
                      [q[0] for q in spl([(0.12,), (0.12,), (0.115,), (0.11,), (0.1,)], 2)], 10))
    fist.add(tube(spl([(2.2, -0.35, 3.35), (2.16, -0.62, 3.22), (2.24, -0.8, 3.12)], 2), [0.15, 0.142, 0.13, 0.115, 0.1], 10))
    part('Fist_L', fist, 'armor', 'hand_L', mirror=True)
    fg = Geo()
    for dx in [-0.3, -0.1, 0.1, 0.3]:
        fg.add(lathe([(0.0, 0.0), (0.12, 0.0), (0.11, 0.07), (0.0, 0.11)], 16).xf(T(2.62 + dx, -0.72, 3.33) @ R(70)))
    fg.add(tube([(2.62, -0.12, 3.58), (2.62, -0.12, 3.66)], [0.62, 0.62], 36, p=0.6, sx=0.95, sy=1.1))
    part('FistGold_L', fg, 'gold', 'hand_L', mirror=True)
    # broader stance: arm chain sits further out under the bigger pauldrons; gauntlets are heavier
    FS = T(2.62, -0.12, 3.25) @ S(1.3) @ T(-2.62, 0.12, -3.25)
    for pp in PARTS:
        if pp['name'] in ('Fist_L', 'FistGold_L'):
            pp['geo'].xf(FS)
        if pp['name'] in ('UpperArm_L', 'UpperArmGold_L', 'Elbow_L', 'ElbowSpike_L', 'Vambrace_L', 'VambraceGold_L', 'Fist_L', 'FistGold_L'):
            pp['geo'].xf(T(0.25, 0, 0))

    # ---------------- legs (left; mirrored) ----------------
    part('Thigh_L', tube(spl([(0.9, 0.05, 3.4), (1.0, 0.04, 3.0), (1.12, 0.02, 2.4), (1.2, 0.0, 1.95)], 2), [q[0] for q in spl([(0.68,), (0.8,), (0.74,), (0.6,)], 2)], 24, p=0.8), 'armor', 'thigh_L', mirror=True)   # rigid, as in r6 (pose parity)
    TH = T(1.05, 0.03, 2.75) @ zframe((0.2, -0.02, 1.0), (1, 0, 0))
    part('Cuisse_L', lathe(spl([(0.88, -0.65), (0.9, 0.0), (0.84, 0.6)], 3), 22, p=0.85, sy=1.05, arc=(-170, -10), caps=False).xf(TH)
         .add(lathe([(0.82, -0.65), (0.78, 0.6)], 22, p=0.85, sy=1.05, arc=(-10, -170), caps=False).xf(TH).mark(fw=0.35)), 'armor', 'thigh_L', mirror=True,
         hp=rivets_at(lathe_ring(TH, 0.885, -0.48, 9, p=0.85, sy=1.05, arc=(-170, -10)), 0.032))
    part('CuisseTrim_L', band(0.88, 0.92, -0.68, -0.6, 22, p=0.85, sy=1.05, arc=(-170, -10)).xf(TH), 'gold', 'thigh_L', mirror=True)
    part('Knee_L', lathe(spl([(0.0, -0.05), (0.52, 0.0), (0.47, 0.22), (0.27, 0.37), (0.0, 0.41)], 2), 32).xf(T(1.2, -0.4, 1.88) @ R(90)), 'armor', 'shin_L', mirror=True)
    kn = star(Matrix(), 8, 0.1, 0.42, 0.22, 0.2, 0.14, 0.06).add(cyl(0.14, 0, 0.06, 24))
    part('KneeStar_L', kn.xf(T(1.2, -0.82, 1.9) @ R(90)), 'gold', 'shin_L', mirror=True)
    gv = Geo(); gg = Geo(); gvr = []
    for (z0, z1, r0, r1) in [(1.98, 1.42, 0.56, 0.66), (1.5, 0.98, 0.55, 0.64), (1.06, 0.48, 0.56, 0.72)]:
        x0 = 1.2 + (1.98 - z0) * 0.09; x1 = 1.2 + (1.98 - z1) * 0.09
        gpath = [(x0 + (x1 - x0) * k / 4, 0.04 * k / 4, z0 + (z1 - z0) * k / 4) for k in range(5)]
        grad = [r0 + (r1 - r0) * k / 4 + 0.02 * math.sin(math.pi * k / 4) for k in range(5)]
        gv.add(tube(gpath, grad, 28, p=0.8))
        gg.add(tube([(x1, 0.04, z1 + 0.04), (x1, 0.04, z1 - 0.02)], [r1 + 0.045, r1 + 0.045], 28, p=0.8))
        gvr += tube_ring(gpath, grad, 1, 10, p=0.8)
    part('Greave_L', gv, 'armor', 'shin_L', mirror=True, hp=rivets_at(gvr, 0.03))
    gg.add(tube(spl([(1.22, -0.63, 1.6), (1.28, -0.6, 1.1), (1.33, -0.66, 0.65)], 2), [0.05, 0.05, 0.05, 0.045, 0.04], 8))
    part('GreaveGold_L', gg, 'gold', 'shin_L', mirror=True)
    part('Sabaton_L', lathe(spl([(0.0, 0.0), (0.55, 0.02), (0.6, 0.25), (0.5, 0.58), (0.0, 0.64)], 2), 32, p=0.6, sx=0.75, sy=1.2).xf(T(1.35, -0.25, 0)), 'armor', 'foot_L', mirror=True)
    toes = Geo(); claws = Geo()
    for dx, sp in [(-0.3, -0.25), (0.0, 0.0), (0.3, 0.25)]:
        x = 1.35 + dx
        toes.add(tube(spl([(x, -0.75, 0.32), (x + sp * 0.4, -1.15, 0.3), (x + sp * 0.7, -1.42, 0.16)], 2), [0.17, 0.163, 0.155, 0.143, 0.13], 12))
        claws.add(tube(spl([(x + sp * 0.65, -1.38, 0.2), (x + sp * 0.8, -1.62, 0.17), (x + sp * 0.95, -1.82, 0.07), (x + sp, -1.9, 0.0)], 2), [0.14, 0.127, 0.11, 0.08, 0.05, 0.022, 0.0], 10))
    claws.add(tube(spl([(1.35, 0.4, 0.28), (1.35, 0.68, 0.15), (1.35, 0.82, 0.0)], 2), [0.13, 0.1, 0.07, 0.033, 0.0], 10))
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
    part('TabardFront', panel(14, 18, 3.98, 1.2, 0.85, 1.0, -1.29, 0.25, -1, 3, 0.55), 'cloth', tab_w2('tabardF', 'tabardF2'), solid=0.035)
    part('TabardBack', panel(14, 18, 3.98, 0.9, 0.95, 1.1, 1.24, 0.3, 1, 7, 0.6), 'cloth', tab_w2('tabardB', 'tabardB2'), solid=0.035)
    clasp = Geo()
    for sg, yc, w in ((-1, -1.29, 0.85), (1, 1.24, 0.95)):
        pts = [(x, yc + sg * 0.06 * math.cos(math.pi * (x / (2 * w))) + sg * 0.03, 3.98) for x in [w * (k / 6.0 - 1) * 1.04 for k in range(13)]]
        clasp.add(tube(pts, [0.08] * len(pts), 10))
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
    path = [Vector(q) for q in spl([(0.85, -0.85, 6.78), (1.5, -0.3, 6.9), (2.0, 0.45, 6.62), (2.3, 1.1, 5.8), (2.5, 1.4, 4.9), (2.75, 1.55, 4.0), (3.05, 1.7, 3.1)], 2)]
    nx = 8; ny = len(path) - 1
    sc = Geo(); rows = []
    widths = [q[0] for q in spl([(0.55,), (0.7,), (0.78,), (0.78,), (0.72,), (0.66,), (0.6,)], 2)]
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
            q = q + Vector((0, 0.08 * math.sin(i * 2.1 * 5 / nx + j * 0.5), 0))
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
        k = max(0.55, Ro / 1.3)
        g = torus(Ro, 0.12 * Ro / 1.3 + 0.02, int(44 * k), 6)
        g.add(torus(Ro * 0.83, 0.065, int(52 * k), 8, z=0.05))
        g.add(torus(Ro * 0.52, 0.08 * Ro / 1.3 + 0.015, int(40 * k), 8, z=0.09))
        for k in range(teeth):
            a = rad(360.0 * k / teeth); d = Vector((math.cos(a), math.sin(a), 0))
            g.add(spike(0.24 * Ro / 1.3 + (0.1 if k % 2 == 0 else 0.0), 0.16 * Ro / 1.3, 0.06, 2).xf(T(*(d * (Ro + 0.08))) @ frame(d, (0, 0, 1))))
        for k in range(12):
            a = rad(15 + 30 * k); d = Vector((math.cos(a), math.sin(a), 0))
            L = (0.3 if k % 2 else 0.22) * Ro / 1.3 * 1.3
            g.add(spike(L, 0.1 * Ro / 1.3 + 0.02, 0.05, 2).xf(T(*(d * Ro * 0.55)) @ frame(d, (0, 0, 1)) @ T(0, 0, 0.06)))
        g.add(lathe([(0.0, 0.0), (0.36 * Ro / 1.3 + 0.04, 0.0), (0.33 * Ro / 1.3, 0.12), (0.18 * Ro / 1.3, 0.22), (0.0, 0.26)], 28).xf(T(0, 0, 0.08)))
        return g
    part('WingMech_L', gear_hub(1.3, 24).xf(RM), 'gold', 'wing_L', mirror=True)
    part('WingHub_L', cyl(1.2, -0.16, 0.04, 48).xf(RM), 'armor', 'wing_L', mirror=True)
    # inner ring near the neck linking the hub to the back
    RM2 = T(1.75, 0.72, 6.55) @ zframe(front, out)
    m2 = torus(0.46, 0.06, 32, 8).add(torus(0.3, 0.045, 24, 8))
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
    armg = tube(apath, arad, 12, p=1.25, sx=1.0, sy=0.75, up=tuple(front))
    for sj in (0.3, 0.62, 0.86):
        pj = arm3d(sj, -0.2); tj = (arm3d(sj + 0.01, -0.2) - arm3d(sj - 0.01, -0.2)).normalized()
        rj = 0.29 - 0.16 * sj + 0.06
        armg.add(torus(rj, 0.045, 20, 8).xf(T(*pj) @ zframe(tj, front)))
    armg.add(gear_hub(0.62, 14).xf(T(*arm3d(0.33, -0.36)) @ zframe(front, out)))
    part('WingArm_L', armg, 'gold', lambda co: fan_blend(s_of(co)), mirror=True)
    feathers = {}
    def add_feather(sv, deg, L, hw, back, k, nseg=10, tw=0.0, bend=0.05, roll=0.0, slot='t0', rep=False):
        d, perp = wdir(deg)
        if roll:
            q = Quaternion(d, rad(roll)); perp = q @ perp
        g = blade(L, hw, 0.035 + 0.004 * L, nseg=nseg, wfn=leaf, bend=bend, cup=-0.03, asym=0.08, twist=tw)
        x0, y0, x1, y1 = FEATHER_SLOTS[slot]
        g.auv = [tuple((x0 + (x1 - x0) * u, y0 + (y1 - y0) * v) for (u, v) in a) for a in g.auv]
        M = Matrix((perp, d, perp.cross(d))).transposed().to_4x4()
        base = arm3d(sv) + d * 0.12 + front * (-back) + front * (0.01 * k)
        g.xf(T(*base) @ M)
        if rep:   # the baked representative of its slot: own part, bake flag on
            part('FeatherRep_%s_L' % slot, g, 'feather', fan_of_s(sv), mirror=True)
        else:     # shares the slot's texels with the representative
            feathers.setdefault(fan_of_s(sv), Geo()).add(g.mark(bk=0))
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
                        nseg=8 if ti < 2 else 6, tw=rngw.uniform(-6, 6), roll=(-9, 2, 10)[ti] + rngw.uniform(-5, 5),
                        slot='t%d' % ti, rep=(k == (9, 7, 6)[ti]))
    for k, (sv, deg, L) in enumerate([(0.42, 58, 1.7), (0.55, 50, 2.1), (0.68, 42, 2.3), (0.8, 34, 2.0), (0.92, 26, 1.6)]):  # upper coverts on the arm
        add_feather(sv, deg, L * WS, L * WS / 9.0, -0.12, k, nseg=5, bend=-0.04, slot='cv', rep=(k == 2))
    for b, g in feathers.items():
        part('Feathers_%s' % b, g, 'feather', b, mirror=True)
    # soft cream down clustered at the blade roots (all puffs share one atlas slot)
    x0, y0, x1, y1 = FEATHER_SLOTS['down']
    sph = lathe([(0, -1), (0.8, -0.55), (0.95, 0.1), (0.65, 0.72), (0, 1)], 7, uvr=(x0, y0, x1, y1))
    sph.auv = list(sph.uv)
    down = {}
    def puff_cluster(center, dvec, n, rmin, rmax, fan, rep=False):
        cg = Geo()
        for m in range(n):
            r = rngw.uniform(rmin, rmax)
            off = dvec * rngw.uniform(-0.15, 0.35) + W_OUT * rngw.uniform(-0.2, 0.2) * WS + front * rngw.uniform(-0.04, 0.06)
            e = sph.copy().xf(T(*(center + off)) @ zframe(dvec, front) @ S(r, r * 0.8, r * 1.7))
            if rep and m == 0:
                part('DownRep_L', e, 'feather', fan, mirror=True, sharp=None)
            else:
                cg.add(e.mark(bk=0))
        down.setdefault(fan, Geo()).add(cg)
    for k in range(18):
        sv = 0.03 + 0.92 * k / 17
        d, _ = wdir(_interp(PHI_T, sv) + 8)
        rr = (0.45 if k % 2 else 0.85) * WS
        puff_cluster(arm3d(sv) + d * rr + front * 0.02, d, 3, 0.14, 0.23, fan_of_s(sv), rep=(k == 9))
    for k in range(4):  # fluff gathering at the shoulder ring
        d, _ = wdir(-75 + 30 * k)
        puff_cluster(RW + d * 1.35 + front * 0.12, d, 3, 0.13, 0.2, 'wing_L')
    for b, g in down.items():
        part('Down_%s' % b, g, 'feather', b, mirror=True, sharp=None)


# ---------------------------------------------------------------------------------------------
# Low-poly objects (one per part), atlas UVs
# ---------------------------------------------------------------------------------------------
def set_attr(me, name, domain, typ, values):
    a = me.attributes.get(name)
    if a is None:
        a = me.attributes.new(name, typ, domain)
    a.data.foreach_set('value', values)


def get_attr(me, name, n, dtype=np.float32, default=1):
    out = np.full(n, default, dtype)
    a = me.attributes.get(name)
    if a is not None:
        a.data.foreach_get('value', out)
    return out


def _box(co, nrm, scale):
    ax = max(range(3), key=lambda i: abs(nrm[i]))
    return ((co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y))[0] * scale, \
           ((co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y))[1] * scale


def make_lp(p, coll, mats):
    g, name, key = p['geo'], p['name'], p['mat']
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in g.v], [], [list(f) for f in g.f])
    me.validate(clean_customdata=False)
    me.update()
    assert len(me.polygons) == len(g.f), name
    uva = me.uv_layers.new(name='UVMap')
    uvd = me.uv_layers.new(name='Design')
    sw = getattr(g, 'glow', None)
    explicit = sw is not None or all(a is not None for a in g.auv)
    if sw is not None:   # glow: box-project into the swatch cell (non-degenerate UVs keep MikkTSpace tangents valid)
        lo = Vector((min(v.x for v in g.v), min(v.y for v in g.v), min(v.z for v in g.v)))
        ext = max(max(v.x for v in g.v) - lo.x, max(v.y for v in g.v) - lo.y, max(v.z for v in g.v) - lo.z, 1e-6)
    for fi, poly in enumerate(me.polygons):
        u = g.uv[fi]; a = g.auv[fi]
        for k, li in enumerate(poly.loop_indices):
            co = me.vertices[me.loops[li].vertex_index].co
            uvd.data[li].uv = u[k] if u is not None else _box(co, poly.normal, p['uvs'])
            if sw is not None:
                bu, bv = _box(co - lo, poly.normal, 1.0 / ext)
                uva.data[li].uv = ((sw + 0.15 + 0.7 * bu) / 8.0, 0.1 + 0.8 * bv)
            elif a is not None:
                uva.data[li].uv = a[k]
            elif g.suv[fi] is not None:
                uva.data[li].uv = g.suv[fi][k]
    me.uv_layers.active = uva
    uva.active_render = True
    set_attr(me, 'fw', 'FACE', 'FLOAT', np.array(g.fw, np.float32))
    set_attr(me, 'bk', 'FACE', 'INT', np.array(g.bk, np.int32))
    set_attr(me, 'pre', 'FACE', 'INT', np.array([int(u is not None) for u in g.suv], np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.materials.append(mats[key])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    w = p['w']
    if isinstance(w, str):
        vg = ob.vertex_groups.new(name=w)
        vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    else:
        groups = {}
        for v in me.vertices:
            for (b, x) in w(v.co):
                if b not in groups:
                    groups[b] = ob.vertex_groups.new(name=b)
                groups[b].add([v.index], x, 'REPLACE')
    if p['solid'] > 0:
        me.materials.append(mats[key]); me.materials.append(mats[key])
        m = ob.modifiers.new('Solidify', 'SOLIDIFY'); m.thickness = p['solid']; m.offset = 0.0
        m.material_offset = 1; m.material_offset_rim = 2
        dg = bpy.context.evaluated_depsgraph_get()
        nm = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        ob.modifiers.remove(m)
        old = ob.data; ob.data = nm; bpy.data.meshes.remove(old); nm.name = name
        n = len(nm.polygons)
        mi = np.zeros(n, np.int32); nm.polygons.foreach_get('material_index', mi)
        fw = get_attr(nm, 'fw', n)
        fw[mi == 1] *= p['shellw']; fw[mi == 2] = np.minimum(fw[mi == 2], 0.3)
        set_attr(nm, 'fw', 'FACE', 'FLOAT', fw)
        pre = get_attr(nm, 'pre', n, np.int32, 0); pre[mi == 2] = 0   # solidify rims: degenerate strip UVs -> smart-project
        set_attr(nm, 'pre', 'FACE', 'INT', pre)
        nm.polygons.foreach_set('material_index', np.zeros(n, np.int32))
        while len(nm.materials) > 1:
            nm.materials.pop()
        me = nm
    bm = bmesh.new(); bm.from_mesh(me)   # n-gons -> triangles, so bake and export share one tangent basis
    ng = [f for f in bm.faces if len(f.verts) > 4]
    if ng:
        bmesh.ops.triangulate(bm, faces=ng, quad_method='BEAUTY', ngon_method='BEAUTY')
    bm.to_mesh(me); bm.free()
    if p['sharp']:
        me.set_sharp_from_angle(angle=rad(p['sharp']))
    ob['mat'] = key; ob['part'] = name; ob['explicit'] = int(explicit)
    ob['side'] = 'L' if p['mirror'] else 'C'
    return ob


def mirror_name(name):
    return flipname(name) if name.endswith('_L') else (name.replace('_L', '_R') if '_L' in name else name + '_R')


def mirror_lp(obL, coll):
    """R twin of an L part: mirrored copy of the finished L mesh, so it shares the L atlas island."""
    name = mirror_name(obL.name)
    me = obL.data.copy(); me.name = name
    co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3); co[:, 0] *= -1
    me.vertices.foreach_set('co', co.ravel())
    me.flip_normals()
    set_attr(me, 'bk', 'FACE', 'INT', np.zeros(len(me.polygons), np.int32))
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    # vertex-group names live on the mesh (copied with it): rename them in place, never add new groups,
    # or the copied weights keep pointing at the L bones (and 'hips' would become an unbound 'hips.001')
    names = [vg.name for vg in ob.vertex_groups]
    assert names == [vg.name for vg in obL.vertex_groups], name
    for vg in ob.vertex_groups:
        vg.name = '__tmp_%d' % vg.index
    for vg, n in zip(ob.vertex_groups, names):
        vg.name = flipname(n)
    for k in ('mat', 'explicit'):
        ob[k] = obL[k]
    ob['part'] = name; ob['side'] = 'R'
    return ob


def _islands(bm, uvl):
    parent = list(range(len(bm.faces)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    def close(a, b):
        return abs(a.x - b.x) < 1e-6 and abs(a.y - b.y) < 1e-6
    for e in bm.edges:
        if len(e.link_loops) != 2:
            continue
        l1, l2 = e.link_loops
        a1, a2 = l1[uvl].uv, l1.link_loop_next[uvl].uv
        b1, b2 = l2[uvl].uv, l2.link_loop_next[uvl].uv
        same = (close(a1, b1) and close(a2, b2)) if l1.vert == l2.vert else (close(a1, b2) and close(a2, b1))
        if same:
            ra, rb = find(l1.face.index), find(l2.face.index)
            if ra != rb:
                parent[ra] = rb
    groups = {}
    for f in bm.faces:
        groups.setdefault(find(f.index), []).append(f)
    return list(groups.values())


def rescale_islands(ob):
    """Uniform texel density per material (1 uv unit per metre before packing), times the faces' fw weight."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv['UVMap']
    fwl = bm.faces.layers.float.get('fw')
    for isl in _islands(bm, uvl):
        a3 = 0.0; a2 = 0.0; wsum = 0.0; cu = Vector((0.0, 0.0))
        for f in isl:
            fa = f.calc_area(); a3 += fa
            wsum += fa * (f[fwl] if fwl else 1.0)
            pts = [l[uvl].uv for l in f.loops]
            s2 = 0.0
            for i in range(len(pts)):
                p0, p1 = pts[i], pts[(i + 1) % len(pts)]
                s2 += p0.x * p1.y - p1.x * p0.y
            a2 += abs(s2) * 0.5
            for q in pts:
                cu += q
        if a3 < 1e-12:
            continue
        if a2 < 1e-9 * a3:   # degenerate projection from smart_project: planar-project the island instead
            nrm = Vector((0, 0, 0))
            for f in isl:
                nrm += f.normal * f.calc_area()
            ax = max(range(3), key=lambda i: abs(nrm[i]))
            i0, i1 = [(1, 2), (0, 2), (0, 1)][ax]
            a2 = 0.0; cu = Vector((0.0, 0.0))
            for f in isl:
                for l in f.loops:
                    l[uvl].uv = (l.vert.co[i0], l.vert.co[i1])
                pts = [l[uvl].uv for l in f.loops]
                s2 = 0.0
                for i in range(len(pts)):
                    p0, p1 = pts[i], pts[(i + 1) % len(pts)]
                    s2 += p0.x * p1.y - p1.x * p0.y
                a2 += abs(s2) * 0.5
                for q in pts:
                    cu += q
            if a2 < 1e-14:
                continue
        cu /= sum(len(f.loops) for f in isl)
        s = math.sqrt(a3 / a2) * max(0.05, wsum / a3)
        for f in isl:
            for l in f.loops:
                l[uvl].uv = cu + (l[uvl].uv - cu) * s
    bm.to_mesh(ob.data); bm.free()


def unwrap(objs, N):
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True); o.data.uv_layers.active = o.data.uv_layers['UVMap']
    for o in objs:   # one object at a time: multi-object smart_project silently skipped some parts
        for q in objs:
            q.select_set(q == o)
        vl.objects.active = o
        me = o.data; n = len(me.polygons)
        free = get_attr(me, 'pre', n, np.int32, 0) == 0   # faces without strip UVs get smart-projected
        if free.any():
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_mode(type='FACE')
            bpy.ops.mesh.select_all(action='DESELECT')
            bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
            for f in bm.faces:
                if free[f.index]:
                    f.select_set(True)
            bmesh.update_edit_mesh(me)
            bpy.ops.uv.smart_project(angle_limit=rad(58), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
            bpy.ops.object.mode_set(mode='OBJECT')
        rescale_islands(o)
    for o in objs:
        o.select_set(True)
    vl.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='ANY', scale=True, merge_overlap=False,
                            margin_method='FRACTION', margin=PAD / N, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')


# ---------------------------------------------------------------------------------------------
# Atlas-space rasteriser: per-texel position / normal / design-UV / part id of the baked low-poly faces
# ---------------------------------------------------------------------------------------------
def lp_tris(objs):
    UV, P, NRM, DUV, PID, AREA = [], [], [], [], [], []
    for pid, o in enumerate(objs):
        me = o.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        if n == 0:
            continue
        tl = np.zeros(n * 3, np.int32); me.loop_triangles.foreach_get('loops', tl)
        tp = np.zeros(n, np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
        lv = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
        co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        uv = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        du = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers['Design'].data.foreach_get('uv', du); du = du.reshape(-1, 2)
        cn = np.zeros(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        bk = get_attr(me, 'bk', len(me.polygons), np.int32)
        fw = get_attr(me, 'fw', len(me.polygons))
        keep = bk[tp] == 1
        tl = tl.reshape(-1, 3)[keep]
        if len(tl) == 0:
            continue
        p3 = co[lv[tl]]
        UV.append(uv[tl]); P.append(p3); NRM.append(cn[tl]); DUV.append(du[tl])
        PID.append(np.full(len(tl), pid, np.int32))
        ar = 0.5 * np.linalg.norm(np.cross(p3[:, 1] - p3[:, 0], p3[:, 2] - p3[:, 0]), axis=1)
        AREA.append(ar * (fw[tp[keep]] > 0.9))
    return dict(uv=np.concatenate(UV), p=np.concatenate(P), n=np.concatenate(NRM), duv=np.concatenate(DUV),
                pid=np.concatenate(PID), area=np.concatenate(AREA))


def rasterize(tris, N):
    """Texel-centre rasterisation of atlas triangles. Returns flat per-texel samples (only covered texels)."""
    Pp = tris['uv'] * N - 0.5
    tid = np.full((N, N), -1, np.int32)
    W = np.zeros((N, N, 2), np.float32)
    for t in range(len(Pp)):
        (x0, y0), (x1, y1), (x2, y2) = Pp[t]
        xa, xb = max(int(math.floor(min(x0, x1, x2))), 0), min(int(math.ceil(max(x0, x1, x2))), N - 1)
        ya, yb = max(int(math.floor(min(y0, y1, y2))), 0), min(int(math.ceil(max(y0, y1, y2))), N - 1)
        if xb < xa or yb < ya:
            continue
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(xa, xb + 1, dtype=np.float32), np.arange(ya, yb + 1, dtype=np.float32))
        w1 = ((X - x0) * (y2 - y0) - (Y - y0) * (x2 - x0)) / d
        w2 = ((x1 - x0) * (Y - y0) - (y1 - y0) * (X - x0)) / d
        ins = (w1 >= -1e-4) & (w2 >= -1e-4) & (w1 + w2 <= 1 + 1e-4)
        if not ins.any():
            continue
        yi, xi = Y[ins].astype(np.int32), X[ins].astype(np.int32)
        tid[yi, xi] = t
        W[yi, xi, 0] = w1[ins]; W[yi, xi, 1] = w2[ins]
    ys, xs = np.nonzero(tid >= 0)
    T_ = tid[ys, xs]; w1 = W[ys, xs, 0][:, None]; w2 = W[ys, xs, 1][:, None]; w0 = 1 - w1 - w2
    def interp(A):
        return A[T_, 0] * w0 + A[T_, 1] * w1 + A[T_, 2] * w2
    nn = interp(tris['n']); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-8)
    return dict(N=N, ys=ys, xs=xs, p=interp(tris['p']), n=nn, duv=interp(tris['duv']), pid=tris['pid'][T_], tid=T_)


def to_img(S, vals, fill=0.0):
    N = S['N']
    vals = np.asarray(vals, np.float32)
    out = np.full((N, N) + vals.shape[1:], fill, np.float32)
    out[S['ys'], S['xs']] = vals
    return out


def dilate(img, mask, iters=24):
    """Push island colours outward into the gutters (mip/bilinear-safe padding)."""
    img = img.astype(np.float32).copy()
    m = mask.astype(bool).copy()
    sq = img.ndim == 2
    if sq:
        img = img[..., None]
    for _ in range(iters):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, np.float32)
        mf = m.astype(np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            acc += np.roll(img * mf[..., None], (dy, dx), (0, 1)); cnt += np.roll(mf, (dy, dx), (0, 1))
        new = (cnt > 0) & ~m
        if not new.any():
            break
        img[new] = acc[new] / cnt[new][:, None]
        m |= new
    if (~m).any():
        img[~m] = img[m].mean(0)
    return img[..., 0] if sq else img


# ---------------------------------------------------------------------------------------------
# 3D procedural fields and surface decals (engraved motifs placed on the 3D surface, so they are
# continuous across atlas seams and match the displaced high-poly exactly)
# ---------------------------------------------------------------------------------------------
def vnoise3(P, freq, seed):
    X = P * freq
    i = np.floor(X).astype(np.int64); f = (X - i).astype(np.float32); f = f * f * (3 - 2 * f)
    def h(dx, dy, dz):
        n = ((i[:, 0] + dx) * 73856093) ^ ((i[:, 1] + dy) * 19349663) ^ ((i[:, 2] + dz) * 83492791) ^ (seed * 2654435761)
        n = (n ^ (n >> 13)) * 1274126177
        n = n ^ (n >> 16)
        return ((n & 0xffff).astype(np.float32)) / 65535.0
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    c00 = h(0, 0, 0) * (1 - fx) + h(1, 0, 0) * fx
    c10 = h(0, 1, 0) * (1 - fx) + h(1, 1, 0) * fx
    c01 = h(0, 0, 1) * (1 - fx) + h(1, 0, 1) * fx
    c11 = h(0, 1, 1) * (1 - fx) + h(1, 1, 1) * fx
    return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz


def fbm3(P, freq, octaves, seed):
    s = np.zeros(len(P), np.float32); a = 1.0; tot = 0.0
    for o in range(octaves):
        s += a * vnoise3(P, freq * (2.03 ** o), seed + 17 * o); tot += a; a *= 0.5
    return s / tot


def _tent(d, w):
    return np.clip(1.0 - d / w, 0.0, 1.0)


def m_spiral(R, w, turns, sgn, rot):
    a = R / (turns * 2 * np.pi)
    def f(x, y):
        r = np.sqrt(x * x + y * y) + 1e-9
        th = np.arctan2(y, x) + rot
        ph = np.mod(r / a - sgn * th, 2 * np.pi)
        d = np.minimum(ph, 2 * np.pi - ph) * a
        return _tent(d, w) * np.clip((R - r) / (1.5 * w), 0, 1)
    return f


def m_ring(R, w):
    def f(x, y):
        r = np.sqrt(x * x + y * y)
        return np.maximum(_tent(np.abs(r - R), w), _tent(np.abs(r - 0.62 * R), w))
    return f


def m_sun(R, w, nrays, rot):
    def f(x, y):
        r = np.sqrt(x * x + y * y) + 1e-9
        th = np.arctan2(y, x) + rot
        v = np.maximum(_tent(np.abs(r - 0.42 * R), w), _tent(np.abs(r - 0.24 * R), w))
        v = np.maximum(v, _tent(r, 0.1 * R + w))
        fr = np.mod(th * nrays / (2 * np.pi), 1.0)
        dist = np.minimum(fr, 1 - fr) * 2 * np.pi / nrays * r
        t = np.clip((r - 0.52 * R) / (0.48 * R), 0, 1)
        ray = _tent(dist, w * (1.0 - 0.6 * t)) * (r > 0.52 * R) * (r < R)
        return np.maximum(v, ray)
    return f


def m_cloud(R, w, rot, sgn):
    """Korean cloud scroll (운문): a big curl, a smaller counter-curl and a sweeping tail."""
    c, s = math.cos(rot), math.sin(rot)
    big = m_spiral(0.55 * R, w, 1.6, sgn, 0.0)
    small = m_spiral(0.34 * R, w, 1.25, -sgn, 1.0)
    def f(x, y):
        u, v = x * c - y * s, x * s + y * c
        out = np.maximum(big(u + 0.3 * R, v), small(u - 0.5 * R, v - 0.12 * R))
        r = np.sqrt((u + 0.3 * R) ** 2 + (v + 0.05 * R) ** 2)
        th = np.arctan2(v + 0.05 * R, u + 0.3 * R)
        tail = _tent(np.abs(r - 0.72 * R), w) * ((th < -0.4) & (th > -2.6) if sgn > 0 else (th > 0.4) & (th < 2.6))
        return np.maximum(out, tail)
    return f


def m_dot(R):
    def f(x, y):
        r = np.sqrt(x * x + y * y)
        return np.sqrt(np.clip(1 - (r / R) ** 2, 0, 1))
    return f


class SurfIndex:
    def __init__(self, P, cell):
        self.cell = cell
        k = np.floor(P / cell).astype(np.int64) + 4096
        self.key = (k[:, 0] * 8192 + k[:, 1]) * 8192 + k[:, 2]
        self.order = np.argsort(self.key, kind='stable')
        self.sk = self.key[self.order]

    def near(self, c, r):
        lo = np.floor((np.asarray(c) - r) / self.cell).astype(np.int64) + 4096
        hi = np.floor((np.asarray(c) + r) / self.cell).astype(np.int64) + 4096
        out = []
        for kx in range(lo[0], hi[0] + 1):
            for ky in range(lo[1], hi[1] + 1):
                for kz in range(lo[2], hi[2] + 1):
                    kk = (kx * 8192 + ky) * 8192 + kz
                    a = np.searchsorted(self.sk, kk, 'left'); b = np.searchsorted(self.sk, kk, 'right')
                    if b > a:
                        out.append(self.order[a:b])
        return np.concatenate(out) if out else np.zeros(0, np.int64)


def part_extent(tris):
    ext = {}
    for pid in np.unique(tris['pid']):
        p = tris['p'][tris['pid'] == pid].reshape(-1, 3)
        ext[int(pid)] = float(np.sort(p.max(0) - p.min(0))[0])
    return ext


def scatter_decals(tris, count, rmin, rmax, seed, kinds, spacing=1.7, small=None):
    """Area-weighted random decal centres on the outer surface with a minimum spacing."""
    rng = np.random.default_rng(seed)
    area = tris['area']
    if area.sum() <= 0:
        return []
    cdf = np.cumsum(area) / area.sum()
    ext = part_extent(tris)
    placed = []; grid = {}
    cellsz = rmax * spacing
    names, probs = zip(*kinds)
    for _ in range(count * 12):
        if len(placed) >= count:
            break
        t = int(np.searchsorted(cdf, rng.random()))
        t = min(t, len(area) - 1)
        a, b = rng.random(), rng.random()
        if a + b > 1: a, b = 1 - a, 1 - b
        p = tris['p'][t]
        c = p[0] + (p[1] - p[0]) * a + (p[2] - p[0]) * b
        nrm = np.cross(p[1] - p[0], p[2] - p[0]); nrm /= max(np.linalg.norm(nrm), 1e-9)
        pid = int(tris['pid'][t])
        R = rng.uniform(rmin, rmax)
        kind = names[int(np.searchsorted(np.cumsum(probs), rng.random() * sum(probs)))]
        if small is not None and ext[pid] < small[0]:
            R = max(small[1], 0.32 * ext[pid]); kind = 'dot'
        else:
            R = min(R, 0.5 * max(ext[pid], 2 * rmin))
        key = tuple(np.floor(c / cellsz).astype(int))
        ok = True
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for (q, rq) in grid.get((key[0] + dx, key[1] + dy, key[2] + dz), ()):
                        if np.linalg.norm(q - c) < (R + rq) * spacing * 0.5 + (0.0 if kind != 'dot' else -0.2 * R):
                            ok = False; break
                    if not ok: break
                if not ok: break
            if not ok: break
        if not ok:
            continue
        grid.setdefault(key, []).append((c, R))
        placed.append(dict(c=c, n=nrm, pid=pid, R=R, kind=kind, rot=rng.uniform(0, 6.283), sgn=1 if rng.random() < 0.5 else -1,
                           turns=rng.uniform(1.4, 2.4), rays=int(rng.choice([8, 12, 16]))))
    return placed


def apply_decals(S, decals, w, index):
    out = np.zeros(len(S['p']), np.float32)
    kindv = np.zeros(len(S['p']), np.int8)    # 1 = dot (raised bead)
    for d in decals:
        idx = index.near(d['c'], 1.3 * d['R'] + w)
        if len(idx) == 0:
            continue
        idx = idx[S['pid'][idx] == d['pid']]
        if len(idx) == 0:
            continue
        v = S['p'][idx] - d['c']
        R = d['R']
        nc = d['n']
        nd = v @ nc
        ok = (np.abs(nd) < 0.4 * R + w) & (S['n'][idx] @ nc > 0.3) & (np.einsum('ij,ij->i', v, v) < (1.3 * R) ** 2)
        idx, v = idx[ok], v[ok]
        if len(idx) == 0:
            continue
        up = np.array([0.0, 0.0, 1.0]) if abs(nc[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        t = np.cross(nc, up); t /= np.linalg.norm(t); b = np.cross(nc, t)
        x, y = v @ t, v @ b
        k = d['kind']
        if k == 'spiral': f = m_spiral(R, w, d['turns'], d['sgn'], d['rot'])
        elif k == 'sun': f = m_sun(R, w, d['rays'], d['rot'])
        elif k == 'cloud': f = m_cloud(R, w, d['rot'], d['sgn'])
        elif k == 'ring': f = m_ring(R, w)
        else: f = m_dot(R)
        val = f(x, y).astype(np.float32)
        upd = val > out[idx]
        out[idx[upd]] = val[upd]
        kindv[idx[upd]] = 1 if k == 'dot' else 0
    return out, kindv


def texel_size(S, tris):
    """World size (m) of one texel on full-weight (fw=1) faces."""
    return math.sqrt(max(tris['area'].sum(), 1e-9) / max(1, len(S['p'])))


# ---------------------------------------------------------------------------------------------
# Material designs in atlas space -> albedo (sRGB), roughness, metallic, height (m, displaces the
# high-poly), micro (m, fine detail layered onto the baked normal)
# ---------------------------------------------------------------------------------------------
def design_armor(S, tris):
    P = S['p']
    tx = texel_size(S, tris)
    big = fbm3(P, 0.35, 3, 11); mid = fbm3(P, 1.7, 3, 12)
    w = max(0.012, 1.7 * tx)
    dec = scatter_decals(tris, int(tris['area'].sum() * 0.42), 0.2, 0.36, 21, [('sun', 0.4), ('cloud', 0.45), ('spiral', 0.15)], spacing=2.6)
    g, _ = apply_decals(S, dec, w, SurfIndex(P, 0.35))
    gm = smooth01(g * 3.0)
    base = C(0.21, 0.25, 0.35) * (0.86 + 0.26 * big[:, None]) * (0.95 + 0.1 * mid[:, None])
    alb = base + (C(0.10, 0.11, 0.14) - base) * (gm * 0.65)[:, None]
    rough = 0.27 + 0.1 * big + 0.06 * mid + 0.2 * gm
    metal = 0.92 - 0.25 * gm
    dents = fbm3(P, 2.6, 2, 13) - 0.5
    height = -0.0045 * g ** 0.6 + 0.0025 * dents
    micro = (fbm3(P, 11.0, 2, 14) - 0.5) * 0.0008
    return dict(albedo=alb, rough=rough, metal=metal, height=height, micro=micro, decals=len(dec), texel=tx)


def design_gold(S, tris):
    P = S['p']
    tx = texel_size(S, tris)
    big = fbm3(P, 0.5, 3, 31); mid = fbm3(P, 2.2, 3, 32)
    w = max(0.0085, 1.3 * tx)
    dec = scatter_decals(tris, int(tris['area'].sum() * 30.0), 0.065, 0.15, 33,
                         [('spiral', 0.38), ('cloud', 0.32), ('sun', 0.2), ('ring', 0.1)], spacing=1.6, small=(0.17, 0.022))
    g, dots = apply_decals(S, dec, w, SurfIndex(P, 0.2))
    eng = g * (dots == 0); bead = g * (dots == 1)
    gm = smooth01(eng * 3.0)
    # metallic gold: base ~ (1.0, 0.80, 0.42) sRGB (a paler, 'physical' (1, .89, .61) reads champagne after the game's
    # filmic tone map), mild large-scale variation, dark engraved crevices
    gold = np.minimum(C(1.0, 0.80, 0.42) * (0.9 + 0.12 * big[:, None]) * (0.97 + 0.06 * mid[:, None]), 1.0)
    alb = gold + (C(0.30, 0.19, 0.07) - gold) * (gm * 0.7)[:, None]
    alb = np.minimum(alb * (1.0 + 0.05 * bead[:, None]), 1.0)
    rough = 0.2 + 0.24 * gm + 0.16 * big + 0.06 * mid - 0.07 * bead
    metal = 1.0 - 0.2 * gm
    height = -0.0035 * eng ** 0.6 + 0.006 * bead
    micro = (fbm3(P, 16.0, 2, 34) - 0.5) * 0.00025
    return dict(albedo=alb, rough=rough, metal=metal, height=height, micro=micro, decals=len(dec), texel=tx)


def cloth_panel(N=1024):
    """Crimson tabard panel in its own 0..1 design space: gold borders, big suns, scattered stars."""
    big = tile_noise(N, 90, 3); mid = tile_noise(N, 14, 4)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N; v = (yy + 0.5) / N
    crim = C(0.50, 0.06, 0.08) * (0.75 + 0.5 * big[..., None])
    crim = lerp(crim, C(0.26, 0.03, 0.05), np.clip((0.35 - v) / 0.35, 0, 1) * 0.6 + (1 - mid) * 0.25)
    def band_(lo, hi, arr):
        return np.clip(np.minimum(arr - lo, hi - arr) * N / 2.0, 0, 1)
    gmask = np.zeros((N, N), np.float32)
    gmask = np.maximum(gmask, band_(0.035, 0.075, u)); gmask = np.maximum(gmask, band_(0.925, 0.965, u))
    gmask = np.maximum(gmask, band_(0.09, 0.098, u)); gmask = np.maximum(gmask, band_(0.902, 0.91, u))
    gmask = np.maximum(gmask, band_(0.93, 0.965, v) * (u > 0.035) * (u < 0.965))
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
    goldc = C(0.88, 0.66, 0.30) * (0.8 + 0.3 * mid[..., None])
    alb = lerp(crim, goldc, gmask * 0.95)
    return alb, gmask


def sample2d(img, u, v):
    """Bilinear sample (clamped) of an (H, W[, C]) array at normalised u, v."""
    H, W = img.shape[:2]
    x = np.clip(u * W - 0.5, 0, W - 1.001); y = np.clip(v * H - 0.5, 0, H - 1.001)
    x0 = x.astype(np.int32); y0 = y.astype(np.int32); fx = x - x0; fy = y - y0
    if img.ndim == 3:
        fx = fx[:, None]; fy = fy[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy) +
            img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


def design_cloth(S, tris):
    P = S['p']; du, dv = S['duv'][:, 0], S['duv'][:, 1]
    pal, pg = cloth_panel(1024)
    alb = sample2d(pal, du, dv)
    gm = sample2d(pg, du, dv)
    weave = np.sin(du * 2 * np.pi * 140) * np.sin(dv * 2 * np.pi * 160)
    alb = alb * (0.93 + 0.07 * weave[:, None])
    rough = 0.82 - 0.36 * gm
    metal = 0.6 * gm
    folds = np.sin(du * 2 * np.pi * 6 + fbm3(P, 0.9, 2, 51) * 5.0) * 0.5 + 0.5
    height = 0.0035 * gm + 0.009 * (folds - 0.5) + 0.004 * (fbm3(P, 1.8, 2, 52) - 0.5)
    micro = 0.00035 * weave
    return dict(albedo=alb, rough=rough, metal=metal, height=height, micro=micro, decals=0, texel=texel_size(S, tris))


def design_feather(N):
    """Feather atlas designed directly in its slots (u = unfolded section, top 0..0.5 / bottom 0.5..1; v = root -> tip)."""
    alb = np.zeros((N, N, 3), np.float32) + C(0.13, 0.105, 0.085)
    rough = np.full((N, N), 0.5, np.float32); metal = np.full((N, N), 0.85, np.float32)
    height = np.zeros((N, N), np.float32); micro = np.zeros((N, N), np.float32)
    mask = np.zeros((N, N), bool)
    for si, (key, (x0, y0, x1, y1)) in enumerate(sorted(FEATHER_SLOTS.items())):
        X0, Y0, X1, Y1 = int(round(x0 * N)), int(round(y0 * N)), int(round(x1 * N)), int(round(y1 * N))
        w, h = X1 - X0, Y1 - Y0
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        uu = (xx + 0.5) / w; v = (yy + 0.5) / h
        sl = (slice(Y0, Y1), slice(X0, X1))
        mask[sl] = True
        nz = tile_noise(max(w, h), 40, 70 + si)[:h, :w]
        mz = tile_noise(max(w, h), 6, 80 + si)[:h, :w]
        if key == 'down':
            strands = (np.sin((uu * 64 + nz * 6) * 2 * np.pi) * 0.5 + 0.5) ** 3
            alb[sl] = C(0.93, 0.89, 0.8) * (0.86 + 0.14 * nz[..., None]) * (0.92 + 0.08 * strands[..., None])
            rough[sl] = 0.92; metal[sl] = 0.0
            height[sl] = 0.004 * (strands - 0.5) + 0.006 * (nz - 0.5)
            micro[sl] = 0.0003 * (mz - 0.5)
            continue
        x = np.where(uu < 0.5, 4 * uu - 1, 3 - 4 * uu)    # across the blade, -1..1
        a = np.abs(x); u = (x + 1) * 0.5
        edge = np.clip((a - 0.64) / 0.03, 0, 1)
        rib = np.clip(1 - np.abs(u - 0.5) / 0.022, 0, 1) * np.clip((0.97 - v) / 0.05, 0, 1)
        inner_line = np.clip(1 - np.abs(a - 0.56) / 0.012, 0, 1)
        nb = {'t0': 40, 't1': 26, 't2': 16, 'cv': 18}[key]
        barbs = (np.sin((v * nb - a * 5.0) * 2 * np.pi) * 0.5 + 0.5)
        # engraved filigree in the dark centre: stamps in slot pixel space (both faces get their own)
        n2 = max(w, h)
        fil = motif_field(n2, int(90 * n2 * n2 / (992 * 2024)) + 12, 31 + si, 0.03 * w, 0.065 * w, max(1.6, 0.0042 * w), p_spiral=0.75, p_sun=0.15)[:h, :w]
        fil = fil * (1 - edge) * np.clip((a - 0.08) / 0.05, 0, 1) * np.clip((0.62 - a) / 0.04, 0, 1)
        dark = C(0.13, 0.105, 0.085) * (0.8 + 0.4 * mz[..., None])
        goldf = C(0.84, 0.64, 0.32) * (0.88 + 0.24 * nz[..., None])
        inner = lerp(dark, goldf * 0.95, fil * 0.95)
        gmask = np.clip(edge + rib + inner_line, 0, 1)
        alb[sl] = lerp(inner, goldf * (1 - 0.3 * (barbs ** 4)[..., None] * edge[..., None]), gmask)
        rough[sl] = 0.44 - 0.12 * gmask - 0.04 * fil + 0.06 * barbs * edge
        metal[sl] = 0.85 + 0.15 * np.clip(gmask + fil, 0, 1)
        Lm = {'t0': 6.0, 't1': 3.4, 't2': 1.8, 'cv': 2.0}[key]   # typical blade length (m) for the relief scale
        hs = Lm / 6.0
        height[sl] = hs * (0.006 * smooth01(edge) + 0.007 * rib + 0.0025 * inner_line
                           + 0.003 * (barbs - 0.5) * smooth01(edge) - 0.004 * fil ** 0.7)
        micro[sl] = hs * 0.0004 * (np.sin((v * nb * 9 - a * 3) * 2 * np.pi) * (0.4 + 0.6 * edge) + (mz - 0.5))
    return dict(albedo=alb, rough=rough, metal=metal, height=height, micro=micro, mask=mask, texel=6.0 / 2024)


def compute_design(key, objs):
    """Design maps (N x N) for one baked material from its low-poly bake faces (L + centre parts)."""
    N = ATLAS[key]
    if key == 'feather':
        D = design_feather(N)
        D['N'] = N
        return D
    tris = lp_tris(objs)
    S = rasterize(tris, N)
    fn = {'armor': design_armor, 'gold': design_gold, 'cloth': design_cloth}[key]
    d = fn(S, tris)
    mask = np.zeros((N, N), bool); mask[S['ys'], S['xs']] = True
    D = dict(N=N, mask=mask, texel=d['texel'], decals=d['decals'])
    for k in ('albedo', 'rough', 'metal', 'height', 'micro'):
        D[k] = dilate(to_img(S, d[k]), mask, PAD * 3)
    return D


def split_height(key, D):
    """Height -> what the high-poly mesh can carry (low-pass, displaced geometry) + the finer remainder,
    which is layered onto the baked normal as micro-detail."""
    lo = blur(D['height'], HP_SIGMA[key])
    D['micro'] = D['micro'] + (D['height'] - lo)
    D['height_lo'] = lo
    return D


def write_height(key, D):
    if 'height_lo' not in D:
        split_height(key, D)
    return write_img(tex_path(key, 'height'), np.clip(0.5 + D['height_lo'] / DISP_RANGE, 0, 1), True)


# ---------------------------------------------------------------------------------------------
# High-poly source: low-poly copy + Bevel -> Subdivision -> Displace, plus HP-only detail
# ---------------------------------------------------------------------------------------------
HP_TARGET = {'armor': 0.03, 'gold': 0.02, 'cloth': 0.035}
HP_SIGMA = {'armor': 1.4, 'gold': 1.6, 'cloth': 1.6, 'feather': 4.0}   # texels: detail finer than the high-poly mesh goes to micro


def hp_level(lp):
    key, name = lp['mat'], lp['part']
    me = lp.data
    if key == 'glow':
        return 1
    if 'FeatherRep' in name: L = 4
    elif name.startswith('Feathers_'): L = 2
    elif 'DownRep' in name: L = 3
    elif name.startswith('Down_'): L = 1
    else:
        ev = np.zeros(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
        co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        e = float(np.median(np.linalg.norm(co[ev[:, 0]] - co[ev[:, 1]], axis=1)))
        L = int(min(5, max(1, math.ceil(math.log2(max(e, 1e-4) / HP_TARGET[key])))))
    while L > 1 and len(me.polygons) * 4 ** L > 200000:
        L -= 1
    if lp['side'] == 'R':
        L = max(1, L - 2)     # mirror twins only occlude (their texels come from the L side)
    return L


def height_texture(key):
    t = bpy.data.textures.get('T_%s_height' % key)
    if t is None:
        t = bpy.data.textures.new('T_%s_height' % key, 'IMAGE')
        t.extension = 'EXTEND'
    t.image = load_img(tex_path(key, 'height'), True, (0.5, 0.5, 0.5))
    return t


def hp_material(key, mats):
    name = 'M_HP_' + key
    m = bpy.data.materials.get(name)
    if m is None:   # plain shader: the bake must see only geometry (never the low-poly's own normal map)
        m = bpy.data.materials.new(name); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = {'armor': (0.2, 0.24, 0.33, 1), 'gold': (0.9, 0.7, 0.35, 1), 'feather': (0.6, 0.45, 0.25, 1),
                                                'cloth': (0.5, 0.06, 0.08, 1), 'glow': (0.02, 0.02, 0.02, 1)}[key]
        b.inputs['Metallic'].default_value = 0.0 if key == 'cloth' else 0.8
        b.inputs['Roughness'].default_value = 0.4
    return m


def make_hp(lp, coll, mats, extra=None):
    key = lp['mat']
    me = lp.data.copy(); me.name = 'HP_' + lp.name
    for a in ('sharp_edge', 'sharp_face'):
        if me.attributes.get(a) is not None:
            me.attributes.remove(me.attributes[a])
    me.materials.clear(); me.materials.append(hp_material(key, mats))
    ob = bpy.data.objects.new('HP_' + lp.name, me)
    coll.objects.link(ob)
    L = hp_level(lp)
    if key != 'glow' and not lp['part'].startswith('Down'):
        bv = ob.modifiers.new('Bevel', 'BEVEL')
        bv.width = 0.008 if key != 'feather' else 0.004
        bv.segments = 2; bv.limit_method = 'ANGLE'; bv.angle_limit = rad(40); bv.use_clamp_overlap = True; bv.harden_normals = False
    sd = ob.modifiers.new('Subdivision', 'SUBSURF')
    sd.levels = min(L, 2); sd.render_levels = L; sd.quality = 3; sd.uv_smooth = 'PRESERVE_BOUNDARIES'
    if key in BAKED:
        dp = ob.modifiers.new('Displace', 'DISPLACE')
        dp.texture = height_texture(key); dp.texture_coords = 'UV'; dp.uv_layer = 'UVMap'
        dp.strength = DISP_RANGE; dp.mid_level = 0.5; dp.direction = 'NORMAL'
    ob['mat'] = key; ob['side'] = lp['side']; ob['lp'] = lp.name; ob['hp_level'] = L
    out = [ob]
    if extra is not None and len(extra.f):
        rm = bpy.data.meshes.new('HP_%s_Rivets' % lp.name)
        rm.from_pydata([tuple(v) for v in extra.v], [], [list(f) for f in extra.f])
        rm.polygons.foreach_set('use_smooth', np.ones(len(rm.polygons), bool))
        rm.materials.append(hp_material(key, mats))
        ro = bpy.data.objects.new('HP_%s_Rivets' % lp.name, rm)
        coll.objects.link(ro)
        s = ro.modifiers.new('Subdivision', 'SUBSURF'); s.levels = 1; s.render_levels = 2 if lp['side'] != 'R' else 1
        ro['mat'] = key; ro['side'] = lp['side']; ro['lp'] = lp.name; ro['hp_level'] = s.render_levels
        out.append(ro)
    return out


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
# Main (stage 1)
# ---------------------------------------------------------------------------------------------
def collection(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c


def parts_objects(side=None, mat=None):
    out = []
    for o in bpy.data.collections['Boss_Parts'].objects:
        if o.type != 'MESH':
            continue
        if side is not None and o['side'] not in side:
            continue
        if mat is not None and o['mat'] != mat:
            continue
        out.append(o)
    return sorted(out, key=lambda o: o.name)


def tri_stats(objs):
    st = {}
    for o in objs:
        me = o.data; me.calc_loop_triangles()
        st[o['mat']] = st.get(o['mat'], 0) + len(me.loop_triangles)
    return st


def main():
    import time
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)
    mats = build_materials()
    col_rig = collection('Boss_Rig'); col_parts = collection('Boss_Parts'); col_hp = collection('Boss_HighPoly')
    arm = build_armature(col_rig)
    build_parts()
    lps = []; hp_extra = {}
    for p in PARTS:
        ob = make_lp(p, col_parts, mats)
        lps.append(ob)
        if p['hp'] is not None:
            hp_extra[ob.name] = p['hp']
    print('[boss] low-poly parts %d  (%.1fs)' % (len(lps), time.time() - t0))
    for key in BAKED:
        objs = [o for o in lps if o['mat'] == key and not o['explicit']]
        if objs:
            unwrap(objs, ATLAS[key])
    print('[boss] atlases unwrapped (%.1fs)' % (time.time() - t0))
    for ob in list(lps):
        if ob['side'] == 'L':
            r = mirror_lp(ob, col_parts); lps.append(r)
            if ob.name in hp_extra:
                hp_extra[r.name] = hp_extra[ob.name].mirrored()
    for ob in lps:
        ob.parent = arm
        m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    for key in BAKED:
        D = compute_design(key, [o for o in lps if o['mat'] == key and o['side'] != 'R'])
        write_height(key, D)
        print('[boss] %s design: texel %.1f mm, decals %s (%.1fs)' % (key, D['texel'] * 1000, D.get('decals'), time.time() - t0))
    nhp = 0
    for ob in lps:
        nhp += len(make_hp(ob, col_hp, mats, hp_extra.get(ob.name)))
    col_hp.hide_viewport = True   # heavy: enable the collection's viewport toggle to inspect/edit the high-poly
    build_actions(arm)
    st = tri_stats(lps)
    print('[boss] parts=%d hp=%d tris=%d %s bones=%d' % (len(lps), nhp, sum(st.values()), st, len(BONES)))
    scene.frame_start = 1; scene.frame_end = 121
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH, relative_remap=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_mainfile()
    print('[boss] saved %s (%.1fs). Next: blender -b blender/boss.blend -P blender/bake_boss.py' % (BLEND_PATH, time.time() - t0))


if __name__ == '__main__':
    main()
