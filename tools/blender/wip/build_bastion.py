"""BASTION – detaljerad förhandsvisning, byggd på spelets Bastion-grundform
(brett skrov, kort trubbig nos, korta tjocka motorgondoler tätt intill skrovet, V-stjärt, bakvinge,
grön lack med vita band och limegrön glöd, nr 88). Försvarsskeppet: kantiga pansarplåtar, sluttande
frontsköld, medelslitage. Samma helpers som LANS/MAMMOTH.
Endast lokal rendering. Ingenting här används av spelet."""
import sys, math
import bpy
from build_lans2 import (G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, loft, cyl, cutter,
                         hose, bolt, text, plane, studio)
import build_lans2 as B
from build_mammoth import tube, hose_f


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.CUTTERS.hide_render = True
    B.BOLT = None

    green = worn_paint('green', (0.05, 0.3, 0.18), (0.28, 0.28, 0.3), 0.45, 0.7, scratch=0.6)
    white = worn_paint('white', (0.78, 0.82, 0.86), (0.3, 0.3, 0.32), 0.4, 0.6, scratch=0.5)
    gun = worn_paint('gunmetal', (0.035, 0.045, 0.042), (0.42, 0.42, 0.44), 0.5, 0.6, scratch=0.8)
    dark = simple('dark', (0.014, 0.02, 0.018), 0.6, 0.5)
    chrome = simple('trim', (0.66, 0.68, 0.7), 1.0, 0.26)
    rubber = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    glass = simple('glass', (0.08, 0.3, 0.2), 0.0, 0.04, transmission=0.9)
    glow = simple('glow', (0.55, 1.0, 0.2), 0.0, 0.4, (0.55, 1.0, 0.15), 10)
    glow_m = simple('glow_mint', (0.4, 1.0, 0.7), 0.0, 0.4, (0.4, 1.0, 0.65), 11)
    glow_w = simple('glow_w', (0.9, 1.0, 0.92), 0.0, 0.4, (0.88, 1.0, 0.9), 14)
    hazard = stripes('hazard', (0.7, 1.0, 0.15), (0.02, 0.03, 0.025))
    decal = simple('decal', (0.012, 0.02, 0.016), 0.0, 0.5)
    decal_w = simple('decal_w', (0.85, 0.88, 0.86), 0.0, 0.5)

    for k in range(5):
        cutter('vent', (0.42, 0.11, 0.035), (0, 0.78, 1.0 + k * 0.09))

    # --- skrov: brett, kort trubbig nos, kantigt
    rings = [(-2.7, 0.62, 0.15, 0.24), (-2.45, 0.74, 0.21, 0.25), (-1.4, 0.86, 0.28, 0.27), (0.2, 0.94, 0.33, 0.29),
             (1.9, 0.9, 0.32, 0.29), (2.75, 0.74, 0.26, 0.28)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-2.7, -1.8, -0.85, -0.35, 0.9, 1.95, 2.75]
    mats = [green, green, white, green, green, green]
    gap = 0.02
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], mats[i], bevel=0.014)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)

    # --- frontsköld: sluttande pansarkil över nosen, med lime varningsrand och sensorlist
    hexa('glacis', [(-0.66, 0.38, -2.78), (0.66, 0.38, -2.78), (0.86, 0.52, -1.55), (-0.86, 0.52, -1.55),
                    (-0.56, 0.44, -2.72), (0.56, 0.44, -2.72), (0.74, 0.66, -1.6), (-0.74, 0.66, -1.6)], green, 0.02)
    for s in (-1, 1):
        hexa('glacis_cheek', [(s * 0.62, 0.1, -2.85), (s * 0.9, 0.1, -2.2), (s * 0.95, 0.1, -1.5), (s * 0.7, 0.1, -1.5),
                              (s * 0.6, 0.4, -2.8), (s * 0.86, 0.48, -2.2), (s * 0.9, 0.52, -1.55), (s * 0.68, 0.5, -1.55)], gun, 0.02)
        for k in range(3):
            bolt((s * (0.66 + k * 0.08), 0.44 + k * 0.03, -2.45 + k * 0.3), chrome, s=0.9)
        box('headlight', (0.16, 0.06, 0.02), (s * 0.75, 0.25, -2.6), glow_w, 0.006)
        box('headlight2', (0.16, 0.06, 0.02), (s * 0.8, 0.17, -2.45), glow_m, 0.006)
    plane('hazard_nose', 0.8, 0.22, (0, 0.665, -1.75), hazard, (math.radians(-5), 0, 0))
    box('sensor_bar', (0.9, 0.05, 0.05), (0, 0.3, -2.84), glow, 0.008)
    box('ram', (1.25, 0.2, 0.18), (0, 0.12, -2.82), gun, 0.03)
    for k in range(5):
        box('ram_tooth', (0.12, 0.14, 0.1), (-0.48 + k * 0.24, 0.1, -2.94), dark, 0.015)
    text('88', (0, 0.6, -2.15), (math.radians(11), 0, math.radians(180)), 0.28, decal)

    # --- kabin: kantig, pansrad, med skottglas i två delar och takpansar
    can = [(-1.45, 0.08, 0.03, 0.6), (-1.15, 0.34, 0.12, 0.61), (-0.5, 0.42, 0.19, 0.62), (0.2, 0.38, 0.15, 0.62), (0.55, 0.1, 0.03, 0.6)]
    loft('canopy', can, glass, bevel=0.01)
    loft('canopy_frame', [(-1.5, 0.12, 0.05, 0.57), (-1.15, 0.38, 0.09, 0.58), (-0.5, 0.47, 0.13, 0.59), (0.22, 0.43, 0.1, 0.58), (0.6, 0.12, 0.05, 0.57)], gun, bevel=0.01)
    box('canopy_spine', (0.08, 0.05, 1.6), (0, 0.82, -0.45), gun, 0.012)
    box('seat', (0.3, 0.26, 0.14), (0, 0.7, -0.1), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=G(0, 0.76, -0.38)); hm = bpy.context.object
    hm.data.materials.append(white); finish(hm, 0, 2)
    box('visor', (0.18, 0.06, 0.05), (0, 0.77, -0.49), gun, 0.01)
    box('dash_glow', (0.36, 0.015, 0.03), (0, 0.72, -0.95), glow, 0.004)

    # --- rygg: kåpa med ventiler, sköldgenerator (ring), antenner
    hexa('spine', [(-0.55, 0.58, 0.65), (0.55, 0.58, 0.65), (0.5, 0.58, 2.6), (-0.5, 0.58, 2.6),
                   (-0.38, 0.82, 0.8), (0.38, 0.82, 0.8), (0.34, 0.78, 2.45), (-0.34, 0.78, 2.45)], green, 0.02, cut=True)
    box('vent_floor', (0.42, 0.02, 0.5), (0, 0.75, 1.18), dark, 0.0)
    cyl('shield_base', 0.26, 0.1, (0, 0.85, 1.9), gun, 24, axis='y', bevel=0.01)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.035, major_segments=32, minor_segments=8, location=G(0, 0.93, 1.9))
    tr = bpy.context.object; tr.name = 'shield_ring'; tr.data.materials.append(chrome); finish(tr, 0, 2)
    cyl('shield_core', 0.2, 0.04, (0, 0.92, 1.9), glow_m, 24, axis='y', bevel=0.0)
    cyl('shield_cap', 0.12, 0.08, (0, 0.97, 1.9), gun, 16, axis='y', bevel=0.008)
    box('antenna_base', (0.14, 0.07, 0.16), (0.36, 0.83, 2.35), gun, 0.012)
    cyl('antenna', 0.025, 0.6, (0.36, 1.15, 2.35), dark, 12, axis='y', bevel=0.005)
    cyl('antenna_tip', 0.035, 0.05, (0.36, 1.47, 2.35), glow, 12, axis='y', bevel=0.004)

    for s in (-1, 1):
        x = s * 1.5
        # --- korta kraftiga vingar mellan skrov och gondol (svagt bakåtsvepta)
        hexa('wing', [(s * 0.8, 0.18, -0.6), (x - s * 0.3, 0.18, -0.3), (x - s * 0.3, 0.18, 1.6), (s * 0.8, 0.18, 1.8),
                      (s * 0.8, 0.36, -0.55), (x - s * 0.3, 0.33, -0.25), (x - s * 0.3, 0.33, 1.55), (s * 0.8, 0.36, 1.75)], gun, 0.014)
        box('wing_glow', (0.3, 0.02, 0.03), (s * 1.0, 0.17, -0.35), glow, 0.004)
        hexa('strut', [(s * 0.85, 0.06, 0.2), (x - s * 0.4, 0.06, 0.1), (x - s * 0.4, 0.06, 2.1), (s * 0.85, 0.06, 2.2),
                       (s * 0.85, 0.18, 0.2), (x - s * 0.4, 0.18, 0.1), (x - s * 0.4, 0.18, 2.1), (s * 0.85, 0.18, 2.2)], dark, 0.01)
        for k in range(3):
            bolt((s * (0.95 + k * 0.12), 0.365, 0.4 + k * 0.4), chrome, s=0.9)
        # --- motorgondol: kort, tjock, kantig (sexkantig look via loft) nära skrovet
        pod = [(-1.4, 0.34, 0.3, 0.33), (-1.2, 0.44, 0.38, 0.34), (-0.4, 0.5, 0.44, 0.35), (1.3, 0.5, 0.44, 0.35),
               (2.3, 0.47, 0.41, 0.35), (2.6, 0.44, 0.39, 0.35)]
        pseams = [-1.4, -0.55, 0.55, 1.7, 2.6]
        pm = [green, white, green, green]

        def p_at(z):
            for pa, pb in zip(pod, pod[1:]):
                if pa[0] <= z <= pb[0]:
                    t = (z - pa[0]) / (pb[0] - pa[0])
                    return tuple(pa[k] + (pb[k] - pa[k]) * t for k in range(4))
            return pod[-1]
        for i, (z0, z1) in enumerate(zip(pseams, pseams[1:])):
            a = z0 + (0.018 if i else 0); b = z1 - (0.018 if i < len(pseams) - 2 else 0)
            inner = [r for r in pod if a < r[0] < b]
            loft('pod_panel', [p_at(a)] + inner + [p_at(b)], pm[i], cx=x, bevel=0.016)
        loft('pod_core', [(z, hw * 0.94, hh * 0.93, cy) for (z, hw, hh, cy) in pod], dark, cx=x, bevel=0)
        # intag: rektangulärt galler i fronten
        box('intake_frame', (0.7, 0.5, 0.08), (x, 0.36, -1.42), gun, 0.02)
        box('intake_back', (0.58, 0.38, 0.02), (x, 0.36, -1.43), dark, 0.0)
        for k in range(5):
            box('intake_slat', (0.58, 0.025, 0.05), (x, 0.2 + k * 0.08, -1.46), chrome, 0.004)
        # pansarplåt ovanpå med bultar, kylfenor
        hexa('pod_armor', [(x - 0.34, 0.76, -1.0), (x + 0.34, 0.76, -1.0), (x + 0.36, 0.76, 1.4), (x - 0.36, 0.76, 1.4),
                           (x - 0.28, 0.86, -0.85), (x + 0.28, 0.86, -0.85), (x + 0.3, 0.86, 1.3), (x - 0.3, 0.86, 1.3)], gun, 0.016)
        for bz in (-0.7, 0.2, 1.1):
            for bx in (-0.25, 0.25):
                bolt((x + bx, 0.865, bz), chrome, s=0.9)
        for k in range(6):
            box('pod_fin', (0.5, 0.05, 0.03), (x, 0.82, 1.65 + k * 0.1), chrome, 0.005)
        # sidopansar (kjol) med bultrad och nummer
        hexa('skirt', [(x + s * 0.48, -0.02, -1.1), (x + s * 0.56, -0.02, -1.1), (x + s * 0.56, -0.02, 2.3), (x + s * 0.48, -0.02, 2.3),
                       (x + s * 0.48, 0.46, -0.8), (x + s * 0.56, 0.46, -0.8), (x + s * 0.56, 0.46, 2.2), (x + s * 0.48, 0.46, 2.2)], gun, 0.02)
        box('skirt_band', (0.03, 0.32, 0.4), (x + s * 0.565, 0.24, 1.5), white, 0.008)
        for k in range(6):
            bolt((x + s * 0.565, 0.38, -0.6 + k * 0.48), chrome, up='x')
        box('skirt_glow', (0.025, 0.025, 2.6), (x + s * 0.57, 0.02, 0.6), glow, 0.004)
        text('88', (x + s * 0.57, 0.22, 0.55), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.3, decal_w)
        text('BSTN-88', (x + s * 0.57, 0.08, -0.4), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.08, decal_w)
        # munstycke: fyrkantigt-åttkantigt, dubbla turbinringar
        tube('nozzle', 0.42, 0.33, 0.32, (x, 0.36, 2.7), chrome, n=8, bevel=0.008)
        tube('nozzle_lip', 0.44, 0.37, 0.06, (x, 0.36, 2.85), gun, n=8, bevel=0.005)
        cyl('nozzle_back', 0.34, 0.04, (x, 0.36, 2.58), dark, 8, bevel=0.0)
        cyl('exhaust', 0.3, 0.02, (x, 0.36, 2.61), glow_m, 8, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.3 - k * 0.07, 0.27 - k * 0.07, 0.03, (x, 0.36, 2.64 + k * 0.03), gun, n=8, bevel=0.003)
        cyl('exhaust_core', 0.08, 0.02, (x, 0.36, 2.7), glow_w, 8, bevel=0.0)
        box('pod_under_glow', (0.44, 0.02, 1.4), (x, -0.06, 1.0), glow, 0.004)
        # kablar
        hose_f('hose', [(s * 0.55, 0.78, 0.9), (s * 0.75, 0.88, 1.1), (x - s * 0.32, 0.86, 1.25)], 0.035, rubber, chrome)
        hose_f('hose', [(s * 0.6, 0.66, -0.7), (s * 0.85, 0.72, -0.85), (x - s * 0.36, 0.7, -0.9)], 0.028, white, chrome)
        # sidoluckor på skrovet
        box('hatch', (0.06, 0.24, 0.6), (s * 0.95, 0.42, -0.9), gun, 0.012)
        hose('handle', [(s * 0.99, 0.4, -1.05), (s * 1.02, 0.43, -0.9), (s * 0.99, 0.4, -0.75)], 0.012, chrome)

        # --- V-stjärt: två fenor lutade utåt, vit spets, glödkant
        fx = s * 0.4
        lean = 0.55
        hexa('vfin', [(fx, 0.62, 1.55), (fx + s * 0.07, 0.62, 1.55), (fx + s * 0.07, 0.62, 2.7), (fx, 0.62, 2.7),
                      (fx + s * lean, 1.55, 2.25), (fx + s * (lean + 0.06), 1.55, 2.25), (fx + s * (lean + 0.06), 1.55, 2.85), (fx + s * lean, 1.55, 2.85)], green, 0.012)
        hexa('vfin_tip', [(fx + s * (lean - 0.06), 1.4, 2.18), (fx + s * (lean + 0.01), 1.4, 2.18), (fx + s * (lean + 0.01), 1.4, 2.86), (fx + s * (lean - 0.06), 1.4, 2.86),
                          (fx + s * (lean - 0.005), 1.56, 2.24), (fx + s * (lean + 0.065), 1.56, 2.24), (fx + s * (lean + 0.065), 1.56, 2.87), (fx + s * (lean - 0.005), 1.56, 2.87)], white, 0.008)
        hexa('vfin_glow', [(fx + s * 0.04, 0.68, 2.72), (fx + s * 0.09, 0.68, 2.72), (fx + s * 0.09, 0.68, 2.77), (fx + s * 0.04, 0.68, 2.77),
                           (fx + s * (lean + 0.02), 1.5, 2.87), (fx + s * (lean + 0.07), 1.5, 2.87), (fx + s * (lean + 0.07), 1.5, 2.92), (fx + s * (lean + 0.02), 1.5, 2.92)], glow, 0.004)
        # bakvinge: ändplattor
        hexa('endplate', [(s * 2.05, 0.55, 2.2), (s * 2.12, 0.55, 2.2), (s * 2.12, 0.55, 3.05), (s * 2.05, 0.55, 3.05),
                          (s * 2.05, 1.1, 2.4), (s * 2.12, 1.1, 2.4), (s * 2.12, 1.1, 3.1), (s * 2.05, 1.1, 3.1)], gun, 0.012)
        box('endplate_glow', (0.03, 0.5, 0.03), (s * 2.09, 0.82, 3.08), glow, 0.004)
        box('wing_post', (0.12, 0.3, 0.3), (s * 1.5, 0.95, 2.6), gun, 0.02)
    hexa('rear_wing', [(-2.07, 0.98, 2.35), (2.07, 0.98, 2.35), (2.07, 0.98, 3.0), (-2.07, 0.98, 3.0),
                       (-2.07, 1.06, 2.4), (2.07, 1.06, 2.4), (2.07, 1.03, 3.0), (-2.07, 1.03, 3.0)], white, 0.014)
    plane('hazard_wing', 1.0, 0.36, (0, 1.065, 2.65), hazard)
    box('rear_core', (0.8, 0.42, 0.35), (0, 0.32, 2.85), gun, 0.03)
    for s in (-1, 1):
        box('rear_light', (0.22, 0.05, 0.02), (s * 0.22, 0.42, 3.03), glow_m, 0.005)
    box('keel', (0.08, 0.03, 4.4), (0, -0.0, 0.0), glow, 0.005)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.4), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.6), 65),
    'side': ((17, -0.1, 1.6), (0, -0.1, 0.5), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
    'engine': ((3.4, -7.0, 1.4), (1.3, -2.7, 0.36), 70),
    'nose': ((3.2, 7.5, 1.4), (0.1, 2.7, 0.3), 70),
    'seams': ((2.9, 3.6, 3.0), (0.6, 0.4, 0.5), 65),
}
LIME_RIM = (0.6, 1.0, 0.25)
CYAN_RIM = (0.15, 0.7, 1.0)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    if len(argv) > 1 and argv[1] == 'quick':
        studio(argv[0], 24, (800, 450), {k: VIEWS[k] for k in ('hero', 'top', 'rear')}, LIME_RIM, CYAN_RIM)
    elif len(argv) > 1 and argv[1] == 'mid':
        studio(argv[0], 40, (1200, 675), VIEWS, LIME_RIM, CYAN_RIM)
    else:
        studio(argv[0], views=VIEWS, rim1=LIME_RIM, rim2=CYAN_RIM)
