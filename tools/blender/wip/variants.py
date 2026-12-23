"""Formförslag till en Lans-variant. Bara lokal rendering. Samma yttermått som Lans (x ±2.2, z -3.9..4)."""
import sys, math, bpy
import build_lans2 as L
from build_lans2 import *
def mats():
    M = {}
    M['paint'] = worn_paint('paint', (0.58, 0.59, 0.6)); M['pink'] = worn_paint('pink', (0.85, 0.06, 0.32), (0.3, 0.3, 0.32), 0.35, 0.4)
    M['gun'] = worn_paint('gunmetal', (0.07, 0.075, 0.085), (0.45, 0.45, 0.47), 0.45, 0.3)
    M['dark'] = simple('dark', (0.02, 0.021, 0.025), 0.6, 0.5); M['chrome'] = simple('trim', (0.7, 0.72, 0.75), 1.0, 0.22)
    M['rubber'] = simple('rubber', (0.012, 0.012, 0.014), 0.0, 0.65)
    M['glass'] = simple('glass', (0.05, 0.12, 0.2), 0.0, 0.04, transmission=0.9)
    M['glow'] = simple('glow', (0.1, 0.9, 1.0), 0.0, 0.4, (0.1, 0.85, 1.0), 9)
    M['gp'] = simple('glow_pink', (1.0, 0.1, 0.5), 0.0, 0.4, (1.0, 0.1, 0.45), 10)
    M['hazard'] = stripes('hazard', (0.85, 0.06, 0.32), (0.03, 0.03, 0.035)); M['decal'] = simple('decal', (0.03, 0.03, 0.035), 0.0, 0.5)
    return M
def start():
    bpy.ops.wm.read_factory_settings(use_empty=True); L.BOLT = None
    L.CUTTERS = bpy.data.collections.new('COL_Booleans'); bpy.context.scene.collection.children.link(L.CUTTERS); L.CUTTERS.hide_render = True
    return mats()
def panels(rings, seams, mat, core, cx=0.0, gap=0.02, alt=None):
    def at(z):
        for a, b in zip(rings, rings[1:]):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0]); return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))
        return rings[-1]
    for i, (z0, z1) in enumerate(zip(seams, seams[1:])):
        a = z0 + (gap if i else 0); b = z1 - (gap if i < len(seams) - 2 else 0)
        loft('hull_panel', [at(a)] + [r for r in rings if a < r[0] < b] + [at(b)], alt[1] if alt and i in alt[0] else mat, cx=cx, bevel=0.012)
    loft('hull_core', [(z, hw * .95, hh * .93, cy) for z, hw, hh, cy in rings], core, cx=cx, bevel=0)
def canopy(M, x, y, z, k=1.0):
    loft('canopy', [(z + a * k, b * k, c * k, y + d * k) for a, b, c, d in [(-.95, .05, .03, 0), (-.5, .22, .1, .01), (.2, .28, .15, .03), (.8, .24, .11, .01), (1.1, .05, .03, -.01)]], M['glass'], cx=x, bevel=.01)
    loft('canopy_frame', [(z + a * k, b * k, c * k, y + d * k) for a, b, c, d in [(-1.0, .08, .04, -.03), (-.6, .26, .08, -.02), (.2, .32, .1, -.01), (.85, .28, .08, -.02), (1.2, .08, .04, -.03)]], M['gun'], cx=x, bevel=.01)
def exhaust(M, x, y, z, w, h, core=True):
    """rektangulärt munstycke med ram, lameller och glöd"""
    t = .09
    for fw, fh, dx, dy in ((w + t, t, 0, h / 2), (w + t, t, 0, -h / 2), (t, h + t, w / 2, 0), (t, h + t, -w / 2, 0)):
        box('nozzle_frame', (fw, fh, .22), (x + dx, y + dy, z), M['chrome'], .015)
    box('exhaust', (w - t, h - t, .02), (x, y, z - .06), M['glow'], .004)
    n = max(2, int(w / .22))
    for k in range(1, n): box('turbine', (.025, h - t, .06), (x - w / 2 + k * w / n, y, z - .01), M['gun'], .004)
    if core: box('exhaust_core', (w * .4, h * .22, .02), (x, y, z - .045), M['gp'], .003)
def bolts(M, pts):
    for p in pts: bolt(p, M['chrome'])
