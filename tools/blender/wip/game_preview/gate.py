"""FLUX ZERO – start/mål-portal (förhandsversion). Blender: x tvärs vägen, -y = framsidan (mot de som kör in), z upp.
Vägens mitt i origo, vägbredd 26 m. Material: frame / armor / neon / lamp (startljusens linser) / display."""
import bpy, bmesh, math
OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/gate.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
M = {n: bpy.data.materials.new(n) for n in ('frame', 'armor', 'neon', 'lamp', 'display')}
B = {n: bmesh.new() for n in M}

def quad_loft(bm, a, b):
    """a, b: lika långa listor av (x,y,z) – nedre och övre ring; sidor + topp + botten"""
    va = [bm.verts.new(p) for p in a]
    vb = [bm.verts.new(p) for p in b]
    k = len(a)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((va[i], va[j], vb[j], vb[i]))
    bm.faces.new(list(reversed(va)))
    bm.faces.new(vb)

def box(bm, x0, y0, z0, x1, y1, z1):
    quad_loft(bm, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])

def rect(cx, cy, w, d, z, ch=0.0):
    hw, hd = w / 2, d / 2
    if ch <= 0:
        return [(cx - hw, cy - hd, z), (cx + hw, cy - hd, z), (cx + hw, cy + hd, z), (cx - hw, cy + hd, z)]
    return [(cx - hw + ch, cy - hd, z), (cx + hw - ch, cy - hd, z), (cx + hw, cy - hd + ch, z), (cx + hw, cy + hd - ch, z),
            (cx + hw - ch, cy + hd, z), (cx - hw + ch, cy + hd, z), (cx - hw, cy + hd - ch, z), (cx - hw, cy - hd + ch, z)]

def cyl(bm, cx, cy, cz, r, y0, y1, n=20):
    """cylinder längs y"""
    a = [(cx + r * math.cos(2 * math.pi * i / n), y0, cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    b = [(x, y1, z) for x, _, z in a]
    quad_loft(bm, a, b)

H, GZ0, GZ1, D = 19.5, 15.2, 19.5, 3.4
for s in (-1, 1):
    cx = s * 16.6
    # pylon: avsmalnande, avfasad, något inåtlutad
    quad_loft(B['frame'], rect(cx, 0, 3.6, 4.2, 0, 0.5), rect(cx - s * 0.6, 0, 2.6, 3.2, H, 0.4))
    # pansarplåtar på utsidan
    quad_loft(B['armor'], rect(cx + s * 1.55, 0, 0.5, 3.0, 1.0, 0.1), rect(cx + s * 1.05, 0, 0.5, 2.4, 13.5, 0.1))
    # fot
    quad_loft(B['armor'], rect(cx, 0, 5.0, 5.4, 0, 0.6), rect(cx, 0, 4.2, 4.8, 1.2, 0.5))
    # lysande lister på fram- och baksidan som följer pelarens lutning
    for sy in (-1, 1):
        quad_loft(B['neon'], rect(cx, sy * 2.13, 0.34, 0.06, 1.4), rect(cx - s * 0.55, sy * 1.63, 0.26, 0.06, 14.6))
    # neonslits på insidan, fram och bak
    for y in (-1.62, 1.62):
        box(B['neon'], cx - s * 1.28 - 0.12, y - 0.06, 1.6, cx - s * 1.28 + 0.12, y + 0.06, 14.8)
# överliggare: avfasad undersida
prof = [(-19.2, GZ0 + 0.8), (-18.0, GZ0), (18.0, GZ0), (19.2, GZ0 + 0.8), (19.2, GZ1), (-19.2, GZ1)]
a = [B['frame'].verts.new((x, -D / 2, z)) for x, z in prof]
b = [B['frame'].verts.new((x, D / 2, z)) for x, z in prof]
for i in range(len(prof)):
    j = (i + 1) % len(prof)
    B['frame'].faces.new((a[i], a[j], b[j], b[i]))
B['frame'].faces.new(list(reversed(a)))
B['frame'].faces.new(b)
# displayfält fram och bak (spelet lägger texten ovanpå), med ram
for y, sgn in ((-D / 2, -1), (D / 2, 1)):
    box(B['display'], -12.5, y + sgn * 0.02, GZ0 + 1.1, 12.5, y + sgn * 0.08, GZ1 - 0.6)
    box(B['armor'], -13.0, y + sgn * 0.0, GZ0 + 0.85, 13.0, y + sgn * 0.18, GZ0 + 1.1)
    box(B['armor'], -13.0, y + sgn * 0.0, GZ1 - 0.6, 13.0, y + sgn * 0.18, GZ1 - 0.35)
    # neonlist längs underkanten
    box(B['neon'], -18.0, y + sgn * 0.0 - 0.05, GZ0 + 0.05, 18.0, y + sgn * 0.0 + 0.05, GZ0 + 0.22)
# topp: vingar + mittfena
for s in (-1, 1):
    quad_loft(B['armor'], rect(s * 15.5, 0, 6.0, 2.2, GZ1, 0.3), rect(s * 16.8, 0, 3.0, 1.2, GZ1 + 1.4, 0.2))
    box(B['neon'], s * 15.5 - 2.6, -1.16, GZ1 + 0.05, s * 15.5 + 2.6, -1.04, GZ1 + 0.2)
# startljus: fem lampor under överliggaren, mot de som kör in
for i in range(5):
    x = (i - 2) * 2.3
    box(B['frame'], x - 0.95, -1.3, GZ0 - 1.9, x + 0.95, 0.4, GZ0)
    cyl(B['armor'], x, 0, GZ0 - 0.95, 0.78, -1.55, -1.3)
    cyl(B['lamp'], x, 0, GZ0 - 0.95, 0.62, -1.62, -1.55)

def finish(name):
    me = bpy.data.meshes.new(name)
    allbm = bmesh.new()
    mats = []
    for mname, bm in B.items():
        if not bm.faces: continue
        tmp = bpy.data.meshes.new('t')
        bm.to_mesh(tmp)
        mats.append(mname)
        for p in tmp.polygons: p.material_index = len(mats) - 1
        allbm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bmesh.ops.recalc_face_normals(allbm, faces=allbm.faces)
    allbm.to_mesh(me)
    for m in mats: me.materials.append(M[m])
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    print(name, len(me.polygons), [round(v, 2) for v in ob.dimensions])
    return ob
ob = finish('gate')

import sys
if '--render' in sys.argv:
    for n, c, e in (('frame', (0.03, 0.035, 0.045, 1), 0), ('armor', (0.6, 0.63, 0.68, 1), 0), ('neon', (0.1, 0.9, 1, 1), 6), ('lamp', (1, 0.05, 0.05, 1), 5), ('display', (0.01, 0.01, 0.02, 1), 0)):
        m = M[n]; m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value = c; bs.inputs['Metallic'].default_value = 0.7 if n == 'frame' else 0.3
        bs.inputs['Roughness'].default_value = 0.35
        if e: bs.inputs['Emission Color'].default_value = c; bs.inputs['Emission Strength'].default_value = e
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam)
    cam.location = (12, -46, 9); cam.rotation_euler = (math.radians(88), 0, math.radians(14)); cam.data.lens = 22
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (0.9, 0.3, 0.6)
    bpy.context.collection.objects.link(sun)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.05, 0.04, 0.12, 1)
    bpy.context.scene.world = w
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.render.filepath = '/tmp/claude-0/s/802361819598/scratchpad/gate_view.png'
    bpy.ops.render.render(write_still=True)
else:
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                              export_normals=True, export_texcoords=False, export_materials='EXPORT')
