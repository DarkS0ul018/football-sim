"""Headless Blender render. Run after ball.cjs from the repository root."""
import bpy, json, math
from mathutils import Vector
from pathlib import Path
out=Path('android/work/art47').resolve()
data=json.loads((out/'geometry.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=48
scene.cycles.max_bounces=2
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'
scene.render.threads=4
scene.render.resolution_x=scene.render.resolution_y=144
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.world=bpy.data.worlds.new('Studio')
scene.world.color=(.42,.51,.7)
def paint(name,rgb,rough=.44):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*rgb,1)
    bs.inputs['Roughness'].default_value=rough
    return m
materials=[paint('Ceramic',(.86,.95,1)),paint('Ink',(.006,.026,.067),.31),
           paint('Aqua',(.003,.56,.81)),paint('Seam',(.008,.015,.045))]
verts,faces,colours=[],[],[]
def put(v):
    verts.append(v)
    return len(verts)-1
for panel in data['panels']:
    path=list(map(Vector,panel['points']))
    center=sum(path,Vector()).normalized()
    segment=[a.lerp(b,k/6).normalized() for a,b in zip(path,path[1:]+path[:1]) for k in range(6)]
    prev=[put(center)]*len(segment)
    for t,r in [(.22,1),(.48,1),(.72,1),(.82,1),(.9,1),(.96,.999),(.985,.993),(.998,.978)]:
        ids=[put(center.lerp(v,t).normalized()*r) for v in segment]
        for j in range(len(ids)):
            f=tuple(dict.fromkeys([prev[j-1],ids[j-1],ids[j],prev[j]]))
            faces.append(f)
            colours.append(2 if panel['shade']==1 and t==.9 else panel['shade'] if t<.998 else 3)
        prev=ids
mesh=bpy.data.meshes.new('Match ball')
mesh.from_pydata(verts,[],faces)
mesh.update()
ball=bpy.data.objects.new('Sim Pro',mesh)
scene.collection.objects.link(ball)
for m in materials:mesh.materials.append(m)
for poly,k in zip(mesh.polygons,colours):
    poly.material_index=k
    poly.use_smooth=True
ball.rotation_mode='QUATERNION'
def aim(obj,pos):
    obj.location=pos
    obj.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=bpy.context.object
aim(cam,(0,-5,1.35))
cam.data.type='ORTHO'
cam.data.ortho_scale=2.08
scene.camera=cam
for pos,w,c in [((-3,-3,5),640,(1,.98,.92)),((3,1,1),440,(.31,.84,1)),((2,-5,.5),140,(.66,.77,1))]:
    bpy.ops.object.light_add(type='AREA')
    lamp=bpy.context.object
    lamp.data.energy=w
    lamp.data.size=3
    lamp.data.color=c
    aim(lamp,pos)
for i,q in enumerate(data['frames']):
    ball.rotation_quaternion=q
    scene.render.filepath=str(out/f'ball{i}.png')
    bpy.ops.render.render(write_still=True)
