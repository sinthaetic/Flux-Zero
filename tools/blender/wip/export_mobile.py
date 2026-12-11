"""SUN COAST → lätt GLB för mobil (three.js). Används inte av spelet än.
Steg: bygg scenen, sänk avfasningar, applicera modifierare, baka klippornas färg till textur,
ge övriga ytor box-UV i meter och enkla glTF-material (ambientCG-texturer där det finns),
slå ihop objekt per material (få draw calls) och exportera.
Körs: FZ_TEX=<ambientCG-mapp> python3 export_mobile.py ut.glb [bakstorlek]"""
import sys, os, math, glob
import bpy, bmesh
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_coast_kit as K

OUT = sys.argv[1]
BAKE = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
TEX = os.environ.get('FZ_TEX', '')
TILE = int(os.environ.get('FZ_TILE', '512'))   # kaklade texturer skalas ned till TILE×TILE
SKIP = ('foam',)          # skumringar: spelet ritar eget vatten/skum

# texturerade material: (ambientCG-mapp, storlek i meter, ton, råhet, metall)
TEXTURED = {
    'asphalt': ('Asphalt033', 5.0, (0.45, 0.45, 0.48), 0.7, 0.0),
    'concrete': ('Concrete034', 4.0, (0.85, 0.82, 0.78), 0.85, 0.0),
    'concrete_dark': ('Concrete034', 4.0, (0.45, 0.44, 0.42), 0.85, 0.0),
    'dark_metal': ('Metal046B', 2.0, (0.35, 0.36, 0.4), 0.4, 0.6),
    'steel': ('Metal032', 2.0, (0.55, 0.57, 0.6), 0.4, 0.9),
}
# procedurella material som inte kan läsas av direkt: (färg, råhet, metall)
PLAIN = {
    'rail_orange': ((0.95, 0.28, 0.04), 0.45, 0.3),
    'rust': ((0.28, 0.12, 0.05), 0.8, 0.4),
    'line_yellow': ((0.95, 0.72, 0.05), 0.5, 0.0),
    'line_white': ((0.85, 0.85, 0.82), 0.5, 0.0),
    'sea': ((0.0, 0.16, 0.2), 0.05, 0.0),
    'grass': ((0.1, 0.25, 0.06), 0.9, 0.0),
}


def base(name):
    return name.split('.')[0]


def prep():
    K.build()
    sc = bpy.context.scene
    for ob in list(sc.objects):
        if any(base(ob.name).startswith(s) for s in SKIP):
            bpy.data.objects.remove(ob)
    # avfasningar: ett segment räcker på mobil, små detaljer får ingen
    for ob in sc.objects:
        for m in ob.modifiers:
            if m.type == 'BEVEL':
                m.segments = 1
                if min(ob.dimensions) < 0.25: m.show_render = m.show_viewport = False
    # applicera allt (inklusive boolean mot klippan) och ta bort skärverktygen
    bpy.ops.object.select_all(action='DESELECT')
    for ob in sc.objects:
        if ob.type in ('MESH', 'CURVE', 'FONT') and not ob.hide_render:
            ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    for ob in list(sc.objects):
        if ob.hide_render or ob.type != 'MESH':
            bpy.data.objects.remove(ob)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def box_uv(ob, size):
    """UV = världskoordinater/size, projicerat längs ytans dominanta axel (ger sömlös kakling)."""
    me = ob.data; bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            u, v = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            l[uv].uv = (u / size, v / size)
    bm.to_mesh(me); bm.free()


def tex_path(asset, kind):
    r = glob.glob(os.path.join(TEX, asset, f'*_{kind}.jpg'))
    return r[0] if r else None


def load_small(path, color=True):
    im = bpy.data.images.load(path, check_existing=True)
    if not color: im.colorspace_settings.name = 'Non-Color'
    if im.size[0] > TILE: im.scale(TILE, TILE)
    return im


