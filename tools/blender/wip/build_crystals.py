"""FLUX ZERO – Cryos iskristaller (förhandsversion). Tre varianter i spelets enheter:
fot vid y=0, kropp till y≈1, spets högst 1,45, radie ≈1 (skalas per instans till (rad, h, rad))."""
import bpy, bmesh, math, random, sys
from mathutils import Matrix, Vector

OUT = '/tmp/claude-0/s/802361819598/scratchpad/cry/crystals.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)


def prism(bm, r, h, tip, rnd, lean=(0.0, 0.0), base=(0, 0, 0), rot=0.0, cut=True):
    """Sexkantigt prisma med ojämna sidor, lätt avsmalnande, och en sned spets med fasetter."""
    bot, top = [], []
    radii = [r * rnd.uniform(0.82, 1.08) for _ in range(6)]
    for i in range(6):
        a = rot + i * math.pi / 3 + rnd.uniform(-0.08, 0.08)
        c, s = math.cos(a), math.sin(a)
        bot.append(bm.verts.new((c * radii[i], -0.05, s * radii[i])))
        tr = radii[i] * rnd.uniform(0.86, 0.96)
        top.append(bm.verts.new((c * tr, h * rnd.uniform(0.9, 1.0), s * tr)))
    ax, az = rnd.uniform(-0.22, 0.22) * r, rnd.uniform(-0.22, 0.22) * r
    apex = bm.verts.new((ax, h + tip, az))
    faces = []
    for i in range(6):
        j = (i + 1) % 6
        faces.append(bm.faces.new((bot[i], bot[j], top[j], top[i])))
        faces.append(bm.faces.new((top[i], top[j], apex)))
    faces.append(bm.faces.new(list(reversed(bot))))
    geom = bot + top + [apex] + faces
    if cut:
        # en avslagen fasett nära spetsen gör kristallen mindre symmetrisk
        a = rnd.uniform(0, 2 * math.pi)
        n = Vector((math.cos(a), rnd.uniform(0.9, 1.6), math.sin(a))).normalized()
        p = Vector((ax, h + tip * rnd.uniform(0.45, 0.7), az)) + Vector((math.cos(a), 0, math.sin(a))) * r * 0.25
        res = bmesh.ops.bisect_plane(bm, geom=list(set(bm.verts) | set(bm.edges) | set(bm.faces)), plane_co=p, plane_no=n, clear_outer=True)
        cutv = [v for v in res['geom_cut'] if isinstance(v, bmesh.types.BMVert)]
        if len(cutv) >= 3:
            edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            try:
                bmesh.ops.edgeloop_fill(bm, edges=edges)
            except Exception:
                bmesh.ops.contextual_create(bm, geom=edges)
    M = Matrix.Translation(Vector(base)) @ Matrix.Rotation(lean[0], 4, 'X') @ Matrix.Rotation(lean[1], 4, 'Z')
    return M


def crystal(name, seed, parts):
    rnd = random.Random(seed)
    final = bmesh.new()
    for (r, h, tip, base, lean) in parts:
        bm = bmesh.new()
        M = prism(bm, r, h, tip, rnd, lean, base, rot=rnd.uniform(0, 1))
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
        tmp = bpy.data.meshes.new('t')
        bm.to_mesh(tmp)
        final.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bm.free()
    bmesh.ops.recalc_face_normals(final, faces=final.faces)
    me = bpy.data.meshes.new(name)
    final.to_mesh(me)
    for p in me.polygons:
        p.use_smooth = False
    me.materials.append(MAT)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


MAT = bpy.data.materials.new('ice')
MAT.use_nodes = True
b = MAT.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.23, 0.42, 0.61, 1)
b.inputs['Roughness'].default_value = 0.1
b.inputs['Transmission Weight'].default_value = 0.6
b.inputs['Emission Color'].default_value = (0.2, 0.7, 1.0, 1)
b.inputs['Emission Strength'].default_value = 0.4

# huvudkristall + två små vid foten
A = crystal('cr_a', 11, [
    (1.0, 1.0, 0.42, (0, 0, 0), (0, 0)),
    (0.38, 0.42, 0.16, (0.95, 0, 0.3), (0.2, -0.55)),
    (0.3, 0.3, 0.12, (-0.6, 0, -0.85), (-0.5, 0.35)),
])
# tvilling: två prismor som växt ihop, den ena lutar
B = crystal('cr_b', 23, [
    (0.85, 1.0, 0.4, (-0.25, 0, 0), (0.05, 0.12)),
    (0.6, 0.72, 0.3, (0.55, 0, 0.15), (0.1, -0.38)),
    (0.28, 0.32, 0.12, (0.1, 0, 0.9), (0.55, 0)),
])
# klunga: en medelstor och fyra mindre åt olika håll
C = crystal('cr_c', 37, [
    (0.7, 1.0, 0.38, (0, 0, 0), (0, 0)),
    (0.45, 0.62, 0.2, (0.75, 0, 0.2), (0.15, -0.5)),
    (0.42, 0.55, 0.2, (-0.7, 0, 0.35), (0.25, 0.48)),
    (0.38, 0.5, 0.16, (0.05, 0, -0.8), (-0.55, 0.05)),
    (0.25, 0.28, 0.1, (0.55, 0, -0.55), (-0.4, -0.4)),
])
for ob in (A, B, C):
    print(ob.name, len(ob.data.polygons), [round(v, 2) for v in ob.dimensions])
# Blender är z upp: kristallerna är byggda med y upp, vänd så att glTF-exporten (y upp) ger tillbaka y upp
conv = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
for ob in (A, B, C):
    ob.data.transform(conv)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True, export_texcoords=False)

if '--render' in sys.argv:
    for i, ob in enumerate((A, B, C)):
        ob.location = ((i - 1) * 3.2, 0, 0); ob.scale = (1, 1, 5)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    bpy.context.collection.objects.link(cam)
    cam.location = (0, -14, 4.5)
    cam.rotation_euler = (math.radians(80), 0, 0)
    cam.data.lens = 35
    bpy.context.scene.camera = cam
    for rot, en, colr in (((50, 0, 30), 3.0, (0.8, 0.9, 1.0)), ((60, 0, 200), 1.5, (0.6, 0.5, 1.0))):
        s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
        bpy.context.collection.objects.link(s)
        s.rotation_euler = tuple(math.radians(a) for a in rot)
        s.data.energy = en
        s.data.color = colr
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.05, 0.1, 1)
    bpy.context.scene.world = w
    r = bpy.context.scene.render
    r.engine = 'CYCLES'
    bpy.context.scene.cycles.samples = 32
    r.resolution_x, r.resolution_y = 1000, 900
    r.filepath = '/tmp/claude-0/s/802361819598/scratchpad/cry/view.png'
    bpy.ops.render.render(write_still=True)
