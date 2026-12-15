"""Boss v2 candidate A -- "faithful": 까치의 수호신, a direct 3D translation of user_boss_magpie_concept.webp.

A tall slender magpie deity: white bird-skull mask with a long dark beak, plum-blossom hairpin crown with bells and
red cords, black feathered neck, white scapular mantle, layered robes (black outer robe with gold-embroidered borders
and wide sleeves, ivory pleated under-robe, crimson sash with knotted tassels and bells), long black clawed hands
with gold talons, bird feet, a long iridescent tail sweeping the ground, a thin gold ring halo framing a black sun.

Reproducible build:  blender -b --factory-startup --python blender/boss_v2/A/build_A.py
Writes blender/boss_v2/A/boss_A.blend next to this script.

Everything is procedural (parametric cloth/plate surfaces -> Solidify -> Bevel -> smooth-by-angle, swept relief,
generated feathers with real rachis and barbs), so every part has its own thickness, edge treatment and attachment.
Units: metres. Boss faces -Y, feet on z=0. Collection BOSS_V2 holds the boss; FOCUS_* empties live outside it.
Death -> magpie: object keyframes, markers death_1..death_4 (frame 1 = intact standing pose).
"""
import bpy, math, random, os, sys
from math import sin, cos, pi, radians, sqrt, atan2, exp
from mathutils import Vector, Matrix, Euler, Quaternion, noise

V = Vector
HERE = os.path.dirname(os.path.abspath(__file__))
OUTBLEND = os.path.join(HERE, 'boss_A.blend')

# ------------------------------------------------------------------------------------------------ scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for m in list(bpy.data.meshes):
    bpy.data.meshes.remove(m)
scn = bpy.context.scene
scn.unit_settings.system = 'METRIC'

ROOT = bpy.data.collections.new('BOSS_V2'); scn.collection.children.link(ROOT)
COLS = {}
def col(name):
    if name not in COLS:
        c = bpy.data.collections.new('A_' + name); ROOT.children.link(c); COLS[name] = c
    return COLS[name]

def clamp(x, a=0.0, b=1.0): return a if x < a else b if x > b else x
def smooth(a, b, x):
    t = clamp((x - a) / (b - a)) if b != a else (1.0 if x >= a else 0.0)
    return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t

# ------------------------------------------------------------------------------------------------ materials
MATS = {}
def material(name, rgb, metal=0.0, rough=0.5, bump=None):
    """Principled material carrying intended look values (for the later material pass) plus a procedural bump
    (kept by the clay harness as the Normal input)."""
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*rgb, 1); p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if bump:
        kind, scale, strength, dist = bump
        tc = nt.nodes.new('ShaderNodeTexCoord')
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = strength
        bp.inputs['Distance'].default_value = dist
        if kind == 'hammer':
            t = nt.nodes.new('ShaderNodeTexVoronoi'); t.inputs['Scale'].default_value = scale
            t.feature = 'SMOOTH_F1'
            nt.links.new(tc.outputs['Object'], t.inputs['Vector']); nt.links.new(t.outputs['Distance'], bp.inputs['Height'])
        elif kind == 'weave':
            t1 = nt.nodes.new('ShaderNodeTexWave'); t1.inputs['Scale'].default_value = scale
            t1.wave_type = 'BANDS'; t1.bands_direction = 'X'
            t2 = nt.nodes.new('ShaderNodeTexWave'); t2.inputs['Scale'].default_value = scale
            t2.wave_type = 'BANDS'; t2.bands_direction = 'Y'
            mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MULTIPLY'
            nt.links.new(tc.outputs['UV'], t1.inputs['Vector']); nt.links.new(tc.outputs['UV'], t2.inputs['Vector'])
            nt.links.new(t1.outputs['Fac'], mx.inputs[0]); nt.links.new(t2.outputs['Fac'], mx.inputs[1])
            nt.links.new(mx.outputs[0], bp.inputs['Height'])
        elif kind == 'barbs':
            t = nt.nodes.new('ShaderNodeTexWave'); t.inputs['Scale'].default_value = scale
            t.wave_type = 'BANDS'; t.bands_direction = 'Y'
            nt.links.new(tc.outputs['UV'], t.inputs['Vector']); nt.links.new(t.outputs['Fac'], bp.inputs['Height'])
        else:  # pores / grain
            t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale
            t.inputs['Detail'].default_value = 8
            nt.links.new(tc.outputs['Object'], t.inputs['Vector']); nt.links.new(t.outputs['Fac'], bp.inputs['Height'])
        nt.links.new(bp.outputs['Normal'], p.inputs['Normal'])
    MATS[name] = m
    return m

M_ARMOR = material('A_armor_blueblack', (0.035, 0.045, 0.07), 1.0, 0.38, ('hammer', 22.0, 0.12, 0.004))
M_BRASS = material('A_gold_oldbrass', (0.42, 0.30, 0.12), 1.0, 0.35, ('grain', 60.0, 0.05, 0.002))
M_GILT = material('A_gold_leaf', (0.75, 0.55, 0.22), 1.0, 0.25, ('grain', 90.0, 0.03, 0.001))
M_BRONZE = material('A_bronze_oxidized', (0.22, 0.20, 0.13), 1.0, 0.5, ('grain', 40.0, 0.08, 0.003))
M_IRON = material('A_iron_dark', (0.05, 0.05, 0.055), 1.0, 0.5, ('hammer', 40.0, 0.1, 0.002))
M_LEATHER = material('A_leather', (0.09, 0.05, 0.035), 0.0, 0.6, ('pores', 180.0, 0.25, 0.002))
M_CLOTH = material('A_crimson_cloth', (0.35, 0.025, 0.035), 0.0, 0.8, ('weave', 220.0, 0.25, 0.002))
M_EMBROID = material('A_gold_thread', (0.6, 0.42, 0.15), 0.8, 0.45, ('weave', 600.0, 0.2, 0.001))
M_FBLACK = material('A_feather_black', (0.01, 0.012, 0.02), 0.0, 0.4, ('barbs', 0.0, 0.0, 0.001))
M_FWHITE = material('A_feather_white', (0.85, 0.84, 0.8), 0.0, 0.55, None)
M_FIRID = material('A_feather_iridescent', (0.02, 0.06, 0.08), 0.0, 0.3, None)
M_DARK = material('A_under_dark', (0.02, 0.02, 0.025), 0.0, 0.7, ('pores', 50.0, 0.2, 0.004))
M_EYE = material('A_magpie_eye', (0.01, 0.01, 0.01), 0.0, 0.1, None)
M_BEAK = material('A_magpie_beak', (0.02, 0.02, 0.02), 0.0, 0.35, None)

# ------------------------------------------------------------------------------------------------ smoothing GN
def smooth_group():
    ng = bpy.data.node_groups.get('A_SmoothByAngle')
    if ng: return ng
    ng = bpy.data.node_groups.new('A_SmoothByAngle', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    s = ng.interface.new_socket('Angle', in_out='INPUT', socket_type='NodeSocketFloat'); s.default_value = radians(42)
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput')
    ea = ng.nodes.new('GeometryNodeInputMeshEdgeAngle')
    cmp = ng.nodes.new('FunctionNodeCompare'); cmp.data_type = 'FLOAT'; cmp.operation = 'LESS_THAN'
    sf = ng.nodes.new('GeometryNodeSetShadeSmooth'); sf.domain = 'FACE'
    se = ng.nodes.new('GeometryNodeSetShadeSmooth'); se.domain = 'EDGE'
    L = ng.links.new
    L(gi.outputs['Geometry'], sf.inputs['Geometry'])
    sf.inputs['Shade Smooth'].default_value = True
    L(sf.outputs['Geometry'], se.inputs['Geometry'])
    L(ea.outputs['Unsigned Angle'], cmp.inputs[0]); L(gi.outputs['Angle'], cmp.inputs[1])
    L(cmp.outputs['Result'], se.inputs['Shade Smooth'])
    L(se.outputs['Geometry'], go.inputs['Geometry'])
    return ng

def add_smooth(o, ang=42):
    m = o.modifiers.new('SmoothByAngle', 'NODES'); m.node_group = smooth_group()
    for it in m.node_group.interface.items_tree:
        if getattr(it, 'name', '') == 'Angle' and it.in_out == 'INPUT':
            m[it.identifier] = radians(ang)

# ------------------------------------------------------------------------------------------------ mesh builder
class MB:
    """Accumulates vertices / faces / per-face UVs, then makes one object."""
    def __init__(s): s.v = []; s.f = []; s.uv = []
    def add(s, verts, faces, uvs=None, M=None):
        o = len(s.v)
        if M is not None:
            verts = [M @ V(p) for p in verts]
            if M.to_3x3().determinant() < 0:
                faces = [tuple(reversed(fc)) for fc in faces]
                if uvs: uvs = [tuple(reversed(u)) for u in uvs]
        s.v.extend(V(p) for p in verts)
        for i, fc in enumerate(faces):
            s.f.append(tuple(x + o for x in fc))
            s.uv.append(uvs[i] if uvs else tuple((0.0, 0.0) for _ in fc))
    def merge(s, other, M=None):
        s.add(other.v, other.f, other.uv, M)
    def tris(s): return sum(len(f) - 2 for f in s.f)
    def obj(s, name, mat, collection, smooth_ang=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in s.v], [], s.f)
        if s.f:
            uvl = me.uv_layers.new(name='UVMap')
            flat = [c for fu in s.uv for uv in fu for c in uv]
            if len(flat) == len(me.loops) * 2:
                uvl.data.foreach_set('uv', flat)
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me); collection.objects.link(o)
        if smooth_ang is not None: add_smooth(o, smooth_ang)
        return o

def grid(f, nu, nv, cu=False, cv=False, flip=False, mask=None):
    cols = nu if cu else nu + 1; rows = nv if cv else nv + 1
    verts = [f(i / nu, j / nv) for j in range(rows) for i in range(cols)]
    faces = []; uvs = []
    for j in range(nv):
        for i in range(nu):
            if mask is not None and not mask(i, j): continue
            i1 = (i + 1) % cols if cu else i + 1; j1 = (j + 1) % rows if cv else j + 1
            fc = (j * cols + i, j * cols + i1, j1 * cols + i1, j1 * cols + i)
            uv = ((i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv))
            if flip: fc = fc[::-1]; uv = uv[::-1]
            faces.append(fc); uvs.append(uv)
    return verts, faces, uvs

class Surf:
    """Parametric surface f(u,v), u,v in [0,1]. Normal = du x dv (or flipped)."""
    def __init__(s, f, flip=False): s.f = f; s.flip = flip
    def P(s, u, v): return s.f(u, v)
    def N(s, u, v, e=1e-3):
        du = s.f(u + e, v) - s.f(u - e, v); dv = s.f(u, v + e) - s.f(u, v - e)
        n = du.cross(dv)
        if n.length < 1e-12: n = V((0, 0, 1))
        n.normalize()
        return -n if s.flip else n
    def frame(s, u, v, e=1e-3):
        p = s.f(u, v); n = s.N(u, v, e)
        tu = (s.f(u + e, v) - s.f(u - e, v)); lu = tu.length / (2 * e)
        tv = (s.f(u, v + e) - s.f(u, v - e)); lv = tv.length / (2 * e)
        return p, n, tu.normalized(), tv.normalized(), lu, lv
    def at(s, u, v, h=0.0): return s.f(u, v) + s.N(u, v) * h

def deform(surf, amp=0.004, freq=3.0, dents=(), seed=0):
    """Hand-made irregularity: low-frequency waviness plus local dents (u,v,radius_m,depth_m)."""
    base = surf; off = V((seed * 7.31, seed * 3.17, seed * 1.93))
    def f(u, v):
        p = base.f(u, v); n = base.N(u, v)
        d = amp * noise.noise(p * freq + off)
        for (du, dv, r, dep) in dents:
            q = base.f(du, dv); dd = (p - q).length_squared
            d -= dep * exp(-dd / (r * r))
        return p + n * d
    return Surf(f, base.flip)

def ring_pts(c, ax1, ax2, r1, r2, n, a0=0.0, a1=2 * pi, closed=True):
    m = n if closed else n + 1
    return [c + ax1 * (r1 * cos(a0 + (a1 - a0) * i / n)) + ax2 * (r2 * sin(a0 + (a1 - a0) * i / n)) for i in range(m)]

def loft(rings, closed=True, cap0=False, cap1=False, flip=False):
    """rings: list of equal-length point lists."""
    n = len(rings[0]); verts = [p for r in rings for p in r]; faces = []; uvs = []
    nr = len(rings)
    for j in range(nr - 1):
        for i in range(n if closed else n - 1):
            i1 = (i + 1) % n
            fc = (j * n + i, j * n + i1, (j + 1) * n + i1, (j + 1) * n + i)
            uv = ((i / n, j / (nr - 1)), ((i + 1) / n, j / (nr - 1)), ((i + 1) / n, (j + 1) / (nr - 1)), (i / n, (j + 1) / (nr - 1)))
            if flip: fc = fc[::-1]; uv = uv[::-1]
            faces.append(fc); uvs.append(uv)
    for (cap, j, rev) in ((cap0, 0, True), (cap1, nr - 1, False)):
        if not cap: continue
        c = sum(rings[j], V()) / n; ci = len(verts); verts.append(c)
        for i in range(n if closed else n - 1):
            i1 = (i + 1) % n
            fc = (j * n + i, j * n + i1, ci)
            if rev != flip: fc = fc[::-1]
            faces.append(fc); uvs.append(((0, 0), (0, 0), (0, 0)))
    return verts, faces, uvs

def frames_along(pts, ups):
    out = []; n = len(pts)
    for i in range(n):
        a = pts[max(i - 1, 0)]; b = pts[min(i + 1, n - 1)]
        t = (b - a); t = t.normalized() if t.length > 1e-9 else V((0, 0, 1))
        u = ups[i] - t * ups[i].dot(t)
        if u.length < 1e-9: u = t.orthogonal()
        u.normalize(); out.append((t, u, t.cross(u)))
    return out

def sweep(pts, ups, prof, prof_closed=True, scales=None, cap=False):
    """Sweep a 2D profile (x along side, y along up) along pts. Returns verts, faces, uvs."""
    fr = frames_along(pts, ups); rings = []
    for i, p in enumerate(pts):
        t, u, b = fr[i]; sc = scales[i] if scales else 1.0
        rings.append([p + b * (x * sc) + u * (y * sc) for (x, y) in prof])
    return loft(rings, closed=prof_closed, cap0=cap, cap1=cap)

def circle_prof(r, n=6, sy=1.0): return [(r * cos(2 * pi * i / n), r * sy * sin(2 * pi * i / n)) for i in range(n)]
def bead_prof(w, h, d=None):
    d = d if d is not None else h * 0.6
    return [(w * 0.5, -d), (w * 0.5, h * 0.25), (w * 0.38, h * 0.75), (w * 0.15, h), (-w * 0.15, h), (-w * 0.38, h * 0.75),
            (-w * 0.5, h * 0.25), (-w * 0.5, -d)]
def strap_prof(w, h):
    return [(w * 0.5, -h * 0.5), (w * 0.5, h * 0.35), (w * 0.42, h * 0.5), (-w * 0.42, h * 0.5), (-w * 0.5, h * 0.35), (-w * 0.5, -h * 0.5)]

def dome(c, n, r, h, seg=10, rings=4, flange=0.0):
    """Rivet / boss: domed head on surface point c with normal n."""
    t = n.orthogonal().normalized(); b = n.cross(t)
    rs = []
    if flange > 0:
        rs.append(ring_pts(c - n * h * 0.3, t, b, r * (1 + flange), r * (1 + flange), seg))
        rs.append(ring_pts(c + n * h * 0.12, t, b, r * (1 + flange), r * (1 + flange), seg))
        rs.append(ring_pts(c + n * h * 0.15, t, b, r, r, seg))
    else:
        rs.append(ring_pts(c - n * h * 0.3, t, b, r, r, seg))
    for k in range(1, rings + 1):
        a = (pi / 2) * k / (rings + 0.6)
        rs.append(ring_pts(c + n * (h * 0.15 + h * 0.85 * sin(a)), t, b, r * cos(a), r * cos(a), seg))
    return loft(rs, closed=True, cap1=True)

def ellipsoid(c, ax, ay, az, nu=10, nv=6, M=None):
    def f(u, v):
        th = 2 * pi * u; ph = pi * (v - 0.5)
        p = V((ax * cos(ph) * cos(th), ay * cos(ph) * sin(th), az * sin(ph)))
        return p
    vs, fs, uvs = grid(f, nu, nv, cu=True)
    if M is not None: vs = [M @ p for p in vs]
    return [c + p for p in vs], fs, uvs

def basis_M(x, y, z, o):
    M = Matrix.Identity(4)
    for i in range(3):
        M[i][0], M[i][1], M[i][2], M[i][3] = x[i], y[i], z[i], o[i]
    return M

def look_M(o, fwd, up):
    """Frame with +Y = fwd, +Z ~ up, at o."""
    y = fwd.normalized(); x = y.cross(up).normalized(); z = x.cross(y).normalized()
    return basis_M(x, y, z, o)

