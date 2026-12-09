"""FLUX ZERO – skeppsbyggare för Blender (headless via `pip install bpy`).

Körs: python build_ship.py <id|all> <ut-katalog-eller-fil>
Koordinater (spelets): x sida, y upp, z bakåt (nos mot −z). I Blender: (x, −z, y).
Materialnamn som spelet byter ut: paint, dark, trim, glass, accent, glow, hose, hoseacc, cloth, fin.
Formspråk (gemensamt): tjocka matta plåtar, tankar/canisters, slangar, stag, tyg och en enda accent.
"""
import sys, math, random
import bpy, bmesh
from mathutils import Vector as V

TAU = math.tau


# ---------------------------------------------------------------- material
def mat(name, color, metal, rough, emit=None, k=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = k
    return m


class Kit:
    def __init__(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.paint = mat('paint', (0.8, 0.8, 0.78), 0.3, 0.5)
        self.dark = mat('dark', (0.04, 0.05, 0.08), 0.7, 0.45)
        self.trim = mat('trim', (0.68, 0.72, 0.78), 1.0, 0.27)
        self.glass = mat('glass', (0.01, 0.04, 0.1), 1.0, 0.05)
        self.accent = mat('accent', (1, 0.17, 0.84), 0, 0.5, (1, 0.17, 0.84), 3.0)
        self.glow = mat('glow', (0.1, 0.9, 1), 0, 0.5, (0.1, 0.9, 1), 6.0)
        self.hose = mat('hose', (0.08, 0.08, 0.1), 0.2, 0.7)
        self.hoseacc = mat('hoseacc', (0.85, 0.4, 0.1), 0.1, 0.6)
        self.cloth = mat('cloth', (0.5, 0.45, 0.35), 0.0, 0.95)
        self.fin = mat('fin', (0.1, 0.9, 1), 0.35, 0.5)
        self.objs = []
        self.engines = 0

    def link(self, ob, material):
        bpy.context.collection.objects.link(ob)
        ob.data.materials.append(material)
        for p in ob.data.polygons:
            p.use_smooth = True
        self.objs.append(ob)
        return ob

    # ----- primitiver (spelets koordinater) -----
    def loft(self, rings, cx=0.0, material=None, seg=24, e=2.7, panels=0, seed=1, z=0.0):
        """Ringar (z, halvbredd, halvhöjd, centrumhöjd) → mjukt rundad kropp."""
        rings = self._resample(rings, 3 * len(rings))
        bm = bmesh.new()
        grid = []
        for (zz, hw, hh, cy) in rings:
            row = []
            for j in range(seg):
                a = j / seg * TAU
                c, s = math.cos(a), math.sin(a)
                sg = lambda v: -1.0 if v < 0 else 1.0
                row.append(bm.verts.new((cx + hw * sg(c) * abs(c) ** (2 / e), -(zz + z), cy + hh * sg(s) * abs(s) ** (2 / e))))
            grid.append(row)
        for i in range(len(grid) - 1):
            for j in range(seg):
                try:
                    bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][(j + 1) % seg], grid[i][(j + 1) % seg]))
                except ValueError:
                    pass
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
        if panels:
            rnd = random.Random(seed)
            bm.faces.ensure_lookup_table()
            cand = [f for f in bm.faces if f.normal.z > 0.3 and f.calc_area() > 0.002]
            rnd.shuffle(cand)
            pick = cand[: max(1, len(cand) * panels // 100)]
            bmesh.ops.inset_individual(bm, faces=pick, thickness=0.012, depth=-0.012, use_even_offset=True)
        me = bpy.data.meshes.new('loft')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('loft', me)
        self._bevel(ob, 0.01, 2, 35)
        return self.link(ob, material or self.paint)

    @staticmethod
    def _resample(rings, n):
        out = []
        m = len(rings) - 1
        for i in range(n):
            t = i / (n - 1) * m
            k = min(int(t), m - 1)
            u = t - k
            u = u * u * (3 - 2 * u)
            a, b = rings[k], rings[k + 1]
            out.append(tuple(a[j] + (b[j] - a[j]) * u for j in range(4)))
        return out

    @staticmethod
    def _bevel(ob, w, seg, ang):
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = w
        b.segments = seg
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(ang)

    def slab(self, pts, depth, y0=0.0, material=None, bevel=0.025):
        """Platt plåt: polygon (x,z) extruderad uppåt."""
        bm = bmesh.new()
        vs = [bm.verts.new((x, -z, y0)) for x, z in pts]
        f = bm.faces.new(vs)
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, depth))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new('slab')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('slab', me)
        self._bevel(ob, bevel, 3, 40)
        return self.link(ob, material or self.paint)

    def fin_side(self, pts_zy, x=0.0, thick=0.07, material=None):
        """Fena med sidoprofil: polygon (z, y) extruderad i sidled."""
        bm = bmesh.new()
        vs = [bm.verts.new((x - thick / 2, -z, y)) for z, y in pts_zy]
        f = bm.faces.new(vs)
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(thick, 0, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new('fin')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('fin', me)
        self._bevel(ob, 0.012, 2, 40)
        return self.link(ob, material or self.fin)

    def box(self, sx, sy, sz, x, y, z, material=None, rot=(0, 0, 0), bevel=0.2):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sz
            v.co.z *= sy
        me = bpy.data.meshes.new('box')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('box', me)
        ob.location = (x, -z, y)
        ob.rotation_euler = (rot[0], rot[2], rot[1])
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = min(sx, sy, sz) * bevel
        b.segments = 2
        return self.link(ob, material or self.dark)

    def cyl(self, r1, r2, length, x, y, z, material=None, axis='z', verts=22, rot=0.0):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r1, radius2=r2, depth=length)
        for v in bm.verts:
            c = v.co
            if axis == 'z':
                v.co = V((c.x, c.z, c.y))
            elif axis == 'x':
                v.co = V((c.z, c.x, c.y))
            # 'y' = standard (bpy z)
        me = bpy.data.meshes.new('cyl')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('cyl', me)
        ob.location = (x, -z, y)
        if rot:
            ob.rotation_euler = (0, rot if axis == 'y' else 0, 0) if axis != 'z' else (0, 0, rot)
        return self.link(ob, material or self.paint)

    def tube(self, pts, r, material=None, seg=8):
        cur = [V((x, -z, y)) for x, y, z in pts]
        sam = []
        for i in range(len(cur) - 1):
            p0, p1, p2, p3 = cur[max(i - 1, 0)], cur[i], cur[i + 1], cur[min(i + 2, len(cur) - 1)]
            for k in range(10):
                t = k / 10
                sam.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
        sam.append(cur[-1])
        bm = bmesh.new()
        rings = []
        for i, c in enumerate(sam):
            d = (sam[min(i + 1, len(sam) - 1)] - sam[max(i - 1, 0)]).normalized()
            a = d.cross(V((0, 0, 1)))
            if a.length < 1e-4:
                a = d.cross(V((1, 0, 0)))
            a.normalize()
            b = d.cross(a)
            rings.append([bm.verts.new(c + (a * math.cos(k / seg * TAU) + b * math.sin(k / seg * TAU)) * r) for k in range(seg)])
        for i in range(len(rings) - 1):
            for k in range(seg):
                bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new('tube')
        bm.to_mesh(me)
        bm.free()
        return self.link(bpy.data.objects.new('tube', me), material or self.hose)

    def rod(self, p0, p1, r, material=None):
        """Rak stång mellan två punkter (stag)."""
        return self.tube([p0, tuple((a + b) / 2 for a, b in zip(p0, p1)), p1], r, material or self.trim, 6)

    def ribs(self, x, y, z, r, length, n, material=None, ratio=1.0):
        """Ribbad segmentkropp längs z."""
        step = length / n
        for i in range(n):
            rr = r * (1 + 0.06 * math.sin(i / max(n - 1, 1) * math.pi))
            self.cyl(rr * ratio, rr, step * 0.9, x, y, z - length / 2 + step * (i + 0.5), material or self.paint, 'z', 22)

    def engine(self, x, y, z, r):
        """Munstycke: metallkrage, mörk insida och glödande skiva. Registrerar motorpunkt."""
        self.cyl(r * 0.95, r * 0.78, r * 1.1, x, y, z, self.trim, 'z', 26)
        self.cyl(r * 0.66, r * 0.66, r * 0.7, x, y, z + r * 0.35, self.dark, 'z', 22)
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=r * 0.58, segments=22)
        me = bpy.data.meshes.new('disc')
        bm.to_mesh(me)
        bm.free()
        for v in me.vertices:
            v.co = V((v.co.x, 0, v.co.y))
        d = bpy.data.objects.new('disc', me)
        d.rotation_euler = (math.pi / 2, 0, 0)
        d.location = (x, -(z + r * 0.72), y)
        self.link(d, self.glow)
        e = bpy.data.objects.new('engine_%d' % self.engines, None)
        e.location = (x, -(z + r * 0.78), y)
        bpy.context.collection.objects.link(e)
        self.engines += 1

    def mirror(self, fn):
        for s in (-1, 1):
            fn(s)

    def vents(self, x, y, z, w, n=4, material=None):
        for k in range(n):
            self.box(w, 0.025, 0.07, x, y, z + k * 0.17, material or self.dark)

    def export(self, out):
        bpy.ops.object.select_all(action='DESELECT')
        for o in self.objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.objs[0]
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_cameras=False, export_lights=False)