def nose(M, x, y, z, w):
    box('splitter', (w * 1.6, .05, .45), (x, y - .13, z + .15), M['gun'], .01); box('nose_bar', (w, .06, .06), (x, y, z - .03), M['glow'], .01)
def finalize():
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH': d = ob.dimensions; ob['gx'] = max(d.x, .01); ob['gy'] = max(d.y, .01)

def ogla():
    M = start()
    rings = [(-3.9, .26, .1, .3), (-3.4, .33, .15, .32), (-2.0, .42, .22, .38), (-.4, .5, .28, .45), (1.2, .5, .3, .5), (2.8, .4, .26, .52), (3.7, .28, .2, .52)]
    panels(rings, [-3.9, -2.9, -1.8, -.6, .8, 2.1, 3.7], M['paint'], M['dark'], alt=((2,), M['pink']))
    canopy(M, 0, .78, .1); nose(M, 0, .3, -3.9, .42)
    hexa('bridge', [(-.26, .42, -3.0), (.26, .42, -3.0), (.34, .5, -1.9), (-.34, .5, -1.9), (-.12, .52, -2.9), (.12, .52, -2.9), (.17, .63, -2.0), (-.17, .63, -2.0)], M['gun'], .012)
    # ringen: tolv kantiga plåtar, tjock framkant, tunn bakkant, lutad bakåt upptill
    N, rx, ry, cy = 12, 2.05, 1.0, .55
    def P(a, k, z): 
        x, y = rx * k * math.cos(a), cy + ry * (1 + (k - 1) * 1.5) * math.sin(a); return (x, y, z + .38 * (y - cy))
    for i in range(N):
        a0 = math.pi * 2 * (i + .5) / N + .018; a1 = math.pi * 2 * (i + 1.5) / N - .018
        m = M['pink'] if i in (2, ) else M['paint']
        for (z0, z1, o0, o1, i0, i1, mat, nm) in ((1.0, 1.28, 1.02, 1.05, .97, .94, M['gun'], 'ring_lip'), (1.31, 2.35, 1.05, 1.035, .94, .955, m, 'ring_plate'), (2.38, 3.3, 1.035, 1.0, .955, .975, M['paint'], 'ring_plate2')):
            hexa(nm, [P(a0, i0, z0), P(a1, i0, z0), P(a1, i1, z1), P(a0, i1, z1), P(a0, o0, z0), P(a1, o0, z0), P(a1, o1, z1), P(a0, o1, z1)], mat, .012)
        hexa('ring_core', [P(a0 - .03, .96, 1.1), P(a1 + .03, .96, 1.1), P(a1 + .03, .978, 3.25), P(a0 - .03, .978, 3.25), P(a0 - .03, 1.0, 1.1), P(a1 + .03, 1.0, 1.1), P(a1 + .03, .99, 3.25), P(a0 - .03, .99, 3.25)], M['dark'], 0)
        # glödande bakkant: tecknet man ser bakifrån
        hexa('ring_glow', [P(a0, .955, 3.31), P(a1, .955, 3.31), P(a1, .955, 3.38), P(a0, .955, 3.38), P(a0, 1.0, 3.31), P(a1, 1.0, 3.31), P(a1, 1.0, 3.38), P(a0, 1.0, 3.38)], M['glow'], .004)
        am = (a0 + a1) / 2
        bolts(M, [P(am, 1.055, 1.5)] if math.sin(am) > .3 else [])
    # tre armar in till skrovet: två sidor med motorer, en köl
    for s in (-1, 1):
        hexa('arm', [(s * .3, .42, 1.3), (s * 1.95, .47, 1.5), (s * 1.95, .47, 2.7), (s * .3, .42, 2.9), (s * .3, .58, 1.3), (s * 1.95, .56, 1.5), (s * 1.95, .54, 2.7), (s * .3, .58, 2.9)], M['gun'], .02)
        x = s * 1.05
        box('eng_core', (.6, .5, 2.0), (x, .52, 2.5), M['gun'], .03); box('eng_front', (.52, .42, .5), (x, .52, 1.35), M['paint'], .05)
        for k in range(4): box('eng_slat', (.4, .03, .05), (x, .4 + k * .08, 1.09), M['dark'], .006)
        for k, z in enumerate((1.95, 2.55, 3.1)): 
            box('eng_plate', (.64, .1, .5), (x, .8, z), M['pink'] if k == 1 else M['paint'], .02); box('eng_side', (.05, .34, .5), (x + s * .32, .54, z), M['paint'], .012)
            bolts(M, [(x + a, .855, z + b) for a in (-.25, .25) for b in (-.18, .18)])
        exhaust(M, x, .52, 3.62, .56, .42)
        hose('hose', [(s * .4, .6, .5), (s * .62, .95, 1.0), (s * .8, .85, 1.5), (s * .95, .8, 1.8)], .035, M['rubber'])
        hose('hose', [(s * .36, .66, .8), (s * .5, 1.02, 1.3), (s * .72, .9, 1.8), (s * .85, .82, 2.2)], .028, M['pink'])
        hexa('canard', [(s * .35, .34, -2.6), (s * 1.0, .3, -2.0), (s * 1.0, .3, -1.6), (s * .35, .34, -1.7), (s * .35, .4, -2.6), (s * 1.0, .32, -2.0), (s * 1.0, .32, -1.6), (s * .35, .41, -1.7)], M['paint'], .008)
        box('canard_tip', (.04, .05, .45), (s * 1.02, .31, -1.8), M['gp'], .005)
        text('09', (x + s * .355, .54, 2.0), (math.radians(90), 0, math.radians(90 if s > 0 else -90)), .24, M['decal'])
    hexa('keel', [(-.08, -.38, 1.2), (.08, -.38, 1.2), (.08, -.38, 2.6), (-.08, -.38, 2.6), (-.12, .3, 1.0), (.12, .3, 1.0), (.12, .3, 2.9), (-.12, .3, 2.9)], M['gun'], .02)
    exhaust(M, 0, .52, 3.78, .34, .22, False); finalize()