# ------------------------------------------------------------------------------------------------ modifiers
def plate_mods(o, th, bev=None, seg=3, ang=32, sub=0, smooth_ang=42):
    s = o.modifiers.new('Thickness', 'SOLIDIFY'); s.thickness = th; s.offset = -1.0
    s.use_even_offset = True; s.use_quality_normals = True; s.use_rim = True
    b = o.modifiers.new('EdgeBevel', 'BEVEL'); b.width = bev if bev else th * 0.38; b.segments = seg
    b.limit_method = 'ANGLE'; b.angle_limit = radians(ang); b.use_clamp_overlap = True
    b.miter_outer = 'MITER_ARC'
    if sub:
        d = o.modifiers.new('Sub', 'SUBSURF'); d.levels = sub; d.render_levels = sub
    add_smooth(o, smooth_ang)

PIECES = []   # (object, segment name) for the death animation
def reg(o, seg):
    o['seg'] = seg; PIECES.append((o, seg)); return o

def plate(name, surf, nu, nv, th, mat=None, seg='chest', cu=False, mask=None, bev=None, collection='armor', sub=0):
    vs, fs, uvs = grid(surf.f, nu, nv, cu=cu, flip=surf.flip, mask=mask)
    mb = MB(); mb.add(vs, fs, uvs)
    o = mb.obj(name, mat or M_ARMOR, col(collection))
    plate_mods(o, th, bev, sub=sub)
    return reg(o, seg)

def child_obj(mb, name, mat, parent, smooth_ang=50, collection=None):
    if not mb.f: return None
    o = mb.obj(name, mat, collection or parent.users_collection[0], smooth_ang=smooth_ang)
    o.parent = parent
    return o

# ------------------------------------------------------------------------------------------------ relief on surfaces
def smap(surf, u0, v0, x, y, h=0.0, fr=None):
    """Metric offset (x along u, y along v) from (u0,v0) mapped onto the surface, raised by h."""
    if fr is None: fr = surf.frame(u0, v0)
    p, n, tu, tv, lu, lv = fr
    u = u0 + x / max(lu, 1e-6); v = v0 + y / max(lv, 1e-6)
    return surf.at(u, v, h), surf.N(u, v)

def rot2(pts, a, s=1.0, ox=0.0, oy=0.0, mirror=False):
    ca, sa = cos(a), sin(a); out = []
    for (x, y) in pts:
        if mirror: x = -x
        out.append((ox + s * (x * ca - y * sa), oy + s * (x * sa + y * ca)))
    return out

def relief_line(mb, surf, u0, v0, pts2d, w, h, taper=True, sink=None):
    if len(pts2d) < 2: return
    fr = surf.frame(u0, v0)
    P = []; N = []
    for (x, y) in pts2d:
        p, n = smap(surf, u0, v0, x, y, 0.0, fr); P.append(p); N.append(n)
    sc = [1.0 - 0.55 * (i / (len(P) - 1)) ** 2 if taper else 1.0 for i in range(len(P))]
    vs, fs, uvs = sweep(P, N, bead_prof(w, h, sink), prof_closed=True, scales=sc, cap=True)
    mb.add(vs, fs, uvs)

def relief_dome(mb, surf, u0, v0, x, y, rx, ry, h, a=0.0, nr=4, ns=10, pinch=0.0):
    """A raised lens (petal, kernel, boss) lying on the surface."""
    fr = surf.frame(u0, v0); rings = []
    for k in range(nr + 1):
        rr = 1.0 - k / (nr + 0.0001) if k < nr else 0.0
        hh = h * sqrt(max(0.0, 1 - rr * rr)) - (h * 0.5 if k == 0 else 0.0)
        ring = []
        for i in range(ns):
            t = 2 * pi * i / ns
            px = rx * rr * cos(t) * (1 - pinch * max(0.0, cos(t)) ** 4); py = ry * rr * sin(t)
            q = rot2([(px, py)], a, 1.0, x, y)[0]
            ring.append(smap(surf, u0, v0, q[0], q[1], hh, fr)[0])
        rings.append(ring)
    vs, fs, uvs = loft(rings, closed=True, cap1=True); mb.add(vs, fs, uvs)

def spiral(cx, cy, r0, turns, d=1, a0=0.0, n=28, shrink=0.78):
    return [(cx + r0 * (1 - shrink * t) * cos(a0 + d * 2 * pi * turns * t), cy + r0 * (1 - shrink * t) * sin(a0 + d * 2 * pi * turns * t))
            for t in (i / (n - 1) for i in range(n))]

def cloud_motif(s):
    """Korean cloud scroll (운문): twin spirals under a lobed crown and a long trailing tail. Unit ~ s metres."""
    A = spiral(0, 0, 0.32 * s, 1.45, 1, -pi / 2)
    B = spiral(0.62 * s, 0.05 * s, 0.24 * s, 1.3, -1, -pi / 2 - 0.3)
    crown = [(0.32 * s * cos(a), 0.32 * s * sin(a) + 0.02 * s) for a in [(-0.5 + 1.0 * i / 10) * pi for i in range(11)]]
    crown = [(x * 1.0, y) for (x, y) in reversed(crown)]
    top = [(lerp(-0.0, 0.62, t) * s, (0.36 + 0.22 * sin(pi * t)) * s) for t in [i / 12 for i in range(13)]]
    tail = [(-(0.05 + 1.25 * t) * s, (-0.32 - 0.18 * sin(pi * t * 1.4) + 0.1 * t) * s) for t in [i / 16 for i in range(17)]]
    lobe = [(0.62 * s + 0.24 * s * cos(a), 0.05 * s + 0.24 * s * sin(a)) for a in [(-0.5 + 1.0 * i / 10) * pi for i in range(11)]]
    return [A, B, top, tail, lobe]

def plum(mb, surf, u0, v0, x, y, r, h, a=0.0):
    for k in range(5):
        t = a + 2 * pi * k / 5
        relief_dome(mb, surf, u0, v0, x + r * 0.55 * cos(t), y + r * 0.55 * sin(t), r * 0.5, r * 0.44, h, t, pinch=0.25)
    relief_dome(mb, surf, u0, v0, x, y, r * 0.22, r * 0.22, h * 1.5)
    for k in range(8):
        t = a + 2 * pi * k / 8 + 0.3
        relief_dome(mb, surf, u0, v0, x + r * 0.36 * cos(t), y + r * 0.36 * sin(t), r * 0.06, r * 0.06, h * 1.7, nr=2, ns=6)

def barley(mb, surf, u0, v0, x, y, L, a, h, bend=0.25, mirror=False):
    """Barley ear: stem, alternating kernels, long awns."""
    sgn = -1 if mirror else 1
    stem = [(0.0, 0.0)]
    for i in range(1, 13):
        t = i / 12; stem.append((sgn * bend * L * t * t, L * t))
    stem = rot2(stem, a, 1.0, x, y)
    relief_line(mb, surf, u0, v0, stem, L * 0.035, h * 0.7)
    nk = 7
    for k in range(nk):
        t = 0.42 + 0.55 * k / nk
        bx, by = sgn * bend * L * t * t, L * t
        for side in (-1, 1):
            ka = a + side * 0.55 + sgn * bend * 0.8 * t
            kx, ky = rot2([(bx + side * L * 0.04, by + L * 0.02)], a, 1.0, x, y)[0]
            relief_dome(mb, surf, u0, v0, kx, ky, L * 0.032, L * 0.075, h, ka + pi / 2, nr=3, ns=8)
            aw = [(bx + side * L * 0.05 + side * L * 0.25 * q * sin(0.45), by + L * 0.06 + L * 0.28 * q) for q in (0, 0.5, 1.0)]
            relief_line(mb, surf, u0, v0, rot2(aw, a, 1.0, x, y), L * 0.008, h * 0.45)

def cloud(mb, surf, u0, v0, x, y, s, a=0.0, w=None, h=None, mirror=False):
    w = w or s * 0.07; h = h or s * 0.045
    for pl in cloud_motif(s):
        relief_line(mb, surf, u0, v0, rot2(pl, a, 1.0, x, y, mirror), w, h, taper=False)

def edge_curve(surf, uv_list, h):
    P = []; N = []
    for (u, v) in uv_list:
        P.append(surf.at(u, v, h)); N.append(surf.N(u, v))
    return P, N

def rolled_edge(mb, surf, uv_list, th, r=None, closed=False):
    r = r or th * 1.05
    P, N = edge_curve(surf, uv_list, -th * 0.5 + r * 0.45)
    vs, fs, uvs = sweep(P, N, circle_prof(r, 8), prof_closed=True, cap=not closed)
    if closed:
        # weld start/end by looping the last ring onto the first
        pass
    mb.add(vs, fs, uvs)

def band(mb, surf, uv_list, w, h):
    P, N = edge_curve(surf, uv_list, 0.0)
    vs, fs, uvs = sweep(P, N, strap_prof(w, h * 2) if False else bead_prof(w, h, h), prof_closed=True, cap=True)
    mb.add(vs, fs, uvs)

def flat_band(mb, surf, uv_list, w, h):
    P, N = edge_curve(surf, uv_list, h * 0.5)
    vs, fs, uvs = sweep(P, N, strap_prof(w, h * 1.6), prof_closed=True, cap=True)
    mb.add(vs, fs, uvs)

def rivet(mb, surf, u, v, r, h=None, flange=0.35):
    h = h or r * 0.7
    vs, fs, uvs = dome(surf.at(u, v, 0.0), surf.N(u, v), r, h, flange=flange); mb.add(vs, fs, uvs)

def uline(u0, u1, v, n): return [(lerp(u0, u1, i / n), v) for i in range(n + 1)]
def vline(u, v0, v1, n): return [(u, lerp(v0, v1, i / n)) for i in range(n + 1)]

# ------------------------------------------------------------------------------------------------ feathers
def feather(L, W, rng, sp=None, t0=0.12, curve=-0.25, side_curve=0.0, twist=0.0, cup=0.18, asym=0.0, notch=0.0,
            tipr=0.6, splits=0, ragged=0.0, down=True, barb_seg=3, gap=0.16, angle=(62, 34), curl=0.10, path=None,
            rachis=1.0, droop=0.0, vane=True, vane_frac=0.8):
    """One unique feather in local space: calamus at origin, rachis along +Y, vane across X, dorsal +Z.
    Real geometry: tapered rachis tube, individual barb ribbons with gaps, splits (V gaps), ragged/missing barbs,
    afterfeather down at the base."""
    mb = MB()
    sp = sp or max(W * 0.06, 0.004)
    nr = max(10, min(60, int(L / (W * 0.18))))
    if path is None:
        pts = []; SS = []; DD = []
        p = V((0, 0, 0)); d = V((0, 1, 0)); s = V((1, 0, 0))
        for i in range(nr + 1):
            pts.append(p.copy()); SS.append(s.copy()); DD.append(d.copy())
            r1 = Matrix.Rotation(curve / nr, 3, s)
            d = r1 @ d
            u = s.cross(d)
            r2 = Matrix.Rotation(side_curve / nr, 3, u); d = r2 @ d; s = r2 @ s
            r3 = Matrix.Rotation(twist / nr, 3, d); s = r3 @ s
            s = (s - d * s.dot(d)).normalized()
            p = p + d * (L / nr)
    else:
        pts, SS = path; nr = len(pts) - 1
        DD = [((pts[min(i + 1, nr)] - pts[max(i - 1, 0)]).normalized()) for i in range(nr + 1)]
    def at(t):
        t = clamp(t, 0.0, 1.0) * nr; i = min(int(t), nr - 1); f = t - i
        p = pts[i].lerp(pts[i + 1], f); s = SS[i].lerp(SS[i + 1], f); d = DD[i].lerp(DD[i + 1], f).normalized()
        s = (s - d * s.dot(d)).normalized(); u = s.cross(d)
        return p, s, d, u
    def wprof(t, side):
        if t < t0 or t > 1: return 0.0
        a = smooth(t0, t0 + 0.14, t)
        tt = 1 - tipr * 0.42
        b = sqrt(max(0.0, 1 - ((t - tt) / (1 - tt)) ** 2)) if t > tt else 1.0
        w = W * 0.5 * (1 + asym * side) * a * b
        if notch and side < 0: w *= 1 - notch * smooth(0.5, 0.62, t)
        return w
    # rachis
    rr0 = max(W * 0.03, L * 0.0045) * rachis
    rings = []; ups = []
    for i in range(nr + 1):
        t = i / nr; p, s, d, u = at(t)
        r = rr0 * (1.15 - 1.0 * t) + rr0 * 0.08
        rings.append([p + s * (r * cos(a)) + u * (r * 0.8 * sin(a) + r * 0.25) for a in [2 * pi * k / 6 for k in range(6)]])
    vs, fs, uvs = loft(rings, closed=True, cap1=True); mb.add(vs, fs, uvs)
    # barbs
    nb = max(6, int(L * (1 - t0) / sp))
    for side in (-1, 1):
        split_at = [rng.randint(int(nb * 0.25), int(nb * 0.9)) for _ in range(splits)]
        for k in range(nb):
            te = t0 + 0.03 + (1 - t0 - 0.03) * (k + 0.5) / nb
            q = (te - t0) / (1 - t0)
            al = radians(lerp(angle[0], angle[1], q ** 0.7)) * (1 - 0.3 * smooth(0.85, 1.0, te)) + rng.uniform(-0.03, 0.03)
            al = clamp(al, radians(22), radians(80))
            lat_t = wprof(te, side)
            if lat_t <= 0: continue
            F = lat_t / max(1e-3, sin(al)) * cos(al)
            tk = max(te - F / L, t0 * 0.9)
            for sa in split_at:
                m = 6
                if abs(k - sa) < m:
                    f = (1 - abs(k - sa) / m) ** 0.7
                    al += (0.22 if k < sa else -0.16) * f
            al = clamp(al, radians(12), radians(85))
            ell = lat_t / max(sin(al), 0.1)
            if ragged and rng.random() < ragged * (0.3 + q):
                ell *= rng.uniform(0.35, 0.85)
            if ell < sp * 0.8: continue
            wb = sp * (1 - gap)
            rowA = []; rowB = []
            zj = rng.uniform(-1, 1) * sp * 0.15
            for j in range(barb_seg + 1):
                fr = j / barb_seg
                lat = ell * sin(al) * fr
                fwd = ell * cos(al) * fr + curl * ell * fr * fr
                p, s, d, u = at(tk + fwd / L)
                z = -cup * W * 0.5 * (lat / max(W * 0.5, 1e-6)) ** 2 + zj * fr - droop * lat * fr
                base = p + s * (side * (lat + rr0 * 0.6)) + u * (z + rr0 * 0.3)
                wj = wb * (1 - 0.35 * fr)
                rowA.append(base); rowB.append(base + d * wj)
            vsb = rowA + rowB; n1 = barb_seg + 1
            fsb = [(j, j + 1, n1 + j + 1, n1 + j) if side > 0 else (j, n1 + j, n1 + j + 1, j + 1) for j in range(barb_seg)]
            uvb = [((0.5 + side * 0.5 * j / barb_seg, tk), (0.5 + side * 0.5 * (j + 1) / barb_seg, tk), (0.5 + side * 0.5 * (j + 1) / barb_seg, tk + 0.01), (0.5 + side * 0.5 * j / barb_seg, tk + 0.01)) for j in range(barb_seg)]
            mb.add(vsb, fsb, uvb)
        if vane:
            # closed (zipped) vane under the barbs so the feather reads solid; open at splits, barb tips stay a fringe
            nvv = max(6, min(40, int(L / (W * 0.25))))
            split_t = [t0 + 0.03 + (1 - t0 - 0.03) * (sa + 0.5) / nb for sa in split_at]
            rowsv = []
            for i in range(nvv + 1):
                t = t0 + (1 - t0) * i / nvv
                p, s_, d, u = at(t)
                w = wprof(min(t, 0.999), side) * vane_frac
                row = []
                for j in range(4):
                    lat = w * j / 3
                    z = -cup * W * 0.5 * (lat / max(W * 0.5, 1e-6)) ** 2 - droop * lat
                    row.append(p + s_ * (side * (lat + rr0 * 0.5)) + u * (z + rr0 * 0.3 - sp * 0.12))
                rowsv.append(row)
            vsv = [q for r_ in rowsv for q in r_]; fsv = []; uvv = []
            for i in range(nvv):
                t = t0 + (1 - t0) * (i + 0.5) / nvv
                for j in range(3):
                    if j > 0 and any(abs(t - st) < 3.5 * sp / L + 0.01 for st in split_t): continue
                    a = i * 4 + j; fc = (a, a + 1, a + 5, a + 4) if side > 0 else (a, a + 4, a + 5, a + 1)
                    fsv.append(fc); uvv.append(((0.5, t),) * 4)
            mb.add(vsv, fsv, uvv)
        if down:
            for k in range(7):
                tk = t0 * rng.uniform(0.35, 1.0)
                p, s, d, u = at(tk)
                al = rng.uniform(0.6, 1.4); ell = W * rng.uniform(0.18, 0.4)
                pts2 = []
                for j in range(5):
                    fr = j / 4
                    wob = sin(fr * 3 + k) * ell * 0.15
                    pts2.append(p + s * (side * ell * sin(al) * fr) + d * (ell * cos(al) * fr + wob) + u * (ell * 0.25 * fr * rng.uniform(-1, 1)))
                vs2 = pts2 + [q + d * sp * 0.5 for q in pts2]
                fs2 = [(j, j + 1, 6 + j, 5 + j) for j in range(4)]
                mb.add(vs2, fs2)
    return mb