# ---------------------------------------------------------------- skepp
def vektor(k):
    """Hjälmen: kompakt, bulbös kropp med visir och två stora luftfilter som motorer."""
    k.loft([(-2.6, 0.04, 0.05, 0.32), (-2.2, 0.42, 0.3, 0.36), (-1.4, 0.82, 0.46, 0.4), (-0.2, 0.98, 0.54, 0.42), (1.2, 0.92, 0.5, 0.4), (2.0, 0.7, 0.4, 0.36), (2.25, 0.05, 0.05, 0.36)], panels=40, seed=2)
    k.loft([(-2.1, 0.03, 0.03, 0.6), (-1.6, 0.5, 0.16, 0.66), (-0.8, 0.62, 0.2, 0.72), (0.0, 0.55, 0.16, 0.7), (0.4, 0.03, 0.03, 0.66)], material=k.glass, seg=18, e=2.4)
    def side(s):
        x = s * 1.5
        k.cyl(0.46, 0.46, 2.0, x, 0.38, 0.7, k.paint, 'z', 26)
        k.cyl(0.5, 0.5, 0.09, x, 0.38, -0.3, k.trim, 'z', 26)
        k.cyl(0.5, 0.5, 0.09, x, 0.38, 1.7, k.trim, 'z', 26)
        k.cyl(0.4, 0.4, 0.1, x, 0.38, -0.32, k.dark, 'z', 22)  # luftgaller
        k.engine(x, 0.38, 1.95, 0.4)
        k.rod((s * 0.85, 0.35, -0.2), (x - s * 0.3, 0.5, -0.1), 0.05, k.trim)
        k.tube([(s * 0.9, 0.45, 0.6), (s * 1.15, 0.8, 0.5), (x - s * 0.2, 0.62, 0.9)], 0.04, k.hoseacc)
        k.tube([(s * 0.9, 0.35, 1.1), (s * 1.15, 0.7, 1.0), (x - s * 0.2, 0.58, 1.3)], 0.04, k.hose)
        k.box(0.08, 0.08, 0.12, s * 0.3, 0.52, -2.0, k.accent)
    k.mirror(side)
    k.fin_side([(1.1, 0.8), (2.35, 0.8), (2.25, 1.55), (1.8, 1.5)], 0, 0.14)
    k.cyl(0.012, 0.02, 0.9, 0.3, 1.0, 1.5, k.trim, 'y', 6)
    k.vents(0, 0.97, -0.3, 0.9, 5)


