"""Formförslag till Kestrel (dyk, stapel, stjart) och Mammoth (betar, portal, hjul). Skisser, samma ungefärliga yttermått som originalen."""
import sys, math, bpy
from mathutils import Vector
import variants as V, build_lans2 as L
from build_lans2 import *
from variants import panels, canopy, exhaust, bolts, finalize
from build_mammoth import tube

def base(p, wear, acc, black, glow, gp, glasscol, decal, scr):
    M = V.start()
    M['paint'] = worn_paint('p2', p, wear, .36, .6, scratch=scr); M['pink'] = worn_paint('acc', acc, (.28, .28, .3), .36, .5, scratch=scr)
    M['black'] = worn_paint('black', black, (.4, .4, .42), .4, .4, scratch=scr)
    M['glass'] = simple('glass2', glasscol, 0, .03, transmission=.9)
    M['glow'] = simple('glow2', glow, 0, .4, glow, 11); M['gp'] = simple('gp2', gp, 0, .4, gp, 10)
    M['white'] = simple('white', (1, .88, .7), 0, .4, (1, .86, .65), 13); M['decal'] = simple('decal2', decal, 0, .5)
    return M
kes = lambda: base((.95, .5, .02), (.3, .3, .32), (.75, .03, .02), (.012, .012, .015), (1, .45, .05), (1, .08, .04), (.25, .12, .04), (.75, .75, .72), .35)
mam = lambda: base((.4, .415, .44), (.12, .12, .13), (.95, .24, 0), (.035, .038, .045), (1, .5, .08), (1, .24, .02), (.9, .7, .45), (.75, .75, .72), 1.0)

def plate(name, q, t, mat, bev=.012):
    """fyrhörnig plåt med tjocklek t kring sitt mittplan"""
    a, b, c, d = map(Vector, q); n = (c - a).cross(d - b).normalized() * t / 2
    return hexa(name, [tuple(p - n) for p in (a, b, c, d)] + [tuple(p + n) for p in (a, b, c, d)], mat, bev)
def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))
def jet(M, x, y, z, r, n=12):
    """runt munstycke, mynningen vid z"""
    tube('jet_ring', r * 1.16, r * .9, .3, (x, y, z - .12), M['chrome'], n); tube('jet_collar', r * 1.24, r * .9, .16, (x, y, z - .4), M['gun'], n)
    for k, (rr, m) in enumerate(((.92, 'glow'), (.7, 'dark'), (.58, 'white'), (.26, 'gp'))): cyl('jet_glow', r * rr, .012, (x, y, z - .1 + k * .01), M[m], n, bevel=0)
    for i in range(6):
        a = i * math.pi / 3; ob = box('jet_vane', (r * .85, .025, .04), (0, 0, 0), M['gun'], .003); ob.location = G(x + r * .48 * math.cos(a), y + r * .48 * math.sin(a), z - .05); ob.rotation_euler = (0, -a, 0)
def num(M, t, x, y, z, s, size=.26): text(t, (x, y, z), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), size, M['decal'])
def vents(M, x, y, z, w, n, dz=.11):
    for k in range(n): box('vent', (w, .03, .045), (x, y, z + k * dz), M['dark'], .005)

