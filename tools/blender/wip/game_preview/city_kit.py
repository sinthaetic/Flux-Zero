"""FLUX ZERO – skyskrapssats för Neonstaden (förhandsversion).
Varje byggnad: nod 'bld_x' med två material: 'facade' (fönster ritas i spelets shader
utifrån världskoordinater) och 'neon' (självlysande lister, färgas per instans).
Designmått: fotavtryck ~30x30 m, nederkant z=0."""
import bpy, bmesh, math

OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/city.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)


def outline(w, d, ch):
    hw, hd = w / 2, d / 2
    if ch <= 0:
        return [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
    c = min(ch, hw * 0.9, hd * 0.9)
    return [(-hw + c, -hd), (hw - c, -hd), (hw, -hd + c), (hw, hd - c), (hw - c, hd), (-hw + c, hd), (-hw, hd - c), (-hw, -hd + c)]


def ngon(n, r):
    return [(r * math.cos(2 * math.pi * (i + 0.5) / n), r * math.sin(2 * math.pi * (i + 0.5) / n)) for i in range(n)]


def prism(bm, pts, z0, z1, cx=0.0, cy=0.0, top=True):
    lo = [bm.verts.new((x + cx, y + cy, z0)) for x, y in pts]
    hi = [bm.verts.new((x + cx, y + cy, z1)) for x, y in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    if top:
        bm.faces.new(hi)


def box(bm, x0, y0, z0, x1, y1, z1, top=True):
    prism(bm, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, top=top)
    # undersida (syns vid utskjutande delar)
    bm.faces.new([bm.verts.new(p) for p in ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0))])


def grow(pts, o):
    out = []
    for x, y in pts:
        l = math.hypot(x, y) or 1
        out.append((x + x / l * o, y + y / l * o))
    return out


def ring(bm, pts, z, h=0.7, o=0.35, cx=0.0, cy=0.0):
    prism(bm, grow(pts, o), z - h / 2, z + h / 2, cx, cy)


def corner_strips(bm, pts, z0, z1, wdt=0.6, o=0.3, cx=0.0, cy=0.0, every=1):
    for k, (x, y) in enumerate(pts):
        if k % every:
            continue
        l = math.hypot(x, y) or 1
        px, py = x + x / l * o + cx, y + y / l * o + cy
        box(bm, px - wdt / 2, py - wdt / 2, z0, px + wdt / 2, py + wdt / 2, z1)


def finish(name, fac, neon):
    me = bpy.data.meshes.new(name)
    allbm = bmesh.new()
    for i, b in enumerate((fac, neon)):
        tmp = bpy.data.meshes.new('t')
        b.to_mesh(tmp)
        for p in tmp.polygons:
            p.material_index = i
        allbm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bmesh.ops.recalc_face_normals(allbm, faces=allbm.faces)
    allbm.to_mesh(me)
    me.materials.append(MAT_F)
    me.materials.append(MAT_N)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    print(name, len(me.polygons), [round(v, 1) for v in ob.dimensions])
    return ob


MAT_F = bpy.data.materials.new('facade')
MAT_F.diffuse_color = (0.05, 0.06, 0.09, 1)
MAT_N = bpy.data.materials.new('neon')
MAT_N.diffuse_color = (1, 1, 1, 1)

# A – avtrappat torn med krona och antenn
f, n = bmesh.new(), bmesh.new()
o1, o2, o3 = outline(30, 30, 3.5), outline(24, 24, 3), outline(16, 16, 2.5)
prism(f, o1, 0, 140); prism(f, o2, 140, 200); prism(f, o3, 200, 228)
prism(f, outline(9, 9, 1.5), 228, 238)
prism(f, ngon(6, 0.9), 238, 278)
ring(n, o1, 140); ring(n, o2, 200); ring(n, o3, 228); ring(n, o3, 214, 0.4)
corner_strips(n, o1, 2, 138, every=2)
corner_strips(n, o2, 142, 198, every=2)
prism(n, ngon(6, 1.4), 276, 279)
finish('bld_a', f, n)

