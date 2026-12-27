"""Rebuild the marina props: blender -b -t 3 --factory-startup -P assets/parking.py

Model directly in the game's right-handed metre coordinates (Y up, +Z nose).
Each loft is a closed shell. Blender resolves winding, split normals and
triangulation before the ambient visibility bake and corner deduplication.
"""
from math import cos, sin, pi, tau, sqrt, radians
from pathlib import Path
from struct import pack

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

rubber, trim, dark = '24252a', '333942', '161a22'
steel, alloy, zinc = '818990', 'c5cace', 'a4acb0'
red, amber, lamp = 'b6282c', 'e69236', 'e1e6dc'
glass, sky = '233340', '526878'
sides = (-1, 1)
mesh = bmesh.new()
palette = []


def loft(rows, color, bands=()):
    def face(points, shade):
        if shade not in palette:
            palette.append(shade)
        mesh.faces.new(points).material_index = palette.index(shade)

    prev = None
    for k, row in enumerate(rows):
        ring = [mesh.verts.new(p) for p in row]
        if prev is None:
            face(ring, color)
        else:
            for j in range(len(ring)):
                face([prev[j-1], prev[j], ring[j], ring[j-1]],
                     bands[k-1] if bands else color)
        prev = ring
    face(prev, color)


def rect(a, b, r=0):
    if not r:
        return [(-a,-b), (a,-b), (a,b), (-a,b)]
    return [(-a+r,-b), (a-r,-b), (a,-b+r), (a,b-r),
            (a-r,b), (-a+r,b), (-a,b-r), (-a,-b+r)]


def box(x,y,z, w,h,d, color, r=0):
    loft([[(x+i,y+j,z+k*d/2) for i,j in rect(w/2,h/2,r)] for k in sides], color)


def beam(a,b,w,h,color):
    axis = (Vector(b)-Vector(a)).normalized()
    u = axis.cross(Vector((0,1,0)))
    if u.length < .01:
        u = Vector((1,0,0))
    u.normalize()
    v = axis.cross(u)
    loft([[Vector(p)+u*i+v*j for i,j in rect(w/2,h/2)] for p in (a,b)], color)


def lathe(x,y,z, profile, color, n=16, bands=()):
    loft([[(x+a,y+r*cos(tau*i/n),z+r*sin(tau*i/n)) for i in range(n)]
          for a,r in profile], color, bands)


def wheel(s,x,z,r,n):
    # Shoulder, rounded tread, sidewall, rolled rim and recessed brake disc.
    profile = [(-.30,.86),(-.23,.99),(.20,1),(.29,.94),(.31,.72),
               (.29,.63),(.31,.59),(.30,.53),(.20,.49)]
    lathe(s*x,r,z, [(s*a*r,b*r) for a,b in profile], dark,n,
          [rubber,'202126',rubber,'2c2d30',rubber,alloy,steel,trim])
    lathe(s*x,r,z,[(s*.22*r,.22*r),(s*.34*r,.18*r)],steel,10)
    for i in range(6):
        t = i*tau/6
        beam((s*(x+.28*r),r+.15*r*cos(t),z+.15*r*sin(t)),
             (s*(x+.28*r),r+.56*r*cos(t+.13),z+.56*r*sin(t+.13)),
             .09*r,.15*r,alloy)


