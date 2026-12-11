"""Smal pil (arbetsnamn LANS) – facetterad, lång nos, kabin bak, tung motorenhet. Endast lokalt tills användaren godkänner.
Koordinater som build_ship.py: x sida, y upp, z bakåt (nos mot −z). I Blender: (x, −z, y)."""
import sys, math
sys.path.insert(0, '/home/user/Flux-Zero/tools/blender')
import bpy, bmesh
from mathutils import Vector
from build_ship import mat, box, cyl, prism

def section(hw, hh, cy):
    # sexkant: spetsiga sidor, platt topp, smalare botten
    return [(-hw, cy), (-hw * 0.46, cy + hh), (hw * 0.46, cy + hh), (hw, cy), (hw * 0.5, cy - hh * 0.62), (-hw * 0.5, cy - hh * 0.62)]

def facet_loft(name, rings, mats, cx=0.0, top_mat=None, top_until=None):
    """Facetterad loft. rings = [(z, hw, hh, cy)], mats = (sida, topp, botten)."""
    bm = bmesh.new()
    grid = []
    for (z, hw, hh, cy) in rings:
        grid.append([bm.verts.new((cx + x, -z, up)) for (x, up) in section(hw, hh, cy)])
    n = 6
    for i in range(len(grid) - 1):
        for j in range(n):
            a, b = grid[i][j], grid[i][(j + 1) % n]
            c, d = grid[i + 1][(j + 1) % n], grid[i + 1][j]
            f = bm.faces.new((a, d, c, b))
            f.material_index = 1 if j == 1 else (2 if j in (4, 5) else 0)
            if j == 1 and top_mat is not None and rings[i][0] < (top_until if top_until is not None else 99):
                f.material_index = 3
    # kappor
    for ring, rev in ((grid[0], True), (grid[-1], False)):
        f = bm.faces.new(ring[::-1] if rev else ring)
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    for m in list(mats) + ([top_mat] if top_mat else []):
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = False
    return ob

def wing(name, s, root, tip, y, thick, material):
    """Pilformad vinge: root=(x, z_fram, z_bak), tip=(x, z_fram, z_bak)."""
    pts = [(s * root[0], root[1]), (s * tip[0], tip[1]), (s * tip[0], tip[2]), (s * root[0], root[2])]
    return prism(name, pts, thick, y, material)