# ------------------------------------------------ KESTREL
def dyk():
    """falk i dyk: en motor högt upp, vingarna fällda nedåt som ett tält"""
    M = kes(); r = [(-4.4, .05, .04, .5), (-3.5, .15, .11, .56), (-2.0, .32, .22, .7), (0, .44, .33, .86), (1.8, .48, .4, .94), (2.9, .42, .38, .94)]
    panels(r, [-4.4, -3.1, -2.0, -.7, .6, 1.8, 2.9], M['paint'], M['dark'], alt=((2, 4), M['black'])); canopy(M, 0, .98, -1.1, .85)
    cyl('eng', .46, .5, (0, .94, 3.0), M['gun'], 16, bevel=.03); jet(M, 0, .94, 3.45, .42, 16); vents(M, 0, 1.33, 1.0, .4, 6); box('nose_bar', (.12, .04, .05), (0, .5, -4.4), M['white'], .008)
    for s in (-1, 1):
        A, B = (s * .36, 1.12), (s * 1.9, -.12)
        for k, (u0, u1, m) in enumerate(((0, .31, 'paint'), (.33, .62, 'black'), (.64, .9, 'paint'), (.915, 1, 'pink'))):
            P = lambda u, z: (*mix(A, B, u), z)
            zl = lambda u: -.7 + 2.9 * u; zt = lambda u: 2.3 + k * .42 + .25 * u
            plate('wing', [P(u0, zl(u0)), P(u1, zl(u1)), P(u1, zt(u1)), P(u0, zt(u0))], .11 - k * .018, M[m])
            plate('wing_lip', [P(u0, zl(u0) - .1), P(u1, zl(u1) - .1), P(u1, zl(u1) - .02), P(u0, zl(u0) - .02)], .07, M['gun'], .006)
            plate('wing_glow', [P(u0 + .03, zt(u0) + .02), P(u1 - .03, zt(u1) + .02), P(u1 - .03, zt(u1) + .07), P(u0 + .03, zt(u0) + .07)], .035, M['glow' if k < 3 else 'gp'], .003)
        hexa('root', [(s * .3, .86, -.6), (s * .62, .78, .2), (s * .62, .78, 2.0), (s * .3, .86, 2.4), (s * .3, 1.16, -.6), (s * .6, .99, .2), (s * .6, .99, 2.0), (s * .3, 1.22, 2.4)], M['gun'], .02)
        hexa('canard', [(s * .2, .55, -3.0), (s * .85, .42, -2.35), (s * .85, .42, -2.05), (s * .26, .55, -2.3), (s * .2, .61, -3.0), (s * .85, .45, -2.35), (s * .85, .45, -2.05), (s * .26, .62, -2.3)], M['pink'], .006)
        hose('hose', [(s * .3, 1.25, .5), (s * .5, 1.38, 1.1), (s * .5, 1.34, 1.9), (s * .36, 1.28, 2.6)], .03, M['rubber'])
        num(M, '23', s * .5, .92, 1.1, s, .3)
    finalize()

def stapel():
    """tre motorer på höjden i ett smalt skrov, tunna vingar rakt ut"""
    M = kes(); r = [(-4.3, .05, .05, .55), (-3.4, .13, .18, .6), (-2.0, .24, .38, .72), (-.4, .32, .6, .86), (1.4, .34, .82, .96), (2.8, .33, .9, 1.0)]
    panels(r, [-4.3, -3.2, -2.1, -.9, .5, 1.7, 2.8], M['paint'], M['dark'], alt=((1, 4), M['black'])); canopy(M, 0, 1.22, -1.3, .8)
    for k, y in enumerate((.26, .95, 1.64)):
        cyl('eng', .35, 1.0, (0, y, 2.85), M['black' if k == 1 else 'paint'], 12, bevel=.03); jet(M, 0, y, 3.45, .31)
        for z in (2.5, 3.0): cyl('band', .365, .06, (0, y, z), M['chrome'], 12, bevel=.005)
    for s in (-1, 1):
        plate('spine', [(s * .33, .3, 1.7), (s * .33, 1.6, 1.9), (s * .33, 1.6, 3.0), (s * .33, .3, 3.0)], .05, M['gun'])
        for k, (a, b, m) in enumerate(((.3, 1.0, 'paint'), (1.02, 1.6, 'black'), (1.62, 1.85, 'pink'))):
            le = lambda x: 1.6 - 1.5 * x; te = lambda x: 2.7 - 1.35 * x
            plate('blade', [(s * a, .95, le(a)), (s * b, .95, le(b)), (s * b, .95, te(b)), (s * a, .95, te(a))], .09 - .02 * k, M[m]); 
            plate('blade_glow', [(s * a, .95, te(a) + .02), (s * b, .95, te(b) + .02), (s * b, .95, te(b) + .07), (s * a, .95, te(a) + .07)], .03, M['glow'], .003)
        box('tip', (.06, .5, .8), (s * 1.88, .95, -.75), M['gun'], .015); box('tip_glow', (.03, .4, .04), (s * 1.88, .95, -.33), M['gp'], .004)
        hexa('foot', [(s * .1, -.18, .6), (s * .16, -.18, .6), (s * .16, -.18, 2.4), (s * .1, -.18, 2.4), (s * .2, .4, .2), (s * .3, .4, .2), (s * .3, .4, 2.7), (s * .2, .4, 2.7)], M['pink'], .01)
        hose('hose', [(s * .3, 1.45, 1.2), (s * .46, 1.6, 1.8), (s * .45, 1.3, 2.4), (s * .36, 1.0, 2.6)], .028, M['rubber'])
        num(M, '23', s * .36, 1.25, .9, s, .34); bolts(M, [])
    box('keel', (.05, .03, 2.0), (0, -.2, 1.5), M['glow'], .005); box('nose_bar', (.1, .04, .05), (0, .55, -4.3), M['white'], .008); finalize()

