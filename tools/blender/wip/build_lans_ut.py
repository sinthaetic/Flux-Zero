"""LANS, form Utriggare: osymmetrisk. Bygger på skissen i variants.py och lägger till detaljer."""
import math
import variants as V
import build_lans2 as L
from build_lans2 import *
X, O = .62, -1.82
def build():
    V.finalize_real = V.finalize; V.finalize = lambda: None
    V.utriggare(); V.finalize = V.finalize_real
    M = {m.name: m for m in bpy.data.materials}
    paint, pink, gun, dark, chrome, rubber, glow, gp, haz, decal = (M[k] for k in ('paint', 'pink', 'gunmetal', 'dark', 'trim', 'rubber', 'glow', 'glow_pink', 'hazard', 'decal'))
    # kåpa framför kabinen med ventiler, brygga på nosen
    hexa('cowl', [(X - .42, .58, -2.3), (X + .42, .58, -2.3), (X + .46, .66, -1.3), (X - .46, .66, -1.3), (X - .2, .66, -2.15), (X + .2, .66, -2.15), (X + .26, .82, -1.4), (X - .26, .82, -1.4)], gun, .015)
    for k in range(4): box('vent', (.34, .03, .05), (X, .735 + k * .022, -2.0 + k * .14), dark, .005)
    plane('hazard_nose', .42, .3, (X, .425, -2.72), haz, (math.radians(6), 0, 0))
    cyl('sensor', .05, .06, (X, .33, -3.38), gp, 12)
    # panelbultar på ryggen
    for s in (-1, 1):
        for z in (.35, 1.1, 1.65): bolt((X + s * .42, .76, z), chrome)
        box('side_glow', (.03, .04, 1.7), (X + s * .73, .36, .95), gp, .005)
    # motorn: kylflänsar mellan bladen, bränslerör längs sidan, insugsring fram
    for z in (2.475, 3.025):
        for r in (0, .06): cyl('eng_rib', .675, .025, (X, .42, z - .03 + r), chrome, 16, bevel=0)
    cyl('eng_ring', .72, .14, (X, .42, 1.93), gun, 16, bevel=.02)
    for a in (20, 160, 200, 340):
        c, s_ = math.cos(math.radians(a)), math.sin(math.radians(a))
        cyl('eng_pipe', .035, 1.5, (X + .77 * c, .42 + .77 * s_, 2.75), chrome, 8, bevel=0)
        for z in (2.1, 3.4): box('eng_clip', (.1, .1, .06), (X + .77 * c, .42 + .77 * s_, z), gun, .01)
    box('eng_spine', (.24, .16, 1.55), (X, 1.17, 2.72), gun, .025)
    for k in range(6): box('fin_cool', (.3, .06, .035), (X, 1.27, 2.35 + k * .1), chrome, .006)
    box('spine_light', (.16, .05, .03), (X, 1.18, 3.51), gp, .004)
    # tank under motorsidans vinge
    cyl('tank', .14, 1.1, (X + .92, .06, 1.1), paint, 16)
    for z in (.8, 1.4): cyl('tank_band', .148, .06, (X + .92, .06, z), gun, 16)
    cyl('tank_cap', .11, .05, (X + .92, .06, .53), chrome, 16)
    # nålen: klämmor där armarna sitter, elektroder i spetsen, länga med ljus
    for z in (-.65, 2.05):
        box('clamp', (.5, .44, .36), (O, .19, z), gun, .03); box('clamp_light', (.2, .03, .06), (O, .42, z), glow, .005)
        for bx in (-.17, .17): bolt((O + bx, .415, z + .11), chrome)
    for k in range(5): box('needle_vent', (.03, .12, .06), (O - .215, .22, .15 + k * .16), dark, .006)
    for z in (-2.6, -2.35, -2.1): cyl('needle_ring', .165, .04, (O, .17, z), chrome, 12, bevel=.006)
    box('needle_glow', (.03, .03, 1.6), (O + .2, .2, .75), glow, .005)
    text('09', (O - .235, .22, 1.45), (math.radians(90), 0, math.radians(-90)), .2, decal)
    text('FZ-U', (X + .755, .5, .3), (math.radians(90), 0, math.radians(90)), .13, decal)
    # fenans plåt och fäste
    hexa('fin_plate', [(O - .14, .6, 2.45), (O - .09, .6, 2.45), (O - .09, .6, 3.25), (O - .14, .6, 3.25), (O - .235, 1.1, 2.8), (O - .185, 1.1, 2.8), (O - .185, 1.1, 3.5), (O - .235, 1.1, 3.5)], pink, .008)
    box('fin_foot', (.2, .14, 1.5), (O, .36, 2.75), gun, .02)
    # hydraulkolvar under armarna och en tvärstång som låser dem mot varandra
    for z in (-.7, 2.0):
        for k in (0, .16):
            hose('piston', [(X - .55, .2, z + k), (-.3, .3, z + k + .03), (O + .3, .2, z + k + .06)], .035, chrome)
    box('arm_spar', (.09, .07, 2.3), (-.72, .6, .7), gun, .015); box('spar_glow', (.03, .02, 1.7), (-.72, .645, .7), gp, .004)
    # antenner på motorsidan
    box('antenna_base', (.14, .08, .18), (X + .38, .8, 1.35), gun, .015); cyl('antenna', .02, .75, (X + .38, 1.2, 1.35), dark, 8, axis='y', bevel=0)
    cyl('antenna_tip', .032, .05, (X + .38, 1.59, 1.35), gp, 8, axis='y', bevel=0)
    V.finalize()