def kestrel(k):
    """Nålen: lång smal dart med stora svepande vingplåtar, V-stjärt och trippelmotor."""
    k.loft([(-3.9, 0.02, 0.03, 0.2), (-3.2, 0.1, 0.1, 0.22), (-2.0, 0.22, 0.17, 0.24), (-0.4, 0.3, 0.22, 0.26), (1.2, 0.32, 0.24, 0.26), (2.2, 0.26, 0.2, 0.24), (2.5, 0.03, 0.03, 0.24)], panels=35, seed=5)
    k.loft([(-1.3, 0.03, 0.03, 0.4), (-0.9, 0.15, 0.1, 0.44), (-0.1, 0.2, 0.18, 0.5), (0.7, 0.14, 0.1, 0.46), (1.0, 0.02, 0.02, 0.42)], material=k.glass, seg=16, e=2.3)
    def wing(s):
        k.slab([(s * 0.2, -0.3), (s * 2.7, 1.5), (s * 2.55, 1.95), (s * 0.28, 1.75)], 0.1, 0.16, k.paint, 0.03)
        k.slab([(s * 0.2, -1.2), (s * 1.1, -0.5), (s * 1.05, -0.2), (s * 0.22, -0.7)], 0.07, 0.2, k.paint, 0.02)  # canard
        k.box(0.06, 0.06, 0.5, s * 2.62, 0.22, 1.72, k.accent)
        k.rod((s * 0.35, 0.18, 0.6), (s * 1.6, 0.05, 0.9), 0.03, k.trim)
        k.rod((s * 0.3, 0.45, 1.8), (s * 0.95, 1.15, 2.35), 0.0, k.trim)
        k.slab([(s * 0.3, 1.6), (s * 0.95, 2.45), (s * 0.85, 2.7), (s * 0.28, 2.1)], 0.05, 0.28, k.fin, 0.015)
    k.mirror(wing)
    k.fin_side([(1.2, 0.4), (2.5, 0.4), (2.4, 1.6), (1.9, 1.7)], 0, 0.08)
    for (ex, ey) in ((0, 0.24), (-0.34, 0.2), (0.34, 0.2)):
        k.engine(ex, ey, 2.55, 0.17 if ex == 0 else 0.13)
    k.vents(0, 0.5, 0.3, 0.3, 5)
    k.tube([(-0.2, 0.46, -1.8), (-0.15, 0.5, -0.6), (-0.1, 0.5, 0.4)], 0.025, k.hoseacc, 6)
    k.box(0.05, 0.05, 1.4, 0, 0.42, -1.9, k.accent)


