"""EMBER – detaljerad förhandsvisning, byggd på spelets Ember-grundform
(trubbig nos, breda gondoler, bred bakvinge, små canards, ingen fena, kabin långt bak; röd med svart och
gula flammor, nr 66). Boostspecialisten som en hotrod: kompressor med luftscoop på huven, avgasrör
längs sidorna, flamlackering, kabin bak som en dragster. Medelslitage, sot vid avgaserna.
Endast lokal rendering. Ingenting här används av spelet."""
import sys, math
import bpy
from build_lans2 import (G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, loft, cyl, cutter,
                         hose, bolt, text, plane, studio)
import build_lans2 as B
from build_mammoth import tube


def flame(name, x, y0, z0, length, height, side, mat, lift=0.004):
    """Flamtunga på en sida (x fast): spetsig bakåt, våg i överkanten."""
    pts = [(0.0, 0.0), (0.25, 0.55), (0.45, 0.35), (0.7, 0.75), (1.0, 0.15), (0.72, 0.1), (0.5, -0.15), (0.2, -0.2)]
    v = []
    for dx in (0.0, lift):
        for (u, w) in pts:
            v.append((x + side * dx, y0 + w * height, z0 + u * length))
    n = len(pts)
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        f.append((i, i + n, j + n, j))
    return finish(mesh_from(name, v, f, mat), 0, 1)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.CUTTERS.hide_render = True
    B.BOLT = None

    red = worn_paint('red', (0.55, 0.02, 0.025), (0.3, 0.3, 0.32), 0.3, 0.6, scratch=0.5)
    black = worn_paint('black', (0.012, 0.01, 0.01), (0.35, 0.35, 0.37), 0.35, 0.6, scratch=0.5)
    yellow = worn_paint('yellow', (1.0, 0.72, 0.0), (0.3, 0.3, 0.32), 0.35, 0.4, scratch=0.4)
    orange = worn_paint('orange', (1.0, 0.3, 0.0), (0.3, 0.3, 0.32), 0.35, 0.4, scratch=0.4)
    gun = worn_paint('gunmetal', (0.035, 0.03, 0.03), (0.42, 0.42, 0.44), 0.5, 0.7, scratch=0.7)
    dark = simple('dark', (0.016, 0.012, 0.012), 0.6, 0.5)
    chrome = simple('trim', (0.78, 0.76, 0.74), 1.0, 0.12)
    brass = simple('brass', (0.75, 0.5, 0.2), 1.0, 0.3)
    rubber = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    glass = simple('glass', (0.25, 0.08, 0.04), 0.0, 0.03, transmission=0.88)
    glow = simple('glow', (1.0, 0.3, 0.08), 0.0, 0.4, (1.0, 0.28, 0.06), 11)
    glow_y = simple('glow_yellow', (1.0, 0.85, 0.1), 0.0, 0.4, (1.0, 0.8, 0.1), 11)
    glow_w = simple('glow_w', (1.0, 0.9, 0.7), 0.0, 0.4, (1.0, 0.88, 0.65), 14)
    fl_y = simple('flame_yellow', (1.0, 0.72, 0.02), 0.0, 0.35)
    fl_o = simple('flame_orange', (1.0, 0.28, 0.0), 0.0, 0.35)
    hazard = stripes('hazard', (1.0, 0.75, 0.0), (0.02, 0.02, 0.02))
    decal = simple('decal', (0.012, 0.01, 0.01), 0.0, 0.5)
    decal_w = simple('decal_w', (0.92, 0.9, 0.86), 0.0, 0.5)

    # --- skrov: brett, kort trubbig nos, hög rygg bak
    rings = [(-2.75, 0.6, 0.14, 0.23), (-2.5, 0.72, 0.2, 0.24), (-1.4, 0.82, 0.26, 0.26), (0.2, 0.86, 0.3, 0.27),
             (1.8, 0.8, 0.31, 0.28), (2.7, 0.62, 0.26, 0.28)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-2.75, -1.6, -0.2, 1.1, 1.9, 2.7]
    mats = [red, red, red, black, red]
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (0.018 if i else 0); b = z1 - (0.018 if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], mats[i], bevel=0.014)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # flammor på huven
    for s in (-1, 1):
        hexa('hood_flame', [(s * 0.1, 0.49, -2.6), (s * 0.35, 0.49, -2.5), (s * 0.5, 0.53, -1.6), (s * 0.18, 0.53, -1.3),
                            (s * 0.1, 0.5, -2.6), (s * 0.35, 0.5, -2.5), (s * 0.5, 0.54, -1.6), (s * 0.18, 0.54, -1.3)], fl_y, 0.002)
        hexa('hood_flame_tip', [(s * 0.2, 0.535, -1.6), (s * 0.45, 0.535, -1.55), (s * 0.42, 0.55, -0.9), (s * 0.3, 0.55, -1.05),
                                (s * 0.2, 0.545, -1.6), (s * 0.45, 0.545, -1.55), (s * 0.42, 0.56, -0.9), (s * 0.3, 0.56, -1.05)], fl_o, 0.002)

    # --- front: galler, stötfångare, strålkastare
    box('bumper', (1.55, 0.16, 0.22), (0, 0.12, -2.82), chrome, 0.04)
    box('grille', (1.0, 0.2, 0.04), (0, 0.32, -2.78), dark, 0.01)
    for k in range(7):
        box('grille_bar', (0.03, 0.18, 0.05), (-0.42 + k * 0.14, 0.32, -2.8), chrome, 0.005)
    for s in (-1, 1):
        cyl('headlight_ring', 0.1, 0.06, (s * 0.62, 0.3, -2.77), chrome, 16, bevel=0.006)
        cyl('headlight', 0.075, 0.02, (s * 0.62, 0.3, -2.8), glow_w, 16, bevel=0.0)
        hexa('canard', [(s * 0.75, 0.16, -2.6), (s * 1.3, 0.18, -2.35), (s * 1.3, 0.18, -2.1), (s * 0.78, 0.16, -2.0),
                        (s * 0.75, 0.22, -2.55), (s * 1.3, 0.2, -2.34), (s * 1.3, 0.2, -2.12), (s * 0.78, 0.22, -2.05)], black, 0.006)
        box('canard_end', (0.04, 0.14, 0.34), (s * 1.32, 0.2, -2.24), yellow, 0.006)
    text('66', (0, 0.555, -0.6), (math.radians(2), 0, math.radians(180)), 0.3, decal_w)

    # --- kompressor + scoop mitt på huven (hotrod)
    box('blower_base', (0.62, 0.12, 0.9), (0, 0.62, -0.75), gun, 0.02)
    box('blower', (0.52, 0.26, 0.75), (0, 0.8, -0.75), chrome, 0.04)
    for k in range(6):
        box('blower_rib', (0.54, 0.02, 0.03), (0, 0.9, -1.05 + k * 0.12), gun, 0.004)
    hexa('scoop', [(-0.3, 0.93, -1.2), (0.3, 0.93, -1.2), (0.3, 0.93, -0.3), (-0.3, 0.93, -0.3),
                   (-0.27, 1.18, -1.15), (0.27, 1.18, -1.15), (0.25, 1.05, -0.35), (-0.25, 1.05, -0.35)], black, 0.015)
    box('scoop_mouth', (0.44, 0.17, 0.02), (0, 1.06, -1.2), dark, 0.004)
    for k in range(3):
        box('scoop_bar', (0.46, 0.012, 0.025), (0, 1.0 + k * 0.05, -1.21), chrome, 0.002)
    box('scoop_glow', (0.4, 0.02, 0.02), (0, 0.98, -1.205), glow, 0.003)
    for s in (-1, 1):
        cyl('blower_pulley', 0.1, 0.05, (s * 0.15, 0.68, -1.17), brass, 16, bevel=0.005)
    hose('belt', [(-0.15, 0.78, -1.2), (0, 0.6, -1.2), (0.15, 0.78, -1.2)], 0.012, rubber)

    # --- kabin långt bak (dragster), liten bubbla
    can = [(0.35, 0.05, 0.03, 0.56), (0.65, 0.25, 0.12, 0.57), (1.15, 0.3, 0.17, 0.59), (1.65, 0.25, 0.12, 0.58), (1.95, 0.05, 0.03, 0.57)]
    loft('canopy', can, glass, bevel=0.01)
    loft('canopy_frame', [(z, hw + 0.035, hh * 0.65, cy - 0.03) for (z, hw, hh, cy) in can], black, bevel=0.008)
    hose('rollbar', [(-0.33, 0.56, 1.75), (-0.3, 0.86, 1.75), (0, 0.92, 1.75), (0.3, 0.86, 1.75), (0.33, 0.56, 1.75)], 0.025, chrome)
    box('seat', (0.26, 0.22, 0.12), (0, 0.62, 1.4), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(0, 0.68, 1.15)); hm = bpy.context.object
    hm.data.materials.append(yellow); finish(hm, 0, 2)
    box('visor', (0.15, 0.05, 0.04), (0, 0.69, 1.06), black, 0.008)

    for s in (-1, 1):
        x = s * 1.55
        # --- bred korta vinge/sidokåpa
        hexa('wing', [(s * 0.82, 0.18, -1.2), (x - s * 0.35, 0.18, -0.9), (x - s * 0.35, 0.18, 1.9), (s * 0.82, 0.18, 2.2),
                      (s * 0.82, 0.38, -1.1), (x - s * 0.35, 0.34, -0.85), (x - s * 0.35, 0.34, 1.85), (s * 0.82, 0.38, 2.1)], red, 0.014)
        # --- sidoavgasrör (hotrod) från skrovet bak längs vingen
        for k in range(3):
            zz = -0.6 + k * 0.45
            hose('header', [(s * 0.82, 0.3, zz), (s * 0.95, 0.42, zz + 0.1), (s * 1.0, 0.42, zz + 0.4)], 0.035, chrome)
        cyl('side_pipe', 0.07, 2.0, (s * 1.0, 0.42, 1.0), chrome, 16, bevel=0.006)
        cyl('side_pipe_tip', 0.08, 0.08, (s * 1.0, 0.42, 2.02), gun, 16, bevel=0.005)
        cyl('side_pipe_glow', 0.05, 0.02, (s * 1.0, 0.42, 2.06), glow, 16, bevel=0.0)
        for zz in (0.5, 1.5):
            cyl('pipe_clamp', 0.08, 0.04, (s * 1.0, 0.42, zz), black, 16, bevel=0.004)
        # --- gondol: bred, tjock
        pod = [(-1.5, 0.3, 0.26, 0.32), (-1.3, 0.38, 0.33, 0.33), (-0.6, 0.44, 0.38, 0.34), (1.6, 0.44, 0.38, 0.34),
               (2.5, 0.41, 0.36, 0.34), (2.8, 0.38, 0.34, 0.34)]
        pseams = [-1.5, -0.4, 0.9, 1.9, 2.8]
        pm = [red, black, red, red]

        def p_at(z):
            for pa, pb in zip(pod, pod[1:]):
                if pa[0] <= z <= pb[0]:
                    t = (z - pa[0]) / (pb[0] - pa[0])
                    return tuple(pa[k] + (pb[k] - pa[k]) * t for k in range(4))
            return pod[-1]
        for i, (z0, z1) in enumerate(zip(pseams, pseams[1:])):
            a = z0 + (0.018 if i else 0); b = z1 - (0.018 if i < len(pseams) - 2 else 0)
            inner = [r for r in pod if a < r[0] < b]
            loft('pod_panel', [p_at(a)] + inner + [p_at(b)], pm[i], cx=x, bevel=0.014)
        loft('pod_core', [(z, hw * 0.94, hh * 0.93, cy) for (z, hw, hh, cy) in pod], dark, cx=x, bevel=0)
        # flammor på gondolens utsida
        flame('pod_flame_o', x + s * 0.455, 0.26, -1.2, 1.8, 0.28, s, fl_o, 0.004)
        flame('pod_flame_y', x + s * 0.46, 0.28, -1.1, 1.4, 0.18, s, fl_y, 0.004)
        text('66', (x + s * 0.455, 0.34, 1.4), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.3, decal_w)
        # intag: runt med galler
        tube('intake_ring', 0.32, 0.25, 0.1, (x, 0.34, -1.52), chrome, n=16, bevel=0.006)
        cyl('intake_back', 0.26, 0.03, (x, 0.34, -1.46), dark, 16, bevel=0.0)
        for k in range(5):
            box('intake_bar', (0.5, 0.02, 0.03), (x, 0.18 + k * 0.08, -1.55), chrome, 0.003)
        # kylflänsar ovanpå, bultar
        for k in range(7):
            box('pod_fin', (0.5, 0.06, 0.035), (x, 0.74, 1.95 + k * 0.08), chrome, 0.005)
        for bz in (-0.8, 0.3, 1.4):
            for bx in (-0.25, 0.25):
                bolt((x + bx, 0.715, bz), chrome, s=0.9)
        # munstycke: stort, runt, sotigt
        tube('nozzle', 0.42, 0.33, 0.34, (x, 0.34, 2.95), gun, n=16, bevel=0.008)
        tube('nozzle_lip', 0.44, 0.38, 0.06, (x, 0.34, 3.1), chrome, n=16, bevel=0.005)
        cyl('nozzle_back', 0.34, 0.04, (x, 0.34, 2.82), dark, 16, bevel=0.0)
        cyl('exhaust', 0.3, 0.02, (x, 0.34, 2.85), glow, 16, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.3 - k * 0.07, 0.27 - k * 0.07, 0.03, (x, 0.34, 2.88 + k * 0.03), gun, n=16, bevel=0.003)
        cyl('exhaust_core', 0.09, 0.02, (x, 0.34, 2.95), glow_y, 16, bevel=0.0)
        box('pod_under_glow', (0.4, 0.02, 1.6), (x, -0.07, 0.9), glow, 0.004)
        box('pod_strip', (0.03, 0.03, 2.4), (x - s * 0.445, 0.3, 0.6), glow_y, 0.004)
        hexa('strut', [(s * 0.82, 0.08, -0.3), (x - s * 0.36, 0.08, -0.4), (x - s * 0.36, 0.08, 2.2), (s * 0.82, 0.08, 2.3),
                       (s * 0.82, 0.2, -0.3), (x - s * 0.36, 0.2, -0.4), (x - s * 0.36, 0.2, 2.2), (s * 0.82, 0.2, 2.3)], dark, 0.008)

        # --- bakvinge: ändplattor med flammor
        hexa('endplate', [(s * 1.62, 0.6, 2.25), (s * 1.69, 0.6, 2.25), (s * 1.69, 0.6, 3.15), (s * 1.62, 0.6, 3.15),
                          (s * 1.62, 1.35, 2.5), (s * 1.69, 1.35, 2.5), (s * 1.69, 1.35, 3.2), (s * 1.62, 1.35, 3.2)], black, 0.012)
        flame('endplate_flame', s * 1.695, 0.72, 2.35, 0.75, 0.32, s, fl_o, 0.003)
        box('endplate_glow', (0.03, 0.7, 0.03), (s * 1.66, 0.98, 3.18), glow, 0.004)
        box('wing_post', (0.1, 0.5, 0.36), (s * 0.55, 0.85, 2.55), gun, 0.02)
    hexa('rear_wing', [(-1.62, 1.12, 2.35), (1.62, 1.12, 2.35), (1.62, 1.12, 3.05), (-1.62, 1.12, 3.05),
                       (-1.62, 1.21, 2.4), (1.62, 1.21, 2.4), (1.62, 1.17, 3.05), (-1.62, 1.17, 3.05)], red, 0.014)
    hexa('wing_flap', [(-1.6, 1.18, 3.07), (1.6, 1.18, 3.07), (1.6, 1.24, 3.35), (-1.6, 1.24, 3.35),
                       (-1.6, 1.21, 3.07), (1.6, 1.21, 3.07), (1.6, 1.27, 3.35), (-1.6, 1.27, 3.35)], black, 0.01)
    plane('hazard_wing', 0.9, 0.36, (0, 1.215, 2.7), hazard)
    text('EMBER', (0, 1.216, 2.95), (0, 0, math.radians(180)), 0.16, decal)
    box('rear_core', (0.8, 0.42, 0.35), (0, 0.32, 2.85), gun, 0.03)
    for s in (-1, 1):
        cyl('tail_light', 0.07, 0.03, (s * 0.25, 0.38, 3.03), glow, 16, bevel=0.0)
    box('keel', (0.07, 0.03, 4.4), (0, 0.0, 0.0), glow, 0.005)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.4), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.6), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
}
FIRE_RIM = (1.0, 0.35, 0.05)
GOLD_RIM = (1.0, 0.8, 0.2)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    studio(argv[0], 24, (800, 450), VIEWS, FIRE_RIM, (0.15, 0.7, 1.0))
