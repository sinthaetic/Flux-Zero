"""CORVID, form Fjäder: skissen fjader i shapes_ch.py plus detaljer.
I spelet fälls fjädrarna ihop vid boost: varje del vars mitt ligger mer än .58 från mittlinjen följer sin fjäder,
så allt på fjädrarna måste ligga där och inget annat får göra det. Fjäderns läge räknas ut likadant i shipmodels.ts."""
import math, bpy
import shapes_ch as SK
from shapes_ch import *
def build():
    real = SK.finalize; SK.finalize = lambda: None; SK.fjader(); SK.finalize = real
    m = {k: bpy.data.materials[n] for k, n in dict(paint='p2', red='acc', black='black', gun='gunmetal', chrome='trim', dark='dark', rubber='rubber', glow='glow2', gp='gp2', lamp='white', decal='decal2').items()}
    for s in (-1, 1):
        # skuldran: fläns, led och rör in i kroppen
        for z in (-.24, .12): cyl('shoulder_band', .275, .05, (s * .5, .5, z), m['chrome'], 8, bevel=.004)
        cyl('shoulder_core', .12, .56, (s * .5, .5, -.05), m['gp'], 8, bevel=0)
        hose('hose', [(s * .3, .82, .9), (s * .46, .8, .5), (s * .48, .7, .12)], .03, m['rubber']); hose('hose2', [(s * .22, .84, 1.1), (s * .4, .84, .6), (s * .4, .74, .1)], .022, m['gp'])
        # kroppen: chine längs nosen, luckor, galler, sensorer
        hexa('chine', [(s * .1, .34, -3.1), (s * .5, .34, -1.6), (s * .57, .36, -.6), (s * .4, .34, -.7), (s * .1, .38, -3.1), (s * .5, .4, -1.6), (s * .57, .42, -.6), (s * .4, .4, -.7)], m['red'], .01)
        hose('nose_line', [(s * .1, .42, -3.0), (s * .3, .5, -2.1), (s * .44, .56, -1.3)], .014, m['glow'])
        for k in range(4): box('gill', (.03, .16, .05), (s * .53, .56, .55 + k * .12), m['dark'], .004)
        box('hatch', (.24, .02, .34), (s * .22, .855, .6), m['gun'], .008); box('eye', (.05, .05, .12), (s * .28, .52, -2.3), m['lamp'], .008)
        for z in (-.6, 1.4, 2.0): bolt((s * .3, .83 if z < 0 else .85, z), m['chrome'])
        # stjärtfjädrar, sitter fast
        hexa('tail', [(s * .2, .78, 1.7), (s * .3, .74, 1.7), (s * .42, 1.02, 3.0), (s * .3, 1.06, 3.0), (s * .2, .82, 1.7), (s * .3, .78, 1.7), (s * .42, 1.05, 3.0), (s * .3, 1.1, 3.0)], m['red'], .006)
        # fjädrarna: hylsa vid roten och lysande hullingar
        for i in range(7):
            t = i / 6; el = math.radians(-14 + 62 * t); L_ = 2.15 - .55 * t; sw = .75 + .5 * t; u = Vector((s * math.cos(el), math.sin(el), 0)); n = Vector((-s * math.sin(el), math.cos(el), 0)); a = Vector((s * .42, .46 + .1 * t, -.2 + .3 * t)); d = u * L_ * .86 + Vector((0, 0, 1.6 + sw)); dn = d.normalized(); side = u * -dn.z + Vector((0, 0, 1)) * dn.dot(u)
            for q in (.42, .56, .7):
                for k in (-1, 1): c = a + d * q + n * .03; hose('barb', [tuple(c), tuple(c + side * k * .1 + d * .025), tuple(c + side * k * .19 + d * .055)], .009, m['gun' if i % 2 == 0 else 'glow'])
            for q in (.4, .86): hexa('ferrule', [tuple(a + d * q + side * .05 * x + dn * .05 * z + n * .035 * y) for y in (-1, 1) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))], m['chrome'], .004)
    cyl('pitot', .014, .5, (0, .36, -3.6), m['chrome'], 6, bevel=0); cyl('pitot_g', .024, .05, (0, .36, -3.86), m['gp'], 6, bevel=0)
    box('spine', (.16, .06, 1.5), (0, .88, 1.1), m['black'], .012)
    for k in range(6): box('spine_g', (.1, .02, .08), (0, .915, .5 + k * .22), m['glow' if k % 2 else 'gp'], .003)
    for z in (2.25, 2.6): cyl('eng_band', .42, .05, (0, .56, z), m['chrome'], 6, bevel=.004)
    real()
