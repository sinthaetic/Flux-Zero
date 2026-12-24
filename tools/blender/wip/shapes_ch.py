"""Formförslag till Corvid (fjader, romb, skarm) och Helix (spiral, turbin, trappa). Skisser."""
from shapes_bs import *
import shapes_km as K
cor = lambda: base((.05, .055, .068), (.3, .3, .33), (.7, .03, .02), (.02, .022, .027), (1, .22, .08), (1, .6, .1), (.12, .06, .02), (.6, .6, .62), .5)
hel = lambda: base((.82, .85, .88), (.35, .36, .38), (0, .5, .42), (.01, .04, .1), (.2, 1, .85), (.3, .75, 1), (.05, .25, .3), (.01, .04, .1), .3)
def strip(M, secs, mats, t=.05, bev=.01, gap=.03, edge=None, trail=None):
    """vinge av segment; secs = [(x, y, zfram, zbak)], tjocklek t vinkelrätt mot vingen"""
    for i in range(len(secs) - 1):
        a, b = secs[i], secs[i + 1]; A, B = Vector((a[0], a[1], 0)), Vector((b[0], b[1], 0)); d = (B - A).normalized(); n = Vector((-d.y, d.x, 0)) * (1 if d.x > 0 else -1) * t; A2, B2 = A + d * gap, B - d * gap; zz = lambda z: Vector((0, 0, z))
        if n.length < 1e-6: n = Vector((t, 0, 0))
        q = [A2 + zz(a[2]), B2 + zz(b[2]), B2 + zz(b[3]), A2 + zz(a[3])]
        hexa('wing', [tuple(p - n * .5) for p in q] + [tuple(p + n * .5) for p in q], M[mats[i % len(mats)]], bev)
        if edge: hose('edge', [tuple(q[0] - zz(.02)), tuple((q[0] + q[1]) / 2 - zz(.02)), tuple(q[1] - zz(.02))], .022, M[edge])
        if trail: hose('trail', [tuple(q[3] + zz(.02)), tuple((q[2] + q[3]) / 2 + zz(.02)), tuple(q[2] + zz(.02))], .026, M[trail])

# ------------------------------------------------ CORVID
def fjader():
    """vingar av lösa fjäderblad som breder ut sig som en solfjäder"""
    M = cor(); r = [(-3.4, .05, .04, .36), (-2.4, .3, .15, .4), (-1.0, .5, .27, .48), (.8, .55, .32, .54), (2.4, .4, .26, .56)]
    panels(r, [-3.4, -2.3, -1.2, .0, 1.2, 2.4], M['paint'], M['dark'], alt=((1,), M['black'])); canopy(M, 0, .68, -1.15, .9)
    cyl('eng', .4, .7, (0, .56, 2.45), M['black'], 6, bevel=.02); jet(M, 0, .56, 2.95, .32, 6)
    for s in (-1, 1):
        for i in range(7):
            t = i / 6; el = math.radians(-14 + 62 * t); L_ = 2.15 - .55 * t; sw = .75 + .5 * t; u = Vector((s * math.cos(el), math.sin(el), 0)); a = Vector((s * .42, .46 + .1 * t, -.2 + .3 * t)); b = a + u * L_ * .86 + Vector((0, 0, 1.6 + sw)); n = Vector((-u.y * s, u.x * s, 0)) if s > 0 else Vector((u.y, -u.x, 0)); d = (b - a); w = Vector((0, 0, 1)); c = u * .0
            wd = .3 - .012 * i; q0, q1, q2 = a + d * .02, a + d * .45, a + d * .9; tv = n * .022
            side = Vector((-d.normalized().z * u.x, -d.normalized().z * u.y, d.normalized().dot(u))) * wd
            for m0, m1, k0, k1, mt in ((q0, q1, .55, 1.0, 'black' if i % 2 else 'paint'), (q1 + d * .02, q2, 1.0, .72, 'black' if i % 2 else 'paint'), (q2 + d * .015, b + d * .07, .7, .12, 'pink' if i % 2 == 0 else 'gp')):
                p = [m0 + side * k0, m0 - side * k0, m1 - side * k1, m1 + side * k1]; hexa('feather', [tuple(v - tv) for v in p] + [tuple(v + tv) for v in p], M[mt], .006)
            hose('quill', [tuple(a + d * .1 + tv * 1.6), tuple(a + d * .5 + tv * 1.6), tuple(a + d * .88 + tv * 1.6)], .018, M['glow' if i % 2 == 0 else 'gun'])
        cyl('shoulder', .26, .5, (s * .5, .5, -.05), M['gun'], 8, bevel=.02); num(M, '44', s * .53, .5, -1.4, s, .22)
    finalize()