def tuft(mb, root, dirv, upv, n, L, W, rng, spread=0.45, curve=-0.4, sp=None, M=None):
    """Feathers forced out through a seam: fanning, varied length, roots hidden under the plate edge."""
    dirv = dirv.normalized()
    side = dirv.cross(upv).normalized()
    for i in range(n):
        a = (i / max(n - 1, 1) - 0.5) * 2 * spread + rng.uniform(-0.12, 0.12)
        e = rng.uniform(-0.25, 0.35)
        d = (dirv + side * a + upv * e).normalized()
        o = root + side * (a * L * 0.35) + upv * rng.uniform(-0.03, 0.03) * L
        ll = L * rng.uniform(0.6, 1.15); ww = W * rng.uniform(0.8, 1.15)
        f = feather(ll, ww, rng, sp=sp or ww * 0.07, curve=curve * rng.uniform(0.5, 1.3), side_curve=rng.uniform(-0.3, 0.3),
                    twist=rng.uniform(-0.4, 0.4), tipr=rng.uniform(0.6, 1.0), asym=rng.uniform(-0.1, 0.1),
                    splits=rng.choice((0, 0, 1)), ragged=rng.uniform(0.0, 0.2), barb_seg=2, down=False, angle=(55, 38))
        up2 = (upv - d * upv.dot(d)).normalized()
        Mf = look_M(o, d, up2) @ Matrix.Rotation(rng.uniform(-0.5, 0.5), 4, 'Y')
        mb.merge(f, Mf if M is None else M @ Mf)

def sgnpow(x, p): return math.copysign(abs(x) ** p, x)

def orient(surf, u, v, outward):
    """Return surf with normals flipped if needed so that N(u,v) points along `outward`."""
    if surf.N(u, v).dot(outward) < 0: return Surf(surf.f, not surf.flip)
    return surf


# ------------------------------------------------------------------------------------------------ the magpie (real size, ~0.5 m)
def magpie_mesh(rng, pose):
    """Eurasian magpie, local frame: faces +Y, up +Z, origin at the body centre. pose: 'emerge' | 'flight'."""
    body = MB(); wf = MB(); wfw = MB(); tl = MB(); bk = MB(); ey = MB(); lg = MB()
    secs = [(-0.105, 0.020, 0.018, 0.012), (-0.08, 0.036, 0.034, 0.006), (-0.04, 0.052, 0.055, 0.0), (0.0, 0.060, 0.064, -0.004),
            (0.04, 0.056, 0.060, 0.002), (0.075, 0.040, 0.042, 0.018), (0.095, 0.034, 0.036, 0.030), (0.12, 0.033, 0.034, 0.042),
            (0.142, 0.027, 0.028, 0.045), (0.156, 0.014, 0.016, 0.044)]
    if pose == 'flight':
        secs = [(y, w * 0.95, h * 0.9, z * 0.4 + (0.0 if y < 0.07 else -0.01)) for (y, w, h, z) in secs]
    rings = []
    for (y, w, h, z) in secs:
        ring = []
        for i in range(20):
            a = 2 * pi * i / 20
            # slightly flattened back, fuller breast; feather-tract ripples
            rr = 1 + 0.03 * sin(a * 7 + y * 90)
            ring.append(V((w * sin(a) * rr, y, z + h * cos(a) * (1.0 if cos(a) > 0 else 1.1) * rr)))
        rings.append(ring)
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); body.add(vs, fs, uvs)
    # contour feathers layered over the back and breast (real geometry shingles)
    for row in range(5):
        for i in range(9):
            a = (i / 8 - 0.5) * 2.4
            y = 0.06 - row * 0.03
            for top in (1, -1):
                base = V((0.05 * sin(a), y, (0.05 * cos(a)) * top))
                d = V((0, -1, -0.15 * top)).normalized()
                up = V((sin(a), 0, cos(a) * top)).normalized()
                f = feather(0.05, 0.026, rng, sp=0.003, t0=0.15, curve=-0.4, tipr=1.0, angle=(60, 45), barb_seg=2, down=False, cup=0.3)
                (body if top > 0 else body).merge(f, look_M(base + up * 0.004, d, up))
    # beak: stout, slightly arched culmen
    br = []
    for i in range(9):
        t = i / 8
        w = 0.012 * (1 - t) ** 0.8 + 0.0008; h = 0.011 * (1 - t) ** 0.9 + 0.0008
        c = V((0, 0.15 + 0.042 * t, 0.042 - 0.008 * t * t))
        br.append([c + V((w * sin(a), 0, h * cos(a) + (h * 0.2 if cos(a) > 0.8 else 0))) for a in [2 * pi * j / 10 for j in range(10)]])
    vs, fs, uvs = loft(br, cap1=True); bk.add(vs, fs, uvs)
    for sx in (-1, 1):
        vs, fs, uvs = ellipsoid(V((sx * 0.022, 0.138, 0.052)), 0.005, 0.006, 0.006, 10, 6); ey.add(vs, fs, uvs)
    # wings
    for s in (-1, 1):
        if pose == 'flight':
            X = V((s * 1.0, -0.12, 0.28)).normalized(); Z = V((0, 0.1, 1)); root = V((s * 0.035, 0.05, 0.03))
        else:
            X = V((s * 0.42, -0.25, 0.87)).normalized(); Z = V((s * 0.6, 0.4, -0.2)); root = V((s * 0.04, 0.045, 0.035))
        Z = (Z - X * Z.dot(X)).normalized(); Y = Z.cross(X)
        if Y.y > 0: Y = -Y
        MWb = basis_M(X, Y, Z, root)
        LE = [V((0, 0, 0)), V((0.06, -0.004, 0)), V((0.13, 0.006, 0)), V((0.175, 0.02, 0))]
        def le(t):
            i = min(int(t), 2); f = t - i
            return LE[i].lerp(LE[i + 1], f)
        PL = [0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2, 0.19, 0.17, 0.12]
        for i in range(10):
            at = le(2.0 + i / 9); ang = radians(lerp(12, 70, i / 9))
            f = feather(PL[i], 0.032, rng, sp=0.0032, asym=0.3, notch=0.35 if i > 4 else 0, curve=-0.2, tipr=0.6, angle=(60, 32),
                        down=False, barb_seg=2, splits=1 if i == 6 else 0)
            M = MWb @ look_M(at + V((0, 0, -0.002 * i)), V((sin(ang), cos(ang), 0)), V((0, 0, 1)))
            (wfw if i < 7 else wf).merge(f, M)       # magpie primaries are white on the inner vane
        for i in range(9):
            at = le(2.0 - (i + 0.5) / 9 * 1.6); ang = radians(lerp(6, -12, i / 8))
            f = feather(0.13, 0.034, rng, sp=0.0032, curve=-0.15, tipr=1.0, angle=(60, 38), down=False, barb_seg=2)
            wf.merge(f, MWb @ look_M(at + V((0, 0, -0.003)), V((sin(ang), cos(ang), 0)), V((0, 0, 1))))
        for i in range(14):
            t = 3.0 * (i + 0.5) / 14; at = le(t); ang = radians(lerp(-5, 60, t / 3))
            f = feather(0.065, 0.026, rng, sp=0.003, curve=-0.3, tipr=1.0, angle=(60, 42), down=False, barb_seg=2)
            wf.merge(f, MWb @ look_M(at + V((0, 0, 0.004)), V((sin(ang), cos(ang), 0)), V((0, 0, 1))))
        for i in range(8):   # white scapular patch
            at = V((0.01 * i, -0.01, 0.0)); ang = radians(-30 - 4 * i)
            f = feather(0.07, 0.03, rng, sp=0.003, curve=-0.4, tipr=1.0, angle=(60, 42), down=False, barb_seg=2)
            wfw.merge(f, MWb @ look_M(at + V((0, 0, 0.008)), V((sin(ang), cos(ang), 0)), V((0, 0, 1))))
    # long graduated tail
    TL = [0.25, 0.235, 0.2, 0.17, 0.14, 0.12]
    for i, L in enumerate(TL):
        for s in (-1, 1):
            spread = (0.05 + 0.09 * i) * (1.8 if pose == 'flight' else 0.7)
            d = V((s * spread, -1, (0.12 if pose == 'flight' else -0.35))).normalized()
            f = feather(L, 0.03, rng, sp=0.0032, asym=0.15 * s, curve=0.12, tipr=0.9, angle=(55, 30), down=False, barb_seg=2)
            tl.merge(f, look_M(V((0, -0.095, 0.012 + 0.0015 * i)), d, V((0, 0, 1))))
    # legs and toes
    if pose == 'emerge':
        for s in (-1, 1):
            hip = V((s * 0.02, 0.0, -0.045)); foot = V((s * 0.024, 0.01, -0.105))
            vs, fs, uvs = sweep([hip, hip.lerp(foot, 0.5), foot], [V((0, 1, 0))] * 3, circle_prof(0.004, 6), cap=True); lg.add(vs, fs, uvs)
            for k, ang in enumerate((-0.4, 0.0, 0.4, pi)):
                d = V((sin(ang), cos(ang), -0.05)).normalized()
                L = 0.028 if k < 3 else 0.02
                vs, fs, uvs = sweep([foot, foot + d * L * 0.6, foot + d * L + V((0, 0, -0.004))], [V((0, 0, 1))] * 3, circle_prof(0.0025, 5), scales=[1, 0.8, 0.4], cap=True); lg.add(vs, fs, uvs)
    else:
        for s in (-1, 1):
            hip = V((s * 0.02, -0.02, -0.04)); foot = V((s * 0.018, -0.07, -0.05))
            vs, fs, uvs = sweep([hip, foot], [V((0, 0, 1))] * 2, circle_prof(0.004, 6), cap=True); lg.add(vs, fs, uvs)
    return body, wf, wfw, tl, bk, ey, lg

def build_magpie(rng, pose):
    body, wf, wfw, tl, bk, ey, lg = magpie_mesh(rng, pose)
    o = body.obj('A_magpie_%s' % pose, M_FBLACK, col('death'), smooth_ang=70)
    child_obj(wf, 'A_magpie_%s_wings_black' % pose, M_FIRID, o, 70)
    child_obj(wfw, 'A_magpie_%s_wings_white' % pose, M_FWHITE, o, 70)
    child_obj(tl, 'A_magpie_%s_tail' % pose, M_FIRID, o, 70)
    child_obj(bk, 'A_magpie_%s_beak' % pose, M_BEAK, o, 50)
    child_obj(ey, 'A_magpie_%s_eyes' % pose, M_EYE, o, 50)
    child_obj(lg, 'A_magpie_%s_legs' % pose, M_BEAK, o, 50)
    return o

def Rx(a, piv): return Matrix.Translation(piv) @ Matrix.Rotation(radians(a), 4, 'X') @ Matrix.Translation(-piv)
def Ry(a, piv): return Matrix.Translation(piv) @ Matrix.Rotation(radians(a), 4, 'Y') @ Matrix.Translation(-piv)
def Rz(a, piv): return Matrix.Translation(piv) @ Matrix.Rotation(radians(a), 4, 'Z') @ Matrix.Translation(-piv)

def obj_points(o, every=7):
    pts = [v.co.copy() for v in list(o.data.vertices)[::every]]
    for c in o.children:
        if c.type == 'MESH':
            pts += [c.matrix_parent_inverse @ v.co for v in list(c.data.vertices)[::every * 3]]
    return pts

def key_obj(o, M, frame):
    loc, rot, sc = M.decompose()
    o.rotation_mode = 'QUATERNION'
    o.location = loc; o.rotation_quaternion = rot; o.scale = sc
    o.keyframe_insert('location', frame=frame); o.keyframe_insert('rotation_quaternion', frame=frame); o.keyframe_insert('scale', frame=frame)

def drop_to_ground(M, pts, z=0.0):
    mz = min((M @ p).z for p in pts)
    return Matrix.Translation((0, 0, z - mz)) @ M

def catmull(keys, z):
    if z <= keys[0][0]: return keys[0][1]
    if z >= keys[-1][0]: return keys[-1][1]
    for i in range(len(keys) - 1):
        if keys[i][0] <= z <= keys[i + 1][0]: break
    z0, z1 = keys[i][0], keys[i + 1][0]; t = (z - z0) / (z1 - z0)
    p0 = keys[max(i - 1, 0)][1]; p1 = keys[i][1]; p2 = keys[i + 1][1]; p3 = keys[min(i + 2, len(keys) - 1)][1]
    t2, t3 = t * t, t * t * t
    return tuple(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
                 for a, b, c, d in zip(p0, p1, p2, p3))

M_IVORY = material('A_ivory_silk', (0.78, 0.74, 0.64), 0.0, 0.55, ('weave', 260.0, 0.2, 0.0015))
M_BLACKROBE = material('A_black_robe', (0.02, 0.02, 0.028), 0.0, 0.6, ('weave', 240.0, 0.2, 0.0015))
M_SASH = material('A_crimson_sash', (0.4, 0.03, 0.04), 0.0, 0.5, ('weave', 300.0, 0.15, 0.001))
M_MASK = material('A_mask_porcelain', (0.86, 0.84, 0.78), 0.0, 0.3, ('pores', 40.0, 0.05, 0.002))
M_LACQUER = material('A_black_lacquer', (0.015, 0.015, 0.02), 0.0, 0.2, None)
M_SKIN = material('A_bird_skin', (0.02, 0.02, 0.025), 0.0, 0.5, ('pores', 120.0, 0.3, 0.003))
M_HAIR = material('A_hair_black', (0.01, 0.01, 0.012), 0.0, 0.4, ('barbs', 0.0, 0.0, 0.001))

def edge_band_uv(surf, u_edge, inward, off_m, v0, v1, n):
    """uv points running along a u=const edge, offset `off_m` metres into the surface."""
    out = []
    for i in range(n + 1):
        v = lerp(v0, v1, i / n)
        p, nn, tu, tv, lu, lv = surf.frame(u_edge, v)
        out.append((u_edge + inward * off_m / max(lu, 1e-6), v))
    return out

def vine(mb, surf, uvs, w, h, rng, period=0.45, amp=0.035, leaves=True, flowers=True, fr=0.05):
    """Gold-thread embroidery border: undulating vine with leaves and plum blossoms along a uv path."""
    pts3 = [surf.at(u, v, 0) for (u, v) in uvs]
    acc = [0.0]
    for i in range(1, len(pts3)): acc.append(acc[-1] + (pts3[i] - pts3[i - 1]).length)
    P = []; N = []
    for i, (u, v) in enumerate(uvs):
        p, n, tu, tv, lu, lv = surf.frame(u, v)
        # perpendicular (in-surface) to the path
        j = min(i + 1, len(uvs) - 1); k = max(i - 1, 0)
        t = (pts3[j] - pts3[k]); t = t.normalized() if t.length > 1e-9 else tv
        side = n.cross(t)
        q = p + side * (amp * sin(2 * pi * acc[i] / period)) + n * 0.0
        P.append(q); N.append(n)
    vs, fs, uvs2 = sweep(P, N, bead_prof(w, h, h), cap=True); mb.add(vs, fs, uvs2)
    # leaves & blossoms at the crests
    nxt = period * 0.25
    for i in range(1, len(P) - 1):
        if acc[i] < nxt: continue
        nxt += period * 0.5
        u, v = uvs[i]
        p, n, tu, tv, lu, lv = surf.frame(u, v)
        t = (P[i + 1] - P[i - 1]).normalized(); side = n.cross(t)
        sgn = 1 if sin(2 * pi * acc[i] / period) > 0 else -1
        if flowers and rng.random() < 0.55:
            blossom_flat(mb, P[i] + side * sgn * fr * 1.2, n, t, fr, h * 1.2)
        elif leaves:
            c = P[i] + side * sgn * fr * 0.9
            leaf_flat(mb, c, n, (side * sgn + t * 0.6).normalized(), fr * 1.4, fr * 0.5, h)

def leaf_flat(mb, c, n, d, L, W, h):
    s = n.cross(d)
    rings = []
    for k in range(5):
        t = k / 4
        w = W * sin(pi * t) + 0.002
        rings.append([c + d * (L * t) + s * (w * x) + n * (h * (1 - x * x) * (0.4 + 0.6 * sin(pi * t)) - h * 0.4) for x in (-1, -0.5, 0, 0.5, 1)])
    vs, fs, uvs = loft(rings, closed=False); mb.add(vs, fs, uvs)

def blossom_flat(mb, c, n, t, r, h):
    s = n.cross(t)
    for k in range(5):
        a = 2 * pi * k / 5 + 0.3
        d = t * cos(a) + s * sin(a)
        pc = c + d * r * 0.55
        rings = []
        for j in range(4):
            rr = r * 0.45 * (1 - j / 3.2)
            hh = h * sin(pi / 2 * j / 3) - h * 0.3
            rings.append([pc + (d * cos(b) + d.cross(n) * sin(b)) * rr + n * hh for b in [2 * pi * q / 10 for q in range(10)]])
        vs, fs, uvs = loft(rings, cap1=True); mb.add(vs, fs, uvs)
    vs, fs, uvs = dome(c, n, r * 0.22, h * 1.6, seg=8, rings=3); mb.add(vs, fs, uvs)

