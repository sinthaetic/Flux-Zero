"""SHARD – detaljerad förhandsvisning, byggd på spelets Shard-grundform
(gaffelnos med två spetsar, smala gondoler långt ut och framskjutna, stora canards, liten bakvinge,
V-stjärt; djupt lila med delad lackering rosa/cyan, nr 13). Smidigast i fältet: facetterade,
kristallika plåtar och kristallfenor som lyser inifrån. Lite slitage. Samma helpers som LANS.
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

    violet = worn_paint('violet', (0.09, 0.03, 0.2), (0.35, 0.33, 0.4), 0.28, 0.3, scratch=0.3)
    pink = worn_paint('pink', (0.9, 0.05, 0.55), (0.35, 0.33, 0.4), 0.3, 0.25, scratch=0.25)
    cyan = worn_paint('cyan', (0.02, 0.6, 0.75), (0.35, 0.33, 0.4), 0.3, 0.25, scratch=0.25)
    gun = worn_paint('gunmetal', (0.03, 0.025, 0.05), (0.4, 0.4, 0.44), 0.4, 0.35, scratch=0.4)
    dark = simple('dark', (0.012, 0.01, 0.02), 0.6, 0.5)
    chrome = simple('trim', (0.7, 0.68, 0.76), 1.0, 0.2)
    glass = simple('glass', (0.3, 0.1, 0.45), 0.0, 0.03, transmission=0.9)
    glow_c = simple('glow', (0.1, 0.9, 1.0), 0.0, 0.4, (0.1, 0.85, 1.0), 10)
    glow_p = simple('glow_pink', (1.0, 0.3, 0.85), 0.0, 0.4, (1.0, 0.25, 0.85), 10)
    glow_w = simple('glow_w', (0.92, 0.9, 1.0), 0.0, 0.4, (0.9, 0.88, 1.0), 14)
    crystal = simple('crystal', (0.6, 0.85, 1.0), 0.0, 0.08, (0.15, 0.6, 1.0), 2.5)
    hazard = stripes('hazard', (0.9, 0.05, 0.55), (0.02, 0.015, 0.03))
    decal_w = simple('decal_w', (0.88, 0.86, 0.92), 0.0, 0.5)

    for k in range(4):
        cutter('vent', (0.3, 0.1, 0.03), (0, 0.66, 0.9 + k * 0.08))

    # --- skrov: medelbrett, kantigt (få ringar, skarpa övergångar)
    rings = [(-1.5, 0.3, 0.14, 0.22), (-0.9, 0.48, 0.21, 0.23), (0.4, 0.6, 0.27, 0.24), (1.7, 0.62, 0.27, 0.24),
             (2.6, 0.5, 0.22, 0.24), (3.0, 0.36, 0.17, 0.24)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-1.5, -0.6, 0.6, 1.75, 2.45, 3.0]
    gap = 0.018
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], violet, bevel=0.01)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # delad lackering: rosa vänster sida, cyan höger (sidoplåtar längs skrovet)
    for s, m in ((-1, pink), (1, cyan)):
        hexa('split_side', [(s * 0.5, 0.12, -0.8), (s * 0.63, 0.12, 0.3), (s * 0.63, 0.12, 2.3), (s * 0.48, 0.12, 2.7),
                            (s * 0.44, 0.36, -0.75), (s * 0.58, 0.4, 0.3), (s * 0.58, 0.4, 2.3), (s * 0.42, 0.36, 2.65)], m, 0.008)

    # --- gaffelnos: två smala spetsar med ljuslist och en sensorbrygga mellan dem
    for s, m in ((-1, pink), (1, cyan)):
        px = s * 0.27
        prong = [(-4.2, 0.02, 0.025, 0.2), (-3.7, 0.07, 0.06, 0.2), (-2.6, 0.12, 0.1, 0.21), (-1.4, 0.15, 0.12, 0.22)]
        loft('prong', prong, violet, cx=px, bevel=0.008)
        hexa('prong_blade', [(px - 0.02, 0.29, -3.95), (px + 0.02, 0.29, -3.95), (px + 0.02, 0.32, -1.6), (px - 0.02, 0.32, -1.6),
                             (px - 0.01, 0.31, -3.9), (px + 0.01, 0.31, -3.9), (px + 0.01, 0.36, -1.7), (px - 0.01, 0.36, -1.7)], m, 0.004)
        box('prong_glow', (0.03, 0.03, 1.2), (px + s * 0.12, 0.2, -2.6), glow_c if s > 0 else glow_p, 0.004)
        box('prong_tip', (0.04, 0.04, 0.1), (px, 0.2, -4.18), glow_w, 0.005)
    hexa('nose_bridge', [(-0.27, 0.16, -2.35), (0.27, 0.16, -2.35), (0.3, 0.16, -1.4), (-0.3, 0.16, -1.4),
                         (-0.24, 0.28, -2.3), (0.24, 0.28, -2.3), (0.27, 0.32, -1.45), (-0.27, 0.32, -1.45)], gun, 0.01)
    # kristallsensor mellan spetsarna
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.11, location=G(0, 0.24, -2.5))
    cr = bpy.context.object; cr.scale = (0.8, 2.2, 0.8); cr.data.materials.append(crystal); finish(cr, 0, 1)
    plane('hazard_nose', 0.4, 0.3, (0, 0.47, -1.2), hazard, (math.radians(-8), 0, 0))

    # --- stora canards (framåt, vinklade) med kristallkant
    for s, m in ((-1, pink), (1, cyan)):
        hexa('canard', [(s * 0.4, 0.2, -1.45), (s * 1.75, 0.22, -1.05), (s * 1.75, 0.22, -0.78), (s * 0.45, 0.2, -0.5),
                        (s * 0.4, 0.27, -1.4), (s * 1.75, 0.25, -1.04), (s * 1.75, 0.25, -0.8), (s * 0.45, 0.28, -0.55)], violet, 0.008)
        hexa('canard_band', [(s * 1.0, 0.272, -1.25), (s * 1.3, 0.262, -1.15), (s * 1.3, 0.262, -0.88), (s * 1.0, 0.272, -0.75),
                             (s * 1.0, 0.278, -1.25), (s * 1.3, 0.268, -1.15), (s * 1.3, 0.268, -0.88), (s * 1.0, 0.278, -0.75)], m, 0.002)
        hexa('canard_crystal', [(s * 0.45, 0.2, -1.5), (s * 1.76, 0.22, -1.1), (s * 1.76, 0.22, -1.04), (s * 0.45, 0.2, -1.43),
                                (s * 0.45, 0.25, -1.5), (s * 1.76, 0.24, -1.1), (s * 1.76, 0.24, -1.04), (s * 0.45, 0.25, -1.43)], crystal, 0.004)

    # --- kabin: kantig, fasetterad kupol (åttakantig loft med få ringar)
    can = [(-0.9, 0.06, 0.03, 0.46), (-0.55, 0.24, 0.12, 0.47), (0.1, 0.3, 0.18, 0.49), (0.75, 0.24, 0.12, 0.48), (1.1, 0.06, 0.03, 0.47)]
    loft('canopy', can, glass, bevel=0.0)
    loft('canopy_frame', [(z, hw + 0.035, hh * 0.65, cy - 0.03) for (z, hw, hh, cy) in can], gun, bevel=0.008)
    hose('canopy_rib', [(-0.0, 0.5, -0.7), (0, 0.69, 0.1), (0, 0.6, 0.95)], 0.012, chrome)
    box('seat', (0.26, 0.22, 0.12), (0, 0.52, 0.3), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(0, 0.58, 0.05)); hm = bpy.context.object
    hm.data.materials.append(pink); finish(hm, 0, 2)
    box('visor', (0.15, 0.05, 0.04), (0, 0.59, -0.04), glow_c, 0.008)

    # --- rygg: kåpa med ventiler och kristallpelare
    hexa('spine', [(-0.4, 0.44, 1.1), (0.4, 0.44, 1.1), (0.34, 0.44, 2.9), (-0.34, 0.44, 2.9),
                   (-0.22, 0.66, 1.2), (0.22, 0.66, 1.2), (0.18, 0.6, 2.75), (-0.18, 0.6, 2.75)], violet, 0.014, cut=True)
    box('vent_floor', (0.3, 0.02, 0.36), (0, 0.6, 1.02), dark, 0.0)
    for k, (cx, ch) in enumerate(((-0.08, 0.34), (0.06, 0.46), (0.0, 0.26))):
        bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.06, radius2=0.0, depth=ch, location=G(cx, 0.62 + ch / 2, 1.9 + k * 0.14))
        cc = bpy.context.object; cc.rotation_euler = (0, 0, k * 0.7); cc.data.materials.append(crystal); finish(cc, 0, 1)

    for s, m, gl in ((-1, pink, glow_p), (1, cyan, glow_c)):
        x = s * 1.85
        # --- arm/vinge mellan skrov och gondol, lätt framåtpilad
        hexa('wing', [(s * 0.55, 0.16, 0.6), (x - s * 0.22, 0.17, -0.2), (x - s * 0.22, 0.17, 1.0), (s * 0.55, 0.16, 2.4),
                      (s * 0.55, 0.26, 0.65), (x - s * 0.22, 0.21, -0.15), (x - s * 0.22, 0.21, 0.95), (s * 0.55, 0.28, 2.3)], violet, 0.01)
        hexa('wing_band', [(s * 0.8, 0.285, 1.0), (x - s * 0.35, 0.222, 0.15), (x - s * 0.35, 0.222, 0.45), (s * 0.8, 0.285, 1.45),
                           (s * 0.8, 0.292, 1.0), (x - s * 0.35, 0.229, 0.15), (x - s * 0.35, 0.229, 0.45), (s * 0.8, 0.292, 1.45)], m, 0.002)
        box('wing_glow', (0.9, 0.02, 0.03), (s * 1.2, 0.15, 0.5), gl, 0.004)
        # --- gondol: smal, framskjuten, kantig (sexkantsprofil via få ringar)
        pod = [(-2.0, 0.05, 0.05, 0.26), (-1.65, 0.2, 0.18, 0.27), (-0.9, 0.28, 0.27, 0.28), (1.2, 0.3, 0.29, 0.28),
               (1.8, 0.28, 0.27, 0.28), (2.05, 0.26, 0.25, 0.28)]
        pseams = [-2.0, -0.9, 0.35, 1.2, 2.05]
        pm = [violet, m, violet, violet]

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
        # sidointag (springor) och kristallfena på gondolens utsida
        for k in range(3):
            box('pod_slot', (0.02, 0.05, 0.35), (x + s * 0.27, 0.32 + k * 0.07, -1.0), dark, 0.004)
        hexa('pod_crystal', [(x + s * 0.2, 0.5, 0.3), (x + s * 0.24, 0.5, 0.3), (x + s * 0.24, 0.5, 1.6), (x + s * 0.2, 0.5, 1.6),
                             (x + s * 0.45, 1.05, 1.05), (x + s * 0.48, 1.05, 1.05), (x + s * 0.48, 1.05, 1.7), (x + s * 0.45, 1.05, 1.7)], crystal, 0.006)
        hexa('pod_crystal_root', [(x + s * 0.1, 0.48, 0.2), (x + s * 0.3, 0.48, 0.2), (x + s * 0.3, 0.48, 1.7), (x + s * 0.1, 0.48, 1.7),
                                  (x + s * 0.17, 0.62, 0.45), (x + s * 0.32, 0.62, 0.45), (x + s * 0.32, 0.62, 1.65), (x + s * 0.17, 0.62, 1.65)], gun, 0.01)
        for bz in (-0.6, 0.2, 1.0):
            bolt((x - s * 0.12, 0.565, bz), chrome, s=0.8)
        box('pod_strip', (0.03, 0.03, 2.4), (x - s * 0.29, 0.28, 0.1), gl, 0.004)
        box('pod_under_glow', (0.24, 0.02, 1.6), (x, -0.03, 0.4), gl, 0.004)
        text('13', (x + s * 0.3, 0.25, 0.4), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), 0.22, decal_w)
        # munstycke: sexkantigt
        tube('nozzle', 0.27, 0.2, 0.3, (x, 0.28, 2.15), chrome, n=6, bevel=0.006)
        tube('nozzle_lip', 0.285, 0.23, 0.05, (x, 0.28, 2.3), gun, n=6, bevel=0.004)
        cyl('nozzle_back', 0.21, 0.03, (x, 0.28, 2.02), dark, 6, bevel=0.0)
        cyl('exhaust', 0.19, 0.02, (x, 0.28, 2.05), gl, 6, bevel=0.0)
        for k in range(3):
            tube('turbine', 0.19 - k * 0.045, 0.17 - k * 0.045, 0.025, (x, 0.28, 2.08 + k * 0.03), gun, n=6, bevel=0.002)
        cyl('exhaust_core', 0.05, 0.02, (x, 0.28, 2.14), glow_w, 6, bevel=0.0)
        box('pod_tip_light', (0.05, 0.05, 0.08), (x, 0.3, -1.98), gl, 0.006)
        # stag
        hexa('strut', [(s * 0.5, 0.1, 0.8), (x - s * 0.22, 0.1, 0.0), (x - s * 0.22, 0.1, 1.2), (s * 0.5, 0.1, 2.2),
                       (s * 0.5, 0.16, 0.8), (x - s * 0.22, 0.16, 0.0), (x - s * 0.22, 0.16, 1.2), (s * 0.5, 0.16, 2.2)], dark, 0.006)

        # --- V-stjärt: kristallfenor i metallram
        fx = s * 0.3
        lean = 0.45
        hexa('vfin', [(fx, 0.55, 1.9), (fx + s * 0.06, 0.55, 1.9), (fx + s * 0.06, 0.55, 2.95), (fx, 0.55, 2.95),
                      (fx + s * lean, 1.35, 2.55), (fx + s * (lean + 0.05), 1.35, 2.55), (fx + s * (lean + 0.05), 1.35, 3.05), (fx + s * lean, 1.35, 3.05)], m, 0.01)
        hexa('vfin_crystal', [(fx + s * 0.07, 0.6, 2.0), (fx + s * 0.09, 0.6, 2.0), (fx + s * 0.09, 0.6, 2.25), (fx + s * 0.07, 0.6, 2.25),
                              (fx + s * (lean + 0.04), 1.3, 2.55), (fx + s * (lean + 0.06), 1.3, 2.55), (fx + s * (lean + 0.06), 1.3, 2.75), (fx + s * (lean + 0.04), 1.3, 2.75)], crystal, 0.004)
        box('vfin_tip', (0.06, 0.04, 0.5), (fx + s * (lean + 0.025), 1.37, 2.8), glow_w, 0.005)
    # liten bakvinge mellan fenorna
    hexa('rear_wing', [(-1.2, 0.85, 2.55), (1.2, 0.85, 2.55), (1.2, 0.85, 3.05), (-1.2, 0.85, 3.05),
                       (-1.2, 0.91, 2.6), (1.2, 0.91, 2.6), (1.2, 0.89, 3.05), (-1.2, 0.89, 3.05)], gun, 0.01)
    box('rear_wing_glow', (2.3, 0.02, 0.03), (0, 0.84, 3.06), glow_p, 0.004)
    box('rear_core', (0.5, 0.3, 0.3), (0, 0.3, 3.0), gun, 0.025)
    box('rear_light_l', (0.16, 0.04, 0.02), (-0.13, 0.36, 3.16), glow_p, 0.004)
    box('rear_light_r', (0.16, 0.04, 0.02), (0.13, 0.36, 3.16), glow_c, 0.004)
    box('keel', (0.06, 0.03, 4.4), (0, 0.02, 0.4), glow_c, 0.005)
    text('13', (0, 0.505, 1.85), (0, 0, math.radians(180)), 0.2, decal_w)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.4), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.6), 65),
    'side': ((17, -0.1, 1.6), (0, -0.1, 0.5), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
}
PINK_RIM = (1.0, 0.2, 0.75)
CYAN_RIM = (0.15, 0.75, 1.0)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    if len(argv) > 1 and argv[1] == 'quick':
        studio(argv[0], 24, (800, 450), {k: VIEWS[k] for k in ('hero', 'top', 'rear')}, PINK_RIM, CYAN_RIM)
    else:
        studio(argv[0], views=VIEWS, rim1=PINK_RIM, rim2=CYAN_RIM)
