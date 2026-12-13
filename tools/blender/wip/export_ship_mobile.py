"""Skepp (.blend från save_ship.py) → lätt GLB för three.js. Används inte av spelet än.
Allt utom glöd och glas slås ihop till ett nät med ett texturatlas: färg (med inbakad skuggning/AO),
råhet och metallighet bakas från de procedurella materialen (slitage, repor, dekaler).
Körs: python3 export_ship_mobile.py skepp.blend ut.glb [atlasstorlek]"""
import sys, os, math
import bpy
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
OUTDIR = os.path.dirname(os.path.abspath(OUT))
STEM = os.path.splitext(os.path.basename(OUT))[0]


def bsdf(m):
    return m.node_tree.nodes.get('Principled BSDF') if m and m.use_nodes else None


def is_glow(m):
    b = bsdf(m); return b is not None and b.inputs['Emission Strength'].default_value > 0.5


def is_glass(m):
    b = bsdf(m); return b is not None and b.inputs['Transmission Weight'].default_value > 0.5


def prep():
    bpy.ops.wm.open_mainfile(filepath=SRC)
    sc = bpy.context.scene
    for ob in sc.objects: ob.hide_set(False)
    # mobil: avfasningar med ett segment, inga på små detaljer; färre segment på rör och cylindrar
    for ob in sc.objects:
        for md in ob.modifiers:
            if md.type == 'BEVEL':
                md.segments = 1
                if min(ob.dimensions) < 0.12: md.show_render = md.show_viewport = False
    bpy.ops.object.select_all(action='DESELECT')
    for ob in sc.objects:
        if ob.type in ('MESH', 'CURVE', 'FONT') and not ob.hide_render:
            ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    for ob in list(sc.objects):
        if ob.hide_render or ob.type != 'MESH': bpy.data.objects.remove(ob)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.make_single_user(object=True, obdata=True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # plana ytor: slå ihop nästan plana trianglar (bevarar formen, tar bort onödiga snitt)
    for ob in sc.objects:
        if ob.type != 'MESH' or len(ob.data.polygons) < 60: continue
        d = ob.modifiers.new('plan', 'DECIMATE'); d.decimate_type = 'DISSOLVE'; d.angle_limit = math.radians(3)
        d.use_dissolve_boundaries = False
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.convert(target='MESH')


def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


def bake(ob, kind, img, **kw):
    for s in ob.material_slots:
        nt = s.material.node_tree
        n = nt.nodes.get('__bake') or nt.nodes.new('ShaderNodeTexImage'); n.name = '__bake'; n.image = img
        nt.nodes.active = n
    bpy.ops.object.bake(type=kind, margin=6, use_clear=True, **kw)


def pixels(img):
    return np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)


