"""EMBER, form Orgel: efter skissen orgel i shapes_em.py, med lägre solfjäder, slutna rörmynningar och detaljer.
Mynningarnas lägen (mouth) räknas ut likadant i shipmodels.ts, där elden ur rören ligger."""
import math
from shapes_em import *
def mouth(i):
    t = -1 + i / 4; a = t * 1.25; R = 1.35 + .16 * math.cos(a * 1.2); return Vector((math.sin(a) * 1.4 * R, .45 + math.cos(a) * .78 * R, 3.0 - .3 * abs(t))), Vector((math.sin(a) * 1.4, math.cos(a) * .78, 0)), t
def build():
    M = emb(); body(M)
    # motorblocket: topplock, kylflänsar, remskivor, insug
    box('block', (1.0, .5, 1.3), (0, .85, .95), M['gun'], .03); box('block_top', (.44, .18, 1.05), (0, 1.19, .95), M['pink'], .03)
    for s in (-1, 1):
        box('head_cover', (.3, .14, 1.15), (s * .34, 1.12, .95), M['paint'], .025)
        for k in range(6): box('fin', (.05, .34, .06), (s * .515, .82, .48 + k * .19), M['chrome'], .006)
        for z in (.5, 1.4): bolt((s * .34, 1.2, z), M['chrome'])
        cyl('pulley', .11, .06, (s * .24, .82, .27), M['chrome'], 12, bevel=.006); cyl('pulley_in', .05, .08, (s * .24, .82, .26), M['black'], 8, bevel=0)
        hose('fuel', [(s * .12, 1.29, .5), (s * .2, 1.36, .9), (s * .12, 1.29, 1.35)], .022, M['gp']); hose('hose', [(s * .45, .7, .35), (s * .62, .62, .0), (s * .5, .6, -.35)], .035, M['rubber'])
        # kroppen: sidogaller, spegel, låga längs sidan, skärmar, bakljus
        for k in range(5): box('louver', (.03, .14, .05), (s * .715, .5, .75 + k * .13), M['dark'], .004)
        plate('flash', [(s * .5, .665, -2.3), (s * .6, .64, -1.6), (s * .6, .66, -.9), (s * .47, .68, -1.5)], .014, M['pink'], .003)
        hose('side_line', [(s * .52, .4, -2.9), (s * .66, .43, -1.6), (s * .72, .45, -.6)], .016, M['glow'])
        hexa('splitter', [(s * .3, .2, -3.35), (s * .95, .2, -3.1), (s * .95, .2, -2.8), (s * .5, .2, -2.75), (s * .3, .25, -3.35), (s * .95, .25, -3.1), (s * .95, .25, -2.8), (s * .5, .25, -2.75)], M['black'], .01); box('split_tip', (.05, .16, .34), (s * .96, .27, -2.95), M['pink'], .008)
        for z in (-.5, 1.3): box('bracket', (.2, .1, .16), (s * .63, .16, z), M['gun'], .012)
        box('tail_light', (.16, .06, .04), (s * .44, .42, 2.33), M['glow'], .006); cyl('tank', .15, .8, (s * .52, .4, 1.9), M['chrome'], 10, bevel=.03); box('tank_band', (.05, .33, .06), (s * .52, .4, 1.9), M['black'], .006)
    box('belt', (.55, .05, .05), (0, .93, .27), M['rubber'], .006); box('belt', (.55, .05, .05), (0, .71, .27), M['rubber'], .006)
    box('scoop', (.34, .2, .4), (0, 1.36, .62), M['black'], .03); box('scoop_g', (.26, .12, .02), (0, 1.37, .41), M['glow'], .004)
    for k in range(9):
        e, u, t = mouth(k); z0 = .5 + .1 * abs(k - 4); c = Vector((.45 * t, .85 + .12 * (1 - abs(t)), z0)); b = Vector((e.x, e.y, 2.15 - .25 * abs(t))) - u * .03; mid = c * .5 + b * .5 + Vector((0, .1, z0 * .25))
        zz = Vector((0, 0, 1)); m = 'chrome' if k % 2 == 0 else 'pink'
        hose('pipe', [tuple(c), tuple(mid), tuple(b), tuple(e - zz * .1)], .125, M[m]); at = lambda z: (e.x, e.y, z)
        cyl('mouth', .165, .3, at(e.z - .15), M['black'], 12, bevel=.012); cyl('mouth_ring', .172, .05, at(e.z - .26), M['chrome'], 12, bevel=.004)
        cyl('ember', .125, .02, at(e.z + .005), M['glow'], 12, bevel=0)
        cyl('flange', .16, .06, at(e.z - .62), M['gun'], 8, bevel=.006)
    # stag som håller ihop solfjädern
    hose('brace', [tuple(mouth(k)[0] - mouth(k)[1] * .1 - Vector((0, 0, .5))) for k in range(9)], .03, M['black'])
    cyl('eng', .4, .7, (0, .48, 2.4), M['black'], 12, bevel=.03); jet(M, 0, .48, 2.9, .32, 12)
    for z in (2.2, 2.6): cyl('eng_band', .415, .05, (0, .48, z), M['chrome'], 12, bevel=.004)
    finalize()
