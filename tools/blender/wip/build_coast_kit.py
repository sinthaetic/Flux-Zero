"""SUN COAST – provsträcka för nya omgivningen (används inte av spelet).
Väg på viadukt över havet: asfalt med slitage och linjer, räcken (betongkant + glas + orange överliggare),
betongpelare med rinnspår, klippö med skikt och grästak, tunnelmynning i en klippvägg. Dagsljus.
Spelets koordinater: x sida, y upp, z bakåt (framåt = −z). Vägbredd 26 som i spelet."""
import sys, math, random
import bpy, bmesh
from mathutils import Vector, noise
from build_lans2 import G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, cyl, link
import build_lans2 as B

W = 26.0          # vägbredd
DECK = 1.6        # brodäckets tjocklek
SEA = -28.0       # havsytan


def principled(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def hazard_m(name, a, b_col, band=0.7):
    m, nt, b = principled(name); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    wave = n.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'DIAGONAL'; wave.wave_profile = 'SAW'
    wave.inputs['Scale'].default_value = 1.0 / band
    L(tc.outputs['Object'], wave.inputs['Vector'])
    st = n.new('ShaderNodeMath'); st.operation = 'GREATER_THAN'; st.inputs[1].default_value = 0.5; L(wave.outputs['Fac'], st.inputs[0])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['A'].default_value = (*a, 1); mx.inputs['B'].default_value = (*b_col, 1)
    L(st.outputs[0], mx.inputs['Factor'])
    # smuts och nötning
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.5; nz.inputs['Detail'].default_value = 8; L(tc.outputs['Object'], nz.inputs['Vector'])
    dm = n.new('ShaderNodeMix'); dm.data_type = 'RGBA'; dm.blend_type = 'MULTIPLY'; dm.inputs['Factor'].default_value = 0.5
    L(mx.outputs['Result'], dm.inputs['A']); L(nz.outputs['Fac'], dm.inputs['B'])
    L(dm.outputs['Result'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.6
    return m


def concrete_mat(name, col=(0.6, 0.58, 0.54)):
    """Betong: mjuk storskalig variation, lodräta rinnspår, mörkare fot. Inga prickar."""
    m, nt, b = principled(name); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    big = n.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 0.15; big.inputs['Detail'].default_value = 5
    L(tc.outputs['Object'], big.inputs['Vector'])
    br = n.new('ShaderNodeMapRange'); br.inputs['To Min'].default_value = 0.8; br.inputs['To Max'].default_value = 1.1; L(big.outputs['Fac'], br.inputs['Value'])
    vm = n.new('ShaderNodeMapping'); vm.inputs['Scale'].default_value = (1.2, 1.2, 0.08); L(tc.outputs['Object'], vm.inputs['Vector'])
    vs = n.new('ShaderNodeTexNoise'); vs.inputs['Scale'].default_value = 1.5; vs.inputs['Detail'].default_value = 6; L(vm.outputs['Vector'], vs.inputs['Vector'])
    vr = n.new('ShaderNodeMapRange'); vr.inputs['From Min'].default_value = 0.5; vr.inputs['From Max'].default_value = 0.68
    vr.inputs['To Min'].default_value = 1.0; vr.inputs['To Max'].default_value = 0.6; L(vs.outputs['Fac'], vr.inputs['Value'])
    mul = n.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; L(br.outputs['Result'], mul.inputs[0]); L(vr.outputs['Result'], mul.inputs[1])
    cc = n.new('ShaderNodeMix'); cc.data_type = 'RGBA'; cc.blend_type = 'MULTIPLY'; cc.inputs['Factor'].default_value = 1.0
    cc.inputs['A'].default_value = (*col, 1)
    comb = n.new('ShaderNodeCombineColor'); [L(mul.outputs[0], comb.inputs[i]) for i in range(3)]
    L(comb.outputs[0], cc.inputs['B']); L(cc.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.88
    fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 25; fine.inputs['Detail'].default_value = 8; L(tc.outputs['Object'], fine.inputs['Vector'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.15; L(fine.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def asphalt():
    m, nt, b = principled('asphalt'); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 60; fine.inputs['Detail'].default_value = 12
    L(tc.outputs['Object'], fine.inputs['Vector'])
    big = n.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 0.08; big.inputs['Detail'].default_value = 6
    L(tc.outputs['Object'], big.inputs['Vector'])
    # körspår: mörkare/blankare band där hjulen… här: där skeppen svävar (ljusare slitna ränder längs vägen)
    sx = n.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sx.inputs[0])
    tr = n.new('ShaderNodeMath'); tr.operation = 'SINE'; L(sx.outputs['X'], tr.inputs[0])
    trm = n.new('ShaderNodeMath'); trm.operation = 'MULTIPLY'; trm.inputs[1].default_value = 0.5
    sxs = n.new('ShaderNodeMath'); sxs.operation = 'MULTIPLY'; sxs.inputs[1].default_value = 0.48
    L(sx.outputs['X'], sxs.inputs[0]); L(sxs.outputs[0], tr.inputs[0]); L(tr.outputs[0], trm.inputs[0])
    ramp = n.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.035, 0.036, 0.04, 1); ramp.color_ramp.elements[1].color = (0.1, 0.1, 0.105, 1)
    L(fine.outputs['Fac'], ramp.inputs['Fac'])
    mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 0.6
    L(ramp.outputs['Color'], mul.inputs['A'])
    bg = n.new('ShaderNodeValToRGB'); bg.color_ramp.elements[0].color = (0.75, 0.75, 0.78, 1); bg.color_ramp.elements[1].color = (1.25, 1.22, 1.18, 1)
    L(big.outputs['Fac'], bg.inputs['Fac']); L(bg.outputs['Color'], mul.inputs['B'])
    col = mul.outputs['Result']
    # slitna körfält: ljusare, blankare band mitt i varje fil (filbredd 6.5)
    lane = n.new('ShaderNodeMath'); lane.operation = 'PINGPONG'; lane.inputs[1].default_value = 3.25; L(sx.outputs['X'], lane.inputs[0])
    lw = n.new('ShaderNodeMapRange'); lw.inputs['From Min'].default_value = 0.6; lw.inputs['From Max'].default_value = 1.8
    lw.inputs['To Min'].default_value = 0.0; lw.inputs['To Max'].default_value = 1.0; L(lane.outputs[0], lw.inputs['Value'])
    lwi = n.new('ShaderNodeMath'); lwi.operation = 'MULTIPLY'; lwi.inputs[1].default_value = 0.35; L(lw.outputs['Result'], lwi.inputs[0])
    m1 = n.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.inputs['B'].default_value = (0.16, 0.16, 0.165, 1)
    L(lwi.outputs[0], m1.inputs['Factor']); L(col, m1.inputs['A']); col = m1.outputs['Result']
    # lagningar: rektangulära celler (Voronoi Manhattan) som är mörkare och slätare
    vp = n.new('ShaderNodeTexVoronoi'); vp.distance = 'MANHATTAN'; vp.inputs['Scale'].default_value = 0.09; vp.inputs['Randomness'].default_value = 1.0
    L(tc.outputs['Object'], vp.inputs['Vector'])
    sepc = n.new('ShaderNodeSeparateColor'); L(vp.outputs['Color'], sepc.inputs[0])
    patch = n.new('ShaderNodeMath'); patch.operation = 'GREATER_THAN'; patch.inputs[1].default_value = 0.93; L(sepc.outputs[0], patch.inputs[0])
    pd = n.new('ShaderNodeMapRange'); pd.inputs['From Min'].default_value = 0.0; pd.inputs['From Max'].default_value = 1.4; L(vp.outputs['Distance'], pd.inputs['Value'])
    pin = n.new('ShaderNodeMath'); pin.operation = 'LESS_THAN'; pin.inputs[1].default_value = 0.85; L(pd.outputs['Result'], pin.inputs[0])
    pm = n.new('ShaderNodeMath'); pm.operation = 'MULTIPLY'; L(patch.outputs[0], pm.inputs[0]); L(pin.outputs[0], pm.inputs[1])
    m2 = n.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.inputs['B'].default_value = (0.022, 0.022, 0.026, 1)
    L(pm.outputs[0], m2.inputs['Factor']); L(col, m2.inputs['A']); col = m2.outputs['Result']
    # sprickor: tunna linjer längs Voronoi-kanter, bara i fläckar
    vc = n.new('ShaderNodeTexVoronoi'); vc.feature = 'DISTANCE_TO_EDGE'; vc.inputs['Scale'].default_value = 0.6
    dmap = n.new('ShaderNodeTexNoise'); dmap.inputs['Scale'].default_value = 0.8; dmap.inputs['Detail'].default_value = 4; L(tc.outputs['Object'], dmap.inputs['Vector'])
    dsum = n.new('ShaderNodeVectorMath'); dsum.operation = 'ADD'; L(tc.outputs['Object'], dsum.inputs[0]); L(dmap.outputs['Color'], dsum.inputs[1])
    L(dsum.outputs[0], vc.inputs['Vector'])
    cr = n.new('ShaderNodeMath'); cr.operation = 'LESS_THAN'; cr.inputs[1].default_value = 0.025; L(vc.outputs['Distance'], cr.inputs[0])
    cmask = n.new('ShaderNodeTexNoise'); cmask.inputs['Scale'].default_value = 0.05; L(tc.outputs['Object'], cmask.inputs['Vector'])
    cmr = n.new('ShaderNodeMath'); cmr.operation = 'GREATER_THAN'; cmr.inputs[1].default_value = 0.6; L(cmask.outputs['Fac'], cmr.inputs[0])
    cm = n.new('ShaderNodeMath'); cm.operation = 'MULTIPLY'; L(cr.outputs[0], cm.inputs[0]); L(cmr.outputs[0], cm.inputs[1])
    m3 = n.new('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.inputs['B'].default_value = (0.008, 0.008, 0.01, 1)
    L(cm.outputs[0], m3.inputs['Factor']); L(col, m3.inputs['A']); col = m3.outputs['Result']
    # oljefläckar mitt i filerna
    oil = n.new('ShaderNodeTexNoise'); oil.inputs['Scale'].default_value = 0.35; oil.inputs['Detail'].default_value = 3; L(tc.outputs['Object'], oil.inputs['Vector'])
    oilr = n.new('ShaderNodeMapRange'); oilr.inputs['From Min'].default_value = 0.66; oilr.inputs['From Max'].default_value = 0.72; L(oil.outputs['Fac'], oilr.inputs['Value'])
    oilm = n.new('ShaderNodeMath'); oilm.operation = 'MULTIPLY'; L(oilr.outputs['Result'], oilm.inputs[0]); L(lw.outputs['Result'], oilm.inputs[1])
    oilk = n.new('ShaderNodeMath'); oilk.operation = 'MULTIPLY'; oilk.inputs[1].default_value = 0.6; L(oilm.outputs[0], oilk.inputs[0])
    m4 = n.new('ShaderNodeMix'); m4.data_type = 'RGBA'; m4.inputs['B'].default_value = (0.01, 0.009, 0.008, 1)
    L(oilk.outputs[0], m4.inputs['Factor']); L(col, m4.inputs['A']); col = m4.outputs['Result']
    L(col, b.inputs['Base Color'])
    rr = n.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.55; rr.inputs['To Max'].default_value = 0.85
    L(big.outputs['Fac'], rr.inputs['Value'])
    rlo = n.new('ShaderNodeMath'); rlo.operation = 'MULTIPLY_ADD'; rlo.inputs[1].default_value = -0.3; L(oilm.outputs[0], rlo.inputs[0]); L(rr.outputs['Result'], rlo.inputs[2])
    rl2 = n.new('ShaderNodeMath'); rl2.operation = 'MULTIPLY_ADD'; rl2.inputs[1].default_value = -0.2; L(lwi.outputs[0], rl2.inputs[0]); L(rlo.outputs[0], rl2.inputs[2])
    L(rl2.outputs[0], b.inputs['Roughness'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.02
    L(fine.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def paint_line(name, col):
    """Vägmålning: lite sliten (brus tar bort fläckar), retroreflekterande glans."""
    m, nt, b = principled(name); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9; nz.inputs['Detail'].default_value = 10
    L(tc.outputs['Object'], nz.inputs['Vector'])
    mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.52; mr.inputs['From Max'].default_value = 0.6
    L(nz.outputs['Fac'], mr.inputs['Value'])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['A'].default_value = (*col, 1); mx.inputs['B'].default_value = (0.06, 0.06, 0.065, 1)
    L(mr.outputs['Result'], mx.inputs['Factor']); L(mx.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.4
    return m


def concrete(name, col=(0.62, 0.6, 0.56)):
    return concrete_mat(name, col)


def rock_mat():
    m, nt, b = principled('rock'); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    # skikt: vågtextur längs höjden (Blender Z), uppbruten av brus
    wave = n.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Z'
    wave.inputs['Scale'].default_value = 0.06; wave.inputs['Distortion'].default_value = 1.5; wave.inputs['Detail'].default_value = 3
    L(tc.outputs['Object'], wave.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position = 0.0; el[0].color = (0.42, 0.24, 0.12, 1)
    el[1].position = 1.0; el[1].color = (0.78, 0.55, 0.34, 1)
    e2 = el.new(0.5); e2.color = (0.62, 0.38, 0.2, 1)
    L(wave.outputs['Fac'], ramp.inputs['Fac'])
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.6; nz.inputs['Detail'].default_value = 12
    L(tc.outputs['Object'], nz.inputs['Vector'])
    dk = n.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'; dk.inputs['Factor'].default_value = 0.5
    L(ramp.outputs['Color'], dk.inputs['A']); L(nz.outputs['Fac'], dk.inputs['B'])
    # lodräta vittringsstrimmor
    vm = n.new('ShaderNodeMapping'); vm.inputs['Scale'].default_value = (0.35, 0.35, 0.025); L(tc.outputs['Object'], vm.inputs['Vector'])
    vs = n.new('ShaderNodeTexNoise'); vs.inputs['Scale'].default_value = 2.0; vs.inputs['Detail'].default_value = 6; L(vm.outputs['Vector'], vs.inputs['Vector'])
    vr = n.new('ShaderNodeMapRange'); vr.inputs['From Min'].default_value = 0.5; vr.inputs['From Max'].default_value = 0.7
    vr.inputs['To Min'].default_value = 1.0; vr.inputs['To Max'].default_value = 0.55; L(vs.outputs['Fac'], vr.inputs['Value'])
    vc = n.new('ShaderNodeCombineColor'); [L(vr.outputs['Result'], vc.inputs[i]) for i in range(3)]
    dk2 = n.new('ShaderNodeMix'); dk2.data_type = 'RGBA'; dk2.blend_type = 'MULTIPLY'; dk2.inputs['Factor'].default_value = 1.0
    L(dk.outputs['Result'], dk2.inputs['A']); L(vc.outputs[0], dk2.inputs['B']); dk = dk2
    # mörk våt fot nära havet
    sz = n.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sz.inputs[0])
    wet = n.new('ShaderNodeMapRange'); wet.inputs['From Min'].default_value = 3.0; wet.inputs['From Max'].default_value = 0.0
    L(sz.outputs['Z'], wet.inputs['Value'])
    wm = n.new('ShaderNodeMix'); wm.data_type = 'RGBA'; wm.inputs['B'].default_value = (0.06, 0.05, 0.045, 1)
    L(wet.outputs['Result'], wm.inputs['Factor']); L(dk.outputs['Result'], wm.inputs['A'])
    L(wm.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.85
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.6
    L(nz.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def grass_mat():
    m, nt, b = principled('grass'); n = nt.nodes; L = nt.links.new
    tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.5; nz.inputs['Detail'].default_value = 8
    L(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.08, 0.2, 0.05, 1); ramp.color_ramp.elements[1].color = (0.3, 0.45, 0.1, 1)
    L(nz.outputs['Fac'], ramp.inputs['Fac']); L(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.9
    return m


def sea_mat():
    m, nt, b = principled('sea'); n = nt.nodes; L = nt.links.new
    b.inputs['Base Color'].default_value = (0.0, 0.16, 0.2, 1)
    b.inputs['Roughness'].default_value = 0.05
    b.inputs['Metallic'].default_value = 0.0
    tc = n.new('ShaderNodeTexCoord')
    wv = n.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'; wv.inputs['Scale'].default_value = 0.035
    wv.inputs['Distortion'].default_value = 9; wv.inputs['Detail'].default_value = 6; wv.inputs['Detail Scale'].default_value = 1.5
    L(tc.outputs['Object'], wv.inputs['Vector'])
    w = n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 0.9; w.inputs['Detail'].default_value = 10; w.inputs['Roughness'].default_value = 0.6
    L(tc.outputs['Object'], w.inputs['Vector'])
    hs = n.new('ShaderNodeMath'); hs.operation = 'MULTIPLY_ADD'; hs.inputs[1].default_value = 0.35; L(w.outputs['Fac'], hs.inputs[0]); L(wv.outputs['Fac'], hs.inputs[2])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.8; bump.inputs['Distance'].default_value = 0.8
    L(hs.outputs[0], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def foam_mat():
    m, nt, b = principled('foam'); n = nt.nodes; L = nt.links.new
    b.inputs['Base Color'].default_value = (0.92, 0.95, 0.96, 1); b.inputs['Roughness'].default_value = 0.6
    at = n.new('ShaderNodeAttribute'); at.attribute_type = 'GEOMETRY'; at.attribute_name = 'fo'
    tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexVoronoi'); nz.feature = 'DISTANCE_TO_EDGE'; nz.inputs['Scale'].default_value = 0.6; L(tc.outputs['Object'], nz.inputs['Vector'])
    nr = n.new('ShaderNodeMapRange'); nr.inputs['From Min'].default_value = 0.0; nr.inputs['From Max'].default_value = 0.12
    nr.inputs['To Min'].default_value = 1.0; nr.inputs['To Max'].default_value = 0.0; L(nz.outputs['Distance'], nr.inputs['Value'])
    n2 = n.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 0.4; L(tc.outputs['Object'], n2.inputs['Vector'])
    fo = n.new('ShaderNodeMath'); fo.operation = 'POWER'; fo.inputs[1].default_value = 1.6; L(at.outputs['Fac'], fo.inputs[0])
    edge = n.new('ShaderNodeMath'); edge.operation = 'GREATER_THAN'; L(fo.outputs[0], edge.inputs[0]); L(n2.outputs['Fac'], edge.inputs[1])
    lace = n.new('ShaderNodeMath'); lace.operation = 'MAXIMUM'; L(edge.outputs[0], lace.inputs[0])
    lm = n.new('ShaderNodeMath'); lm.operation = 'MULTIPLY'; L(nr.outputs['Result'], lm.inputs[0]); L(fo.outputs[0], lm.inputs[1]); L(lm.outputs[0], lace.inputs[1])
    a2 = n.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; L(lace.outputs[0], a2.inputs[0]); L(fo.outputs[0], a2.inputs[1])
    L(a2.outputs[0], b.inputs['Alpha'])
    return m


def foam_ring(name, center, r_in, r_out, y, mat, seg=72, rings=6):
    """Skumring på havsytan runt en klippa/pelare: 'fo' = 1 vid insidan, 0 ute."""
    cx, cz = center
    bm = bmesh.new(); vs = []
    for i in range(rings + 1):
        t = i / rings; r = r_in + (r_out - r_in) * t
        vs.append([bm.verts.new(G(cx + math.cos(j / seg * math.tau) * r * (1 + 0.15 * noise.noise(Vector((math.cos(j / seg * math.tau) * 2, i * 0.3, math.sin(j / seg * math.tau) * 2)))), y, cz + math.sin(j / seg * math.tau) * r)) for j in range(seg)])
    for i in range(rings):
        for j in range(seg):
            j2 = (j + 1) % seg
            bm.faces.new((vs[i][j], vs[i][j2], vs[i + 1][j2], vs[i + 1][j]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    at = me.attributes.new('fo', 'FLOAT', 'POINT')
    for k in range(len(me.vertices)):
        at.data[k].value = 1.0 - (k // seg) / rings
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))


def displaced_column(name, base_r, top_r, y0, y1, center, mat, seed, rough=0.32, rings=18, seg=28, strata=0.08):
    """Klippa/pelare: cylinder med brus-förskjutning och tydliga horisontella skikt (avsatser)."""
    random.seed(seed)
    cx, cz = center
    bm = bmesh.new()
    verts = []
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for i in range(rings + 1):
        t = i / rings
        y = y0 + (y1 - y0) * t
        r0 = base_r + (top_r - base_r) * t
        r0 *= 1.0 - 0.22 * math.exp(-((y - y0) - 5.0) ** 2 / 12.0)   # vågurholkning vid havsytan
        # avsatser: radien hoppar lite per skikt
        step = 1.0 + strata * (noise.noise(Vector((i * 0.37, seed * 1.7, 0.5))) * 2.0)
        ring = []
        for j in range(seg):
            a = j / seg * math.tau
            p = Vector((math.cos(a), y * 0.04, math.sin(a))) * 1.0
            nv = noise.noise(Vector((math.cos(a) * 1.3, y * 0.025, math.sin(a) * 1.3)) + off)
            nv2 = noise.noise(Vector((math.cos(a) * 4, y * 0.07, math.sin(a) * 4)) + off) * 0.25
            nv2 += noise.noise(Vector((math.cos(a) * 7, y * 0.015, math.sin(a) * 7)) + off) * 0.45   # lodräta rännor
            r = r0 * step * (1 + rough * (nv + nv2))
            ring.append(bm.verts.new(G(cx + math.cos(a) * r, y, cz + math.sin(a) * r)))
        verts.append(ring)
    for i in range(rings):
        for j in range(seg):
            j2 = (j + 1) % seg
            bm.faces.new((verts[i][j], verts[i][j2], verts[i + 1][j2], verts[i + 1][j]))
    top = bm.faces.new(verts[-1]); bm.faces.new(list(reversed(verts[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    for p in me.polygons: p.use_smooth = False
    return ob


def grass_cap(name, r, y, center, mat, seed):
    cx, cz = center
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=8, radius=1, location=G(cx, y, cz))
    ob = bpy.context.object; ob.name = name
    ob.scale = (r, r, r * 0.22)
    me = ob.data
    off = Vector((seed, seed * 2, seed * 3))
    for v in me.vertices:
        v.co.z = max(v.co.z, -0.15)
        v.co += v.co.normalized() * noise.noise(v.co * 2 + off) * 0.18
    me.materials.append(mat)
    return ob


def pine(pos, h, mat_trunk, mat_leaf):
    x, y, z = pos
    cyl('trunk', h * 0.035, h * 0.3, (x, y + h * 0.15, z), mat_trunk, 6, axis='y', bevel=0)
    for k in range(4):
        t = k / 4
        bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=h * 0.22 * (1 - t * 0.6), radius2=0, depth=h * 0.38, location=G(x, y + h * (0.3 + t * 0.2) + h * 0.12, z))
        c = bpy.context.object; c.data.materials.append(mat_leaf); c.rotation_euler[2] = k * 0.7


# ---------------------------------------------------------------- CC0-texturer (ambientCG) och HDRI (Poly Haven)
# Valfritt: FZ_TEX = mapp med uppackade ambientCG-material (2K-JPG), FZ_HDRI = .hdr-fil.
# Utan dem används bara de procedurella materialen och den genererade himlen.
import os, glob
TEX = os.environ.get('FZ_TEX')


def _img(nt, path, color=True):
    im = bpy.data.images.load(path, check_existing=True)
    if not color: im.colorspace_settings.name = 'Non-Color'
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.projection = 'BOX'; t.projection_blend = 0.3
    return t


def pbr_inject(m, asset, size=4.0, col_k=0.6, nrm_k=1.0, blend='SOFT_LIGHT'):
    """Lägger en riktig textur ovanpå ett procedurellt material: färgdetalj (blandläge) och normalkarta.
    Box-projektion i objektets koordinater, size = texturens storlek i meter."""
    if not TEX: return m
    d = os.path.join(TEX, asset)
    f = lambda k: (glob.glob(os.path.join(d, f'*_{k}.jpg')) or [None])[0]
    if not f('Color'): print('saknar textur', asset); return m
    nt = m.node_tree; n = nt.nodes; L = nt.links.new
    b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3
    L(tc.outputs['Object'], mp.inputs['Vector'])
    ct = _img(nt, f('Color')); L(mp.outputs['Vector'], ct.inputs['Vector'])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = blend; mx.inputs['Factor'].default_value = col_k
    bc = b.inputs['Base Color']
    if bc.is_linked:
        L(bc.links[0].from_socket, mx.inputs['A'])
    else:
        mx.inputs['A'].default_value = bc.default_value[:]
    L(ct.outputs['Color'], mx.inputs['B']); L(mx.outputs['Result'], bc)
    if f('NormalGL') and nrm_k > 0:
        nt_ = _img(nt, f('NormalGL'), False); L(mp.outputs['Vector'], nt_.inputs['Vector'])
        nm = n.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nrm_k; L(nt_.outputs['Color'], nm.inputs['Color'])
        nin = b.inputs['Normal']
        if nin.is_linked and nin.links[0].from_node.type == 'BUMP':
            L(nm.outputs['Normal'], nin.links[0].from_node.inputs['Normal'])
        else:
            L(nm.outputs['Normal'], nin)
    return m


WET = float(os.environ.get('FZ_WET', '0'))


def wet_up(m, k=1.0, puddles=0.0):
    """Väta: mörkare färg, blankare yta, och (valfritt) vattenpölar som är spegelblanka och släta.
    Motsvarar spelets `wet` 0..1 – vägen ska fungera i alla väderlägen."""
    if k <= 0: return m
    nt = m.node_tree; n = nt.nodes; L = nt.links.new; b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord')
    pm = None
    if puddles > 0:
        pn = n.new('ShaderNodeTexNoise'); pn.inputs['Scale'].default_value = 0.12; pn.inputs['Detail'].default_value = 4
        L(tc.outputs['Object'], pn.inputs['Vector'])
        pr = n.new('ShaderNodeMapRange'); pr.inputs['From Min'].default_value = 0.62 - 0.1 * puddles; pr.inputs['From Max'].default_value = 0.66 - 0.1 * puddles
        L(pn.outputs['Fac'], pr.inputs['Value']); pm = pr.outputs['Result']
    # färg: mörkare där det är vått
    bc = b.inputs['Base Color']
    dk = n.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'; dk.inputs['Factor'].default_value = 0.55 * k
    dk.inputs['B'].default_value = (0.45, 0.45, 0.47, 1)
    if bc.is_linked: L(bc.links[0].from_socket, dk.inputs['A'])
    else: dk.inputs['A'].default_value = bc.default_value[:]
    L(dk.outputs['Result'], bc)
    # råhet: lägre överallt, nästan noll i pölar
    rin = b.inputs['Roughness']
    mul = n.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1 - 0.7 * k
    if rin.is_linked: L(rin.links[0].from_socket, mul.inputs[0])
    else: mul.inputs[0].default_value = rin.default_value
    out = mul.outputs[0]
    if pm is not None:
        mx = n.new('ShaderNodeMix'); mx.data_type = 'FLOAT'; mx.inputs['B'].default_value = 0.02
        L(pm, mx.inputs['Factor']); L(out, mx.inputs['A']); out = mx.outputs['Result']
        # pölar är släta: tona ned bump/normalkarta
        nin = b.inputs['Normal']
        if nin.is_linked:
            geo = n.new('ShaderNodeNewGeometry')
            nm = n.new('ShaderNodeMix'); nm.data_type = 'VECTOR'
            L(pm, nm.inputs['Factor']); L(nin.links[0].from_socket, nm.inputs['A']); L(geo.outputs['Normal'], nm.inputs['B'])
            L(nm.outputs['Result'], nin)
    L(out, rin)
    return m


def ground_y(ob, x, z):
    """Högsta träffpunkt på objektet rakt under (x, z), i spelets y."""
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    hit, loc, nor, idx, hob, _m = bpy.context.scene.ray_cast(dg, Vector(G(x, 200, z)), Vector((0, 0, -1)))
    while hit and hob.name != ob.name:
        hit, loc, nor, idx, hob, _m = bpy.context.scene.ray_cast(dg, loc + Vector((0, 0, -0.05)), Vector((0, 0, -1)))
    return loc.z if hit else ob['top']


def mast(x, y0, z, h, dark, neon, tip, w=1.6):
    """Fackverksmast: fyra hörnben som smalnar av, tvärslåar, neonringar och blinkande topp."""
    n = int(h / 3)
    for i in range(n):
        ya, yb = y0 + i * h / n, y0 + (i + 1) * h / n
        wa, wb = w * (1 - 0.6 * i / n), w * (1 - 0.6 * (i + 1) / n)
        for (sx, sz) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            hexa('mast_leg', [(x + sx * wa / 2 - 0.06, ya, z + sz * wa / 2 - 0.06), (x + sx * wa / 2 + 0.06, ya, z + sz * wa / 2 - 0.06),
                              (x + sx * wa / 2 + 0.06, ya, z + sz * wa / 2 + 0.06), (x + sx * wa / 2 - 0.06, ya, z + sz * wa / 2 + 0.06),
                              (x + sx * wb / 2 - 0.06, yb, z + sz * wb / 2 - 0.06), (x + sx * wb / 2 + 0.06, yb, z + sz * wb / 2 - 0.06),
                              (x + sx * wb / 2 + 0.06, yb, z + sz * wb / 2 + 0.06), (x + sx * wb / 2 - 0.06, yb, z + sz * wb / 2 + 0.06)], dark, 0.0)
        box('mast_bar', (wb, 0.08, 0.08), (x, yb, z - wb / 2), dark, 0.0)
        box('mast_bar', (wb, 0.08, 0.08), (x, yb, z + wb / 2), dark, 0.0)
        box('mast_bar', (0.08, 0.08, wb), (x - wb / 2, yb, z), dark, 0.0)
        box('mast_bar', (0.08, 0.08, wb), (x + wb / 2, yb, z), dark, 0.0)
        if i % 3 == 2:
            box('mast_neon', (wb + 0.2, 0.12, wb + 0.2), (x, yb + 0.15, z), neon, 0.0)
    cyl('mast_spike', 0.06, 4.0, (x, y0 + h + 2.0, z), dark, 6, axis='y', bevel=0.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.3, segments=12, ring_count=8, location=G(x, y0 + h + 4.1, z))
    bpy.context.object.data.materials.append(tip)
    return (x, y0 + h * 0.85, z)


def tech_background(stacks, dark, mag, cyan, amber, panel):
    """Futuristiska strukturer i omgivningen: sändarmast och reläbyggnad på klipporna,
    kraftmaster med glödande kablar mellan öarna och en svävande station över havet."""
    s1, s2, s3, s4 = stacks
    # sändarmast på den stora ön bakom (−75, 40), lite vid sidan av toppen
    x, z = s3['cx'] + 6, s3['cz'] - 4
    gy = ground_y(s3, x, z)
    box('relay_base', (5, 2.2, 5), (x, gy + 0.6, z), dark, 0.1)
    box('relay_neon', (5.1, 0.15, 5.1), (x, gy + 1.5, z), cyan, 0.0)
    a3 = mast(x, gy + 1.7, z, 34, dark, mag, mag)
    for sd in (-1, 1):
        box('dish_arm', (0.15, 0.15, 2.0), (x + sd * 1.0, gy + 26, z + 1.0), dark, 0.0)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1.2, segments=16, ring_count=8, location=G(x + sd * 1.0, gy + 26, z + 2.2))
        d = bpy.context.object; d.scale = (1, 0.3, 1); d.data.materials.append(panel)
    # kraftmaster på två öar, kablar med glöd spänns över vattnet
    ends = []
    for st, (ox, oz) in ((s1, (-6, 4)), (s3, (-2, -14))):
        x, z = st['cx'] + ox, st['cz'] + oz
        gy = ground_y(st, x, z)
        ends.append(mast(x, gy - 0.5, z, 18, dark, cyan, amber, w=1.4))
    p, q = Vector(ends[0]), Vector(ends[1])
    for off in (-0.6, 0.6):
        pts = []
        for i in range(9):
            t = i / 8
            v = p.lerp(q, t); pts.append((v.x + off, v.y - 22 * 4 * t * (1 - t), v.z))
        B.hose('cable', pts, 0.07, cyan)
    # svävande station långt ut över havet
    sx, sy, sz = -70, 74, -340
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=22, depth=3.5, location=G(sx, sy, sz))
    disc = bpy.context.object; disc.data.materials.append(dark)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=20, radius2=4, depth=10, location=G(sx, sy - 6.7, sz))
    bpy.context.object.rotation_euler = (math.radians(180), 0, 0); bpy.context.object.data.materials.append(dark)
    bpy.ops.mesh.primitive_torus_add(major_radius=22.2, minor_radius=0.35, major_segments=96, minor_segments=8, location=G(sx, sy + 0.2, sz))
    bpy.context.object.data.materials.append(cyan)
    bpy.ops.mesh.primitive_torus_add(major_radius=14, minor_radius=0.3, major_segments=64, minor_segments=8, location=G(sx, sy - 5, sz))
    bpy.context.object.data.materials.append(mag)
    for k in range(3):
        box('station_tower', (4 - k, 7 + k * 5, 4 - k), (sx - 6 + k * 6, sy + 1.75 + (7 + k * 5) / 2, sz + 3 - k * 3), dark, 0.1)
        box('station_win', (4.05 - k, 0.25, 4.05 - k), (sx - 6 + k * 6, sy + 4 + k * 4, sz + 3 - k * 3), amber, 0.0)
    cyl('station_beam', 0.6, 40, (sx, sy - 31, sz), simple('lift_beam', (0.2, 0.9, 1.0), 0.0, 0.2, (0.2, 0.9, 1.0), 4, transmission=0.9), 16, axis='y', bevel=0.0)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.BOLT = None
    asph = asphalt()
    yellow = paint_line('line_yellow', (0.95, 0.72, 0.05))
    white = paint_line('line_white', (0.85, 0.85, 0.82))
    conc = concrete('concrete')
    conc_dark = concrete('concrete_dark', (0.36, 0.35, 0.33))
    steel = worn_paint('steel', (0.5, 0.52, 0.54), (0.3, 0.25, 0.2), 0.5, 0.9, scratch=0.6)
    orange = worn_paint('rail_orange', (0.95, 0.28, 0.04), (0.3, 0.3, 0.3), 0.4, 0.7, scratch=0.5)
    glass = simple('rail_glass', (0.35, 0.9, 0.95), 0.0, 0.05, transmission=0.85)
    glow = simple('glow_cyan', (0.2, 0.95, 1.0), 0.0, 0.3, (0.2, 0.95, 1.0), 6)
    lamp = simple('lamp', (1.0, 0.9, 0.7), 0.0, 0.3, (1.0, 0.85, 0.6), 20)
    hazard = hazard_m('hazard', (0.95, 0.65, 0.0), (0.03, 0.03, 0.035))
    # neon: grundtonen i FLUX ZERO, även i dagsljus
    mag = simple('neon_mag', (1.0, 0.1, 0.6), 0.0, 0.3, (1.0, 0.08, 0.55), 9)
    cyan = simple('neon_cyan', (0.2, 0.95, 1.0), 0.0, 0.3, (0.15, 0.9, 1.0), 9)
    amber = simple('neon_amber', (1.0, 0.55, 0.05), 0.0, 0.3, (1.0, 0.45, 0.04), 8)
    dark = worn_paint('dark_metal', (0.05, 0.055, 0.065), (0.3, 0.3, 0.32), 0.32, 0.5, scratch=0.5)
    holo = simple('holo', (0.1, 0.5, 0.8), 0.0, 0.05, (0.1, 0.75, 1.0), 3.0, transmission=0.9)
    panel = simple('tech_panel', (0.08, 0.09, 0.1), 0.6, 0.35)
    pbr_inject(asph, 'Asphalt031', 3.0, 0.55, 0.8)
    pbr_inject(conc, 'Concrete034', 4.0, 0.5, 0.7)
    pbr_inject(conc_dark, 'Concrete034', 4.0, 0.5, 0.7)
    pbr_inject(dark, 'Metal046B', 2.0, 0.35, 0.6)
    if WET > 0:
        wet_up(asph, WET, puddles=WET)
        for mm in (conc, conc_dark, dark, steel, orange, white, yellow):
            wet_up(mm, WET * 0.7)
    import rock_v2
    rock = rock_v2.rock_mat2(); grass = grass_mat()
    pbr_inject(rock, 'Rock063', 9.0, 0.55, 1.2, 'OVERLAY')
    trunk = simple('trunk', (0.2, 0.12, 0.07), 0.0, 0.9)
    leaves = [simple('leaf%d' % i, c, 0.0, 0.85) for i, c in enumerate(((0.04, 0.14, 0.05), (0.07, 0.2, 0.05), (0.12, 0.24, 0.06)))]
    foam = foam_mat()
    rust = worn_paint('rust', (0.28, 0.12, 0.05), (0.15, 0.08, 0.04), 0.8, 1.0)

    Z0, Z1 = 60.0, -110.0  # vägens utsträckning (framåt = −z)
    L = Z0 - Z1
    # --- brodäck i sektioner med dilatationsfogar
    seg = 15.0
    z = Z0
    while z > Z1:
        z2 = max(Z1, z - seg)
        zc = (z + z2) / 2; ln = z - z2 - 0.12
        box('deck_top', (W, 0.3, ln), (0, -0.15, zc), asph, 0.02)
        box('deck', (W - 0.4, DECK - 0.3, ln), (0, -0.3 - (DECK - 0.3) / 2, zc), conc, 0.06)
        box('joint', (W, 0.06, 0.1), (0, -0.02, z2), steel, 0.01)
        z = z2
    # undersida: två lådbalkar
    for s in (-1, 1):
        box('girder', (3.2, 2.4, L), (s * 6.5, -DECK - 1.2, (Z0 + Z1) / 2), conc_dark, 0.08)
        box('girder_neon', (0.1, 0.1, L), (s * 6.5 + s * 1.62, -DECK - 2.3, (Z0 + Z1) / 2), cyan, 0.0)
    for s in (-1, 1):
        box('deck_neon', (0.12, 0.12, L), (s * (W / 2 - 0.25), -DECK + 0.05, (Z0 + Z1) / 2), mag, 0.0)
    zb = Z0 - 3.75
    while zb > Z1:
        box('crossbeam', (10, 1.4, 0.6), (0, -DECK - 0.7, zb), conc_dark, 0.04)
        zb -= 7.5
    # --- vägmålning
    z = Z0 - 2
    while z > Z1 + 4:
        box('dash', (0.35, 0.012, 4.0), (0, 0.006, z - 2), yellow, 0.0)
        for lx in (-6.5, 6.5):
            box('dash_w', (0.25, 0.012, 3.0), (lx, 0.006, z - 2), white, 0.0)
        z -= 10
    for s in (-1, 1):
        box('edge_line', (0.4, 0.012, L), (s * (W / 2 - 1.6), 0.006, (Z0 + Z1) / 2), white, 0.0)
        box('edge_neon', (0.12, 0.02, L), (s * (W / 2 - 1.1), 0.01, (Z0 + Z1) / 2), cyan, 0.0)
    # boostplattor: mörk platta med glödande pilar (framåt = −z)
    for (bx, bz) in ((-6.5, 20.0), (6.5, -55.0)):
        box('boost_plate', (5.0, 0.04, 9.0), (bx, 0.02, bz), dark, 0.01)
        for s in (-1, 1):
            box('boost_rim', (0.12, 0.05, 9.0), (bx + s * 2.45, 0.03, bz), mag, 0.0)
        for q in range(3):
            cz = bz + 2.6 - q * 2.6
            for s in (-1, 1):
                # arm från ytterkant (bakåt) till spetsen (framåt), 0.5 bred i z
                p0 = (bx + s * 1.9, cz + 1.0); p1 = (bx, cz - 0.6)
                qd = [(p0[0], p0[1]), (p1[0], p1[1]), (p1[0], p1[1] + 0.55), (p0[0], p0[1] + 0.55)]
                hexa('boost_chev', [(x, 0.03, z) for x, z in qd] + [(x, 0.06, z) for x, z in qd], mag, 0.0)
    # --- räcken: betongkant med varningsrand, stolpar, glas, orange överliggare, glödlist
    for s in (-1, 1):
        ex = s * (W / 2 - 0.4)
        box('curb', (0.8, 0.9, L), (ex, 0.45, (Z0 + Z1) / 2), conc, 0.06)
        box('curb_hazard', (0.02, 0.45, L), (ex - s * 0.41, 0.45, (Z0 + Z1) / 2), hazard, 0.0)
        box('rail_top', (0.35, 0.22, L), (ex, 2.55, (Z0 + Z1) / 2), orange, 0.05)
        box('rail_glow', (0.06, 0.06, L), (ex - s * 0.2, 2.45, (Z0 + Z1) / 2), glow, 0.01)
        z = Z0 - 1
        while z > Z1:
            box('post', (0.18, 1.6, 0.18), (ex, 1.7, z), steel, 0.02)
            z -= 4
        z = Z0 - 1
        while z > Z1 + 4:
            box('glass', (0.05, 1.45, 3.75), (ex, 1.72, z - 2), glass, 0.01)
            z -= 4
    # --- belysningsstolpar (växelvis), dagvattenbrunnar
    k = 0; z = Z0 - 8
    while z > Z1 + 6:
        s = 1 if k % 2 == 0 else -1
        px = s * (W / 2 - 0.4)
        # ljuspylon: smal sexkantig mast, glödringar, böjd arm med lång ljuslist
        cyl('pylon', 0.22, 10.5, (px, 0.9 + 5.25, z), dark, 6, axis='y', bevel=0.02)
        box('pylon_base', (0.8, 0.6, 0.8), (px, 1.2, z), dark, 0.05)
        for yy in (3.0, 3.35, 7.5):
            cyl('pylon_ring', 0.3, 0.12, (px, yy, z), mag if yy < 7 else cyan, 6, axis='y', bevel=0.0)
        box('pylon_strip', (0.05, 8.5, 0.08), (px - s * 0.2, 6.0, z), cyan, 0.0)
        box('pylon_arm', (4.2, 0.3, 0.3), (px - s * 2.0, 11.2, z), dark, 0.04)
        box('pylon_arm2', (0.25, 1.2, 0.25), (px - s * 0.15, 10.7, z), dark, 0.03)
        box('pylon_light', (3.8, 0.04, 0.14), (px - s * 2.1, 11.03, z), cyan, 0.0)
        box('pylon_tip', (0.2, 0.2, 0.2), (px - s * 4.1, 11.2, z), mag, 0.0)
        k += 1; z -= 30
    z = Z0 - 5
    while z > Z1 + 2:
        for s in (-1, 1):
            box('drain', (0.5, 0.03, 1.0), (s * (W / 2 - 1.05), 0.012, z), simple('grate', (0.02, 0.02, 0.022), 0.7, 0.5), 0.0)
            for q in range(5):
                box('drain_bar', (0.42, 0.035, 0.04), (s * (W / 2 - 1.05), 0.02, z - 0.4 + q * 0.2), steel, 0.0)
        z -= 12
    # neonportal över vägen: mörk ram med neonkanter och en svävande hologramskylt
    gz = -15.0
    for sd in (-1, 1):
        lx = sd * (W / 2 + 0.9)
        box('arch_leg', (1.0, 11.0, 1.2), (lx, 5.5 + 0.9, gz), dark, 0.08)
        box('arch_leg_neon', (0.08, 10.0, 0.08), (lx - sd * 0.52, 6.2, gz + 0.62), mag, 0.0)
        box('arch_leg_neon', (0.08, 10.0, 0.08), (lx - sd * 0.52, 6.2, gz - 0.62), mag, 0.0)
        box('arch_foot', (1.8, 0.8, 2.0), (lx, 1.3, gz), dark, 0.08)
    box('arch_top', (W + 3.0, 1.0, 1.2), (0, 12.4, gz), dark, 0.08)
    box('arch_top_neon', (W + 0.8, 0.08, 0.08), (0, 11.88, gz + 0.62), cyan, 0.0)
    box('arch_top_neon', (W + 0.8, 0.08, 0.08), (0, 11.88, gz - 0.62), cyan, 0.0)
    for q in range(9):
        box('arch_light', (1.2, 0.05, 0.5), (-W / 2 + 2 + q * (W - 4) / 8, 11.88, gz), cyan, 0.0)
    # hologram: tunn glasplatta med glödram, pilar och text, hänger i två strålar
    hz = gz + 0.1
    box('holo_panel', (10.0, 2.6, 0.04), (0, 8.6, hz), holo, 0.0)
    for (w_, h_, x_, y_) in ((10.2, 0.08, 0, 9.94), (10.2, 0.08, 0, 7.26), (0.08, 2.7, -5.06, 8.6), (0.08, 2.7, 5.06, 8.6)):
        box('holo_frame', (w_, h_, 0.06), (x_, y_, hz), cyan, 0.0)
    for sd in (-1, 1):
        box('holo_beam', (0.04, 1.9, 0.04), (sd * 4.0, 10.9, hz), cyan, 0.0)
    for q in range(3):
        ax = -4.4 + q * 1.3; zz = hz + 0.04
        hexa('chevron', [(ax, 7.8, zz), (ax + 0.3, 7.8, zz), (ax + 0.9, 8.6, zz), (ax + 0.6, 8.6, zz),
                         (ax, 7.8, zz + 0.01), (ax + 0.3, 7.8, zz + 0.01), (ax + 0.9, 8.6, zz + 0.01), (ax + 0.6, 8.6, zz + 0.01)], amber, 0.0)
        hexa('chevron', [(ax + 0.6, 8.6, zz), (ax + 0.9, 8.6, zz), (ax + 0.3, 9.4, zz), (ax, 9.4, zz),
                         (ax + 0.6, 8.6, zz + 0.01), (ax + 0.9, 8.6, zz + 0.01), (ax + 0.3, 9.4, zz + 0.01), (ax, 9.4, zz + 0.01)], amber, 0.0)
    B.text('SECTOR 7', (1.6, 8.95, hz + 0.05), (math.radians(90), 0, 0), 0.85, cyan)
    B.text('TUNNEL  300 M', (1.6, 8.0, hz + 0.05), (math.radians(90), 0, 0), 0.5, mag)
    # --- pelare: avsmalnande betong med topplatta och lager
    for zp in (30.0, -40.0):
        h = -DECK - 2.4 - SEA
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=3.2, depth=h, location=G(0, SEA + h / 2, zp))
        col = bpy.context.object; col.data.materials.append(conc)
        col.scale = (1.0, 0.6, 1.0)
        for v in col.data.vertices:
            if v.co.z > 0: v.co.x *= 0.78; v.co.y *= 0.78
        finish(col, 0.1, 2, 35)
        box('cap', (17, 1.6, 4.2), (0, -DECK - 2.4 - 0.8, zp), conc, 0.1)
        for s in (-1, 1):
            box('bearing', (1.2, 0.5, 1.2), (s * 6.5, -DECK - 2.4 + 0.25 - 0.02, zp), steel, 0.03)
        box('water_stain', (6.6, 2.0, 4.0), (0, SEA + 1.0, zp), conc_dark, 0.15)
        foam_ring('foam', (0, zp), 2.6, 8.0, SEA + 0.05, foam, seg=48, rings=4)
        # gjutskarvar, dräneringsrör, bultplattor
        for k in range(1, int(h / 4)):
            yk = SEA + k * 4.0; tt = (yk - SEA) / h; rx = 3.2 * (1 - 0.22 * tt) * 0.93
            box('form_joint', (rx * 2 + 0.05, 0.08, 3.2 * 0.6 * (1 - 0.22 * tt) * 2 * 0.93 + 0.05), (0, yk, zp), conc_dark, 0.0)
        cyl('drain_pipe', 0.18, h - 2, (2.1, SEA + h / 2 + 1, zp + 1.4), rust, 10, axis='y', bevel=0.01)
        for s in (-1, 1):
            box('cap_plate', (1.6, 0.9, 0.06), (s * 4.5, -DECK - 2.4 - 0.8, zp + 2.13), steel, 0.01)
            box('bearing_glow', (1.25, 0.08, 1.25), (s * 6.5, -DECK - 2.4 + 0.05, zp), mag, 0.0)
        box('cap_neon', (17.1, 0.1, 0.1), (0, -DECK - 2.4 - 1.55, zp + 2.12), cyan, 0.0)
        for yk in (SEA + 9.0, SEA + 9.6):
            tt = (yk - SEA) / h
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=3.2 * (1 - 0.22 * tt) + 0.06, depth=0.18, location=G(0, yk, zp))
            rg = bpy.context.object; rg.scale = (1.0, 0.6, 1.0); rg.data.materials.append(cyan if yk < SEA + 9.3 else mag)
        yk = SEA + 16.0; tt = (yk - SEA) / h; fz = 3.2 * 0.6 * (1 - 0.22 * tt)
        box('pillar_panel', (2.2, 3.2, 0.15), (-0.6, yk, zp + fz + 0.02), panel, 0.03)
        for q in range(4):
            box('panel_led', (0.25, 0.08, 0.04), (-1.3 + q * 0.4, yk + 1.2, zp + fz + 0.11), cyan if q % 2 else amber, 0.0)
        box('panel_slot', (1.6, 0.06, 0.04), (-0.6, yk - 0.4, zp + fz + 0.11), mag, 0.0)
    # --- hav
    bpy.ops.mesh.primitive_plane_add(size=1200, location=G(0, SEA, -200))
    bpy.context.object.data.materials.append(sea_mat())
    # --- klippöar med skikt, gräslock och tallar
    stacks = []
    for (cx, cz, br, tr, top, seed) in ((-42, -30, 16, 11, 24, 1), (55, 10, 12, 8, 12, 2), (-75, 40, 22, 15, 34, 3), (80, -90, 20, 13, 30, 4)):
        st = rock_v2.sea_stack('stack', br, tr, SEA - 3, SEA + top + 26, (cx, cz), rock, seed)
        rock_v2.plant_top(st, int(tr * 0.6), trunk, leaves, seed * 11, tr)
        foam_ring('foam', (cx, cz), br * 0.75, br * 1.55, SEA + 0.05, foam)
        stacks.append(st)
    tech_background(stacks, dark, mag, cyan, amber, panel)
    # --- klippvägg med tunnelmynning vid vägens slut
    wall_z = Z1 + 2
    cliff = rock_v2.sea_stack('cliff', 66, 52, SEA - 3, 34, (0, wall_z - 62), rock, 7, layer=6.5, ratio=0.12, rings=110, seg=220)
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(0, -13.5, wall_z + 20)); ct = bpy.context.object
    ct.scale = (W + 6.2, 40, 53)   # Blender: bredd, längd (spelets z), höjd (spelets y)
    ct.hide_render = True; ct.display_type = 'WIRE'
    bo = cliff.modifiers.new('tunnel', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.solver = 'FLOAT'; bo.object = ct
    # tunnelrör genom berget
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(0, 4.5, wall_z - 40)); ct2 = bpy.context.object
    ct2.scale = (W + 2.2, 82, 13.5); ct2.hide_render = True; ct2.display_type = 'WIRE'
    bo2 = cliff.modifiers.new('tube', 'BOOLEAN'); bo2.operation = 'DIFFERENCE'; bo2.solver = 'FLOAT'; bo2.object = ct2
    foam_ring('foam', (0, wall_z - 62), 52, 82, SEA + 0.05, foam, seg=160)
    TD = 80.0
    # portal: två ben och en överliggare (ram, inte massiv)
    for s_ in (-1, 1):
        box('portal_leg', (3.0, 14, 4), (s_ * (W / 2 + 1.5), 6, wall_z - 2), conc, 0.15)
    box('portal_top', (W + 6, 3.0, 4), (0, 11.5, wall_z - 2), conc, 0.15)
    # insidan: väggar, tak, väg, lampor, mörk ände
    tz = wall_z - 4 - TD / 2
    for s_ in (-1, 1):
        box('tunnel_wall', (0.8, 11, TD), (s_ * (W / 2 + 0.4), 5.0, tz), conc, 0.05)
        box('tunnel_wall_band', (0.05, 1.2, TD), (s_ * (W / 2 - 0.03), 1.4, tz), orange, 0.0)
        box('tunnel_band_c', (0.06, 0.15, TD), (s_ * (W / 2 - 0.04), 2.3, tz), cyan, 0.0)
        box('tunnel_band_top', (0.3, 0.12, TD), (s_ * (W / 2 - 0.6), 10.45, tz), cyan, 0.0)
        z = wall_z - 6
        while z > wall_z - 4 - TD + 2:
            box('tunnel_rib', (0.06, 8.0, 0.25), (s_ * (W / 2 - 0.04), 6.4, z), mag, 0.0)
            z -= 8
    box('tunnel_ceiling', (W + 1.6, 0.8, TD), (0, 10.9, tz), conc_dark, 0.05)
    box('tunnel_road', (W, 0.3, TD), (0, -0.15, tz), asph, 0.0)
    z = wall_z - 6
    while z > wall_z - 4 - TD + 2:
        box('dash_t', (0.35, 0.012, 4.0), (0, 0.006, z - 2), yellow, 0.0)
        z -= 10
    box('tunnel_end', (W + 2, 12, 0.2), (0, 5, wall_z - 79.0), simple('tunnel_dark', (0.0, 0.0, 0.0), 0.0, 1.0), 0.0)
    box('portal_beam', (W + 6, 1.2, 0.6), (0, 11.5, wall_z + 0.3), orange, 0.08)
    box('portal_hazard', (W + 5, 0.9, 0.02), (0, 11.5, wall_z + 0.61), hazard, 0.0)
    # neonram runt mynningen
    for s_ in (-1, 1):
        box('portal_neon', (0.15, 10.6, 0.15), (s_ * (W / 2 + 0.05), 5.3, wall_z + 0.05), mag, 0.0)
        box('portal_neon2', (0.1, 13.0, 0.1), (s_ * (W / 2 + 3.05), 6.5, wall_z + 0.05), cyan, 0.0)
    box('portal_neon', (W + 0.3, 0.15, 0.15), (0, 10.55, wall_z + 0.05), mag, 0.0)
    box('portal_neon2', (W + 6, 0.1, 0.1), (0, 12.15, wall_z + 0.65), cyan, 0.0)
    for k in range(12):
        box('tunnel_lamp', (1.0, 0.15, 0.4), (-W / 2 + 1.2 + k * (W - 2.4) / 11, 10.2, wall_z + 0.2), cyan, 0.02)
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


def daylight(prefix, samples=64, res=(1600, 900), views=None):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    try:
        sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = -0.6
    except Exception:
        pass
    w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
    nt = w.node_tree; bg = nt.nodes['Background']
    hdri = os.environ.get('FZ_HDRI')
    if hdri:
        env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(hdri)
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Rotation'].default_value = (0, 0, math.radians(float(os.environ.get('FZ_HDRI_ROT', '0'))))
        nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
        nt.links.new(env.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = float(os.environ.get('FZ_HDRI_K', '1.0'))
        sc.view_settings.exposure = float(os.environ.get('FZ_EXP', '-0.6'))
    else:
      try:
          sky = nt.nodes.new('ShaderNodeTexSky')
          for t in ('NISHITA', 'MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'PREETHAM'):
              try:
                  sky.sky_type = t; break
              except Exception:
                  continue
          sky.sun_elevation = math.radians(28); sky.sun_rotation = math.radians(200)
          try: sky.sun_disc = False
          except Exception: pass
          nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.2
      except Exception as e:
          print('sky fallback', e); bg.inputs['Color'].default_value = (0.45, 0.65, 0.95, 1)
    if not hdri:
      sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(1.5); sun.color = (1.0, 0.95, 0.86)
      so = link(bpy.data.objects.new('sun', sun)); so.rotation_euler = (math.radians(60), 0, math.radians(200))
    cam = bpy.data.cameras.new('c'); cam.clip_end = 3000
    co = link(bpy.data.objects.new('c', cam)); sc.camera = co
    for k, (loc, tgt, lens) in views.items():
        co.location = G(*loc); co.data.lens = lens
        co.rotation_euler = (Vector(G(*tgt)) - Vector(G(*loc))).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{prefix}_{k}.png'
        bpy.ops.render.render(write_still=True)
        print('rendered', k, flush=True)


def place_ships():
    """FZ_SHIPS = fil.blend:x:z:gir, ... Skeppen (sparade från build_mammoth/build_lans2) ställs på vägen."""
    spec = os.environ.get('FZ_SHIPS')
    if not spec: return
    for item in spec.split(','):
        f, x, z, yaw = item.split(':')
        with bpy.data.libraries.load(f) as (src, dst):
            dst.objects = list(src.objects)
        root = link(bpy.data.objects.new('ship_root', None))
        for ob in dst.objects:
            if ob is None: continue
            bpy.context.scene.collection.objects.link(ob)
            if ob.parent is None: ob.parent = root
        root.location = G(float(x), 1.1, float(z))
        root.rotation_euler = (0, math.radians(-3), math.radians(float(yaw)))


VIEWS = {
    'chase': ((3, 6, 58), (0, 2, 0), 28),                 # spelarens vy bakom skeppet
    'overview': ((70, 45, 90), (0, -8, -20), 30),         # snett ovanifrån
    'pillar': ((-26, -14, 10), (0, -16, -10), 28),        # under bron, pelare och havet
    'rail': ((-9, 3.2, -60), (-12.6, 1.2, -75), 35),      # räcket på nära håll
    'portal': ((6, 5, -60), (0, 6, -108), 35),           # tunnelmynningen
    'arch': ((-7, 3.5, 8), (1, 8.5, -15), 30),           # neonportalen och hologramskylten
    'ships': ((-1.5, 4.6, 40), (0.5, 1.4, 12), 34),        # skeppen bakifrån på bron
    'ships_front': ((7, 2.4, -5), (-0.5, 1.5, 12), 34),     # skeppen snett framifrån
}

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    place_ships()
    if len(argv) > 1 and argv[1] == 'quick':
        daylight(argv[0], 16, (800, 450), {k: VIEWS[k] for k in (argv[2:] or ['chase', 'overview'])})
    else:
        daylight(argv[0], 64, views=VIEWS)
