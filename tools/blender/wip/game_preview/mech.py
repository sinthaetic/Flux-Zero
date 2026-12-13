"""FLUX ZERO – Titanverkets jätterobot (förhandsversion), hård-yta-stil.
Byggs i spelets koordinater (y upp, front +z, ursprung mellan fötterna, höjd ~200)
med samma ledpositioner som World.buildMecha, och vänds till Blender-axlar på slutet."""
import bpy, bmesh, math
from mathutils import Matrix, Vector

OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/mech.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)

MATS = {
    'armor_white': (0.86, 0.88, 0.92), 'armor_orange': (1.0, 0.38, 0.08), 'armor_grey': (0.5, 0.55, 0.62),
    'steel': (0.22, 0.25, 0.3), 'dark': (0.07, 0.08, 0.1), 'glow_cyan': (0.6, 0.88, 1.0), 'glow_amber': (1.0, 0.6, 0.25),
}
ORDER = list(MATS)
final = bmesh.new()


def push(bm, mat, pos, rx=0.0, rz=0.0, smooth=False):
    m = Matrix.Translation(Vector(pos)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    for f in bm.faces:
        f.material_index = ORDER.index(mat)
        if smooth is not None:
            f.smooth = smooth
    tmp = bpy.data.meshes.new('t')
    bm.to_mesh(tmp)
    for i, p in enumerate(tmp.polygons):
        p.material_index = ORDER.index(mat)
    final.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    bm.free()


def box(mat, w, h, d, pos, rx=0.0, rz=0.0, bev=None, seg=1, taper=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    if taper:  # (topp-skala x, topp-skala z[, botten-skala x, botten-skala z])
        for v in bm.verts:
            if v.co.y > 0:
                v.co.x *= taper[0]
                v.co.z *= taper[1]
            elif len(taper) > 2:
                v.co.x *= taper[2]
                v.co.z *= taper[3]
    b = bev if bev is not None else min(w, h, d) * 0.18
    if b > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=seg, affect='EDGES', profile=0.5)
    push(bm, mat, pos, rx, rz)


def cyl(mat, rtop, rbot, ln, pos, rx=0.0, rz=0.0, segs=12, axis='y', bev=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=rbot, radius2=rtop, depth=ln)
    # create_cone ligger längs z: vänd till y
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(-math.pi / 2, 4, 'X'), verts=bm.verts)
    if axis == 'x':
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(-math.pi / 2, 4, 'Z'), verts=bm.verts)
    elif axis == 'z':
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.pi / 2, 4, 'X'), verts=bm.verts)
    bm.normal_update()
    if bev > 0:
        rims = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        bmesh.ops.bevel(bm, geom=rims, offset=bev, segments=1, affect='EDGES')
    bm.normal_update()
    ax = Vector((1, 0, 0)) if axis == 'x' else Vector((0, 0, 1)) if axis == 'z' else Vector((0, 1, 0))
    for f in bm.faces:
        f.smooth = abs(f.normal.dot(ax)) < 0.5
    push(bm, mat, pos, rx, rz, smooth=None)


def torus(mat, R, r, pos):
    bm = bmesh.new()
    segs, ring = 24, 6
    vs = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        row = []
        for j in range(ring):
            b = 2 * math.pi * j / ring
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        vs.append(row)
    for i in range(segs):
        for j in range(ring):
            bm.faces.new((vs[i][j], vs[(i + 1) % segs][j], vs[(i + 1) % segs][(j + 1) % ring], vs[i][(j + 1) % ring]))
    push(bm, mat, pos, smooth=True)


def vents(mat, n, w, h, d, pos, step, axis=1, rx=0.0, rz=0.0):
    for k in range(n):
        p = list(pos)
        p[axis] += (k - (n - 1) / 2) * step
        box(mat, w, h, d, tuple(p), rx, rz, bev=0)


