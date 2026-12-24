"""Formförslag till Bastion (skal, borg, skold) och Shard (splitter, prisma, geod). Skisser."""
from shapes_km import *
import shapes_km as K, random
from build_lans2 import finish, mesh_from
bas = lambda: base((.05, .3, .18), (.28, .28, .3), (.78, .82, .86), (.035, .045, .042), (.55, 1, .15), (.4, 1, .65), (.08, .3, .2), (.012, .02, .016), .6)
def sha():
    M = base((.09, .03, .2), (.35, .33, .4), (.9, .05, .55), (.02, .6, .75), (.1, .85, 1), (1, .25, .85), (.3, .1, .45), (.88, .86, .92), .3)
    M['cr'] = simple('crystal', (.6, .85, 1), 0, .08, (.12, .6, 1), 2.6); M['crp'] = simple('crystal_p', (1, .6, .95), 0, .08, (1, .18, .7), 2.4); return M
def crystal(name, a, b, r, mat, n=6, mid=.3, flat=1.0, bev=.008):
    """spetsig kristall från a till b, tjockast vid mid, tillplattad med flat"""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))).normalized(); w = d.cross(u)
    v = [tuple(a)]; f = []
    for t, k in ((mid * .45, .8), (mid, 1.0), (min(.86, mid + .5), .62)):
        for i in range(n): q = math.tau * (i + .5) / n; v.append(tuple(a + (b - a) * t + u * r * k * math.cos(q) + w * r * k * flat * math.sin(q)))
    v.append(tuple(b)); e = len(v) - 1
    for i in range(n):
        j = (i + 1) % n; f.append((0, 1 + j, 1 + i)); f.append((e, 1 + 2 * n + i, 1 + 2 * n + j))
        for k in range(2): f.append((1 + k * n + i, 1 + k * n + j, 1 + (k + 1) * n + j, 1 + (k + 1) * n + i))
    return finish(mesh_from(name, v, f, mat), bev, 1, 20)

# ------------------------------------------------ BASTION
def skal():
    """pansarskal som en kupol, fyra motorer tittar fram i bakkanten"""
    M = bas(); r = [(-3.0, .42, .14, .3), (-2.5, .62, .24, .32), (-1.4, .9, .3, .3), (.5, 1.15, .32, .26), (2.7, 1.1, .32, .26)]
    panels(r, [-3.0, -2.2, -1.2, .4, 1.6, 2.7], M['paint'], M['dark'], alt=((0,), M['pink'])); canopy(M, 0, .6, -2.05, .62); box('jaw', (1.1, .12, .4), (0, .16, -2.95), M['black'], .025)
    C = Vector((0, .2, .75)); R = Vector((2.05, 1.3, 2.25))
    P = lambda la, lo, k: tuple(C + Vector((R.x * k * math.cos(la) * math.cos(lo), R.y * k * math.sin(la), R.z * k * math.cos(la) * math.sin(lo))))
    bands = [(2, 27, 12), (30, 54, 10), (57, 78, 6)]
    for bi, (l0, l1, N) in enumerate(bands):
        a, b = math.radians(l0), math.radians(l1)
        for i in range(N):
            g = .02 / math.cos(a) ; o0 = math.tau * i / N + g; o1 = math.tau * (i + 1) / N - g
            hexa('shell', [P(a, o0, .95), P(a, o1, .95), P(b, o1, .95), P(b, o0, .95), P(a, o0, 1.0), P(a, o1, 1.0), P(b, o1, 1.0), P(b, o0, 1.0)], M['pink' if (bi == 1 and i % 5 == 2) or (bi == 0 and i % 6 == 4) else 'paint'], .02)
            hexa('shell_core', [P(a - .06, o0 - .05, .9), P(a - .06, o1 + .05, .9), P(b + .06, o1 + .05, .9), P(b + .06, o0 - .05, .9), P(a - .06, o0 - .05, .955), P(a - .06, o1 + .05, .955), P(b + .06, o1 + .05, .955), P(b + .06, o0 - .05, .955)], M['glow' if bi == 1 else 'dark'], 0)
            if bi < 2: bolts(M, [P((a + b) / 2, (o0 + o1) / 2, 1.005)] if math.sin((o0 + o1) / 2) < .9 and l0 > 20 else [])
    cyl('cap', .4, .16, (0, 1.49, .75), M['black'], 8, axis='y', bevel=.03); cyl('cap_glow', .2, .18, (0, 1.5, .75), M['glow'], 8, axis='y', bevel=0)
    for s in (-1, 1):
        for x, y, z, rr in ((.45, .34, 3.35, .33), (1.25, .28, 2.95, .25)): cyl('eng', rr * 1.2, .7, (s * x, y, z - .6), M['black'], 8, bevel=.02); jet(M, s * x, y, z, rr, 8)
        box('skid', (.3, .12, 3.4), (s * 1.3, -.02, .6), M['black'], .03); box('skid_glow', (.05, .03, 2.8), (s * 1.3, -.09, .6), M['glow'], .004); box('lamp', (.2, .07, .05), (s * .25, .34, -3.03), M['white'], .008)
        num(M, '88', s * 1.0, .32, -.9, s, .3)
    finalize()

