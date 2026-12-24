import sys,bpy,build_lans2 as L
bpy.ops.wm.open_mainfile(filepath=sys.argv[1]+'.blend')
V={'hero':((10.5,12.5,4.2),(.1,-.1,.5),74),'rear':((0,-16.5,4.4),(0,-.6,.5),84)}
bpy.context.scene.render.threads_mode='FIXED'; bpy.context.scene.render.threads=1
L.studio('d_'+sys.argv[1],8,(640,360),{sys.argv[2]:V[sys.argv[2]]})
