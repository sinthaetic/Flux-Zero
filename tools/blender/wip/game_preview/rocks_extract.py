import bpy, bmesh, math, mathutils, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/tmp/claude-0/s/802361819598/scratchpad/mob/suncoast.glb')
out=[]
for ob in list(bpy.data.objects):
    if ob.type!='MESH' or not ob.data.name.startswith('stack'): continue
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.mesh.separate(type='LOOSE')
parts=[o for o in bpy.data.objects if o.type=='MESH' and o.data.materials and o.data.materials[0].name.startswith('fz_rock')]
info=[]
for o in parts:
    bb=[o.matrix_world@mathutils.Vector(c) for c in o.bound_box]
    xs=[v.x for v in bb]; ys=[v.y for v in bb]; zs=[v.z for v in bb]
    info.append((o, max(xs)-min(xs), max(ys)-min(ys), max(zs)-min(zs), len(o.data.vertices), o.data.materials[0].name))
info.sort(key=lambda t:-t[4])
for t in info[:40]: print(t[0].name, ' %.1f %.1f %.1f'%t[1:4], t[4], t[5])
print('parts', len(info))

# gruppera bitar till hela klippor (överlappande xy-lådor)
boxes=[]
for o,_,_,_,_,_ in info:
    bb=[o.matrix_world@mathutils.Vector(c) for c in o.bound_box]
    boxes.append([o,min(v.x for v in bb)-1.5,max(v.x for v in bb)+1.5,min(v.y for v in bb)-1.5,max(v.y for v in bb)+1.5,min(v.z for v in bb),max(v.z for v in bb)])
par=list(range(len(boxes)))
def f(i):
    while par[i]!=i: par[i]=par[par[i]]; i=par[i]
    return i
for i in range(len(boxes)):
    a=boxes[i]
    for j in range(i+1,len(boxes)):
        b=boxes[j]
        if a[1]<b[2] and b[1]<a[2] and a[3]<b[4] and b[3]<a[4]: par[f(i)]=f(j)
cl={}
for i in range(len(boxes)): cl.setdefault(f(i),[]).append(i)
groups=[]
for k,ids in cl.items():
    x0=min(boxes[i][1] for i in ids); x1=max(boxes[i][2] for i in ids); y0=min(boxes[i][3] for i in ids); y1=max(boxes[i][4] for i in ids)
    z0=min(boxes[i][5] for i in ids); z1=max(boxes[i][6] for i in ids)
    nv=sum(len(boxes[i][0].data.vertices) for i in ids)
    mats=set(boxes[i][0].data.materials[0].name for i in ids)
    groups.append((nv,ids,x1-x0,y1-y0,z1-z0,mats,z0))
groups.sort(key=lambda g:-g[0])
for g in groups[:20]: print('grp verts',g[0],'n',len(g[1]),'size %.0f %.0f %.0f'%(g[2],g[3],g[4]),g[5],'z0 %.1f'%g[6])
print('groups',len(groups))

names=['headland','stack_a','stack_b','stack_c']
keep=[]
for gi,g in enumerate(groups[:4]):
    objs=[boxes[i][0] for i in g[1]]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    if len(objs)>1: bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active
    o.name=o.data.name=names[gi]
    bb=[o.matrix_world@mathutils.Vector(c) for c in o.bound_box]
    cx=(min(v.x for v in bb)+max(v.x for v in bb))/2; cy=(min(v.y for v in bb)+max(v.y for v in bb))/2; z0=min(v.z for v in bb)
    bpy.context.scene.cursor.location=(cx,cy,z0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.location=(0,0,0)
    keep.append(o)
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o, do_unlink=True)
for o in keep:
    print(o.name, len(o.data.vertices), len(o.data.polygons), [m.name for m in o.data.materials])
bpy.ops.export_scene.gltf(filepath='/tmp/claude-0/s/802361819598/scratchpad/mob/rocks.glb', export_format='GLB', export_yup=True, export_apply=True)
