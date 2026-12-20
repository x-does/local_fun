"""Run from repo root: blender -b -t 2 --factory-startup --python-exit-code 1 -P assets/workshop.py"""
import bpy
import json
import sys
from math import pi, sin, cos
from pathlib import Path

root = Path(__file__).resolve().parent
export_only = '--export-only' in sys.argv
if not export_only:
    bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
paint, ink, rubber, ivory, gold, glass, red = ('paint', '221933', '100e20', 'fff1cd', 'ffb439', '5bfaff', 'ff384b')
assets = {}


def begin(name, offset):
    global group, origin
    origin = offset
    group = bpy.data.collections.new(name)
    group['origin_x'] = offset
    scene.collection.children.link(group)


def part(color, size, pos, bevel=0, axis='', angle=0):
    # Game coordinates: +Y up, +Z forward. Model in Blender's Z-up space.
    x, y, z = pos
    w, h, d = size
    loc = (origin+x, -z, y)
    if axis == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.5, location=loc)
    elif axis:
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=.5, depth=1, location=loc)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object
    scene.collection.objects.unlink(ob)
    group.objects.link(ob)
    ob.dimensions = {'x': (h,d,w), 'z': (w,h,d)}.get(axis, (w,d,h))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.rotation_euler = (pi/2 if axis == 'z' else angle, pi/2 if axis == 'x' else 0, 0)
    if bevel:
        mod = ob.modifiers.new('Chamfer', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
    mat = bpy.data.materials.get(color) or bpy.data.materials.new(color)
    rgb = bytes.fromhex('40f7df' if color == paint else color)
    mat.diffuse_color = [*(pow(c/255, 2.2) for c in rgb), 1]
    ob.data.materials.append(mat)
    ob.name = group.name + ' · ' + color


def pack():
    graph = bpy.context.evaluated_depsgraph_get()
    data = assets[group.name.split('.')[0]] = {}
    for obj in group.objects:
        ob = obj.evaluated_get(graph)
        mesh = ob.data
        material = obj.active_material.name.split('.')[0]
        vertices, faces = data.setdefault(material, [[], []])
        base = len(vertices)//3
        for v in mesh.vertices:
            x, y, z = ob.matrix_world @ v.co
            vertices.extend(round(n*1000) for n in (x-origin, z, -y))
        mesh.calc_loop_triangles()
        for tri in mesh.loop_triangles:
            faces.extend(base+i for i in tri.vertices)


def export():
    (root/'workshop.json').write_text(json.dumps(assets, separators=(',', ':')))


if export_only:
    for name in ('kart','tank','beacon','palm'):
        # Appending the workshop to a session can add .001 name suffixes.
        group = next(c for c in scene.collection.children if c.name.split('.')[0] == name)
        origin = group['origin_x']
        pack()
    export()
    sys.exit(0)

scene.name = 'Tideway Workshop'
begin('kart', 0)
part(ink, (1.86,.34,3.28), (0,.35,0), .13)
part(paint, (1.79,.58,3.13), (0,.63,0), .21)
part(ink, (1.48,.42,1.66), (0,.93,-.12), .17)
part(ivory, (1.09,1.12,1.1), (0,1.59,0), axis='sphere')
part(paint, (1.12,.28,1.12), (0,1.57,0), .045, 'y')
part('16254a', (1.04,.42,.53), (0,1.62,.35), axis='sphere')
part(glass, (.71,.07,.17), (0,1.71,.51), axis='sphere')
part(paint, (.22,1.14,1.14), (0,1.59,0), axis='sphere')
for s in (-1,1):
    part(ink, (.16,.35,.35), (s*.52,1.56,0), .03, 'x')
    part(gold, (.07,.24,.24), (s*.59,1.56,0), axis='x')
    part(paint, (.26,.34,.66), (s*.45,1.09,.29), axis='sphere', angle=-.23)
part(ivory, (.24,.09,1.13), (0,.87,1.06), .035, angle=.13)
part(ink, (2.09,.17,.56), (0,.23,1.44), .07)
part(ink, (1.71,.42,.26), (0,.56,-1.47), .09)
part(glass, (.59,.09,.07), (0,.58,-1.61), .025)
part(paint, (2.31,.16,.59), (0,1.16,-1.23), .06, angle=-.14)
part(ivory, (2.18,.06,.09), (0,1.23,-1.49), .025)
for s in (-1,1):
    part(paint, (.43,.52,1.47), (.8*s,.72,0), .13)
    part(ivory, (.47,.1,1.14), (.8*s,.76,0), .04)
    part(ink, (.11,.46,.17), (.56*s,.95,-1.23), .04)
    part(ink, (.12,.34,.68), (1.1*s,1.17,-1.2), .055)
    part(red, (.44,.14,.12), (.57*s,.71,-1.59), .04)
    part(ivory, (.46,.16,.24), (.52*s,.65,1.5), .06)
    part('63516d', (.35,.35,.33), (.51*s,.39,-1.59), .04, 'z')
    part(gold, (.23,.23,.05), (.51*s,.39,-1.75), axis='z')
    for z in (-.99,.99):
        part(rubber, (.55,.9,.9), (1.02*s,.45,z), .07, 'x')
        part(gold, (.06,.55,.55), (1.29*s,.45,z), .02, 'x')
        part(ink, (.08,.36,.36), (1.31*s,.45,z), axis='x')
        part(ivory, (.09,.16,.16), (1.33*s,.45,z), axis='x')
pack()

begin('tank', 4)
part(paint, (1.91,.73,2.77), (0,.64,0), .19)
part(ink, (1.48,.32,1.48), (0,1,0), .06, 'y')
part(paint, (1.59,.61,1.51), (0,1.39,0), .18)
part(ink, (.88,.16,.88), (0,1.72,-.12), .04, 'y')
part(gold, (.59,.08,.59), (0,1.81,-.12), axis='y')
part(ivory, (.34,.34,2), (0,1.4,1.45), axis='z')
part(ink, (.51,.51,.55), (0,1.4,2.32), .06, 'z')
part(glass, (.54,.54,.12), (0,1.4,2.39), axis='z')
for s in (-1,1):
    part(rubber, (.57,.88,2.96), (s,.45,0), .18)
    for i in range(-4,5):
        part('504560', (.62,.15,.19), (s,.86,i*.31), .03)
    for z in (-.88,0,.88):
        part(gold, (.08,.58,.58), (1.28*s,.44,z), axis='x')
    part(paint, (.61,.17,2.1), (s,.99,0), .06)
    part(ivory, (.41,.06,.22), (s,1.08,.72))
pack()

begin('beacon', 16)
for i in range(7):
    w = 5.6-i*.39
    part('ef5545' if i%2 else ivory, (w,3.34,w), (0,1.65+3.3*i,0), .1, 'y')
    for s in (-1,1):
        part(ink, (.61,1,.22), (0,1.7+3.3*i,s*w/2), .1)
for y,w,h,c in [(0,13,3,ink),(1,8,2,'644059'),(23,5.6,.6,ink),(24.5,3.1,2.5,'ffea7d'),(26,4.7,.6,red),(26.6,3,.8,'ae3350'),(28,.29,3,ink)]:
    part(c, (w,h,w), (0,y,0), .09, 'y')
for i in range(8):
    a = i*pi/4
    part(ink, (.16,2.8,.16), (1.63*sin(a),24.5,1.63*cos(a)))
pack()

begin('palm', -9)
for i in range(8):
    w = .79-.045*i
    part('44203e' if i%2 else '341a39', (w,1.42,w), (.018*i*i,.66+i*1.3,0), .08, 'y')
for i in range(9):
    a = i*2*pi/9
    for j in range(3):
        r = 1.53*j+.74
        part(['162347','25335b','214761'][i%3], (1.28-.29*j,.32,2.03),
             (.9+r*sin(a),10.2+.65*(i%2)-.47*j*j,r*cos(a)), .15, angle=(j-0.5)*.49)
        bpy.context.object.rotation_euler.z = a
for i in (-1,0,1):
    part(gold, (.48,.69,.48), (.9+i*.42,9.55,0), .14, 'y')
pack()

scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_cavity = True
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'workshop.blend'), compress=True)
export()
