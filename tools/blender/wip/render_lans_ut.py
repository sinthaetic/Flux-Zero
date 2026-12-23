import sys,bpy,build_lans2 as L
bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
V={'hero':((10.5,12.5,4.2),(.1,-.1,.35),74),'rear':((0,-16.5,4.4),(0,-.6,.32),84),'left':((-11,-9,5.5),(-.2,-.4,.35),78)}
bpy.context.scene.render.threads_mode='FIXED'; bpy.context.scene.render.threads=1
L.studio('u',16,(800,450),{sys.argv[2]:V[sys.argv[2]]})