def tower(M, x, z, r, h, y0=-.1):
    cyl('tower', r, h, (x, y0 + h / 2, z), M['paint'], 8, axis='y', bevel=.03); cyl('tower_foot', r * 1.16, .22, (x, y0 + .11, z), M['black'], 8, axis='y', bevel=.02); cyl('tower_glow', r * .8, .03, (x, y0 - .015, z), M['glow'], 8, axis='y', bevel=0)
    cyl('tower_band', r * 1.02, .05, (x, y0 + h * .6, z), M['glow'], 8, axis='y', bevel=0); cyl('tower_ring', r * 1.14, .2, (x, y0 + h, z), M['pink'], 8, axis='y', bevel=.02); cyl('tower_in', r * .8, .22, (x, y0 + h, z), M['dark'], 8, axis='y', bevel=0)
    for i in range(8):
        a = math.tau * (i + .5) / 8; ob = box('merlon', (r * .5, .2, r * .24), (0, 0, 0), M['paint'], .015); ob.location = G(x + r * 1.0 * math.sin(a), y0 + h + .18, z + r * 1.0 * math.cos(a)); ob.rotation_euler = (0, 0, a)
def borg():
    """en borg: fyra torn, murar emellan och en lysande port bak"""
    M = bas(); r = [(-3.1, .5, .14, .24), (-2.5, .72, .24, .28), (-1.0, .95, .34, .34), (1.0, 1.0, .4, .4), (2.4, .95, .4, .42)]
    panels(r, [-3.1, -2.2, -1.1, .2, 1.3, 2.4], M['paint'], M['dark'], alt=((1,), M['pink'])); canopy(M, 0, .76, -.7, .95); box('jaw', (1.3, .12, .45), (0, .1, -3.0), M['black'], .025)
    for s in (-1, 1):
        tower(M, s * 1.6, 2.05, .5, 1.45); tower(M, s * 1.45, -1.0, .36, .95)
        box('wall', (.24, .62, 2.3), (s * 1.55, .3, .55), M['black'], .025); box('wall_plate', (.06, .34, 1.7), (s * 1.69, .32, .5), M['paint'], .012)
        for k in range(5): box('wall_merlon', (.26, .16, .24), (s * 1.55, .68, -.35 + k * .42), M['paint'], .015)
        for z in (-.6, 1.4): box('bridge', (.7, .2, .4), (s * 1.15, .3, z), M['black'], .02)
        num(M, '88', s * 1.725, .32, .5, s, .3); box('lamp', (.24, .07, .05), (s * .28, .28, -3.13), M['white'], .008); box('post', (.2, 1.0, .5), (s * .82, .45, 2.65), M['pink'], .025)
        hose('hose', [(s * .6, .78, .8), (s * .9, 1.0, 1.2), (s * 1.2, 1.0, 1.7)], .04, M['rubber'])
    hexa('lintel', [(-.95, .9, 2.4), (.95, .9, 2.4), (.95, .9, 2.9), (-.95, .9, 2.9), (-.5, 1.2, 2.4), (.5, 1.2, 2.4), (.5, 1.2, 2.9), (-.5, 1.2, 2.9)], M['pink'], .025); box('eng', (1.5, .95, .4), (0, .45, 2.5), M['black'], .02)
    box('gate', (1.36, .82, .02), (0, .45, 2.72), M['glow'], 0)
    for k in range(5): box('bar', (.06, .82, .05), (-.5 + k * .25, .45, 2.76), M['black'], .005)
    for y in (.25, .6): box('bar', (1.36, .05, .05), (0, y, 2.77), M['black'], .005)
    box('gate_core', (.5, .3, .02), (0, .42, 2.735), M['white'], 0); finalize()

