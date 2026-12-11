"""Klippa v2: skiktad sjöstapel med skarpa brottytor.
Profil med vågurholkning och sågtandade skikt (avsatser) → hög upplösning → Voronoi-förskjutning (kantiga brott)
+ moln-förskjutning (stor form) → decimering till spelbar nivå med platta facetter.
Fristående test, används inte av spelet."""
import sys, math, random
import bpy, bmesh
from mathutils import Vector, noise
from build_lans2 import G, link
import build_coast_kit as K


def sea_stack(name, base_r, top_r, y0, y1, center, mat, seed, layer=5.5, ratio=0.18, rings=90, seg=120):
    cx, cz = center
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    bm = bmesh.new(); vs = []
    for i in range(rings + 1):
        t = i / rings
        y = y0 + (y1 - y0) * t
        r0 = base_r + (top_r - base_r) * t ** 1.4
        r0 *= 1.0 - 0.2 * math.exp(-((y - y0) - 4.0) ** 2 / 10.0)        # vågurholkning
        ring = []
        for j in range(seg):
            a = j / seg * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # skiktgränserna lutar och böljar lite
            yy = y + noise.noise(Vector((ca * 0.8, 0.3, sa * 0.8)) + off) * 3.0
            li = math.floor(yy / layer); fr = (yy / layer) % 1.0
            amp = max(0.0, noise.noise(Vector((li * 0.61, seed * 0.3, 0.2)))) * 0.16   # vissa skikt sticker ut, andra inte
            ledge = 1.0 + amp * (1.0 - fr) ** 2                                       # sågtand: bred fot, smal topp per skikt
            shape = 1.0 + 0.55 * noise.noise(Vector((ca * 2.0, y * 0.012, sa * 2.0)) + off)
            flute = 1.0 + 0.1 * noise.noise(Vector((ca * 6, y * 0.01, sa * 6)) + off)   # lodräta rännor
            r = r0 * ledge * shape * flute
            lean = noise.noise(Vector((0.1, y * 0.015, seed))) * base_r * 0.25
            ring.append(bm.verts.new(G(cx + ca * r + lean, y, cz + sa * r)))
        vs.append(ring)
    for i in range(rings):
        for j in range(seg):
            j2 = (j + 1) % seg
            bm.faces.new((vs[i][j], vs[i][j2], vs[i + 1][j2], vs[i + 1][j]))
    bm.faces.new(vs[-1]); bm.faces.new(list(reversed(vs[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob['top'] = y1; ob['cx'] = cx; ob['cz'] = cz
    # kantiga brott
    vt = bpy.data.textures.new(name + '_vor', 'VORONOI'); vt.distance_metric = 'DISTANCE'; vt.noise_scale = 7.0; vt.noise_intensity = 1.0
    vt.weight_1 = 1.0; vt.weight_2 = -0.6
    d1 = ob.modifiers.new('vor', 'DISPLACE'); d1.texture = vt; d1.strength = 3.2; d1.mid_level = 0.5; d1.texture_coords = 'GLOBAL'
    ct = bpy.data.textures.new(name + '_cl', 'CLOUDS'); ct.noise_scale = 14.0; ct.noise_depth = 3
    d2 = ob.modifiers.new('cloud', 'DISPLACE'); d2.texture = ct; d2.strength = 2.4; d2.texture_coords = 'GLOBAL'
    dec = ob.modifiers.new('dec', 'DECIMATE'); dec.ratio = ratio
    for p in me.polygons: p.use_smooth = False
    return ob


def pine2(pos, h, trunk, leaves, rnd):
    x, y, z = pos
    lean = (rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06))
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=h * 0.035, depth=h * 0.45, location=G(x, y + h * 0.2, z))
    t = bpy.context.object; t.data.materials.append(trunk)
    n = rnd.randint(5, 7); mat = rnd.choice(leaves)
    for k in range(n):
        f = k / n
        r = h * 0.24 * (1 - f * 0.75) * rnd.uniform(0.85, 1.1)
        yy = y + h * (0.25 + f * 0.62)
        bpy.ops.mesh.primitive_cone_add(vertices=rnd.choice((6, 7, 8)), radius1=r, radius2=r * 0.1, depth=h * 0.3,
                                        location=G(x + lean[0] * h * f, yy, z + lean[1] * h * f))
        c = bpy.context.object; c.data.materials.append(mat); c.rotation_euler = (rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08), rnd.uniform(0, 6))
        for v in c.data.vertices:
            if v.co.z < 0: v.co.z += rnd.uniform(-0.12, 0.05) * h * 0.3   # ojämn hängande kant


def broadleaf(pos, h, trunk, leaves, rnd):
    x, y, z = pos
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=h * 0.05, depth=h * 0.55, location=G(x, y + h * 0.27, z))
    bpy.context.object.data.materials.append(trunk)
    mat = rnd.choice(leaves)
    for k in range(rnd.randint(3, 5)):
        r = h * rnd.uniform(0.22, 0.32)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=G(x + rnd.uniform(-0.25, 0.25) * h, y + h * rnd.uniform(0.6, 0.85), z + rnd.uniform(-0.25, 0.25) * h))
        c = bpy.context.object; c.data.materials.append(mat); c.scale[2] = 0.8
        for v in c.data.vertices: v.co *= rnd.uniform(0.85, 1.15)