def romb():
    """två par vingar som möts i spetsarna och bildar en sluten romb"""
    M = cor(); r = [(-3.5, .05, .04, .5), (-2.4, .28, .14, .5), (-1.0, .44, .25, .52), (1.0, .46, .3, .55), (2.6, .32, .24, .56)]
    panels(r, [-3.5, -2.3, -1.2, .0, 1.3, 2.6], M['paint'], M['dark'], alt=((2,), M['pink'])); canopy(M, 0, .7, -1.2, .9)
    cyl('eng', .4, .7, (0, .56, 2.55), M['black'], 8, bevel=.02); jet(M, 0, .56, 3.05, .32, 8)
    for s in (-1, 1):
        strip(M, [(s * .35, .32, -1.5, .3), (s * 1.0, .28, -.7, .8), (s * 1.6, .42, .1, 1.25), (s * 2.12, .74, .9, 1.7)], ['paint', 'black', 'paint'], .07, edge='glow')
        strip(M, [(s * .1, 1.62, 1.7, 2.9), (s * .8, 1.5, 1.55, 2.6), (s * 1.5, 1.2, 1.3, 2.2), (s * 2.12, .78, 1.0, 1.8)], ['pink', 'paint', 'black'], .06, trail='glow')
        box('tip', (.09, .3, 1.5), (s * 2.16, .76, 1.4), M['black'], .02); box('tip_glow', (.05, .1, .5), (s * 2.19, .76, 1.95), M['gp'], .005); num(M, '44', s * .48, .5, .1, s, .24)
    hexa('fin', [(-.05, .8, 1.2), (.05, .8, 1.2), (.05, .8, 2.5), (-.05, .8, 2.5), (-.03, 1.62, 1.95), (.03, 1.62, 1.95), (.03, 1.62, 2.8), (-.03, 1.62, 2.8)], M['black'], .012); box('fin_glow', (.03, .5, .04), (0, 1.2, 2.72), M['gp'], .004); finalize()

def skarm():
    """en smal kropp som hänger i vajrar under en välvd vinge"""
    M = cor(); r = [(-3.2, .06, .05, .2), (-2.2, .32, .15, .24), (-.8, .5, .26, .3), (1.0, .5, .28, .32), (2.4, .38, .22, .32)]
    panels(r, [-3.2, -2.1, -1.0, .2, 1.3, 2.4], M['paint'], M['dark'], alt=((1,), M['pink'])); canopy(M, 0, .5, -.95, .95)
    for s in (-1, 1): cyl('eng', .27, .8, (s * .34, .3, 2.35), M['black'], 8, bevel=.02); jet(M, s * .34, .3, 2.88, .22, 8); num(M, '44', s * .53, .3, .1, s, .24)
    N = 10; W = lambda t: (2.15 * math.sin(t * 1.25), .62 + 1.12 * math.cos(t * 1.25), .1 + .75 * abs(t) ** 1.6, 1.95 + .25 * abs(t))
    strip(M, [W(-1 + 2 * i / N) for i in range(N + 1)], ['paint', 'paint', 'pink', 'black', 'paint', 'paint', 'black', 'pink', 'paint', 'paint'], .09, gap=.018, edge='gp', trail='glow')
    for i in range(N + 1):
        t = -1 + 2 * i / N; x, y, z0, z1 = W(t)
        if i % 2 == 0 and abs(t) > .1:
            s = 1 if x > 0 else -1
            for z, zb in ((z0 + .15, -.2), (z1 - .15, 1.5)): cyl_between(M, (x, y - .04, z), (s * .34, .55, zb))
    for s in (-1, 1): box('tip', (.06, .4, 1.5), (s * 2.06, .92, 1.5), M['black'], .02); box('tip_g', (.03, .06, 1.1), (s * 2.1, .92, 1.5), M['glow'], .004)
    finalize()
def cyl_between(M, a, b): hose('wire', [a, tuple((Vector(a) + Vector(b)) / 2), b], .016, M['gp'])

# ------------------------------------------------ HELIX
def spine(M, w=.34, y=.75):
    r = [(-3.7, .05, .04, y - .12), (-2.6, w * .8, .15, y - .05), (-1.2, w * 1.15, .27, y), (.8, w, .26, y), (2.6, w * .85, .24, y)]
    panels(r, [-3.7, -2.5, -1.3, .0, 1.3, 2.6], M['paint'], M['dark'], alt=((1,), M['pink'])); canopy(M, 0, y + .17, -1.45, .85)
    cyl('eng', w * 1.1, .6, (0, y, 2.65), M['black'], 12, bevel=.02); jet(M, 0, y, 3.08, w * .95, 12)