def bastion(k):
    """Kravlaren: bred låg pansarkropp, fyra motorer på rad, tygpresenning och hydraulstag."""
    k.loft([(-2.2, 0.5, 0.2, 0.28), (-1.9, 1.3, 0.3, 0.32), (-0.8, 1.7, 0.36, 0.34), (1.0, 1.75, 0.38, 0.34), (2.0, 1.55, 0.34, 0.32), (2.25, 0.4, 0.15, 0.3)], panels=45, seed=9, e=3.2)
    k.loft([(-1.9, 0.02, 0.03, 0.52), (-1.3, 0.8, 0.12, 0.56), (-0.4, 0.95, 0.15, 0.58), (-0.1, 0.03, 0.03, 0.56)], material=k.glass, seg=16, e=3)
    k.loft([(0.2, 0.2, 0.05, 0.6), (0.7, 1.35, 0.3, 0.7), (1.4, 1.5, 0.34, 0.72), (2.1, 1.3, 0.22, 0.6), (2.25, 0.2, 0.05, 0.55)], material=k.cloth, seg=18, e=2.0)
    k.box(3.0, 0.2, 0.28, 0, 0.22, -2.3, k.trim)
    k.box(2.0, 0.07, 0.2, 0, 0.36, -2.3, k.accent)
    for x in (-1.1, -0.37, 0.37, 1.1):
        k.engine(x, 0.34, 2.25, 0.3)
    def side(s):
        k.box(0.9, 0.2, 1.7, s * 1.15, 0.64, -0.3, k.dark)
        k.rod((s * 1.7, 0.2, -1.2), (s * 1.95, 0.8, -0.6), 0.05, k.trim)
        k.rod((s * 1.7, 0.2, 0.8), (s * 1.95, 0.85, 0.3), 0.05, k.trim)
        k.cyl(0.26, 0.26, 1.1, s * 1.9, 0.4, 0.0, k.paint, 'z', 18)
        k.tube([(s * 1.6, 0.5, 0.5), (s * 1.75, 0.9, 0.7), (s * 1.0, 0.8, 1.2)], 0.04, k.hoseacc)
    k.mirror(side)
    k.vents(-0.5, 0.66, -0.8, 1.0, 4)
    k.cyl(0.012, 0.02, 1.0, -1.2, 1.2, 1.7, k.trim, 'y', 6)