def plant_top(ob, count, trunk, leaves, seed, rad):
    """Strålkastning nedåt mot klippans färdiga (modifierade) yta; träd bara där ytan är plan."""
    rnd = random.Random(seed)
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    sc = bpy.context.scene
    cx, cz = ob['cx'], ob['cz']
    placed = 0
    for _ in range(count * 6):
        if placed >= count: break
        a = rnd.random() * math.tau; r = math.sqrt(rnd.random()) * rad
        o = Vector(G(cx + math.cos(a) * r, ob['top'] + 30, cz + math.sin(a) * r))
        hit, loc, nor, idx, hob, _m = sc.ray_cast(dg, o, Vector((0, 0, -1)))
        if not hit or hob.name != ob.name or nor.z < 0.85 or loc.z < ob['top'] - 6: continue
        h = rnd.uniform(5, 11)
        gp = (loc.x, loc.z - 0.3, -loc.y)
        (pine2 if rnd.random() < 0.7 else broadleaf)(gp, h, trunk, leaves, rnd)
        placed += 1
    # buskar
    for _ in range(count * 2):
        a = rnd.random() * math.tau; r = math.sqrt(rnd.random()) * rad * 1.1
        o = Vector(G(cx + math.cos(a) * r, ob['top'] + 30, cz + math.sin(a) * r))
        hit, loc, nor, idx, hob, _m = sc.ray_cast(dg, o, Vector((0, 0, -1)))
        if not hit or hob.name != ob.name or nor.z < 0.6: continue
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rnd.uniform(0.8, 1.8), location=(loc.x, loc.y, loc.z + 0.3))
        c = bpy.context.object; c.data.materials.append(rnd.choice(leaves)); c.scale[2] = 0.6