def klyka():
    M = start()
    # undre bladet: brett och platt
    lo = [(-3.9, .42, .08, .02), (-3.2, .55, .13, .04), (-1.2, .82, .19, .06), (1.0, 1.05, .22, .08), (3.0, 1.15, .23, .1), (3.7, 1.05, .2, .1)]
    panels(lo, [-3.9, -2.8, -1.5, -.1, 1.3, 2.5, 3.7], M['paint'], M['dark'], alt=((1,), M['pink']))
    # övre bladet: smalare, börjar längre bak, lutar fram mot det undre som en gaffel
    up = [(-2.9, .16, .06, .78), (-2.2, .26, .12, .85), (-.6, .42, .2, 1.0), (1.0, .55, .22, 1.12), (2.6, .7, .2, 1.18), (3.9, .62, .15, 1.2)]
    panels(up, [-2.9, -1.9, -.7, .6, 1.9, 2.9, 3.9], M['paint'], M['dark'], alt=((3,), M['pink']))
    nose(M, 0, .02, -3.9, .7); box('nose_bar2', (.24, .05, .05), (0, .78, -2.93), M['gp'], .01)
    canopy(M, 0, 1.26, -.1, .95)
    # stolpar som håller isär bladen
    for s in (-1, 1):
        hexa('pylon', [(s * .5, .22, 1.3), (s * .62, .22, 1.3), (s * .72, .22, 3.2), (s * .58, .22, 3.2), (s * .3, 1.02, 1.9), (s * .42, 1.02, 1.9), (s * .52, 1.02, 3.5), (s * .38, 1.02, 3.5)], M['gun'], .02)
        hexa('pylon_plate', [(s * .61, .35, 1.7), (s * .66, .35, 1.7), (s * .7, .35, 3.0), (s * .65, .35, 3.0), (s * .47, .85, 2.0), (s * .52, .85, 2.0), (s * .56, .85, 3.2), (s * .51, .85, 3.2)], M['pink'], .01)
        # nedre vingar, korta och raka
        hexa('wing', [(s * .8, .02, .2), (s * 2.1, .0, 2.0), (s * 2.1, .0, 3.2), (s * .95, .02, 3.3), (s * .8, .16, .2), (s * 2.1, .06, 2.0), (s * 2.1, .06, 3.2), (s * .95, .2, 3.3)], M['paint'], .012)
        hexa('wing_edge', [(s * .8, .01, .05), (s * 2.13, -.01, 1.9), (s * 2.13, -.01, 2.03), (s * .8, .01, .25), (s * .8, .13, .05), (s * 2.13, .06, 1.9), (s * 2.13, .06, 2.03), (s * .8, .15, .25)], M['gun'], .008)
        box('wing_tip', (.06, .1, 1.35), (s * 2.12, .04, 2.6), M['glow'], .01)
        plane('hazard_wing', .3, .6, (s * 1.65, .125, 2.6), M['hazard'], (0, math.radians(4) * s, 0))
        # övre vingar som viker sig nedåt i spetsen
        hexa('top_wing', [(s * .5, 1.1, 1.9), (s * 1.55, 1.14, 2.9), (s * 1.55, 1.14, 3.8), (s * .55, 1.12, 3.8), (s * .5, 1.24, 1.9), (s * 1.55, 1.19, 2.9), (s * 1.55, 1.19, 3.8), (s * .55, 1.27, 3.8)], M['paint'], .012)
        hexa('top_drop', [(s * 1.55, 1.18, 2.9), (s * 1.62, 1.18, 2.9), (s * 1.62, 1.18, 3.85), (s * 1.55, 1.18, 3.85), (s * 1.78, .72, 3.3), (s * 1.83, .72, 3.3), (s * 1.83, .72, 3.9), (s * 1.78, .72, 3.9)], M['pink'], .01)
        # fältspolar i gapet
        for k in range(5): 
            box('coil', (.1, .07, .1), (s * .28, .27, -1.7 + k * .55), M['chrome'], .012); box('coil_glow', (.06, .03, .06), (s * .28, .32, -1.7 + k * .55), M['gp'], .004)
        hose('hose', [(s * .4, .26, .4), (s * .5, .5, .9), (s * .44, .8, 1.3), (s * .36, .95, 1.7)], .035, M['rubber'])
        hose('hose', [(s * .5, .26, .6), (s * .62, .5, 1.1), (s * .55, .78, 1.5), (s * .45, .95, 2.0)], .028, M['pink'])
        bolts(M, [(s * .7, .27, z) for z in (.3, 1.0, 2.8, 3.3)] + [(s * .35, 1.33, z) for z in (1.4, 2.3, 3.2)])
        text('09', (s * 1.3, .175, 1.75), (0, 0, 0), .3, M['decal'])
    for k in range(5): box('vent', (.5, .03, .05), (0, 1.36, 2.1 + k * .12), M['dark'], .006)
    box('eng_low', (1.95, .3, .5), (0, .1, 3.65), M['gun'], .03); exhaust(M, -.5, .1, 3.95, .86, .22); exhaust(M, .5, .1, 3.95, .86, .22)
    box('eng_up', (1.15, .3, .4), (0, 1.2, 3.85), M['gun'], .03); exhaust(M, 0, 1.2, 4.12, 1.0, .24)
    box('keel', (.07, .03, 4), (0, -.12, .4), M['glow'], .005); finalize()

