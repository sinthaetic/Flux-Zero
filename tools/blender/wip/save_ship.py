import sys, bpy
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
mod, out = sys.argv[1], sys.argv[2]
m = __import__(mod); m.build()
from mathutils import Vector
pts = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render for c in o.bound_box]
print('BOUNDS', [round(min(p[i] for p in pts), 2) for i in range(3)], [round(max(p[i] for p in pts), 2) for i in range(3)])
bpy.ops.wm.save_as_mainfile(filepath=out)
