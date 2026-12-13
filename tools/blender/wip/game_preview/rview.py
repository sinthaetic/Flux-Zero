import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
import os
SRC=os.environ.get('SRC','rocks2')
bpy.ops.import_scene.gltf(filepath='/tmp/claude-0/s/802361819598/scratchpad/mob/'+SRC+'.glb')
xs={'headland':0,'stack_a':130,'stack_b':180,'stack_c':240}
for o in bpy.data.objects:
    if o.name in xs:
        o.location.x=xs[o.name]
        for m in o.data.materials:
            nt=m.node_tree; a=nt.nodes.new('ShaderNodeAttribute'); a.attribute_name=o.data.color_attributes[0].name
            nt.links.new(a.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
            if SRC=='rocks_ember':
                inv=nt.nodes.new('ShaderNodeMath'); inv.operation='SUBTRACT'; inv.inputs[0].default_value=1.0
                nt.links.new(a.outputs['Alpha'], inv.inputs[1])
                b=nt.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value=(1.0,0.32,0.05,1)
                mul=nt.nodes.new('ShaderNodeMath'); mul.operation='MULTIPLY'; mul.inputs[1].default_value=6.0
                nt.links.new(inv.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], b.inputs['Emission Strength'])
bpy.ops.mesh.primitive_plane_add(size=2000, location=(0,0,5))
sea=bpy.context.object; m=bpy.data.materials.new('sea'); m.use_nodes=True
b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0.03,0.12,0.2,1); b.inputs['Roughness'].default_value=0.15; sea.data.materials.append(m)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); bpy.context.collection.objects.link(cam)
cam.location=(110,-260,70); cam.rotation_euler=(math.radians(78),0,0); cam.data.lens=32
bpy.context.scene.camera=cam
s=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); bpy.context.collection.objects.link(s)
s.rotation_euler=(math.radians(65),0,math.radians(-40)); s.data.energy=(1.2 if SRC=='rocks_ember' else 4); s.data.color=(1,0.75,0.5)
w=bpy.data.worlds.new('w'); w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.35,0.4,0.55,1); w.node_tree.nodes['Background'].inputs[1].default_value=(0.15 if SRC=='rocks_ember' else 0.6)
bpy.context.scene.world=w
r=bpy.context.scene.render; r.engine='CYCLES'; bpy.context.scene.cycles.samples=24; r.resolution_x=1400; r.resolution_y=700
r.filepath='/tmp/claude-0/s/802361819598/scratchpad/'+SRC+'_view.png'; bpy.ops.render.render(write_still=True)
