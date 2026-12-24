"""HELIX, form Turbin: efter skissen turbin i shapes_ch.py, med cirkelrunda och kortare blad så att de kan snurra.
I spelet snurrar varje del bakom z = 0 vars mitt ligger mer än .5 från axeln (0, AY): bara bladen får ligga där."""
import math
from shapes_ch import *
AY, RT = .95, 1.22
def build():
    M = hel(); y = AY; w = .36
    r = [(-3.7, .05, .04, y - .2), (-2.6, .3, .15, y - .1), (-1.2, .43, .27, y - .02), (.8, w, .28, y), (2.6, .32, .25, y)]
    panels(r, [-3.7, -2.5, -1.3, .0, 1.3, 2.6], M['paint'], M['dark'], alt=((1,), M['pink'])); canopy(M, 0, y + .16, -1.45, .85)
    cyl('eng', .38, .6, (0, y, 2.65), M['black'], 12, bevel=.02); jet(M, 0, y, 3.08, .32, 12)
    for z in (2.42, 2.8): cyl('eng_band', .395, .05, (0, y, z), M['chrome'], 12, bevel=.004)
    N = 9
    for k in range(3):
        a0 = math.radians(90 + 120 * k)
        def S(t, off=0.0, q=(-.55, 1.0)):
            a = a0 - t * 1.0; R = .43 + (RT - .43) * t; e = Vector((math.cos(a), math.sin(a), 0)); v = Vector((math.sin(a), -math.cos(a), 0)); ch = .62 * (1 - .38 * t); c = Vector((0, y, .15 + 1.35 * t)) + e * R
            f, b = c + v * ch * q[0] * .75, c + v * ch * q[1] * .75 + Vector((0, 0, ch * 1.5)); return f + v.cross(Vector((0, 0, 1))) * off, b + v.cross(Vector((0, 0, 1))) * off
        for i in range(N):
            (a, b), (c, d) = S(i / N), S((i + .94) / N); n = (b - a).cross(c - a).normalized() * (.045 - .02 * i / N); mt = 'pink' if i in (5, 6) else 'black' if i in (0, 8) else 'paint'
            hexa('blade', [tuple(p - n) for p in (a, c, d, b)] + [tuple(p + n) for p in (a, c, d, b)], M[mt], .008)
        hose('blade_glow', [tuple(S(j / 12 * .99)[1] + Vector((0, 0, .03))) for j in range(13)], .032, M['glow'])
        hose('blade_front', [tuple(S(j / 12 * .99)[0] - Vector((0, 0, .015))) for j in range(13)], .016, M['chrome'])
        hose('blade_vein', [tuple((S(j / 8 * .8 + .1)[0] * .55 + S(j / 8 * .8 + .1)[1] * .45) + (Vector((0, y, 0)) - Vector((S(j / 8 * .8 + .1)[0].x, S(j / 8 * .8 + .1)[0].y, 0))).normalized() * .04) for j in range(9)], .014, M['gp'])
    # navet: ringar av ljus och bultar (sitter fast, är runt)
    cyl('hub', .5, .85, (0, y, .55), M['black'], 12, bevel=.03)
    for z, g in ((.2, 'gp'), (.9, 'glow')): cyl('hub_g', .512, .05, (0, y, z), M[g], 12, bevel=0)
    for z in (.1, 1.0): cyl('hub_band', .52, .05, (0, y, z), M['chrome'], 12, bevel=.004)
    for s in (-1, 1):
        # fasta nosvingar ger bredd
        hexa('canard', [(s * .3, y - .12, -2.3), (s * 1.35, y - .3, -1.35), (s * 1.35, y - .3, -1.0), (s * .36, y - .12, -1.3), (s * .3, y - .06, -2.3), (s * 1.35, y - .275, -1.35), (s * 1.35, y - .275, -1.0), (s * .36, y - .05, -1.3)], M['paint'], .012)
        box('canard_tip', (.05, .1, .55), (s * 1.37, y - .28, -1.12), M['pink'], .01); hose('canard_g', [(s * .4, y - .08, -1.27), (s * .85, y - .18, -1.13), (s * 1.32, y - .285, -.98)], .02, M['glow'])
        hexa('canard_band', [(s * .85, y - .22, -1.83), (s * 1.0, y - .25, -1.69), (s * 1.0, y - .25, -1.08), (s * .85, y - .22, -1.12), (s * .85, y - .165, -1.83), (s * 1.0, y - .19, -1.69), (s * 1.0, y - .19, -1.08), (s * .85, y - .165, -1.12)], M['black'], .006)
        hose('nose_line', [(s * .08, y - .16, -3.4), (s * .26, y - .06, -2.6), (s * .4, y + .02, -1.6), (s * .42, y + .04, -.4)], .015, M['gp'])
        num(M, '31', s * .44, y, -.7, s, .24); box('hatch', (.02, .16, .34), (s * .38, y, 1.75), M['gun'], .008)
        hose('energy', [(s * .28, y + .2, 1.1), (s * .32, y + .22, 1.7), (s * .3, y + .2, 2.35)], .024, M['glow']); box('lamp', (.1, .04, .05), (s * .12, y - .15, -3.35), M['white'], .006)
        for z in (-1.0, -.2): bolt((s * .3, y + .22, z), M['chrome'])
    for k in range(4): box('vent', (.2, .02, .05), (0, y + .28, -.45 + k * .1), M['dark'], .003)
    cyl('tip', .035, .12, (0, y - .2, -3.74), M['glow'], 8, bevel=0); finalize()