HP = math.pi / 2
for sd in (-1, 1):
    X = sd * 19
    # fot: kilformad sula, tåhätta, häl
    box('dark', 22, 8, 40, (X, 4, 9), bev=2.0, taper=(0.8, 0.85))
    box('armor_orange', 18, 6, 14, (X, 9, 24), rx=0.35, bev=1.6)
    box('armor_grey', 16, 7, 10, (X, 8, -8), bev=1.5)
    box('steel', 10, 3, 30, (X, 0.8, 10), bev=0.6)
    # fotled
    cyl('steel', 7.2, 7.2, 14, (X, 15, 0), axis='x', segs=14, bev=0.8)
    cyl('dark', 4.5, 4.5, 17, (X, 15, 0), axis='x', segs=10)
    # underben: åttkantigt, framplåt och glödremsa
    cyl('armor_white', 9, 11.5, 40, (X, 36, -1), rx=0.08, segs=8, bev=0.8)
    box('armor_white', 15, 32, 4, (X, 38, 9.5), rx=0.08, bev=1.2, taper=(0.85, 1))
    box('glow_cyan', 2.4, 26, 1.2, (X, 37, 11.9), rx=0.08, bev=0)
    box('dark', 16, 0.8, 4.6, (X, 46, 9.8), rx=0.08, bev=0)
    vents('dark', 4, 9, 1.2, 1.5, (X, 24, 10.8), 2.6, rx=0.08)
    box('armor_grey', 4, 28, 14, (X + sd * 11, 36, -2), rx=0.08, bev=1.0)
    # knä
    box('armor_orange', 21, 18, 17, (X, 58, 6), bev=3.0, seg=2, taper=(0.85, 0.9, 1.0, 1.0))
    box('dark', 21.6, 0.8, 17.6, (X, 58, 6), bev=0)
    box('armor_white', 9, 10, 8, (X, 59, 15), rx=-0.4, bev=1.5, taper=(0.5, 0.6))
    cyl('steel', 9, 9, 24, (X, 57, 0), axis='x', segs=12)
    # lår: avsmalnande med sidopansar och kolv
    cyl('armor_grey', 10.5, 8.5, 34, (X, 76, 0), rx=-0.1, segs=8, bev=0.6)
    box('armor_white', 5, 26, 18, (X + sd * 10, 78, 0), rx=-0.1, bev=1.4)
    box('armor_white', 16, 22, 5, (X, 80, 8.5), rx=-0.1, bev=1.2)
    cyl('dark', 2.6, 2.6, 30, (X, 72, -10), rx=-0.12, segs=8)
    cyl('steel', 1.4, 1.4, 34, (X, 70, -10.4), rx=-0.12, segs=6)
    vents('dark', 3, 1.2, 8, 10, (X + sd * 12.6, 76, 0), 2.6, axis=1, rx=-0.1)
    # höftled
    cyl('steel', 11.5, 11.5, 16, (X, 94, 0), axis='x', segs=14, bev=1.0)
    cyl('armor_orange', 6, 6, 18, (X, 94, 0), axis='x', segs=10)

    SX = sd * 48
    # axelpansar: rundat block med orange kant och glödremsa
    box('steel', 26, 24, 28, (SX - sd * 2, 140, 0), bev=4.0, seg=2)
    box('armor_white', 38, 14, 42, (SX + sd * 2, 150, 0), rz=sd * 0.22, bev=4.0, seg=2, taper=(0.8, 0.85))
    box('armor_orange', 40, 3.5, 44, (SX + sd * 3, 145, 0), rz=sd * 0.22, bev=1.2)
    box('armor_white', 34, 12, 38, (SX + sd * 6, 136, 0), rz=sd * 0.32, bev=3.5, seg=2, taper=(0.9, 0.95))
    box('armor_grey', 30, 4, 34, (SX + sd * 8, 128, 0), rz=sd * 0.38, bev=1.2)
    box('armor_white', 20, 6, 26, (SX, 158, -2), bev=2.0, taper=(0.7, 0.8))
    box('glow_amber', 16, 2.4, 1.4, (SX + sd * 6, 136, 19.6), rz=sd * 0.32, bev=0)
    vents('dark', 4, 1.4, 10, 2, (SX + sd * 13.6, 140, 0), 3.2, axis=2)
    # överarm, armbåge, underarm med kanon
    cyl('steel', 9, 8, 30, (SX + sd * 3, 112, 1), segs=10, bev=0.6)
    box('armor_grey', 14, 18, 14, (SX + sd * 3, 116, 1), bev=2.0)
    cyl('dark', 9.5, 9.5, 18, (SX + sd * 3, 94, 2), axis='x', segs=12, bev=0.8)
    box('armor_grey', 21, 36, 21, (SX + sd * 4, 72, 8), rx=-0.32, bev=3.0, seg=2, taper=(0.85, 0.9))
    box('armor_orange', 4, 24, 16, (SX + sd * 15, 72, 8), rx=-0.32, bev=1.2)
    cyl('dark', 5, 5, 36, (SX + sd * 4, 66, 28), axis='z', segs=10)
    cyl('steel', 6.4, 6.4, 5, (SX + sd * 4, 66, 45), axis='z', segs=12, bev=0.6)
    cyl('steel', 6.4, 6.4, 3, (SX + sd * 4, 66, 30), axis='z', segs=12)
    cyl('glow_amber', 3.6, 3.6, 1.0, (SX + sd * 4, 66, 48), axis='z', segs=12)
    # ryggraketer
    cyl('dark', 7, 8.5, 22, (sd * 15, 124, -31), axis='z', segs=12, bev=0.8)
    cyl('steel', 9, 9, 4, (sd * 15, 124, -41), axis='z', segs=12)
    cyl('glow_cyan', 6, 6, 1.0, (sd * 15, 124, -43.4), axis='z', segs=12)
    # bröstplåtar med glödremsor
    box('armor_grey', 30, 18, 10, (sd * 17, 137, 14), rx=-0.15, rz=-sd * 0.28, bev=2.0, seg=2)
    box('glow_cyan', 12, 1.8, 1.2, (sd * 18, 136, 19.6), rz=-sd * 0.28, bev=0)
    # sidokjolar
    box('armor_white', 5, 22, 26, (sd * 31, 92, 0), rz=sd * 0.15, bev=1.4)
    # huvud: öronkapslar och antennhorn
    cyl('steel', 5, 5, 6, (sd * 13, 161, 0), axis='x', segs=10)
    box('armor_white', 2.4, 24, 3.4, (sd * 9, 178, -5), rz=-sd * 0.5, bev=0.6, taper=(0.5, 0.6))