def blossom3d(mb, c, n, r, rng, open_=1.0):
    """Free-standing gold plum blossom: five cupped petals with thickness, stamens with anthers."""
    t = n.orthogonal().normalized(); s = n.cross(t)
    for k in range(5):
        a = 2 * pi * k / 5 + rng.uniform(-0.1, 0.1)
        d = t * cos(a) + s * sin(a)
        def fp(u, v, d=d):
            x = (u - 0.5) * 2
            w = r * 0.5 * sin(pi * min(1.0, 0.15 + v * 0.85)) ** 0.6
            rad = r * 0.15 + v * r
            lift = r * (0.55 * open_ * 0.0 + 0.6 * (1 - open_)) * v + r * 0.35 * v * v * (1 - open_ * 0.5) - r * 0.25 * (x * x) * v
            side = d.cross(n)
            return c + d * rad + side * (x * w) + n * (lift + r * 0.25 * v)
        vs, fs, uvs = grid(fp, 6, 6)
        mb.add(vs, fs, uvs)
    for k in range(9):
        a = 2 * pi * k / 9
        d = (t * cos(a) + s * sin(a)) * 0.35 + n
        p0 = c + n * 0.01 * r; p1 = c + d.normalized() * r * 0.55
        vs, fs, uvs = sweep([p0, p1], [t, t], circle_prof(r * 0.025, 4), cap=True); mb.add(vs, fs, uvs)
        vs, fs, uvs = ellipsoid(p1, r * 0.06, r * 0.06, r * 0.06, 6, 4); mb.add(vs, fs, uvs)

def bell(mb, top, size, up=V((0, 0, 1))):
    """Small Korean bell (풍경-like): lofted body with lip, slit, clapper, hanging loop."""
    up = up.normalized(); t = up.orthogonal().normalized(); s = up.cross(t)
    prof = [(0.0, 1.0), (0.22, 0.98), (0.36, 0.9), (0.42, 0.7), (0.46, 0.45), (0.52, 0.2), (0.6, 0.05), (0.62, 0.0), (0.56, 0.02)]
    rings = []
    for (r, z) in prof:
        rings.append([top + up * ((z - 1.0) * size) + (t * cos(a) + s * sin(a)) * (r * size) for a in [2 * pi * k / 16 for k in range(16)]])
    vs, fs, uvs = loft(rings, cap0=True); mb.add(vs, fs, uvs)
    vs, fs, uvs = ellipsoid(top - up * size * 0.95, size * 0.16, size * 0.16, size * 0.16, 8, 5); mb.add(vs, fs, uvs)
    ring = ring_pts(top + up * size * 0.12, up, t, size * 0.14, size * 0.14, 10); ring.append(ring[0])
    vs, fs, uvs = sweep(ring, [s] * len(ring), circle_prof(size * 0.035, 5)); mb.add(vs, fs, uvs)
    band_ = ring_pts(top - up * size * 0.55, t, s, size * 0.47, size * 0.47, 20); band_.append(band_[0])
    vs, fs, uvs = sweep(band_, [up] * len(band_), circle_prof(size * 0.03, 5)); mb.add(vs, fs, uvs)

def cord(mb, pts, r, nseg=6):
    ups = [V((0, 0, 1)) if abs((pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized().z) < 0.9 else V((1, 0, 0)) for i in range(len(pts))]
    # twisted cord: two-ply ridges
    prof = [(r * (1 + 0.18 * cos(4 * a)) * cos(a), r * (1 + 0.18 * cos(4 * a)) * sin(a)) for a in [2 * pi * k / (nseg * 2) for k in range(nseg * 2)]]
    vs, fs, uvs = sweep(pts, ups, prof, cap=True); mb.add(vs, fs, uvs)

def hang(p0, L, n=10, sway=(0, 0)):
    return [p0 + V((sway[0] * (i / n) ** 2, sway[1] * (i / n) ** 2, -L * i / n)) for i in range(n + 1)]

def tassel(mb_knot, mb_thr, top, L, r, rng):
    """Maedeup knot over a fringe tassel."""
    for k in range(6):
        a = 2 * pi * k / 6
        vs, fs, uvs = ellipsoid(top + V((cos(a) * r * 0.7, sin(a) * r * 0.7, 0)), r * 0.45, r * 0.45, r * 0.6, 8, 5); mb_knot.add(vs, fs, uvs)
    vs, fs, uvs = ellipsoid(top + V((0, 0, -r * 0.2)), r * 0.8, r * 0.8, r * 0.7, 10, 6); mb_knot.add(vs, fs, uvs)
    cap = top - V((0, 0, r * 1.1))
    rings = [ring_pts(cap - V((0, 0, r * 0.6 * j)), V((1, 0, 0)), V((0, 1, 0)), r * (0.55 + 0.1 * j), r * (0.55 + 0.1 * j), 12) for j in range(3)]
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); mb_knot.add(vs, fs, uvs)
    for k in range(48):
        a = 2 * pi * k / 48 + rng.uniform(-0.05, 0.05); rr = r * rng.uniform(0.3, 0.6)
        p0 = cap - V((0, 0, r * 1.0)) + V((cos(a) * rr, sin(a) * rr, 0))
        LL = L * rng.uniform(0.85, 1.0)
        pts = [p0 + V((cos(a) * r * 0.5 * (i / 4) ** 1.5, sin(a) * r * 0.5 * (i / 4) ** 1.5, -LL * i / 4)) for i in range(5)]
        vs, fs, uvs = sweep(pts, [V((1, 0, 0))] * 5, circle_prof(r * 0.045, 4), cap=True); mb_thr.add(vs, fs, uvs)

def ribbon(mb, pts, ups, widths, twist=None, folds=0.0, seed=0, nw=6):
    """Cloth strip along a path (grid between its two edges) with crosswise folds."""
    fr = frames_along(pts, ups); n = len(pts)
    def f(u, v):
        i = min(int(v * (n - 1)), n - 2); a = v * (n - 1) - i
        p = pts[i].lerp(pts[i + 1], a); t, up, b = fr[i]
        w = lerp(widths[i], widths[i + 1], a)
        if twist:
            ang = twist(v); b2 = b * cos(ang) + up * sin(ang); up2 = up * cos(ang) - b * sin(ang); b, up = b2, up2
        x = (u - 0.5)
        fold = folds * noise.noise(V((x * 3, v * 9, seed))) * w
        return p + b * (x * w) + up * fold
    vs, fs, uvs = grid(f, nw, (n - 1) * 2)
    mb.add(vs, fs, uvs)
    return Surf(f)

# ================================================================================================ the magpie deity
ROBE = [(0.0, (1.62, 1.42, 1.75)), (1.0, (1.36, 1.18, 1.42)), (2.5, (0.98, 0.8, 0.94)), (3.7, (0.60, 0.46, 0.54)),
        (4.45, (0.44, 0.33, 0.37)), (5.0, (0.52, 0.37, 0.39)), (5.5, (0.62, 0.41, 0.43)), (6.05, (0.72, 0.38, 0.41))]
def robe_pt(th, z, infl=0.0):
    a, bf, bb = catmull(ROBE, z)
    c, s = cos(th), sin(th)
    return V(((a + infl) * sgnpow(s, 0.9), -((bf if c > 0 else bb) + infl) * sgnpow(c, 0.9), z))

def robe_open(z):
    if z < 4.45: return lerp(0.9, 0.36, smooth(0.0, 4.45, z))
    return 0.36 + 0.06 * smooth(5.0, 6.05, z)

def fold_field(th, z, seed, amp_top=0.012, amp_bot=0.085):
    g = smooth(4.4, 0.0, z)
    a = lerp(amp_top, amp_bot, g)
    d = 0.0
    for k, (n, w) in enumerate(((7, 1.0), (13, 0.45), (23, 0.2))):
        d += w * sgnpow(sin(n * th + seed * (k + 1) + 0.6 * sin(z * (1.3 + k))), 0.7)
    d += 0.6 * noise.noise(V((cos(th) * 2, sin(th) * 2, z * 0.7 + seed)))
    return a * d

POOL_V = 0.88
def build_robes(rng):
    # ---- black outer robe (open front, trailing behind) ------------------------------------------
    def fr(u, v):
        if v < POOL_V:
            z = 6.05 * (1 - v / POOL_V); ex = 0.0
        else:
            z = 0.025; ex = (v - POOL_V) / (1 - POOL_V)
        th0 = robe_open(z)
        th = th0 + u * (2 * pi - 2 * th0)
        p = robe_pt(th, z, 0.0)
        rad = V((p.x, p.y, 0)); rn = rad.normalized() if rad.length > 1e-6 else V((0, -1, 0))
        pool = (0.18 + 1.55 * max(0.0, -cos(th)) ** 1.6) * ex
        d = fold_field(th, z, 1.0)
        # gathering under the sash
        d -= 0.03 * exp(-((z - 4.45) / 0.25) ** 2)
        p = p + rn * (d + pool) + V((0, 0, 0.02 * ex * noise.noise(V((th * 3, 0, 1)))))
        # bottom of the hanging part bends outward into the pool
        p = p + rn * (0.12 * smooth(0.45, 0.0, z) * (1 - ex))
        return p
    rs = orient(Surf(fr), 0.5, 0.3, V((0, 1, 0)))
    vs, fs, uvs = grid(rs.f, 150, 110, flip=rs.flip)
    mb = MB(); mb.add(vs, fs, uvs)
    robe = mb.obj('A_robe_outer', M_BLACKROBE, col('robe'))
    so = robe.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.025; so.offset = -1; so.use_even_offset = True; so.use_rim = True
    b = robe.modifiers.new('EdgeBevel', 'BEVEL'); b.width = 0.008; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = radians(50)
    add_smooth(robe, 60); reg(robe, 'skirt')
    # gold-embroidered borders: along both front edges and the hem
    em = MB()
    for (ue, inw) in ((0.0, 1), (1.0, -1)):
        line = edge_band_uv(rs, ue, inw, 0.11, 0.0, POOL_V + 0.02, 120)
        flat_band(em, rs, edge_band_uv(rs, ue, inw, 0.025, 0.0, POOL_V + 0.02, 140), 0.028, 0.008)
        flat_band(em, rs, edge_band_uv(rs, ue, inw, 0.20, 0.0, POOL_V + 0.02, 140), 0.022, 0.007)
        vine(em, rs, line, 0.016, 0.008, rng, period=0.42, amp=0.04, fr=0.045)
    hem = [(i / 220, POOL_V + 0.02) for i in range(221)]
    flat_band(em, rs, hem, 0.03, 0.008)
    # scattered plum sprays embroidered on the black robe (as in the concept)
    for k in range(26):
        u = rng.uniform(0.04, 0.96); v = rng.uniform(0.32, 0.84)
        p, n, tu, tv, lu, lv = rs.frame(u, v)
        blossom_flat(em, p, n, tu, rng.uniform(0.05, 0.08), 0.01)
        for j in range(2):
            a = rng.uniform(0, 2 * pi)
            blossom_flat(em, p + (tu * cos(a) + tv * sin(a)) * 0.16, n, tu, 0.035, 0.008)
        twig = [(0.0, 0.0), (0.08, -0.07), (0.15, -0.1), (0.24, -0.18)]
        relief_line(em, rs, u, v, rot2(twig, rng.uniform(0, 2 * pi)), 0.012, 0.007)
    child_obj(em, 'A_robe_outer_embroidery', M_EMBROID, robe)
    # rolled hem cord along the open edges
    hr = MB()
    for ue in (0.0, 1.0):
        rolled_edge(hr, rs, [(ue, POOL_V * 1.02 * i / 120) for i in range(121)], 0.025, 0.02)
    child_obj(hr, 'A_robe_outer_edge', M_BLACKROBE, robe)
    # ---- ivory pleated under-robe ------------------------------------------------------------------
    def fi(u, v):
        if v < POOL_V:
            z = 4.5 * (1 - v / POOL_V); ex = 0.0
        else:
            z = 0.02; ex = (v - POOL_V) / (1 - POOL_V)
        th = 2 * pi * u
        p = robe_pt(th, z, -0.07)
        rad = V((p.x, p.y, 0)); rn = rad.normalized()
        g = smooth(4.4, 0.0, z)
        x = (u * 84) % 1.0
        pleat = (abs(x - 0.5) * 2 - 0.5) * (0.012 + 0.03 * g)            # knife pleats
        soft = 0.045 * g * sgnpow(sin(5 * th + 1.3 + 0.4 * z), 0.8)
        pool = (0.1 + 0.6 * max(0.0, -cos(th)) ** 2) * ex
        return p + rn * (pleat + soft + pool + 0.1 * smooth(0.4, 0.0, z) * (1 - ex))
    isf = orient(Surf(fi), 0.0, 0.3, V((0, -1, 0)))
    vs, fs, uvs = grid(isf.f, 336, 70, cu=True, flip=isf.flip)
    mb = MB(); mb.add(vs, fs, uvs)
    iv = mb.obj('A_robe_ivory_pleated', M_IVORY, col('robe'))
    so = iv.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.015; so.offset = -1; so.use_rim = True
    add_smooth(iv, 50); reg(iv, 'skirt')
    em = MB()
    # gold-thread wave band and blossoms near the ivory hem
    for k in range(3):
        relief_line(em, isf, 0.0, POOL_V - 0.04 - 0.012 * k, [(-0.9 + 1.8 * i / 160, 0.012 * sin(i * 0.7) * (k == 1)) for i in range(161)], 0.01, 0.005, taper=False)
    for k in range(9):
        u = 0.0 + (k - 4) * 0.022
        blossom_flat(em, isf.at(u % 1.0, POOL_V - 0.12), isf.N(u % 1.0, POOL_V - 0.12), V((1, 0, 0)), 0.05, 0.008)
    child_obj(em, 'A_robe_ivory_embroidery', M_EMBROID, iv)
    return robe

# ---- torso, neck, white bib feathers, lacquered collar ------------------------------------------------
NECK0 = V((0, -0.02, 6.05)); NECK1 = V((0, -0.07, 6.86))
def build_torso(rng):
    rings = []
    for i in range(25):
        z = 4.2 + 1.95 * i / 24
        rings.append([robe_pt(2 * pi * k / 32, z, -0.06) for k in range(32)])
    vs, fs, uvs = loft(rings, cap0=True, cap1=True)
    mb = MB(); mb.add(vs, fs, uvs)
    body = mb.obj('A_body_core', M_SKIN, col('body'), smooth_ang=60); reg(body, 'upper')
    # white breast plumage in the robe opening: overlapping rows, tips downward
    fw = MB()
    for r in range(11):
        z = 6.0 - r * 0.15
        n = 9
        for k in range(n):
            th = (k / (n - 1) - 0.5) * 2 * 0.62 + (0.035 if r % 2 else 0) + rng.uniform(-0.05, 0.05)
            base = robe_pt(th, z + rng.uniform(-0.05, 0.05), -0.01)
            out = V((sin(th), -cos(th), 0)).normalized()
            d = (V((rng.uniform(-0.25, 0.25), 0, -1)) + out * 0.25).normalized()
            L = rng.uniform(0.26, 0.48); W = L * rng.uniform(0.45, 0.6)
            f = feather(L, W, rng, sp=0.009, t0=0.1, curve=-0.35, tipr=1.0, angle=(62, 44), cup=0.35, barb_seg=2, down=False,
                        splits=rng.choice((0, 0, 1)), ragged=0.08)
            up = (out - d * out.dot(d)).normalized()
            fw.merge(f, look_M(base + out * 0.01 * r, d, up) @ Matrix.Rotation(rng.uniform(-0.15, 0.15), 4, 'Y'))
    child_obj(fw, 'A_breast_feathers_white', M_FWHITE, body, 70)
    # neck: black hackle feathers, some lifted and spiky as in the concept
    fb = MB()
    rings = [ring_pts(NECK0.lerp(NECK1, t), V((1, 0, 0)), V((0, 1, 0)), 0.2 - 0.03 * t, 0.19 - 0.03 * t, 20) for t in [i / 8 for i in range(9)]]
    vs, fs, uvs = loft(rings); fb.add(vs, fs, uvs)
    for r in range(9):
        t = 1 - r / 8.5
        c = NECK0.lerp(NECK1, t)
        n = 16
        for k in range(n):
            a = 2 * pi * (k + 0.5 * (r % 2)) / n
            out = V((cos(a), sin(a), 0))
            base = c + out * (0.19 - 0.03 * t)
            spiky = rng.random() < 0.25
            d = (V((0, 0, -1)) + out * (0.9 if spiky else 0.3)).normalized()
            L = rng.uniform(0.28, 0.4) * (1.3 if spiky else 1.0)
            f = feather(L, L * 0.32, rng, sp=0.008, curve=-0.4 if not spiky else 0.2, tipr=0.5, angle=(55, 30), cup=0.3, barb_seg=2,
                        down=False, ragged=0.2, splits=rng.choice((0, 1)))
            up = (out - d * out.dot(d)).normalized()
            fb.merge(f, look_M(base, d, up))
    child_obj(fb, 'A_neck_feathers_black', M_FBLACK, body, 70)
    # lacquered collar (the only armour accent): two-tier ring with gold relief and rivets
    def fc(u, v):
        th = 2 * pi * u; z = 6.02 + 0.2 * v
        r = 0.3 - 0.06 * v + 0.07 * (1 - v) ** 3 + 0.015 * sin(pi * v)
        return V((r * 1.15 * sin(th), -0.04 - r * cos(th), z + 0.07 * cos(th) - 0.04 * cos(2 * th)))
    cs = orient(deform(Surf(fc), amp=0.003, seed=3), 0.0, 0.5, V((0, -1, 0)))
    collar = plate('A_collar_lacquer', cs, 72, 10, 0.03, mat=M_LACQUER, seg='upper', cu=True, collection='body')
    tr = MB(); rv = MB()
    rolled_edge(tr, cs, [(i / 120, 0.985) for i in range(121)], 0.03, 0.02)
    rolled_edge(tr, cs, [(i / 120, 0.015) for i in range(121)], 0.03, 0.02)
    for j in range(12):
        cloud(tr, cs, j / 12, 0.5, 0, 0, 0.075, a=0.0, w=0.011, h=0.008, mirror=j % 2 == 0)
    for j in range(12): rivet(rv, cs, j / 12 + 1 / 24, 0.5, 0.014)
    child_obj(tr, 'A_collar_gilt', M_BRASS, collar); child_obj(rv, 'A_collar_rivets', M_GILT, collar)
    return body

