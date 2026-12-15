"""Boss v2 clay gate: identical clay renders for every candidate design.

Do not edit per candidate. The lead owns this file, so every design is judged under the same cameras, light and clay.

Usage:
  blender -b <candidate.blend> --python blender/boss_v2/clay_render.py -- --out <dir> [--samples 48] [--res 1920x1080] [--only 01,04]

What the candidate .blend must contain:
  - Collection "BOSS_V2": everything that belongs to the boss in the frame being judged. Feet on z=0, facing -Y
    (Blender's front view looks at its face), centred on the origin.
  - Optional empties (not in BOSS_V2) to aim the close-ups. Each empty's location is the focus point. The camera looks
    along the empty's local +Y axis, i.e. it sits at location - (local +Y) * dist. Custom property "dist" in metres
    (clamped 0.6..6) sets the distance. Defaults are used when an empty is missing.
      FOCUS_HELM, FOCUS_CHEST (breastplate + pauldron), FOCUS_MATERIAL (metal meeting cloth), FOCUS_WING (feathers).
  - Timeline markers death_1 .. death_4 (in order): four moments of the death -> magpie transformation, which are
    rendered as a 2x2 sheet from the 45-degree camera. Without markers, view 09 is skipped and reported missing.

Clay: every material keeps only its Alpha and Normal inputs; base colour, metal, roughness, emission and
transmission are replaced by one neutral grey. Non-Principled materials become plain clay.
"""
import bpy, sys, os, math, json
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = os.path.abspath(arg('--out', 'clay_out'))
SAMPLES = int(arg('--samples', '48'))
RW, RH = (int(v) for v in arg('--res', '1920x1080').split('x'))
ONLY = set(arg('--only', '').split(',')) - {''}
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
KNIGHT = os.path.join(HERE, '..', 'knight.blend')

scn = bpy.context.scene
if 'BOSS_V2' not in bpy.data.collections:
    raise SystemExit('clay_render: collection BOSS_V2 missing')
BOSS = bpy.data.collections['BOSS_V2']

# ---------- isolate: only BOSS_V2 (and its children) renders ----------
def all_objs(col):
    s = set(col.objects)
    for c in col.children: s |= all_objs(c)
    return s
boss_objs = all_objs(BOSS)
# objects the boss depends on (rig parents, deform targets) stay in the scene but hidden from render
for o in scn.objects:
    if o not in boss_objs:
        o.hide_render = True
for o in boss_objs:
    if o.type in ('MESH', 'CURVE', 'SURFACE', 'META', 'FONT', 'CURVES'):
        o.hide_render = False

# ---------- clay materials ----------
CLAY = (0.42, 0.42, 0.42, 1.0)
def clayify(mat):
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    pr = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED']
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL']
    if not pr or not out:
        nt.nodes.clear()
        o = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(p.outputs[0], o.inputs[0]); pr = [p]; out = [o]
    for p in pr:
        for name, val in (('Base Color', CLAY), ('Metallic', 0.0), ('Roughness', 0.55),
                          ('Emission Strength', 0.0), ('Transmission Weight', 0.0), ('Subsurface Weight', 0.0),
                          ('Coat Weight', 0.0), ('Sheen Weight', 0.0), ('Specular IOR Level', 0.5)):
            s = p.inputs.get(name)
            if s is None: continue
            for l in list(s.links): nt.links.remove(l)
            try: s.default_value = val
            except Exception: pass
    # the output must be fed by a Principled (directly or through a mix that keeps alpha): force direct
    o = out[0]
    for l in list(o.inputs['Surface'].links): nt.links.remove(l)
    nt.links.new(pr[0].outputs[0], o.inputs['Surface'])
    for l in list(o.inputs['Volume'].links): nt.links.remove(l)
    for l in list(o.inputs['Displacement'].links): nt.links.remove(l)
seen = set()
for o in boss_objs:
    if o.type != 'MESH': continue
    if not o.material_slots:
        m = bpy.data.materials.new('CLAY_default'); o.data.materials.append(m)
    for sl in o.material_slots:
        if sl.material and sl.material.name not in seen:
            seen.add(sl.material.name); clayify(sl.material)

# ---------- render settings ----------
scn.render.engine = 'CYCLES'
scn.cycles.device = 'CPU'
scn.cycles.samples = SAMPLES
scn.cycles.use_denoising = True
try: scn.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: pass
scn.cycles.max_bounces = 6
scn.render.resolution_x, scn.render.resolution_y, scn.render.resolution_percentage = RW, RH, 100
scn.render.film_transparent = False
scn.view_settings.view_transform = 'AgX'
try: scn.view_settings.look = 'None'
except Exception: pass
scn.render.image_settings.file_format = 'PNG'
scn.render.image_settings.color_mode = 'RGB'