# bäcken, midja, mage
box('dark', 62, 18, 34, (0, 98, 0), bev=4.0, seg=2)
box('armor_orange', 16, 13, 4, (0, 93, 18), rx=-0.2, bev=1.2)
cyl('steel', 14, 16, 14, (0, 107, 0), segs=14, bev=0.8)
cyl('dark', 17, 17, 3, (0, 104, 0), segs=14)
for k in range(3):
    box('armor_orange', 30 - k * 3, 5, 8, (0, 111 + k * 5.6, 12 - k * 0.5), rx=-0.12, bev=1.2)
# bål
box('armor_white', 74, 42, 42, (0, 131, 0), bev=6.0, seg=3, taper=(1.0, 1.0, 0.72, 0.82))
box('armor_white', 10, 30, 6, (0, 134, 20.5), bev=1.8, taper=(1.0, 1.0, 0.6, 1.0))
box('dark', 74.6, 0.8, 42.6, (0, 140.5, 0), bev=0)
box('dark', 64, 0.8, 40, (0, 121, 0), bev=0)
box('armor_grey', 60, 6, 36, (0, 112.5, 0), bev=2.0, taper=(1.0, 1.0, 0.85, 0.9))
box('dark', 42, 8, 30, (0, 151, -1), bev=2.0)
vents('dark', 5, 1.4, 14, 20, (35.5, 128, 0), 3.0, axis=2)
vents('dark', 5, 1.4, 14, 20, (-35.5, 128, 0), 3.0, axis=2)
# reaktor
torus('armor_orange', 10, 1.8, (0, 127, 21.5))
cyl('glow_amber', 7.5, 7.5, 2.0, (0, 127, 21.5), axis='z', segs=16)
cyl('dark', 12.5, 12.5, 2.0, (0, 127, 20.2), axis='z', segs=16)
# ryggsäck
box('dark', 50, 40, 18, (0, 131, -26), bev=3.0, seg=2)
box('armor_grey', 40, 8, 20, (0, 153, -26), bev=2.0)
vents('steel', 6, 30, 1.2, 1.2, (0, 131, -35.4), 4.0, axis=1)
# nacke och huvud
cyl('steel', 5, 6, 9, (0, 152, 0), segs=10)
box('armor_white', 25, 22, 27, (0, 163, 1), bev=5.0, seg=2, taper=(0.85, 0.9))
box('dark', 17, 11, 13, (0, 157, 9), bev=2.0)
box('glow_cyan', 20, 3.2, 2.0, (0, 165, 14.2), bev=0.5)
box('glow_amber', 5, 1.5, 1.2, (0, 158.5, 15.8), bev=0)
box('armor_orange', 3, 14, 20, (0, 176, -1), rx=0.35, bev=0.8, taper=(0.6, 0.5))
cyl('dark', 0.6, 0.6, 20, (0, 190, -3), segs=6)
cyl('glow_cyan', 1.8, 1.8, 3.6, (0, 200, -3), segs=8)

# game (x, y, z) -> Blender (x, -z, y)
conv = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
bmesh.ops.transform(final, matrix=conv, verts=final.verts)
bmesh.ops.recalc_face_normals(final, faces=final.faces)
me = bpy.data.meshes.new('mech')
final.to_mesh(me)
for name in ORDER:
    m = bpy.data.materials.new(name)
    c = MATS[name]
    m.diffuse_color = (*c, 1)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1)
    if name.startswith('glow'):
        b.inputs['Emission Color'].default_value = (*c, 1)
        b.inputs['Emission Strength'].default_value = 6.0
    b.inputs['Metallic'].default_value = 0.4
    b.inputs['Roughness'].default_value = 0.42
    me.materials.append(m)
ob = bpy.data.objects.new('mech', me)
bpy.context.collection.objects.link(ob)
print('mech', len(me.polygons), [round(v, 1) for v in ob.dimensions])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True, export_texcoords=False)

# förhandsrendering
import sys
if '--render' in sys.argv:
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    bpy.context.collection.objects.link(cam)
    cam.location = (170, -260, 150)
    cam.rotation_euler = (math.radians(80), 0, math.radians(32))
    cam.data.lens = 40
    bpy.context.scene.camera = cam
    for rot, en, colr in (((50, 0, 30), 3.5, (1, 0.9, 0.8)), ((60, 0, 200), 1.5, (0.5, 0.7, 1.0))):
        s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
        bpy.context.collection.objects.link(s)
        s.rotation_euler = tuple(math.radians(a) for a in rot)
        s.data.energy = en
        s.data.color = colr
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.13, 1)
    bpy.context.scene.world = w
    r = bpy.context.scene.render
    r.engine = 'CYCLES'
    bpy.context.scene.cycles.samples = 24
    r.resolution_x = 900
    r.resolution_y = 900
    r.filepath = '/tmp/claude-0/s/802361819598/scratchpad/mech_view.png'
    bpy.ops.render.render(write_still=True)
