"""LANS v2 – detaljerad förhandsvisning enligt hård-yta-arbetsflödet:
primärformer → panelfogar (boolean-skärare) → avfasning i nivåer + härdade normaler
→ instansierade detaljer (bultar, ventiler) → kablar som kurvor → material med kantslitage → produktljus.
Endast lokal rendering. Ingenting här används av spelet.
Spelets koordinater: x sida, y upp, z bakåt (nos mot −z). Blender: (x, −z, y)."""
import sys, math
import bpy, bmesh
from mathutils import Vector

def G(x, y, z):
    return (x, -z, y)

# ---------------------------------------------------------------- material
def principled(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    return m, nt, nt.nodes['Principled BSDF']

def worn_paint(name, col, wear_col=(0.2, 0.2, 0.21), rough=0.42, dirt=0.85, scratch=0.0):
    """Lack med kantslitage (konvexa kanter via AO inverterad) och smuts i hålor (AO)."""
    m, nt, b = principled(name)
    n = nt.nodes; L = nt.links.new
    ao_edge = n.new('ShaderNodeAmbientOcclusion'); ao_edge.inside = True; ao_edge.only_local = True; ao_edge.inputs['Distance'].default_value = 0.025
    ao_cav = n.new('ShaderNodeAmbientOcclusion'); ao_cav.only_local = False; ao_cav.inputs['Distance'].default_value = 0.14
    noise = n.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 32; noise.inputs['Detail'].default_value = 8; noise.inputs['Roughness'].default_value = 0.65
    # kantmask = (1 - AO_inside) * brus
    inv = n.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    L(ao_edge.outputs['AO'], inv.inputs[1])
    edge = n.new('ShaderNodeMath'); edge.operation = 'MULTIPLY'
    L(inv.outputs[0], edge.inputs[0]); L(noise.outputs['Fac'], edge.inputs[1])
    er = n.new('ShaderNodeMapRange'); er.inputs['From Min'].default_value = 0.05; er.inputs['From Max'].default_value = 0.12
    L(edge.outputs[0], er.inputs['Value'])
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (*col, 1); mix.inputs['B'].default_value = (*wear_col, 1)
    L(er.outputs['Result'], mix.inputs['Factor'])
    # smuts i hålor
    cr = n.new('ShaderNodeMapRange'); cr.inputs['From Min'].default_value = 0.6; cr.inputs['From Max'].default_value = 1.0
    cr.inputs['To Min'].default_value = 1.0 - dirt; cr.inputs['To Max'].default_value = 1.0
    cav_n = n.new('ShaderNodeTexNoise'); cav_n.inputs['Scale'].default_value = 70; cav_n.inputs['Detail'].default_value = 6
    cav_mix = n.new('ShaderNodeMath'); cav_mix.operation = 'ADD'
    cav_s = n.new('ShaderNodeMath'); cav_s.operation = 'MULTIPLY'; cav_s.inputs[1].default_value = 0.25
    L(cav_n.outputs['Fac'], cav_s.inputs[0]); L(ao_cav.outputs['AO'], cav_mix.inputs[0]); L(cav_s.outputs[0], cav_mix.inputs[1])
    L(cav_mix.outputs[0], cr.inputs['Value'])
    dmul = n.new('ShaderNodeMix'); dmul.data_type = 'RGBA'; dmul.blend_type = 'MULTIPLY'; dmul.inputs['Factor'].default_value = 1.0
    L(mix.outputs['Result'], dmul.inputs['A'])
    grime_col = n.new('ShaderNodeMix'); grime_col.data_type = 'RGBA'
    grime_col.inputs['A'].default_value = (0.09, 0.065, 0.045, 1); grime_col.inputs['B'].default_value = (1, 1, 1, 1)
    L(cr.outputs['Result'], grime_col.inputs['Factor'])
    L(grime_col.outputs['Result'], dmul.inputs['B'])
    grime = n.new('ShaderNodeTexNoise'); grime.inputs['Scale'].default_value = 4; grime.inputs['Detail'].default_value = 10
    gmap = n.new('ShaderNodeTexCoord'); L(gmap.outputs['Object'], grime.inputs['Vector'])
    gr = n.new('ShaderNodeMapRange'); gr.inputs['From Min'].default_value = 0.45; gr.inputs['From Max'].default_value = 0.7
    gr.inputs['To Min'].default_value = 1.0; gr.inputs['To Max'].default_value = 0.72
    L(grime.outputs['Fac'], gr.inputs['Value'])
    gc = n.new('ShaderNodeCombineColor'); L(gr.outputs['Result'], gc.inputs[0]); L(gr.outputs['Result'], gc.inputs[1]); L(gr.outputs['Result'], gc.inputs[2])
    gmul = n.new('ShaderNodeMix'); gmul.data_type = 'RGBA'; gmul.blend_type = 'MULTIPLY'; gmul.inputs['Factor'].default_value = 1.0
    L(dmul.outputs['Result'], gmul.inputs['A']); L(gc.outputs[0], gmul.inputs['B'])
    # smuts mot plåtens kanter (där fogarna sitter): avstånd till objektets gränser i X och Y, uppbrutet av brus
    tcg = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); L(tcg.outputs['Generated'], sep.inputs[0])
    masks = []
    for ax in ('X', 'Y'):
        one = n.new('ShaderNodeMath'); one.operation = 'SUBTRACT'; one.inputs[0].default_value = 1.0; L(sep.outputs[ax], one.inputs[1])
        mn = n.new('ShaderNodeMath'); mn.operation = 'MINIMUM'; L(sep.outputs[ax], mn.inputs[0]); L(one.outputs[0], mn.inputs[1])
        dim = n.new('ShaderNodeAttribute'); dim.attribute_type = 'OBJECT'; dim.attribute_name = 'g' + ax.lower()
        mm = n.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; L(mn.outputs[0], mm.inputs[0]); L(dim.outputs['Fac'], mm.inputs[1])
        mn = mm
        mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.0; mr.inputs['From Max'].default_value = 0.11
        mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0; L(mn.outputs[0], mr.inputs['Value'])
        masks.append(mr)
    mx = n.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'; L(masks[0].outputs['Result'], mx.inputs[0]); L(masks[1].outputs['Result'], mx.inputs[1])
    en = n.new('ShaderNodeTexNoise'); en.inputs['Scale'].default_value = 9; en.inputs['Detail'].default_value = 12; en.inputs['Roughness'].default_value = 0.62
    eco = n.new('ShaderNodeTexCoord'); L(eco.outputs['Object'], en.inputs['Vector'])
    enr = n.new('ShaderNodeMapRange'); enr.inputs['From Min'].default_value = 0.35; enr.inputs['From Max'].default_value = 0.7; L(en.outputs['Fac'], enr.inputs['Value'])
    em = n.new('ShaderNodeMath'); em.operation = 'MULTIPLY'; L(mx.outputs[0], em.inputs[0]); L(enr.outputs['Result'], em.inputs[1])
    geo = n.new('ShaderNodeNewGeometry'); nsep = n.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], nsep.inputs[0])
    nabs = n.new('ShaderNodeMath'); nabs.operation = 'ABSOLUTE'; L(nsep.outputs['Z'], nabs.inputs[0])
    side = n.new('ShaderNodeMath'); side.operation = 'SUBTRACT'; side.inputs[0].default_value = 1.0; L(nabs.outputs[0], side.inputs[1])
    sco = n.new('ShaderNodeTexCoord'); smap = n.new('ShaderNodeMapping'); smap.inputs['Scale'].default_value = (14, 14, 0.9)
    L(sco.outputs['Object'], smap.inputs['Vector'])
    sn = n.new('ShaderNodeTexNoise'); sn.inputs['Scale'].default_value = 3; sn.inputs['Detail'].default_value = 6; L(smap.outputs['Vector'], sn.inputs['Vector'])
    snr = n.new('ShaderNodeMapRange'); snr.inputs['From Min'].default_value = 0.56; snr.inputs['From Max'].default_value = 0.72; L(sn.outputs['Fac'], snr.inputs['Value'])
    st = n.new('ShaderNodeMath'); st.operation = 'MULTIPLY'; L(snr.outputs['Result'], st.inputs[0]); L(side.outputs[0], st.inputs[1])
    st2 = n.new('ShaderNodeMath'); st2.operation = 'MULTIPLY'; st2.inputs[1].default_value = 0.45; L(st.outputs[0], st2.inputs[0])
    tot = n.new('ShaderNodeMath'); tot.operation = 'MAXIMUM'; L(em.outputs[0], tot.inputs[0]); L(st2.outputs[0], tot.inputs[1])
    es = n.new('ShaderNodeMath'); es.operation = 'MULTIPLY'; es.inputs[1].default_value = dirt * 0.85; L(tot.outputs[0], es.inputs[0])
    ec = n.new('ShaderNodeMix'); ec.data_type = 'RGBA'; ec.inputs['A'].default_value = (1, 1, 1, 1); ec.inputs['B'].default_value = (0.1, 0.075, 0.05, 1)
    L(es.outputs[0], ec.inputs['Factor'])
    emul = n.new('ShaderNodeMix'); emul.data_type = 'RGBA'; emul.blend_type = 'MULTIPLY'; emul.inputs['Factor'].default_value = 1.0
    L(gmul.outputs['Result'], emul.inputs['A']); L(ec.outputs['Result'], emul.inputs['B'])
    out_col = emul.outputs['Result']; metal_mask = er.outputs['Result']
    if scratch:
        # repor efter skrap mot väggar: tunna linjer längs skeppet (Blender-Y), i fläckar
        sc_co = n.new('ShaderNodeTexCoord'); sc_map = n.new('ShaderNodeMapping'); sc_map.inputs['Scale'].default_value = (90, 1.2, 90)
        L(sc_co.outputs['Object'], sc_map.inputs['Vector'])
        sc_n = n.new('ShaderNodeTexNoise'); sc_n.inputs['Scale'].default_value = 1.0; sc_n.inputs['Detail'].default_value = 3
        L(sc_map.outputs['Vector'], sc_n.inputs['Vector'])
        sc_d = n.new('ShaderNodeMath'); sc_d.operation = 'SUBTRACT'; sc_d.inputs[1].default_value = 0.5; L(sc_n.outputs['Fac'], sc_d.inputs[0])
        sc_a = n.new('ShaderNodeMath'); sc_a.operation = 'ABSOLUTE'; L(sc_d.outputs[0], sc_a.inputs[0])
        sc_l = n.new('ShaderNodeMapRange'); sc_l.inputs['From Min'].default_value = 0.0; sc_l.inputs['From Max'].default_value = 0.012
        sc_l.inputs['To Min'].default_value = 1.0; sc_l.inputs['To Max'].default_value = 0.0; L(sc_a.outputs[0], sc_l.inputs['Value'])
        sc_p = n.new('ShaderNodeTexNoise'); sc_p.inputs['Scale'].default_value = 1.6; sc_p.inputs['Detail'].default_value = 2
        sc_pc = n.new('ShaderNodeTexCoord'); L(sc_pc.outputs['Object'], sc_p.inputs['Vector'])
        sc_pr = n.new('ShaderNodeMapRange'); sc_pr.inputs['From Min'].default_value = 0.5; sc_pr.inputs['From Max'].default_value = 0.62; L(sc_p.outputs['Fac'], sc_pr.inputs['Value'])
        sc_m = n.new('ShaderNodeMath'); sc_m.operation = 'MULTIPLY'; L(sc_l.outputs['Result'], sc_m.inputs[0]); L(sc_pr.outputs['Result'], sc_m.inputs[1])
        sc_k = n.new('ShaderNodeMath'); sc_k.operation = 'MULTIPLY'; sc_k.inputs[1].default_value = scratch; L(sc_m.outputs[0], sc_k.inputs[0])
        sc_mix = n.new('ShaderNodeMix'); sc_mix.data_type = 'RGBA'; sc_mix.inputs['B'].default_value = (0.62, 0.62, 0.64, 1)
        L(sc_k.outputs[0], sc_mix.inputs['Factor']); L(out_col, sc_mix.inputs['A'])
        out_col = sc_mix.outputs['Result']
        sc_mm = n.new('ShaderNodeMath'); sc_mm.operation = 'MAXIMUM'; L(er.outputs['Result'], sc_mm.inputs[0]); L(sc_k.outputs[0], sc_mm.inputs[1])
        metal_mask = sc_mm.outputs[0]
    L(out_col, b.inputs['Base Color'])
    # slitna kanter är blank metall
    L(metal_mask, b.inputs['Metallic'])
    rr = n.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = rough; rr.inputs['To Max'].default_value = 0.25
    L(er.outputs['Result'], rr.inputs['Value'])
    # smutsen är mattare
    rmx = n.new('ShaderNodeMath'); rmx.operation = 'ADD'; L(rr.outputs['Result'], rmx.inputs[0]); L(es.outputs[0], rmx.inputs[1])
    L(rmx.outputs[0], b.inputs['Roughness'])
    # lätt ytstruktur
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.07
    L(noise.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def simple(name, col, metal, rough, emit=None, k=0.0, transmission=0.0):
    m, nt, b = principled(name)
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = k
    if transmission:
        b.inputs['Transmission Weight'].default_value = transmission; b.inputs['IOR'].default_value = 1.45
    return m

def stripes(name, a, b_col):
    """Varningsrand: diagonala band (vågtextur)."""
    m, nt, b = principled(name)
    n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    wave = n.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'DIAGONAL'; wave.wave_profile = 'SAW'
    wave.inputs['Scale'].default_value = 9
    L(tc.outputs['Object'], wave.inputs['Vector'])
    st = n.new('ShaderNodeMath'); st.operation = 'GREATER_THAN'; st.inputs[1].default_value = 0.5
    L(wave.outputs['Fac'], st.inputs[0])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['A'].default_value = (*a, 1); mx.inputs['B'].default_value = (*b_col, 1)
    L(st.outputs[0], mx.inputs['Factor']); L(mx.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.45
    return m

# ---------------------------------------------------------------- geometri
CUTTERS = None

def link(ob):
    bpy.context.collection.objects.link(ob)
    return ob

def finish(ob, bevel=0.02, seg=3, angle=30, cut=False):
    for p in ob.data.polygons:
        p.use_smooth = True
    if cut:
        bo = ob.modifiers.new('cut', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.solver = 'EXACT'
        bo.operand_type = 'COLLECTION'; bo.collection = CUTTERS
    if bevel:
        bv = ob.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = seg
        bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(angle); bv.harden_normals = True; bv.miter_outer = 'MITER_ARC'
    wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); wn.keep_sharp = True
    return ob

def mesh_from(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(*v) for v in verts], [], faces)
    me.update(); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))