def vehicle(van):
    paint = 'e4e0d5' if van else '454b52'
    highlight = 'eeeae0' if van else '535b62'
    r = .34 if van else .382
    rear,front = (-1.53,1.49) if van else (-1.62,1.6)
    belt = 1.09 if van else 1.21
    roof = 2.035 if van else 1.85
    back = -2.43 if van else -.84
    top = .81 if van else .72
    cowl = 1.52 if van else 1.30
    # The lower sill follows the arch cutouts, including the flared lip.
    stations = [(-2.45,.39,.855),(-2.35,.34,.94)]
    for axle in (rear,front):
        if axle == front:
            if not van:
                stations.extend([(-.89,.36,.944), (back,.36,.944)])
            stations.append((.78,.36,.952))
        for i in range(13):
            t = pi*i/12
            stations.append((axle-(r+.065)*cos(t),r+(r+.065)*sin(t),.956))
    stations += [(2.27,.35,.934),(2.44,.41,.83)]
    rows = []
    for z,b,w in stations:
        h = (belt if van or z >= back else .905)
        if z > cowl:
            h -= (z-cowl)*(.17 if van else .107)
        bevel = min(1,(h-b)/.19)
        half = [(.64,b), (w-.042,b), (w,b+.055*bevel), (w,h-.105*bevel),
                (w-.02,h-.037*bevel), (w-.085,h-.006), (.59,h+.014)]
        rows.append([(x,y,z) for x,y in half]+[(-x,y,z) for x,y in reversed(half)])
    loft(rows,paint)
    box(0,.39,0,1.33,.29,4.59,dark,.07)
    for axle in (rear,front):
        for s in sides:
            wheel(s,.85,axle,r,18)
            lathe(s*.683,r+.091,axle,[(-.021,r),(.021,r)],dark,10)
            lip = []
            for i in range(13):
                t = pi*i/12
                lip.append([(s*x,r+q*sin(t),axle-q*cos(t)) for x,q in
                            [(.931,r+.059),(.977,r+.059),(.984,r+.085),(.946,r+.115)]])
            loft(lip,paint if van else trim)

    # Cab plan narrows towards the crown. Glass bands use the same taper.
    def cabin(y):
        f = (y-belt)/(roof-belt)
        return .932-.106*f, back+.105*f, cowl-(cowl-top)*f

    def section(y,inset):
        w,a,b = cabin(y)
        return [(x,y,z+(a+b)/2) for x,z in rect(w-inset,(b-a)/2-inset,.094)]

    loft([section(y,i) for y,i in [(belt-.08,.018),(belt,0),(roof-.115,0),
                                    (roof-.045,.029),(roof,.11),(roof+.018,.25)]],paint)
    low,high = belt+.035,roof-.135
    for direction in sides:
        def pane(y,left,right,depth):
            w,a,b = cabin(y)
            z = (b+depth if direction>0 else a-depth)
            return [(w*f,y,z+d*direction) for f,d in
                    [(left,-.025),(right,-.025),(right,0),(left,0)]]

        panes = [(-.87,-.035),(.035,.87)] if van and direction<0 else [(-.88,.88)]
        for left,right in panes:
            loft([pane(y,left,right,.009) for y in (low,high)],dark)
            loft([pane(y,left+.033,right-.033,.014) for y in
                  (low+.035,high-.108,high-.036)],glass,[glass,sky])
    for s in sides:
        def window(y,start,end,offset):
            w,_,b = cabin(y)
            return [(s*(w+offset+d),y,z) for d,z in
                    [(-.026,start),(0,start),(0,b-end),(-.026,b-end)]]

        start = .25 if van else -.59
        loft([window(y,start,.12,.009) for y in (low,high)],dark)
        loft([window(y,start+.04,.165,.014) for y in (low+.031,high-.105,high-.032)],
             glass,[glass,sky])
        if not van:
            beam((s*.957,low,.17),(s*.85,high,.17),.036,.093,dark)
        else:
            # Pressed panel border and sliding-door track.
            loft([[(s*(cabin(y)[0]+d),y,z) for d,z in
                   [(-.02,-2.16),(.009,-2.16),(.009,.17),(-.02,.17)]]
                  for y in (low,low+.039,high-.035,high)],paint,
                 ['c3c0b9','dad8cf',highlight])
            box(s*.959,1.025,-1.36,.018,.032,1.72,steel)
        for z in ([.22,1.13] if van else [-.79,.17,1.06]):
            box(s*.958,.79,z,.009,.52,.011,steel if van else trim)
        for z in ([.38,.068] if van else [-.55,.34]):
            box(s*.97,belt-.133,z,.04,.044,.162,trim,.012)
        box(s*.96,.49,0,.052,.095,2.035,trim,.012)
        beam((s*.9,low,cowl-.26),(s*1.013,low+.077,cowl-.26),.046,.043,trim)
        box(s*1.007,low+.111,cowl-.267,.178,.166,.117,trim,.036)
        box(s*1.007,low+.111,cowl-.328,.147,.129,.011,steel,.025)
        if not van:
            # Raised bed sides, black rail caps and liner.
            box(s*.856,1.013,-1.654,.182,.399,1.54,paint,.043)
            box(s*.856,1.212,-1.654,.187,.041,1.54,trim,.014)
            box(s*.764,1.042,-1.63,.02,.29,1.39,dark)
    if van:
        for i in range(-2,3):
            box(i*.248,roof+.017,-.88,.066,.027,2.48,highlight,.011)
        box(0,.77,-2.456,.014,.706,.019,steel)
    else:
        box(0,.927,-1.66,1.56,.034,1.45,dark)
        for i in range(-5,6):
            box(i*.129,.947,-1.62,.043,.018,1.38,trim,.008)
        box(0,1.041,-2.391,1.58,.346,.12,paint,.036)
        box(0,1.218,-2.394,1.57,.026,.13,trim)
    # Lamp clusters, grille surround, bright strips, bumpers and plates.
    for d in sides:
        box(0,.442,d*2.444,1.83,.206,.175,trim,.062)
        box(0,.44,d*2.536,1.285,.099,.02,steel,.028)
        box(0,.462,d*2.554,.412,.101,.022,lamp,.012)
    box(0,.747,2.442,1.049,.366,.069,steel,.064)
    box(0,.747,2.478,.996,.323,.022,dark,.06)
    for i in range(4):
        box(0,.643+i*.068,2.495,.923,.018,.015,trim if van else steel)
    box(0,.748,2.507,.147,.08,.019,alloy,.027)
    for s in sides:
        box(s*.674,.808,2.444,.318,.156,.065,trim,.038)
        box(s*.675,.823,2.48,.29,.098,.021,lamp,.024)
        box(s*.795,.814,2.493,.041,.088,.012,amber)
        box(s*.794,.867,-2.444,.142,.456,.067,'70222b',.025)
        box(s*.794,.882,-2.481,.115,.39,.015,red,.018)
        box(s*.794,.831,-2.491,.111,.057,.01,lamp)
    box(0,roof-.083,back+.072,.313,.048,.052,red,.014)
    box(0,.998,-2.468,.237,.059,.028,trim,.013)


