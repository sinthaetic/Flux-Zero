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
    # kantiga brott
    vt = bpy.data.textures.new(name + '_vor', 'VORONOI'); vt.distance_metric = 'DISTANCE'; vt.noise_scale = 7.0; vt.noise_intensity = 1.0
    vt.weight_1 = 1.0; vt.weight_2 = -0.6
    d1 = ob.modifiers.new('vor', 'DISPLACE'); d1.texture = vt; d1.strength = 3.2; d1.mid_level = 0.5; d1.texture_coords = 'GLOBAL'
    ct = bpy.data.textures.new(name + '_cl', 'CLOUDS'); ct.noise_scale = 14.0; ct.noise_depth = 3
    d2 = ob.modifiers.new('cloud', 'DISPLACE'); d2.texture = ct; d2.strength = 2.4; d2.texture_coords = 'GLOBAL'
    dec = ob.modifiers.new('dec', 'DECIMATE'); dec.ratio = ratio
    for p in me.polygons: p.use_smooth = False
    return ob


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
    L(wm.outputs['Result'], b.inputs['Base Color'])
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
    sea_stack('stack', 18, 13, K.SEA - 3, top, (0, 0), rm, 1)
    K.grass_cap('cap', 13.5, top, (0, 0), gm, 1)
    random.seed(5)
    for k in range(7):
        a = random.random() * math.tau; rr = random.random() * 9
        K.pine((math.cos(a) * rr, top + 0.8, math.sin(a) * rr), 5 + random.random() * 6, trunk, leaf)
    bpy.ops.mesh.primitive_plane_add(size=1200, location=G(0, K.SEA, 0))
    bpy.context.object.data.materials.append(K.sea_mat())
    K.daylight(out, int(sys.argv[2]) if len(sys.argv) > 2 else 24, (1000, 1000), {
        'rock': ((60, K.SEA + 30, 75), (0, K.SEA + 24, 0), 35),
        'rock_close': ((22, K.SEA + 14, 26), (0, K.SEA + 14, 0), 35),
    })