def box(name, size, pos, mat, bevel=0.02, seg=3, cut=False):
    sx, sy, sz = size; x, y, z = pos
    v = [(x + dx * sx / 2, y + dy * sy / 2, z + dz * sz / 2) for dz in (-1, 1) for dy in (-1, 1) for dx in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return finish(mesh_from(name, v, f, mat), min(bevel, min(size) * 0.3), seg, cut=cut)

def hexa(name, v, mat, bevel=0.015, cut=False):
    f = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return finish(mesh_from(name, v, f, mat), bevel, 2, cut=cut)

def section(hw, hh, cy):
    return [(-hw, cy + 0.15 * hh), (-hw * 0.72, cy + hh), (hw * 0.72, cy + hh), (hw, cy + 0.15 * hh),
            (hw * 0.88, cy - 0.55 * hh), (hw * 0.5, cy - 0.9 * hh), (-hw * 0.5, cy - 0.9 * hh), (-hw * 0.88, cy - 0.55 * hh)]

def loft(name, rings, mat, cx=0.0, cut=False, bevel=0.025):
    n = 8; verts = []; faces = []
    for (z, hw, hh, cy) in rings:
        verts += [(cx + x, y, z) for (x, y) in section(hw, hh, cy)]
    for i in range(len(rings) - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n
            faces.append((a, a + n, b + n, b))
    faces.append(tuple(range(n))[::-1]); faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return finish(mesh_from(name, verts, faces, mat), bevel, 3, 28, cut=cut)

def cyl(name, r, length, pos, mat, verts=24, axis='z', bevel=0.01):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=length, location=G(*pos))
    ob = bpy.context.object; ob.name = name
    if axis == 'z': ob.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == 'x': ob.rotation_euler = (0, math.pi / 2, 0)
    ob.data.materials.append(mat)
    return finish(ob, bevel, 2, 40)

def cutter(name, size, pos):
    sx, sy, sz = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(*pos))
    c = bpy.context.object; c.name = name; c.scale = (sx, sz, sy)
    bpy.context.collection.objects.unlink(c); CUTTERS.objects.link(c)
    c.hide_render = True; c.display_type = 'WIRE'
    return c