def shard(k):
    """Slandet: smal ryggrad, bulbös cockpit och två par bladvingar kring en enda stor motor."""
    k.loft([(-3.3, 0.02, 0.03, 0.22), (-2.5, 0.1, 0.1, 0.24), (-1.0, 0.16, 0.14, 0.26), (1.0, 0.2, 0.16, 0.27), (2.2, 0.28, 0.2, 0.27), (2.45, 0.05, 0.05, 0.27)], panels=30, seed=4)
    k.loft([(-1.7, 0.04, 0.04, 0.34), (-1.2, 0.34, 0.26, 0.4), (-0.4, 0.42, 0.32, 0.42), (0.4, 0.3, 0.24, 0.4), (0.7, 0.04, 0.04, 0.36)], panels=40, seed=6)
    k.loft([(-1.3, 0.03, 0.03, 0.58), (-0.9, 0.2, 0.14, 0.62), (-0.2, 0.22, 0.18, 0.66), (0.35, 0.12, 0.08, 0.6), (0.5, 0.02, 0.02, 0.58)], material=k.glass, seg=16, e=2.4)
    def blades(s):
        k.slab([(s * 0.3, -0.5), (s * 2.5, -1.3), (s * 2.55, -1.05), (s * 0.35, 0.1)], 0.05, 0.28, k.paint, 0.015)
        k.slab([(s * 0.3, 0.9), (s * 2.7, 1.9), (s * 2.6, 2.2), (s * 0.35, 1.6)], 0.05, 0.22, k.paint, 0.015)
        k.box(0.04, 0.05, 0.9, s * 2.45, 0.3, -1.1, k.accent, rot=(0, 0.35 * s, 0))
        k.box(0.04, 0.05, 0.6, s * 2.6, 0.24, 2.0, k.accent)
        k.rod((s * 0.3, 0.25, -0.2), (s * 1.6, 0.3, -0.85), 0.025, k.trim)
        k.cyl(0.14, 0.14, 0.8, s * 0.78, 0.26, 1.4, k.trim, 'z', 14)
        k.engine(s * 0.78, 0.26, 1.85, 0.14)
        k.tube([(s * 0.2, 0.3, 0.8), (s * 0.5, 0.5, 1.0), (s * 0.75, 0.38, 1.2)], 0.03, k.hoseacc, 6)
    k.mirror(blades)
    k.engine(0, 0.27, 2.45, 0.38)
    k.fin_side([(1.2, 0.35), (2.4, 0.35), (2.3, 1.2), (1.8, 1.1)], 0, 0.06)
    k.vents(0, 0.7, 0.5, 0.18, 6)