def main():
    prep()
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16
    meshes = [o for o in sc.objects if o.type == 'MESH']
    body, glows, glass, cores = [], {}, [], []
    for o in meshes:
        m = o.material_slots[0].material if o.material_slots else None
        # inre skal (hull_core/pod_core) ligger strax under panelerna: i samma nät skulle kantslitagets
        # AO se dem och göra hela lacken sliten, så de blir ett eget enkelt nät
        if o.name.split('.')[0].endswith('_core') and o.name.split('.')[0] in ('hull_core', 'pod_core'): cores.append(o)
        elif m and is_glow(m): glows.setdefault(m.name, []).append(o)
        elif m and is_glass(m): glass.append(o)
        else: body.append(o)
    hull = join(body, STEM + '_hull')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    filler = None
    for s in hull.material_slots:
        if s.material is None:
            if filler is None:
                filler = bpy.data.materials.new('filler'); filler.use_nodes = True
                bsdf(filler).inputs['Base Color'].default_value = (0.05, 0.05, 0.06, 1)
            s.material = filler
    mats = list({s.material.name: s.material for s in hull.material_slots}.values())
    # 1) färg: metall tillfälligt av, annars blir metall svart i diffuspasset
    saved = {}
    for m in mats:
        b = bsdf(m)
        if not b: continue
        mi = b.inputs['Metallic']
        saved[m.name] = (mi.links[0].from_socket if mi.is_linked else None, mi.default_value)
        if mi.is_linked: m.node_tree.links.remove(mi.links[0])
        mi.default_value = 0.0
    img_c = bpy.data.images.new('c', SIZE, SIZE); bake(hull, 'DIFFUSE', img_c, pass_filter={'COLOR'})
    img_ao = bpy.data.images.new('ao', SIZE, SIZE); bake(hull, 'AO', img_ao)
    img_r = bpy.data.images.new('r', SIZE, SIZE); bake(hull, 'ROUGHNESS', img_r)
    # 2) metallighet: materialets metallvärde som utstrålning, baka EMIT
    for m in mats:
        b = bsdf(m)
        if not b or m.name not in saved: continue
        src, val = saved[m.name]
        ec = b.inputs['Emission Color']; es = b.inputs['Emission Strength']
        if src is not None: m.node_tree.links.new(src, ec)
        else: ec.default_value = (val, val, val, 1)
        es.default_value = 1.0
    img_m = bpy.data.images.new('m', SIZE, SIZE); bake(hull, 'EMIT', img_m)
    # 3) slå ihop: färg × (AO mjukt), ORM-textur (G = råhet, B = metall)
    c = pixels(img_c); ao = pixels(img_ao)[..., :1]; r = pixels(img_r)[..., :1]; mt = pixels(img_m)[..., :1]
    col = c.copy(); col[..., :3] *= 0.35 + 0.65 * ao
    orm = np.concatenate([ao, r, np.clip(mt, 0, 1), np.ones_like(ao)], -1)

    def save(arr, name, non_color=False):
        im = bpy.data.images.new(name, SIZE, SIZE)
        if non_color: im.colorspace_settings.name = 'Non-Color'   # före pixlarna – annars nollställs bilden
        im.pixels = arr.ravel()
        im.filepath_raw = os.path.join(OUTDIR, name + '.png'); im.file_format = 'PNG'; im.save()
        return im
    im_col = save(col, STEM + '_color'); im_orm = save(orm, STEM + '_orm', True)
    # glTF-material för skrovet
    m = bpy.data.materials.new(STEM + '_hull'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = im_col; L(tc.outputs['Color'], b.inputs['Base Color'])
    to = nt.nodes.new('ShaderNodeTexImage'); to.image = im_orm
    sp = nt.nodes.new('ShaderNodeSeparateColor'); L(to.outputs['Color'], sp.inputs['Color'])
    L(sp.outputs['Green'], b.inputs['Roughness']); L(sp.outputs['Blue'], b.inputs['Metallic'])
    hull.data.materials.clear(); hull.data.materials.append(m)
    # glöd och glas: enkla material, ett nät per färg
    for name, obs in glows.items():
        g = join(obs, STEM + '_' + name)
        src = bsdf(g.material_slots[0].material)
        gm = bpy.data.materials.new(STEM + '_' + name); gm.use_nodes = True; gb = gm.node_tree.nodes['Principled BSDF']
        gb.inputs['Base Color'].default_value = src.inputs['Base Color'].default_value[:]
        gb.inputs['Emission Color'].default_value = src.inputs['Emission Color'].default_value[:]
        gb.inputs['Emission Strength'].default_value = src.inputs['Emission Strength'].default_value
        g.data.materials.clear(); g.data.materials.append(gm)
    if cores:
        g = join(cores, STEM + '_core')
        src = bsdf(g.material_slots[0].material)
        gm = bpy.data.materials.new(STEM + '_core'); gm.use_nodes = True; gb = gm.node_tree.nodes['Principled BSDF']
        gb.inputs['Base Color'].default_value = src.inputs['Base Color'].default_value[:]
        gb.inputs['Metallic'].default_value = src.inputs['Metallic'].default_value
        gb.inputs['Roughness'].default_value = src.inputs['Roughness'].default_value
        g.data.materials.clear(); g.data.materials.append(gm)
    if glass:
        g = join(glass, STEM + '_glass')
        src = bsdf(g.material_slots[0].material)
        gm = bpy.data.materials.new(STEM + '_glass'); gm.use_nodes = True; gb = gm.node_tree.nodes['Principled BSDF']
        gb.inputs['Base Color'].default_value = src.inputs['Base Color'].default_value[:]
        gb.inputs['Roughness'].default_value = 0.05; gb.inputs['Alpha'].default_value = 0.4
        try: gm.surface_render_method = 'BLENDED'
        except Exception: gm.blend_method = 'BLEND'
        g.data.materials.clear(); g.data.materials.append(gm)
    tris = 0
    for o in sc.objects:
        if o.type == 'MESH': o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
    print('SHIP', STEM, 'objects', len([o for o in sc.objects if o.type == 'MESH']), 'tris', tris)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=88, export_apply=True, export_yup=True)
    print('WROTE', OUT, os.path.getsize(OUT))


main()