def hose(name, pts, r, mat):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = G(*p); bp.handle_left_type = bp.handle_right_type = 'AUTO'
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))

BOLT = None
def bolt(pos, mat, up='y', s=1.0):
    global BOLT
    if BOLT is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.022, depth=0.018)
        BOLT = bpy.context.object.data; BOLT.materials.append(mat)
        bpy.data.objects.remove(bpy.context.object)
    ob = link(bpy.data.objects.new('bolt', BOLT)); ob.location = G(*pos); ob.scale = (s, s, s)
    if up == 'x': ob.rotation_euler = (0, math.pi / 2, 0)
    return ob

def text(body, pos, rot, size, mat):
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = body; cu.size = size; cu.extrude = 0.003; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    cu.materials.append(mat)
    ob = link(bpy.data.objects.new('txt', cu)); ob.location = G(*pos); ob.rotation_euler = rot
    return ob

def plane(name, w, l, pos, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=G(*pos))
    ob = bpy.context.object; ob.name = name; ob.scale = (w, l, 1); ob.rotation_euler = rot
    ob.data.materials.append(mat)
    return ob

# ---------------------------------------------------------------- skeppet
def build():
    global CUTTERS
    bpy.ops.wm.read_factory_settings(use_empty=True)
    CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(CUTTERS)
    CUTTERS.hide_render = True

    paint = worn_paint('paint', (0.58, 0.59, 0.6))
    pink = worn_paint('pink', (0.85, 0.06, 0.32), (0.3, 0.3, 0.32), 0.35, 0.4)
    gun = worn_paint('gunmetal', (0.07, 0.075, 0.085), (0.45, 0.45, 0.47), 0.45, 0.3)
    dark = simple('dark', (0.02, 0.021, 0.025), 0.6, 0.5)
    chrome = simple('trim', (0.7, 0.72, 0.75), 1.0, 0.22)
    rubber = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    glass = simple('glass', (0.05, 0.12, 0.2), 0.0, 0.04, transmission=0.9)
    glow = simple('glow', (0.1, 0.9, 1.0), 0.0, 0.4, (0.1, 0.85, 1.0), 9)
    glow_pink = simple('glow_pink', (1.0, 0.1, 0.5), 0.0, 0.4, (1.0, 0.1, 0.45), 10)
    hazard = stripes('hazard', (0.85, 0.06, 0.32), (0.03, 0.03, 0.035))
    decal = simple('decal', (0.03, 0.03, 0.035), 0.0, 0.5)

    # --- panelfogar (skärare): tvärgående fogar + längsgående på ovansidan
    # ventilspringor i kåpan
    for k in range(5):
        cutter('vent', (0.36, 0.1, 0.035), (0, 0.72, -0.25 + k * 0.09))

    # --- skrov (godkänd siluett: trubbig nos, bred bak)
    rings = [(-3.9, 0.34, 0.1, 0.2), (-3.5, 0.4, 0.14, 0.21), (-2.4, 0.5, 0.19, 0.22), (-0.8, 0.63, 0.25, 0.22),
             (0.8, 0.74, 0.3, 0.24), (2.4, 0.78, 0.31, 0.24), (3.1, 0.68, 0.27, 0.24)]
    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-3.9, -2.9, -1.7, -0.5, 0.75, 2.0, 3.1]
    gap = 0.02
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], paint, bevel=0.012)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # skuldror
    for s in (-1, 1):
        hexa('sponson', [(s * 0.5, 0.22, -2.2), (s * 0.95, 0.22, -0.6), (s * 0.95, 0.22, 1.2), (s * 0.45, 0.22, 1.2),
                         (s * 0.45, 0.4, -1.8), (s * 0.8, 0.42, -0.5), (s * 0.8, 0.42, 1.1), (s * 0.45, 0.44, 1.1)], paint, 0.018)
    # kåpa med ventiler och kabin
    hexa('cowl', [(-0.5, 0.4, -0.9), (0.5, 0.4, -0.9), (0.55, 0.4, 0.55), (-0.55, 0.4, 0.55),
                  (-0.22, 0.62, -0.6), (0.22, 0.62, -0.6), (0.3, 0.75, 0.45), (-0.3, 0.75, 0.45)], paint, 0.02, cut=True)
    loft('canopy', [(0.55, 0.05, 0.03, 0.55), (0.95, 0.22, 0.1, 0.56), (1.7, 0.28, 0.15, 0.58), (2.3, 0.24, 0.11, 0.56), (2.6, 0.05, 0.03, 0.54)], glass, bevel=0.01)
    loft('canopy_frame', [(0.5, 0.08, 0.04, 0.52), (0.9, 0.26, 0.08, 0.53), (1.7, 0.32, 0.1, 0.54), (2.35, 0.28, 0.08, 0.53), (2.7, 0.08, 0.04, 0.52)], gun, bevel=0.01)
    # nos: splitter, sensor, ljus
    box('splitter', (0.95, 0.05, 0.45), (0, 0.08, -3.75), gun, 0.01)
    box('nose_bar', (0.56, 0.06, 0.06), (0, 0.22, -3.93), glow, 0.01)
    cyl('sensor', 0.05, 0.06, (0, 0.3, -3.88), glow_pink, 16)
    hexa('bridge', [(-0.3, 0.3, -3.0), (0.3, 0.3, -3.0), (0.4, 0.3, -1.9), (-0.4, 0.3, -1.9),
                    (-0.14, 0.37, -2.9), (0.14, 0.37, -2.9), (0.2, 0.41, -2.0), (-0.2, 0.41, -2.0)], gun, 0.012)
    plane('hazard_nose', 0.5, 0.35, (0, 0.415, -2.35), hazard)

    for s in (-1, 1):
        x = s * 1.0
        # --- vinge (tjock rot, tunn spets) + framkant + varningsrand
        hexa('wing', [(s * 0.55, 0.17, -0.9), (s * 2.1, 0.17, 1.9), (s * 2.1, 0.17, 3.0), (s * 0.55, 0.17, 2.2),
                      (s * 0.55, 0.26, -0.9), (s * 2.1, 0.19, 1.9), (s * 2.1, 0.205, 3.0), (s * 0.55, 0.37, 2.2)], paint, 0.012)
        hexa('wing_edge', [(s * 0.6, 0.165, -1.0), (s * 2.12, 0.165, 1.82), (s * 2.12, 0.165, 1.95), (s * 0.6, 0.165, -0.75),
                           (s * 0.6, 0.24, -1.0), (s * 2.12, 0.19, 1.82), (s * 2.12, 0.19, 1.95), (s * 0.6, 0.26, -0.75)], gun, 0.008)
        box('wing_tip', (0.06, 0.06, 1.3), (s * 2.12, 0.19, 2.4), glow, 0.01)
        plane('hazard_wing', 0.3, 0.6, (s * 1.55, 0.245, 2.35), hazard, (math.radians(-1.5) * s, 0, 0))
        box('wing_glow', (0.05, 0.025, 2.0), (s * 1.25, 0.155, 1.2), glow, 0.005)
        # --- motorenhet
        box('eng_core', (0.86, 0.62, 2.3), (x, 0.26, 2.35), gun, 0.03)
        box('eng_front', (0.74, 0.54, 0.5), (x, 0.24, 1.0), paint, 0.04)
        for k in range(5):
            box('eng_slat', (0.6, 0.03, 0.05), (x, 0.08 + k * 0.08, 0.73), dark, 0.006)
        for k, (zc, ln) in enumerate(((1.55, 0.55), (2.18, 0.6), (2.85, 0.55))):
            box('eng_plate', (0.9, 0.12, ln), (x, 0.6, zc), paint if k != 1 else pink, 0.02)
            box('eng_side', (0.05, 0.42, ln), (x + s * 0.455, 0.3, zc), paint if k != 1 else pink, 0.012)
            for bx in (-0.36, 0.36):
                for bz in (-ln / 2 + 0.06, ln / 2 - 0.06):
                    bolt((x + bx, 0.665, zc + bz), chrome)
        for k in range(6):
            box('fin_cool', (0.52, 0.07, 0.035), (x, 0.7, 1.95 + k * 0.08), chrome, 0.006)
        box('eng_step', (1.0, 0.56, 0.45), (x, 0.24, 3.6), gun, 0.03)
        for (fw, fh, fy, fxo) in ((0.88, 0.09, 0.24 + 0.285, 0), (0.88, 0.09, 0.24 - 0.285, 0), (0.09, 0.66, 0.24, 0.395), (0.09, 0.66, 0.24, -0.395)):
            box('nozzle_frame', (fw, fh, 0.2), (x + fxo, fy, 3.93), chrome, 0.015)
        box('nozzle_back', (0.72, 0.5, 0.04), (x, 0.24, 3.84), dark, 0.005)
        box('exhaust', (0.56, 0.36, 0.02), (x, 0.24, 3.865), glow, 0.004)
        for k in range(3):
            w2, h2 = 0.66 - k * 0.14, 0.44 - k * 0.1
            for (fw, fh, fy, fxo) in ((w2, 0.025, 0.24 + h2 / 2, 0), (w2, 0.025, 0.24 - h2 / 2, 0), (0.025, h2, 0.24, w2 / 2), (0.025, h2, 0.24, -w2 / 2)):
                box('turbine', (fw, fh, 0.03), (x + fxo, fy, 3.9 + k * 0.025), gun, 0.004)
        box('exhaust_core', (0.16, 0.08, 0.02), (x, 0.24, 3.88), glow_pink, 0.003)
        box('eng_under_glow', (0.5, 0.025, 1.0), (x, -0.06, 3.1), glow, 0.005)
        text('09', (x + s * 0.485, 0.3, 1.55), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.26, decal)
        text('FZ-L', (x + s * 0.485, 0.13, 1.95), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.09, decal)
        # stöd mellan skrov och motor
        hexa('strut', [(s * 0.62, 0.1, 1.2), (x - s * 0.3, 0.1, 1.3), (x - s * 0.3, 0.1, 3.1), (s * 0.62, 0.1, 3.0),
                       (s * 0.62, 0.24, 1.2), (x - s * 0.3, 0.24, 1.3), (x - s * 0.3, 0.24, 3.1), (s * 0.62, 0.24, 3.0)], dark, 0.01)
        # kablar: från skuldran över till motorns front
        hose('hose', [(s * 0.72, 0.4, 0.1), (s * 0.82, 0.62, 0.65), (s * 0.9, 0.62, 1.15), (x - s * 0.1, 0.56, 1.4)], 0.035, rubber)
        hose('hose', [(s * 0.66, 0.42, 0.3), (s * 0.74, 0.7, 0.8), (s * 0.82, 0.7, 1.25), (x - s * 0.22, 0.6, 1.5)], 0.028, pink)
        hose('hose', [(s * 0.6, 0.5, 2.2), (s * 0.6, 0.66, 2.6), (x - s * 0.35, 0.68, 2.9)], 0.03, rubber)
        # stabilisator lutad utåt + glödkant
        fx = s * 1.46
        hexa('fin', [(fx, 0.4, 2.3), (fx + s * 0.07, 0.4, 2.3), (fx + s * 0.07, 0.4, 3.7), (fx, 0.4, 3.7),
                     (fx + s * 0.35, 1.45, 3.1), (fx + s * 0.42, 1.45, 3.1), (fx + s * 0.42, 1.45, 3.8), (fx + s * 0.35, 1.45, 3.8)], paint, 0.012)
        hexa('fin_tip', [(fx + s * 0.34, 1.44, 3.08), (fx + s * 0.43, 1.44, 3.08), (fx + s * 0.43, 1.44, 3.82), (fx + s * 0.34, 1.44, 3.82),
                         (fx + s * 0.34, 1.5, 3.08), (fx + s * 0.43, 1.5, 3.08), (fx + s * 0.43, 1.5, 3.86), (fx + s * 0.34, 1.5, 3.86)], glow, 0.005)
        hexa('fin_plate', [(fx + s * 0.13, 0.65, 2.85), (fx + s * 0.18, 0.65, 2.85), (fx + s * 0.18, 0.65, 3.5), (fx + s * 0.13, 0.65, 3.5),
                           (fx + s * 0.25, 1.05, 3.1), (fx + s * 0.3, 1.05, 3.1), (fx + s * 0.3, 1.05, 3.6), (fx + s * 0.25, 1.05, 3.6)], pink, 0.008)
        # sidotank och intag
        cyl('tank', 0.15, 1.0, (s * 0.84, 0.13, -0.9), paint, 24)
        cyl('tank_band', 0.158, 0.06, (s * 0.84, 0.13, -1.2), gun, 24)
        cyl('tank_band', 0.158, 0.06, (s * 0.84, 0.13, -0.6), gun, 24)
        cyl('tank_cap', 0.12, 0.05, (s * 0.84, 0.13, -1.42), chrome, 24)
        box('intake', (0.16, 0.14, 0.9), (s * 0.52, 0.3, -0.4), dark, 0.01)
        for k in range(4):
            bolt((s * 0.7, 0.425, -1.6 + k * 0.7), chrome)
        box('sponson_glow', (0.03, 0.03, 1.6), (s * 0.76, 0.18, 0.2), glow_pink, 0.005)

    box('rear_core', (0.5, 0.35, 0.8), (0, 0.3, 3.1), gun, 0.03)
    box('rear_light', (0.3, 0.05, 0.03), (0, 0.38, 3.52), glow_pink, 0.005)
    box('antenna_base', (0.16, 0.08, 0.2), (0, 0.5, 2.95), gun, 0.015)
    cyl('antenna', 0.03, 1.0, (0, 1.02, 2.95), dark, 12, axis='y', bevel=0.006)
    cyl('antenna_seg', 0.042, 0.12, (0, 0.72, 2.95), chrome, 12, axis='y', bevel=0.006)
    cyl('antenna_tip', 0.036, 0.05, (0, 1.53, 2.95), glow_pink, 12, axis='y', bevel=0.004)
    box('antenna2_base', (0.11, 0.06, 0.14), (0.17, 0.5, 2.82), gun, 0.012)
    cyl('antenna2', 0.02, 0.6, (0.17, 0.82, 2.82), dark, 12, axis='y', bevel=0.005)
    cyl('antenna2_seg', 0.03, 0.08, (0.17, 0.62, 2.82), chrome, 12, axis='y', bevel=0.005)
    box('keel', (0.07, 0.03, 4.0), (0, 0.0, 0.8), glow, 0.005)
    text('09', (0, 0.42, 0.95), (0, 0, math.radians(180)), 0.22, decal)
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)