def trailer():
    lathe(0,.313,-.72,[(-.95,.049),(.95,.049)],trim)
    for s in sides:
        wheel(s,.928,-.72,.313,24)
        box(s*.706,.435,-.77,.096,.116,3.54,zinc,.012)
        beam((s*.706,.435,.966),(s*.052,.435,2.13),.099,.111,zinc)
        # Rolled steel fender with a contrasting outside flange.
        for x,w,q,color in [(.94,.267,.375,zinc),(1.068,.022,.365,alloy)]:
            loft([[(s*x+u,.313+(q+v)*sin(t),-.72+(q+v)*cos(t))
                   for u,v in rect(w/2,.016)]
                  for t in (pi*(.035+.93*i/18) for i in range(19))],color)
        for z in (-1.19,-.25):
            box(s*.882,.414,z,.398,.05,.19,steel,.018)
            beam((s*.729,.376,z),(s*.729,.265,-.72),.074,.039,trim)
        # Carpeted bunks pitched up toward the bow.
        beam((s*.48,.627,-2.48),(s*.48,.71,.829),.137,.085,trim)
        for z in (-2.22,-.77,.693):
            box(s*.48,.513,z,.079,.322,.088,zinc,.009)
            lathe(s*.48,.538,z,[(-.061,.026),(.061,.026)],steel,8)
        beam((s*.702,.38,-2.29),(s*.948,.54,-2.29),.061,.071,zinc)
        beam((s*.948,.527,-2.29),(s*1.016,1.374,-2.29),.055,.061,lamp)
        box(s*1.015,1.374,-2.29,.076,.053,.085,trim,.012)
        box(s*.719,.449,-2.546,.226,.139,.089,dark,.023)
        box(s*.719,.449,-2.596,.198,.104,.018,red,.022)
        for z in (-2.108,-1.561,.56):
            box(s*.757,.44,z,.015,.059,.155,amber if z>0 else red)
    for z in (-2.22,-.77,.693):
        for s in sides:
            beam((s*.707,.419,z),(0,.28,z),.086,.072,zinc)
        lathe(0,.375,z,[(-.151,.081),(-.119,.071),(-.036,.047),
                        (.036,.047),(.119,.071),(.151,.081)],'845739',12)
    box(0,.426,-2.485,1.44,.078,.084,zinc)
    box(-.394,.379,-2.538,.355,.116,.033,lamp)
    box(0,.435,1.969,.114,.117,1.113,zinc,.013)
    box(0,.456,2.512,.166,.112,.186,steel,.032)
    beam((0,.501,2.49),(0,.591,2.377),.061,.033,alloy)
    beam((0,.479,1.983),(0,1.089,1.456),.092,.097,zinc)
    beam((0,.479,1.399),(0,.863,1.663),.063,.055,steel)
    lathe(0,1.083,1.447,[(-.11,.079),(0,.041),(.11,.079)],amber)
    lathe(0,.877,1.747,[(-.102,.085),(-.081,.085),(-.08,.059),
                       (.08,.059),(.081,.085),(.102,.085)],steel)
    beam((.112,.877,1.747),(.112,.965,1.868),.026,.018,zinc)
    lathe(.164,.965,1.868,[(-.06,.02),(.06,.02)],trim,8)
    box(-.112,.361,2.18,.065,.586,.071,steel,.017)
    box(-.091,.434,2.18,.159,.133,.119,zinc,.013)
    lathe(-.112,.081,2.18,[(-.045,.081),(.045,.081)],rubber,12)


