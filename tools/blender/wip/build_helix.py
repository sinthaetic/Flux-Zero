"""HELIX – detaljerad förhandsvisning, byggd på spelets Helix-grundform
(lång nos, canards, bakåtsvepta tunna vingar, smala långa gondoler, en mittmotor, en mittfena;
vit med turkos racingrand och marinblått, nr 31). Energiskeppet: ren, klinisk lack, en lysande
spiral (helix) runt mittmotorn och energiledare längs vingarna. Lite slitage. Samma helpers som LANS.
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

    white = worn_paint('white', (0.82, 0.85, 0.88), (0.35, 0.36, 0.38), 0.3, 0.35, scratch=0.3)
    teal = worn_paint('teal', (0.0, 0.5, 0.42), (0.3, 0.3, 0.32), 0.32, 0.3, scratch=0.3)
    navy = worn_paint('navy', (0.01, 0.04, 0.1), (0.3, 0.3, 0.34), 0.35, 0.35, scratch=0.35)
    gun = worn_paint('gunmetal', (0.03, 0.04, 0.05), (0.4, 0.4, 0.42), 0.45, 0.4, scratch=0.45)
    dark = simple('dark', (0.012, 0.016, 0.022), 0.6, 0.5)
    chrome = simple('trim', (0.74, 0.76, 0.78), 1.0, 0.16)
    glass = simple('glass', (0.05, 0.25, 0.3), 0.0, 0.03, transmission=0.9)
    glow = simple('glow', (0.2, 1.0, 0.85), 0.0, 0.4, (0.2, 1.0, 0.85), 11)
    glow_w = simple('glow_w', (0.85, 1.0, 1.0), 0.0, 0.4, (0.85, 1.0, 1.0), 14)
    hazard = stripes('hazard', (0.0, 0.6, 0.5), (0.85, 0.88, 0.9))
    decal = simple('decal', (0.01, 0.04, 0.1), 0.0, 0.5)

    for k in range(4):
        cutter('vent', (0.28, 0.1, 0.03), (0, 0.62, 0.95 + k * 0.08))

    # --- skrov: smalt, mycket lång spetsig nos
    rings = [(-4.5, 0.03, 0.03, 0.2), (-4.0, 0.15, 0.07, 0.2), (-3.0, 0.27, 0.12, 0.21), (-1.6, 0.4, 0.19, 0.22),
             (0.0, 0.5, 0.24, 0.23), (1.6, 0.52, 0.25, 0.23), (2.4, 0.44, 0.22, 0.23)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-4.5, -3.2, -1.8, -0.4, 1.0, 2.4]
    mats = [white, white, navy, white, white]
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (0.016 if i else 0); b = z1 - (0.016 if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], mats[i], bevel=0.01)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # turkos racingrand mitt på ryggen
    zs = (-4.0, -3.0, -1.6, 0.0, 1.6, 2.3)
    for z0, z1 in zip(zs, zs[1:]):
        r0, r1 = ring_at(z0), ring_at(z1)
        y0 = r0[3] + r0[2] + 0.003; y1 = r1[3] + r1[2] + 0.003
        w0 = min(0.1, r0[1] * 0.5); w1 = min(0.1, r1[1] * 0.5)
        hexa('stripe', [(-w0, y0 - 0.01, z0), (w0, y0 - 0.01, z0), (w1, y1 - 0.01, z1), (-w1, y1 - 0.01, z1),
                        (-w0, y0 + 0.004, z0), (w0, y0 + 0.004, z0), (w1, y1 + 0.004, z1), (-w1, y1 + 0.004, z1)], teal, 0.002)
    box('nose_tip', (0.05, 0.05, 0.12), (0, 0.2, -4.52), glow_w, 0.008)
    for s in (-1, 1):
        box('nose_glow', (0.02, 0.02, 1.0), (s * 0.2, 0.2, -3.3), glow, 0.003)
    plane('hazard_nose', 0.3, 0.3, (0, 0.34, -2.4), hazard, (math.radians(-4), 0, 0))
    text('31', (0, 0.44, -1.2), (math.radians(3), 0, math.radians(180)), 0.22, decal)

    # --- canards
    for s in (-1, 1):
        hexa('canard', [(s * 0.3, 0.2, -2.9), (s * 1.15, 0.22, -2.45), (s * 1.15, 0.22, -2.2), (s * 0.34, 0.2, -2.1),
                        (s * 0.3, 0.25, -2.85), (s * 1.15, 0.24, -2.44), (s * 1.15, 0.24, -2.22), (s * 0.34, 0.26, -2.15)], white, 0.006)
        box('canard_tip', (0.03, 0.08, 0.26), (s * 1.16, 0.23, -2.33), teal, 0.004)
        box('canard_glow', (0.02, 0.02, 0.2), (s * 1.18, 0.23, -2.33), glow, 0.003)

    # --- kabin: lång droppe, turkos glas
    can = [(-1.4, 0.05, 0.03, 0.44), (-1.0, 0.2, 0.11, 0.45), (-0.3, 0.25, 0.16, 0.47), (0.4, 0.21, 0.12, 0.46), (0.85, 0.05, 0.03, 0.45)]
    loft('canopy', can, glass, bevel=0.01)
    loft('canopy_frame', [(z, hw + 0.03, hh * 0.65, cy - 0.03) for (z, hw, hh, cy) in can], navy, bevel=0.008)
    box('seat', (0.24, 0.2, 0.12), (0, 0.5, 0.15), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(0, 0.56, -0.12)); hm = bpy.context.object
    hm.data.materials.append(white); finish(hm, 0, 2)
    box('visor', (0.15, 0.05, 0.04), (0, 0.57, -0.21), teal, 0.008)
    box('dash_glow', (0.28, 0.012, 0.025), (0, 0.52, -0.75), glow, 0.004)

    # --- rygg + mittfena
    hexa('spine', [(-0.34, 0.42, 0.8), (0.34, 0.42, 0.8), (0.3, 0.42, 2.3), (-0.3, 0.42, 2.3),
                   (-0.18, 0.62, 0.9), (0.18, 0.62, 0.9), (0.15, 0.58, 2.2), (-0.15, 0.58, 2.2)], white, 0.014, cut=True)
    box('vent_floor', (0.28, 0.02, 0.36), (0, 0.57, 1.07), dark, 0.0)
    hexa('fin', [(-0.03, 0.56, 1.3), (0.03, 0.56, 1.3), (0.03, 0.56, 2.3), (-0.03, 0.56, 2.3),
                 (-0.02, 1.55, 2.25), (0.02, 1.55, 2.25), (0.02, 1.55, 2.7), (-0.02, 1.55, 2.7)], white, 0.008)
    hexa('fin_band', [(-0.032, 0.9, 1.65), (0.032, 0.9, 1.65), (0.032, 0.9, 2.05), (-0.032, 0.9, 2.05),
                      (-0.026, 1.2, 1.95), (0.026, 1.2, 1.95), (0.026, 1.2, 2.3), (-0.026, 1.2, 2.3)], teal, 0.003)
    box('fin_tip', (0.05, 0.04, 0.48), (0, 1.57, 2.48), glow, 0.005)
    for s in (-1, 1):
        text('31', (s * 0.035, 1.05, 2.35), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.24, decal)

    # --- mittmotor med lysande spiral (helix) runt sig
    cz = 2.85
    loft('center_engine', [(2.2, 0.3, 0.26, 0.26), (2.6, 0.34, 0.3, 0.26), (3.2, 0.32, 0.28, 0.26)], navy, bevel=0.01)
    tube('c_nozzle', 0.3, 0.23, 0.3, (0, 0.27, 3.35), chrome, n=16, bevel=0.006)
    cyl('c_back', 0.23, 0.03, (0, 0.27, 3.22), dark, 16, bevel=0.0)
    cyl('c_exhaust', 0.21, 0.02, (0, 0.27, 3.25), glow, 16, bevel=0.0)
    for k in range(3):
        tube('c_turbine', 0.2 - k * 0.05, 0.18 - k * 0.05, 0.025, (0, 0.27, 3.28 + k * 0.03), gun, n=16, bevel=0.002)
    cyl('c_core', 0.06, 0.02, (0, 0.27, 3.33), glow_w, 12, bevel=0.0)
    pts = []
    for i in range(49):
        t = i / 48
        a = t * math.tau * 3.0
        r = 0.38
        pts.append((math.cos(a) * r, 0.27 + math.sin(a) * r, 2.25 + t * 1.15))
    hose('helix_coil', pts, 0.022, glow)
    for z in (2.3, 3.35):
        tube('helix_mount', 0.42, 0.36, 0.05, (0, 0.27, z), chrome, n=16, bevel=0.004)

    for s in (-1, 1):
        x = s * 1.45
        # --- bakåtsvept tunn vinge med energiledare
        hexa('wing', [(s * 0.45, 0.17, -0.7), (x - s * 0.2, 0.17, 0.4), (x - s * 0.2, 0.17, 1.4), (s * 0.45, 0.17, 1.9),
                      (s * 0.45, 0.27, -0.65), (x - s * 0.2, 0.21, 0.45), (x - s * 0.2, 0.21, 1.35), (s * 0.45, 0.28, 1.85)], white, 0.008)
        hexa('wing_lead', [(s * 0.46, 0.165, -0.78), (x - s * 0.2, 0.165, 0.33), (x - s * 0.2, 0.165, 0.42), (s * 0.46, 0.165, -0.66),
                           (s * 0.46, 0.265, -0.78), (x - s * 0.2, 0.205, 0.33), (x - s * 0.2, 0.205, 0.42), (s * 0.46, 0.265, -0.66)], navy, 0.004)
        for k in range(3):
            zz = 0.1 + k * 0.4
            box('conduit', (abs(x) - 0.75, 0.015, 0.03), (s * (0.45 + (abs(x) - 0.65) / 2), 0.25 - k * 0.012, zz + 0.4), glow, 0.003)
        # --- gondol: lång, smal, rund
        pod = [(-1.7, 0.05, 0.05, 0.26), (-1.4, 0.17, 0.16, 0.27), (-0.8, 0.26, 0.25, 0.28), (0.5, 0.28, 0.27, 0.28),
               (2.3, 0.28, 0.27, 0.28), (2.75, 0.25, 0.24, 0.28)]
        pseams = [-1.7, -0.5, 0.8, 1.8, 2.75]
        pm = [white, teal, white, navy]

        def p_at(z):
            for pa, pb in zip(pod, pod[1:]):
                if pa[0] <= z <= pb[0]:
                    t = (z - pa[0]) / (pb[0] - pa[0])
                    return tuple(pa[k] + (pb[k] - pa[k]) * t for k in range(4))
            return pod[-1]
        for i, (z0, z1) in enumerate(zip(pseams, pseams[1:])):
            a = z0 + (0.016 if i else 0); b = z1 - (0.016 if i < len(pseams) - 2 else 0)
            inner = [r for r in pod if a < r[0] < b]
            loft('pod_panel', [p_at(a)] + inner + [p_at(b)], pm[i], cx=x, bevel=0.01)
        loft('pod_core', [(z, hw * 0.94, hh * 0.93, cy) for (z, hw, hh, cy) in pod], dark, cx=x, bevel=0)
        box('pod_strip', (0.025, 0.025, 2.6), (x - s * 0.285, 0.3, 0.6), glow, 0.003)
        box('pod_under_glow', (0.22, 0.02, 1.8), (x, -0.02, 0.8), glow, 0.004)
        for k in range(5):
            box('pod_vent', (0.26, 0.015, 0.035), (x, 0.545, 1.95 + k * 0.08), dark, 0.003)
        for bz in (-0.3, 0.9):
            bolt((x + s * 0.15, 0.54, bz), chrome, s=0.7)
        text('31', (x + s * 0.285, 0.28, 1.3), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.2, decal)
        tube('nozzle', 0.26, 0.2, 0.3, (x, 0.28, 2.85), chrome, n=16, bevel=0.006)
        cyl('nozzle_back', 0.2, 0.03, (x, 0.28, 2.72), dark, 16, bevel=0.0)
        cyl('exhaust', 0.18, 0.02, (x, 0.28, 2.75), glow, 16, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.18 - k * 0.045, 0.16 - k * 0.045, 0.025, (x, 0.28, 2.78 + k * 0.03), gun, n=16, bevel=0.002)
        cyl('exhaust_core', 0.05, 0.02, (x, 0.28, 2.84), glow_w, 12, bevel=0.0)
        box('pod_tip_light', (0.04, 0.04, 0.08), (x, 0.3, -1.7), glow, 0.005)
        hexa('strut', [(s * 0.45, 0.1, 0.2), (x - s * 0.22, 0.1, 0.4), (x - s * 0.22, 0.1, 1.5), (s * 0.45, 0.1, 1.7),
                       (s * 0.45, 0.16, 0.2), (x - s * 0.22, 0.16, 0.4), (x - s * 0.22, 0.16, 1.5), (s * 0.45, 0.16, 1.7)], dark, 0.006)
        hexa('tail_plane', [(s * 0.3, 0.42, 2.2), (s * 0.95, 0.44, 2.6), (s * 0.95, 0.44, 2.85), (s * 0.3, 0.42, 2.8),
                            (s * 0.3, 0.46, 2.22), (s * 0.95, 0.46, 2.62), (s * 0.95, 0.46, 2.84), (s * 0.3, 0.46, 2.78)], white, 0.006)
        box('tail_plane_tip', (0.03, 0.06, 0.26), (s * 0.96, 0.45, 2.72), teal, 0.004)
    box('keel', (0.05, 0.03, 4.6), (0, 0.02, -0.5), glow, 0.005)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.4), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.6), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
}
TEAL_RIM = (0.2, 1.0, 0.85)
NAVY_RIM = (0.3, 0.45, 1.0)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    studio(argv[0], 24, (800, 450), VIEWS, TEAL_RIM, NAVY_RIM)