# world: neutral soft grey
w = bpy.data.worlds.new('CLAY_world'); scn.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.20, 0.20, 0.21, 1); bg.inputs[1].default_value = 0.6

# ---------- bounds (frame 1 unless markers say otherwise) ----------
def bounds(frame=None):
    if frame is not None: scn.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9)); hi = -lo
    for o in boss_objs:
        if o.type != 'MESH' or o.hide_render: continue
        oe = o.evaluated_get(dg)
        for c in oe.bound_box:
            p = oe.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi
rest_frame = scn.frame_start
lo, hi = bounds(rest_frame)
H = max(hi.z - lo.z, 1.0); W = max(hi.x - lo.x, hi.y - lo.y, 1.0)
ctr = (lo + hi) / 2

# ---------- floor + lights (scaled to the boss) ----------
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=max(H, W) * 4, fill_type='NGON', location=(ctr.x, ctr.y, 0))
floor = bpy.context.active_object; floor.name = 'CLAY_floor'
fm = bpy.data.materials.new('CLAY_floor_m'); fm.use_nodes = True
fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.30, 0.30, 0.30, 1)
fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
floor.data.materials.append(fm)

def area(name, loc, energy, size):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = size
    ob = bpy.data.objects.new(name, d); scn.collection.objects.link(ob); ob.location = loc
    dirv = (ctr + Vector((0, 0, H * 0.1))) - Vector(loc)
    ob.rotation_euler = dirv.to_track_quat('-Z', 'Y').to_euler()
    return ob
s = H / 7.0  # energies tuned for a ~7 m figure, scale with area
area('CLAY_key', (ctr.x - H * 0.9, ctr.y - H * 1.1, H * 1.3), 1900 * s * s, H * 0.6)
area('CLAY_fill', (ctr.x + H * 1.2, ctr.y - H * 0.6, H * 0.5), 700 * s * s, H * 0.9)
area('CLAY_rim', (ctr.x + H * 0.5, ctr.y + H * 1.3, H * 1.1), 2400 * s * s, H * 0.4)