def corvid(k):
    """Rovfågeln: flygande vinge med bulb, lång stingerstjärt och nedhängande stag."""
    k.slab([(0, -2.0), (0.7, -1.3), (2.4, 1.0), (2.2, 1.35), (1.3, 1.1), (0.7, 1.7), (0.35, 1.45), (-0.35, 1.45), (-0.7, 1.7), (-1.3, 1.1), (-2.2, 1.35), (-2.4, 1.0), (-0.7, -1.3)], 0.14, 0.1, k.paint, 0.04)
    k.loft([(-2.7, 0.03, 0.04, 0.34), (-2.1, 0.3, 0.2, 0.36), (-1.0, 0.55, 0.3, 0.4), (0.4, 0.58, 0.3, 0.4), (1.4, 0.42, 0.24, 0.36), (2.3, 0.14, 0.12, 0.3), (3.2, 0.06, 0.06, 0.28), (3.4, 0.02, 0.02, 0.28)], panels=35, seed=11)
    k.loft([(-1.9, 0.03, 0.03, 0.56), (-1.4, 0.2, 0.12, 0.6), (-0.7, 0.26, 0.18, 0.66), (-0.1, 0.14, 0.08, 0.6), (0.0, 0.02, 0.02, 0.58)], material=k.glass, seg=16, e=2.3)
    k.box(0.14, 0.14, 0.14, 0, 0.34, -2.35, k.glow)
    def s_(s):
        k.engine(s * 0.7, 0.26, 1.55, 0.26)
        k.rod((s * 2.2, 0.16, 1.1), (s * 2.35, -0.35, 0.8), 0.04, k.trim)
        k.rod((s * 1.5, 0.12, 0.6), (s * 1.62, -0.38, 0.4), 0.04, k.trim)
        k.box(0.08, 0.08, 0.5, s * 2.25, 0.26, 1.1, k.accent)
        k.rod((s * 0.5, 0.5, -1.2), (s * 1.9, 0.18, -0.2), 0.03, k.trim)
        k.tube([(s * 0.3, 0.5, 0.2), (s * 0.5, 0.8, 0.4), (s * 0.45, 0.55, 1.0)], 0.04, k.hoseacc)
    k.mirror(s_)
    k.engine(0, 0.3, 3.4, 0.1)
    k.fin_side([(1.8, 0.4), (3.1, 0.4), (3.0, 1.1), (2.4, 1.0)], 0, 0.06)