def utriggare():
    M = start(); X = .62
    main = [(-3.4, .3, .1, .22), (-2.9, .42, .18, .24), (-1.4, .62, .3, .3), (.6, .74, .38, .36), (2.4, .72, .4, .38), (3.2, .6, .34, .38)]
    panels(main, [-3.4, -2.4, -1.2, .1, 1.4, 2.4, 3.2], M['paint'], M['dark'], cx=X, alt=((4,), M['pink']))
    nose(M, X, .22, -3.4, .48); canopy(M, X - .12, .74, -.5, 1.05)
    # en enda stor motor
    cyl('eng_barrel', .66, 1.5, (X, .42, 2.75), M['gun'], 16, bevel=.03)
    for k, z in enumerate((2.2, 2.75, 3.3)):
        for i in range(8):
            a = math.pi / 8 + i * math.pi / 4; r = .68
            ob = box('eng_petal', (.46, .07, .46), (0, 0, 0), M['pink'] if (k == 0 and i in (1, 2)) else M['paint'], .015)
            ob.location = G(X + r * math.cos(a), .42 + r * math.sin(a), z); ob.rotation_euler = (0, math.pi / 2 - a, 0)
    cyl('nozzle', .6, .35, (X, .42, 3.65), M['chrome'], 16, bevel=.02); cyl('nozzle_in', .5, .02, (X, .42, 3.835), M['dark'], 16, bevel=0)
    for r, m, z in ((.46, 'glow', 3.845), (.34, 'dark', 3.855), (.28, 'glow', 3.865), (.12, 'gp', 3.875)): cyl('exhaust', r, .012, (X, .42, z), M[m], 16, bevel=0)
    for i in range(8):
        a = i * math.pi / 4; ob = box('vane', (.36, .03, .05), (0, 0, 0), M['gun'], .004); ob.location = G(X + .3 * math.cos(a), .42 + .3 * math.sin(a), 3.89); ob.rotation_euler = (0, -a, 0)
    # utriggaren: lång nål till vänster som sticker längre fram än skeppet
    O = -1.82
    need = [(-3.9, .04, .04, .16), (-3.0, .12, .1, .17), (-1.0, .19, .16, .18), (1.6, .22, .18, .2), (3.2, .18, .15, .2), (3.7, .13, .11, .2)]
    panels(need, [-3.9, -2.2, -.9, .5, 1.9, 3.7], M['paint'], M['dark'], cx=O, alt=((0,), M['pink']))
    exhaust(M, O, .2, 3.8, .24, .2, False)
    # böjda armar mellan kropparna
    for z, w in ((-.9, .34), (1.7, .5)):
        pts = [(X - .5, .42), (-.15, .62), (-.75, .66), (-1.3, .5), (O + .08, .26)]
        for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
            hexa('arm', [(xa, ya - .06, z), (xb, yb - .06, z + .1), (xb, yb - .06, z + .1 + w), (xa, ya - .06, z + w), (xa, ya + .06, z + .03), (xb, yb + .06, z + .13), (xb, yb + .06, z + .07 + w), (xa, ya + .06, z - .03 + w)], M['gun'], .015)
        box('arm_glow', (.5, .02, .05), (-.45, .725, z + w * .5 + .05), M['gp'], .004)
        hose('hose', [(X - .5, .5, z + w), (-.15, .74, z + w + .06), (-.8, .78, z + w + .1), (O + .05, .36, z + w + .1)], .032, M['rubber'])
    # en fena, på nålen
    hexa('fin', [(O - .04, .3, 1.9), (O + .04, .3, 1.9), (O + .04, .3, 3.5), (O - .04, .3, 3.5), (O - .28, 1.5, 3.0), (O - .22, 1.5, 3.0), (O - .22, 1.5, 3.8), (O - .28, 1.5, 3.8)], M['paint'], .012)
    hexa('fin_tip', [(O - .3, 1.49, 2.98), (O - .2, 1.49, 2.98), (O - .2, 1.49, 3.82), (O - .3, 1.49, 3.82), (O - .3, 1.55, 2.98), (O - .2, 1.55, 2.98), (O - .2, 1.55, 3.86), (O - .3, 1.55, 3.86)], M['glow'], .005)
    # kort vinge på motorsidan som motvikt
    hexa('wing', [(X + .6, .2, .2), (2.15, .14, 1.7), (2.15, .14, 2.7), (X + .6, .2, 2.4), (X + .6, .34, .2), (2.15, .18, 1.7), (2.15, .18, 2.7), (X + .6, .38, 2.4)], M['paint'], .012)
    box('wing_tip', (.06, .08, 1.05), (2.16, .16, 2.2), M['glow'], .01); plane('hazard_wing', .3, .5, (1.75, .262, 2.1), M['hazard'], (0, math.radians(6), 0))
    box('intake', (.5, .3, .8), (X + .55, .5, -.1), M['gun'], .04); box('intake_in', (.4, .2, .02), (X + .55, .5, -.51), M['dark'], .004)
    for k in range(6): box('vent', (.5, .04, .05), (X, .775, .95 + k * .12), M['dark'], .006)
    text('09', (X, .765, 2.05 - .3), (0, 0, math.radians(180)), .3, M['decal'])
    box('keel', (.07, .03, 3.6), (X, .0, .4), M['glow'], .005); box('keel2', (.04, .03, 3.6), (O, .03, .4), M['gp'], .005); finalize()

VIEWS = {'hero': ((10.5, 12.5, 4.2), (.1, -.1, .35), 74), 'rear': ((0.0, -16.5, 4.4), (0, -.6, .32), 84)}
if __name__ == '__main__':
    n = sys.argv[1]; smp = int(sys.argv[2]); W = int(sys.argv[3])
    if n == 'lans': L.build()
    else: {'ogla': ogla, 'klyka': klyka, 'utriggare': utriggare}[n]()
    bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = 1 if len(sys.argv) < 5 else int(sys.argv[4])
    if len(sys.argv) > 5: VIEWS = {sys.argv[5]: VIEWS[sys.argv[5]]}
    L.studio('r_' + n, smp, (W, W * 9 // 16), VIEWS)