# ---------------------------------------------------------------- studio och kamera
def studio(prefix, samples=96, res=(1600, 900), views=None, rim1=(1.0, 0.12, 0.5), rim2=(0.1, 0.75, 1.0)):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    try:
        sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.012, 0.013, 0.02, 1); bg.inputs[1].default_value = 1
    sc.world = w
    # mörkt, halvblankt golv
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.55))
    fm = simple('floor', (0.015, 0.016, 0.02), 0.3, 0.32); bpy.context.object.data.materials.append(fm)

    def area(loc, energy, col, size, target=(0, -0.5, 0.3), shape='RECTANGLE'):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = energy; l.color = col; l.shape = shape; l.size = size; l.size_y = size * 0.5
        o = bpy.data.objects.new('a', l); o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        link(o)
    area((6, 7, 8), 900, (1.0, 0.96, 0.9), 5)       # stor mjuk nyckel
    area((-8, 3, 5), 350, (0.85, 0.9, 1.0), 6)       # fyllnad
    area((-6, -9, 3), 1100, rim1, 3)     # rosa kant bak vänster
    area((7, -8, 2.5), 1100, rim2, 3)    # cyan kant bak höger
    area((0, 0, 10), 250, (1, 1, 1), 8)              # topp

    cam = bpy.data.cameras.new('c'); cam.lens = 85
    co = link(bpy.data.objects.new('c', cam)); sc.camera = co
    views = views or {
        'hero': ((10.5, 12.5, 3.6), (0, -0.4, 0.2), 70),
        'rear': ((-7.5, -14.5, 3.9), (1.3, -0.3, 0.35), 70),
        'side': ((17, 0.2, 1.4), (0, -0.2, 0.3), 70),
        'top': ((0.01, -0.2, 18), (0, -0.2, 0), 70),
        'engine': ((2.9, -6.6, 1.05), (1.0, -3.85, 0.25), 70),
        'nose': ((2.6, 6.4, 1.3), (0.1, 2.6, 0.2), 85),
        'seams': ((2.4, 3.4, 2.6), (0.0, 0.6, 0.35), 70),
    }
    for k, (loc, tgt, lens) in views.items():
        co.location = loc; co.data.lens = lens
        co.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{prefix}_{k}.png'
        bpy.ops.render.render(write_still=True)
        print('rendered', k, flush=True)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    if len(argv) > 1 and argv[1] == 'quick':
        studio(argv[0], 24, (800, 450), {'seams': ((2.4, 3.4, 2.6), (0.0, 0.6, 0.35), 70)})
    else:
        studio(argv[0])
