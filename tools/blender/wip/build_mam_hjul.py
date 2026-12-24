"""MAMMOTH, form Svänghjul: skissen i shapes_km.py plus detaljer. Hjulen snurrar i spelet:
allt inom |x|-1.78 < 0.37 och radien 1.22 från (y .85, z 1.1) räknas som hjul, så inget fast får ligga där."""
import math, bpy
import shapes_km as K
from shapes_km import *
def build():
    real = K.finalize; K.finalize = lambda: None; K.hjul(); K.finalize = real
    m = {k: bpy.data.materials[n] for k, n in dict(paint='p2', orange='acc', black='black', gun='gunmetal', chrome='trim', dark='dark', rubber='rubber', glow='glow2', gp='gp2', white='white', decal='decal2').items()}
    # nos: bred stötfångare med galler och krokar
    box('bumper', (1.75, .22, .28), (0, .3, -3.42), m['black'], .035); box('bumper_band', (.7, .12, .3), (0, .3, -3.44), m['orange'], .015)
    for k in range(9): box('grille', (.05, .16, .05), (-.4 + k * .1, .54, -3.22), m['dark'], .006)
    hexa('hood', [(-.52, .62, -2.75), (.52, .62, -2.75), (.6, .84, -1.95), (-.6, .84, -1.95), (-.42, .7, -2.7), (.42, .7, -2.7), (.5, .92, -2.0), (-.5, .92, -2.0)], m['orange'], .015)
    # tak: skyddsbågar över kabinen, lampor
    for z in (-1.35, -.35):
        hose('cage', [(-.5, .84, z), (-.42, 1.2, z + .06), (0, 1.32, z + .1), (.42, 1.2, z + .06), (.5, .84, z)], .035, m['gun'])
    for x in (-.27, -.09, .09, .27): box('roof_lamp', (.13, .1, .08), (x, 1.37, -1.3), m['gun'], .01); box('roof_light', (.1, .07, .02), (x, 1.37, -1.35), m['white'], .003)
    # motorn: ram, kylflänsar, avgasrör upp
    box('eng_cap', (2.0, .1, .7), (0, .99, 3.1), m['paint'], .02); box('eng_band', (.5, .12, .72), (0, 1.0, 3.1), m['orange'], .012)
    for k in range(7): box('eng_fin', (.05, .12, .5), (-.8 + k * .08, 1.08, 3.08), m['gun'], .006); box('eng_fin', (.05, .12, .5), (.8 - k * .08, 1.08, 3.08), m['gun'], .006)
    box('rear_step', (1.9, .06, .3), (0, .1, 3.35), m['black'], .012); box('rear_glow', (1.5, .03, .03), (0, .06, 3.5), m['gp'], .004)
    for s in (-1, 1):
        cyl('stack', .1, .6, (s * .62, 1.25, 2.45), m['chrome'], 12, axis='y', bevel=.01); cyl('stack_ring', .125, .1, (s * .62, 1.5, 2.45), m['gun'], 12, axis='y', bevel=.008); cyl('stack_in', .075, .02, (s * .62, 1.555, 2.45), m['dark'], 12, axis='y', bevel=0)
        # sidoplåtar, bultar, steg
        box('side_plate', (.06, .4, 1.3), (s * 1.03, .55, -.75), m['black'], .015); num({'decal': m['decal']}, '99', s * 1.065, .56, -.75, s, .32)
        for z in (-1.3, -.2):
            for y in (.42, .68): ob = cyl('bolt', .025, .03, (s * 1.065, y, z), m['chrome'], 6, axis='x', bevel=0)
        box('side_glow', (.03, .05, 1.2), (s * 1.05, .3, -.75), m['glow'], .005)
        box('step', (.3, .05, .8), (s * .98, .27, .1), m['gun'], .012)
        # hjulupphängning: bromsok framför och bakom, stötdämpare
        for z in (.35, 1.85):
            hose('damper', [(s * .95, .62, z), (s * 1.3, .5 if z < 1 else .55, z + (.15 if z < 1 else -.15))], .06, m['chrome']); 
        box('hub_carrier', (.12, .6, .9), (s * 1.33, .82, 1.1), m['black'], .02)
        for k in (-.33, .33): cyl('bolt', .04, .16, (s * 1.32, .82, 1.1 + k), m['chrome'], 8, axis='x', bevel=0)
        # skärmens kant och ljus, framåtriktad lampa
        box('fender_lip', (.66, .12, .06), (s * 1.78, 2.13, .6), m['orange'], .01); box('fender_light', (.4, .05, .03), (s * 1.78, 2.15, 1.82), m['gp'], .004)
        box('fender_fin', (.05, .16, .9), (s * 1.78, 2.27, 1.25), m['gun'], .01)
        hose('hose2', [(s * .85, .95, .3), (s * 1.02, 1.3, .6), (s * 1.05, 1.52, .9)], .035, m['orange'])
        # hjulet: vikter på ekrarna och bultar på fälgen, allt upprepat jämnt så det kan snurra
        x = s * 1.78
        for i in range(6):
            a = math.tau * i / 6; q = lambda r, da=0: (cy_ + r * math.sin(a + da), cz_ + r * math.cos(a + da)); cy_, cz_ = .85, 1.1
            y, z = q(.6); ob = box('weight', (.1, .2, .26), (0, 0, 0), m['orange'] if i % 3 == 0 else m['chrome'], .015); ob.location = G(x + s * .22, y, z); ob.rotation_euler = (-a, 0, 0)
        for i in range(12):
            a = math.tau * (i + .5) / 12; cyl('rim_bolt', .035, .04, (x + s * .275, .85 + 1.04 * math.sin(a), 1.1 + 1.04 * math.cos(a)), m['chrome'], 6, axis='x', bevel=0)
    real()
