"""KESTREL, form Dyk: skissen i shapes_km.py plus detaljer."""
import math, bpy
import shapes_km as K
from shapes_km import *
def build():
    real = K.finalize; K.finalize = lambda: None; K.dyk(); K.finalize = real
    m = {k: bpy.data.materials[n] for k, n in dict(paint='p2', red='acc', black='black', gun='gunmetal', chrome='trim', dark='dark', rubber='rubber', glow='glow2', gp='gp2', white='white', decal='decal2').items()}
    # rygg: kåpa över motorn, luftintag bakom kabinen, lampa
    hexa('dorsal', [(-.2, 1.2, .1), (.2, 1.2, .1), (.24, 1.28, 2.7), (-.24, 1.28, 2.7), (-.08, 1.3, .3), (.08, 1.3, .3), (.13, 1.46, 2.5), (-.13, 1.46, 2.5)], m['black'], .015)
    box('scoop', (.34, .16, .4), (0, 1.33, -.05), m['gun'], .025); box('scoop_in', (.27, .1, .02), (0, 1.33, -.255), m['dark'], .003)
    box('tail_lamp', (.16, .05, .03), (0, 1.42, 2.62), m['gp'], .004)
    # motorkåpans blad runt röret, bultar och band
    for i in range(10):
        a = math.tau * i / 10 + .15; ob = box('petal', (.25, .05, .42), (0, 0, 0), m['red'] if i in (2, 7) else m['paint'], .012)
        ob.location = G(.485 * math.cos(a), .94 + .485 * math.sin(a), 2.98); ob.rotation_euler = (0, math.pi / 2 - a, 0)
    cyl('eng_band', .5, .05, (0, .94, 2.72), m['chrome'], 16, bevel=.005)
    # nos: rör, sensorer, svart ovansida
    cyl('pitot', .014, .3, (0, .5, -4.52), m['chrome'], 8, bevel=0); cyl('pitot_tip', .025, .05, (0, .5, -4.67), m['gp'], 8, bevel=0)
    hexa('nose_plate', [(-.06, .63, -3.6), (.06, .63, -3.6), (.14, .83, -2.3), (-.14, .83, -2.3), (-.05, .67, -3.5), (.05, .67, -3.5), (.12, .87, -2.35), (-.12, .87, -2.35)], m['black'], .008)
    # buk: köl med ljus och två små skidor
    hexa('keel', [(-.05, .1, .2), (.05, .1, .2), (.05, .1, 1.9), (-.05, .1, 1.9), (-.12, .56, -.3), (.12, .56, -.3), (.12, .56, 2.4), (-.12, .56, 2.4)], m['gun'], .015)
    box('keel_glow', (.05, .03, 1.5), (0, .085, 1.05), m['glow'], .004)
    for s in (-1, 1):
        A, B = (s * .36, 1.12), (s * 1.9, -.12); L_ = math.hypot(B[0] - A[0], B[1] - A[1]); n = (s * (A[1] - B[1]) / L_, abs(B[0] - A[0]) / L_)
        W = lambda u, z, d: (A[0] + (B[0] - A[0]) * u + n[0] * d, A[1] + (B[1] - A[1]) * u + n[1] * d, z)
        # vingens räfflor, gångjärn, balk under och bultar: allt följer vingens lutning
        for u in (.32, .63, .907):
            for z in (-.7 + 2.9 * u + .35, 2.3 + .3): plate('hinge', [W(u - .035, z - .12, .075), W(u + .035, z - .12, .075), W(u + .035, z + .12, .075), W(u - .035, z + .12, .075)], .05, m['chrome'], .008)
        plate('spar', [W(.05, .9, -.09), W(.93, 2.55, -.07), W(.93, 2.75, -.07), W(.05, 1.35, -.09)], .06, m['gun'], .01)
        for u0, u1 in ((.06, .27), (.38, .57), (.69, .85)):
            um = (u0 + u1) / 2; z = 1.0 + 2.0 * um
            for k in range(3): plate('slat', [W(u0, z + k * .17, .066), W(u1, z + k * .17 + .12, .062), W(u1, z + k * .17 + .19, .062), W(u0, z + k * .17 + .07, .066)], .025, m['dark'], .004)
        plate('stripe', [W(.06, .0, .065), W(.27, .6, .063), W(.27, .75, .063), W(.06, .15, .065)], .012, m['red'], .002)
        # spetsens sensor och ljus
        cyl('tip_pod', .055, .9, (s * 1.88, -.08, 3.0), m['gun'], 10, bevel=.012); cyl('tip_light', .035, .03, (s * 1.88, -.08, 3.46), m['gp'], 10, bevel=0)
        # intag i skuldran
        box('intake', (.16, .3, .7), (s * .5, .86, -.75), m['gun'], .03); box('intake_in', (.1, .22, .02), (s * .5, .86, -1.105), m['dark'], .003)
        for k in range(4): bolt((s * .27, 1.2, .35 + k * .55), m['chrome'])
        hose('hose2', [(s * .34, .62, 1.4), (s * .5, .5, 1.9), (s * .46, .6, 2.5), (s * .4, .72, 2.8)], .026, m['red'])
    real()