# ---- head: black feathered head, coiled bun, white bird-skull mask, long dark beak, crown -------------
HC = V((0, -0.1, 7.1))
def build_head(rng):
    hd = MB()
    vs, fs, uvs = ellipsoid(HC + V((0, 0.07, 0.0)), 0.29, 0.35, 0.33, 40, 24); hd.add(vs, fs, uvs)
    head = hd.obj('A_head_core', M_FBLACK, col('head'), smooth_ang=60); reg(head, 'head')
    # small black head feathers over the back of the skull
    hf = MB()
    for r in range(6):
        for k in range(14):
            a = pi * 0.25 + 1.5 * pi * k / 13
            el = -0.5 + r * 0.25
            out = V((cos(a) * cos(el), sin(a) * cos(el), sin(el))).normalized()
            if out.y < -0.3: continue
            base = HC + V((0, 0.06, 0)) + V((out.x * 0.25, out.y * 0.3, out.z * 0.29))
            d = (V((0, 0.4, -1)) + out * 0.4).normalized()
            f = feather(0.2, 0.08, rng, sp=0.007, curve=-0.4, tipr=0.8, angle=(55, 35), cup=0.3, barb_seg=2, down=False)
            hf.merge(f, look_M(base, d, (out - d * out.dot(d)).normalized()))
    child_obj(hf, 'A_head_feathers', M_FBLACK, head, 70)
    # coiled hair bun (raised coils) on the crown
    BC = HC + V((0, 0.18, 0.41))
    bn = MB(); vs, fs, uvs = ellipsoid(BC, 0.2, 0.19, 0.17, 24, 12); bn.add(vs, fs, uvs)
    for k in range(5):
        pts = []
        for i in range(60):
            a = 2 * pi * i / 59 * 1.0
            z = -0.12 + 0.05 * k + 0.012 * sin(a * 3)
            rr = sqrt(max(0.0, 1 - (z / 0.17) ** 2))
            pts.append(BC + V((0.205 * rr * cos(a + k), 0.195 * rr * sin(a + k), z)))
        vs, fs, uvs = sweep(pts, [(p - BC).normalized() for p in pts], circle_prof(0.03, 6, 0.7), cap=True); bn.add(vs, fs, uvs)
    child_obj(bn, 'A_hair_bun', M_HAIR, head, 60)
    # ---- mask
    def phi_edge(th): return 2.25 - 0.35 * smooth(0.6, 1.5, abs(th))
    def mask_pt(th, phi, infl=0.0):
        x = (0.31 + infl) * sin(phi) * sin(th); y = -(0.37 + infl) * sin(phi) * cos(th); z = (0.355 + infl) * cos(phi)
        p = V((x, y, z))
        front = max(0.0, cos(th)) ** 3
        p.y -= 0.12 * front * exp(-((phi - 1.55) / 0.5) ** 2)                      # long bony brow-to-beak bridge
        p.y -= 0.03 * max(0.0, 1 - abs(th) / 0.25) ** 2 * smooth(0.6, 1.4, phi)    # sagittal keel
        rad = V((sin(th) * sin(phi), -cos(th) * sin(phi), cos(phi)))
        p = p + rad * (0.035 * exp(-((abs(th) - 0.72) / 0.22) ** 2 - ((phi - 1.1) / 0.13) ** 2))   # brow ridge over the eye
        p = p - rad * (0.05 * exp(-((abs(th) - 0.78) / 0.3) ** 2 - ((phi - 1.38) / 0.24) ** 2))   # deep orbit
        p = p + rad * (0.03 * exp(-((abs(th) - 0.85) / 0.25) ** 2 - ((phi - 1.75) / 0.12) ** 2))  # cheekbone
        p = p + rad * (0.025 * max(0.0, 1 - abs(th) / 0.18) ** 2 * smooth(1.2, 0.4, phi))            # crest on the crown
        return HC + p
    TH = 1.55
    # eye openings: almond outline in (th, phi), slanting up toward the temple. rho = 1 on the outline.
    EYE_C, EYE_A, EYE_B, EYE_TILT = (0.78, 1.38), 0.26, 0.17, -0.3
    ct, st = cos(EYE_TILT), sin(EYE_TILT)
    def eye_rho(sx, th, phi):
        p_ = sx * (th - sx * EYE_C[0]); q_ = phi - EYE_C[1]
        pp = (p_ * ct + q_ * st) / EYE_A; qq = (-p_ * st + q_ * ct) / EYE_B
        al = atan2(qq, pp); R = 1 + 0.1 * cos(2 * al)
        return sqrt(pp * pp + qq * qq) / R, al
    def eye_edge(sx, al, rho=1.0):
        R = (1 + 0.1 * cos(2 * al)) * rho
        pp = EYE_A * R * cos(al); qq = EYE_B * R * sin(al)
        p_ = pp * ct - qq * st; q_ = pp * st + qq * ct
        return sx * p_ + sx * EYE_C[0], q_ + EYE_C[1]
    def Pm(th, phi, infl=0.0):
        """Mask surface plus a raised bony margin around each opening."""
        p = mask_pt(th, phi, infl)
        r = min(eye_rho(1, th, phi)[0], eye_rho(-1, th, phi)[0])
        return p + (p - HC).normalized() * (0.009 * exp(-((r - 1.2) / 0.24) ** 2))
    def thphi(u, v):
        th = (u - 0.5) * 2 * TH; return th, 0.3 + v * (phi_edge(th) - 0.3)
    def fm(u, v): return Pm(*thphi(u, v))
    ms = orient(Surf(fm), 0.5, 0.5, V((0, -1, 0)))
    NU, NV = 90, 60
    RHO_CUT = 1.55
    cols = NU + 1
    def vtp(idx): return thphi((idx % cols) / NU, (idx // cols) / NV)
    kept = set()
    for j in range(NV):
        for i in range(NU):
            th, phi = thphi((i + 0.5) / NU, (j + 0.5) / NV)
            if all(eye_rho(sx, th, phi)[0] >= RHO_CUT for sx in (-1, 1)): kept.add((i, j))
    def cell_face(i, j):
        fc = (j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i)
        return fc[::-1] if ms.flip else fc
    def eye_loop(sx):
        """Border the kept cells leave around one eye, in the kept faces' winding order, plus the cell owning each edge."""
        own = {}
        for c in kept:
            fc = cell_face(*c)
            for a_, b_ in zip(fc, fc[1:] + fc[:1]): own[(a_, b_)] = c
        nxt = {a_: b_ for (a_, b_) in own if (b_, a_) not in own and eye_rho(sx, *vtp(a_))[0] < 2.2}
        start = min(nxt); loop = [start]; cur = nxt[start]
        while cur != start: loop.append(cur); cur = nxt[cur]
        assert len(loop) == len(nxt), 'eye border is not a single loop'
        return loop, own
    def unwrap(al):
        for k in range(1, len(al)):
            while al[k] - al[k - 1] > pi: al[k] -= 2 * pi
            while al[k] - al[k - 1] < -pi: al[k] += 2 * pi
        return al
    # the border must be star-shaped around the eye (angles strictly monotonic), or shrinking it along rays folds
    # faces: drop the kept cell behind every edge that steps backward, until none does
    for sx in (-1, 1):
        for _ in range(40):
            loop, own = eye_loop(sx)
            al = unwrap([eye_rho(sx, *vtp(i))[1] for i in loop])
            sg = 1 if al[-1] > al[0] else -1
            back = [own[(loop[k], loop[(k + 1) % len(loop)])] for k in range(len(loop) - 1)
                    if (al[k + 1] - al[k]) * sg < 2e-3]
            if not back: break
            kept -= set(back)
    vs, fs, uvs = grid(ms.f, NU, NV, flip=ms.flip, mask=lambda i, j: (i, j) in kept)
    vs = list(vs); fs = list(fs); uvs = list(uvs)
    dark_from = []; cavity = []; cav_axis = []
    for sx in (-1, 1):
        loop, _ = eye_loop(sx)
        n = len(loop)
        # outline angles: each border vertex's own angle, lightly relaxed (still monotonic) so the clean outline is
        # evenly enough sampled. Every ring uses the same angle, so the annulus rings run on straight lines in (th, phi).
        al = unwrap([eye_rho(sx, *vtp(i))[1] for i in loop])
        span = 2 * pi if al[-1] > al[0] else -2 * pi
        for _ in range(8):
            al = [0.5 * al[k] + 0.25 * ((al[k - 1] if k else al[-1] - span) + (al[k + 1] if k < n - 1 else al[0] + span))
                  for k in range(n)]
        q = [V(vtp(i) + (0.0,)) for i in loop]
        e = [V(eye_edge(sx, a_) + (0.0,)) for a_ in al]
        rings = [loop]
        NR = 14   # annulus on the mask surface: stair border -> exact outline (all points on the smooth surface)
        for r in range(1, NR + 1):
            t = (1 - r / NR) ** 1.2
            ring = []
            for k in range(n):
                pp = e[k].lerp(q[k], t); ring.append(len(vs)); vs.append(Pm(pp.x, pp.y))
            rings.append(ring)
        # rolled bony lip, then an undercut cavity that bends down and back into the skull
        Ec = [vs[i] for i in rings[-1]]; Pv = [vs[i] for i in rings[-2]]
        cth, cph = eye_edge(sx, 0.0, 0.0)
        rad_c = (Pm(cth, cph) - HC).normalized()
        A1 = (-rad_c * 0.8 + V((0, 0.35, 0.0))).normalized()
        Bv = V((0, 0, -1)) - A1 * (-A1.z); Bv.normalize()
        RL = 0.02
        base = []
        for k in range(n):
            tin = (Ec[k] - Pv[k]).normalized()
            P1 = Ec[k] + tin * RL; base.append(P1 + A1 * RL)
        for t in (0.25, 0.5, 0.75, 1.0):
            ring = []
            for k in range(n):
                tin = (Ec[k] - Pv[k]).normalized(); P1 = Ec[k] + tin * RL; P2 = P1 + A1 * RL
                ring.append(len(vs)); vs.append(Ec[k] * (1 - t) ** 2 + P1 * 2 * t * (1 - t) + P2 * t * t)
            rings.append(ring)
        cb = sum(base, V()) / n
        W_ = [(b_ - cb) - A1 * (b_ - cb).dot(A1) for b_ in base]
        lip_end = len(rings) - 1
        cav0 = len(vs)
        cav_axis.extend(cb + A1 * d + Bv * (1.0 * d * d) for d in [0.22 * i / 12 for i in range(13)])
        for (d, s_) in ((0.02, 1.06), (0.045, 1.18), (0.08, 1.26), (0.12, 1.26), (0.155, 1.12), (0.185, 0.85), (0.205, 0.55),
                        (0.22, 0.25)):
            ring = []
            for k in range(n):
                ring.append(len(vs)); vs.append(base[k] + A1 * d + W_[k] * (s_ - 1) + Bv * (1.0 * d * d))
            rings.append(ring)
        cap = len(vs); vs.append(sum((vs[i] for i in rings[-1]), V()) / n + A1 * 0.008)
        f0 = len(fs)
        for r in range(len(rings) - 1):
            if r == lip_end: dark_from.append(len(fs))
            R0, R1 = rings[r], rings[r + 1]
            for k in range(n):
                k1 = (k + 1) % n
                fs.append((R0[k1], R0[k], R1[k], R1[k1])); uvs.append(((0, 0),) * 4)
        for k in range(n):
            fs.append((rings[-1][(k + 1) % n], rings[-1][k], cap)); uvs.append(((0, 0),) * 3)
        dark_from[-1] = (dark_from[-1], len(fs)); cavity.append((cav0, len(vs)))
    mb = MB(); mb.add(vs, fs, uvs)
    mask = mb.obj('A_mask', M_MASK, col('head'))
    mask.data.materials.append(M_DARK)   # the cavity walls behind the lip
    mi = [0] * len(mask.data.polygons)
    for (a_, b_) in dark_from:
        for i in range(a_, b_): mi[i] = 1
    mask.data.polygons.foreach_set('material_index', mi)
    plate_mods(mask, 0.03, bev=0.01, ang=40); reg(mask, 'head')
    # open the (hidden) head core only where the eye cavities pass through it
    import bmesh
    bmc = bmesh.new(); bmc.from_mesh(head.data)
    cut = [f for f in bmc.faces if any(min((v.co - a_).length for a_ in cav_axis) < 0.13 for v in f.verts)]
    bmesh.ops.delete(bmc, geom=cut, context='FACES'); bmc.to_mesh(head.data); bmc.free()
    # the cavity walls take almost no thickness, so the shell never pushes out through the mask
    vg = mask.vertex_groups.new(name='shell')
    shell = set(range(len(mask.data.vertices)))
    for (a_, b_) in cavity: shell -= set(range(a_, b_))
    vg.add(sorted(shell), 1.0, 'REPLACE')
    so = mask.modifiers['Thickness']; so.vertex_group = 'shell'; so.thickness_vertex_group = 0.05
    # carved gilt lines sweeping back from the eye toward the temple
    tr = MB()
    for sx in (-1, 1):
        for k in range(3):
            line = [Pm(sx * (1.16 + 0.32 * t), 1.24 + 0.09 * k + 0.05 * t, 0.006) for t in [i / 10 for i in range(11)]]
            vs, fs, uvs = sweep(line, [(q_ - HC).normalized() for q_ in line], bead_prof(0.012, 0.006), scales=[1 - 0.6 * i / 10 for i in range(11)], cap=True); tr.add(vs, fs, uvs)
    child_obj(tr, 'A_mask_gilt', M_GILT, mask)
    # ---- long dark beak (upper + lower mandible)
    B0 = mask_pt(0, 1.62, -0.02)
    F = V((0, -1, -0.32)).normalized(); Mb = look_M(B0, F, V((0, 0, 1)))
    L = 1.2
    def zc(s): return -0.06 * max(s, 0.0) ** 2.2
    up_r = []; lo_r = []
    NS = 44; NP = 32
    for i in range(NS + 1):
        s = -0.08 + 1.08 * (i / NS); sc = max(s, 0.0)
        w = 0.125 * (1 - sc) ** 0.75 + 0.003; h = 0.125 * (1 - sc) ** 0.8 + 0.003
        ring = []
        for j in range(NP):
            a = 2 * pi * j / NP; ca = cos(a); sa = sin(a)
            x = w * sgnpow(sa, 0.85)
            z = h * ca ** 0.9 + h * 0.18 * max(0.0, 1 - abs(sa) / 0.45) ** 2 if ca >= 0 else h * 0.1 * ca
            ring.append(Mb @ V((x, s * L, zc(s) + z)))
        up_r.append(ring)
        if s <= 0.92:
            w2 = 0.1 * (1 - sc / 0.95) ** 0.8 + 0.003; h2 = 0.07 * (1 - sc / 0.95) ** 0.9 + 0.002
            ring2 = []
            for j in range(NP):
                a = 2 * pi * j / NP; ca = cos(a); sa = sin(a)
                x = w2 * sgnpow(sa, 0.85)
                z = -0.012 + (h2 * 0.1 * ca if ca >= 0 else h2 * ca)
                ring2.append(Mb @ V((x, s * L * 0.97, zc(s) * 0.7 + z)))
            lo_r.append(ring2)
    bm = MB(); vs, fs, uvs = loft(up_r, closed=True, cap1=True); bm.add(vs, fs, uvs)
    vs, fs, uvs = loft(lo_r, closed=True, cap1=True); bm.add(vs, fs, uvs)
    # nostril slits
    for sx in (-1, 1):
        line = [Mb @ V((sx * 0.07 * (1 - 0.1 - 0.12 * t), (0.12 + 0.12 * t) * L, 0.055 * (1 - 0.15 - 0.2 * t))) for t in (0, 0.5, 1)]
        vs, fs, uvs = sweep(line, [Mb.to_3x3() @ V((sx, 0, 0.5))] * 3, circle_prof(0.008, 5), cap=True); bm.add(vs, fs, uvs)
    beak = bm.obj('A_beak', M_BEAK, col('head'), smooth_ang=50); beak.parent = mask
    # ---- crown: gold plum blossoms on twigs, hairpin rod with bells and red cords
    cr = MB(); rng2 = random.Random(5)
    spots = []
    for k in range(9):
        a = -1.3 + 2.6 * k / 8
        p = BC + V((0.24 * sin(a), -0.17 * cos(a) + 0.02, 0.06 + 0.06 * cos(a * 1.5)))
        n = (p - BC + V((0, 0, 0.15))).normalized()
        spots.append((p, n))
        blossom3d(cr, p + n * 0.03, n, rng2.uniform(0.06, 0.085), rng2, open_=rng2.uniform(0.6, 1.0))
        for j in range(2):
            q = p + V((rng2.uniform(-0.08, 0.08), rng2.uniform(-0.06, 0.06), rng2.uniform(0.02, 0.1)))
            vs, fs, uvs = ellipsoid(q, 0.022, 0.022, 0.026, 8, 5); cr.add(vs, fs, uvs)
    twig = [BC + V((0.27 * sin(a), -0.19 * cos(a), 0.02 + 0.04 * sin(a * 3))) for a in [-1.4 + 2.8 * i / 30 for i in range(31)]]
    vs, fs, uvs = sweep(twig, [V((0, 0, 1))] * 31, circle_prof(0.014, 6), cap=True); cr.add(vs, fs, uvs)
    # tall comb ornament rising behind the bun
    for k in range(5):
        a = -0.6 + 1.2 * k / 4
        p0 = BC + V((0.1 * sin(a), 0.1, 0.12)); p1 = p0 + V((0.25 * sin(a), 0.05, 0.28 - 0.06 * abs(a)))
        vs, fs, uvs = sweep([p0, p0.lerp(p1, 0.5) + V((0, 0.03, 0)), p1], [V((0, 1, 0))] * 3, circle_prof(0.012, 5), cap=True); cr.add(vs, fs, uvs)
        blossom3d(cr, p1, (p1 - p0).normalized(), 0.055, rng2)
    # binyeo hairpin rod through the bun
    R0 = BC + V((-0.75, 0.05, 0.02)); R1 = BC + V((0.62, 0.0, 0.06))
    pts = [R0.lerp(R1, i / 20) for i in range(21)]
    vs, fs, uvs = sweep(pts, [V((0, 0, 1))] * 21, circle_prof(0.025, 8), cap=True); cr.add(vs, fs, uvs)
    for end in (R0, R1):
        vs, fs, uvs = ellipsoid(end, 0.05, 0.05, 0.05, 12, 8); cr.add(vs, fs, uvs)
    crown = cr.obj('A_crown_gold', M_GILT, col('head'), smooth_ang=50); crown.parent = head
    # dangles from the pin: bead chains, bells, red cords
    dg = MB(); rc = MB(); kn = MB(); th_ = MB()
    for (end, sgn) in ((R0, -1), (R1, 1)):
        for j, L in enumerate((0.45, 0.7, 0.55)):
            top = end + V((sgn * 0.04 * j, 0.02 * j, -0.02))
            for b in range(int(L / 0.05)):
                vs, fs, uvs = ellipsoid(top - V((0, 0, 0.05 * b)), 0.014, 0.014, 0.02, 8, 5); dg.add(vs, fs, uvs)
            bell(dg, top - V((0, 0, L)), 0.1)
        cpts = hang(end + V((0, 0.03, 0)), 1.0, 12, sway=(sgn * 0.25, 0.35))
        cord(rc, cpts, 0.014)
        tassel(kn, th_, cpts[-1], 0.32, 0.045, rng)
    child_obj(dg, 'A_crown_dangles', M_GILT, crown)
    child_obj(rc, 'A_crown_red_cords', M_SASH, crown)
    child_obj(kn, 'A_crown_tassel_knots', M_SASH, crown)
    child_obj(th_, 'A_crown_tassel_threads', M_SASH, crown)
    # long red ribbon streaming from the crown
    pts = []
    for i in range(41):
        t = i / 40
        pts.append(R0 + V((-0.4 * t - 0.9 * t * t, 0.6 * t + 0.6 * sin(pi * t * 1.4), -1.6 * t + 0.5 * sin(pi * t * 2.2))))
    rb = MB(); ribbon(rb, pts, [V((0, 1, 0.3)).normalized()] * 41, [0.07 * (1 - 0.4 * i / 40) for i in range(41)], twist=lambda v: 3.0 * v, nw=3)
    ro = rb.obj('A_crown_ribbon', M_SASH, col('head'), smooth_ang=70)
    sol = ro.modifiers.new('Thickness', 'SOLIDIFY'); sol.thickness = 0.006; ro.parent = head
    return head, mask

# ---- white scapular mantle with black under-feathers -------------------------------------------------
def build_mantle(rng):
    """Puffed capelet of white scapular feathers over the shoulders, black coverts beneath, curling outward."""
    wm = MB(); bm = MB()
    ROWS = 6
    for row in range(ROWS):
        rho = 0.3 + 0.13 * row
        n = 30 + 7 * row
        black = row == ROWS - 1
        for k in range(n):
            th = 0.55 + (2 * pi - 1.1) * (k + 0.5 * (row % 2)) / n
            s = sin(th); c = cos(th)
            side = abs(s)
            base = V((rho * 1.3 * s, -0.03 - rho * 0.8 * c, 6.18 - 0.42 * rho * rho - 0.03 * row))
            out = V((s * 1.3, -c * 0.8, 0)).normalized()
            d = (out * (0.8 + 0.35 * side) + V((0, 0, -0.6 + 0.22 * side))).normalized()
            lf = 0.75 + 0.55 * side ** 1.5
            L = (0.38 + 0.12 * row) * lf * rng.uniform(0.9, 1.1) * (1.3 if black else 1.0)
            W = L * rng.uniform(0.34, 0.42)
            f = feather(L, W, rng, sp=max(0.006, W * 0.045), t0=0.1, curve=-rng.uniform(0.75, 1.05), side_curve=rng.uniform(-0.15, 0.15),
                        twist=rng.uniform(-0.12, 0.12), tipr=rng.uniform(0.85, 1.0), asym=rng.uniform(-0.08, 0.08), cup=0.3,
                        splits=rng.choice((0, 0, 0, 1, 2)), ragged=rng.uniform(0.0, 0.12), angle=(62, 42), barb_seg=2, gap=0.05, vane_frac=0.9)
            up = (out - d * out.dot(d) + V((0, 0, 0.35))).normalized()
            M = look_M(base + up * (0.04 * (ROWS - row)), d, up) @ Matrix.Rotation(rng.uniform(-0.08, 0.08), 4, 'Y')
            (bm if black else wm).merge(f, M)
    o = wm.obj('A_mantle_white', M_FWHITE, col('body'), smooth_ang=70); reg(o, 'upper')
    child_obj(bm, 'A_mantle_black_under', M_FBLACK, o, 70)
    return o

# ---- arms in wide sleeves, long clawed hands --------------------------------------------------------
ARMS = {1: (V((0.62, 0.02, 5.92)), V((1.22, -0.12, 5.12)), V((1.0, -0.62, 6.0))),
        -1: (V((-0.62, 0.02, 5.92)), V((-0.95, 0.02, 4.92)), V((-0.48, -0.52, 4.48)))}
def arm_path(s, n=30):
    S, E, W = ARMS[s]; out = []
    for i in range(n + 1):
        t = i / n
        if t < 0.5: out.append(S.lerp(E, t * 2))
        else: out.append(E.lerp(W, (t - 0.5) * 2))
    # soften the elbow
    for _ in range(3):
        out = [out[0]] + [(out[i - 1] + out[i] * 2 + out[i + 1]) / 4 for i in range(1, n)] + [out[-1]]
    return out

def build_arms(rng):
    for s in (1, -1):
        sd = 'L' if s > 0 else 'R'
        S, E, W = ARMS[s]
        path = arm_path(s)
        # black slender arm
        am = MB()
        rings = []
        fr = frames_along(path, [V((0, 0, 1))] * len(path))
        for i, p in enumerate(path):
            t = i / (len(path) - 1)
            r = lerp(0.14, 0.075, t) * (1 + 0.06 * sin(t * 50))
            tt, u, b = fr[i]
            rings.append(ring_pts(p, u, b, r, r, 12))
        vs, fs, uvs = loft(rings, cap1=True); am.add(vs, fs, uvs)
        arm = am.obj('A_arm_%s' % sd, M_SKIN, col('body'), smooth_ang=60); reg(arm, 'upper')
        # wide sleeve hanging under the arm; raised arm: the sleeve slides back and hangs off the forearm
        tmax = 0.78 if s > 0 else 0.94
        nseg = 40
        sp = [path[min(int(tmax * 30 * i / nseg), 30)] for i in range(nseg + 1)]
        sfr = frames_along(sp, [V((0, 0, 1))] * len(sp))
        hang_max = 1.75 if s > 0 else 1.85
        def fsl(u, v):
            i = min(int(v * nseg), nseg - 1); a = v * nseg - i
            c = sp[i].lerp(sp[i + 1], a); t, up, b = sfr[i]
            ang = 2 * pi * u
            r = lerp(0.3, 0.68, v ** 1.2)
            off = (up * cos(ang) + b * sin(ang)) * r * (1 + 0.05 * sin(7 * ang + 3 * v))
            p = c + off
            low = max(0.0, (-off.normalized()).dot(V((0, 0, 1))))
            hng = hang_max * smooth(0.15, 1.0, v) * low ** 1.4
            p.z -= hng
            # gravity folds in the hanging bag
            p = p + (up * cos(ang) + b * sin(ang)) * (0.04 * hng * sgnpow(sin(9 * ang + v * 2), 0.7))
            return p
        ss = Surf(fsl)
        ss = orient(ss, 0.5, 0.5, (fsl(0.5, 0.5) - sp[20]).normalized())
        vs, fs, uvs = grid(ss.f, 64, 48, cu=True, flip=ss.flip)
        mb = MB(); mb.add(vs, fs, uvs)
        sl = mb.obj('A_sleeve_%s' % sd, M_BLACKROBE, col('robe'))
        so = sl.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.02; so.offset = -1; so.use_rim = True
        add_smooth(sl, 60); reg(sl, 'upper')
        em = MB()
        flat_band(em, ss, [(i / 120, 0.985) for i in range(121)], 0.04, 0.008)
        flat_band(em, ss, [(i / 120, 0.9) for i in range(121)], 0.025, 0.007)
        vine(em, ss, [(i / 160, 0.945) for i in range(161)], 0.013, 0.007, rng, period=0.32, amp=0.025, fr=0.035)
        for k in range(5):
            u = rng.uniform(0, 1); v = rng.uniform(0.35, 0.8)
            p, n, tu, tv, lu, lv = ss.frame(u, v)
            blossom_flat(em, p, n, tu, 0.06, 0.009)
        child_obj(em, 'A_sleeve_%s_embroidery' % sd, M_EMBROID, sl)
        # hand
        D = (W - E).normalized()
        if s > 0:
            D = (D + V((-0.15, -0.1, 0.25))).normalized(); back = V((0.75, -0.35, -0.2))
        else:
            D = (D + V((0.1, -0.2, -0.5))).normalized(); back = V((-0.9, -0.15, -0.4))   # palm turned toward the body: the claw curl reads from the front
        back = (back - D * back.dot(D)).normalized()
        build_hand(sd, W, D, back, rng, curl=1.0 if s > 0 else 1.05, spread=0.5 if s > 0 else 0.3, ts=1 if s > 0 else -1)

def bone(mb, P0, d, L, r0, up, head=1.0, base=1.12, scutes=4):
    """One phalanx: flared base, waisted shaft, wide condyle head with a dorsal knuckle, rounded ends that
    overlap the neighbouring bones so every joint reads as a separate articulation."""
    z = (up - d * up.dot(d)).normalized(); x = d.cross(z)
    cb = 0.55 * r0 / L; ch = 0.95 * r0 * head / L
    ss = [-cb * c for c in (0.97, 0.85, 0.6, 0.3)] + [i / 15 for i in range(16)] + [1 + ch * c for c in (0.3, 0.6, 0.85, 0.97)]
    rings = []
    for s_ in ss:
        if s_ < 0: k = sqrt(max(0.0, 1 - (s_ / cb) ** 2)); r = r0 * base * k; sc = 0.0
        elif s_ > 1: k = sqrt(max(0.0, 1 - ((s_ - 1) / ch) ** 2)); r = r0 * head * k; sc = 0.0
        else:
            r = r0 * (0.8 + (base - 0.8) * exp(-(s_ / 0.18) ** 2) + (head - 0.8) * exp(-((1 - s_) / 0.2) ** 2))
            sc = 0.06 * max(0.0, cos(2 * pi * s_ * scutes)) ** 6 * smooth(0.1, 0.3, s_) * smooth(0.9, 0.7, s_)
        ss_ = min(max(s_, 0.0), 1.0)
        wx = r * (1 + 0.2 * exp(-((1 - ss_) / 0.14) ** 2))                 # condyles: wider side to side
        top = r * (1 + 0.24 * exp(-((ss_ - 0.98) / 0.1) ** 2) + sc)          # knuckle + scutes on the back
        bot = r * 0.8
        ring = []
        for i in range(20):
            a = 2 * pi * i / 20; ca = cos(a); sa = sin(a)
            zz = (top * sgnpow(ca, 0.85) + r * 0.05 * max(0.0, ca) ** 8) if ca >= 0 else bot * ca
            ring.append(P0 + d * (s_ * L) + x * (wx * sgnpow(sa, 0.9)) + z * zz)
        rings.append(ring)
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); mb.add(vs, fs, uvs)
    return P0 + d * L

def talon(mb, P0, d, up, rb, L, hook=1.15):
    """Curved, laterally compressed claw with a sharp tip, hooking toward the palm."""
    z0 = (up - d * up.dot(d)).normalized(); ax = d.cross(z0).normalized()
    rings = []; p = P0 - d * rb * 0.6; N = 18
    for k in range(N + 1):
        t = k / N
        dd = Matrix.Rotation(-hook * t ** 1.3, 3, ax) @ d
        zz = Matrix.Rotation(-hook * t ** 1.3, 3, ax) @ z0
        if k: p = p + dd * (L / N)
        f = (1 - t) ** 0.85
        rx = rb * 0.72 * f + 0.0008; rt = rb * 1.18 * f + 0.0012; rbot = rb * 0.75 * f + 0.0008
        ring = []
        for i in range(16):
            a = 2 * pi * i / 16; ca = cos(a); sa = sin(a)
            zc = rt * sgnpow(ca, 0.7) if ca >= 0 else rbot * ca
            ring.append(p + ax * (rx * sa) + zz * zc)
        rings.append(ring)
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); mb.add(vs, fs, uvs)