def skold():
    """en bred åttkantig sköld bak med motorn i mitten"""
    M = bas(); r = [(-3.2, .3, .12, .34), (-2.6, .5, .26, .4), (-1.0, .72, .38, .48), (1.0, .78, .42, .54), (2.0, .7, .4, .56)]
    panels(r, [-3.2, -2.2, -1.1, .0, 1.0, 2.0], M['paint'], M['dark'], alt=((1,), M['pink'])); canopy(M, 0, .82, -1.0, .95); box('jaw', (.9, .1, .4), (0, .18, -3.1), M['black'], .02); box('nose_bar', (.4, .06, .05), (0, .36, -3.23), M['white'], .008)
    cy = .66; rx, ry = 2.12, 1.05
    def P(a, k, d=0): # skölden buktar bakåt i mitten
        n = max(abs(math.cos(a)), abs(math.sin(a)), (abs(math.cos(a)) + abs(math.sin(a))) / 1.42); return (rx * k * math.cos(a) / n, cy + ry * k * math.sin(a) / n, 2.95 - .95 * k * k + d)
    N = 16
    for i in range(N):
        a0, a1 = math.tau * (i + .5) / N, math.tau * (i + 1.5) / N
        for bi, (k0, k1) in enumerate(((.3, .62), (.65, .96))):
            g = .014 / k1; q = [(a0 + g, k0), (a1 - g, k0), (a1 - g, k1), (a0 + g, k1)]
            hexa('shield', [P(a, k, -.12) for a, k in q] + [P(a, k) for a, k in q], M['pink' if (bi == 0 and i % 8 == 3) or (bi == 1 and i % 8 == 7) else 'black' if bi == 0 and i % 2 == 0 else 'paint'], .015)
            if bi and i % 2: bolts(M, [])
        q = [(a0, .2), (a1, .2), (a1, .98), (a0, .98)]; hexa('shield_core', [P(a, k, -.2) for a, k in q] + [P(a, k, -.07) for a, k in q], M['dark'], 0)
        q = [(a0, .97), (a1, .97), (a1, 1.0), (a0, 1.0)]; hexa('shield_rim', [P(a, k, -.16) for a, k in q] + [P(a, k, .03) for a, k in q], M['glow'], .003)
        if i % 4 == 1: q = [(a0 + .1, .63), (a1 - .1, .63), (a1 - .1, .645), (a0 + .1, .645)]
    cyl('boss', .52, .5, (0, cy, 2.8), M['black'], 8, bevel=.03); jet(M, 0, cy, 3.25, .4, 8)
    for s in (-1, 1):
        for y in (.3, .95): hexa('strut', [(s * .6, y - .06, .6), (s * 1.5, y - .06, 1.7), (s * 1.5, y - .06, 2.0), (s * .6, y - .06, 1.0), (s * .6, y + .06, .6), (s * 1.5, y + .06, 1.7), (s * 1.5, y + .06, 2.0), (s * .6, y + .06, 1.0)], M['black'], .012)
        hexa('wing', [(s * .6, .28, -1.5), (s * 1.5, .16, -.3), (s * 1.5, .16, .5), (s * .7, .28, .6), (s * .6, .46, -1.5), (s * 1.5, .22, -.3), (s * 1.5, .22, .5), (s * .7, .5, .6)], M['paint'], .015); box('wing_tip', (.05, .08, .8), (s * 1.52, .19, .1), M['glow'], .006)
        num(M, '88', s * .8, .52, .3, s, .3); hose('hose', [(s * .4, .9, .2), (s * .62, 1.15, .8), (s * .6, 1.1, 1.5), (s * .5, .95, 2.0)], .035, M['rubber'])
    vents(M, 0, .95, .4, .5, 6); finalize()