def mammoth(k):
    """Pucklen: ribbad pucklig kropp, tygkapuschong, sidopåsar och låga tunga motorer."""
    for i, (zc, r) in enumerate([(-1.6, 0.6), (-0.8, 0.86), (0.0, 1.02), (0.9, 0.98), (1.8, 0.8)]):
        k.loft([(zc - 0.45, 0.2, 0.2, 0.55), (zc - 0.3, r * 0.9, r * 0.68, 0.6), (zc, r, r * 0.72, 0.62), (zc + 0.3, r * 0.9, r * 0.68, 0.6), (zc + 0.45, 0.2, 0.2, 0.55)], panels=25, seed=20 + i, seg=22, e=2.4)
    k.loft([(-2.3, 0.05, 0.05, 0.2), (-1.8, 0.55, 0.18, 0.24), (-0.6, 1.05, 0.28, 0.28), (1.2, 1.15, 0.28, 0.28), (2.2, 0.8, 0.22, 0.26), (2.35, 0.1, 0.05, 0.26)], seg=22)  # bukplåt
    k.loft([(-2.0, 0.03, 0.03, 0.6), (-1.5, 0.4, 0.1, 0.7), (-0.9, 0.5, 0.14, 0.82), (-0.5, 0.03, 0.03, 0.7)], material=k.glass, seg=14)
    k.loft([(-1.8, 0.1, 0.05, 0.9), (-1.0, 0.8, 0.28, 1.05), (0.0, 0.95, 0.34, 1.2), (0.5, 0.2, 0.08, 1.0)], material=k.cloth, seg=18, e=2.0)
    def s_(s):
        k.cyl(0.34, 0.34, 1.6, s * 1.35, 0.32, 0.3, k.paint, 'z', 20)
        k.cyl(0.38, 0.38, 0.08, s * 1.35, 0.32, -0.5, k.trim, 'z', 20)
        k.cyl(0.38, 0.38, 0.08, s * 1.35, 0.32, 1.1, k.trim, 'z', 20)
        k.box(0.5, 0.5, 0.7, s * 1.3, 0.78, 0.6, k.dark)
        k.engine(s * 0.7, 0.28, 2.3, 0.34)
        k.tube([(s * 0.8, 0.7, -0.4), (s * 1.2, 1.0, 0.0), (s * 1.35, 0.7, 0.4)], 0.05, k.hoseacc)
        k.tube([(s * 0.9, 0.7, 0.6), (s * 1.3, 1.05, 0.9), (s * 1.38, 0.62, 1.2)], 0.05, k.hose)
    k.mirror(s_)
    for x in (-0.35, 0.35):
        k.cyl(0.1, 0.1, 0.6, x, 1.3, 1.1, k.trim, 'y', 10)
    k.box(2.2, 0.16, 0.3, 0, 0.3, -2.3, k.trim)
    k.box(1.4, 0.06, 0.2, 0, 0.42, -2.3, k.accent)


def helix(k):
    """Dubbelpipan: två långa cylindrar med hängande cockpitpod och genomgående tvärstag."""
    def barrel(s):
        x = s * 0.95
        k.cyl(0.52, 0.52, 4.0, x, 0.55, 0.2, k.paint, 'z', 28)
        k.loft([(-2.6, 0.03, 0.03, 0.55), (-2.2, 0.3, 0.3, 0.55), (-1.9, 0.5, 0.5, 0.55)], cx=x, seg=28, e=2.0)
        for z in (-1.4, 0.0, 1.2):
            k.cyl(0.56, 0.56, 0.08, x, 0.55, z, k.trim, 'z', 28)
        k.cyl(0.36, 0.36, 0.08, x, 0.55, -2.12, k.dark, 'z', 22)  # intagsgaller
        k.engine(x, 0.55, 2.3, 0.46)
        k.vents(x, 1.08, 0.7, 0.5, 5)
        k.box(0.9, 0.2, 0.8, s * 1.25, 0.9, -0.3, k.dark)
        k.tube([(s * 0.55, 0.35, 0.2), (s * 0.75, 0.0, 0.5), (s * 0.55, 0.1, 1.2)], 0.045, k.hoseacc)
    k.mirror(barrel)
    k.loft([(-2.4, 0.03, 0.04, 0.2), (-1.7, 0.34, 0.26, 0.26), (-0.7, 0.5, 0.34, 0.3), (0.5, 0.42, 0.28, 0.28), (1.3, 0.04, 0.05, 0.22)], panels=40, seed=13)
    k.loft([(-1.8, 0.03, 0.03, 0.46), (-1.3, 0.2, 0.16, 0.52), (-0.7, 0.28, 0.22, 0.58), (-0.1, 0.12, 0.1, 0.5), (0.0, 0.02, 0.02, 0.48)], material=k.glass, seg=16, e=2.3)
    for z, ln in ((-0.4, 4.2), (0.8, 3.8), (1.9, 3.0)):
        k.cyl(0.05, 0.05, ln, 0, 0.62, z, k.trim, 'x', 10)
    k.slab([(-0.9, -0.6), (0.9, -0.6), (0.9, 1.6), (-0.9, 1.6)], 0.08, 0.9, k.paint, 0.03)
    k.box(1.9, 0.05, 0.2, 0, 0.98, -0.6, k.accent)
    k.slab([(-0.3, -1.9), (0.3, -1.9), (0.9, -1.4), (-0.9, -1.4)], 0.05, 0.28, k.fin, 0.015)