def hexa(name, v, material):
    """Sexsidigt block av 8 hörn i spelets koordinater (x,y,z). Ordning: botten 0-3 (runt), topp 4-7 (samma ordning)."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, -z, y)) for (x, y, z) in v]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
        try: bm.faces.new([vs[i] for i in f])
        except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(material)
    for p in me.polygons: p.use_smooth = False
    return ob

def sweep_wing(name, s, material, y0=0.17):
    """Tjock-i-roten, tunn-i-spetsen vinge med nedfasad framkant."""
    r0, r1 = -0.9, 2.2   # rot fram/bak
    t0, t1 = 1.9, 3.0    # spets fram/bak
    xr, xt = 0.55, 2.1
    h_root, h_tip = 0.2, 0.035
    v = [(s * xr, y0, r0), (s * xt, y0, t0), (s * xt, y0, t1), (s * xr, y0, r1),
         (s * xr, y0 + h_root * 0.45, r0), (s * xt, y0 + h_tip * 0.6, t0), (s * xt, y0 + h_tip, t1), (s * xr, y0 + h_root, r1)]
    return hexa(name, v, material)

def fin(name, s, x, material, lean=0.35):
    """Kantig stabilisator, lutad utåt."""
    v = [(x, 0.4, 2.3), (x + s * 0.06, 0.4, 2.3), (x + s * 0.06, 0.4, 3.7), (x, 0.4, 3.7),
         (x + s * lean, 1.45, 3.1), (x + s * (lean + 0.06), 1.45, 3.1), (x + s * (lean + 0.06), 1.45, 3.8), (x + s * lean, 1.45, 3.8)]
    return hexa(name, v, material)

def build(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    paint = mat('paint', (0.5, 0.52, 0.56), 0.15, 0.5)
    dark = mat('dark', (0.035, 0.037, 0.05), 0.7, 0.55)
    trim = mat('trim', (0.55, 0.58, 0.64), 1.0, 0.3)
    glass = mat('glass', (0.01, 0.04, 0.1), 1.0, 0.05)
    accent = mat('accent', (1.0, 0.1, 0.5), 0.0, 0.5, emit=(1.0, 0.05, 0.4), emit_k=0.7)
    glow = mat('glow', (0.1, 0.9, 1.0), 0.0, 0.5, emit=(0.1, 0.9, 1.0), emit_k=7.0)
    objs = []
    objs.append(facet_loft('hull', [
        (-3.9, 0.34, 0.1, 0.2), (-3.5, 0.4, 0.14, 0.21), (-2.4, 0.5, 0.19, 0.22),
        (-0.8, 0.63, 0.25, 0.22), (0.8, 0.74, 0.3, 0.24), (2.4, 0.78, 0.31, 0.24), (3.1, 0.68, 0.27, 0.24),
    ], (paint, paint, dark), top_mat=accent, top_until=-1.2))
    # kabin långt bak
    objs.append(facet_loft('canopy', [
        (0.5, 0.03, 0.02, 0.5), (0.95, 0.2, 0.09, 0.52), (1.7, 0.26, 0.13, 0.54), (2.3, 0.22, 0.1, 0.52), (2.6, 0.03, 0.02, 0.5),
    ], (glass, glass, glass)))
    # ryggfena
    objs.append(prism('dorsal', [(-0.04, 2.4), (0.04, 2.4), (0.04, 3.2), (-0.04, 3.2)], 0.0, 0.5, paint)) if False else None
    for s in (-1, 1):
        # svepta blad
        objs.append(sweep_wing('blade', s, paint))
        objs.append(wing('blade_edge', s, (0.6, -0.95, -0.7), (2.1, 1.85, 1.9), 0.27, 0.012, accent))
        objs.append(fin('fin', s, s * 1.46, paint))
        objs.append(fin('fin_edge', s, s * 1.46 + s * 0.35, accent, lean=0.0)) if False else None
        objs.append(box('tip_glow', 0.05, 0.05, 1.6, s * 2.08, 0.22, 2.2, glow))
        # motorenhet bak
        x = s * 1.0
        # tung, blockig motorenhet i hård-yta-stil: lager av plåtblock, kraftiga rör, ventiler, varningsränder
        objs.append(box('pod', 0.86, 0.66, 2.2, x, 0.26, 2.3, dark))
        # kantplåtar (paneler med spalt emellan)
        for k, (zc, ln) in enumerate(((1.45, 0.62), (2.15, 0.7), (2.9, 0.6))):
            objs.append(box('plate', 0.92, 0.2, ln, x, 0.55, zc + 0.6, paint))
            objs.append(box('plate_side', 0.06, 0.5, ln, x + s * 0.46, 0.28, zc + 0.6, paint))
        objs.append(box('pod_step', 0.98, 0.56, 0.5, x, 0.24, 3.55, trim))
        objs.append(box('nozzle_frame', 0.86, 0.66, 0.2, x, 0.24, 3.9, trim))
        objs.append(box('nozzle_in', 0.64, 0.46, 0.2, x, 0.24, 3.97, dark))
        objs.append(box('disc', 0.54, 0.36, 0.05, x, 0.24, 4.09, glow))
        # luftintag med lameller framtill
        objs.append(box('pod_nose', 0.72, 0.56, 0.55, x, 0.22, 1.05, paint))
        for k in range(4):
            objs.append(box('slat', 0.6, 0.04, 0.05, x, 0.26 + k * 0.06, 0.74, dark))
        # kylventiler på toppen
        for k in range(5):
            objs.append(box('fin', 0.5, 0.06, 0.05, x, 0.72, 1.7 + k * 0.2, trim))
        # kraftiga rör längs insidan
        objs.append(cyl('hose', 0.07, 0.07, 1.9, x - s * 0.48, 0.12, 2.3, trim, 8))
        objs.append(cyl('hose', 0.07, 0.07, 1.9, x - s * 0.48, 0.34, 2.3, dark, 8))
        # varningsrand (accent) längs sidan + bultar
        objs.append(box('hazard', 0.05, 0.1, 1.2, x + s * 0.47, 0.5, 2.5, accent))
        for k in range(4):
            objs.append(box('bolt', 0.07, 0.07, 0.07, x + s * 0.34, 0.6, 1.6 + k * 0.55, trim))
        e = bpy.data.objects.new('engine_%d' % (1 if s > 0 else 0), None)
        e.location = (x, -4.0, 0.24); bpy.context.collection.objects.link(e)
        objs.append(wing('strut', s, (0.62, 1.2, 3.0), (x, 1.3, 3.1), 0.14, 0.12, dark))
        objs.append(box('intake', 0.16, 0.14, 0.9, s * 0.52, 0.28, -0.4, dark))
    # underkantsglöd (kjol)
    objs.append(box('splitter', 0.95, 0.05, 0.45, 0, 0.1, -3.7, dark))
    objs.append(box('nose_light', 0.5, 0.05, 0.06, 0, 0.22, -3.93, glow))
    for s3 in (-1, 1):
        objs.append(hexa('sponson', [(s3 * 0.5, 0.22, -2.2), (s3 * 0.95, 0.22, -0.6), (s3 * 0.95, 0.22, 1.2), (s3 * 0.45, 0.22, 1.2),
                                      (s3 * 0.45, 0.4, -1.8), (s3 * 0.8, 0.42, -0.5), (s3 * 0.8, 0.42, 1.1), (s3 * 0.45, 0.44, 1.1)], paint))
    # --- steg 1: stabilisatorer med kantlist, urtag och glödkant ---
    for s4 in (-1, 1):
        fx = s4 * 1.46
        objs.append(hexa('fin_edge', [(fx + s4 * 0.35, 1.45, 3.1), (fx + s4 * 0.41, 1.45, 3.1), (fx + s4 * 0.41, 1.45, 3.8), (fx + s4 * 0.35, 1.45, 3.8),
                                      (fx + s4 * 0.35, 1.5, 3.1), (fx + s4 * 0.41, 1.5, 3.1), (fx + s4 * 0.41, 1.5, 3.85), (fx + s4 * 0.35, 1.5, 3.85)], glow))
        objs.append(hexa('fin_plate', [(fx + s4 * 0.16, 0.62, 2.9), (fx + s4 * 0.2, 0.62, 2.9), (fx + s4 * 0.2, 0.62, 3.5), (fx + s4 * 0.16, 0.62, 3.5),
                                       (fx + s4 * 0.24, 1.0, 3.1), (fx + s4 * 0.28, 1.0, 3.1), (fx + s4 * 0.28, 1.0, 3.55), (fx + s4 * 0.24, 1.0, 3.55)], accent))
        objs.append(box('fin_dark', 0.05, 0.3, 0.5, fx + s4 * 0.12, 0.78, 3.3, dark))
    # --- steg 2: kåpa över kabinen och delat framplan ---
    objs.append(hexa('cowl', [(-0.5, 0.4, -0.9), (0.5, 0.4, -0.9), (0.55, 0.4, 0.55), (-0.55, 0.4, 0.55),
                              (-0.22, 0.62, -0.6), (0.22, 0.62, -0.6), (0.3, 0.7, 0.45), (-0.3, 0.7, 0.45)], paint))
    objs.append(box('cowl_vent', 0.3, 0.02, 0.35, 0, 0.72, 0.1, dark))
    objs.append(hexa('bridge', [(-0.3, 0.3, -3.0), (0.3, 0.3, -3.0), (0.4, 0.3, -1.9), (-0.4, 0.3, -1.9),
                                (-0.14, 0.36, -2.9), (0.14, 0.36, -2.9), (0.2, 0.4, -2.0), (-0.2, 0.4, -2.0)], dark))
    # --- steg 3: mörka, nötta detaljer och mer glöd ---
    for s5 in (-1, 1):
        for k in range(5):
            objs.append(box('scuff', 0.16, 0.012, 0.03, s5 * (0.9 + 0.12 * (k % 3)), 0.275, -0.5 + k * 0.45, dark))
        objs.append(box('wing_glow', 0.04, 0.025, 2.2, s5 * 1.3, 0.16, 1.2, glow))
        objs.append(box('sponson_glow', 0.03, 0.03, 1.6, s5 * 0.75, 0.19, 0.2, glow))
        objs.append(box('pod_under_glow', 0.5, 0.025, 1.0, s5 * 1.0, -0.06, 3.1, glow))
        objs.append(box('pod_dark_band', 0.9, 0.05, 0.22, s5 * 1.0, 0.45, 2.7, dark))
    # --- hård-yta: panelfogar, kapslar, rör, varningsrutor ---
    for zc, ln in ((-2.6, 0.9), (-1.4, 1.0), (0.1, 1.0)):
        objs.append(box('panel_top', 0.5, 0.025, ln, 0, 0.41, zc, paint))
    objs.append(box('seam', 0.02, 0.03, 4.8, 0, 0.45, -0.8, dark))
    for s2 in (-1, 1):
        # sidokapslar (vita tankar) på skrovets flank
        objs.append(cyl('tank', 0.17, 0.17, 1.1, s2 * 0.82, 0.16, -0.9, paint, 10))
        objs.append(cyl('tank_cap', 0.19, 0.19, 0.08, s2 * 0.82, 0.16, -1.46, dark, 10))
        objs.append(cyl('tank_cap', 0.19, 0.19, 0.08, s2 * 0.82, 0.16, -0.34, accent, 10))
        # rör från skrov till motor
        objs.append(cyl('hose', 0.045, 0.045, 1.6, s2 * 0.66, 0.5, 1.55, accent, 6))
        objs.append(cyl('hose', 0.045, 0.045, 1.6, s2 * 0.7, 0.44, 1.75, dark, 6))
        # varningsrutor (snedstreck) på vingens ovansida
        for k in range(6):
            objs.append(box('hazard', 0.1, 0.012, 0.12, s2 * (1.0 + k * 0.1), 0.27, 1.6 + k * 0.16, accent if k % 2 == 0 else dark))
    # antenner bak
    objs.append(cyl('antenna', 0.015, 0.015, 1.3, 0, 0.95, 2.9, dark, 6))
    objs.append(box('plate_no', 0.3, 0.012, 0.3, 0, 0.405, 0.9, accent))
    objs.append(box('keel', 0.07, 0.03, 4.0, 0, 0.0, 0.8, glow))
    objs.append(box('rear_core', 0.5, 0.35, 0.8, 0, 0.3, 3.1, dark))
    objs = [o for o in objs if o]
    for o in objs:
        if o.type == 'MESH':
            for p in o.data.polygons: p.use_smooth = False
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, use_selection=False, export_cameras=False, export_lights=False)
    return objs

def render(prefix):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.03, 0.07, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sc.world = w
    for loc, e, col in (((6, 3, 9), 2.2, (1, 0.95, 0.9)), ((-8, 6, 4), 1.2, (0.6, 0.7, 1.0)), ((0, -9, 3), 1.0, (1, 0.5, 0.8))):
        l = bpy.data.lights.new('l', 'SUN'); l.energy = e; l.color = col
        lo = bpy.data.objects.new('l', l); lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)
    cam = bpy.data.cameras.new('c'); cam.lens = 35
    co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    views = {'front34': (7.5, 9, 3.5), 'side': (13, 0.4, 0.8), 'top': (0.01, 0.2, 14), 'rear34': (-6.5, -9.5, 3.2)}
    for k, loc in views.items():
        co.location = loc
        co.rotation_euler = (Vector((0, -0.2, 0.2)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        if k == 'top': co.data.lens = 30
        sc.render.filepath = f'{prefix}_{k}.png'
        bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    objs = build(sys.argv[1])
    print('objects', len(objs))
    if len(sys.argv) > 2: render(sys.argv[2])
