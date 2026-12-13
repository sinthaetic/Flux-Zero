"""FLUX ZERO – brostöttor (förhandsversion). Tre noder som spelet instansar var för sig:
pil_foot (fundament, nederkant z=0, står i vattnet), pil_shaft (pelare, höjd 0..1 – skalas i höjdled),
pil_cap (brohuvud, överkant z=0, brett i X = tvärs vägen). Material: concrete / metal / neon."""
import bpy, bmesh, math
OUT = '/tmp/claude-0/s/802361819598/scratchpad/mob/pillar.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
M = {}
for n in ('concrete', 'metal', 'neon'):
    M[n] = bpy.data.materials.new(n)

def poly_prism(bm, pts, z0, z1, top=True, bottom=False):
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]
    hi = [bm.verts.new((x, y, z1)) for x, y in pts]
    k = len(pts)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    if top: bm.faces.new(hi)
    if bottom: bm.faces.new(list(reversed(lo)))

def chamf(w, d, c):
    hw, hd = w / 2, d / 2
    return [(-hw + c, -hd), (hw - c, -hd), (hw, -hd + c), (hw, hd - c), (hw - c, hd), (-hw + c, hd), (-hw, hd - c), (-hw, -hd + c)]

def box(bm, x0, y0, z0, x1, y1, z1):
    poly_prism(bm, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, True, True)

def side_extrude(bm, prof, y0, y1):
    """profil i XZ-planet, extruderad i Y"""
    a = [bm.verts.new((x, y0, z)) for x, z in prof]
    b = [bm.verts.new((x, y1, z)) for x, z in prof]
    k = len(prof)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)

def finish(name, parts):
    me = bpy.data.meshes.new(name)
    allbm = bmesh.new()
    mats = []
    for mname, b in parts:
        tmp = bpy.data.meshes.new('t')
        b.to_mesh(tmp)
        if mname not in mats: mats.append(mname)
        for p in tmp.polygons: p.material_index = mats.index(mname)
        allbm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bmesh.ops.remove_doubles(allbm, verts=allbm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(allbm, faces=allbm.faces)
    allbm.to_mesh(me)
    for m in mats: me.materials.append(M[m])
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = False
    print(name, len(me.polygons), [round(v, 2) for v in ob.dimensions])
    return ob

# --- fundament: åttkantigt, avfasad topp, mörkt stålband, fyra förankringsklackar
c, m, n = bmesh.new(), bmesh.new(), bmesh.new()
o8 = lambda r: [(r * math.cos(2 * math.pi * (i + 0.5) / 8), r * math.sin(2 * math.pi * (i + 0.5) / 8)) for i in range(8)]
poly_prism(c, o8(4.6), 0, 3.0, top=False)
poly_prism(c, o8(4.6), 3.0, 3.0, top=False)
# avfasning upp mot pelaren
lo = [c.verts.new((x, y, 3.0)) for x, y in o8(4.6)]
hi = [c.verts.new((x, y, 4.0)) for x, y in o8(3.4)]
for i in range(8):
    j = (i + 1) % 8
    c.faces.new((lo[i], lo[j], hi[j], hi[i]))
c.faces.new(hi)
poly_prism(m, o8(4.72), 1.6, 2.3, top=False)
for a in range(4):
    ang = a * math.pi / 2
    cx, cy = 4.0 * math.cos(ang), 4.0 * math.sin(ang)
    box(m, cx - 0.7, cy - 0.7, 3.0, cx + 0.7, cy + 0.7, 3.5)
poly_prism(n, o8(4.75), 2.6, 2.75, top=False)
finish('pil_foot', [('concrete', c), ('metal', m), ('neon', n)])

# --- pelare: avfasad, med inskurna kanaler + neonlist på två sidor (höjd 0..1)
c, n, m = bmesh.new(), bmesh.new(), bmesh.new()
W, D = 3.2, 2.6
pts = [(-1.6, -1.3), (-0.35, -1.3), (-0.35, -1.05), (0.35, -1.05), (0.35, -1.3), (1.6, -1.3),
       (1.6, 1.3), (0.35, 1.3), (0.35, 1.05), (-0.35, 1.05), (-0.35, 1.3), (-1.6, 1.3)]
# avfasa hörnen
def cham_pts(p, ch=0.3):
    out = []
    k = len(p)
    for i in range(k):
        x, y = p[i]
        if abs(abs(x) - 1.6) < 1e-6 and abs(abs(y) - 1.3) < 1e-6:
            px, py = p[i - 1]; nx, ny = p[(i + 1) % k]
            def tow(ax, ay):
                dx, dy = ax - x, ay - y; L = math.hypot(dx, dy); return (x + dx / L * ch, y + dy / L * ch)
            out += [tow(px, py), tow(nx, ny)]
        else:
            out.append((x, y))
    return out
poly_prism(c, cham_pts(pts), 0, 1, top=False)
for s in (-1, 1):
    box(n, -0.12, s * 1.05 - 0.06, 0, 0.12, s * 1.05 + 0.06, 1) if False else None
    box(n, -0.14, s * 1.12 - 0.08, 0.0, 0.14, s * 1.12 + 0.08, 1.0)
for s in (-1, 1):
    box(m, s * 1.6 - 0.05 * s - 0.05, -0.5, 0, s * 1.6 + 0.05 * s + 0.05, 0.5, 1) if False else None
    x0, x1 = sorted((s * 1.55, s * 1.72))
    box(m, x0, -0.55, 0, x1, 0.55, 1)
finish('pil_shaft', [('concrete', c), ('neon', n), ('metal', m)])

# --- brohuvud: utsvängt T, överkant z=0, 15 m brett, 3,4 m djupt, lagerplattor och neon i underkant
c, m, n = bmesh.new(), bmesh.new(), bmesh.new()
prof = [(-1.6, -6.5), (1.6, -6.5), (3.2, -4.8), (6.4, -2.6), (7.5, -2.1), (7.5, -0.6), (-7.5, -0.6), (-7.5, -2.1), (-6.4, -2.6), (-3.2, -4.8)]
side_extrude(c, prof, -1.7, 1.7)
# tunnare rygg ovanpå (så pelarens kanaler fortsätter)
for x in (-5.2, -1.8, 1.8, 5.2):
    box(m, x - 0.9, -1.2, -0.6, x + 0.9, 1.2, 0.0)   # lagerplattor
box(m, -7.6, -1.8, -0.75, 7.6, 1.8, -0.6)          # stålkant
for s in (-1, 1):
    # neonlist längs den utsvängda undersidan (följer profilen)
    for (x0, z0), (x1, z1) in (((1.6, -6.5), (3.2, -4.8)), ((3.2, -4.8), (6.4, -2.6)), ((6.4, -2.6), (7.5, -2.1))):
        for sx in (-1, 1):
            a = [n.verts.new((sx * x0, s * 1.72, z0 + 0.0)), n.verts.new((sx * x1, s * 1.72, z1)), n.verts.new((sx * x1, s * 1.72, z1 + 0.22)), n.verts.new((sx * x0, s * 1.72, z0 + 0.22))]
            n.faces.new(a if s * sx > 0 else list(reversed(a)))
    box(n, -7.5, s * 1.7 - 0.05, -1.05, 7.5, s * 1.7 + 0.05, -0.9)
finish('pil_cap', [('concrete', c), ('metal', m), ('neon', n)])

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=False, export_materials='EXPORT')
