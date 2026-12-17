"""Filmiska reklambilder av FLUX ZERO-skeppen (Cycles, CPU).
Körs med stdin (bpy klarar inte skriptsökväg i argv):  SHOT=hero OUT=/väg/fil.png RES=2400x1350 SAMPLES=160 python3 - < promo.py
Skeppskoordinater i Blender: x sida, y framåt (nos mot +y), z upp."""
import os, sys, math, random
sys.path.insert(0, '/tmp/claude-0/s/802361819598/bwt/tools/blender/wip')
import bpy
from mathutils import Vector, Euler

random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)


class _Wm:
    def __getattr__(self, k):
        if k == 'read_factory_settings':
            return lambda **kw: None
        return getattr(bpy.ops.wm, k)


class _Ops:
    wm = _Wm()

    def __getattr__(self, k):
        return getattr(bpy.ops, k)


class _Bpy:
    ops = _Ops()

    def __getattr__(self, k):
        return getattr(bpy, k)


FAKE = _Bpy()
SHOT = os.environ.get('SHOT', 'hero')
OUT = os.environ.get('OUT', '/tmp/promo.png')
RES = tuple(int(v) for v in os.environ.get('RES', '960x540').split('x'))
SAMPLES = int(os.environ.get('SAMPLES', '48'))
sc = bpy.context.scene


RIG = []
PHOTO = os.environ.get('PHOTO') == '1'
PH = '/tmp/claude-0/s/802361819598/scratchpad/ph/'
REAL = os.environ.get('REAL') == '1'


def link(o):
    sc.collection.objects.link(o)
    return o


def mat_emit(name, col, k):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m


