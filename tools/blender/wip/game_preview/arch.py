"""FLUX ZERO – båge över banan (förhandsversion). x tvärs, -y fram, z upp. Material: frame / neon (färgas per instans)."""
import bpy, bmesh, math
OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/arch.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
M = {n: bpy.data.materials.new(n) for n in ('frame', 'neon')}
B = {n: bmesh.new() for n in M}

def loft(bm, a, b):
    va = [bm.verts.new(p) for p in a]; vb = [bm.verts.new(p) for p in b]; k = len(a)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((va[i], va[j], vb[j], vb[i]))
    bm.faces.new(list(reversed(va))); bm.faces.new(vb)

def rect(cx, cy, w, d, z, ch=0.0):
    hw, hd = w / 2, d / 2
    if ch <= 0:
        return [(cx - hw, cy - hd, z), (cx + hw, cy - hd, z), (cx + hw, cy + hd, z), (cx - hw, cy + hd, z)]
    return [(cx - hw + ch, cy - hd, z), (cx + hw - ch, cy - hd, z), (cx + hw, cy - hd + ch, z), (cx + hw, cy + hd - ch, z),
            (cx + hw - ch, cy + hd, z), (cx - hw + ch, cy + hd, z), (cx - hw, cy + hd - ch, z), (cx - hw, cy - hd + ch, z)]

def box(bm, x0, y0, z0, x1, y1, z1):
    loft(bm, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])

for s in (-1, 1):
    cx = s * 14.7
    loft(B['frame'], rect(cx, 0, 1.6, 1.6, 0, 0.25), rect(cx, 0, 1.1, 1.1, 11.0, 0.2))   # avsmalnande stolpe
    loft(B['frame'], rect(cx, 0, 2.4, 2.4, 0, 0.35), rect(cx, 0, 1.9, 1.9, 0.6, 0.3))    # fot
    box(B['neon'], cx - s * 0.62 - 0.1, -0.16, 0.7, cx - s * 0.62 + 0.1, 0.16, 10.4)    # neon på insidan
# överliggare med avfasad undersida
prof = [(-15.6, 10.9), (-14.2, 10.4), (14.2, 10.4), (15.6, 10.9), (15.6, 11.9), (-15.6, 11.9)]
a = [B['frame'].verts.new((x, -0.8, z)) for x, z in prof]; b = [B['frame'].verts.new((x, 0.8, z)) for x, z in prof]
for i in range(len(prof)):
    j = (i + 1) % len(prof); B['frame'].faces.new((a[i], a[j], b[j], b[i]))
B['frame'].faces.new(list(reversed(a))); B['frame'].faces.new(b)
box(B['neon'], -14.1, -0.16, 10.22, 14.1, 0.16, 10.42)     # neon under överliggaren
for y in (-0.82, 0.82):
    box(B['neon'], -15.0, y - 0.03, 11.25, 15.0, y + 0.03, 11.45)  # tunn list fram/bak
# liten mittfena
loft(B['frame'], rect(0, 0, 4.0, 1.2, 11.9, 0.2), rect(0, 0, 1.6, 0.6, 12.8, 0.1))

me = bpy.data.meshes.new('arch'); allbm = bmesh.new(); mats = []
for n, bm in B.items():
    tmp = bpy.data.meshes.new('t'); bm.to_mesh(tmp); mats.append(n)
    for p in tmp.polygons: p.material_index = len(mats) - 1
    allbm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
bmesh.ops.recalc_face_normals(allbm, faces=allbm.faces); allbm.to_mesh(me)
for n in mats: me.materials.append(M[n])
ob = bpy.data.objects.new('arch', me); bpy.context.collection.objects.link(ob)
print('arch', len(me.polygons), [round(v, 2) for v in ob.dimensions])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=False, export_materials='EXPORT')
