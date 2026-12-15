# 일식의 수호자 — stage 2: bake the high-poly source onto the low-poly game mesh, compose PBR maps, export.
#
#   blender -b blender/boss.blend -P blender/bake_boss.py                       # design + bake + compose + export
#   blender -b blender/boss.blend -P blender/bake_boss.py -- --only gold,armor  # re-bake some materials, then export
#   blender -b blender/boss.blend -P blender/bake_boss.py -- --export-only      # just re-export the glb
#   options: --ao-samples 16  --no-meshopt  --quality 88 (basecolor q-4, ORM q-8, normal q+2)
#
# Per baked material (armor, gold, feather, cloth) on its 2048^2 atlas:
#   1. design maps recomputed from the low-poly (deterministic): albedo, roughness, metallic, height, micro-detail.
#      The height map is rewritten first, so the high-poly Displace modifiers always match the albedo.
#   2. Cycles (CPU) bakes from Boss_HighPoly to a temporary join of the material's L + centre low-poly faces
#      (faces with bk=0 share texels with a baked twin and are left out):
#        tangent-space NORMAL (selected-to-active, extrusion) and AMBIENT OCCLUSION (every high-poly occludes).
#   3. compose: normal = baked normal + micro-detail (UDN blend); ORM = (AO, roughness, metallic);
#      baseColor = albedo with a light AO cavity tint. Written as WEBP next to the .blend.
# Export: copies of every Boss_Parts object are joined into 'Guardian' (UVMap only, tangents on), written as GLB
# with the actions, then meshopt-compressed with `npx @gltf-transform/cli meshopt` when npx is available.
import bpy, bmesh, math, os, sys, time, subprocess, shutil
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True   # no blender/__pycache__ next to the sources
import build_boss as bb   # library: designs, rasteriser, paths (its main() does not run on import)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
EXPORT_ONLY = '--export-only' in argv
ONLY = opt('--only', ','.join(bb.BAKED)).split(',')
AO_SAMPLES = int(opt('--ao-samples', 16))
# split a material's high-poly into N bake passes (peak memory ~1/N of its subdivided mesh), merged per UV island.
# Only for atlases with unique UVs: the feathers share slots, so they bake in one pass.
BATCHES = {'armor': 2, 'gold': 2, 'cloth': 1, 'feather': 1}
if opt('--batches'):
    BATCHES.update({k: int(opt('--batches')) for k in ('armor', 'gold')})
QUALITY = int(opt('--quality', 88))
AO_DIST = 0.9
T0 = time.time()


def log(*a):
    print('[bake %5.0fs]' % (time.time() - T0), *a, flush=True)


def img_array(img):
    a = np.zeros(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def bake_lp(key, src=None):
    """Temporary bake target: join of the material's L + centre low-poly parts, bk=1 faces only."""
    src = src if src is not None else bb.parts_objects(side=('L', 'C'), mat=key)
    dups = []
    for o in src:
        d = o.copy(); d.data = o.data.copy(); d.modifiers.clear(); d.parent = None
        bpy.context.scene.collection.objects.link(d)
        dups.append(d)
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    for d in dups:
        d.select_set(True)
    vl.objects.active = dups[0]
    with bpy.context.temp_override(active_object=dups[0], object=dups[0], selected_objects=dups, selected_editable_objects=dups):
        bpy.ops.object.join()
    ob = dups[0]; ob.name = 'BAKE_LP_' + key
    me = ob.data
    bk = bb.get_attr(me, 'bk', len(me.polygons), np.int32)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if bk[f.index] == 0], context='FACES')
    bm.to_mesh(me); bm.free()
    while len(me.uv_layers) > 1:
        me.uv_layers.remove(me.uv_layers[-1])
    me.uv_layers.active = me.uv_layers['UVMap']
    return ob