# ------------------------------------------------ SHARD
def splitter():
    """tre skärvor svävar fritt kring en lysande kärna"""
    M = sha(); C = Vector((0, .72, 1.5))
    crystal('nose_shard', (0, .72, .75), (0, .4, -4.2), .62, M['paint'], 6, .25, .6); crystal('nose_top', (0, .98, .3), (0, .58, -3.0), .3, M['pink'], 6, .3, .45); canopy(M, 0, 1.12, -.6, .7)
    crystal('core', (0, .72, .9), (0, .72, 2.5), .34, M['cr'], 6, .5); jet(M, 0, .72, 2.75, .3, 6); cyl('core_ring', .4, .16, (0, .72, 1.1), M['gun'], 6, bevel=.02)
    for i, (deg, ln, m) in enumerate(((33, 2.35, 'paint'), (147, 2.35, 'paint'), (270, .9, 'black'))):
        a = math.radians(deg); u = Vector((math.cos(a), math.sin(a), 0)); w = Vector((-u.y, u.x, 0)); zz = Vector((0, 0, 1))
        p0 = C + u * .55 - zz * .5; p1 = C + u * ln + zz * 1.75
        crystal('shard', tuple(p0), tuple(p1), .5 if i < 2 else .34, M[m], 6, .35, .32)
        crystal('shard2', tuple(p0 + u * .12 + zz * .75), tuple(p1 - u * .35 + zz * .25), .26 if i < 2 else .16, M['pink' if i == 0 else 'black' if i == 1 else 'pink'], 6, .35, .4)
        crystal('shard_edge', tuple(p0 + u * .5 - zz * .35), tuple(p0 + u * (ln * .62) + zz * .3), .09, M['cr' if i != 1 else 'crp'], 5, .4)
        crystal('chip', tuple(p1 + u * .05 + zz * .05), tuple(p1 + u * .2 + zz * .45), .1, M['cr' if i != 1 else 'crp'], 5, .4)
        for k in (0, .55): hose('arc', [tuple(C + u * .25 + zz * (k - .4)), tuple(C + u * .42 + w * .06 + zz * (k - .35)), tuple(C + u * .62 + zz * (k - .25))], .022, M['gp' if k else 'glow'])
    for s in (-1, 1): crystal('canard', (s * .35, .55, -1.4), (s * 1.15, .5, -.5), .17, M['pink' if s > 0 else 'black'], 6, .35, .3)
    finalize()

def prisma():
    """hela skeppet är ett trekantigt prisma, triangeln lyser bak"""
    M = sha(); ring = [(-4.2, .04, .05, .34), (-2.6, .62, .5, .16), (-.6, 1.35, 1.0, .02), (1.4, 1.85, 1.35, -.05), (3.0, 2.0, 1.45, -.05)]
    def at(z):
        for p, q in zip(ring, ring[1:]):
            if p[0] <= z <= q[0]: t = (z - p[0]) / (q[0] - p[0]); return tuple(x + (y - x) * t for x, y in zip(p, q))
        return ring[-1]
    def tri(z, k=1.0): z, w, h, y = at(z); c = y + h * .36; return [(-w * k, c + (y - c) * k, z), (w * k, c + (y - c) * k, z), (0, c + (y + h - c) * k, z)]
    seams = [-4.2, -2.6, -1.5, -.6, .5, 1.4, 2.2, 3.0]
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a, b = tri(z0 + (.02 if i else 0)), tri(z1 - .02); A, B = tri(z0, .93), tri(z1, .93)
        mesh = lambda nm, a, b, m, bv: finish(mesh_from(nm, a + b, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], m), bv, 1, 20)
        mesh('prism_core', A, B, M['dark'], 0)
        for s, m in ((1, 'pink' if i % 3 == 1 else 'paint'), (-1, 'black' if i % 3 == 2 else 'paint')):
            q0, q1 = (a[1], b[1]) if s > 0 else (a[0], b[0]); n = 2 if i > 1 else 1
            for k in range(n):
                t0, t1 = k / n + (.015 if k else .03), (k + 1) / n - (.015 if k < n - 1 else .03); plate('face', [mix(q0, a[2], t0), mix(q0, a[2], t1), mix(q1, b[2], t1), mix(q1, b[2], t0)], .07, M[m if k == 0 or i % 2 else 'paint'], .012)
    for e, m in ((2, 'cr'), (0, 'gp'), (1, 'glow')):
        pts = [tri(z)[e] for z in (-2.6, -.6, 1.4, 3.0)]
        for p, q in zip(pts, pts[1:]): hose('edge', [p, mix(p, q, .5), q], .035, M[m])
    for k, m, z in ((.97, 'gun', 3.03), (.82, 'glow', 3.06), (.66, 'dark', 3.09), (.54, 'gp', 3.12), (.4, 'dark', 3.15), (.28, 'white', 3.18)):
        t = tri(3.0, k); finish(mesh_from('tri_eng', [(x, y, z) for x, y, _ in t] + [(x, y, z - .1) for x, y, _ in t], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], M[m]), 0, 1, 20)
    for s in (-1, 1):
        crystal('fin', (s * 1.75, .1, 1.6), (s * 2.3, .0, 3.4), .22, M['pink' if s > 0 else 'black'], 6, .35, .3); crystal('canard', (s * .4, .3, -2.6), (s * 1.2, .16, -1.5), .16, M['pink' if s < 0 else 'black'], 6, .35, .3)
    canopy(M, 0, .98, -.95, .7); finalize()