def rock_mat2():
    """Klippmaterial: skikt i höjdled, ljusare på uppåtvända ytor (damm/salt), mörk våt fot, ingen färgbrus."""
    m = bpy.data.materials.new('rock2'); m.use_nodes = True
    nt = m.node_tree; n = nt.nodes; L = nt.links.new; b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord'); geo = n.new('ShaderNodeNewGeometry')
    # oregelbundna skikt: brus utdraget i sidled
    wm0 = n.new('ShaderNodeMapping'); wm0.inputs['Scale'].default_value = (0.015, 0.015, 0.35); L(tc.outputs['Object'], wm0.inputs['Vector'])
    wave = n.new('ShaderNodeTexNoise'); wave.inputs['Scale'].default_value = 1.0; wave.inputs['Detail'].default_value = 4; wave.inputs['Roughness'].default_value = 0.55
    L(wm0.outputs['Vector'], wave.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); el = ramp.color_ramp.elements
    el[0].color = (0.4, 0.2, 0.08, 1); el[1].color = (0.8, 0.52, 0.28, 1)
    e = el.new(0.45); e.color = (0.58, 0.34, 0.17, 1)
    e = el.new(0.7); e.color = (0.66, 0.42, 0.22, 1)
    rs = n.new('ShaderNodeMapRange'); rs.inputs['From Min'].default_value = 0.3; rs.inputs['From Max'].default_value = 0.7
    L(wave.outputs['Fac'], rs.inputs['Value']); L(rs.outputs['Result'], ramp.inputs['Fac'])
    # uppåtvända ytor: ljust damm
    sep = n.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], sep.inputs[0])
    up = n.new('ShaderNodeMapRange'); up.inputs['From Min'].default_value = 0.45; up.inputs['From Max'].default_value = 0.85; L(sep.outputs['Z'], up.inputs['Value'])
    dust = n.new('ShaderNodeMix'); dust.data_type = 'RGBA'; dust.inputs['B'].default_value = (0.8, 0.68, 0.5, 1)
    upk = n.new('ShaderNodeMath'); upk.operation = 'MULTIPLY'; upk.inputs[1].default_value = 0.35; L(up.outputs['Result'], upk.inputs[0])
    L(upk.outputs[0], dust.inputs['Factor']); L(ramp.outputs['Color'], dust.inputs['A'])
    # lodräta strimmor
    vm = n.new('ShaderNodeMapping'); vm.inputs['Scale'].default_value = (0.5, 0.5, 0.03); L(tc.outputs['Object'], vm.inputs['Vector'])
    vs = n.new('ShaderNodeTexNoise'); vs.inputs['Scale'].default_value = 2.0; vs.inputs['Detail'].default_value = 6; L(vm.outputs['Vector'], vs.inputs['Vector'])
    vr = n.new('ShaderNodeMapRange'); vr.inputs['From Min'].default_value = 0.48; vr.inputs['From Max'].default_value = 0.7
    vr.inputs['To Min'].default_value = 1.0; vr.inputs['To Max'].default_value = 0.62; L(vs.outputs['Fac'], vr.inputs['Value'])
    vc = n.new('ShaderNodeCombineColor'); [L(vr.outputs['Result'], vc.inputs[i]) for i in range(3)]
    mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    L(dust.outputs['Result'], mul.inputs['A']); L(vc.outputs[0], mul.inputs['B'])
    # våt mörk fot
    sz = n.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sz.inputs[0])
    wet = n.new('ShaderNodeMapRange'); wet.inputs['From Min'].default_value = K.SEA + 4.0; wet.inputs['From Max'].default_value = K.SEA + 0.5
    L(sz.outputs['Z'], wet.inputs['Value'])
    wm = n.new('ShaderNodeMix'); wm.data_type = 'RGBA'; wm.inputs['B'].default_value = (0.05, 0.045, 0.04, 1)
    L(wet.outputs['Result'], wm.inputs['Factor']); L(mul.outputs['Result'], wm.inputs['A'])
    # gräs på toppen: plana ytor nära toppen + gräs som hänger ner över kanten (ojämnt, med brus)
    topa = n.new('ShaderNodeAttribute'); topa.attribute_type = 'OBJECT'; topa.attribute_name = 'top'
    dh = n.new('ShaderNodeMath'); dh.operation = 'SUBTRACT'; L(topa.outputs['Fac'], dh.inputs[0]); L(sz.outputs['Z'], dh.inputs[1])
    gn = n.new('ShaderNodeTexNoise'); gn.inputs['Scale'].default_value = 0.35; gn.inputs['Detail'].default_value = 6; L(tc.outputs['Object'], gn.inputs['Vector'])
    gsc = n.new('ShaderNodeMath'); gsc.operation = 'MULTIPLY_ADD'; gsc.inputs[1].default_value = 12.0; gsc.inputs[2].default_value = -3.0
    L(gn.outputs['Fac'], gsc.inputs[0])                       # hängdjup 0–5.5 m beroende på brus
    drip = n.new('ShaderNodeMath'); drip.operation = 'LESS_THAN'; L(dh.outputs[0], drip.inputs[0]); L(gsc.outputs[0], drip.inputs[1])
    flat = n.new('ShaderNodeMapRange'); flat.inputs['From Min'].default_value = 0.55; flat.inputs['From Max'].default_value = 0.75; L(sep.outputs['Z'], flat.inputs['Value'])
    near = n.new('ShaderNodeMath'); near.operation = 'LESS_THAN'; near.inputs[1].default_value = 9.0; L(dh.outputs[0], near.inputs[0])
    fl2 = n.new('ShaderNodeMath'); fl2.operation = 'MULTIPLY'; L(flat.outputs['Result'], fl2.inputs[0]); L(near.outputs[0], fl2.inputs[1])
    gm = n.new('ShaderNodeMath'); gm.operation = 'MAXIMUM'; L(drip.outputs[0], gm.inputs[0]); L(fl2.outputs[0], gm.inputs[1])
    gcol = n.new('ShaderNodeValToRGB'); gcol.color_ramp.elements[0].color = (0.07, 0.17, 0.04, 1); gcol.color_ramp.elements[1].color = (0.28, 0.42, 0.09, 1)
    gfine = n.new('ShaderNodeTexNoise'); gfine.inputs['Scale'].default_value = 2.5; gfine.inputs['Detail'].default_value = 8; L(tc.outputs['Object'], gfine.inputs['Vector'])
    L(gfine.outputs['Fac'], gcol.inputs['Fac'])
    gmix = n.new('ShaderNodeMix'); gmix.data_type = 'RGBA'; L(gm.outputs[0], gmix.inputs['Factor']); L(wm.outputs['Result'], gmix.inputs['A']); L(gcol.outputs['Color'], gmix.inputs['B'])
    L(gmix.outputs['Result'], b.inputs['Base Color'])
    try: b.inputs['Specular IOR Level'].default_value = 0.25
    except Exception: pass
    rr = n.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.95; rr.inputs['To Max'].default_value = 0.3
    L(wet.outputs['Result'], rr.inputs['Value']); L(rr.outputs['Result'], b.inputs['Roughness'])
    fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 3.0; fine.inputs['Detail'].default_value = 12; L(tc.outputs['Object'], fine.inputs['Vector'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.5; L(fine.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


if __name__ == '__main__':
    out = sys.argv[1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rm = rock_mat2(); gm = K.grass_mat()
    trunk = K.simple('trunk', (0.2, 0.12, 0.07), 0.0, 0.9); leaf = K.simple('leaf', (0.05, 0.16, 0.06), 0.0, 0.85)
    top = K.SEA + 52
    leaves = [K.simple('leaf%d' % i, c, 0.0, 0.85) for i, c in enumerate(((0.04, 0.14, 0.05), (0.07, 0.2, 0.05), (0.12, 0.24, 0.06)))]
    st = sea_stack('stack', 18, 13, K.SEA - 3, top, (0, 0), rm, 1)
    plant_top(st, 9, trunk, leaves, 5, 13)
    bpy.ops.mesh.primitive_plane_add(size=1200, location=G(0, K.SEA, 0))
    bpy.context.object.data.materials.append(K.sea_mat())
    K.daylight(out, int(sys.argv[2]) if len(sys.argv) > 2 else 24, (1000, 1000), {
        'rock': ((60, K.SEA + 30, 75), (0, K.SEA + 24, 0), 35),
        'rock_close': ((22, K.SEA + 14, 26), (0, K.SEA + 14, 0), 35),
    })
