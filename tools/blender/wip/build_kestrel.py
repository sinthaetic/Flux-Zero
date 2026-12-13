"""KESTREL – detaljerad förhandsvisning, byggd på spelets Kestrel-grundform
(smalt skrov, lång nålnos, framåtpilade tunna vingar, långa smala motorgondoler långt ut och bakåt,
små canards, en hög mittfena; bärnstensgul med svarta racingränder och röda detaljer, nr 23).
Snabbaste och skörast i fältet: ren, polerad lack, lite slitage. Samma helpers som LANS.
Endast lokal rendering. Ingenting här används av spelet."""
import sys, math
import bpy
from build_lans2 import (G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, loft, cyl, cutter,
                         hose, bolt, text, plane, studio)
import build_lans2 as B
from build_mammoth import tube


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.CUTTERS.hide_render = True
    B.BOLT = None

    amber = worn_paint('amber', (0.95, 0.5, 0.02), (0.3, 0.3, 0.32), 0.3, 0.35, scratch=0.35)
    black = worn_paint('black', (0.012, 0.012, 0.015), (0.4, 0.4, 0.42), 0.32, 0.3, scratch=0.3)
    red = worn_paint('red', (0.75, 0.03, 0.02), (0.3, 0.3, 0.32), 0.33, 0.3, scratch=0.3)
    gun = worn_paint('gunmetal', (0.04, 0.042, 0.05), (0.42, 0.42, 0.44), 0.45, 0.4, scratch=0.5)
    carbon = simple('carbon', (0.02, 0.02, 0.024), 0.3, 0.28)
    dark = simple('dark', (0.016, 0.016, 0.019), 0.6, 0.5)
    chrome = simple('trim', (0.72, 0.72, 0.74), 1.0, 0.18)
    rubber = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    glass = simple('glass', (0.25, 0.12, 0.04), 0.0, 0.03, transmission=0.9)
    glow = simple('glow', (1.0, 0.45, 0.05), 0.0, 0.4, (1.0, 0.45, 0.06), 11)
    glow_w = simple('glow_w', (1.0, 0.85, 0.6), 0.0, 0.4, (1.0, 0.82, 0.55), 14)
    glow_r = simple('glow_red', (1.0, 0.08, 0.04), 0.0, 0.4, (1.0, 0.07, 0.03), 10)
    hazard = stripes('hazard', (0.95, 0.5, 0.02), (0.02, 0.02, 0.025))
    decal = simple('decal', (0.015, 0.015, 0.018), 0.0, 0.5)
    decal_w = simple('decal_w', (0.8, 0.8, 0.78), 0.0, 0.5)

    # NACA-intag och ventilspringor (skärare)
    for k in range(4):
        cutter('vent', (0.3, 0.1, 0.03), (0, 0.6, 0.95 + k * 0.08))

    # --- skrov: smalt, lång nålnos, svagt midjat
    rings = [(-3.95, 0.05, 0.04, 0.17), (-3.6, 0.17, 0.08, 0.18), (-2.8, 0.29, 0.13, 0.2), (-1.6, 0.4, 0.19, 0.21),
             (-0.2, 0.5, 0.25, 0.23), (1.2, 0.55, 0.27, 0.23), (2.4, 0.5, 0.24, 0.23), (3.15, 0.36, 0.19, 0.23)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-3.95, -2.7, -1.35, 0.05, 1.45, 2.4, 3.15]
    gap = 0.018
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], amber, bevel=0.012)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # två svarta racingränder längs ryggen (tunna lofts precis över lacken)
    for sx in (-0.11, 0.11):
        pts = [ring_at(z) for z in (-3.55, -2.8, -1.6, -0.2, 1.2, 2.4, 3.0)]
        for (z, hw, hh, cy), (z2, hw2, hh2, cy2) in zip(
                [(zz, r[1], r[2], r[3]) for zz, r in zip((-3.55, -2.8, -1.6, -0.2, 1.2, 2.4, 3.0), pts)][:-1],
                [(zz, r[1], r[2], r[3]) for zz, r in zip((-3.55, -2.8, -1.6, -0.2, 1.2, 2.4, 3.0), pts)][1:]):
            wd = 0.065
            y1 = cy + hh + 0.004; y2 = cy2 + hh2 + 0.004
            hexa('stripe', [(sx - wd, y1 - 0.01, z), (sx + wd, y1 - 0.01, z), (sx + wd, y2 - 0.01, z2), (sx - wd, y2 - 0.01, z2),
                            (sx - wd, y1 + 0.004, z), (sx + wd, y1 + 0.004, z), (sx + wd, y2 + 0.004, z2), (sx - wd, y2 + 0.004, z2)], black, 0.002)

    # --- nos: splitter i kolfiber, pitotrör, ljus
    hexa('splitter', [(-0.42, 0.06, -3.7), (0.42, 0.06, -3.7), (0.55, 0.06, -2.5), (-0.55, 0.06, -2.5),
                      (-0.4, 0.09, -3.68), (0.4, 0.09, -3.68), (0.53, 0.09, -2.5), (-0.53, 0.09, -2.5)], carbon, 0.008)
    for s in (-1, 1):
        hexa('splitter_fence', [(s * 0.5, 0.06, -3.3), (s * 0.52, 0.06, -3.3), (s * 0.57, 0.06, -2.55), (s * 0.55, 0.06, -2.55),
                                (s * 0.5, 0.2, -3.15), (s * 0.52, 0.2, -3.15), (s * 0.57, 0.24, -2.6), (s * 0.55, 0.24, -2.6)], red, 0.004)
        box('headlight', (0.14, 0.035, 0.22), (s * 0.18, 0.2, -3.45), glow_w, 0.006)
    cyl('pitot', 0.018, 0.55, (0, 0.2, -4.2), chrome, 12, bevel=0.004)
    cyl('pitot_tip', 0.026, 0.05, (0, 0.2, -4.48), glow_r, 12, bevel=0.003)
    plane('hazard_nose', 0.22, 0.4, (0, 0.33, -2.95), hazard, (math.radians(-6), 0, 0))
    text('23', (0, 0.405, -1.95), (math.radians(4), 0, math.radians(180)), 0.26, decal)

    # --- canards (små, nära nosen) med röd spets
    for s in (-1, 1):
        hexa('canard', [(s * 0.3, 0.2, -2.35), (s * 0.92, 0.2, -1.95), (s * 0.92, 0.2, -1.7), (s * 0.34, 0.2, -1.6),
                        (s * 0.3, 0.25, -2.3), (s * 0.92, 0.215, -1.94), (s * 0.92, 0.215, -1.72), (s * 0.34, 0.26, -1.62)], amber, 0.006)
        box('canard_tip', (0.035, 0.1, 0.28), (s * 0.93, 0.23, -1.82), red, 0.006)
        box('canard_glow', (0.02, 0.02, 0.2), (s * 0.95, 0.23, -1.82), glow, 0.003)

    # --- kabin: lång, smal droppform, framflyttad
    can = [(-1.55, 0.05, 0.03, 0.42), (-1.15, 0.2, 0.11, 0.43), (-0.4, 0.26, 0.16, 0.45), (0.35, 0.23, 0.12, 0.45), (0.85, 0.05, 0.03, 0.44)]
    loft('canopy', can, glass, bevel=0.01)
    loft('canopy_frame', [(z - 0.04 if i == 0 else z + (0.05 if i == len(can) - 1 else 0), hw + 0.035, hh * 0.7, cy - 0.03) for i, (z, hw, hh, cy) in enumerate(can)], carbon, bevel=0.008)
    hose('canopy_rib', [(-0.25, 0.43, -1.2), (-0.27, 0.6, -0.5), (-0.24, 0.6, 0.3)], 0.012, carbon)
    hose('canopy_rib', [(0.25, 0.43, -1.2), (0.27, 0.6, -0.5), (0.24, 0.6, 0.3)], 0.012, carbon)
    box('seat', (0.24, 0.22, 0.12), (0, 0.5, 0.05), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(0, 0.56, -0.2)); hm = bpy.context.object
    hm.data.materials.append(red); finish(hm, 0, 2)
    box('visor', (0.15, 0.05, 0.04), (0, 0.57, -0.29), black, 0.008)
    box('dash_glow', (0.3, 0.012, 0.025), (0, 0.52, -0.8), glow, 0.004)

    # --- rygg bakom kabinen: kåpa med ventiler, luftintag ovanför (roll hoop)
    hexa('spine', [(-0.36, 0.42, 0.75), (0.36, 0.42, 0.75), (0.32, 0.42, 2.9), (-0.32, 0.42, 2.9),
                   (-0.2, 0.64, 0.9), (0.2, 0.64, 0.9), (0.16, 0.58, 2.8), (-0.16, 0.58, 2.8)], amber, 0.016, cut=True)
    box('vent_floor', (0.3, 0.02, 0.4), (0, 0.55, 1.07), dark, 0.0)
    hexa('airbox', [(-0.17, 0.62, 0.78), (0.17, 0.62, 0.78), (0.15, 0.62, 1.05), (-0.15, 0.62, 1.05),
                    (-0.14, 0.82, 0.82), (0.14, 0.82, 0.82), (0.12, 0.78, 1.05), (-0.12, 0.78, 1.05)], black, 0.012)
    box('airbox_mouth', (0.2, 0.11, 0.02), (0, 0.72, 0.79), dark, 0.004)
    for k in range(3):
        box('airbox_slat', (0.2, 0.012, 0.02), (0, 0.68 + k * 0.035, 0.775), chrome, 0.002)

    # --- mittfena (hög, röd, bakåtsvept) med glödkant och nummer
    hexa('fin', [(-0.035, 0.55, 1.25), (0.035, 0.55, 1.25), (0.035, 0.55, 2.85), (-0.035, 0.55, 2.85),
                 (-0.025, 2.05, 2.45), (0.025, 2.05, 2.45), (0.025, 2.05, 3.05), (-0.025, 2.05, 3.05)], red, 0.01)
    hexa('fin_root', [(-0.08, 0.5, 1.15), (0.08, 0.5, 1.15), (0.08, 0.5, 2.95), (-0.08, 0.5, 2.95),
                      (-0.05, 0.8, 1.6), (0.05, 0.8, 1.6), (0.05, 0.8, 2.9), (-0.05, 0.8, 2.9)], black, 0.012)
    hexa('fin_tip', [(-0.03, 2.04, 2.43), (0.03, 2.04, 2.43), (0.03, 2.04, 3.08), (-0.03, 2.04, 3.08),
                     (-0.03, 2.1, 2.45), (0.03, 2.1, 2.45), (0.03, 2.1, 3.1), (-0.03, 2.1, 3.1)], glow, 0.004)
    hexa('fin_edge', [(-0.04, 0.8, 1.6), (0.04, 0.8, 1.6), (0.04, 0.8, 1.68), (-0.04, 0.8, 1.68),
                      (-0.03, 2.03, 2.44), (0.03, 2.03, 2.44), (0.03, 2.03, 2.5), (-0.03, 2.03, 2.5)], chrome, 0.004)
    for s in (-1, 1):
        text('23', (s * 0.04, 1.45, 2.55), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.34, decal_w)
        text('KSTR', (s * 0.04, 1.05, 2.55), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.1, decal_w)

    for s in (-1, 1):
        x = s * 1.6
        # --- framåtpilad vinge: rot bak vid skrovet, spets fram vid gondolen
        hexa('wing', [(s * 0.45, 0.16, 0.2), (x - s * 0.2, 0.17, -0.5), (x - s * 0.2, 0.17, 0.45), (s * 0.45, 0.16, 2.3),
                      (s * 0.45, 0.28, 0.25), (x - s * 0.2, 0.22, -0.45), (x - s * 0.2, 0.22, 0.45), (s * 0.45, 0.3, 2.2)], amber, 0.01)
        hexa('wing_edge', [(s * 0.46, 0.155, 0.12), (x - s * 0.2, 0.165, -0.58), (x - s * 0.2, 0.165, -0.48), (s * 0.46, 0.155, 0.26),
                           (s * 0.46, 0.27, 0.12), (x - s * 0.2, 0.215, -0.58), (x - s * 0.2, 0.215, -0.48), (s * 0.46, 0.29, 0.26)], chrome, 0.006)
        # svart rand över vingen (racinglivery)
        hexa('wing_stripe', [(s * 0.6, 0.29, 0.75), (x - s * 0.3, 0.225, 0.05), (x - s * 0.3, 0.225, 0.25), (s * 0.6, 0.29, 1.05),
                             (s * 0.6, 0.296, 0.75), (x - s * 0.3, 0.231, 0.05), (x - s * 0.3, 0.231, 0.25), (s * 0.6, 0.296, 1.05)], black, 0.002)
        box('wing_glow', (0.9, 0.02, 0.03), (s * 1.0, 0.15, 0.95), glow, 0.004)
        # klaff i bakkanten
        hexa('flap', [(s * 0.5, 0.16, 2.32), (x - s * 0.25, 0.17, 0.5), (x - s * 0.25, 0.17, 0.62), (s * 0.5, 0.16, 2.45),
                      (s * 0.5, 0.2, 2.32), (x - s * 0.25, 0.2, 0.5), (x - s * 0.25, 0.2, 0.62), (s * 0.5, 0.2, 2.45)], gun, 0.006)

        # --- motorgondol: lång, smal, rund, bakåtskjuten
        pod = [(-1.62, 0.2, 0.19, 0.27), (-1.45, 0.24, 0.23, 0.275), (-0.9, 0.28, 0.27, 0.28), (0.2, 0.31, 0.3, 0.28),
               (1.9, 0.31, 0.3, 0.28), (2.75, 0.28, 0.27, 0.28), (3.05, 0.26, 0.25, 0.28)]
        pseams = [-1.62, -0.65, 0.6, 1.8, 3.05]
        for i, (z0, z1) in enumerate(zip(pseams, pseams[1:])):
            a = z0 + (0.016 if i else 0); b = z1 - (0.016 if i < len(pseams) - 2 else 0)

            def p_at(z):
                for pa, pb in zip(pod, pod[1:]):
                    if pa[0] <= z <= pb[0]:
                        t = (z - pa[0]) / (pb[0] - pa[0])
                        return tuple(pa[k] + (pb[k] - pa[k]) * t for k in range(4))
                return pod[-1]
            inner = [r for r in pod if a < r[0] < b]
            loft('pod_panel', [p_at(a)] + inner + [p_at(b)], black if i == 2 else amber, cx=x, bevel=0.012)
        loft('pod_core', [(z, hw * 0.94, hh * 0.93, cy) for (z, hw, hh, cy) in pod], dark, cx=x, bevel=0)
        # intag fram: ring + konisk spinner
        tube('intake_ring', 0.23, 0.17, 0.1, (x, 0.28, -1.66), chrome, n=16, bevel=0.006)
        cyl('intake_back', 0.18, 0.03, (x, 0.28, -1.55), dark, 16, bevel=0.0)
        for k in range(8):
            a = k / 8 * math.tau
            c, sn = math.cos(a), math.sin(a)
            v = []
            for zz in (-1.6, -1.575):
                for (r, t) in ((0.06, -0.022), (0.17, -0.03), (0.17, 0.03), (0.06, 0.022)):
                    v.append((x + c * r - sn * t, 0.28 + sn * r + c * t, zz))
            hexa('fan_blade', [v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]], gun, 0.003)
        bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.07, radius2=0.0, depth=0.16, location=G(x, 0.28, -1.66))
        sp = bpy.context.object; sp.rotation_euler = (-math.pi / 2, 0, 0); sp.data.materials.append(chrome); finish(sp, 0.004, 2)
        # ventilgaller ovanpå bak, bultrader
        for k in range(6):
            box('pod_vent', (0.3, 0.02, 0.04), (x, 0.565, 2.0 + k * 0.08), dark, 0.004)
        for bz in (-0.55, 0.65, 1.85):
            for bx in (-0.2, 0.2):
                bolt((x + bx, 0.56, bz), chrome, s=0.8)
        # glödlist längs gondolens insida och undersida
        box('pod_strip', (0.03, 0.03, 2.4), (x - s * 0.315, 0.3, 0.6), glow, 0.004)
        box('pod_under_glow', (0.28, 0.02, 1.6), (x, -0.03, 1.4), glow, 0.004)
        # sidonummer
        text('23', (x + s * 0.315, 0.3, 1.2), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.22, decal_w)
        # munstycke: runt, polerat, med turbinringar
        tube('nozzle', 0.27, 0.21, 0.36, (x, 0.28, 3.2), chrome, n=16, bevel=0.006)
        tube('nozzle_lip', 0.285, 0.24, 0.05, (x, 0.28, 3.37), gun, n=16, bevel=0.004)
        for k in range(4):
            box('nozzle_petal', (0.03, 0.08, 0.3), (x + math.cos(k * math.pi / 2 + 0.785) * 0.27, 0.28 + math.sin(k * math.pi / 2 + 0.785) * 0.27, 3.2), gun, 0.005)
        cyl('nozzle_back', 0.21, 0.03, (x, 0.28, 3.06), dark, 16, bevel=0.0)
        cyl('exhaust', 0.19, 0.02, (x, 0.28, 3.09), glow, 16, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.19 - k * 0.045, 0.17 - k * 0.045, 0.025, (x, 0.28, 3.12 + k * 0.03), gun, n=16, bevel=0.002)
        cyl('exhaust_core', 0.05, 0.02, (x, 0.28, 3.18), glow_w, 12, bevel=0.0)
        # navigationsljus på gondolens nos och bakkant
        box('nav_light', (0.05, 0.05, 0.08), (x + s * 0.12, 0.5, -1.3), glow_r if s < 0 else glow, 0.01)
        # liten stabilisator under gondolen
        hexa('pod_keel', [(x - 0.02, 0.02, 1.9), (x + 0.02, 0.02, 1.9), (x + 0.02, 0.02, 2.95), (x - 0.02, 0.02, 2.95),
                          (x - 0.015, -0.2, 2.35), (x + 0.015, -0.2, 2.35), (x + 0.015, -0.2, 2.95), (x - 0.015, -0.2, 2.95)], red, 0.004)
        # stöd och kablar mellan skrov och gondol
        hexa('strut', [(s * 0.45, 0.12, 1.0), (x - s * 0.25, 0.12, 0.4), (x - s * 0.25, 0.12, 1.9), (s * 0.45, 0.12, 2.3),
                       (s * 0.45, 0.2, 1.0), (x - s * 0.25, 0.2, 0.4), (x - s * 0.25, 0.2, 1.9), (s * 0.45, 0.2, 2.3)], dark, 0.008)
        hose('hose', [(s * 0.42, 0.42, 1.4), (s * 0.7, 0.36, 1.55), (s * 1.1, 0.3, 1.5), (x - s * 0.28, 0.4, 1.4)], 0.026, rubber)
        hose('hose', [(s * 0.4, 0.4, 2.0), (s * 0.75, 0.33, 2.05), (x - s * 0.3, 0.36, 2.0)], 0.02, red)
        box('hose_fit', (0.07, 0.06, 0.07), (x - s * 0.29, 0.4, 1.4), chrome, 0.008)
        # sidointag på skrovet
        box('side_intake', (0.1, 0.13, 0.55), (s * 0.47, 0.3, -0.25), dark, 0.01)
        box('side_intake_lip', (0.03, 0.15, 0.57), (s * 0.53, 0.3, -0.25), chrome, 0.006)
        box('side_glow', (0.02, 0.02, 1.4), (s * 0.5, 0.12, 1.6), glow_r, 0.003)
        for k in range(4):
            bolt((s * 0.4, 0.46, -1.2 + k * 0.6), chrome, s=0.8)

    # bak: diffusor, bakljus, kölglöd
    hexa('diffuser', [(-0.38, 0.04, 2.6), (0.38, 0.04, 2.6), (0.42, 0.18, 3.3), (-0.42, 0.18, 3.3),
                      (-0.38, 0.1, 2.6), (0.38, 0.1, 2.6), (0.42, 0.24, 3.3), (-0.42, 0.24, 3.3)], carbon, 0.008)
    for k in range(4):
        box('diffuser_fin', (0.015, 0.1, 0.6), (-0.27 + k * 0.18, 0.12, 3.0), carbon, 0.003)
    box('rear_light', (0.4, 0.04, 0.02), (0, 0.33, 3.33), glow_r, 0.004)
    box('rain_light', (0.08, 0.08, 0.02), (0, 0.22, 3.34), glow_r, 0.004)
    box('keel', (0.06, 0.03, 4.6), (0, 0.02, 0.2), glow, 0.005)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.5), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.7), 65),
    'side': ((17, -0.1, 1.6), (0, -0.1, 0.7), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
    'engine': ((3.6, -7.2, 1.3), (1.6, -3.2, 0.28), 70),
    'nose': ((3.0, 7.6, 1.3), (0.1, 3.0, 0.2), 70),
    'seams': ((2.9, 3.6, 3.0), (0.6, 0.4, 0.45), 65),
}
AMBER_RIM = (1.0, 0.5, 0.08)
RED_RIM = (1.0, 0.12, 0.1)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    if len(argv) > 1 and argv[1] == 'quick':
        studio(argv[0], 24, (800, 450), {k: VIEWS[k] for k in ('hero', 'top', 'side')}, AMBER_RIM, (0.15, 0.7, 1.0))
    elif len(argv) > 1 and argv[1] == 'mid':
        studio(argv[0], 40, (1200, 675), VIEWS, AMBER_RIM, (0.15, 0.7, 1.0))
    else:
        studio(argv[0], views=VIEWS, rim1=AMBER_RIM, rim2=(0.15, 0.7, 1.0))
