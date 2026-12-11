"""Detaljerad förhandsvisning (high-poly) av LANS. Endast rendering, inget exporteras till spelet."""
import sys, math, random
sys.path.insert(0, '/home/user/Flux-Zero/tools/blender/wip')
import bpy, bmesh
from mathutils import Vector
import build_dart as bd

rnd = random.Random(7)

def worn(name, base, metal, rough, wear_col, dirt=0.35):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.53; ramp.color_ramp.elements[1].position = 0.58
    noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 140; noise.inputs['Detail'].default_value = 4
    nramp = nt.nodes.new('ShaderNodeValToRGB'); nramp.color_ramp.elements[0].position = 0.55; nramp.color_ramp.elements[1].position = 0.7
    mixc = nt.nodes.new('ShaderNodeMixRGB'); mixc.inputs[1].default_value = (*base, 1); mixc.inputs[2].default_value = (*wear_col, 1)
    dirtc = nt.nodes.new('ShaderNodeMixRGB'); dirtc.inputs[2].default_value = (0.02, 0.02, 0.025, 1)
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = dirt
    add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY'; add.inputs[1].default_value = 1.0
    nt.links.new(geo.outputs['Pointiness'], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], mixc.inputs[0])
    nt.links.new(noise.outputs[0], nramp.inputs[0])
    nt.links.new(nramp.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], dirtc.inputs[0])
    nt.links.new(mixc.outputs[0], dirtc.inputs[1])
    nt.links.new(dirtc.outputs[0], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = metal; bsdf.inputs['Roughness'].default_value = rough
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m

def greeble(ob, strength=0.55):
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    big = [f for f in bm.faces if f.calc_area() > 0.1]
    edges = list({e for f in big for e in f.edges})
    if edges:
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=2, use_grid_fill=True)
    bm.faces.ensure_lookup_table()
    faces = [f for f in bm.faces if 0.012 < f.calc_area() < 0.5]
    rnd.shuffle(faces)
    pick = faces[: int(len(faces) * strength)]
    res = bmesh.ops.inset_individual(bm, faces=pick, thickness=0.014, depth=-0.012, use_even_offset=True)
    inner = pick[: len(pick) // 3]
    bm.faces.ensure_lookup_table()
    for f in inner:
        if f.is_valid and f.calc_area() > 0.004:
            r = bmesh.ops.inset_individual(bm, faces=[f], thickness=0.012, depth=0.016, use_even_offset=True)
    bm.to_mesh(me); bm.free()

def add_text(txt, loc, rot, size, mat):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.object; t.data.body = txt; t.data.size = size; t.data.extrude = 0.004; t.data.align_x = 'CENTER'
    t.data.materials.append(mat)
    bpy.ops.object.convert(target='MESH')
    return bpy.context.object

def main(prefix):
    objs = bd.build('/tmp/hi_dummy.glb')
    paint = worn('paint', (0.66, 0.68, 0.72), 0.0, 0.28, (0.22, 0.23, 0.26), 0.22)
    dark = worn('dark', (0.035, 0.037, 0.05), 0.85, 0.5, (0.35, 0.34, 0.33), 0.2)
    trim = worn('trim', (0.55, 0.57, 0.62), 1.0, 0.3, (0.85, 0.85, 0.88), 0.25)
    mp = {'paint': paint, 'dark': dark, 'trim': trim}
    for ob in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        for i, sl in enumerate(ob.material_slots):
            if sl.material and sl.material.name.split('.')[0] in mp:
                sl.material = mp[sl.material.name.split('.')[0]]
        names = {s.material.name.split('.')[0] for s in ob.material_slots if s.material}
        if names & {'paint', 'dark', 'trim'}:
            for md in list(ob.modifiers): 
                bpy.context.view_layer.objects.active = ob
                try: bpy.ops.object.modifier_apply(modifier=md.name)
                except Exception: pass
            greeble(ob)
            b = ob.modifiers.new('bv', 'BEVEL'); b.width = 0.006; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(25)
    accent = [m for m in bpy.data.materials if m.name.startswith('accent')][0]
    # siffror och varningsmärken (upphöjda dekaler)
    add_text('09', (-1.0, -2.95, 0.285), (0, 0, math.radians(90)), 0.32, accent)
    add_text('09', (1.0, -2.95, 0.285), (0, 0, math.radians(90)), 0.32, accent)
    for s in (-1, 1):
        t = add_text('09', (s * 1.89, -3.3, 0.78), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.4, accent)
    add_text('FLX', (0.0, 0.95, 0.43), (0, 0, math.radians(90)), 0.12, accent)
    # golv och ljus
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.75))
    fl = bpy.context.object; fm = bpy.data.materials.new('floor'); fm.use_nodes = True
    fb = fm.node_tree.nodes['Principled BSDF']; fb.inputs['Base Color'].default_value = (0.02, 0.022, 0.03, 1); fb.inputs['Roughness'].default_value = 0.18; fb.inputs['Metallic'].default_value = 0.6
    fl.data.materials.append(fm)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1500, 844
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.014, 0.03, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sc.world = w
    def light(kind, loc, energy, col, size=4, target=(0, -0.3, 0.2)):
        l = bpy.data.lights.new('l', kind); l.energy = energy; l.color = col
        if kind == 'AREA': l.size = size
        o = bpy.data.objects.new('l', l); o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
    light('AREA', (5, 6, 7), 900, (1.0, 0.93, 0.85), 6)      # nyckelljus
    light('AREA', (-7, -4, 3), 700, (1.0, 0.15, 0.55), 5)    # rosa kantljus
    light('AREA', (7, -6, 2), 700, (0.1, 0.8, 1.0), 5)       # cyan kantljus
    light('AREA', (0, 2, 9), 250, (0.8, 0.85, 1.0), 8)        # fyllnad uppifrån
    cam = bpy.data.cameras.new('c'); cam.lens = 70; cam.dof.use_dof = False
    co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    views = {'hero': ((11, 14, 4.5), (0, -0.2, 0.2)), 'rear': ((-9.5, -15.5, 4.2), (0, -0.2, 0.3)), 'side': ((19, 0.5, 1.2), (0, -0.2, 0.2)), 'detail': ((3.0, -7.4, 2.8), (0.9, -3.2, 0.3))}
    for k, (loc, tgt) in views.items():
        co.location = loc
        co.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        co.data.lens = 110 if k == 'detail' else 60
        sc.render.filepath = f'{prefix}_{k}.png'
        bpy.ops.render.render(write_still=True)
        print('rendered', k)

if __name__ == '__main__':
    main(sys.argv[1])