def stjart():
    """utfälld stjärtfjäder: fem blad i solfjäder, två små motorer under"""
    M = kes(); r = [(-4.4, .06, .04, .24), (-3.5, .18, .1, .27), (-2.0, .36, .18, .32), (0, .52, .26, .38), (1.6, .6, .28, .4), (2.8, .56, .26, .4)]
    panels(r, [-4.4, -3.2, -2.1, -.8, .5, 1.7, 2.8], M['paint'], M['dark'], alt=((1, 4), M['black'])); canopy(M, 0, .62, -.9, .9)
    for s in (-1, 1): jet(M, s * .31, .36, 3.25, .27); cyl('eng', .31, .5, (s * .31, .36, 2.75), M['gun'], 12, bevel=.02)
    cyl('hub', .34, .5, (0, .62, 2.3), M['gun'], 12, bevel=.03)
    for i, deg in enumerate((14, 52, 90, 128, 166)):
        a = math.radians(deg); u = Vector((math.cos(a), math.sin(a), 0)); t = Vector((-u.y, u.x, 0)); o = Vector((0, .6, 0)); R = (1.86, 1.62, 1.45, 1.62, 1.86)[i]
        def P(rad, w, z): return tuple(o + u * rad + t * w + Vector((0, 0, z)))
        w0, w1 = .1, .36; m = 'paint' if i % 2 == 0 else 'black'
        plate('feather', [P(.3, -w0, 1.7), P(R * .8, -w1, 2.7), P(R * .8, w1, 2.7), P(.3, w0, 1.7)], .06, M[m])
        plate('feather_tip', [P(R * .82, -w1, 2.73), P(R, -w1 * .45, 3.0), P(R, w1 * .45, 3.0), P(R * .82, w1, 2.73)], .05, M['pink'], .008)
        plate('feather_glow', [P(R + .01, -w1 * .45, 3.02), P(R + .05, -w1 * .42, 3.07), P(R + .05, w1 * .42, 3.07), P(R + .01, w1 * .45, 3.02)], .05, M['glow'], .003)
        plate('quill', [P(.3, -.03, 1.77), P(R * .95, -.02, 3.0), P(R * .95, .02, 3.0), P(.3, .03, 1.77)], .05, M['chrome'], .005)
    for s in (-1, 1):
        hexa('wing', [(s * .5, .3, -.6), (s * 1.3, .22, .5), (s * 1.3, .22, 1.0), (s * .55, .3, 1.3), (s * .5, .42, -.6), (s * 1.3, .26, .5), (s * 1.3, .26, 1.0), (s * .55, .44, 1.3)], M['paint'], .01)
        box('wing_tip', (.04, .06, .5), (s * 1.31, .24, .75), M['gp'], .006); num(M, '23', s * .6, .46, 1.55, s, .24)
        hose('hose', [(s * .4, .62, .6), (s * .5, .82, 1.1), (s * .36, .82, 1.8), (s * .26, .78, 2.1)], .03, M['rubber'])
    vents(M, 0, .66, .6, .5, 6); box('nose_bar', (.16, .04, .05), (0, .24, -4.4), M['white'], .008); box('keel', (.06, .03, 3.6), (0, .1, .3), M['glow'], .005); finalize()

