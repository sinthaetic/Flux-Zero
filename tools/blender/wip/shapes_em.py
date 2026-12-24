"""Formförslag till Ember (orgel, laga, etage). Skisser."""
from shapes_ch import *
import shapes_km as K
emb = lambda: base((.6, .02, .012), (.35, .33, .32), (.9, .5, .03), (.03, .03, .035), (1, .4, .08), (1, .65, .12), (.1, .04, .02), (.85, .82, .75), .45)
def body(M, w=.62, y=.42, zb=2.3):
    r = [(-3.2, w * .75, .14, y - .08), (-2.3, w * .95, .22, y - .04), (-.6, w * 1.1, .3, y), (1.0, w * 1.15, .32, y + .02), (zb, w, .3, y + .04)]
    panels(r, [-3.2, -2.2, -1.0, .2, 1.2, zb], M['paint'], M['dark'], alt=((3,), M['black'])); canopy(M, 0, y + .22, -.55, .95)
    for x in (-.17, .17): box('stripe', (.16, .03, 1.5), (x, y + .2, -2.2), M['pink'], .006)
    box('bumper', (w * 1.9, .12, .2), (0, y - .1, -3.3), M['chrome'], .03)
    for k in range(5): box('grill', (.05, .16, .04), (-.24 + k * .12, y + .02, -3.24), M['chrome'], .004)
    for s in (-1, 1): cyl('head', .1, .08, (s * w * .62, y + .02, -3.22), M['white'], 12, bevel=0); num(M, '66', s * w * 1.12, y, -.2, s, .28); box('skirt', (.1, .14, 2.6), (s * w * 1.12, y - .3, .4), M['black'], .02); box('skirt_g', (.03, .04, 2.2), (s * w * 1.19, y - .3, .4), M['glow'], .003)
def pipe(M, pts, r, mat='chrome', jr=None):
    hose('pipe', pts, r, M[mat]); e, p = Vector(pts[-1]), Vector(pts[-2]); d = (e - p).normalized(); hose('mouth', [tuple(e - d * .16), tuple(e - d * .08), tuple(e)], r * 1.28, M['black']); hose('fire', [tuple(e - d * .02), tuple(e + d * .015), tuple(e + d * .04)], r * 1.12, M['glow'])
def orgel():
    """en solfjäder av avgasrör som en orgel, med lågor ur varje rör"""
    M = emb(); body(M); box('block', (1.0, .5, 1.2), (0, .85, .95), M['gun'], .03); box('block_top', (.5, .2, 1.0), (0, 1.2, .95), M['pink'], .03)
    for i in range(9):
        t = -1 + i / 4; a = t * 1.25; R = 1.35 + .16 * math.cos(a * 1.2); u = Vector((math.sin(a) * 1.45, math.cos(a) * .98, 0)); z0 = .5 + .12 * abs(i - 4)
        c = Vector((.45 * t, .85 + .15 * (1 - abs(t)), z0)); e = Vector((0, .42, 0)) + u * R
        pipe(M, [tuple(c), tuple(c * .5 + e * .5 + Vector((0, .1, z0 * .5 + .5))), tuple(e + Vector((0, 0, 2.1 - .25 * abs(t)))), tuple(e + u * .05 + Vector((0, 0, 3.0 - .3 * abs(t))))], .13, 'chrome' if i % 2 == 0 else 'pink')
    cyl('eng', .4, .7, (0, .48, 2.4), M['black'], 12, bevel=.03); jet(M, 0, .48, 2.9, .32, 12); finalize()
def laga():
    """höga fenor formade som eldslågor, i lager bakom varandra"""
    M = emb(); body(M); 
    def flame(x, y, z, h, lean, w, m, mg, rot):
        # låga i sidled: bred fot, S-kurva mot spetsen; platta i xy-planet
        L_ = []; Rr = []
        for j in range(8):
            t = j / 7; cx = lean * (t ** 1.6) + .14 * math.sin(t * 5.2) * (1 if lean >= 0 else -1); ww = w * (1 - t) ** .75 * (1 + .55 * math.sin(math.pi * min(1, t * 1.5))); yy = h * t
            L_.append((cx - ww / 2, yy)); Rr.append((cx + ww / 2, yy))
        ca, sa = math.cos(rot), math.sin(rot); f = lambda p, dz: (x + p[0] * ca - p[1] * sa, y + p[0] * sa + p[1] * ca, z + p[1] * .35 + dz)
        for j in range(7):
            q = [L_[j], Rr[j], Rr[j + 1], L_[j + 1]]; hexa('flame', [f(p, -.04) for p in q] + [f(p, .04) for p in q], M[m], .004)
        for side in (L_, Rr): hose('flame_g', [f(p, .02) for p in side], .026, M[mg])
    for s in (-1, 1):
        flame(s * .5, .5, 1.0, 1.35, s * .25, .62, 'black', 'gp', -s * .28); flame(s * .75, .4, 1.5, 1.45, s * .3, .66, 'paint', 'glow', -s * .75); flame(s * .75, .3, 1.9, 1.3, s * .3, .55, 'pink', 'glow', -s * 1.2)
        cyl('eng', .28, .7, (s * .36, .42, 2.4), M['black'], 12, bevel=.03); jet(M, s * .36, .42, 2.88, .23, 12)
    flame(0, .6, 1.4, 1.35, .12, .6, 'paint', 'glow', 0); finalize()
def etage():
    """tre vingar ovanpå varandra mellan höga gavlar, motorerna under"""
    M = emb(); body(M, .58)
    for i, (y, w, z, c) in enumerate(((.62, 1.75, 1.9, 'black'), (1.12, 1.9, 2.1, 'pink'), (1.62, 2.05, 2.3, 'paint'))):
        for s in (-1, 1):
            hexa('deck', [(s * .02, y, z - .45), (s * w, y + .1, z - .3), (s * w, y + .16, z + .5), (s * .02, y + .06, z + .45), (s * .02, y + .07, z - .45), (s * w, y + .17, z - .3), (s * w, y + .22, z + .5), (s * .02, y + .12, z + .45)], M[c], .012)
            hose('deck_g', [(s * .03, y + .09, z + .48), (s * w * .5, y + .14, z + .505), (s * w, y + .19, z + .53)], .035, M['glow' if i != 1 else 'gp'])
    for s in (-1, 1):
        hexa('gable', [(s * 1.8, .1, 1.2), (s * 1.9, .1, 1.2), (s * 1.9, .1, 2.6), (s * 1.8, .1, 2.6), (s * 2.02, 1.95, 1.9), (s * 2.12, 1.95, 1.9), (s * 2.12, 1.95, 3.0), (s * 2.02, 1.95, 3.0)], M['paint'], .02); hose('gable_g', [(s * 1.86, .12, 2.63), (s * 1.97, 1.0, 2.83), (s * 2.07, 1.93, 3.03)], .03, M['glow'])
        cyl('pod', .4, 1.9, (s * 1.25, .3, 1.7), M['paint'], 12, bevel=.03); cyl('pod_band', .42, .16, (s * 1.25, .3, 1.3), M['pink'], 12, bevel=.01); jet(M, s * 1.25, .3, 2.75, .33, 12); box('arm', (.6, .16, .7), (s * .85, .32, 1.4), M['black'], .02)
        for x in (.45,): box('strut', (.06, 1.05, .4), (s * x, 1.1, 2.05), M['black'], .01)
    finalize()
if __name__ == '__main__': K.main(globals())
