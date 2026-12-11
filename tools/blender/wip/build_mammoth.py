"""MAMMOTH – detaljerad förhandsvisning, byggd på spelets Mammoth-grundform
(brett lågt skrov, kort trubbig nos, tunga poddar nära skrovet, stor bakvinge på stolpar, ingen fena,
grått med orange band, nummer 99, mycket slitage). Samma arbetsflöde och helpers som LANS.
Endast lokal rendering. Ingenting här används av spelet."""
import sys, math
import bpy
from build_lans2 import (G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, loft, cyl, cutter,
                         hose, bolt, text, plane, studio)
import build_lans2 as B


def tube(name, r_out, r_in, length, pos, mat, n=8, bevel=0.012):
    """Rör längs spelets z-axel (åttakantigt som standard) – för munstycken och intagsringar."""
    x, y, z = pos
    v = []
    for zz in (z - length / 2, z + length / 2):
        for r in (r_out, r_in):
            for k in range(n):
                a = (k + 0.5) / n * math.tau
                v.append((x + math.cos(a) * r, y + math.sin(a) * r, zz))
    f = []
    O0, I0, O1, I1 = 0, n, 2 * n, 3 * n
    for k in range(n):
        k2 = (k + 1) % n
        f.append((O0 + k, O0 + k2, O1 + k2, O1 + k))      # utsida
        f.append((I0 + k, I1 + k, I1 + k2, I0 + k2))      # insida
        f.append((O0 + k, I0 + k, I0 + k2, O0 + k2))      # fram
        f.append((O1 + k, O1 + k2, I1 + k2, I1 + k))      # bak
    return finish(mesh_from(name, v, f, mat), bevel, 2, 30)