def ember(k):
    """Bönsyrsan: främre klopläteer, bakre cockpit under lång huv, stor bakvinge och sidomotorer."""
    k.loft([(-2.3, 0.04, 0.05, 0.28), (-1.9, 0.4, 0.28, 0.32), (-0.9, 0.7, 0.38, 0.36), (0.6, 0.78, 0.4, 0.38), (1.8, 0.6, 0.32, 0.34), (2.1, 0.05, 0.05, 0.32)], panels=40, seed=17)
    k.loft([(0.6, 0.04, 0.04, 0.62), (0.95, 0.38, 0.12, 0.7), (1.5, 0.45, 0.2, 0.76), (2.0, 0.3, 0.12, 0.7), (2.2, 0.03, 0.03, 0.66)], material=k.glass, seg=16, e=2.4)
    def claws(s):
        k.slab([(s * 0.7, -2.0), (s * 2.0, -1.1), (s * 1.6, -0.5), (s * 0.75, -0.95)], 0.22, 0.2, k.paint, 0.05)
        k.slab([(s * 1.9, -1.2), (s * 2.5, -0.2), (s * 2.2, 0.0), (s * 1.6, -0.6)], 0.18, 0.2, k.paint, 0.05)
        for q in range(4):
            k.box(0.05, 0.06, 0.2, s * (1.7 + q * 0.14), 0.45 + q * 0.01, -0.9 + q * 0.28, k.accent, rot=(0, s * 0.9, 0))
        k.rod((s * 0.55, 0.3, -0.6), (s * 1.4, 0.3, -0.7), 0.05, k.trim)
        k.cyl(0.36, 0.36, 1.6, s * 1.5, 0.34, 1.2, k.paint, 'z', 22)
        k.cyl(0.4, 0.4, 0.08, s * 1.5, 0.34, 0.5, k.trim, 'z', 22)
        k.engine(s * 1.5, 0.34, 2.15, 0.34)
        k.rod((s * 0.7, 0.3, 1.0), (s * 1.3, 0.34, 1.0), 0.07, k.trim)
        k.tube([(s * 0.65, 0.5, 0.4), (s * 1.0, 0.9, 0.5), (s * 1.45, 0.65, 0.8)], 0.04, k.hoseacc)
        k.tube([(s * 0.7, 0.45, 1.2), (s * 1.05, 0.8, 1.3), (s * 1.5, 0.62, 1.6)], 0.04, k.hose)
        k.cyl(0.07, 0.07, 0.5, s * 0.4, 0.7, 1.8, k.trim, 'y', 10)
    k.mirror(claws)
    k.slab([(-1.5, 1.7), (1.5, 1.7), (1.4, 2.45), (-1.4, 2.45)], 0.08, 0.78, k.paint, 0.04)
    for s in (-1, 1):
        k.box(0.06, 0.55, 0.8, s * 1.45, 0.98, 2.1, k.dark)
    k.vents(0, 0.78, -1.0, 0.8, 5)
    k.cyl(0.012, 0.02, 1.0, 0.0, 1.2, 1.3, k.trim, 'y', 6)


SHIPS = dict(vektor=vektor, kestrel=kestrel, bastion=bastion, shard=shard, corvid=corvid, mammoth=mammoth, helix=helix, ember=ember)


def build(sid, out):
    k = Kit()
    SHIPS[sid](k)
    k.export(out)
    return len(k.objs), k.engines


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ids = list(SHIPS) if argv[0] == 'all' else [argv[0]]
    for sid in ids:
        out = argv[1] if argv[0] != 'all' else '%s/%s.glb' % (argv[1].rstrip('/'), sid)
        print('built', sid, build(sid, out))