def spiral():
    """två lysande band som slingrar sig runt skeppet, med pinnar emellan"""
    M = hel(); y = .85; spine(M, .3, y); T = 1.5; N = 44
    def P(t, k, r=None): a = math.tau * T * t + k * math.pi + .5; rr = (.62 + .55 * math.sin(math.pi * min(1, t * 1.15) * .62)) if r is None else r; return Vector((rr * 1.35 * math.cos(a), y + rr * .82 * math.sin(a), -1.0 + 3.7 * t))
    for k in (0, 1):
        for i in range(N):
            a, b = P(i / N, k), P((i + .94) / N, k); a0, b0 = [Vector((0, y, p.z)) for p in (a, b)]; ua, ub = (a - a0).normalized() * .05, (b - b0).normalized() * .05; w = Vector((0, 0, .17))
            hexa('strand', [tuple(a - ua - w), tuple(b - ub - w), tuple(b - ub + w), tuple(a - ua + w), tuple(a + ua - w), tuple(b + ub - w), tuple(b + ub + w), tuple(a + ua + w)], M['pink' if k else 'paint'], .008)
        hose('strand_glow', [tuple(P(i / 40, k) + Vector((0, 0, .2))) for i in range(41)], .035, M['glow' if k else 'gp'])
    for i in range(9):
        t = (i + .5) / 9
        for k in (0, 1): p = P(t, k); c = Vector((0, y, p.z)); hose('rung', [tuple(c + (p - c) * .25), tuple(c + (p - c) * .6), tuple(c + (p - c) * .95)], .03, M['chrome'])
    finalize()

def turbin():
    """tre böjda blad som vrider sig bakåt som en propeller"""
    M = hel(); y = .8; spine(M, .4, y)
    for k in range(3):
        a0 = math.radians(90 + 120 * k); prev = None
        for i in range(8):
            t0, t1 = i / 8, (i + .93) / 8
            def S(t): a = a0 - t * .85; R = .38 + 1.0 * t; u = Vector((math.cos(a) * 1.45, math.sin(a) * .92, 0)) * R; z = .1 + 1.7 * t; ch = 1.15 * (1 - .5 * t); v = Vector((math.sin(a), -math.cos(a), 0)) * ch * .42; c = Vector((0, y, z)) + u; return c - v * .6, c + v + Vector((0, 0, ch))
            (a, b), (c, d) = S(t0), S(t1); n = (b - a).cross(c - a).normalized() * .035
            hexa('blade', [tuple(p - n) for p in (a, c, d, b)] + [tuple(p + n) for p in (a, c, d, b)], M['pink' if i in (5, 6) else 'black' if i == 7 else 'paint'], .008)
            hose('blade_glow', [tuple(b + Vector((0, 0, .03))), tuple((b + d) / 2 + Vector((0, 0, .03))), tuple(d + Vector((0, 0, .03)))], .035, M['glow'])
    cyl('hub', .52, .5, (0, y, .5), M['black'], 12, bevel=.03); cyl('hub_g', .535, .06, (0, y, .5), M['gp'], 12, bevel=0); finalize()

def trappa():
    """stavar som vrider sig ett halvt varv längs skeppet, som en spiraltrappa"""
    M = hel(); y = .85; spine(M, .3, y); N = 13
    for i in range(N):
        t = i / (N - 1); a = math.radians(-8 + 196 * t); z = -.9 + 3.3 * t; L_ = 1.0 + .5 * math.sin(math.pi * min(1, .25 + t * .75)); m = 'pink' if i % 4 == 2 else 'black' if i % 4 == 0 else 'paint'
        for s in (-1, 1):
            u = Vector((math.cos(a) * 1.4 * s, math.sin(a) * .8 * s, 0)); n = Vector((-math.sin(a) * s, math.cos(a) * s, 0)) * .05; p0 = Vector((0, y, z)) + u * .22; p1 = Vector((0, y, z + .25)) + u * L_; w0, w1 = Vector((0, 0, .11)), Vector((0, 0, .075))
            q = [p0 - w0, p1 - w1, p1 + w1, p0 + w0]; hexa('step', [tuple(p - n) for p in q] + [tuple(p + n) for p in q], M[m], .01)
            e = p1 + u * .035; hexa('step_tip', [tuple(p1 + u * .01 - w1 * 1.5 - n * 1.3), tuple(e - w1 - n), tuple(e + w1 - n), tuple(p1 + u * .01 + w1 * 1.5 - n * 1.3), tuple(p1 + u * .01 - w1 * 1.5 + n * 1.3), tuple(e - w1 + n), tuple(e + w1 + n), tuple(p1 + u * .01 + w1 * 1.5 + n * 1.3)], M['glow' if i % 2 else 'gp'], 0)
    finalize()
if __name__ == '__main__': K.main(globals())