def hose_f(name, pts, r, mat, fit):
    """Slang med kopplingar i båda ändar, så den aldrig slutar tvärt i plåten."""
    hose(name, pts, r, mat)
    for p in (pts[0], pts[-1]):
        box('fitting', (r * 3.2, r * 2.4, r * 3.2), p, fit, 0.008)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.CUTTERS.hide_render = True
    B.BOLT = None

    paint = worn_paint('paint', (0.4, 0.415, 0.44), (0.12, 0.12, 0.13), 0.48, 1.0, scratch=1.0)
    orange = worn_paint('orange', (0.95, 0.24, 0.0), (0.25, 0.25, 0.27), 0.4, 0.8, scratch=0.9)
    gun = worn_paint('gunmetal', (0.035, 0.038, 0.045), (0.42, 0.42, 0.44), 0.5, 0.5, scratch=1.0)
    dark = simple('dark', (0.018, 0.019, 0.022), 0.6, 0.5)
    chrome = simple('trim', (0.66, 0.67, 0.7), 1.0, 0.28)
    rubber = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    glass = simple('glass', (0.9, 0.7, 0.45), 0.0, 0.02, transmission=0.95)
    glow = simple('glow', (1.0, 0.55, 0.1), 0.0, 0.4, (1.0, 0.5, 0.08), 10)
    glow_w = simple('glow_w', (1.0, 0.9, 0.75), 0.0, 0.4, (1.0, 0.88, 0.7), 14)
    hazard = stripes('hazard', (0.95, 0.3, 0.0), (0.03, 0.03, 0.035))
    decal = simple('decal', (0.02, 0.02, 0.025), 0.0, 0.5)
    decal_w = simple('decal_w', (0.75, 0.75, 0.72), 0.0, 0.5)

    # ventilspringor i ryggens kåpa
    for k in range(6):
        cutter('vent', (0.5, 0.12, 0.04), (0, 0.86, 0.95 + k * 0.1))

    # --- skrov: brett, lågt, kort trubbig nos
    rings = [(-2.95, 0.72, 0.17, 0.26), (-2.6, 0.84, 0.24, 0.27), (-1.4, 0.95, 0.32, 0.29), (0.3, 1.0, 0.38, 0.31),
             (2.2, 0.98, 0.38, 0.31), (3.05, 0.84, 0.3, 0.3)]
    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-2.95, -2.1, -1.0, -0.55, 0.6, 1.9, 3.05]
    mats = [paint, paint, orange, paint, paint, paint]
    gap = 0.022
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], mats[i], bevel=0.014)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # svart tunn kantlinje runt det orange bandet (bandlivery)
    for zb in (-1.03, -0.52):
        r = ring_at(zb)
        loft('band_edge', [(zb - 0.03, r[1] * 1.005, r[2] * 1.01, r[3]), (zb + 0.03, r[1] * 1.005, r[2] * 1.01, r[3])], gun, bevel=0.004)

    # --- frontstötfångare (pansarbalk) med varningsrand, lampor och bogserkrokar
    box('bumper', (2.6, 0.26, 0.34), (0, 0.13, -3.05), gun, 0.04)
    box('bumper_lip', (2.3, 0.06, 0.2), (0, -0.02, -3.12), dark, 0.01)
    plane('hazard_bumper', 2.2, 0.22, (0, 0.265, -3.05), hazard)
    for s in (-1, 1):
        box('bumper_end', (0.3, 0.34, 0.44), (s * 1.3, 0.15, -3.0), gun, 0.05)
        box('headlight', (0.22, 0.07, 0.02), (s * 0.95, 0.14, -3.225), glow_w, 0.008)
        box('headlight_amber', (0.1, 0.07, 0.02), (s * 0.66, 0.14, -3.225), glow, 0.008)
        cyl('tow_hook', 0.05, 0.12, (s * 0.35, 0.05, -3.26), chrome, 12, bevel=0.008)
        for k in range(3):
            bolt((s * (0.55 + k * 0.25), 0.27, -2.97), chrome)
    # kylargaller i nosens front, ovanför stötfångaren
    box('grille_frame', (1.25, 0.16, 0.05), (0, 0.36, -2.97), gun, 0.015)
    box('grille_back', (1.12, 0.11, 0.02), (0, 0.36, -2.985), dark, 0.0)
    for k in range(9):
        box('grille_slat', (0.025, 0.11, 0.04), (-0.48 + k * 0.12, 0.36, -2.99), chrome, 0.004)
    # nospansar: lutande plåt över nosen
    hexa('nose_armor', [(-0.7, 0.42, -2.9), (0.7, 0.42, -2.9), (0.85, 0.55, -1.75), (-0.85, 0.55, -1.75),
                        (-0.6, 0.48, -2.85), (0.6, 0.48, -2.85), (0.72, 0.66, -1.8), (-0.72, 0.66, -1.8)], orange, 0.02)
    for s in (-1, 1):
        for k in range(3):
            bolt((s * 0.62, 0.6 + k * 0.025, -2.6 + k * 0.35), chrome)
    plane('hazard_nose', 0.9, 0.18, (0, 0.665, -1.9), hazard, (math.radians(-6), 0, 0))

    # --- kabin: stor, framflyttad, med skyddsbågar
    loft('canopy', [(-1.6, 0.06, 0.03, 0.68), (-1.3, 0.34, 0.13, 0.69), (-0.6, 0.42, 0.2, 0.7), (0.2, 0.38, 0.16, 0.69), (0.5, 0.08, 0.03, 0.67)], glass, bevel=0.01)
    loft('canopy_frame', [(-1.66, 0.1, 0.05, 0.65), (-1.3, 0.38, 0.1, 0.66), (-0.6, 0.47, 0.13, 0.67), (0.25, 0.43, 0.1, 0.66), (0.58, 0.1, 0.05, 0.65)], gun, bevel=0.01)
    can = [(-1.6, 0.06, 0.03, 0.68), (-1.3, 0.34, 0.13, 0.69), (-0.6, 0.42, 0.2, 0.7), (0.2, 0.38, 0.16, 0.69), (0.5, 0.08, 0.03, 0.67)]
    def can_at(z):
        for a, b in zip(can, can[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
    for zc in (-1.0, -0.45, 0.05):
        _, hw, hh, cy = can_at(zc)
        top = cy + hh + 0.05
        hose('cage', [(-hw - 0.05, 0.7, zc), (-hw - 0.03, cy + 0.4 * hh + 0.05, zc), (-hw * 0.7, top, zc), (0, top + 0.01, zc),
                      (hw * 0.7, top, zc), (hw + 0.03, cy + 0.4 * hh + 0.05, zc), (hw + 0.05, 0.7, zc)], 0.024, dark)
        for s in (-1, 1):
            box('cage_mount', (0.08, 0.05, 0.08), (s * (hw + 0.05), 0.7, zc), gun, 0.01)
    # förare och instrument (syns genom glaset)
    box('seat', (0.3, 0.26, 0.14), (0, 0.78, -0.15), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=G(0, 0.83, -0.42)); hm = bpy.context.object
    hm.data.materials.append(orange); finish(hm, 0, 2)
    box('visor', (0.18, 0.06, 0.05), (0, 0.84, -0.53), gun, 0.01)
    box('dash', (0.5, 0.06, 0.18), (0, 0.74, -1.05), dark, 0.02)
    box('dash_glow', (0.36, 0.015, 0.03), (0, 0.775, -1.0), glow, 0.004)

    # --- rygg: kåpa med ventiler, avgasstaplar, ljusbalk
    hexa('spine', [(-0.55, 0.62, 0.6), (0.55, 0.62, 0.6), (0.6, 0.62, 2.7), (-0.6, 0.62, 2.7),
                   (-0.38, 0.86, 0.75), (0.38, 0.86, 0.75), (0.42, 0.86, 2.55), (-0.42, 0.86, 2.55)], paint, 0.02, cut=True)
    box('vent_floor', (0.5, 0.02, 0.62), (0, 0.79, 1.2), dark, 0.0)
    for s in (-1, 1):
        cyl('stack', 0.085, 0.42, (s * 0.5, 0.98, 2.2), chrome, 12, axis='y', bevel=0.008)
        cyl('stack_tip', 0.095, 0.06, (s * 0.5, 1.2, 2.2), dark, 12, axis='y', bevel=0.006)
        cyl('stack_glow', 0.06, 0.02, (s * 0.5, 1.235, 2.2), glow, 12, axis='y', bevel=0.0)
        cyl('stack_band', 0.093, 0.05, (s * 0.5, 0.9, 2.2), orange, 12, axis='y', bevel=0.005)
    box('lightbar', (0.7, 0.07, 0.1), (0, 0.9, 0.62), gun, 0.015)
    for k in range(4):
        box('lightbar_lamp', (0.12, 0.05, 0.02), (-0.27 + k * 0.18, 0.9, 0.565), glow, 0.005)
    box('antenna_base', (0.14, 0.07, 0.16), (-0.3, 0.9, 2.6), gun, 0.012)
    cyl('antenna', 0.03, 0.55, (-0.3, 1.2, 2.6), dark, 12, axis='y', bevel=0.006)
    cyl('antenna_tip', 0.04, 0.05, (-0.3, 1.49, 2.6), glow, 12, axis='y', bevel=0.004)

    for s in (-1, 1):
        # serviceluckor med handtag
        for zc, ln in ((-1.15, 0.5), (-0.5, 0.42)):
            box('hatch', (0.22, 0.05, ln), (s * 0.62, 0.65 + (zc + 1.4) * 0.03, zc), gun, 0.012)
            hose('handle', [(s * 0.58, 0.68 + (zc + 1.4) * 0.03, zc - 0.08), (s * 0.58, 0.72 + (zc + 1.4) * 0.03, zc), (s * 0.58, 0.68 + (zc + 1.4) * 0.03, zc + 0.08)], 0.012, chrome)
        # kanister med spännband
        cyl('canister', 0.08, 0.62, (s * 0.66, 0.77, 0.2), paint, 16)
        cyl('canister_cap', 0.05, 0.04, (s * 0.66, 0.77, -0.13), chrome, 12)
        for zb in (0.02, 0.38):
            cyl('canister_strap', 0.086, 0.04, (s * 0.66, 0.77, zb), orange, 16, bevel=0.004)
        # grepplist längs skrovkanten
        hose('rail', [(s * 0.86, 0.58, -1.7), (s * 0.88, 0.64, -1.55), (s * 0.9, 0.66, -0.7), (s * 0.92, 0.64, 0.1), (s * 0.92, 0.6, 0.25)], 0.018, chrome)
    for s in (-1, 1):
        x = s * 1.5
        # --- motorpodd: tung, åttakantig, nära skrovet
        loft('pod', [(-1.75, 0.3, 0.24, 0.32), (-1.5, 0.48, 0.38, 0.33), (0.0, 0.55, 0.43, 0.34),
                     (2.45, 0.55, 0.43, 0.34), (2.9, 0.5, 0.39, 0.34)], paint, cx=x, bevel=0.02)
        # intag fram
        tube('intake_ring', 0.3, 0.23, 0.12, (x, 0.32, -1.76), chrome)
        cyl('intake_back', 0.24, 0.04, (x, 0.32, -1.72), dark, 8, bevel=0.0)
        for k in range(4):
            box('intake_slat', (0.42, 0.025, 0.04), (x, 0.17 + k * 0.1, -1.78), gun, 0.005)
        # pansar ovanpå (heavy) med bultar och orange band
        box('pod_armor', (0.78, 0.14, 2.3), (x, 0.82, 0.55), gun, 0.03)
        box('pod_armor_band', (0.8, 0.15, 0.5), (x, 0.825, 1.2), orange, 0.02)
        for bz in (-0.45, 0.1, 0.65, 1.55):
            for bx in (-0.31, 0.31):
                bolt((x + bx, 0.895, bz), chrome)
        for k in range(5):
            box('pod_fin', (0.62, 0.06, 0.035), (x, 0.92, -0.3 + k * 0.09), chrome, 0.006)
        # sidokjol (stötskydd) på utsidan med bultrad
        box('skirt', (0.1, 0.52, 2.9), (x + s * 0.6, 0.3, 0.45), gun, 0.025)
        box('skirt_glow', (0.03, 0.03, 2.4), (x + s * 0.66, 0.06, 0.45), glow, 0.005)
        for k in range(6):
            bolt((x + s * 0.655, 0.47, -0.7 + k * 0.46), chrome, up='x')
        text('99', (x + s * 0.656, 0.3, 1.55), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.34, decal_w)
        text('MMT-99', (x + s * 0.656, 0.12, 0.2), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.085, decal_w)
        # munstycke: åttakantigt rör, mörk botten, glöd, turbinringar
        tube('nozzle', 0.42, 0.33, 0.34, (x, 0.34, 3.05), chrome)
        tube('nozzle_lip', 0.44, 0.38, 0.06, (x, 0.34, 3.2), gun, bevel=0.006)
        cyl('nozzle_back', 0.34, 0.04, (x, 0.34, 2.94), dark, 8, bevel=0.0)
        cyl('exhaust', 0.29, 0.02, (x, 0.34, 2.97), glow, 8, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.3 - k * 0.07, 0.27 - k * 0.07, 0.03, (x, 0.34, 3.0 + k * 0.03), gun, bevel=0.003)
        cyl('exhaust_core', 0.08, 0.03, (x, 0.34, 3.06), glow_w, 8, bevel=0.0)
        box('pod_under_glow', (0.5, 0.025, 1.4), (x, -0.08, 1.6), glow, 0.005)
        # tjockt stöd mellan skrov och podd
        hexa('strut', [(s * 0.9, 0.12, -0.6), (x - s * 0.4, 0.12, -0.7), (x - s * 0.4, 0.12, 2.3), (s * 0.9, 0.12, 2.2),
                       (s * 0.9, 0.42, -0.5), (x - s * 0.4, 0.46, -0.6), (x - s * 0.4, 0.46, 2.2), (s * 0.9, 0.42, 2.1)], dark, 0.012)
        # kablar
        hose_f('hose', [(s * 0.62, 0.7, 0.3), (s * 0.85, 0.8, 0.5), (s * 1.0, 0.82, 0.9), (x - s * 0.32, 0.8, 1.0)], 0.04, rubber, chrome)
        hose_f('hose', [(s * 0.55, 0.72, 1.6), (s * 0.8, 0.85, 1.75), (x - s * 0.34, 0.84, 1.9)], 0.034, orange, chrome)
        hose_f('hose', [(s * 0.74, 0.65, -0.9), (s * 0.95, 0.74, -1.1), (x - s * 0.2, 0.7, -1.35)], 0.03, rubber, chrome)
        # hörnskydd på skrovets sida
        box('hull_guard', (0.08, 0.3, 1.6), (s * 0.98, 0.2, -2.0), gun, 0.02)

        # --- bakvinge: stolpar + ändplattor
        box('wing_post', (0.14, 0.5, 0.42), (s * 0.75, 0.98, 2.6), gun, 0.02)
        for k in range(2):
            bolt((s * 0.82, 0.9 + k * 0.15, 2.38), chrome, up='y', s=0.8)
        hexa('endplate', [(s * 2.3, 0.6, 2.25), (s * 2.38, 0.6, 2.25), (s * 2.38, 0.6, 3.3), (s * 2.3, 0.6, 3.3),
                          (s * 2.3, 1.55, 2.5), (s * 2.38, 1.55, 2.5), (s * 2.38, 1.55, 3.35), (s * 2.3, 1.55, 3.35)], gun, 0.012)
        hexa('endplate_band', [(s * 2.385, 0.8, 2.6), (s * 2.395, 0.8, 2.6), (s * 2.395, 0.8, 3.1), (s * 2.385, 0.8, 3.1),
                               (s * 2.385, 1.3, 2.72), (s * 2.395, 1.3, 2.72), (s * 2.395, 1.3, 3.15), (s * 2.385, 1.3, 3.15)], orange, 0.003)
        box('endplate_glow', (0.04, 0.9, 0.04), (s * 2.34, 1.05, 3.33), glow, 0.005)
        text('99', (s * 2.4, 1.05, 2.9), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.26, decal)
    # vingblad
    hexa('rear_wing', [(-2.3, 1.2, 2.4), (2.3, 1.2, 2.4), (2.3, 1.2, 3.2), (-2.3, 1.2, 3.2),
                       (-2.3, 1.29, 2.45), (2.3, 1.29, 2.45), (2.3, 1.25, 3.2), (-2.3, 1.25, 3.2)], paint, 0.015)
    hexa('wing_flap', [(-2.28, 1.24, 3.22), (2.28, 1.24, 3.22), (2.28, 1.3, 3.55), (-2.28, 1.3, 3.55),
                       (-2.28, 1.28, 3.22), (2.28, 1.28, 3.22), (2.28, 1.34, 3.55), (-2.28, 1.34, 3.55)], gun, 0.01)
    plane('hazard_wing', 1.2, 0.45, (0, 1.295, 2.8), hazard)
    box('wing_glow', (4.4, 0.03, 0.03), (0, 1.18, 2.4), glow, 0.005)
    # bak: mittpanel, bakljus, kölglöd
    box('rear_core', (0.9, 0.45, 0.4), (0, 0.33, 3.15), gun, 0.03)
    for s in (-1, 1):
        box('rear_light', (0.25, 0.06, 0.02), (s * 0.25, 0.42, 3.36), glow, 0.005)
    plane('hazard_rear', 0.7, 0.2, (0, 0.3, 3.36), hazard, (math.radians(90), 0, 0))
    box('keel', (0.08, 0.03, 4.6), (0, -0.02, 0.0), glow, 0.005)
    text('99', (0, 0.583, -2.3), (math.radians(9.7), 0, math.radians(180)), 0.3, decal)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.3), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.5), 65),
    'side': ((17, -0.1, 1.6), (0, -0.1, 0.4), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
    'engine': ((3.4, -7.0, 1.4), (1.5, -3.05, 0.34), 70),
    'nose': ((3.2, 7.5, 1.4), (0.1, 2.9, 0.2), 70),
    'seams': ((2.9, 3.6, 3.0), (0.6, 0.4, 0.45), 65),
}
ORANGE_RIM = (1.0, 0.42, 0.06)
CYAN_RIM = (0.15, 0.7, 1.0)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    if len(argv) > 1 and argv[1] == 'quick':
        studio(argv[0], 24, (800, 450), {k: VIEWS[k] for k in ('hero', 'seams')}, ORANGE_RIM, CYAN_RIM)
    else:
        studio(argv[0], views=VIEWS, rim1=ORANGE_RIM, rim2=CYAN_RIM)
