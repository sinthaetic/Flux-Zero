"""Bygger ett FLUX ZERO-skepp i Blender (headless) och exporterar .glb.

Körs med: python build_ship.py <id> <ut.glb>
Koordinater: spelets (x sida, y upp, z bakåt; nos mot −z). I Blender: x, y=−z (nos +y), z=y.
Materialnamn används av spelet för att byta till egna PBR-material: paint, dark, trim, glass, accent, glow.
"""
import sys, math, random
import bpy, bmesh
from mathutils import Vector

SHIPS = {
    # id: (fuseW, podX, podW, podLen, fin, nose, tail)
    'vektor': dict(w=1.0, podX=1.25, pw=0.34, L=1.0, fin=1.0, N=1.0),
}


def mat(name, color, metal, rough, emit=None, emit_k=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_k
    return m


def sgn(v):
    return -1.0 if v < 0 else 1.0


def lerp(a, b, t):
    return a + (b - a) * t


def resample(rings, n):
    """Fler ringar genom mjuk interpolation mellan profilens punkter."""
    out = []
    m = len(rings) - 1
    for i in range(n):
        t = i / (n - 1) * m
        k = min(int(t), m - 1)
        u = t - k
        u = u * u * (3 - 2 * u)
        a, b = rings[k], rings[k + 1]
        out.append(tuple(lerp(a[j], b[j], u) for j in range(4)))
    return out


def loft(name, rings, cx, seg, e, material, panels=0, seed=1):
    rings = resample(rings, 3 * len(rings))
    bm = bmesh.new()
    grid = []
    for (z, hw, hh, cy) in rings:
        row = []
        for j in range(seg):
            a = j / seg * math.tau
            c, s = math.cos(a), math.sin(a)
            x = cx + hw * sgn(c) * abs(c) ** (2 / e)
            up = cy + hh * sgn(s) * abs(s) ** (2 / e)
            row.append(bm.verts.new((x, -z, up)))
        grid.append(row)
    for i in range(len(grid) - 1):
        for j in range(seg):
            a, b = grid[i][j], grid[i][(j + 1) % seg]
            c, d = grid[i + 1][(j + 1) % seg], grid[i + 1][j]
            try:
                bm.faces.new((a, d, c, b))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    if panels:
        rnd = random.Random(seed)
        bm.faces.ensure_lookup_table()
        cand = [f for f in bm.faces if f.normal.z > 0.35 and f.calc_area() > 0.002]
        rnd.shuffle(cand)
        pick = cand[: max(1, len(cand) * panels // 100)]
        bmesh.ops.inset_individual(bm, faces=pick, thickness=0.012, depth=-0.012, use_even_offset=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width = 0.01
    bev.segments = 2
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(35)
    return ob


def prism(name, pts, depth, y0, material):
    """Platt polygon (x,z i spelets koordinater) extruderad uppåt."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, -z, y0)) for x, z in pts]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    vv = [v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=vv, vec=(0, 0, depth))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width = 0.025
    bev.segments = 3
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(40)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def box(name, sx, sy, sz, x, y, z, material):
    """Låda: storlekar i spelets axlar, position i spelets koordinater."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sz
        v.co.z *= sy
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, -z, y)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width = min(sx, sy, sz) * 0.2
    bev.segments = 2
    return ob


def cyl(name, r1, r2, length, x, y, z, material, verts=24):
    """Cylinder längs z (bakåt), position i spelets koordinater."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r1, radius2=r2, depth=length)
    for v in bm.verts:
        v.co = Vector((v.co.x, v.co.z, v.co.y))  # axel z -> y (längs spelets z)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, -z, y)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def tube(name, pts, r, material, seg=8):
    """Slang längs en jämn kurva genom pts (spelets koordinater)."""
    from mathutils import Vector as V
    cur = [V((x, -z, y)) for x, y, z in pts]
    # Catmull-Rom-sampling
    samples = []
    for i in range(len(cur) - 1):
        p0 = cur[max(i - 1, 0)]; p1 = cur[i]; p2 = cur[i + 1]; p3 = cur[min(i + 2, len(cur) - 1)]
        for t in [k / 10 for k in range(10)]:
            t2, t3 = t * t, t * t * t
            samples.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    samples.append(cur[-1])
    bm = bmesh.new()
    rings = []
    for i, c in enumerate(samples):
        d = (samples[min(i + 1, len(samples) - 1)] - samples[max(i - 1, 0)]).normalized()
        a = d.cross(V((0, 0, 1)))
        if a.length < 1e-4:
            a = d.cross(V((1, 0, 0)))
        a.normalize()
        b2 = d.cross(a)
        rings.append([bm.verts.new(c + (a * math.cos(k / seg * math.tau) + b2 * math.sin(k / seg * math.tau)) * r) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def build(sid, out):
    P = SHIPS[sid]
    w, L, pw, px, fs, N = P['w'], P['L'], P['pw'], P['podX'], P['fin'], P['N']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    paint = mat('paint', (0.82, 0.86, 0.95), 0.55, 0.32)
    dark = mat('dark', (0.04, 0.05, 0.09), 0.75, 0.45)
    trim = mat('trim', (0.68, 0.72, 0.78), 1.0, 0.27)
    glass = mat('glass', (0.01, 0.04, 0.1), 1.0, 0.05)
    accent = mat('accent', (1.0, 0.17, 0.84), 0.0, 0.5, emit=(1.0, 0.17, 0.84), emit_k=3.0)
    glow = mat('glow', (0.1, 0.9, 1.0), 0.0, 0.5, emit=(0.1, 0.9, 1.0), emit_k=6.0)
    fin_m = mat('fin', (0.1, 0.9, 1.0), 0.35, 0.5)
    hose_dark = mat('hose', (0.08, 0.08, 0.1), 0.2, 0.7)
    hose_acc = mat('hoseacc', (0.85, 0.4, 0.1), 0.1, 0.6)
    objs = []

    # skrov
    fuse = loft('fuse', [
        (-3.0 * N, 0.02, 0.03, 0.17), (-2.7 * N, 0.1 * w, 0.07, 0.18), (-2.2 * N, 0.22 * w, 0.12, 0.2),
        (-1.2, 0.42 * w, 0.18, 0.21), (0.0, 0.58 * w, 0.22, 0.22), (1.3, 0.7 * w, 0.23, 0.22),
        (2.1, 0.6 * w, 0.21, 0.22), (2.3, 0.5 * w, 0.18, 0.22), (2.34, 0.02, 0.02, 0.22),
    ], 0, 28, 2.7, paint, panels=35, seed=3)
    objs.append(fuse)

    engines = []
    for s in (-1, 1):
        x = s * px
        pod = loft('pod', [
            (-1.95 * L, 0.03, 0.04, 0.2), (-1.7 * L, 0.45 * pw, 0.15, 0.21), (-1.2 * L, 0.8 * pw, 0.26, 0.23),
            (-0.4 * L, 0.98 * pw, 0.33, 0.24), (1.2 * L, pw, 0.35, 0.24), (2.0 * L, 0.92 * pw, 0.32, 0.24),
            (2.45 * L, 0.82 * pw, 0.29, 0.24), (2.5 * L, 0.03, 0.03, 0.24),
        ], x, 24, 2.7, paint, panels=30, seed=7 + s)
        objs.append(pod)
        # vinge/arm
        objs.append(prism('arm', [(s * 0.55 * w, -0.4), (x - s * pw * 0.8, -0.9 * L), (x - s * pw * 0.6, 1.8 * L), (s * 0.6 * w, 1.9)], 0.1, 0.12, paint))
        # munstycke
        objs.append(cyl('nozzle', pw * 0.88, pw * 0.72, 0.55, x, 0.24, 2.55 * L, trim))
        objs.append(cyl('nozzle_in', pw * 0.62, pw * 0.62, 0.3, x, 0.24, 2.76 * L, dark))
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=pw * 0.55, segments=24)
        me = bpy.data.meshes.new('disc')
        bm.to_mesh(me); bm.free()
        for v in me.vertices:
            v.co = Vector((v.co.x, 0, v.co.y))
        d = bpy.data.objects.new('disc', me)
        d.rotation_euler = (math.pi / 2, 0, 0)
        d.location = (x, -2.9 * L, 0.24)
        bpy.context.collection.objects.link(d)
        me.materials.append(glow)
        objs.append(d)
        for k in range(4):
            objs.append(box('vent', pw * 1.15, 0.025, 0.07, x, 0.6, (-1.1 + k * 0.17) * L, dark))
            objs.append(box('vent', pw * 1.0, 0.025, 0.07, x, 0.6, (1.0 + k * 0.2) * L, dark))
        objs.append(box('lamp', 0.07, 0.07, 0.1, x, 0.3, -1.85 * L, accent))
        # bränsletank och metallband
        objs.append(cyl('tank', pw * 0.42, pw * 0.42, 1.2 * L, x + s * pw * 1.18, 0.36, 1.25 * L, paint, 18))
        for dz in (-0.55, 0.55):
            objs.append(cyl('band', pw * 0.46, pw * 0.46, 0.08, x + s * pw * 1.18, 0.36, (1.25 + dz) * L, trim, 18))
        # slangar från skrov till podd
        x0, x1 = s * 0.62 * w, x - s * pw * 0.92
        for zz, m in ((0.15, hose_acc), (0.65, hose_dark)):
            objs.append(tube('hose', [(x0, 0.32, zz), ((x0 + x1) / 2, 0.64, zz + 0.08), (x1, 0.38, zz + 0.2)], 0.038, m, 8))
        objs.append(box('rail', 0.05, 0.09, 1.1 * L, x + s * pw * 0.98, 0.34, 0.2 * L, trim))
        # fena
        shape = [(x + s * pw * 0.3, 0.9 * L), (x + s * pw * 0.3, 2.4 * L), (x + s * pw * 0.3, 2.5 * L)]
        bm = bmesh.new()
        pts = [(0.9 * L, 0.0), (2.4 * L, 0.0), (2.5 * L, 0.55 * fs), (2.0 * L, 1.0 * fs)]
        vs = [bm.verts.new((x + s * pw * 0.3, -z, 0.45 + h)) for z, h in pts]
        f = bm.faces.new(vs)
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0.06, 0, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new('fin'); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('fin', me)
        bpy.context.collection.objects.link(ob)
        me.materials.append(fin_m)
        objs.append(ob)
        e = bpy.data.objects.new('engine_%d' % (1 if s > 0 else 0), None)
        e.location = (x, -2.85 * L, 0.24)
        bpy.context.collection.objects.link(e)
        engines.append(e)

    # kupé, ryggås, avgasrör
    objs.append(loft('canopy', [
        (-1.6, 0.02, 0.02, 0.38), (-1.2, 0.14 * w, 0.1, 0.4), (-0.5, 0.26 * w, 0.2, 0.43),
        (0.3, 0.28 * w, 0.22, 0.43), (0.85, 0.18 * w, 0.14, 0.41), (1.05, 0.02, 0.02, 0.4),
    ], 0, 20, 2.4, glass))
    objs.append(box('spine', 0.1 * w, 0.1, 2.2, 0, 0.5, 0.35, dark))
    for s in (-1, 1):
        objs.append(cyl('stack', 0.06, 0.07, 0.32, s * 0.16 * w, 0.62, 1.35, trim, 12))
        objs.append(box('canopy_rail', 0.03, 0.05, 1.5, s * 0.3 * w, 0.46, -0.1, trim))
    for ax, az, h in ((0.28 * w, 1.55, 0.95), (-0.2 * w, 1.75, 0.65)):
        objs.append(cyl('antenna', 0.012, 0.02, h, ax, 0.55 + h / 2, az, trim, 6))
        objs.append(box('antenna_tip', 0.05, 0.05, 0.05, ax, 0.55 + h, az, accent))
    objs.append(box('nose_strip', 0.05, 0.05, 1.6, 0, 0.43, -1.6, accent))

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, use_selection=False, export_cameras=False, export_lights=False)
    return len(objs)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    n = build(argv[0], argv[1])
    print('exported', argv[1], 'objects:', n)
