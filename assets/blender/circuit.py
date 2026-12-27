"""Original metric components for the six circuits. Blender Z up, nose -Y.

Run with Blender 5.2.2. Save the open scene for an editable parts library.
Names are local assembly anchors, not world coordinates. Runtime parts share
the cage; the master keeps the multi-segment finishing bevel editable.
"""
from math import cos, sin, tau
from pathlib import Path
from json import dumps
import bpy
import bmesh
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}
finishes = {}
materials = {}
for name, rgb, rough, metal in [
    ('enamel', 'e4e6df', .31, 0), ('alloy', 'a2aab0', .34, .86),
    ('steel', '52616b', .48, .72), ('glass', '395568', .13, 0),
    ('rubber', '28272a', .82, 0), ('stone', 'a0998b', .86, 0),
    ('cedar', '966243', .66, 0), ('lens', 'ffc26b', .19, 0),
    ('ceramic', 'eaddc1', .49, 0), ('leather', '292e34', .58, 0)]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    color = [int(rgb[i:i+2],16)/255 for i in (0,2,4)]
    bsdf.inputs['Base Color'].default_value = (*[c**2.2 for c in color], 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    mat.diffuse_color = bsdf.inputs['Base Color'].default_value
    materials[name] = mat
    finishes[name] = [rough,metal]


def build(name, finish, rings, bevel=0, caps=True):
    n = len(rings[0])
    verts = [(x,-z,y) for row in rings for x,y,z in row]
    faces = [(j+i, j+(i+1)%n, j+n+(i+1)%n, j+n+i)
             for j in range(0,len(verts)-n,n) for i in range(n)]
    if caps:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    assert not mesh.validate(), name
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(materials[finish])
    if bevel:
        mod = obj.modifiers.new('Edge radius in metres', 'BEVEL')
        mod.width, mod.segments, mod.angle_limit = bevel, 3, .65
    # Keep one segment for a readable break in the game silhouette. Only
    # bevel edges explicitly budgeted for the runtime mesh.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if caps:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    if bevel >= .012:
        edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle() > .65]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.verts.index_update()
    points = [[round(c*1000) for c in (v.co.x, v.co.z, -v.co.y)] for v in bm.verts]
    triangles = []
    for f in bm.faces:
        ids = [v.index for v in f.verts]
        a,b,c = [Vector(points[i]) for i in ids]
        assert (b-a).cross(c-a).length > .1, name
        triangles.extend(ids)
    bm.free()
    library[name] = [finish, [c for p in points for c in p], triangles]
    # Display the library on a grid; exports always use local pivots.
    i = len(library)-1
    obj.location = (i%6*15, i//6*16, 0)


def section(y,w,d,r=0,z=0):
    a,b=w/2,d/2
    if not r:
        return [(-a,y,z+b),(a,y,z+b),(a,y,z-b),(-a,y,z-b)]
    return [(x,y,z+v) for x,v in [(-a+r,b),(a-r,b),(a,b-r),(a,-b+r),
                                  (a-r,-b),(-a+r,-b),(-a,-b+r),(-a,b-r)]]


def lathe(name,finish,profile,n=12):
    build(name,finish,[[(r*cos(i*tau/n),y,-r*sin(i*tau/n)) for i in range(n)]
                       for y,r in profile])


def casting(name,finish,w,h,d,r):
    build(name,finish,[section(y,w,d) for y in (-h/2,h/2)],r)


# Cut, folded and cast parts. Local origin is the centre of each casting.
casting('bearing','steel',1.22,.58,1.66,.038)
casting('anchor','alloy',.49,.32,.45,.025)
casting('stop','stone',.23,.16,1.74,.026)
casting('kerb','stone',.23,.21,2.95,.018)
casting('bench','cedar',.42,.09,1.86,.014)
casting('housing','steel',1.18,.21,.46,.042)
casting('fascia','steel',1.35,.67,.31,.05)
casting('cell','lens',.26,.34,.15,.037)
casting('gateFoot','steel',.69,.55,1.29,.046)
casting('clamp','steel',.33,.46,.62,.021)
casting('vent','steel',1.86,.85,1.26,.041)
casting('sill','cedar',.28,.2,1.88,.014)
casting('battery','steel',.88,.68,.94,.055)
casting('caliper','enamel',.035,.162,.083,.013)
casting('headrest','leather',.29,.225,.13,.048)
casting('visor','glass',.56,.19,.085,.023)
casting('dockBox','enamel',1.12,.98,.85,.042)
casting('craneCab','enamel',2.45,2.21,3.15,.095)
casting('snowCap','ceramic',.96,.29,1.08,.054)
lathe('cleat','alloy',[(0,.073),(.026,.073),(.038,.041),(.105,.041),(.121,.108),(.15,.108)],6)
lathe('bollard','steel',[(0,.15),(.07,.15),(.11,.105),(.76,.105),(.8,.124),(.85,.093)],8)
lathe('fender','rubber',[(-.36,.055),(-.28,.126),(.26,.126),(.34,.055)],8)
lathe('lantern','lens',[(-.22,.17),(-.15,.24),(.08,.24),(.19,.178),(.235,.08)],10)
lathe('cupola','enamel',[(0,1.01),(.17,1.01),(.48,.89),(.75,.68),(.94,.38),(1,.09)],12)
lathe('hub','alloy',[(-1.35,.51),(-1.1,1.12),(-.68,1.39),(.68,1.39),(1.1,1.12),(1.35,.51)],16)
lathe('beaconRoof','enamel',[(0,2.37),(.17,2.37),(.46,1.73),(1.49,.37),(1.64,.18)],16)
lathe('valve','steel',[(0,.38),(.12,.38),(.18,.24),(.72,.24),(.8,.41),(.94,.41)],8)
lathe('insulator','ceramic',[(-.76,.18),(-.5,.44),(-.29,.19),(0,.44),(.29,.19),(.5,.44),(.76,.18)],10)
lathe('feed','alloy',[(-.81,.38),(-.69,.89),(-.55,.93),(.26,.43),(.79,.43)],12)
lathe('pickup','glass',[(-.63,.045),(-.13,.53),(.13,.53),(.63,.045)],6)
lathe('pile','stone',[(-1.2,.82),(-1,.85),(.6,.75),(.8,.94),(1,.94)],8)

# Curved observation cabins, nacelle, radar housing and marine deckhouse.
build('cab','enamel',[section(y,w,d,.315) for y,w,d in
                       [(-1.41,1.83,1.63),(-.93,2.48,2.04),(.8,2.63,2.1),(1.17,2.11,1.93)]])
build('cabGlass','glass',[section(y,w,d,.32) for y,w,d in
                          [(-.48,2.56,2.12),(.72,2.69,2.16)]])
build('nacelle','enamel',[section(y,w,d,.5,z) for y,w,d,z in
                           [(-1.4,2.25,4.76,-.22),(-.91,3,6,0),(.91,3,6,0),(1.4,2.42,5.64,0)]])
build('radar','enamel',[section(y,w,d,.17) for y,w,d in
                        [(-.43,7.81,.52),(-.29,8,.74),(.34,8,.74),(.48,7.9,.61)]])
build('deckhouse','glass',[section(y,w,d,.31,z) for y,w,d,z in
                            [(.86,2.47,4.81,0),(1.34,2.18,3.81,-.24)]])
build('coachRoof','enamel',[section(y,w,d,.32,z) for y,w,d,z in
                            [(1.33,2.31,4.03,-.24),(1.49,2.29,3.99,-.24),(1.55,1.69,3.54,-.22)]])
for name,stern in [('sloop',1.05),('cutter',.58)]:
    half=[(-4.85,stern),(-3.9,1.31),(-2,1.57),(-.5,1.65),(1.4,1.39),(3.3,.74),(4.85,.024)]
    outline=half+[(z,-x) for z,x in reversed(half)]
    build(name,'enamel',[[(x*w,y+.009*z*z,z*d) for z,x in outline]
                         for y,w,d in [(-.65,.43,.78),(-.05,.82,.95),(.64,.99,1),(.89,1,1)]])

# Airfoil twist and chord taper are baked into the blade, pivot at the shaft.
foil=[(-.36,0),(-.21,.088),(.08,.094),(.64,.006),(.06,-.052),(-.23,-.047)]
build('blade','enamel',[[(x*chord*cos(a)-z*sin(a)+sweep,y,x*chord*sin(a)+z*cos(a))
                         for x,z in foil] for y,chord,a,sweep in
                        [(0,.94,.67,0),(2.6,1.86,.43,0),(6,1.62,.21,.13),
                         (14,.94,.11,.075),(19.99,.32,.03,-.058)]])
build('seat','leather',[section(y,w,d,.05,z) for y,w,d,z in
                        [(.49,.49,.5,0),(.72,.52,.5,0),(.83,.51,.17,-.22),(1.11,.42,.14,-.27)]])
build('splitter','rubber',[section(y,w,d,.08) for y,w,d in
                           [(-.045,1.62,.22),(.025,1.81,.27),(.055,1.77,.25)]])

target = Path(__file__).resolve().parents[1]/'components.ts'
target.write_text('// Blender millimetres. Generated by assets/blender/circuit.py.\n'
                  'export const finishes = '+dumps(finishes)+';\n'
                  'type Part = [keyof typeof finishes, number[], number[]];\nexport const components = {\n'+
                  ''.join('  '+name+': '+dumps(data,separators=(',',':'))+',\n'
                          for name,data in library.items())+'} satisfies Record<string, Part>;\n')
print(len(library),'components,',sum(len(row[2])//3 for row in library.values()),'triangles')