def build_hand(sd, W, D, back, rng, curl=0.7, spread=0.35, ts=1):
    """Long black clawed hand: flat palm with metacarpal, tendon and knuckle relief; four bony fingers and an
    opposed thumb, every phalanx a separate jointed bone, curling to gold talons. ts: thumb side along `across`."""
    across = D.cross(back).normalized()
    sk = MB(); tal = MB(); hr = random.Random(sd)   # own stream: keeps the rest of the build's randomness unchanged
    Lp = 0.3
    KX = [ts * (1.5 - f) * 0.055 for f in range(4)]          # knuckle offsets across, index finger next to the thumb
    def palm_pt(y, th):
        t = clamp(y / Lp)
        w = lerp(0.064, 0.112, smooth(0.0, 0.75, t)); h = lerp(0.042, 0.026, smooth(0.0, 0.8, t))
        end = sqrt(max(0.0, 1 - ((y - Lp) / 0.035) ** 2)) if y > Lp else 1.0
        sa, ca = sin(th), cos(th)
        x = w * sa * end; zz = h * sgnpow(ca, 0.45) * end * (0.85 if ca < 0 else 1.0)   # flat-topped, evenly sampled across
        zz -= 1.2 * x * x                                       # the palm cups, edges curl toward the palm side
        if ca > 0:
            rel = 0.0
            for f, kx in enumerate(KX):
                xf = lerp(kx * 0.25, kx, t ** 0.7)
                rel += 0.014 * exp(-((x - xf) / 0.0065) ** 2) * smooth(0.02, 0.3, t) * (1 - smooth(0.8, 0.97, t))  # tendon
                rel += 0.011 * exp(-((x - xf) / 0.016) ** 2) * smooth(0.15, 0.4, t)                                    # metacarpal
                rel += 0.036 * exp(-((x - kx) / 0.019) ** 2 - ((y - 0.93 * Lp) / 0.028) ** 2)                         # knuckle
                if f < 3:   # sunken grooves between the metacarpals
                    xg = lerp((kx + KX[f + 1]) * 0.125, (kx + KX[f + 1]) * 0.5, t ** 0.7)
                    rel -= 0.008 * exp(-((x - xg) / 0.01) ** 2) * smooth(0.25, 0.55, t) * (1 - smooth(0.85, 0.95, t))
            rel += 0.012 * exp(-((x + ts * 0.062) / 0.018) ** 2 - (y / 0.03) ** 2)                                    # wrist bone
            zz += rel * end * ca ** 0.5
        return W + across * x + D * y + back * zz
    rings = []
    ys = [lerp(-0.06, Lp, i / 64) for i in range(65)] + [Lp + 0.035 * c for c in (0.35, 0.65, 0.85, 0.97)]
    for y in ys:
        rings.append([palm_pt(y, 2 * pi * i / 120) for i in range(120)])
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); sk.add(vs, fs, uvs)
    # four fingers: graded curl (the little finger curls most), slight fan
    LENS = (0.27, 0.2, 0.135); SC = (0.95, 1.0, 0.93, 0.78)
    FLEX = ((0.30, 0.55, 0.45), (0.38, 0.62, 0.5), (0.48, 0.72, 0.55), (0.6, 0.8, 0.6))
    for f in range(4):
        off = KX[f] / 0.055
        K = W + D * (0.92 * Lp - 0.01 * abs(off) ** 1.6) + across * KX[f] - back * (0.006 * off * off)
        d = (Matrix.Rotation(-off * 0.09 * spread * 2, 3, back) @ D).normalized()
        ax = d.cross(back).normalized()
        p = K
        for j, (ln, r0) in enumerate(zip(LENS, (0.022, 0.019, 0.016))):
            d = (Matrix.Rotation(-(FLEX[f][j] * curl + hr.uniform(-0.05, 0.05)), 3, ax) @ d).normalized()
            p = bone(sk, p, d, ln * SC[f], r0, back, head=1.0 if j < 2 else 0.9)
        talon(tal, p, d, back, 0.016, 0.2 * (0.8 + 0.2 * SC[f]))
    # thumb: opposed, low on the side of the palm
    p = W + D * 0.04 + across * (ts * 0.07) - back * 0.015
    d = (D * 1.0 + across * (ts * 0.25) - back * 0.35).normalized()
    tup = (back + across * (ts * 0.6)); tup = (tup - d * tup.dot(d)).normalized()
    ax = d.cross(tup).normalized()
    for j, (ln, r0, fl) in enumerate(((0.12, 0.028, 0.3), (0.105, 0.023, 0.6), (0.085, 0.019, 0.65))):
        d = (Matrix.Rotation(-fl * curl, 3, ax) @ d).normalized()
        p = bone(sk, p, d, ln, r0, tup, base=1.05 if j == 0 else 1.12, scutes=3)
    talon(tal, p, d, tup, 0.018, 0.19)
    ho = sk.obj('A_hand_%s' % sd, M_SKIN, col('body'))
    sub = ho.modifiers.new('Sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
    add_smooth(ho, 75); reg(ho, 'upper')
    to = child_obj(tal, 'A_hand_%s_talons' % sd, M_GILT, ho, None)
    sub = to.modifiers.new('Sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
    add_smooth(to, 75)

# ---- crossed robe collar (깃): wide band from the back of the neck, crossing at the chest, under the sash
def build_collar_band(rng):
    mb = MB(); em = MB()
    for side in (1, -1):
        pts = []
        for i in range(31):
            t = i / 30
            if t < 0.35:
                a = pi - (pi - side * 0.95) * (t / 0.35) * 0.0 + side * (pi * 0.62) * (t / 0.35) * -1
                th = pi - side * pi * 0.75 * (t / 0.35)
                z = 6.12 - 0.05 * (t / 0.35)
                p = robe_pt(th, z, 0.0) + V((0, 0, 0.0))
                p = V((p.x * 0.62, p.y * 0.85, z))
            else:
                g = (t - 0.35) / 0.65
                th = side * lerp(0.95, -0.12, g ** 0.8)
                z = lerp(6.0, 4.5, g)
                p = robe_pt(th, z, 0.03 + 0.012 * (side < 0))
            pts.append(p)
        for _ in range(3):
            pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, 30)] + [pts[-1]]
        ups = [V((p.x, p.y, 0)).normalized() for p in pts]
        sf = ribbon(mb, pts, ups, [0.24] * 31, nw=6)
        sf = orient(sf, 0.5, 0.5, ups[15])
        vine(em, sf, [(0.5, 0.04 + 0.92 * i / 120) for i in range(121)], 0.012, 0.007, rng, period=0.3, amp=0.03, fr=0.03)
        for u in (0.1, 0.9):
            flat_band(em, sf, [(u, 0.02 + 0.96 * i / 120) for i in range(121)], 0.02, 0.006)
    o = mb.obj('A_robe_collar_band', M_BLACKROBE, col('robe'))
    so = o.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.03; so.offset = 0; so.use_rim = True
    b = o.modifiers.new('EdgeBevel', 'BEVEL'); b.width = 0.008; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = radians(50)
    add_smooth(o, 55); reg(o, 'upper')
    child_obj(em, 'A_robe_collar_embroidery', M_EMBROID, o)

