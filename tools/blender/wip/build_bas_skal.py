"""BASTION, form Skal: skissen skal2 i shapes_v2.py plus detaljer."""
import math, bpy
import shapes_v2 as SK
from shapes_v2 import *
def build():
    real = SK.finalize; SK.finalize = lambda: None; SK.skal2(); SK.finalize = real
    m = {k: bpy.data.materials[n] for k, n in dict(paint='p2', white='acc', black='black', gun='gunmetal', chrome='trim', dark='dark', rubber='rubber', glow='glow2', gp='gp2', lamp='white', decal='decal2').items()}
    C = Vector((0, .22, .6)); R = Vector((2.1, .82, 2.5))
    def P(la, lo, k):
        x, y, z = math.cos(la) * math.cos(lo), math.sin(la), math.cos(la) * math.sin(lo); return Vector((R.x * k * x * (1 - .16 * max(0, z)), C.y + R.y * k * y, C.z + R.z * z * k))
    def on(la, lo, w, h, k, t, mat, name='panel', bev=.006):  # platta som ligger på skalet, w och h i radianer
        plate(name, [tuple(P(la - h, lo - w, k)), tuple(P(la - h, lo + w, k)), tuple(P(la + h, lo + w, k)), tuple(P(la + h, lo - w, k))], t, mat, bev)
    N1, N2, N0 = 12, 8, 14; d = math.radians
    for i in range(N1):
        o = math.tau * (i + 1) / N1; la = d(39)
        if i % 3 == 0: on(la, o, .13, .085, 1.025, .03, m['gun'], 'hatch')
        if i % 3 == 1:
            for k in (-1, 0, 1): on(la + k * .075, o, .12, .018, 1.025, .035, m['dark'], 'louver', .003)
        for w in (-.2, .2): bolt(tuple(P(d(31), o + w, 1.022)), m['chrome'])
    for i in range(N2):
        o = math.tau * (i + 1) / N2
        on(d(64), o, .16, .06, 1.04, .02, m['black' if i % 2 else 'gun'], 'top_inset')
    for i in range(N0):
        o = math.tau * (i + 1) / N0
        if i % 7 != 3: on(d(9), o, .12, .035, 1.012, .03, m['black'], 'skirt')
        if i in (0, 6): on(d(17), o, .1, .02, 1.02, .02, m['gp'], 'side_light', .003)
    # sensormast på kupolen och två antenner
    cyl('mast', .09, .16, (0, 1.17, .6), m['gun'], 8, axis='y', bevel=.01); cyl('mast_top', .06, .05, (0, 1.27, .6), m['gp'], 8, axis='y', bevel=0)
    for s in (-1, 1):
        cyl('antenna', .015, .5, (s * .62, 1.1, 1.75), m['dark'], 6, axis='y', bevel=0); cyl('antenna_tip', .026, .04, (s * .62, 1.36, 1.75), m['glow'], 6, axis='y', bevel=0)
        # motorer: ringar, rör och stag in i skalet
        for z in (2.6, 2.85): cyl('eng_band', .35, .05, (s * .74, .26, z), m['chrome'], 8, bevel=.004)
        cyl('eng_plate', .36, .16, (s * .74, .26, 2.72), m['white'], 8, bevel=.01)
        hose('hose', [(s * .45, .5, 2.2), (s * .42, .52, 2.6), (s * .5, .42, 2.95)], .03, m['rubber']); hose('hose2', [(s * 1.05, .4, 2.0), (s * 1.12, .42, 2.45), (s * 1.0, .36, 2.8)], .026, m['gp'])
        # klaffarna: gångjärn, räfflor, varningsband
        for z in (1.35, 2.2): box('hinge', (.2, .12, .22), (s * 1.42, .16, z), m['chrome'], .012)
        for k in range(4): box('flap_slat', (.34, .02, .05), (s * 1.8, .1, 2.15 + k * .14), m['dark'], .003)
        plate('flap_stripe', [(s * 1.98, .085, 1.95), (s * 2.07, .078, 2.05), (s * 2.07, .078, 2.85), (s * 1.98, .085, 2.82)], .012, m['white'], .002)
        # nosen: sidoplåtar, sensorer, stötbåge
        hexa('cheek', [(s * .5, .16, -2.75), (s * .86, .16, -1.75), (s * .92, .16, -1.55), (s * .6, .16, -2.6), (s * .42, .34, -2.75), (s * .74, .4, -1.75), (s * .8, .4, -1.55), (s * .5, .34, -2.6)], m['gun'], .015)
        cyl('sensor', .05, .06, (s * .36, .17, -3.2), m['gp'], 8, bevel=0); hose('guard', [(s * .3, .1, -3.0), (s * .42, .1, -3.36), (0, .1, -3.44)], .03, m['chrome'])
        for z in (-2.5, -1.6): bolt((s * .3, .46 if z < -2 else .52, z), m['chrome'])
        box('belly_rail', (.12, .08, 2.4), (s * .8, -.02, .5), m['gun'], .012)
    for k in range(5): box('vent', (.3, .03, .05), (0, .475 - k * .012, -2.95 + k * .1), m['dark'], .004)
    real()