def geod():
    """en öppen sten med lysande kristaller inuti"""
    M = sha(); random.seed(4); C = Vector((0, .55, .6)); R = Vector((1.75, .85, 2.3)); N = 12
    def P(la, lo, k): j = 1 + .05 * math.sin(lo * 5 + la * 7); return tuple(C + Vector((R.x * k * j * math.cos(la) * math.cos(lo), R.y * k * j * math.sin(la), R.z * k * j * math.cos(la) * math.sin(lo))))
    for bi, (l0, l1) in enumerate(((-88, -45), (-43, -8), (-6, 24))):
        a, b = math.radians(l0), math.radians(l1)
        for i in range(N):
            o0 = math.tau * i / N + .02; o1 = math.tau * (i + 1) / N - .02
            if bi == 2 and i in (2, 3): continue  # öppen bakåt
            hexa('rock', [P(a, o0, .86), P(a, o1, .86), P(b, o1, .86), P(b, o0, .86), P(a, o0, 1), P(a, o1, 1), P(b, o1, 1), P(b, o0, 1)], M['paint' if (i + bi) % 5 else 'gun'], .025)
            if bi == 2: hexa('rim', [P(b, o0, .87), P(b, o1, .87), P(b + .05, o1, .87), P(b + .05, o0, .87), P(b, o0, .97), P(b, o1, .97), P(b + .05, o1, .97), P(b + .05, o0, .97)], M['gp' if i % 2 else 'glow'], .003)
    loft('bed', [(-1.2, .7, .15, .45), (.6, 1.3, .25, .45), (2.2, .9, .15, .45)], M['dark'], bevel=.02)
    for i in range(17):
        a = random.uniform(0, math.tau); q = random.uniform(.05, 1); x = 1.05 * q * math.cos(a); z = .9 + 1.35 * q * math.sin(a); h = 1.25 * (1 - .5 * q) * random.uniform(.8, 1.1)
        crystal('cr', (x * .8, .4, z), (x * 1.45, .5 + h, z + .55 + .2 * random.random()), .15 + .1 * (1 - q), M['cr' if i % 3 else 'crp'], 6, .4, 1, .004)
    crystal('nose', (0, .5, -.9), (0, .32, -4.2), .55, M['paint'], 6, .3, .62); crystal('nose2', (0, .74, -1.1), (0, .46, -3.3), .26, M['pink'], 6, .3, .5); canopy(M, 0, .92, -1.55, .6)
    for s in (-1, 1):
        crystal('nose_side', (s * .35, .45, -1.0), (s * .75, .3, -3.0), .24, M['black' if s < 0 else 'pink'], 6, .3, .6); cyl('eng', .3, .8, (s * .75, .12, 2.5), M['gun'], 6, bevel=.02); jet(M, s * .75, .12, 3.1, .27, 6)
        crystal('wing', (s * 1.45, .4, .2), (s * 2.3, .3, 2.0), .3, M['paint'], 6, .35, .3); num(M, '13', s * 1.76, .4, .6, s, .3)
    finalize()
if __name__ == '__main__': K.main(globals())