# ---- crimson sash, knot, ribbons, tassels, bells -------------------------------------------------------
def build_sash(rng):
    def fsb(u, v):
        th = 2 * pi * u; z = 4.2 + 0.5 * v
        p = robe_pt(th, z, 0.045)
        rn = V((p.x, p.y, 0)).normalized()
        # gathered wrap: vertical pinch folds + diagonal drag folds from the knot + soft horizontal creases
        f1 = 0.028 * sgnpow(sin(th * 26 + 2.0 * v), 0.6) * (0.5 + 0.5 * sin(v * pi))
        f2 = 0.02 * sgnpow(sin(th * 9 - 6.0 * v + 1.0), 0.7)
        f3 = 0.012 * sin(v * pi * 4 + th * 2)
        return p + rn * (f1 + f2 + f3 + 0.012 * noise.noise(V((th * 2, v * 4, 2))))
    ss = orient(Surf(fsb), 0.0, 0.5, V((0, -1, 0)))
    vs, fs, uvs = grid(ss.f, 360, 24, cu=True, flip=ss.flip)
    mb = MB(); mb.add(vs, fs, uvs)
    sash = mb.obj('A_sash', M_SASH, col('robe'))
    so = sash.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.012; so.offset = -1; so.use_rim = True
    add_smooth(sash, 60); reg(sash, 'skirt')
    K = robe_pt(-0.18, 4.42, 0.12)
    sm = MB()
    # knot core with creases + bow loops
    rings = []
    for i in range(9):
        t = i / 8
        r = 0.085 * sin(pi * (0.08 + 0.84 * t)) + 0.015
        rings.append([K + V((r * cos(a) * (1 + 0.28 * sgnpow(sin(6 * a + t * 5), 0.5)), -0.08 + r * 0.7 * sin(a), 0.12 - 0.24 * t)) for a in [2 * pi * k / 36 for k in range(36)]])
    vs, fs, uvs = loft(rings, cap0=True, cap1=True); sm.add(vs, fs, uvs)
    for sx in (-1, 1):
        pts = []
        for i in range(25):
            a = 2 * pi * i / 24
            pts.append(K + V((sx * (0.08 + 0.26 * (1 - cos(a)) * 0.5), -0.1 - 0.03 * sin(a), 0.1 * sin(a) - 0.05 * (1 - cos(a)))))
        ribbon(sm, pts, [V((0, -1, 0))] * 25, [0.13 - 0.05 * sin(pi * i / 24) for i in range(25)], twist=lambda v: 0.25 * sin(2 * pi * v), folds=0.35, nw=5)
    # long tail: down the front then flowing across the floor
    pts = []; ws = []
    for i in range(41):
        t = i / 40
        z = lerp(4.35, 0.05, smooth(0.0, 0.62, t))
        th = lerp(-0.2, -0.75, t)
        p = robe_pt(th, max(z, 0.05), 0.16)
        if t > 0.55:
            g = (t - 0.55) / 0.45
            p = p + V((-2.3 * g, -0.4 * g + 0.25 * sin(g * 5), 0.0))
            p.z = 0.04 + 0.05 * max(0.0, sin(g * 9))
        pts.append(p); ws.append(0.3 + 0.35 * t)
    ups = [V((0, -1, 0.15)) if pts[i].z > 0.3 else V((0, 0, 1)) for i in range(41)]
    for i in range(41):
        if 0.12 < pts[i].z < 0.6: ups[i] = V((0, -0.6, 0.8)).normalized()
    ribbon(sm, pts, ups, ws, twist=lambda v: 0.5 * sin(v * 7), folds=0.22, seed=3, nw=10)
    # short tail, frayed
    pts = [K + V((0.08 + 0.12 * t, -0.05 - 0.06 * t, -0.1 - 2.3 * t)) for t in [i / 20 for i in range(21)]]
    pts = [p + V((0, -0.08 * sin(pi * i / 20), 0)) for i, p in enumerate(pts)]
    ribbon(sm, pts, [V((0, -1, 0))] * 21, [0.22 + 0.06 * i / 20 for i in range(21)], twist=lambda v: 0.8 * sin(v * 4), folds=0.2, seed=5, nw=8)
    so2 = sm.obj('A_sash_knot_ribbons', M_SASH, col('robe'))
    sol = so2.modifiers.new('Thickness', 'SOLIDIFY'); sol.thickness = 0.008; sol.offset = 0
    add_smooth(so2, 70); reg(so2, 'skirt')
    # gold edge stitching band on the sash
    em = MB()
    for v in (0.06, 0.94):
        flat_band(em, ss, [(i / 160, v) for i in range(161)], 0.022, 0.006)
    for k in range(10):
        u = 0.5 + (k - 4.5) * 0.06
        blossom_flat(em, ss.at(u % 1, 0.5), ss.N(u % 1, 0.5), V((0, 0, 1)), 0.045, 0.008)
    child_obj(em, 'A_sash_embroidery', M_EMBROID, sash)
    # tassels and bells
    kn = MB(); thr = MB(); rc = MB(); bl = MB()
    top = K + V((0.0, -0.06, -0.2))
    cpts = hang(top, 0.85, 8, sway=(0.03, -0.05)); cord(rc, cpts, 0.018)
    tassel(kn, thr, cpts[-1], 0.75, 0.075, rng)
    for (th, L, nb) in ((-0.62, 1.15, 3), (-0.9, 0.8, 2), (0.55, 0.95, 2)):
        t0 = robe_pt(th, 4.25, 0.1)
        cpts = hang(t0, L, 10, sway=(0.0, -0.05))
        cord(rc, cpts, 0.014)
        for b in range(nb):
            p = cpts[-1] + V((0, 0, (L / nb) * b))
            bell(bl, p - V((0, 0, 0.02)), 0.13 - 0.02 * b)
        tassel(kn, thr, cpts[-1] - V((0, 0, 0.18)), 0.4, 0.045, rng)
    o = rc.obj('A_sash_cords', M_SASH, col('robe'), smooth_ang=60); reg(o, 'skirt')
    child_obj(kn, 'A_sash_tassel_knots', M_SASH, o, 60)
    child_obj(thr, 'A_sash_tassel_threads', M_SASH, o, 60)
    child_obj(bl, 'A_sash_bells', M_GILT, o, 50)
    return sash

# ---- bird feet ---------------------------------------------------------------------------------------
def build_feet(rng):
    for (sx, top, ank, yaw) in ((-1, V((-0.34, -0.95, 1.05)), V((-0.38, -1.42, 0.17)), 0.18), (1, V((0.36, -0.8, 1.05)), V((0.44, -1.22, 0.17)), -0.3)):
        sk = MB(); tl = MB()
        rings = []
        for i in range(17):
            t = i / 16
            c = top.lerp(ank, t)
            r = 0.085 - 0.02 * t + 0.012 * (1 if (i % 2) else 0) * 0.5
            rings.append(ring_pts(c, V((1, 0, 0)), V((0, 1, 0)).cross((ank - top).normalized()).normalized() * -1, r, r * 0.9, 12))
        vs, fs, uvs = loft(rings, cap0=True); sk.add(vs, fs, uvs)
        vs, fs, uvs = ellipsoid(ank, 0.1, 0.1, 0.085, 12, 8); sk.add(vs, fs, uvs)
        fwd = Matrix.Rotation(yaw, 3, 'Z') @ V((0, -1, 0))
        for k, (ang, L) in enumerate(((-0.42, 0.48), (0.0, 0.58), (0.42, 0.46), (pi, 0.3))):
            d = (Matrix.Rotation(ang, 3, 'Z') @ fwd).normalized()
            axis = d.cross(V((0, 0, 1))).normalized()
            p = ank + d * 0.05
            segs = 3 if k < 3 else 2
            pts = []
            for j in range(segs * 6 + 1):
                t = j / (segs * 6)
                q = p + d * (L * t) + V((0, 0, -0.1 * sin(pi * min(1.0, t * 1.3)) * 0 - 0.11 * t + 0.04 * sin(pi * t)))
                pts.append(q)
            rs_ = [0.05 * (1 - 0.35 * j / len(pts)) * (1 + 0.15 * (1 if (j % 6) in (0, 1) else 0)) for j in range(len(pts))]
            vs, fs, uvs = sweep(pts, [V((0, 0, 1))] * len(pts), circle_prof(1.0, 10, 0.85), scales=rs_, cap=True); sk.add(vs, fs, uvs)
            e = pts[-1]; rings = []
            for j in range(10):
                t = j / 9
                dd = (Matrix.Rotation(-1.2 * t, 3, axis) @ d).normalized()
                c = e + d * (0.15 * t) + (dd - d) * 0.07 * t
                rr = 0.04 * (1 - t) ** 0.85 + 0.002
                rings.append(ring_pts(c, V((0, 0, 1)), axis, rr, rr * 0.75, 10))
            vs, fs, uvs = loft(rings, cap1=True); tl.add(vs, fs, uvs)
        o = sk.obj('A_foot_%s' % ('L' if sx > 0 else 'R'), M_SKIN, col('body'), smooth_ang=55); reg(o, 'skirt')
        child_obj(tl, 'A_foot_%s_talons' % ('L' if sx > 0 else 'R'), M_GILT, o, 50)

# ---- long iridescent tail sweeping the floor ----------------------------------------------------------
TAIL_ROOT = V((0.12, 0.42, 3.3))
def tail_path(L, fan, n=56):
    d0 = V((0.25, 0.55, -0.8)).normalized()
    G = TAIL_ROOT + V((0.5, 1.3, -3.22))
    P0 = TAIL_ROOT; P1 = TAIL_ROOT + d0 * 1.5; P2 = G - V((0.3, 1.0, 0)); P3 = G
    dense = []
    for i in range(200):
        t = i / 199
        dense.append(P0 * (1 - t) ** 3 + P1 * 3 * (1 - t) ** 2 * t + P2 * 3 * (1 - t) * t * t + P3 * t ** 3)
    dirg = (P3 - P2).normalized(); dirg.z = 0; dirg.normalize(); dirg = Matrix.Rotation(-0.55, 3, 'Z') @ dirg
    for i in range(1, 260):
        a = fan * smooth(0, 120, i)
        dd = Matrix.Rotation(a, 3, 'Z') @ dirg
        dense.append(dense[-1] + dd * 0.045)
    acc = [0.0]
    for i in range(1, len(dense)): acc.append(acc[-1] + (dense[i] - dense[i - 1]).length)
    pts = []; j = 0
    for k in range(n + 1):
        sl = L * k / n
        while j < len(acc) - 2 and acc[j + 1] < sl: j += 1
        f = (sl - acc[j]) / max(acc[j + 1] - acc[j], 1e-9)
        pts.append(dense[j].lerp(dense[j + 1], clamp(f)))
    for k in range(n + 1):
        t = k / n
        pts[k] = pts[k] + V((0, 0, 0.55 * sin(pi * smooth(0.35, 1.0, t)) * (L / 7.0) + 0.25 * smooth(0.9, 1.0, t)))
    SS = []
    for k in range(n + 1):
        t = k / n
        d = (pts[min(k + 1, n)] - pts[max(k - 1, 0)]).normalized()
        sv = -d.cross(V((0, 0, 1))).normalized()
        SS.append((Matrix.Rotation(0.55 * sin(pi * smooth(0.3, 1.0, t)), 3, d) @ sv).normalized())
    return pts, SS

def build_tail(rng):
    tm = MB()
    lens = [7.2, 6.8, 6.0, 5.3, 4.6, 4.0]
    for i, L in enumerate(lens):
        for side in (1, -1):
            fan = -1.05 + side * (0.05 + 0.07 * i) + rng.uniform(-0.03, 0.03)
            pts, SS = tail_path(L, fan)
            pts = [p + V((0, 0, 0.05 + 0.02 * (len(lens) - i))) for p in pts]
            f = feather(L, 0.6 - 0.03 * i, rng, sp=0.022, t0=0.05, path=(pts, SS), asym=0.2 * side, tipr=0.85,
                        splits=rng.choice((1, 2, 2, 3)), ragged=0.12 if i in (2, 4) else 0.04, angle=(52, 28), cup=0.08, curl=0.05, gap=0.1)
            tm.merge(f)
    o = tm.obj('A_tail_feathers', M_FIRID, col('body'), smooth_ang=70)
    reg(o, 'tail')

