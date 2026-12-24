"""Andra omgången: skal2 (Bastion, plattare Skal) och kluster (Shard, Splitter + Geod)."""
from shapes_bs import *
import shapes_km as K
def skal2():
    """låg pansarkupol som smalnar av bakåt, två motorer och en ljusspringa"""
    M = bas(); r = [(-3.2, .36, .11, .24), (-2.6, .56, .2, .27), (-1.4, .85, .26, .28), (.5, 1.05, .24, .22), (2.7, .8, .22, .24)]
    panels(r, [-3.2, -2.3, -1.3, .4, 1.6, 2.7], M['paint'], M['dark'], alt=((0,), M['pink'])); canopy(M, 0, .5, -2.05, .62); box('jaw', (1.0, .08, .4), (0, .12, -3.1), M['black'], .02)
    C = Vector((0, .22, .6)); R = Vector((2.1, .82, 2.5))
    def P(la, lo, k):
        x, y, z = math.cos(la) * math.cos(lo), math.sin(la), math.cos(la) * math.sin(lo); z2 = R.z * z; return (R.x * k * x * (1 - .16 * max(0, z)), C.y + R.y * k * y, C.z + z2 * k)
    for bi, (l0, l1, N) in enumerate(((3, 25, 14), (28, 50, 12), (53, 76, 8))):
        a, b = math.radians(l0), math.radians(l1)
        for i in range(N):
            g = .016 / math.cos(a); o0 = math.tau * (i + .5) / N + g; o1 = math.tau * (i + 1.5) / N - g
            hexa('shell', [P(a, o0, .955), P(a, o1, .955), P(b, o1, .955), P(b, o0, .955), P(a, o0, 1.0 + .015 * bi), P(a, o1, 1.0 + .015 * bi), P(b, o1, 1.0 + .015 * bi), P(b, o0, 1.0 + .015 * bi)], M['pink' if (bi == 1 and i in (2, 8)) else 'black' if bi == 0 and i % 7 == 3 else 'paint'], .016)
            hexa('shell_core', [P(a - .05, o0 - .05, .9), P(a - .05, o1 + .05, .9), P(b + .05, o1 + .05, .9), P(b + .05, o0 - .05, .9), P(a - .05, o0 - .05, .95), P(a - .05, o1 + .05, .95), P(b + .05, o1 + .05, .95), P(b + .05, o0 - .05, .95)], M['glow' if bi == 1 else 'dark'], 0)
    cyl('cap', .36, .1, (0, 1.05, .6), M['black'], 8, axis='y', bevel=.02); cyl('cap_glow', .18, .12, (0, 1.06, .6), M['glow'], 8, axis='y', bevel=0)
    for s in (-1, 1):
        cyl('eng', .33, .7, (s * .74, .26, 2.75), M['black'], 8, bevel=.02); jet(M, s * .74, .26, 3.3, .27, 8)
        # slanka klaffar som sticker ut under skalet, ger bredd utan tjocklek
        hexa('flap', [(s * 1.3, .1, .9), (s * 2.12, .02, 2.0), (s * 2.12, .02, 2.9), (s * 1.2, .1, 2.6), (s * 1.3, .2, .9), (s * 2.12, .07, 2.0), (s * 2.12, .07, 2.9), (s * 1.2, .22, 2.6)], M['paint'], .012); box('flap_tip', (.04, .06, .85), (s * 2.13, .045, 2.45), M['glow'], .005)
        box('lamp', (.18, .06, .05), (s * .22, .27, -3.23), M['white'], .008); box('skid_glow', (.05, .03, 2.6), (s * 1.1, -.0, .4), M['glow'], .004); num(M, '88', s * .93, .26, -1.0, s, .26)
    exhaust(M, 0, .24, 2.85, .8, .16, False); finalize()

def kluster():
    """skärvor som svävar runt en kärna av kristaller"""
    M = sha(); random.seed(7); C = Vector((0, .72, 1.3)); zz = Vector((0, 0, 1))
    crystal('nose_shard', (0, .72, .55), (0, .4, -4.2), .62, M['paint'], 6, .25, .58); crystal('nose_top', (0, .98, .2), (0, .58, -3.0), .3, M['pink'], 6, .3, .45); canopy(M, 0, 1.1, -.6, .7)
    # kärnan: kristaller i alla riktningar, mest bakåt
    for ring, n, ln, tilt, rr in ((0, 6, 1.0, .5, .17), (1, 8, .85, 1.15, .14)):
        for i in range(n):
            a = math.tau * (i + .5 * ring) / n; u = Vector((math.cos(a), math.sin(a) * .85, 0)); d = (u * math.sin(tilt) + zz * math.cos(tilt)).normalized(); k = random.uniform(.85, 1.12)
            crystal('cr', tuple(C + u * .12), tuple(C + u * .14 + d * ln * k), rr, M['cr' if (i + ring) % 3 else 'crp'], 6, .45, 1, .004)
    cyl('core_ring', .5, .14, (0, .72, .98), M['gun'], 6, bevel=.02); jet(M, 0, .72, 2.45, .27, 6); cyl('eng', .3, 1.2, (0, .72, 1.7), M['gun'], 6, bevel=.02)
    # skärvorna: två stora uppåt, två mindre nedåt, alla fria från kärnan
    for i, (deg, r0, ln, wd, m, m2) in enumerate(((4, .74, 2.3, .62, 'paint', 'pink'), (176, .74, 2.3, .62, 'paint', 'black'), (52, .72, 1.5, .4, 'black', 'paint'), (128, .72, 1.5, .4, 'pink', 'paint'))):
        a = math.radians(deg); u = Vector((math.cos(a), math.sin(a), 0)); w = Vector((-u.y, u.x, 0)); p0 = C + u * r0 - zz * .8; p1 = C + u * ln + zz * 1.7
        crystal('shard', tuple(p0), tuple(p1), wd, M[m], 6, .38, .34)
        crystal('shard2', tuple(p0 + w * .16 + zz * .5), tuple(p0 + w * .1 + (p1 - p0) * .8), wd * .45, M[m2], 6, .4, .42)
        crystal('shard_edge', tuple(p0 + (p1 - p0) * .3 + zz * .62), tuple(p0 + (p1 - p0) * .93 + zz * .3), .08, M['cr' if i % 2 else 'crp'], 5, .4)
        crystal('chip', tuple(p1 + u * .03 + zz * .1), tuple(p1 + u * .1 + zz * .5), .09, M['cr' if i % 2 else 'crp'], 5, .4)
        if i < 2: hose('arc', [tuple(C + u * .42 - zz * .3), tuple(C + u * .6 + w * .06 - zz * .25), tuple(C + u * .8 - zz * .15)], .022, M['gp' if i else 'glow'])
    for s in (-1, 1): crystal('canard', (s * .35, .55, -1.5), (s * 1.15, .5, -.6), .17, M['pink' if s > 0 else 'black'], 6, .35, .3)
    finalize()
if __name__ == '__main__': K.main(globals())