# ------------------------------------------------ MAMMOTH
def heavy(M, r, seams, alt): panels(r, seams, M['paint'], M['dark'], alt=(alt, M['pink']))
def betar():
    """två betar framåt, en vägg av sex fyrkantiga motorer bak"""
    M = mam(); r = [(-2.3, .75, .2, .4), (-1.6, .95, .34, .46), (0, 1.1, .48, .56), (1.6, 1.25, .58, .64), (2.4, 1.25, .6, .66)]
    heavy(M, r, [-2.3, -1.4, -.4, .6, 1.5, 2.4], (1,)); canopy(M, 0, 1.0, -.6, .95)
    box('wall', (3.1, 1.36, 1.0), (0, .66, 2.95), M['black'], .06); box('wall_band', (3.18, .16, .5), (0, .66, 2.8), M['pink'], .02)
    for ix in (-1, 0, 1):
        for y in (.32, 1.0): exhaust(M, ix * 1.0, y, 3.5, .8, .5)
        box('wall_plate', (.86, .08, .7), (ix * 1.0, 1.37, 2.9), M['paint'], .02); vents(M, ix * 1.0, 1.42, 2.7, .5, 4)
        bolts(M, [(ix + a, 1.415, z) for a in (-.36, .36) for z in (2.62, 3.18)])
    for s in (-1, 1):
        pts = [(1.25, .7, 1.7, .42), (1.75, .5, .6, .4), (2.0, .3, -.6, .34), (1.9, .18, -1.8, .26), (1.5, .3, -2.9, .16), (1.05, .5, -3.6, .06)]
        for k, (p, q) in enumerate(zip(pts, pts[1:])):
            def sec(c, e): x, y, z, h = c; h *= e; return [(s * (x - h * .75), y - h * .7, z), (s * (x + h * .75), y - h * .7, z), (s * (x + h * .75), y + h * .7, z), (s * (x - h * .75), y + h * .7, z)]
            q2 = tuple(b + (a - b) * .03 for a, b in zip(p, q))
            hexa('tusk', sec(p, 1) + sec(q2, 1), M['paint' if k < 2 else 'pink' if k == 2 else 'chrome' if k == 3 else 'white'], .03)
        box('tusk_glow', (.04, .06, .9), (s * 2.12, .42, .0), M['glow'], .006); hexa('shoulder', [(s * .9, .3, .6), (s * 1.6, .3, 1.0), (s * 1.6, .3, 2.4), (s * .9, .3, 2.4), (s * .9, 1.05, .6), (s * 1.5, .98, 1.0), (s * 1.5, 1.1, 2.4), (s * .9, 1.15, 2.4)], M['gun'], .03)
        hose('hose', [(s * .6, 1.02, .2), (s * .8, 1.28, .9), (s * 1.0, 1.3, 1.6), (s * 1.0, 1.25, 2.3)], .045, M['rubber']); num(M, '99', s * 1.58, .95, 2.95, s, .34)
        box('lamp', (.3, .08, .05), (s * .45, .42, -2.33), M['white'], .01)
    box('jaw', (1.7, .14, .5), (0, .18, -2.3), M['black'], .03); finalize()

