"""Run after circuit.py in the same Blender invocation. Offline review only."""
import bpy
from mathutils import Vector
from pathlib import Path
import sys
import json
from bpy_extras.object_utils import world_to_camera_view

out = Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True, parents=True)
scene = bpy.context.scene
parts = list(scene.objects)
bpy.context.view_layer.update()
for i, obj in enumerate(parts):
    # Normalize for silhouette review only; never export this display layout.
    obj.scale *= 1.82 / max(obj.dimensions)
    center = sum((Vector(v) for v in obj.bound_box), Vector()) / 8
    obj.location = Vector(((i % 6-2.5)*3, (3-i//6)*3.75, 0))-center*obj.scale.x

scene.world = bpy.data.worlds.new('Neutral')
scene.world.color = (.33,.33,.33)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 4
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 2048
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = True
bpy.ops.object.camera_add(location=(0,-24,24))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 19
scene.camera.rotation_euler = (-scene.camera.location).to_track_quat('-Z','Y').to_euler()
for location, power in [((-8,-9,16),4600),((12,-5,9),2200),((0,10,8),3500)]:
    bpy.ops.object.light_add(type='AREA', location=location)
    lamp=bpy.context.object
    lamp.data.energy=power
    lamp.data.size=9
    lamp.rotation_euler=(-lamp.location).to_track_quat('-Z','Y').to_euler()

scene.render.filepath=str(out/'parts.png')
bpy.ops.render.render(write_still=True)
edges = {}
for obj in parts:
    points = [world_to_camera_view(scene, scene.camera, obj.matrix_world @ v.co) for v in obj.data.vertices]
    edges[obj.name] = [[(2048*points[i].x, 2048*(1-points[i].y)) for i in e.vertices] for e in obj.data.edges]
(out/'edges.json').write_text(json.dumps(edges))