# ---- thin gold ring halo around a black sun ------------------------------------------------------------
HALO_C = V((0, 0.8, 6.62))
def build_halo(rng):
    c = HALO_C; ax1 = V((1, 0, 0)); ax2 = V((0, 0, 1)); n = V((0, -1, 0))
    R = 2.3
    prof = [(-0.07, -0.03), (-0.07, 0.03), (-0.05, 0.05), (0.05, 0.05), (0.07, 0.03), (0.07, -0.03), (0.05, -0.05), (-0.05, -0.05)]
    N = 240
    rings = []
    for i in range(N):
        a = 2 * pi * i / N; rdir = ax1 * cos(a) + ax2 * sin(a)
        rings.append([c + rdir * (R + x) + n * y for (x, y) in prof])
    m = len(prof); vs = [q for r in rings for q in r]; fs = []
    for i in range(N):
        for j in range(m):
            i1 = (i + 1) % N; j1 = (j + 1) % m
            fs.append((i * m + j, i1 * m + j, i1 * m + j1, i * m + j1))
    mb = MB(); mb.add(vs, fs)
    ho = mb.obj('A_halo_ring', M_BRASS, col('halo'))
    b = ho.modifiers.new('EdgeBevel', 'BEVEL'); b.width = 0.008; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = radians(30)
    add_smooth(ho, 40); reg(ho, 'halo')
    # outer and inner beaded rims, vine-and-blossom relief on the face
    rel = MB()
    for rr in (R + 0.1, R - 0.1):
        for i in range(int(2 * pi * rr / 0.045)):
            a = i * 0.045 / rr
            vs, fs, uvs = ellipsoid(c + (ax1 * cos(a) + ax2 * sin(a)) * rr, 0.017, 0.017, 0.017, 6, 4); rel.add(vs, fs, uvs)
    face = orient(Surf(lambda u, v: c + (ax1 * cos(2 * pi * u) + ax2 * sin(2 * pi * u)) * (R + (v - 0.5) * 0.12) + n * 0.05), 0.3, 0.5, n)
    vine(rel, face, [(i / 600, 0.5) for i in range(601)], 0.014, 0.012, rng, period=0.38, amp=0.028, fr=0.04)
    # four blossom clusters and leaf sprays breaking the outline
    for k in range(8):
        a = 2 * pi * k / 8 + pi / 8
        d = ax1 * cos(a) + ax2 * sin(a)
        for j in range(3):
            q = c + d * (R + 0.02 + 0.09 * (j - 1)) + (d.cross(n)) * 0.12 * (j - 1)
            blossom3d(rel, q + n * 0.06, n, 0.075 if j == 1 else 0.05, rng)
        for sgn in (-1, 1):
            t = d.cross(n) * sgn
            leaf_flat(rel, c + d * (R + 0.08) + n * 0.05, n, (t + d * 0.5).normalized(), 0.22, 0.06, 0.015)
    child_obj(rel, 'A_halo_relief', M_GILT, ho)
    # black sun disc behind the ring: shallow dome, lipped rim, faint turned rings
    def fd(u, v):
        a = 2 * pi * u; r = 2.16 * v
        h = 0.1 * (1 - v * v) + 0.02 * smooth(0.95, 1.0, v) - 0.003 * sin(v * 90) * smooth(0.3, 0.9, v)
        return c + (ax1 * cos(a) + ax2 * sin(a)) * r + n * h + V((0, 0.16, 0))
    ds = orient(Surf(fd), 0.3, 0.5, n)
    vs, fs, uvs = grid(ds.f, 120, 60, cu=True, flip=ds.flip)
    dm = MB(); dm.add(vs, fs, uvs)
    do = dm.obj('A_black_sun', M_DARK, col('halo'))
    so = do.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.05; so.offset = -1; so.use_rim = True
    add_smooth(do, 40); do.parent = ho
    # bracket from the upper back to the back of the disc (hidden mount) + four ring spokes behind the disc
    st = MB()
    pts = [V((0, 0.36, 5.55)), V((0, 0.62, 5.7)), V((0, 0.92, 5.95))]
    vs, fs, uvs = sweep(pts, [V((0, 0, 1))] * 3, circle_prof(0.07, 8), cap=True); st.add(vs, fs, uvs)
    for k in range(4):
        a = 2 * pi * k / 4 + pi / 4
        d = ax1 * cos(a) + ax2 * sin(a)
        vs, fs, uvs = sweep([c + d * 2.0 + V((0, 0.2, 0)), c + d * (R - 0.04) + V((0, 0.05, 0))], [n] * 2, circle_prof(0.03, 6), cap=True); st.add(vs, fs, uvs)
    child_obj(st, 'A_halo_mount', M_BRONZE, ho, 45)

# ================================================================================================ death -> magpie
F_REST, F_HOLD, F_D1, F_D1H, F_D2, F_D3, F_D4, F_END = 1, 12, 40, 50, 75, 110, 150, 160
HIDDEN = Matrix.Translation((0, 0, 3.0)) @ Matrix.Diagonal((1e-4, 1e-4, 1e-4, 1))
HEAP_C = V((0.0, -0.05, 0.0))

def build_husk(rng):
    """The empty husk after death: collapsed robe mound with mantle feathers, ivory pleats and the sash spilling out."""
    objs = []
    def R_(th): return 1.95 + 0.25 * noise.noise(V((cos(th) * 1.5, sin(th) * 1.5, 4.0))) + 0.75 * max(0.0, sin(th)) ** 2 * 0 + 0.7 * max(0.0, cos(th - pi / 2)) ** 3
    def fh(u, v):
        th = 2 * pi * u
        r = R_(th) * v
        h = 1.45 * (1 - v * v) ** 1.4
        h += 0.11 * sgnpow(sin(7 * th + 4 * v + 1.0), 0.7) * 4 * v * (1 - v)
        h += 0.09 * noise.noise(V((cos(th) * 3 * v, sin(th) * 3 * v, 7.0)))
        h -= 0.28 * exp(-(v / 0.16) ** 2)
        h = max(h, 0.0) + 0.02
        return HEAP_C + V((r * cos(th), r * sin(th), h))
    hs = orient(Surf(fh), 0.25, 0.5, V((0, 0, 1)))
    vs, fs, uvs = grid(hs.f, 120, 50, flip=hs.flip)
    mb = MB(); mb.add(vs, fs, uvs)
    heap = mb.obj('A_husk_robe', M_BLACKROBE, col('death'))
    so = heap.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.03; so.offset = -1; so.use_rim = True
    add_smooth(heap, 60); objs.append(heap)
    em = MB()
    flat_band(em, hs, [(0.55 + 0.4 * i / 120, 0.97) for i in range(121)], 0.03, 0.008)
    vine(em, hs, [(0.55 + 0.4 * i / 160, 0.9) for i in range(161)], 0.014, 0.007, rng, period=0.4, amp=0.03, fr=0.04)
    child_obj(em, 'A_husk_robe_embroidery', M_EMBROID, heap)
    # ivory pleats spilling at the front
    def fi(u, v):
        th = -pi / 2 + (u - 0.5) * 2.4
        r = (R_(th) * 0.92) + 0.45 * v
        x = (u * 60) % 1.0
        h = 0.22 * (1 - v) ** 1.2 + 0.02 + 0.02 * (abs(x - 0.5) * 2)
        return HEAP_C + V((r * cos(th), r * sin(th), h))
    isf = orient(Surf(fi), 0.5, 0.5, V((0, 0, 1)))
    vs, fs, uvs = grid(isf.f, 180, 10, flip=isf.flip)
    mb = MB(); mb.add(vs, fs, uvs)
    iv = mb.obj('A_husk_ivory', M_IVORY, col('death'))
    so = iv.modifiers.new('Thickness', 'SOLIDIFY'); so.thickness = 0.015; so.offset = -1
    add_smooth(iv, 50); objs.append(iv)
    # mantle feathers fallen across the top of the mound
    fw = MB(); fb = MB()
    for i in range(70):
        th = rng.uniform(0, 2 * pi); v = rng.uniform(0.12, 0.6)
        base = hs.f(th / (2 * pi), v) + V((0, 0, 0.03))
        out = V((cos(th), sin(th), 0))
        p2 = hs.f(th / (2 * pi), min(v + 0.15, 0.99))
        d = (p2 - base).normalized()
        L = rng.uniform(0.6, 1.3); W = L * 0.33
        f = feather(L, W, rng, sp=0.013, curve=-rng.uniform(0.2, 0.6), side_curve=rng.uniform(-0.3, 0.3), tipr=0.9,
                    splits=rng.choice((0, 1, 2)), ragged=rng.uniform(0, 0.3), barb_seg=2, angle=(60, 40), cup=0.25)
        up = V((0, 0, 1)); up = (up - d * up.dot(d)).normalized()
        (fw if i < 48 else fb).merge(f, look_M(base, d, up))
    o = fw.obj('A_husk_mantle_white', M_FWHITE, col('death'), smooth_ang=70); objs.append(o)
    o = fb.obj('A_husk_feathers_black', M_FBLACK, col('death'), smooth_ang=70); objs.append(o)
    # the sash flowing out of the husk across the floor
    sm = MB()
    pts = [HEAP_C + V((-0.6 - 2.4 * t, -1.0 - 0.6 * t + 0.3 * sin(t * 5), 0.03 + 0.35 * (1 - t) ** 3)) for t in [i / 30 for i in range(31)]]
    ribbon(sm, pts, [V((0, 0, 1))] * 31, [0.35 + 0.3 * i / 30 for i in range(31)], twist=lambda v: 0.4 * sin(v * 6), folds=0.2, seed=9, nw=10)
    pts = [HEAP_C + V((0.4 + 0.8 * t, -1.2 - 0.4 * t, 0.03 + 0.25 * (1 - t) ** 3)) for t in [i / 16 for i in range(17)]]
    ribbon(sm, pts, [V((0, 0, 1))] * 17, [0.25] * 17, twist=lambda v: 0.6 * sin(v * 5), folds=0.2, seed=11, nw=6)
    o = sm.obj('A_husk_sash', M_SASH, col('death')); sol = o.modifiers.new('Thickness', 'SOLIDIFY'); sol.thickness = 0.008
    add_smooth(o, 70); objs.append(o)
    return objs

def build_death(rng):
    G_up = Matrix.Translation((0, -0.2, -1.5)) @ Rx(32, V((0, 0, 4.45))) @ Ry(-8, V((0, 0, 4.45)))
    G1 = {'upper': G_up, 'head': G_up @ Rx(48, V((0, 0, 6.6))) @ Ry(-20, V((0, 0, 6.6))),
          'halo': Matrix.Translation((0.3, 0.5, -1.6)) @ Ry(24, HALO_C) @ Rx(-28, HALO_C),
          'skirt': Matrix.Diagonal((1.14, 1.14, 0.66, 1.0)), 'tail': Matrix.Identity(4)}
    for (o, seg) in PIECES:
        key_obj(o, Matrix.Identity(4), F_REST); key_obj(o, Matrix.Identity(4), F_HOLD)
        M1 = G1.get(seg, Matrix.Identity(4))
        if o.name.startswith('A_foot'): M1 = Matrix.Identity(4)
        if seg in ('upper', 'head'):
            jit = V((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 0.2))) * 0.03
            M1 = Matrix.Translation(jit) @ M1
        key_obj(o, M1, F_D1); key_obj(o, M1, F_D1H)
        # collapse: the vessel empties
        if o.name == 'A_mask':
            pts = obj_points(o, 3)
            M2 = Matrix.Translation(V((1.55, -1.55, 0)) - V((HC.x, HC.y, 0))) @ Rz(-35, HC) @ Ry(78, HC) @ Rx(-10, HC)
            M2 = drop_to_ground(M2, pts, 0.0)
        elif o.name == 'A_tail_feathers':
            M2 = Matrix.Translation((0.0, 0.25, 0.0)) @ Matrix.Diagonal((1, 1, 0.12, 1))
        else:
            M2 = HIDDEN
        key_obj(o, M2, F_D2 - 1 if M2 is HIDDEN else F_D2); key_obj(o, M2, F_END)
    for o in build_husk(rng):
        key_obj(o, HIDDEN, F_REST); key_obj(o, HIDDEN, F_D2 - 2); key_obj(o, Matrix.Identity(4), F_D2 - 1); key_obj(o, Matrix.Identity(4), F_END)
    def spill(name, n, f_on, airborne, white=False, center=V((0, -0.1, 0)), rmax=3.2):
        mb = MB()
        for i in range(n):
            L = rng.uniform(0.3, 1.0); W = L * rng.uniform(0.25, 0.33)
            f = feather(L, W, rng, sp=W * 0.08, curve=-rng.uniform(0.2, 0.7), side_curve=rng.uniform(-0.3, 0.3), twist=rng.uniform(-0.5, 0.5),
                        tipr=rng.uniform(0.6, 1.0), splits=rng.choice((0, 1, 2)), ragged=rng.uniform(0, 0.3), barb_seg=2, angle=(58, 36))
            a = rng.uniform(0, 2 * pi); r = rng.uniform(0.5, rmax)
            if airborne and rng.random() < 0.6:
                p = center + V((r * cos(a) * 0.7, r * sin(a) * 0.7, rng.uniform(0.8, 5.0)))
                M = Matrix.Translation(p) @ Euler((rng.uniform(-1.2, 1.2), rng.uniform(-1.2, 1.2), rng.uniform(-pi, pi))).to_matrix().to_4x4()
            else:
                p = center + V((r * cos(a), r * sin(a), 0.03))
                M = Matrix.Translation(p) @ Euler((rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), rng.uniform(-pi, pi))).to_matrix().to_4x4()
            mb.merge(f, M)
        o = mb.obj(name, M_FWHITE if white else M_FBLACK, col('death'), smooth_ang=70)
        key_obj(o, HIDDEN, F_REST); key_obj(o, HIDDEN, f_on - 1); key_obj(o, Matrix.Identity(4), f_on); key_obj(o, Matrix.Identity(4), F_END)
        return o
    spill('A_fx_feathers_loosening', 16, F_D1 - 4, True, center=V((0, 0, 2.0)), rmax=1.6)
    for o in (spill('A_fx_feathers_burst_black', 30, F_D2 - 4, True), spill('A_fx_feathers_burst_white', 22, F_D2 - 4, True, white=True)):
        key_obj(o, Matrix.Identity(4), F_D3 + 15); key_obj(o, HIDDEN, F_D3 + 16)
    spill('A_fx_feathers_settled', 26, F_D3 - 4, False, rmax=3.6)
    # rising spiral of loose feathers around the escaping bird (the 'smoke' of the concept)
    mb = MB()
    for i in range(40):
        t = i / 39
        a = t * 5 * pi; r = 0.4 + 0.9 * t
        p = HEAP_C + V((0.25 + r * cos(a), -0.3 + r * sin(a), 1.2 + 3.2 * t))
        L = rng.uniform(0.25, 0.6)
        f = feather(L, L * 0.3, rng, sp=L * 0.025, curve=-0.4, twist=rng.uniform(-0.6, 0.6), barb_seg=2, splits=rng.choice((0, 1)))
        mb.merge(f, Matrix.Translation(p) @ Euler((rng.uniform(-1.5, 1.5), rng.uniform(-1.5, 1.5), a)).to_matrix().to_4x4())
    o = mb.obj('A_fx_feathers_spiral', M_FWHITE, col('death'), smooth_ang=70)
    key_obj(o, HIDDEN, F_REST); key_obj(o, HIDDEN, F_D3 - 9); key_obj(o, Matrix.Identity(4), F_D3 - 8); key_obj(o, Matrix.Identity(4), F_D3 + 15)
    key_obj(o, HIDDEN, F_D3 + 16); key_obj(o, HIDDEN, F_END)
    me = build_magpie(rng, 'emerge'); mf = build_magpie(rng, 'flight')
    Me = Matrix.Translation(HEAP_C + V((0.25, -0.3, 1.3))) @ Matrix.Rotation(radians(-40), 4, 'Z') @ Matrix.Rotation(radians(-10), 4, 'X')
    Mf = Matrix.Translation(V((9.6, -9.6, 5.5))) @ Matrix.Rotation(radians(-40), 4, 'Z') @ Matrix.Rotation(radians(24), 4, 'X') @ Matrix.Rotation(radians(-12), 4, 'Y')
    key_obj(me, HIDDEN, F_REST); key_obj(me, HIDDEN, F_D3 - 9); key_obj(me, Me, F_D3 - 8); key_obj(me, Me, F_D3 + 15); key_obj(me, HIDDEN, F_D3 + 16); key_obj(me, HIDDEN, F_END)
    key_obj(mf, HIDDEN, F_REST); key_obj(mf, HIDDEN, F_D3 + 15); key_obj(mf, Mf, F_D3 + 16); key_obj(mf, Mf, F_END)
    for o in bpy.data.objects:
        ad = o.animation_data
        if not (ad and ad.action): continue
        fcs = []
        try:
            fcs = list(ad.action.fcurves)
        except Exception:
            for layer in ad.action.layers:
                for strip in layer.strips:
                    for cb in strip.channelbags: fcs.extend(cb.fcurves)
        stepped = o.name.startswith(('A_fx', 'A_magpie', 'A_husk'))
        for fc in fcs:
            for kp in fc.keyframe_points: kp.interpolation = 'CONSTANT' if stepped else 'BEZIER'
    scn.frame_start = F_REST; scn.frame_end = F_END
    for nm, fr in (('death_1', F_D1), ('death_2', F_D2), ('death_3', F_D3), ('death_4', F_D4)):
        scn.timeline_markers.new(nm, frame=fr)

# ------------------------------------------------------------------------------------------------ review focus empties
def focus(name, target, from_dir, dist):
    e = bpy.data.objects.new(name, None); scn.collection.objects.link(e)
    fwd = (-V(from_dir)).normalized()
    e.location = target; e.rotation_mode = 'QUATERNION'; e.rotation_quaternion = fwd.to_track_quat('Y', 'Z'); e['dist'] = dist
    e.empty_display_size = 0.3
    return e

def build_focus():
    focus('FOCUS_HELM', HC + V((0.0, -0.5, -0.12)), (0.8, -1.0, 0.08), 4.0)
    focus('FOCUS_CHEST', V((0.35, -0.45, 5.85)), (0.55, -1.0, 0.18), 3.4)
    focus('FOCUS_MATERIAL', robe_pt(-0.25, 4.3, 0.2), (-0.45, -1.0, 0.15), 2.2)
    tp, _ = tail_path(7.2, -1.05)
    focus('FOCUS_WING', tp[47] + V((0, 0, 0.3)), (0.35, -1.0, 0.9), 2.8)

def main():
    rng = random.Random(20261215)
    build_robes(rng); build_torso(rng); build_head(rng); build_mantle(rng); build_arms(rng)
    build_collar_band(rng); build_sash(rng); build_feet(rng); build_tail(rng); build_halo(rng)
    if not os.environ.get('A_NODEATH'): build_death(rng)
    scn.frame_set(F_REST)
    build_focus()
    bpy.ops.wm.save_as_mainfile(filepath=os.environ.get('A_OUT', OUTBLEND), compress=True)
    print('build_A: saved objects', len(ROOT.all_objects))

if not os.environ.get('A_TEST'):
    main()
