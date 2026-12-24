"""SHARD, form Kluster: skissen kluster i shapes_v2.py plus detaljer.
I spelet glider skärvorna isär vid boost: varje sammanhängande del vars mitt ligger mer än .8 från axeln (0, .72)
och bakom z = 0 följer sin skärva, så allt på skärvorna måste ligga där och inget annat får göra det."""
import math, bpy
import shapes_v2 as SK
from shapes_v2 import *
def build():
    real = SK.finalize; SK.finalize = lambda: None; SK.kluster(); SK.finalize = real
    m = {k: bpy.data.materials[n] for k, n in dict(paint='p2', pink='acc', cyan='black', gun='gunmetal', chrome='trim', dark='dark', glow='glow2', gp='gp2', lamp='white', decal='decal2', cr='crystal', crp='crystal_p').items()}
    C = Vector((0, .72, 1.3)); zz = Vector((0, 0, 1))
    # kärnans framsida: ringar av ljus mot nosen
    for r, k, z in ((.4, 'glow', .905), (.33, 'dark', .895), (.24, 'gp', .885), (.12, 'lamp', .875)): cyl('core_face', r, .012, (0, .72, z), m[k], 6, bevel=0)
    for i in range(6):
        a = math.tau * i / 6; box('core_clamp', (.1, .1, .3), (.46 * math.cos(a), .72 + .46 * math.sin(a), 1.02), m['chrome'], .012)
        cyl('eng_rib', .33, .03, (0, .72, 1.3 + i * .17), m['chrome'], 6, bevel=0)
    # nosen: facettplåtar, ljuslinjer, nummer
    for s in (-1, 1):
        hose('nose_line', [(s * .5, .74, -.2), (s * .53, .66, -1.4), (s * .3, .56, -2.8), (s * .07, .45, -3.8)], .016, m['glow' if s > 0 else 'gp'])
        crystal('nose_side', (s * .42, .6, .25), (s * .5, .5, -2.3), .15, m['cyan' if s > 0 else 'pink'], 6, .35, .5)
        crystal('nose_low', (s * .22, .42, .2), (s * .16, .34, -2.6), .16, m['gun'], 6, .35, .6)
        crystal('dorsal', (s * .2, 1.0, .35), (s * .34, 1.42, 1.0), .11, m['paint'], 6, .35, .45, .005)
        num(M_ := {'decal': m['decal']}, '13', s * .6, .74, -.55, s, .22)
    crystal('tip', (0, .43, -3.95), (0, .38, -4.35), .05, m['cr'], 6, .4)
    for k in range(4): box('vent', (.2, .02, .045), (0, 1.13 - k * .004, .02 + k * .09), m['dark'], .003)
    # skärvorna: ådror av ljus, inläggningar och små flisor längs bakkanten
    for i, (deg, ln, wd) in enumerate(((4, 2.3, .62), (176, 2.3, .62), (52, 1.5, .4), (128, 1.5, .4))):
        r0 = .74 if i < 2 else .72; a = math.radians(deg); u = Vector((math.cos(a), math.sin(a), 0)); w = Vector((-u.y, u.x, 0)) * (1 if u.x > 0 else -1); p0 = C + u * r0 - zz * .8; dv = C + u * ln + zz * 1.7 - p0
        t = wd * .34; gl = m['glow' if i % 2 else 'gp']
        hose('vein', [tuple(p0 + dv * .2 + w * t * .8), tuple(p0 + dv * .42 + w * t * 1.0), tuple(p0 + dv * .7 + w * t * .78), tuple(p0 + dv * .9 + w * t * .35)], .018, gl)
        crystal('inlay', tuple(p0 + dv * .28 - w * t * .55), tuple(p0 + dv * .9 - w * t * .2), wd * .42, m['gun'], 6, .4, .5, .005)
        for k, q in enumerate((.45, .62, .78)): crystal('splinter', tuple(p0 + dv * q + zz * (wd * .75 - k * .08)), tuple(p0 + dv * (q + .1) + zz * (wd * .75 + .42 - k * .08)), .07, m['crp' if (k + i) % 2 else 'cr'], 5, .4, 1, .003)
    real()