# B – smalt åttkantigt torn med ringar och spira
f, n = bmesh.new(), bmesh.new()
o = outline(30, 30, 8.5)
prism(f, o, 0, 270)
prism(f, outline(22, 22, 6.5), 270, 286)
prism(f, ngon(8, 3.0), 286, 300)
prism(f, ngon(6, 0.7), 300, 336)
for z in range(45, 270, 45):
    ring(n, o, z, 0.6, 0.3)
ring(n, outline(22, 22, 6.5), 278, 1.2, 0.4)
corner_strips(n, o, 2, 268, 0.5, 0.25, every=4)
prism(n, ngon(6, 1.2), 333, 337)
finish('bld_b', f, n)

# C – låg bred kropp med takmaskiner och skyltram
f, n = bmesh.new(), bmesh.new()
o = outline(30, 30, 0)
prism(f, o, 0, 96)
box(f, -12, -10, 96, -2, 4, 104)
box(f, 3, -12, 96, 12, -3, 101)
prism(f, ngon(10, 3.2), 96, 106, 8, 7)
box(f, -13.5, 9, 96, 13.5, 10, 116)            # skylttavla (fasad)
box(n, -14, 8.6, 115.5, 14, 10.4, 116.6)       # neonram
box(n, -14, 8.6, 96, 14, 10.4, 97)
box(n, -14.5, 8.6, 96, -13.5, 10.4, 116.6)
box(n, 13.5, 8.6, 96, 14.5, 10.4, 116.6)
ring(n, o, 96, 0.8, 0.3)
for x in (-9, 0, 9):
    box(n, x - 0.4, -15.4, 4, x + 0.4, -15.1, 92)
finish('bld_c', f, n)

# D – tvillingtorn med gångbro
f, n = bmesh.new(), bmesh.new()
oa, ob_ = outline(12, 30, 2), outline(12, 30, 2)
prism(f, oa, 0, 222, -8.5, 0); prism(f, ob_, 0, 188, 8.5, 0)
prism(f, outline(7, 18, 1.5), 222, 232, -8.5, 0)
box(f, -2.6, -6, 118, 2.6, 6, 127)
box(f, -2.6, -4, 156, 2.6, 4, 162)
ring(n, oa, 222, 0.7, 0.3, -8.5, 0); ring(n, ob_, 188, 0.7, 0.3, 8.5, 0)
box(n, -2.6, -6.3, 117.6, 2.6, 6.3, 118.3); box(n, -2.6, -6.3, 126.7, 2.6, 6.3, 127.4)
box(n, -2.6, -4.3, 155.7, 2.6, 4.3, 156.3)
corner_strips(n, oa, 2, 220, 0.5, 0.25, -8.5, 0, every=4)
corner_strips(n, ob_, 2, 186, 0.5, 0.25, 8.5, 0, every=4)
finish('bld_d', f, n)

# E – trappstegad megablock
f, n = bmesh.new(), bmesh.new()
z = 0
for k, w in enumerate((30, 27, 24, 20, 16, 12)):
    h = 46 if k == 0 else 38
    oo = outline(w, w, 1.5 + k * 0.4)
    prism(f, oo, z, z + h)
    z += h
    ring(n, oo, z, 0.8, 0.4)
prism(f, ngon(6, 1.0), z, z + 30)
prism(n, ngon(6, 1.6), z + 28, z + 31)
corner_strips(n, outline(30, 30, 1.5), 2, 44, every=2)
finish('bld_e', f, n)

# F – utkragad topp med fenor
f, n = bmesh.new(), bmesh.new()
lo = outline(24, 24, 0)
prism(f, lo, 0, 160, -3, 0)
box(f, -15, -13, 160, 15, 15, 222)
box(f, -6, -6, 222, 6, 6, 232)
for x in (-12, -6, 0, 6):
    box(f, x - 0.5, -16.5, 4, x + 0.5, -15, 158)
box(n, -15.3, -13.3, 159.4, 15.3, -12.7, 160.2)
box(n, 14.7, -13.3, 159.4, 15.3, 15.3, 160.2)
ring(n, outline(30, 28, 0), 222, 0.7, 0.35, 0, 1)
box(n, -15.4, -13.4, 162, -14.8, -12.8, 220)
box(n, 14.8, -13.4, 162, 15.4, -12.8, 220)
finish('bld_f', f, n)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=False, export_materials='EXPORT')