def portal():
    """en port: motorerna sitter högt på två pelare, skrovet hänger lågt i mitten"""
    M = mam(); r = [(-3.2, .5, .16, .22), (-2.6, .68, .26, .26), (-1.0, .82, .34, .32), (1.0, .84, .36, .34), (2.4, .7, .32, .34)]
    heavy(M, r, [-3.2, -2.2, -1.2, 0, 1.2, 2.4], (1,)); canopy(M, 0, .66, -1.0, 1.0); box('jaw', (1.3, .12, .5), (0, .06, -3.1), M['black'], .03)
    exhaust(M, 0, .34, 2.6, .8, .3, False)
    box('beam', (3.5, .26, .8), (0, 1.62, 2.3), M['paint'], .04); box('beam_band', (.9, .3, .84), (0, 1.62, 2.3), M['pink'], .02); box('beam_glow', (2.4, .04, .03), (0, 1.5, 2.72), M['gp'], .005); text('99', (0, 1.62, 2.735), (math.radians(90), 0, 0), .2, M['decal'])
    for s in (-1, 1):
        hexa('pillar', [(s * 1.95, -.05, .6), (s * 2.3, -.05, .6), (s * 2.3, -.05, 2.6), (s * 1.95, -.05, 2.6), (s * 1.6, 1.3, 1.6), (s * 2.0, 1.3, 1.6), (s * 2.0, 1.3, 2.9), (s * 1.6, 1.3, 2.9)], M['black'], .03)
        hexa('pillar_plate', [(s * 2.27, .15, .95), (s * 2.35, .15, .95), (s * 2.35, .15, 2.4), (s * 2.27, .15, 2.4), (s * 2.06, .95, 1.5), (s * 2.14, .95, 1.5), (s * 2.14, .95, 2.6), (s * 2.06, .95, 2.6)], M['paint'], .015)
        cyl('eng', .52, 2.2, (s * 1.75, 1.58, 2.1), M['paint'], 8, bevel=.04); jet(M, s * 1.75, 1.58, 3.5, .46, 8); tube('intake', .54, .4, .3, (s * 1.75, 1.58, .9), M['chrome'], 8); cyl('intake_in', .42, .02, (s * 1.75, 1.58, .99), M['dark'], 8, bevel=0)
        for z in (1.5, 2.6): cyl('eng_band', .545, .16, (s * 1.75, 1.58, z), M['pink' if z < 2 else 'gun'], 8, bevel=.01)
        box('skid', (.42, .14, 2.8), (s * 2.12, -.08, 1.3), M['gun'], .03); box('skid_glow', (.05, .04, 2.2), (s * 2.12, -.165, 1.3), M['glow'], .005)
        for z in (.7, 1.9): hexa('strut', [(s * .7, .22, z), (s * 2.1, .1, z + .1), (s * 2.1, .1, z + .4), (s * .7, .22, z + .3), (s * .7, .42, z), (s * 2.05, .28, z + .1), (s * 2.05, .28, z + .4), (s * .7, .42, z + .3)], M['gun'], .015)
        hose('hose', [(s * .6, .66, 1.0), (s * .9, 1.1, 1.5), (s * 1.1, 1.4, 1.9), (s * 1.25, 1.55, 2.0)], .045, M['rubber']); hose('hose', [(s * .5, .68, 1.4), (s * .75, 1.05, 1.9), (s * .9, 1.35, 2.2), (s * .95, 1.5, 2.3)], .035, M['pink'])
        box('lamp', (.24, .08, .05), (s * .28, .26, -3.23), M['white'], .01); num(M, '99', s * 2.33, .45, 1.8, s, .34)
    vents(M, 0, .69, .7, .7, 6); finalize()