def export(name):
    bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
    for f in mesh.faces:
        f.smooth = True
    for e in mesh.edges:
        e.smooth = e.calc_face_angle() < radians(43)
    bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
    data = bpy.data.meshes.new(name)
    mesh.to_mesh(data)
    assert not data.validate()
    tree = BVHTree.FromBMesh(mesh)
    # Deterministic cosine-weighted hemisphere, with short-range falloff.
    rays = [(sqrt(i/32)*cos(2.4*i),sqrt(i/32)*sin(2.4*i),sqrt(1-i/32))
            for i in range(32)]
    light = Vector((.45,.83,-.33)).normalized()
    vertices, indices = {}, []
    normals = data.corner_normals
    for face in data.polygons:
        for i in face.loop_indices:
            p = data.vertices[data.loops[i].vertex_index].co
            n = normals[i].vector
            key = (tuple(p),tuple(n),face.material_index)
            if key not in vertices:
                u = n.orthogonal().normalized()
                v = n.cross(u)
                start = p+n*.004
                shade = 0
                for x,y,z in rays:
                    distance = tree.ray_cast(start,u*x+v*y+n*z,.53)[3]
                    if distance is not None:
                        shade += (1-distance/.53)/len(rays)
                gain = (.93+.085*n.dot(light)+.043*n.y-.31*shade
                        +.012*sin(p.x*11+p.z*7)-.066*max(0,1-p.y))
                # Road spray collects behind wheels, especially in recesses.
                spray = max(0, 1-p.y/.73)*(.6+.4*sin(4*p.z+.6*sin(15*p.x)))
                gain -= spray*(.073+.11*shade)
                if palette[key[2]] in (steel, alloy, zinc) and .12 < n.y < .94:
                    gain += .055*(1-shade)
                rgb = bytes(min(255,round(c*gain)) for c in bytes.fromhex(palette[key[2]]))
                vertices[key] = len(vertices),rgb
            indices.append(vertices[key][0])
    count = len(vertices)
    print(name,count,'vertices',len(indices)//3,'triangles')
    assert count < 65535 and 3000 <= len(indices)//3 <= 5000
    bounds = [(min(axis),max(axis)) for axis in zip(*(key[0] for key in vertices))]
    center = [(a+b)*.5 for a,b in bounds]
    center[1] = bounds[1][0]
    blob = bytearray(pack('<II',count,len(indices)))
    for channel in (0,1):
        for key in vertices:
            values = key[channel] if channel else Vector(key[0])-Vector(center)
            blob.extend(pack('<3f',*values))
    for _,rgb in vertices.values():
        blob.extend(rgb)
    blob.extend(bytes(-len(blob)%4))
    blob.extend(pack(f'<{len(indices)}H',*indices))
    Path(__file__).with_name(name+'.bin').write_bytes(blob)
    mesh.clear()


vehicle(True)
export('van')
vehicle(False)
export('pickup')
trailer()
export('trailer')
mesh.free()
