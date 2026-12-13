"""FLUX ZERO – vapencell (förhandsversion). Sexkantig metallbur med lysande kristallkärna och neonband.
z upp, origo i mitten. Material: frame / core / band."""
import bpy, bmesh, math, sys
from mathutils import Vector
OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/cell.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
M = {n: bpy.data.materials.new(n) for n in ('frame', 'core', 'band')}
B = {n: bmesh.new() for n in M}

def hexpts(R, z, rot=0.0):
    return [(R * math.cos(rot + i * math.pi / 3), R * math.sin(rot + i * math.pi / 3), z) for i in range(6)]

def ring(bm, R, w, z, h, rot=0.0):
    o0, i0, o1, i1 = hexpts(R, z, rot), hexpts(R - w, z, rot), hexpts(R, z + h, rot), hexpts(R - w, z + h, rot)
    v = {k: [bm.verts.new(p) for p in pts] for k, pts in (('o0', o0), ('i0', i0), ('o1', o1), ('i1', i1))}
    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new((v['o0'][i], v['o0'][j], v['o1'][j], v['o1'][i]))
        bm.faces.new((v['i0'][j], v['i0'][i], v['i1'][i], v['i1'][j]))
        bm.faces.new((v['o1'][i], v['o1'][j], v['i1'][j], v['i1'][i]))
        bm.faces.new((v['i0'][i], v['i0'][j], v['o0'][j], v['o0'][i]))

def strut(bm, a, b, r):
    a, b = Vector(a), Vector(b); d = (b - a).normalized()
    u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized(); w = d.cross(u)
    ca = [bm.verts.new(a + (u * math.cos(k * math.pi / 2) + w * math.sin(k * math.pi / 2)) * r) for k in range(4)]
    cb = [bm.verts.new(b + (u * math.cos(k * math.pi / 2) + w * math.sin(k * math.pi / 2)) * r) for k in range(4)]
    for k in range(4):
        j = (k + 1) % 4; bm.faces.new((ca[k], ca[j], cb[j], cb[k]))
    bm.faces.new(list(reversed(ca))); bm.faces.new(cb)

# bur: övre och undre sexkantsring (dubbla, avfasade), sex lutande stag
R = 1.25
for z, s in ((-1.15, 1), (1.0, -1)):
    ring(B['frame'], R, 0.16, z, 0.15)
    ring(B['frame'], R - 0.1, 0.1, z + (0.15 if s > 0 else -0.06), 0.06)
top, bot = hexpts(R - 0.08, 1.0), hexpts(R - 0.08, -1.0)
for i in range(6):
    strut(B['frame'], bot[i], top[(i + 1) % 6], 0.045)
# toppspets och fot (små pyramider) så den läser som ett föremål, inte en ring
for z0, z1 in ((1.15, 1.55), (-1.15, -1.5)):
    base = [B['frame'].verts.new(p) for p in hexpts(0.32, z0)]; tip = B['frame'].verts.new((0, 0, z1))
    for i in range(6):
        j = (i + 1) % 6
        B['frame'].faces.new((base[i], base[j], tip) if z1 > z0 else (base[j], base[i], tip))
    B['frame'].faces.new(list(reversed(base)) if z1 > z0 else base)
# kärna: sexkantig kristall med gördel
g0, g1 = hexpts(0.62, -0.18, math.pi / 6), hexpts(0.62, 0.18, math.pi / 6)
vb, vt = B['core'].verts.new((0, 0, -0.95)), B['core'].verts.new((0, 0, 0.95))
a = [B['core'].verts.new(p) for p in g0]; b = [B['core'].verts.new(p) for p in g1]
for i in range(6):
    j = (i + 1) % 6
    B['core'].faces.new((a[i], a[j], b[j], b[i])); B['core'].faces.new((a[j], a[i], vb)); B['core'].faces.new((b[i], b[j], vt))
# neonband runt midjan + små ljuslister på ringarna
ring(B['band'], 1.32, 0.05, -0.04, 0.08)
for z in (-1.0, 0.85):
    ring(B['band'], R + 0.01, 0.02, z + 0.04, 0.04)

me = bpy.data.meshes.new('cell'); allbm = bmesh.new(); mats = []
for n, bm in B.items():
    tmp = bpy.data.meshes.new('t'); bm.to_mesh(tmp); mats.append(n)
    for p in tmp.polygons: p.material_index = len(mats) - 1
    allbm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
bmesh.ops.recalc_face_normals(allbm, faces=allbm.faces); allbm.to_mesh(me)
for p in me.polygons: p.use_smooth = False
for n in mats: me.materials.append(M[n])
ob = bpy.data.objects.new('cell', me); bpy.context.collection.objects.link(ob)
print('cell', len(me.polygons), [round(v, 2) for v in ob.dimensions])
if '--render' in sys.argv:
    M['frame'].use_nodes = True; bs = M['frame'].node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.05, 0.06, 0.08, 1); bs.inputs['Metallic'].default_value = 0.9; bs.inputs['Roughness'].default_value = 0.3
    for n, col, st in (('core', (1, 0.17, 0.84, 1), 8), ('band', (0.1, 0.9, 1, 1), 12)):
        m = M[n]; m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value = col; bs.inputs['Emission Color'].default_value = col; bs.inputs['Emission Strength'].default_value = st
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 700, 700
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.025, 0.05, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (4.2, -5.2, 1.6); cam.rotation_euler = (math.radians(81), 0, math.radians(39))
    L = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); L.data.energy = 300; L.data.size = 4; L.location = (-3, -3, 5); sc.collection.objects.link(L)
    L.rotation_euler = (math.radians(40), 0, math.radians(-45))
    sc.render.filepath = '/tmp/claude-0/s/802361819598/scratchpad/cell_view.png'; bpy.ops.render.render(write_still=True)
else:
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                              export_normals=True, export_texcoords=False, export_materials='EXPORT')