def set_hp_visibility(target, only=None):
    """Full render levels for the target material's high-poly (or just the names in `only`), cheap occluders for the rest."""
    for o in bpy.data.collections['Boss_HighPoly'].objects:
        for m in o.modifiers:
            m.show_viewport = False
    bpy.data.collections['Boss_HighPoly'].hide_viewport = False
    bpy.context.view_layer.layer_collection.children['Boss_HighPoly'].hide_viewport = False
    for o in bpy.data.collections['Boss_HighPoly'].objects:
        o.hide_render = False; o.hide_viewport = False; o.hide_set(False)
        full = o['mat'] == target and o['side'] != 'R' and (only is None or o.name in only)
        for m in o.modifiers:   # occluders: shape only (no bevel / displacement), one subdivision level
            if m.type in ('BEVEL', 'DISPLACE'):
                m.show_render = full
            m.show_viewport = False
        sd = o.modifiers.get('Subdivision')
        if sd is not None:
            sd.render_levels = o['hp_level'] if full else 1
    for o in bpy.data.collections['Boss_Parts'].objects:
        o.hide_render = True


def grow(mask, n):
    """Binary dilation by n texels (4-neighbourhood)."""
    m = mask.copy()
    for _ in range(n):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    return m


def bake_batches(key):
    """Group the material's high-poly targets by low-poly part into BATCHES sets of similar subdivided size."""
    targets = [o for o in bpy.data.collections['Boss_HighPoly'].objects if o['mat'] == key and o['side'] != 'R']
    lps = bb.parts_objects(side=('L', 'C'), mat=key)
    by_lp = {o.name: [] for o in lps}
    for t in targets:
        by_lp.setdefault(t['lp'], []).append(t)
    cost = {n: sum(len(t.data.polygons) * 4 ** t['hp_level'] for t in ts) for n, ts in by_lp.items()}
    n = max(1, min(BATCHES.get(key, 1), len(lps)))
    groups = [[] for _ in range(n)]; load = [0] * n
    for name in sorted(cost, key=lambda k: -cost[k]):
        i = load.index(min(load)); groups[i].append(name); load[i] += cost[name]
    return [([o for o in lps if o.name in g], [t for nm in g for t in by_lp[nm]]) for g in groups if g]


def bake_material(key, D):
    """Selected-to-active bake, in batches of low-poly parts (+ their high-poly); results merged by UV island."""
    N = D['N']
    batches = bake_batches(key)
    if len(batches) == 1:
        return bake_pass(key, N, *batches[0])
    out, owner = None, None
    for bi, (lps, targets) in enumerate(batches):
        B = bake_pass(key, N, lps, targets)
        S = bb.rasterize(bb.lp_tris(lps), N)
        m = np.zeros((N, N), np.float32); m[S['ys'], S['xs']] = 1.0
        reach = grow(m > 0, bb.PAD * 3).astype(np.float32)
        if out is None:
            out = {k: v.copy() for k, v in B.items()}; owner = np.where(m > 0, 2, np.where(reach > 0.5, 1, 0))
        else:
            mine = (m > 0) | ((reach > 0.5) & (owner == 0))
            for k in out:
                out[k][mine] = B[k][mine]
            owner = np.maximum(owner, np.where(m > 0, 2, np.where(reach > 0.5, 1, 0)))
        log('%s batch %d/%d: %d parts, %d high-poly' % (key, bi + 1, len(batches), len(lps), len(targets)))
    return out