def mat_pbr(name, col, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m


def cube(name, size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    o.data.materials.append(mat)
    return o


def plane(name, w, l, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = (w, l, 1)
    o.data.materials.append(mat)
    return o


# ------------------------------------------------------------------ skepp
def ship(mod, loc, rot=(0, 0, 0), glow=4.0):
    before = set(sc.objects)
    m = __import__(mod); m.bpy = FAKE; m.build()
    new = [o for o in sc.objects if o not in before]
    root = link(bpy.data.objects.new(mod + '_root', None))
    for o in new:
        if o.parent is None:
            o.parent = root
    root.location = loc; root.rotation_euler = rot
    RIG.append(root)
    # starkare glöd (motorer, ljuslister) för filmisk känsla
    for o in new:
        if o.type != 'MESH':
            continue
        for ms in o.material_slots:
            mm = ms.material
            if not mm or not mm.use_nodes or mm.get('boosted'):
                continue
            for n in mm.node_tree.nodes:
                if n.type == 'EMISSION':
                    n.inputs[1].default_value *= glow
                elif n.type == 'BSDF_PRINCIPLED' and n.inputs['Emission Strength'].default_value > 0:
                    n.inputs['Emission Strength'].default_value *= glow
            if REAL:
                for n in mm.node_tree.nodes:
                    if n.type == 'BSDF_PRINCIPLED' and n.inputs['Metallic'].default_value < 0.5 and 'Coat Weight' in n.inputs:
                        n.inputs['Coat Weight'].default_value = 0.7; n.inputs['Coat Roughness'].default_value = 0.05
                    if n.type == 'BSDF_PRINCIPLED' and n.inputs['Emission Strength'].default_value == 0 and not n.inputs['Base Color'].is_linked:
                        # slitage: brusstyrd råhet + lätt smuts så lacken inte ser ut som plast
                        nt2 = mm.node_tree; bc = n.inputs['Base Color'].default_value
                        nz = nt2.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 38; nz.inputs['Detail'].default_value = 8
                        rr = nt2.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.18; rr.inputs['To Max'].default_value = 0.55
                        rr.inputs['From Min'].default_value = 0.35; rr.inputs['From Max'].default_value = 0.7
                        nt2.links.new(nz.outputs['Fac'], rr.inputs['Value']); nt2.links.new(rr.outputs['Result'], n.inputs['Roughness'])
                        mx = nt2.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
                        mx.inputs['Factor'].default_value = 0.35
                        mx.inputs[6].default_value = (bc[0]*0.8, bc[1]*0.8, bc[2]*0.8, 1)
                        nt2.links.new(nz.outputs['Color'], mx.inputs[7]); nt2.links.new(mx.outputs[2], n.inputs['Base Color'])
            mm['boosted'] = 1
    bpy.context.view_layer.update()
    # motorernas bakkant: glödande ytor längst bak
    eng = []
    for o in new:
        if o.type != 'MESH':
            continue
        names = [ms.material.name for ms in o.material_slots if ms.material]
        if any(n.startswith('glow') for n in names):
            pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
            c = sum(pts, Vector()) / 8
            ymin = min(p.y for p in pts)
            ex = max(p.x for p in pts) - min(p.x for p in pts); ez = max(p.z for p in pts) - min(p.z for p in pts)
            ey = max(p.y for p in pts) - min(p.y for p in pts)
            if not (0.5 < ex / max(ez, 1e-3) < 2.0 and ey < 0.7):
                continue
            r = max(ex, ez) / 2
            eng.append((ymin, c, r))
    return root, new, eng


def plumes(eng, col=(1.0, 0.45, 0.85), length=3.2):
    """Avgasplymer: utsträckta, genomskinliga glödkoner bakom motorerna."""
    if not eng:
        return
    ymin = min(e[0] for e in eng)
    rear = [e for e in eng if e[0] < ymin + 0.6 and 0.08 < e[2] < 0.7]
    m = bpy.data.materials.new('plume'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*col, 1)
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 2.2
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mix = nt.nodes.new('ShaderNodeMixShader')
    add = nt.nodes.new('ShaderNodeAddShader'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    L = nt.links.new
    L(tc.outputs['Generated'], sep.inputs[0]); L(sep.outputs['Z'], ramp.inputs[0])
    L(ramp.outputs[0], mul.inputs[0]); L(mul.outputs[0], em.inputs[1])
    L(tr.outputs[0], add.inputs[0]); L(em.outputs[0], add.inputs[1]); L(add.outputs[0], out.inputs[0])
    m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    seen = []
    for ymin_e, c, r in rear:
        if any((c - s).length < 0.25 for s in seen):
            continue
        seen.append(c)
        bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=r * 0.7, radius2=r * 0.05, depth=length,
                                        location=(c.x, ymin_e - length / 2 - 0.02, c.z), rotation=(math.radians(90), 0, 0))
        o = bpy.context.object; o.data.materials.append(m)
        o.visible_shadow = False; RIG.append(o)
        # ljus i motorn som lyser på vägen
        l = bpy.data.lights.new('eng', 'POINT'); l.energy = 120; l.color = col; l.shadow_soft_size = r
        lo = link(bpy.data.objects.new('eng', l)); lo.location = (c.x, ymin_e - 0.4, c.z); RIG.append(lo)


# ------------------------------------------------------------------ miljö
def world(fog=None, col=(0.01, 0.008, 0.02)):
    fog = float(os.environ.get('FOG', '0.0035')) if fog is None else fog
    w = bpy.data.worlds.new('w'); w.use_nodes = True; nt = w.node_tree
    nt.nodes['Background'].inputs[0].default_value = (*col, 1); nt.nodes['Background'].inputs[1].default_value = 1
    if PHOTO:
        bgn = nt.nodes['Background']
        env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(PH + os.environ.get('HDRI', 'shanghai_bund') + '_4k.hdr')
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Rotation'].default_value[2] = math.radians(float(os.environ.get('HROT', '0')))
        nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
        nt.links.new(env.outputs['Color'], bgn.inputs['Color']); bgn.inputs['Strength'].default_value = float(os.environ.get('HSTR', '1.0'))
    if fog > 0 and PHOTO:
        # ändlig dimvolym, annars syns inte HDRI-bakgrunden (världsvolym dämpar allt till oändligheten)
        vm = bpy.data.materials.new('haze'); vm.use_nodes = True; vt = vm.node_tree; vt.nodes.clear()
        vv = vt.nodes.new('ShaderNodeVolumePrincipled'); vv.inputs['Density'].default_value = fog; vv.inputs['Anisotropy'].default_value = 0.55
        vo = vt.nodes.new('ShaderNodeOutputMaterial'); vt.links.new(vv.outputs[0], vo.inputs['Volume'])
        cube('haze', (120, 260, 40), (0, -80, 19.5), vm)
        fog = 0
    if fog > 0:
        v = nt.nodes.new('ShaderNodeVolumePrincipled')
        v.inputs['Density'].default_value = fog
        v.inputs['Anisotropy'].default_value = 0.55
        v.inputs['Color'].default_value = (0.75, 0.7, 1.0, 1)
        nt.links.new(v.outputs[0], nt.nodes['World Output'].inputs['Volume'])
    sc.world = w


def wet_road(width=16, y0=-260, y1=90):
    m = bpy.data.materials.new('wet'); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.012, 0.012, 0.016, 1)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 0.35; n1.inputs['Detail'].default_value = 6
    n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 40; n2.inputs['Detail'].default_value = 3
    r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = 0.42; r.inputs['From Max'].default_value = 0.6
    r.inputs['To Min'].default_value = 0.03; r.inputs['To Max'].default_value = 0.42
    mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'ADD'
    sm = nt.nodes.new('ShaderNodeMath'); sm.operation = 'MULTIPLY'; sm.inputs[1].default_value = 0.08
    L = nt.links.new
    L(tc.outputs['Object'], n1.inputs['Vector']); L(tc.outputs['Object'], n2.inputs['Vector'])
    L(n1.outputs['Fac'], r.inputs['Value']); L(n2.outputs['Fac'], sm.inputs[0])
    L(r.outputs['Result'], mx.inputs[0]); L(sm.outputs[0], mx.inputs[1]); L(mx.outputs[0], b.inputs['Roughness'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08
    L(n2.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    if PHOTO:
        m = bpy.data.materials.new('asphalt'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.25, 0.25, 0.25)
        L(tc.outputs['Object'], mp.inputs['Vector'])
        def tex(n, non_color=False):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(PH + 'asphalt_02_' + n + '_2k.jpg')
            if non_color: t.image.colorspace_settings.name = 'Non-Color'
            L(mp.outputs['Vector'], t.inputs['Vector']); return t
        dif = tex('diff'); rgh = tex('rough', True); nor = tex('nor_gl', True)
        # blött: mörkare och blankare, pölar där bruset är lågt
        pn = nt.nodes.new('ShaderNodeTexNoise'); pn.inputs['Scale'].default_value = 0.18; pn.inputs['Detail'].default_value = 8; pn.inputs['Roughness'].default_value = 0.6
        L(tc.outputs['Object'], pn.inputs['Vector'])
        pm = nt.nodes.new('ShaderNodeMapRange'); pm.inputs['From Min'].default_value = 0.47; pm.inputs['From Max'].default_value = 0.53
        L(pn.outputs['Fac'], pm.inputs['Value'])   # 0 = pöl, 1 = blöt asfalt
        dk = nt.nodes.new('ShaderNodeMixRGB'); dk.blend_type = 'MULTIPLY'; dk.inputs[0].default_value = 1; dk.inputs[2].default_value = (0.45, 0.45, 0.47, 1)
        L(dif.outputs['Color'], dk.inputs[1]); L(dk.outputs[0], b.inputs['Base Color'])
        rr = nt.nodes.new('ShaderNodeMath'); rr.operation = 'MULTIPLY'; rr.inputs[1].default_value = 0.42
        L(rgh.outputs['Color'], rr.inputs[0])
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'FLOAT'
        L(pm.outputs['Result'], mix.inputs['Factor']); mix.inputs['A'].default_value = 0.02; L(rr.outputs[0], mix.inputs['B'])
        L(mix.outputs['Result'], b.inputs['Roughness'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); L(nor.outputs['Color'], nm.inputs['Color'])
        ns = nt.nodes.new('ShaderNodeMath'); ns.operation = 'MULTIPLY'; ns.inputs[1].default_value = 0.8; L(pm.outputs['Result'], ns.inputs[0]); L(ns.outputs[0], nm.inputs['Strength'])
        L(nm.outputs['Normal'], b.inputs['Normal'])
    road = plane('road', width, y1 - y0, (0, (y0 + y1) / 2, 0), m)
    # mark utanför vägen (mörk, mattare)
    if not PHOTO:
        plane('ground', 400, 600, (0, -150, -0.6), mat_pbr('ground', (0.006, 0.006, 0.008), 0, 0.5))
    return road


def lane_lights(width=16, y0=-260, y1=90, c1=(0.1, 0.85, 1.0), c2=(1.0, 0.15, 0.6)):
    """Energilister längs vägkanterna och glödande sexkantsplattor i vägen (ingen vanlig motorväg)."""
    e1 = mat_emit('edge_c', c1, 18); e2 = mat_emit('edge_m', c2, 18)
    L = y1 - y0
    for s, mt in ((-1, e1), (1, e2)):
        cube('edge', (0.12, L, 0.06), (s * (width / 2 - 0.25), (y0 + y1) / 2, 0.03), mt)
        # räcke med ljuslist
        cube('wall', (0.3, L, 1.1), (s * (width / 2 + 0.3), (y0 + y1) / 2, 0.55), mat_pbr('wall', (0.03, 0.03, 0.04), 0.6, 0.35))
        cube('wallglow', (0.05, L, 0.06), (s * (width / 2 + 0.13), (y0 + y1) / 2, 1.0), mt)
    # streckade energimarkeringar i mitten, svagare
    dim = mat_emit('dash', (0.15, 0.75, 1.0), 2.2)
    y = y1
    while y > y0:
        for x in (-width / 6, width / 6):
            cube('dash', (0.05, 4.5, 0.01), (x, y, 0.005), dim)
        y -= 9


def windows_mat(name, warm=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.012, 0.013, 0.02, 1); b.inputs['Metallic'].default_value = 0.5; b.inputs['Roughness'].default_value = 0.25
    tc = nt.nodes.new('ShaderNodeNewGeometry')
    br = nt.nodes.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 0.35
    br.inputs['Mortar Size'].default_value = 0.25; br.inputs['Brick Width'].default_value = 1.2; br.inputs['Row Height'].default_value = 0.55
    br.offset = 0.0
    nz = nt.nodes.new('ShaderNodeTexWhiteNoise')
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].color = (0, 0, 0, 1); cr.color_ramp.elements[1].position = 0.62
    cr.color_ramp.elements[1].color = (1.0, 0.72, 0.45, 1) if warm else (0.55, 0.85, 1.0, 1)
    mul = nt.nodes.new('ShaderNodeMixRGB'); mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1
    L = nt.links.new
    sp = nt.nodes.new('ShaderNodeSeparateXYZ'); ad = nt.nodes.new('ShaderNodeMath'); ad.operation = 'ADD'
    cb = nt.nodes.new('ShaderNodeCombineXYZ')
    L(tc.outputs['Position'], sp.inputs[0]); L(sp.outputs['X'], ad.inputs[0]); L(sp.outputs['Y'], ad.inputs[1])
    L(ad.outputs[0], cb.inputs['X']); L(sp.outputs['Z'], cb.inputs['Y']); L(cb.outputs[0], br.inputs['Vector'])
    L(br.outputs['Color'], nz.inputs['Vector'])
    L(nz.outputs['Value'], cr.inputs['Fac'])
    inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1
    L(br.outputs['Fac'], inv.inputs[1])
    L(cr.outputs['Color'], mul.inputs[1]); L(inv.outputs[0], mul.inputs[2])
    L(mul.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 3.5
    return m


def city(xmin=34, y0=-420, y1=80, n=110):
    mats = [windows_mat('win_c'), windows_mat('win_w', True)]
    neon = [mat_emit('n1', (1.0, 0.1, 0.55), 9), mat_emit('n2', (0.1, 0.8, 1.0), 9), mat_emit('n3', (0.7, 0.2, 1.0), 9)]
    for i in range(n):
        s = random.choice((-1, 1))
        x = s * (xmin + random.uniform(0, 120) ** 1.0)
        y = random.uniform(y0, y1)
        w = random.uniform(8, 22); d = random.uniform(8, 22); h = random.uniform(25, 140)
        cube('tower', (w, d, h), (x, y, h / 2 - 0.6), random.choice(mats))
        if random.random() < 0.55:
            # neonlist eller hologramskylt på fasaden mot vägen
            fx = x - s * (w / 2 + 0.05)
            if random.random() < 0.5:
                cube('neon', (0.1, d * 0.9, 0.25), (fx, y, random.uniform(6, h * 0.8)), random.choice(neon))
            else:
                sh = random.uniform(4, 10)
                cube('sign', (0.1, random.uniform(2, 4), sh), (fx, y, random.uniform(10, h * 0.7)), random.choice(neon))


def sky_bridges(y_list=(-60, -150), z=14):
    m = mat_pbr('bridge', (0.03, 0.03, 0.04), 0.7, 0.3)
    g = mat_emit('bglow', (1.0, 0.2, 0.7), 20)
    for y in y_list:
        cube('bridge', (60, 3, 1.6), (0, y, z), m)
        cube('bridgeglow', (60, 0.1, 0.12), (0, y + 1.55, z - 0.6), g)


def area(loc, target, energy, col, size, size_y=None):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = energy; l.color = col; l.shape = 'RECTANGLE'
    l.size = size; l.size_y = size_y or size * 0.5
    o = link(bpy.data.objects.new('a', l)); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_glossy = False; o.visible_camera = False
    RIG.append(o)
    return o


def spot(loc, target, energy, col, angle=25, blend=0.6, size=0.3):
    l = bpy.data.lights.new('s', 'SPOT'); l.energy = energy; l.color = col; l.spot_size = math.radians(angle); l.spot_blend = blend
    l.shadow_soft_size = size
    o = link(bpy.data.objects.new('s', l)); o.location = loc
    if PHOTO:
        o.visible_glossy = False; o.visible_camera = False   # ingen skarp ljusboll i den blöta vägen
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def camera(loc, target, lens=50, fstop=2.2, focus=None):
    if os.environ.get('CAM'):
        v = [float(x) for x in os.environ['CAM'].split(',')]
        loc, target = v[:3], v[3:6]
        if len(v) > 6:
            lens = v[6]
    cam = bpy.data.cameras.new('c'); cam.lens = lens; cam.sensor_width = 36
    co = link(bpy.data.objects.new('c', cam)); sc.camera = co
    co.location = loc; co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.dof.use_dof = True; cam.dof.aperture_fstop = fstop
    cam.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    cam.clip_end = 2000
    RIG.append(co)
    return co


def realism():
    """Fart (rörelseoskärpa), regn och dis för en mer fotografisk bild."""
    v = float(os.environ.get('SPEED', '55'))  # m/s
    # kameran och skeppet står still, världen runt dem flyttas bakåt (samma bild, stabilare oskärpa)
    rigset = set(RIG)
    def in_rig(o):
        while o is not None:
            if o in rigset:
                return True
            o = o.parent
        return False
    env = link(bpy.data.objects.new('env', None))
    for o in list(sc.objects):
        if o is env or o.parent is not None or in_rig(o) or o.type == 'CAMERA':
            continue
        o.parent = env
    for f, y in ((0, v / 24), (1, 0.0), (2, -v / 24)):
        env.location = (0, y, 0); env.keyframe_insert('location', frame=f)
    rig = env
    sc.frame_set(1)
    sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = float(os.environ.get('SHUTTER', '0.5'))
    if os.environ.get('RAIN', '1') == '1':
        m = bpy.data.materials.new('rain'); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = 0.08; b.inputs['Base Color'].default_value = (0.6, 0.65, 0.7, 1)
        b.inputs['Alpha'].default_value = 0.35; b.inputs['Specular IOR Level'].default_value = 1.0
        cam = sc.camera; cm = cam.matrix_world
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.004, depth=0.5)
        drop = bpy.context.object; drop.data.materials.append(m); drop.visible_shadow = False
        n = int(os.environ.get('DROPS', '2500'))
        rnd = random.Random(3)
        for i in range(n):
            d = rnd.uniform(6.0, 30.0); x = rnd.uniform(-0.75, 0.75) * d; y = rnd.uniform(-0.5, 0.5) * d
            p = cm @ Vector((x, y, -d))
            if p.z < 0.05 or p.z > 14:
                continue
            o = drop.copy(); o.location = p; o.rotation_euler = (rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08), 0)
            sc.collection.objects.link(o); o.parent = rig
        bpy.data.objects.remove(drop)


def render():
    if REAL:
        realism()
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.cycles.volume_step_rate = 4; sc.cycles.volume_max_steps = 256
    sc.cycles.max_bounces = 6; sc.cycles.glossy_bounces = 4; sc.cycles.transmission_bounces = 4
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    sc.render.resolution_x, sc.render.resolution_y = RES; sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    sc.view_settings.exposure = float(os.environ.get('EXPO', '0'))
    # glöd (bloom) och lätt vinjett i compositorn
    try:
        sc.render.use_compositing = True
        tree = None
        if hasattr(sc, 'compositing_node_group'):
            ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree'); sc.compositing_node_group = ng; tree = ng
            gi = tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
            rl = tree.nodes.new('CompositorNodeRLayers'); out = tree.nodes.new('NodeGroupOutput')
        else:
            sc.use_nodes = True; tree = sc.node_tree; tree.nodes.clear()
            rl = tree.nodes.new('CompositorNodeRLayers'); out = tree.nodes.new('CompositorNodeComposite')
        tree.links.new(rl.outputs['Image'], out.inputs[0])
        gl = tree.nodes.new('CompositorNodeGlare')
        for nm, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.2), ('Strength', 0.35), ('Size', 0.7), ('Saturation', 1.1)):
            try:
                gl.inputs[nm].default_value = v
            except Exception as e:
                print('glare', nm, e)
        tree.links.new(rl.outputs['Image'], gl.inputs['Image'])
        tree.links.new(gl.outputs['Image'], out.inputs[0])
    except Exception as e:
        print('compositor skipped', e)
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'
    sc.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print('RENDERED', OUT, flush=True)


# ------------------------------------------------------------------ bilder
def base_set(fog=None, road=True):
    world(fog)
    if road:
        wet_road(); lane_lights()
    if not PHOTO:
        city(); sky_bridges()


def shot_hero():
    base_set()
    root, new, eng = ship('build_lans2', (0, 0, 0.55), (0, math.radians(-6), 0))
    plumes(eng, (0.35, 0.8, 1.0))
    area((-6, -5, 3.5), (0, 0, 0.8), 3500, (1.0, 0.12, 0.55), 4)
    area((7, -4, 2.5), (0, 0, 0.8), 3500, (0.1, 0.75, 1.0), 4)
    area((-3, 7, 6), (0, 1, 0.8), 900, (1.0, 0.9, 0.82), 4)
    spot((0, -70, 30), (0, 0, 0), 25000, (0.7, 0.35, 1.0), 14, 0.8, 2)   # ljusstråle genom diset
    camera((5.3, 6.6, 2.5), (0.1, 0.1, 0.6), lens=32, fstop=2.2)


def shot_chase():
    base_set()
    root, new, eng = ship('build_mammoth', (0.6, 0, 0.55), (0, math.radians(5), math.radians(-3)))
    plumes(eng, (1.0, 0.45, 0.85), 6)
    area((-6, 6, 5), (0, -1, 0.6), 1800, (0.1, 0.75, 1.0), 5)
    area((6, 4, 3), (0, -1, 0.6), 1400, (1.0, 0.15, 0.55), 4)
    area((0, -12, 9), (0, 0, 0.5), 300, (0.9, 0.9, 1.0), 6)
    spot((0, 80, 35), (0, -10, 0), 70000, (1.0, 0.35, 0.7), 12, 0.8, 2)
    camera((-2.6, -15.5, 1.4), (0.5, 0.5, 0.9), lens=35, fstop=2.4)


def shot_nose():
    base_set()
    root, new, eng = ship('build_kestrel', (0, 0, 0.55), (0, math.radians(4), math.radians(18)))
    plumes(eng, (1.0, 0.6, 0.3))
    area((-5, 2, 3.5), (0, 2, 0.8), 1500, (1.0, 0.15, 0.55), 2.5)
    area((5, 7, 5), (0, 2, 0.8), 900, (1.0, 0.95, 0.88), 3)
    area((4, -5, 2), (0, 0, 0.8), 1600, (0.1, 0.8, 1.0), 3)
    camera((-1.2, 7.2, 1.35), (0.2, 1.8, 0.85), lens=65, fstop=1.6)


def shot_trio():
    base_set()
    for mod, loc, col, yaw in (('build_ember', (-3.6, -5.5, 0.55), (1.0, 0.5, 0.2), 0),
                               ('build_lans2', (0.3, 0, 0.6), (0.35, 0.8, 1.0), 0),
                               ('build_helix', (4.0, -9.5, 0.55), (0.6, 1.0, 0.5), 0)):
        root, new, eng = ship(mod, loc, (0, 0, math.radians(yaw)))
        plumes(eng, col, 5)
    area((-9, 6, 6), (0, -3, 0.6), 2600, (0.1, 0.75, 1.0), 6)
    area((9, 4, 4), (0, -3, 0.6), 2600, (1.0, 0.15, 0.55), 6)
    spot((0, -90, 32), (0, -4, 0), 80000, (0.7, 0.35, 1.0), 16, 0.8, 2)
    camera((1.4, 6.8, 0.85), (-0.4, -3.0, 1.0), lens=26, fstop=2.8)


def shot_side():
    base_set()
    root, new, eng = ship('build_shard', (0, 0, 0.6), (math.radians(0), math.radians(-14), 0))
    plumes(eng, (0.6, 0.5, 1.0), 7)
    area((-5, 3, 6), (0, 0, 0.6), 1600, (1.0, 0.94, 0.88), 5)
    area((-4, -6, 2), (0, 0, 0.6), 1600, (1.0, 0.12, 0.55), 4)
    area((5, -3, 1), (0, 0, 0.6), 1600, (0.1, 0.8, 1.0), 4)
    camera((-7.3, 2.6, 1.05), (0, -0.6, 0.8), lens=30, fstop=2.2)


def shot_duo():
    base_set()
    for mod, loc, col in (('build_lans2', (-2.7, 0, 0.6), (0.35, 0.8, 1.0)), ('build_mammoth', (2.9, -3.2, 0.55), (1.0, 0.45, 0.85))):
        root, new, eng = ship(mod, loc)
        plumes(eng, col)
    area((-8, 5, 5), (0, -1, 0.7), 3000, (0.1, 0.75, 1.0), 5)
    area((8, 4, 4), (0, -1, 0.7), 3000, (1.0, 0.15, 0.55), 5)
    area((0, 9, 7), (0, -1, 0.7), 900, (1.0, 0.92, 0.85), 6)
    camera((0.4, 10.5, 0.75), (0.2, -1.0, 1.05), lens=32, fstop=2.8, focus=10.5)


{'duo': shot_duo, 'hero': shot_hero, 'chase': shot_chase, 'nose': shot_nose, 'trio': shot_trio, 'side': shot_side}[SHOT]()
render()
