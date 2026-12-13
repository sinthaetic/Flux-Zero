"""FLUX ZERO – procedurella havsklippor (förhandsversion).
Skiktad sandsten, eroderad topp, vågskåra vid vattenlinjen, vertexfärger.
Modellens nederkant ligger WL m under vattenytan (z=0 är nederkant)."""
import bpy, bmesh, math, random
from mathutils import Vector, noise

WL = 5.0
import os
EMBER = os.environ.get('EMBER') == '1'
OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/' + ('rocks_ember.glb' if EMBER else 'rocks2.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)


def fbm(p, oct=4, lac=2.0, g=0.5):
    a, f, s = 1.0, 1.0, 0.0
    for _ in range(oct):
        s += a * noise.noise(p * f)
        a *= g
        f *= lac
    return s


def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def strata(z, h, seed):
    """Trappstegsprofil: hårdare skikt sticker ut, mjukare urgröps."""
    t = z / h + seed
    fr = t - math.floor(t)
    return smooth((fr - 0.15) / 0.25) * 0.6 + (1 - smooth((fr - 0.7) / 0.3)) * 0.4 - 0.5


def build(name, R, H, seed, outline_amp, outline_freq, top_amp, segs, rings, headland=False):
    rnd = random.Random(seed)
    off = Vector((rnd.uniform(0, 100), rnd.uniform(0, 100), rnd.uniform(0, 100)))
    layer_h = rnd.uniform(2.6, 4.2) * (1.3 if headland else 1.0)
    nlay = int(H * 1.6 / layer_h) + 3
    hard = [rnd.uniform(-1, 1) for _ in range(nlay)]
    lean = Vector((rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06)))
    tilt = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * (0.04 if headland else 0.12)

    # brottplan: konvex grundform av slumpade plan (kantiga klippväggar)
    nplanes = 14 if headland else 9
    planes = []
    for k in range(nplanes):
        phi = 2 * math.pi * (k + rnd.uniform(-0.3, 0.3)) / nplanes
        planes.append((phi, rnd.uniform(0.85, 1.12)))

    def base_r(th, z):
        best = 1e9
        for k, (phi, d) in enumerate(planes):
            # planen förskjuts lite skikt för skikt -> trappstegade väggar
            lay = int(z / (layer_h * 2.0) + k * 0.37)
            dd = d + 0.035 * math.sin(lay * 2.3 + k * 1.7)
            c = math.cos(th - phi)
            if c > 0.05:
                best = min(best, dd / c)
        best = min(best, 1.6)
        d = Vector((math.cos(th), math.sin(th), 0))
        return best * (1 + outline_amp * fbm(d * outline_freq + off, 3))

    def top_h(x, y):
        rr = math.hypot(x, y) / R
        dome = (1 - min(1, rr) ** 2) * (0.1 if headland else 0.06)
        t = H * (1 + dome) + x * tilt.x + y * tilt.y
        t += top_amp * fbm(Vector((x, y, 0)) * (0.02 if headland else 0.05) + off * 1.7, 4)
        return t

    def side_r(th, z, hc):
        d = Vector((math.cos(th), math.sin(th), 0))
        zt = z / hc
        taper = (1 - 0.15 * zt ** 1.5) if not headland else (1 - 0.06 * zt)
        r = R * base_r(th, z) * taper
        p = d * r
        # skikt: hårda skikt sticker ut med skarp kant, mjuka urgröps
        u = z / layer_h + 0.25 * fbm(p * 0.02 + off, 2)
        li = int(math.floor(u)); fr = u - li
        h = hard[li % nlay]
        prof = smooth(fr / 0.12) * (1 - smooth((fr - 0.8) / 0.2))
        r += R * 0.045 * (h * prof - 0.3 * (1 - prof))
        r += R * 0.035 * fbm(Vector((p.x * 0.06, p.y * 0.06, z * 0.03)) + off, 3)
        r += R * 0.012 * noise.noise(Vector((p.x * 0.35, p.y * 0.35, z * 0.25)) + off)
        # vågskåra
        r *= 1 - 0.12 * math.exp(-((z - WL - 1.0) / 2.0) ** 2)
        # lodräta sprickor
        gully = abs(noise.noise(Vector((th * 3.0, 0.0, z * 0.008)) + off))
        r *= 1 - 0.09 * smooth(1 - gully / 0.12)
        return d.x * r + lean.x * z, d.y * r + lean.y * z

    bm = bmesh.new()
    col = bm.loops.layers.color.new('Col')
    # kolumnvis topphöjd -> inga veck i kanten
    hcol = []
    for j in range(segs):
        th = 2 * math.pi * j / segs
        x, y = side_r(th, H, H)
        hcol.append(top_h(x, y) - (1.5 if headland else 1.0))
    grid = []
    for i in range(rings + 1):
        row = []
        for j in range(segs):
            th = 2 * math.pi * j / segs
            z = hcol[j] * i / rings
            x, y = side_r(th, z, hcol[j])
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    top_row = grid[-1]
    nin = 10 if headland else 6
    cx = sum(v.co.x for v in top_row) / segs
    cy = sum(v.co.y for v in top_row) / segs
    for k in range(1, nin + 1):
        s = 1 - k / (nin + 1)
        row = []
        for v0 in top_row:
            x = cx + (v0.co.x - cx) * s
            y = cy + (v0.co.y - cy) * s
            e = smooth(k / 2.0)
            row.append(bm.verts.new((x, y, v0.co.z * (1 - e) + top_h(x, y) * e)))
        grid.append(row)
    centre = bm.verts.new((cx, cy, top_h(cx, cy)))
    for i in range(len(grid) - 1):
        a, b = grid[i], grid[i + 1]
        for j in range(segs):
            j2 = (j + 1) % segs
            bm.faces.new((a[j], a[j2], b[j2], b[j]))
    last = grid[-1]
    for j in range(segs):
        bm.faces.new((last[j], last[(j + 1) % segs], centre))
    bm.faces.new(list(reversed(grid[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()

    # vertexfärger
    sand = [Vector(c) for c in ((0.62, 0.43, 0.30), (0.70, 0.52, 0.36), (0.52, 0.36, 0.27), (0.68, 0.53, 0.39), (0.58, 0.40, 0.31))]
    wet = Vector((0.16, 0.14, 0.12))
    algae = Vector((0.13, 0.17, 0.11))
    grass = Vector((0.30, 0.38, 0.16))
    grass2 = Vector((0.42, 0.42, 0.20))
    if EMBER:
        # Glödklyftan: mörk röd/violett sten, sotig lav i stället för gräs
        sand = [Vector(c) for c in ((0.34, 0.15, 0.13), (0.44, 0.2, 0.15), (0.27, 0.12, 0.14), (0.5, 0.27, 0.19), (0.31, 0.15, 0.17))]
        wet = Vector((0.08, 0.05, 0.06))
        algae = Vector((0.07, 0.05, 0.05))
        grass = Vector((0.16, 0.1, 0.12))
        grass2 = Vector((0.24, 0.12, 0.1))
    for f in bm.faces:
        for lp in f.loops:
            v = lp.vert
            p = v.co
            n = v.normal
            band = int(math.floor(p.z / layer_h + 0.25 * fbm(p * 0.02 + off, 2)))
            c = sand[band % len(sand)].copy()
            c *= 0.85 + 0.3 * (0.5 + 0.5 * fbm(p * 0.12 + off, 3))
            # urgröpta partier mörkare (enkel ocklusion): inåt från medelradien
            cav = 0.5 + 0.5 * noise.noise(Vector((p.x * 0.05, p.y * 0.05, p.z * 0.02)) + off)
            c *= 0.75 + 0.35 * cav
            # rinnspår (mörka lodräta stråk)
            streak = noise.noise(Vector((p.x * 0.4, p.y * 0.4, p.z * 0.01)) + off * 0.3)
            if streak > 0.35:
                c *= 0.78
            # tidvattenzon
            wz = p.z - WL
            if wz < 3.5:
                t = smooth((3.5 - wz) / 3.5)
                c = c.lerp(algae if wz < 1.2 else wet, t)
            # gräs/lav på plana ytor högt upp
            if n.z > 0.55 and p.z > H * 0.7:
                g = smooth((n.z - 0.55) / 0.25) * (0.9 if headland else 0.55)
                gc = grass.lerp(grass2, 0.5 + 0.5 * noise.noise(p * 0.07 + off))
                c = c.lerp(gc, g)
            em = 0.0
            if EMBER and p.z > WL + 1.5:
                th = math.atan2(p.y, p.x)
                gl = abs(noise.noise(Vector((th * 3.0, 0.0, p.z * 0.008)) + off))
                em = smooth(1 - gl / 0.032) * smooth((noise.noise(Vector((th * 1.3, 5.0, p.z * 0.015)) + off) + 0.05) / 0.2)
                # glödande skiktfogar
                u = p.z / layer_h + 0.25 * fbm(p * 0.02 + off, 2)
                fr = u - math.floor(u)
                seam = smooth((fr - 0.93) / 0.04) * smooth((noise.noise(p * 0.025 + off) - 0.2) / 0.2) * 0.85
                em = max(em, seam)
                # tunna sprickor
                cr = abs(noise.noise(p * 0.09 + off * 2.0))
                
                em *= smooth((H * 1.05 - p.z) / 6)
                if em > 0.05:
                    c = c.lerp(Vector((0.9, 0.35, 0.08)), em * 0.6)
            lp[col] = (max(0, c.x), max(0, c.y), max(0, c.z), 1.0 - em)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ca = me.color_attributes['Col']
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = list(me.color_attributes).index(ca)
    print('col', ca.domain, ca.data_type, tuple(round(x, 2) for x in ca.data[100].color))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    # prestanda: förenkla (behåller formen och vertexfärgerna)
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = float(os.environ.get('DEC', '0.3'))
    mat = bpy.data.materials.new('fz_rock_' + name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.92
    me.materials.append(mat)
    print(name, len(me.vertices), len(me.polygons), [round(x, 1) for x in ob.dimensions])
    return ob


build('headland', 80, 50, 11, 0.25, 1.3, 7, 180, 70, headland=True)
build('stack_a', 14, 44, 21, 0.08, 1.6, 3, 80, 60)
build('stack_b', 21, 58, 31, 0.1, 1.4, 4, 96, 76)
build('stack_c', 17, 50, 41, 0.1, 1.8, 3.5, 84, 66)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='ACTIVE')
