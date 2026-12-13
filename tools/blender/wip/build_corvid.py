"""CORVID – detaljerad förhandsvisning, byggd på spelets Corvid-grundform
(stor tunn deltavinge, ingen stjärt, motorer nära skrovet, lång nos; grafit med röda och bärnstensgula
detaljer, nr 44). Glidaren: platta facetter som ett smygplan, matt lack, kantad nos (chine),
motorer inbyggda i vingroten med platta utblås. Medelslitage. Samma helpers som LANS.
Endast lokal rendering. Ingenting här används av spelet."""
import sys, math
import bpy
from build_lans2 import (G, worn_paint, simple, stripes, finish, mesh_from, box, hexa, loft, cyl, cutter,
                         hose, bolt, text, plane, studio)
import build_lans2 as B


def facet(name, pts, mat, bevel=0.006):
    """Platt plåt (polygon) med tjocklek: pts = [(x, y, z)...] för ovansidan, undersidan 0.03 lägre."""
    n = len(pts)
    v = list(pts) + [(x, y - 0.03, z) for (x, y, z) in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        f.append((i, i + n, j + n, j))
    return finish(mesh_from(name, v, f, mat), bevel, 1, 25)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(B.CUTTERS)
    B.CUTTERS.hide_render = True
    B.BOLT = None

    graphite = worn_paint('graphite', (0.05, 0.055, 0.065), (0.3, 0.3, 0.33), 0.62, 0.6, scratch=0.6)
    graphite2 = worn_paint('graphite2', (0.075, 0.08, 0.095), (0.3, 0.3, 0.33), 0.6, 0.6, scratch=0.6)
    red = worn_paint('red', (0.7, 0.03, 0.02), (0.3, 0.3, 0.32), 0.45, 0.5, scratch=0.4)
    gun = worn_paint('gunmetal', (0.025, 0.027, 0.032), (0.4, 0.4, 0.42), 0.5, 0.5, scratch=0.6)
    dark = simple('dark', (0.01, 0.011, 0.013), 0.5, 0.55)
    chrome = simple('trim', (0.55, 0.56, 0.6), 1.0, 0.32)
    glass = simple('glass', (0.12, 0.06, 0.02), 0.4, 0.03, transmission=0.7)
    glow = simple('glow', (1.0, 0.2, 0.08), 0.0, 0.4, (1.0, 0.22, 0.08), 10)
    glow_a = simple('glow_amber', (1.0, 0.6, 0.1), 0.0, 0.4, (1.0, 0.6, 0.1), 10)
    glow_w = simple('glow_w', (1.0, 0.85, 0.7), 0.0, 0.4, (1.0, 0.82, 0.65), 14)
    hazard = stripes('hazard', (1.0, 0.65, 0.07), (0.02, 0.02, 0.025))
    decal = simple('decal', (0.6, 0.6, 0.62), 0.0, 0.5)

    # --- skrov: lång kantig kropp (skarpa kanter, chine längs nosen)
    rings = [(-3.6, 0.04, 0.03, 0.22), (-3.1, 0.24, 0.08, 0.22), (-2.0, 0.44, 0.15, 0.23), (-0.6, 0.6, 0.22, 0.24),
             (1.0, 0.66, 0.24, 0.24), (2.2, 0.58, 0.2, 0.24), (2.75, 0.42, 0.15, 0.24)]

    def ring_at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    seams = [-3.6, -2.4, -1.1, 0.35, 1.7, 2.75]
    mats = [graphite, graphite2, graphite, graphite2, graphite]
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (0.016 if i else 0); b = z1 - (0.016 if i < len(seams) - 2 else 0)
        inner = [r for r in rings if a < r[0] < b]
        loft('hull_panel', [ring_at(a)] + inner + [ring_at(b)], mats[i], bevel=0.0)
    loft('hull_core', [(z, hw * 0.95, hh * 0.93, cy) for (z, hw, hh, cy) in rings], dark, bevel=0)
    # chines: vassa kantlister längs nosens sidor (röd ovankant)
    for s in (-1, 1):
        facet('chine', [(s * 0.06, 0.24, -3.55), (s * 0.5, 0.24, -1.9), (s * 0.72, 0.24, -0.4), (s * 0.6, 0.24, -0.4), (s * 0.4, 0.24, -1.9)], graphite2)
        facet('chine_red', [(s * 0.3, 0.245, -2.6), (s * 0.55, 0.245, -1.6), (s * 0.5, 0.245, -1.55), (s * 0.27, 0.245, -2.5)], red, 0.002)

    # --- deltavinge: stora platta facetter, tunn bakkant, sågtandad bakkant (smygdesign)
    for s in (-1, 1):
        facet('delta_in', [(s * 0.5, 0.22, -1.7), (s * 1.5, 0.2, 0.9), (s * 1.5, 0.2, 2.45), (s * 0.5, 0.22, 2.5)], graphite)
        facet('delta_out', [(s * 1.52, 0.2, 0.95), (s * 2.55, 0.17, 2.0), (s * 2.45, 0.17, 2.5), (s * 2.0, 0.18, 2.25), (s * 1.52, 0.2, 2.5)], graphite2)
        facet('delta_lead', [(s * 0.5, 0.235, -1.78), (s * 2.57, 0.185, 1.95), (s * 2.55, 0.185, 2.02), (s * 0.5, 0.235, -1.66)], red, 0.002)
        # sågtand i bakkanten (mörka trianglar)
        for k in range(3):
            z0 = 2.45; x0 = s * (0.7 + k * 0.32)
            facet('saw', [(x0, 0.21, z0 - 0.02), (x0 + s * 0.16, 0.21, z0 + 0.2), (x0 + s * 0.32, 0.21, z0 - 0.02)], gun, 0.002)
        box('wingtip_light', (0.05, 0.04, 0.3), (s * 2.5, 0.18, 2.25), glow if s < 0 else glow_a, 0.005)
        box('wing_glow', (0.02, 0.02, 1.2), (s * 1.2, 0.16, 1.2), glow, 0.003)
        plane('hazard_wing', 0.25, 0.45, (s * 1.25, 0.225, 0.6), hazard, (0, 0, s * 0.6))
        # elevoner (rörliga ytor) längs bakkanten
        facet('elevon', [(s * 1.8, 0.19, 2.3), (s * 2.4, 0.18, 2.52), (s * 2.36, 0.18, 2.66), (s * 1.76, 0.19, 2.46)], gun, 0.003)
        # sidonummer på vingen
        text('44', (s * 1.75, 0.205, 1.6), (0, 0, math.radians(180)), 0.32, decal)

    # --- motorer inbyggda i vingroten: kantiga kåpor, platta utblås
    for s in (-1, 1):
        x = s * 0.95
        hexa('nacelle', [(x - 0.34, 0.2, -0.3), (x + 0.34, 0.2, -0.3), (x + 0.36, 0.2, 2.55), (x - 0.36, 0.2, 2.55),
                         (x - 0.16, 0.42, 0.2), (x + 0.16, 0.42, 0.2), (x + 0.18, 0.4, 2.45), (x - 0.18, 0.4, 2.45)], graphite2, 0.008)
        # intag: snett, kantigt (smyg)
        hexa('intake', [(x - 0.3, 0.22, -0.34), (x + 0.3, 0.22, -0.34), (x + 0.3, 0.22, -0.1), (x - 0.3, 0.22, -0.1),
                        (x - 0.14, 0.4, 0.12), (x + 0.14, 0.4, 0.12), (x + 0.14, 0.4, 0.25), (x - 0.14, 0.4, 0.25)], dark, 0.004)
        box('intake_lip', (0.3, 0.02, 0.03), (x, 0.415, 0.15), red, 0.004)
        # ventiler ovanpå
        for k in range(5):
            box('nacelle_vent', (0.24, 0.015, 0.035), (x, 0.405, 1.5 + k * 0.08), dark, 0.003)
        for bz in (0.4, 1.0, 2.1):
            bolt((x + s * 0.12, 0.41, bz), chrome, s=0.7)
        # platt utblås (rektangulärt, med lameller)
        for (fw, fh, fy, fxo) in ((0.64, 0.04, 0.44, 0), (0.64, 0.04, 0.2, 0), (0.04, 0.28, 0.32, 0.3), (0.04, 0.28, 0.32, -0.3)):
            box('exhaust_frame', (fw, fh, 0.16), (x + fxo, fy, 2.62), gun, 0.006)
        box('exhaust_back', (0.52, 0.18, 0.02), (x, 0.32, 2.56), dark, 0.0)
        box('exhaust', (0.48, 0.14, 0.02), (x, 0.32, 2.58), glow, 0.0)
        for k in range(4):
            box('exhaust_vane', (0.015, 0.16, 0.1), (x - 0.18 + k * 0.12, 0.32, 2.66), gun, 0.003)
        box('exhaust_core', (0.2, 0.04, 0.02), (x, 0.32, 2.6), glow_w, 0.0)
        box('exhaust_shelf', (0.7, 0.03, 0.4), (x, 0.17, 2.85), gun, 0.006)
        box('under_glow', (0.3, 0.02, 1.4), (x, 0.0, 1.2), glow, 0.004)

    # --- kabin: kantig, platta glasrutor, mörk guldton
    for s in (-1, 1):
        facet('canopy_side', [(s * 0.02, 0.62, -1.4), (s * 0.3, 0.42, -1.55), (s * 0.4, 0.44, -0.3), (s * 0.02, 0.66, -0.1)], glass, 0.0)
        facet('canopy_back', [(s * 0.02, 0.66, -0.1), (s * 0.4, 0.44, -0.3), (s * 0.36, 0.44, 0.4), (s * 0.02, 0.58, 0.45)], glass, 0.0)
    box('canopy_spine', (0.05, 0.04, 1.6), (0, 0.65, -0.75), gun, 0.008)
    box('canopy_bow', (0.62, 0.04, 0.05), (0, 0.45, -1.55), gun, 0.006)
    box('seat', (0.26, 0.22, 0.12), (0, 0.42, -0.2), dark, 0.03)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=G(0, 0.5, -0.5)); hm = bpy.context.object
    hm.data.materials.append(gun); finish(hm, 0, 2)
    box('visor', (0.15, 0.05, 0.04), (0, 0.51, -0.59), glow, 0.008)

    # --- rygg: plan kåpa, platta paneler, antenn i hajfenform
    facet('spine_plate', [(-0.35, 0.5, 0.5), (0.35, 0.5, 0.5), (0.42, 0.48, 2.2), (0, 0.46, 2.7), (-0.42, 0.48, 2.2)], graphite2)
    facet('spine_red', [(-0.05, 0.505, 0.6), (0.05, 0.505, 0.6), (0.05, 0.495, 2.4), (-0.05, 0.495, 2.4)], red, 0.002)
    hexa('shark_ant', [(-0.02, 0.48, 1.6), (0.02, 0.48, 1.6), (0.02, 0.48, 2.0), (-0.02, 0.48, 2.0),
                       (-0.01, 0.66, 1.85), (0.01, 0.66, 1.85), (0.01, 0.66, 2.02), (-0.01, 0.66, 2.02)], gun, 0.004)
    # nos: sensorpunkt, landningsljus, pitot
    cyl('pitot', 0.015, 0.4, (0, 0.22, -3.8), chrome, 10, bevel=0.003)
    box('nose_light', (0.08, 0.03, 0.03), (0, 0.18, -3.4), glow_a, 0.004)
    for s in (-1, 1):
        box('nose_red', (0.03, 0.03, 0.3), (s * 0.15, 0.24, -3.1), glow, 0.004)
    plane('hazard_nose', 0.22, 0.32, (0, 0.33, -2.2), hazard, (math.radians(-5), 0, 0))
    text('44', (0, 0.4, -1.75), (math.radians(4), 0, math.radians(180)), 0.22, decal)
    # bak: platt stjärtparti, bakljus, köl
    facet('tail_plate', [(-0.5, 0.3, 2.6), (0.5, 0.3, 2.6), (0.3, 0.3, 3.05), (-0.3, 0.3, 3.05)], gun)
    box('rear_light', (0.36, 0.03, 0.02), (0, 0.3, 3.06), glow, 0.004)
    box('keel', (0.05, 0.03, 4.4), (0, 0.02, -0.4), glow, 0.005)

    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            d = ob.dimensions
            ob['gx'] = max(d.x, 0.01); ob['gy'] = max(d.y, 0.01)


VIEWS = {
    'hero': ((10.5, 12.5, 3.8), (0, -0.2, 0.3), 65),
    'rear': ((-8.0, -14.0, 4.2), (0.4, -0.5, 0.4), 65),
    'top': ((0.01, -0.1, 19), (0, -0.1, 0), 65),
}
RED_RIM = (1.0, 0.25, 0.1)
AMBER_RIM = (1.0, 0.65, 0.15)

if __name__ == '__main__':
    argv = sys.argv[1:]
    build()
    studio(argv[0], 24, (800, 450), VIEWS, RED_RIM, (0.15, 0.7, 1.0))