def hjul():
    """två stående svänghjul med glödande kant, en bred motorspringa mellan dem"""
    M = mam(); r = [(-3.3, .6, .16, .32), (-2.6, .82, .28, .36), (-1.0, 1.0, .4, .46), (1.0, 1.02, .46, .54), (3.0, .98, .42, .54)]
    heavy(M, r, [-3.3, -2.3, -1.2, .1, 1.4, 3.0], (1,)); canopy(M, 0, .88, -.9, 1.05); box('jaw', (1.6, .14, .5), (0, .12, -3.2), M['black'], .03)
    box('eng', (1.9, .8, .6), (0, .54, 3.1), M['black'], .04); exhaust(M, 0, .54, 3.5, 1.75, .56)
    cy, cz, R = .85, 1.1, 1.2
    for s in (-1, 1):
        x = s * 1.78; cyl('wheel_core', R * .93, .3, (x, cy, cz), M['dark'], 24, axis='x', bevel=.01); cyl('wheel_glow', R * .965, .07, (x, cy, cz), M['glow'], 24, axis='x', bevel=0)
        N = 12
        for i in range(N):
            a0 = math.tau * i / N + .03; a1 = math.tau * (i + 1) / N - .03; P = lambda a, rr, xx: (xx, cy + rr * math.sin(a), cz + rr * math.cos(a))
            for xa, xb in ((x - .27, x - .06), (x + .06, x + .27)):
                hexa('rim', [P(a0, R * .74, xa), P(a1, R * .74, xa), P(a1, R * .74, xb), P(a0, R * .74, xb), P(a0, R, xa), P(a1, R, xa), P(a1, R, xb), P(a0, R, xb)], M['pink' if i % 6 == 1 else 'paint'], .015)
        cyl('hub', .42, .62, (x, cy, cz), M['gun'], 12, axis='x', bevel=.03); cyl('hub_cap', .24, .68, (x, cy, cz), M['chrome'], 12, axis='x', bevel=.02); cyl('hub_glow', .12, .7, (x, cy, cz), M['gp'], 12, axis='x', bevel=0)
        for i in range(6):
            a = math.tau * i / 6; Q = lambda rr, w: (x + s * .19, cy + rr * math.sin(a) + w * math.cos(a), cz + rr * math.cos(a) - w * math.sin(a)); plate('spoke', [Q(.3, -.07), Q(R * .8, -.07), Q(R * .8, .07), Q(.3, .07)], .09, M['gun'], .01)
        box('axle', (.56, .3, .5), (s * 1.12, cy - .1, cz), M['gun'], .03); box('fender', (.62, .08, 1.2), (x, cy + R + .1, cz + .1), M['black'], .02); box('fender_arm', (.12, .5, .3), (s * 1.32, 1.72, cz), M['gun'], .015); box('fender_base', (.5, .1, .3), (s * 1.1, 1.5, cz), M['gun'], .015)
        hexa('fender_leg', [(s * .8, .9, cz - .15), (s * 1.0, .9, cz - .15), (s * 1.0, .9, cz + .15), (s * .8, .9, cz + .15), (s * .9, 1.5, cz - .15), (s * 1.05, 1.5, cz - .15), (s * 1.05, 1.5, cz + .15), (s * .9, 1.5, cz + .15)], M['gun'], .015)
        hose('hose', [(s * .5, .98, .5), (s * .7, 1.25, 1.2), (s * .75, 1.2, 2.0), (s * .7, .98, 2.7)], .045, M['rubber']); box('lamp', (.3, .08, .05), (s * .32, .34, -3.33), M['white'], .01)
    vents(M, 0, 1.02, 1.0, .7, 7); text('99', (0, 1.0, 2.35), (0, 0, 0), .36, M['decal']); finalize()

def main(ns):
    n = sys.argv[1]; view = sys.argv[2]; smp = int(sys.argv[3]); ns[n]()
    p = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render for c in o.bound_box]
    print('DIM', n, [(round(min(q[i] for q in p), 2), round(max(q[i] for q in p), 2)) for i in range(3)])
    VW = {'hero': ((10.5, 12.5, 4.2), (.1, -.1, .5), 74), 'rear': ((0, -16.5, 4.4), (0, -.6, .5), 84)}
    bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = 1; W = int(sys.argv[4])
    L.studio('k_' + n, smp, (W, W * 9 // 16), {view: VW[view]})
if __name__ == '__main__': main(globals())