def bake_pass(key, N, src, targets):
    sc = bpy.context.scene
    set_hp_visibility(key, {t.name for t in targets})
    lp = bake_lp(key, src)
    imgs = {}
    for kind in ('normal', 'ao'):
        img = bpy.data.images.new('BAKE_%s_%s' % (key, kind), N, N, alpha=False, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        imgs[kind] = img
    m = bpy.data.materials.new('BAKE_' + key); m.use_nodes = True
    node = m.node_tree.nodes.new('ShaderNodeTexImage')
    lp.data.materials.clear(); lp.data.materials.append(m)
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    for o in targets:
        o.select_set(True)
    lp.hide_render = False
    lp.select_set(True); vl.objects.active = lp
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.use_cage = False
    bk.cage_extrusion = 0.035
    bk.max_ray_distance = 0.12
    bk.margin = 16; bk.margin_type = 'EXTEND'
    bk.normal_space = 'TANGENT'; bk.normal_r = 'POS_X'; bk.normal_g = 'POS_Y'; bk.normal_b = 'POS_Z'
    out = {}
    for kind, typ, spp in (('normal', 'NORMAL', 2), ('ao', 'AO', AO_SAMPLES)):
        node.image = imgs[kind]; m.node_tree.nodes.active = node
        sc.cycles.samples = spp
        t = time.time()
        bpy.ops.object.bake(type=typ)
        out[kind] = img_array(imgs[kind])
        log('%s %s baked in %.0fs (%d high-poly targets)' % (key, kind, time.time() - t, len(targets)))
    for img in imgs.values():
        bpy.data.images.remove(img)
    bpy.data.materials.remove(m)
    me = lp.data; bpy.data.objects.remove(lp); bpy.data.meshes.remove(me)
    return out


def micro_normal(h, texel):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 / texel
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 / texel
    return -dx, -dy


# glb budget (<= 6 MB): cloth (already 2x the armor's texel density) and the feather colour/ORM ship at 1024^2
OUT_SIZE = {('cloth', 'normal'): 1024, ('cloth', 'orm'): 1024, ('cloth', 'basecolor'): 1024,
            ('feather', 'orm'): 1024, ('feather', 'basecolor'): 1024}


def half(a):
    """2x2 box downsample."""
    return 0.25 * (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2])