def gltf_mat(name, col, rough, metal, img=None, nrm=None, emit=None, alpha=None):
    m = bpy.data.materials.new('fz_' + name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if img:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = load_small(img) if TEX and img.startswith(TEX) else bpy.data.images.load(img, check_existing=True)
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
        L(t.outputs['Color'], mx.inputs['A']); mx.inputs['B'].default_value = (*col, 1)
        L(mx.outputs['Result'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*col, 1)
    if nrm:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = load_small(nrm, False)
        nm = nt.nodes.new('ShaderNodeNormalMap'); L(t.outputs['Color'], nm.inputs['Color']); L(nm.outputs['Normal'], b.inputs['Normal'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit[0], 1); b.inputs['Emission Strength'].default_value = emit[1]
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: m.blend_method = 'BLEND'
    return m


def read_simple(m):
    b = m.node_tree.nodes.get('Principled BSDF') if m.use_nodes else None
    if not b: return gltf_mat(base(m.name), (0.5, 0.5, 0.5), 0.6, 0.0)
    g = lambda k: b.inputs[k].default_value
    col = tuple(g('Base Color')[:3])
    emit = None
    if g('Emission Strength') > 0: emit = (tuple(g('Emission Color')[:3]), g('Emission Strength'))
    alpha = 0.35 if g('Transmission Weight') > 0.5 else None
    return gltf_mat(base(m.name), col, g('Roughness'), g('Metallic'), emit=emit, alpha=alpha)


def hazard_image():
    """Varningsrand som bild (diagonala band, 1.4 m per period) i stället för procedurell shader."""
    n = 256; y, x = np.mgrid[0:n, 0:n]
    band = ((x + y) % (n // 2)) < (n // 4)
    a = np.array([0.95, 0.65, 0.0]); b = np.array([0.03, 0.03, 0.035])
    px = np.where(band[..., None], a, b)
    rgba = np.concatenate([px, np.ones((n, n, 1))], -1)[::-1].astype(np.float32)
    im = bpy.data.images.new('hazard_tex', n, n); im.pixels = rgba.ravel()
    path = os.path.join(os.path.dirname(os.path.abspath(OUT)), 'hazard_tex.png')
    im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    return path


def bake_rocks(rocks):
    """Klippornas procedurella färg (skikt, damm, gräs som rinner över kanten) bakas till en textur per klippa."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
    out = {}
    for i, ob in enumerate(rocks):
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        # mjuk skuggning: utan den syns varje triangel som en platt fasett i realtid
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(55))
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
        bpy.ops.object.mode_set(mode='OBJECT')
        im = bpy.data.images.new(f'rock_{i}', BAKE, BAKE)
        mat = ob.material_slots[0].material
        node = mat.node_tree.nodes.new('ShaderNodeTexImage'); node.image = im
        mat.node_tree.nodes.active = node
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=4, use_clear=True)
        # skuggning i skrevor och under överhäng (AO) bakas in i färgen
        ao = bpy.data.images.new(f'rock_ao_{i}', BAKE, BAKE); node.image = ao
        sc.cycles.samples = 24
        bpy.ops.object.bake(type='AO', margin=4, use_clear=True)
        sc.cycles.samples = 1
        c = np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4); a = np.array(ao.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :1]
        c[:, :3] *= 0.3 + 0.7 * a
        im.pixels = c.ravel()
        path = os.path.join(os.path.dirname(os.path.abspath(OUT)), f'rock_{i}.jpg')
        im.filepath_raw = path; im.file_format = 'JPEG'; im.save()
        mat.node_tree.nodes.remove(node)
        nrm = tex_path('Rock063', 'NormalGL')
        ob.data.materials.clear(); ob.data.materials.append(gltf_mat(f'rock_{i}', (1, 1, 1), 0.9, 0.0, img=path))
        out[ob.name] = path
        print('baked', ob.name, flush=True)
    return out


def convert_materials():
    hz = hazard_image()
    cache = {}
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH': continue
        names = [base(s.material.name) for s in ob.material_slots if s.material]
        if not names or names[0].startswith('fz_'): continue
        for k, s in enumerate(ob.material_slots):
            if not s.material: continue
            nm = base(s.material.name)
            if nm not in cache:
                if nm in TEXTURED:
                    a, size, col, r, mt = TEXTURED[nm]
                    cache[nm] = gltf_mat(nm, col, r, mt, img=tex_path(a, 'Color'), nrm=tex_path(a, 'NormalGL'))
                elif nm == 'hazard':
                    cache[nm] = gltf_mat(nm, (1, 1, 1), 0.6, 0.0, img=hz)
                elif nm in PLAIN:
                    c, r, mt = PLAIN[nm]; cache[nm] = gltf_mat(nm, c, r, mt)
                else:
                    cache[nm] = read_simple(s.material)
            s.material = cache[nm]
        if names[0] in TEXTURED: box_uv(ob, TEXTURED[names[0]][1])
        elif names[0] == 'hazard': box_uv(ob, 1.4)


def join_by_material():
    groups = {}
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH' or len(ob.material_slots) != 1 or not ob.material_slots[0].material: continue
        groups.setdefault(ob.material_slots[0].material.name, []).append(ob)
    for name, obs in groups.items():
        if len(obs) < 2: continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs: o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.join()
        obs[0].name = name.replace('fz_', '')


if __name__ == '__main__':
    prep()
    rocks = [o for o in bpy.context.scene.objects if base(o.name) in ('stack', 'cliff')]
    bake_rocks(rocks)
    convert_materials()
    join_by_material()
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = 0
    for o in obs:
        o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
    print('EXPORT objects', len(obs), 'tris', tris, 'materials', len({o.material_slots[0].material.name for o in obs if o.material_slots}))
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85,
                              export_apply=True, export_yup=True)
    print('WROTE', OUT, os.path.getsize(OUT))