# ---------- knight scale proxy (views 01 and 08) ----------
knight = []
try:
    with bpy.data.libraries.load(KNIGHT, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
    for o in dst.objects:
        if o is None: continue
        scn.collection.objects.link(o)
        if o.type == 'MESH':
            o.hide_render = True; knight.append(o)
            for sl in o.material_slots:
                if sl.material and sl.material.name not in seen:
                    seen.add(sl.material.name); clayify(sl.material)
        elif o.type == 'ARMATURE':
            o.hide_render = True
    karm = next((o for o in dst.objects if o and o.type == 'ARMATURE'), None)
    kroots = [o for o in dst.objects if o and o.parent is None]
except Exception as e:
    print('clay_render: knight proxy unavailable:', e); karm = None; kroots = []
def place_knight(loc, yaw):
    for o in kroots:
        o.location = loc; o.rotation_euler = (0, 0, yaw)
def show_knight(v):
    for o in knight: o.hide_render = not v

# ---------- camera ----------
cd = bpy.data.cameras.new('CLAY_cam'); cam = bpy.data.objects.new('CLAY_cam', cd)
scn.collection.objects.link(cam); scn.camera = cam
cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24; cd.clip_start = 0.02; cd.clip_end = 2000
def look(frm, to, lens=None, fov_v=None):
    cam.location = frm
    cam.rotation_euler = (Vector(to) - Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    if fov_v is not None: cd.lens = 12 / math.tan(math.radians(fov_v) / 2)
    elif lens is not None: cd.lens = lens
def full_body(az_deg, frame=None, lens=50):
    l, h = (lo, hi) if frame is None else bounds(frame)
    hh = h.z - l.z; c = (l + h) / 2
    fv = 2 * math.atan(12 / lens); fh = 2 * math.atan(math.tan(fv / 2) * RW / RH)
    a = math.radians(az_deg)
    ww = abs((h.x - l.x) * math.cos(a)) + abs((h.y - l.y) * math.sin(a))
    dd = abs((h.x - l.x) * math.sin(a)) + abs((h.y - l.y) * math.cos(a))
    dist = max(hh * 0.56 / math.tan(fv / 2), ww * 0.54 / math.tan(fh / 2)) + dd * 0.5
    d = Vector((math.sin(a), -math.cos(a), 0))
    target = Vector((c.x, c.y, l.z + hh * 0.5))
    look(target + d * dist + Vector((0, 0, hh * 0.06)), target, lens=lens)

def render(path):
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('clay_render: wrote', path)

def focus(name, default_target, default_dir, default_dist, lens=70):
    e = bpy.data.objects.get(name)
    if e is not None:
        t = e.matrix_world.translation.copy()
        fwd = (e.matrix_world.to_3x3() @ Vector((0, 1, 0))).normalized()
        dist = max(0.6, min(6.0, float(e.get('dist', default_dist))))
    else:
        t = Vector(default_target); fwd = Vector(default_dir).normalized(); dist = default_dist
    look(t - fwd * dist, t, lens=lens)

def compose(paths, out, cols):
    imgs = [bpy.data.images.load(p) for p in paths]
    w, h = imgs[0].size; rows = math.ceil(len(imgs) / cols)
    sc = 1.0 / cols if cols > 1 else 1.0
    tw, th = int(w * sc), int(h * sc)
    canvas = bpy.data.images.new('sheet', tw * cols, th * rows)
    import numpy as np
    buf = np.zeros((th * rows, tw * cols, 4), dtype=np.float32); buf[..., 3] = 1
    for i, im in enumerate(imgs):
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        ys = (np.arange(th) * h // th); xs = (np.arange(tw) * w // tw)
        a = a[ys][:, xs]
        r, c = divmod(i, cols); r = rows - 1 - r
        buf[r * th:(r + 1) * th, c * tw:(c + 1) * tw] = a
    canvas.pixels = buf.ravel()
    canvas.filepath_raw = out; canvas.file_format = 'PNG'; canvas.save()
    for p in paths: os.remove(p)
    print('clay_render: wrote', out)

def want(k): return not ONLY or k in ONLY
report = {'H': H, 'W': W, 'missing': []}
scn.frame_set(rest_frame)
show_knight(False)

if want('01'):
    place_knight((ctr.x + min(W * 0.2, 3.5), lo.y - 1.5, 0), 0); show_knight(bool(knight))
    full_body(0); render(os.path.join(OUT, '01_front.png')); show_knight(False)
if want('02'):
    full_body(45); render(os.path.join(OUT, '02_three_quarter.png'))
if want('03'):
    a = os.path.join(OUT, '_side.png'); b = os.path.join(OUT, '_back.png')
    full_body(90); render(a); full_body(180); render(b)
    compose([a, b], os.path.join(OUT, '03_side_back.png'), 2)
if want('04'):
    focus('FOCUS_HELM', (ctr.x, ctr.y, lo.z + H * 0.86), (0.25, 1, -0.05), H * 0.16, lens=85)
    render(os.path.join(OUT, '04_helm_close.png'))
if want('05'):
    focus('FOCUS_CHEST', (ctr.x - W * 0.12, ctr.y, lo.z + H * 0.68), (0.35, 1, -0.1), H * 0.28, lens=70)
    render(os.path.join(OUT, '05_chest_pauldron.png'))
if want('06'):
    focus('FOCUS_MATERIAL', (ctr.x, ctr.y, lo.z + H * 0.45), (0.2, 1, 0), H * 0.12, lens=85)
    render(os.path.join(OUT, '06_material_close.png'))
if want('07'):
    focus('FOCUS_WING', (ctr.x + W * 0.35, ctr.y + W * 0.1, lo.z + H * 0.7), (-0.4, 1, -0.1), H * 0.22, lens=70)
    render(os.path.join(OUT, '07_feather_close.png'))
if want('08'):
    # in-game fight framing: knight ~9 m in front of the boss, camera behind and above the knight, vertical FOV 50
    kd = max(9.0, H * 1.2)
    place_knight((ctr.x - 1.2, lo.y - kd + H * 0.0, 0), 0); show_knight(bool(knight))
    cpos = Vector((ctr.x - 0.4, lo.y - kd - 5.5, 3.0))
    look(cpos, Vector((ctr.x, ctr.y, H * 0.45)), fov_v=50)
    render(os.path.join(OUT, '08_game_distance.png')); show_knight(False)
if want('09'):
    marks = sorted([m for m in scn.timeline_markers if m.name.lower().startswith('death_')], key=lambda m: m.name)
    if len(marks) >= 4:
        paths = []
        for i, m in enumerate(marks[:4]):
            scn.frame_set(m.frame)
            # keep a fixed camera for the whole sequence (framed on rest bounds, widened for the flight)
            full_body(45, lens=35)
            p = os.path.join(OUT, f'_death{i}.png'); render(p); paths.append(p)
        compose(paths, os.path.join(OUT, '09_death_magpie.png'), 2)
    else:
        report['missing'].append('09 (need markers death_1..death_4)')
json.dump(report, open(os.path.join(OUT, 'clay_report.json'), 'w'), indent=1)
print('clay_render: done', report)