def compose(key, D, B):
    N = D['N']
    nb = B['normal'][..., :3] * 2.0 - 1.0
    mx, my = micro_normal(D['micro'], D['texel'])
    n = np.stack([nb[..., 0] + mx * nb[..., 2], nb[..., 1] + my * nb[..., 2], nb[..., 2]], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    ao = np.clip(B['ao'][..., 0], 0, 1)
    if key == 'feather':   # outside the slots nothing is baked
        ao = np.where(D['mask'], ao, 1.0)
        n = np.where(D['mask'][..., None], n, np.array([0, 0, 1.0], np.float32))
        # down puffs interpenetrate inside a cluster, so their selected-to-active rays hit neighbouring puffs:
        # the soft down keeps the procedural strand normal and a light AO instead of the baked maps
        x0, y0, x1, y1 = bb.FEATHER_SLOTS['down']
        sl = (slice(int(round(y0 * N)), int(round(y1 * N))), slice(int(round(x0 * N)), int(round(x1 * N))))
        dn = np.stack([mx[sl], my[sl], np.ones_like(mx[sl])], -1)
        n[sl] = dn / np.linalg.norm(dn, axis=-1, keepdims=True)
        ao[sl] = 0.65 + 0.35 * ao[sl]
    ao = 0.08 + 0.92 * ao
    # metals keep their F0: AO lives in ORM.R (indirect only); only a light tint here so gold does not go muddy
    alb = D['albedo'] * ((0.85 + 0.15 * ao[..., None]) if key == 'gold' else (0.7 + 0.3 * ao[..., None]))
    orm = np.stack([ao, np.clip(D['rough'], 0.04, 1), np.clip(D['metal'], 0, 1)], -1)
    if OUT_SIZE.get((key, 'normal'), N) < N:
        n = half(n); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    if OUT_SIZE.get((key, 'orm'), N) < N:
        orm = half(orm)
    if OUT_SIZE.get((key, 'basecolor'), N) < N:
        alb = half(alb)
    bb.write_img(bb.tex_path(key, 'normal'), n * 0.5 + 0.5, True, min(100, QUALITY + 2))
    bb.write_img(bb.tex_path(key, 'orm'), orm, True, QUALITY - 8)
    bb.write_img(bb.tex_path(key, 'basecolor'), np.clip(alb, 0, 1), False, QUALITY - 4)
    log('%s composed: AO mean %.2f' % (key, float(ao[D['mask']].mean()) if 'mask' in D else float(ao.mean())))


def setup_cycles():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    if sc.world is None:
        sc.world = bpy.data.worlds.new('BakeWorld')
    sc.world.light_settings.distance = AO_DIST


def export():
    sc = bpy.context.scene
    arm = bpy.data.objects['BossRig']
    src = bb.parts_objects()
    dups = []
    for o in src:
        d = o.copy(); d.data = o.data.copy(); d.modifiers.clear()
        sc.collection.objects.link(d); dups.append(d)
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    for d in dups:
        d.select_set(True)
    vl.objects.active = dups[0]
    with bpy.context.temp_override(active_object=dups[0], object=dups[0], selected_objects=dups, selected_editable_objects=dups):
        bpy.ops.object.join()
    boss = dups[0]; boss.name = 'Guardian'; boss.data.name = 'Guardian'
    me = boss.data
    while len(me.uv_layers) > 1:
        me.uv_layers.remove(me.uv_layers[-1])
    for a in ('fw', 'bk', 'pre'):
        if me.attributes.get(a) is not None:
            me.attributes.remove(me.attributes[a])
    boss.parent = arm
    mod = boss.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    for o in vl.objects:
        o.select_set(False)
    arm.select_set(True); boss.select_set(True); vl.objects.active = arm
    raw = bb.GLB_PATH
    bpy.ops.export_scene.gltf(
        filepath=raw, export_format='GLB', use_selection=True,
        export_animations=True, export_animation_mode='ACTIONS', export_skins=True,
        export_force_sampling=True, export_optimize_animation_size=True,
        export_yup=True, export_texcoords=True, export_normals=True, export_tangents=True,
        export_materials='EXPORT', export_image_format='WEBP', export_image_quality=QUALITY, export_cameras=False, export_lights=False,
        export_apply=False, export_def_bones=False, export_frame_step=1,
    )
    bpy.data.objects.remove(boss); bpy.data.meshes.remove(me)
    log('exported %s  %.2f MB  %d tris' % (raw, os.path.getsize(raw) / 1e6, tris))
    if '--no-meshopt' not in argv and shutil.which('npx'):
        tmp = raw + '.tmp.glb'
        cmd = ['npx', '--yes', '@gltf-transform/cli@4', 'meshopt', raw, tmp, '--level', 'medium', '--quantize-texcoord', '14']
        r = subprocess.run(cmd, cwd=bb.ROOT, capture_output=True, text=True)
        if r.returncode == 0 and os.path.exists(tmp):
            os.replace(tmp, raw)
            log('meshopt: %.2f MB' % (os.path.getsize(raw) / 1e6))
        else:
            log('meshopt FAILED (glb left uncompressed):', r.stdout[-400:], r.stderr[-400:])


def main():
    if not EXPORT_ONLY:
        setup_cycles()
        for key in bb.BAKED:
            if key not in ONLY:
                continue
            objs = bb.parts_objects(side=('L', 'C'), mat=key)
            D = bb.compute_design(key, objs)
            bb.write_height(key, D)
            bpy.data.textures['T_%s_height' % key].image.reload()
            log('%s design ready (texel %.1f mm)' % (key, D['texel'] * 1000))
            B = bake_material(key, D)
            compose(key, D, B)
        for o in bpy.data.collections['Boss_Parts'].objects:
            o.hide_render = False
        for o in bpy.data.collections['Boss_HighPoly'].objects:   # restore the editable high-poly stack
            for m in o.modifiers:
                m.show_render = True; m.show_viewport = True
            sd = o.modifiers.get('Subdivision')
            if sd is not None:
                sd.render_levels = o['hp_level']; sd.levels = min(2, o['hp_level'])
        bpy.data.collections['Boss_HighPoly'].hide_viewport = True   # not evaluated in the viewport until you enable it
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_mainfile()
        log('saved', bpy.data.filepath)
    export()


main()
