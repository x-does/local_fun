"""blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/marina.py

Model in metres directly in the game's right-handed Y-up frame. Geometry in
Blender is temporary; the only output is a single indexed mesh.
"""
from math import cos, sin, tau, sqrt
from pathlib import Path
from random import Random
from struct import pack

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

points, faces, paints, smooth = [], [], [], []
rng = Random(87)
ivory, plaster, oak, iron = 'fff1cd', 'e6c399', '995935', '25353b'
teal, tile, copper, gold = '18616a', 'ac5038', 'da7851', 'ffbd65'
glass, light, red = '355260', 'ffe89e', 'f34724'


def face(ids, paint, curved=False):
    faces.append(tuple(ids))
    paints.append(bytes.fromhex(paint))
    smooth.append(curved)


def loop(verts):
    start = len(points)
    points.extend(map(Vector, verts))
    return list(range(start, len(points)))


def skin(a, b, color, curved=False):
    for i in range(len(a)):
        face((a[i-1], a[i], b[i], b[i-1]), color, curved)


def solid(bottom, top, color, curved=False):
    a, b = loop(bottom), loop(top)
    face(a[::-1], color)
    skin(a, b, color, curved)
    face(b, color)


def rect(x, y, z, w, d):
    return [(x+i*w/2, y, z+j*d/2) for i, j in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]


def box(x, y, z, w, h, d, color):
    solid(rect(x, y-h/2, z, w, d), rect(x, y+h/2, z, w, d), color)


def circle(p, u, v, r, n):
    return [p+r*(u*cos(tau*i/n)+v*sin(tau*i/n)) for i in range(n)]


def rod(a, b, r, color, n=5, tip=None):
    a, b = Vector(a), Vector(b)
    axis = (b-a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    solid(circle(a, u, v, r, n), circle(b, u, v, tip or r, n), color, True)


def post(x, z, low, high, radius, color, n=8, tip=None):
    rod((x, low, z), (x, high, z), radius, color, n, tip)


def flag(x, y, z, color):
    a = loop([(x, y, z), (x, y-.6, z), (x+.73, y-.42, z+.18),
              (x+.73, y-.12, z+.18), (x+1.63, y-.25, z-.12)])
    for ids in [a[:4], a[2:]]:
        face(ids, color)
        face(loop(points[i] for i in reversed(ids)), color)


def pier():
    box(0, 1.21, -2.5, 39, .38, 16, '603d30')
    for i in range(64):
        box(0, 1.45, -10.375+i*.25, 39, .10, .238,
            rng.choice(['c18958', 'ad7349', 'b98156', 'c28d65']))
    for z in (-10.38, 5.38):
        box(0, 1.26, z, 39.2, .34, .32, oak)
        box(0, 1.34, z, 39.3, .11, .38, 'd5a270')
    for x in range(-19, 20, 2):
        for z in (-10, 5):
            post(x, z, -1.6, 1.55, .21, '573c32')
            post(x, z, -.16, .37, .217, '333634')
            box(x, 2, z, .14, 1.13, .14, ivory)
        if x % 4 == 1:
            for z in (-5, 0):
                post(x, z, -1.6, 1.2, .22, '573c32')
            rod((x, .1, 5), (x+1.45, 1.18, 5), .097, oak, 4)
            post(x, 5, 2.55, 2.94, .13, light)
            post(x, 5, 2.94, 3.09, .2, iron, 8, .045)
    for y in (1.84, 2.15, 2.56):
        for z in (-10, 5):
            box(0, y, z, 38.2, .085, .1, oak if y > 2.5 else ivory)
        for x in (-19, 19):
            box(x, y, -2.5, .1, .085, 15, ivory)
    for x in (-19, 19):
        for z in range(-8, 5, 2):
            box(x, 2, z, .14, 1.13, .14, ivory)
    for x in (-16, -4, 4, 16):
        rings = []
        for i in range(16):
            radial = Vector((cos(tau*i/16), sin(tau*i/16), 0))
            rings.append(loop(circle(Vector((x, 2.16, 5.14))+.35*radial,
                                     Vector((0, 0, 1)), radial, .1, 6)))
        for i in range(16):
            skin(rings[i-1], rings[i], ivory if i % 4 == 0 else red, True)


def pavilion(x, z, base, w, d, h, bays, rise, roof):
    # Deep eaves, clerestory band, structural piers and bronze window frames.
    eave = base+h
    box(x, base+h/2, z, w, h, d, plaster)
    box(x, base+.32, z, w+.16, .64, d+.16, teal)
    box(x, base+.68, z, w+.28, .12, d+.28, ivory)
    for side in (-1, 1):
        for front in (False, True):
            length, depth, count = (w, d, bays) if front else (d, w, 4)
            pitch = length/count

            def panel(u, y, offset, width, height, thickness, color):
                v = side*(depth/2+offset)
                if front:
                    box(x+u, y, z+v, width, height, thickness, color)
                else:
                    box(x+v, y, z+u, thickness, height, width, color)

            for i in range(count):
                u = (i+.5)*pitch-length/2
                panel(u, base+h/2+.19, .045, pitch-.13, h-1.15, .076,
                      rng.choice([gold, 'ffda88', 'e89555', glass, 'ffcc7c']))
                panel(u, base+h/2+.19, .1, .066, h-1.12, .07, iron)
            for i in range(count+1):
                panel(i*pitch-length/2, base+h/2, .08, .18, h, .22, ivory)
            panel(0, eave-.95, .11, length, .08, .09, iron)
    box(x, eave-.15, z, w+1.3, .3, d+1.3, oak)
    box(x, eave, z, w+1.43, .14, d+1.43, ivory)
    ridge = max(.32, w-d)
    solid(rect(x, eave+.07, z, w+1.6, d+1.6), rect(x, eave+rise, z, ridge, .24), roof)
    box(x, eave+rise, z, ridge+.2, .18, .32, copper if roof == tile else teal)
    for a, b in zip(rect(x, eave+.1, z, w+1.6, d+1.6), rect(x, eave+rise, z, ridge, .24)):
        rod(a, b, .098, copper if roof == tile else teal)


def clubhouse():
    pavilion(0, -4.25, 1.5, 28, 9.5, 4.2, 14, 1.85, tile)
    pavilion(-2, -4.25, 5.8, 12, 8, 3.55, 6, 2, '34575a')
    pavilion(-2, -4.25, 10.6, 3, 3, 2.35, 3, 1.65, tile)
    post(-2, -4.25, 14.6, 17.4, .064, ivory)
    flag(-2, 17.35, -4.25, red)
    for x in (-10, -5, 5, 10):
        for i in range(9):
            u = x+(i-4)*.54
            c = teal if i % 2 == 0 else 'f5dfb1'
            solid(rect(u, 4.22, 2.52, .54, .12), rect(u, 5.19, .63, .54, .12), c)
            box(u, 4.13, 2.52, .54, .25, .12, c)
        for u in (x-2.36, x+2.36):
            rod((u, 3.48, .6), (u, 4.24, 2.5), .046, iron)
        for u in (x-1, x+1):
            post(u, 2.45, 1.5, 2.28, .065, iron)
            post(u, 2.45, 2.26, 2.36, .58, oak, 10)
            for side in (-1, 1):
                box(u, 1.76, 2.45+side*.78, .51, .52, .46, teal)
                box(u, 2.17, 2.45+side*.98, .51, .43, .08, oak)
    # Enamel sail emblem over the entry.
    box(0, 4.92, 1.34, 4.6, 1.66, .32, ivory)
    box(0, 4.92, 1.52, 4.42, 1.49, .08, teal)
    for s, c in [(-1, ivory), (1, gold)]:
        tri = loop([(s*.05, 4.6, 1.58), (s*.89, 4.6, 1.58), (s*.05, 5.54, 1.58)])
        face(tri[::s], c)
        box(s*1.59, 4.92, 1.58, .92, .075, .035, gold)
    box(0, 4.43, 1.58, 1.8, .127, .05, ivory)
    for x in (-16.45, 16.45):
        for z in (-6, -.65):
            post(x, z, 1.5, 4.38, .06, oak)
            post(x, z, 3.77, 4.42, 2.12, red, 12, .16)
            post(x, z, 1.5, 2.35, .63, oak, 10)


def sloop(x, direction, stripe, height):
    z = 8.19

    def at(u, y, v=0):
        return (x+direction*u, y, z+direction*v)

    # Loft waterline sections into a swept bow and a square transom.
    profile = [(-4.6, 1.02), (-3, 1.42), (-1, 1.57), (1, 1.48),
               (2.8, 1.1), (4.1, .55), (5, .035)]
    outline = profile+[(u, -v) for u, v in reversed(profile)]
    previous = None
    for level, length, beam, paint in [(-.68, .75, .52, iron), (.1, .94, .87, iron),
                                       (.7, .99, .98, ivory), (.89, 1, 1, stripe), (1, 1, 1, ivory)]:
        ring = loop([at(u*length, level+.009*u*u, v*beam) for u, v in outline])
        if previous:
            skin(previous, ring, paint, True)
        else:
            face(ring[::-1], iron)
        previous = ring
    face(previous, 'ddbf91')
    for y, w, d, color in [(1.15, 4.4, 2.15, ivory), (1.45, 3.85, 1.9, glass),
                            (1.72, 4.12, 2.09, ivory)]:
        solid(rect(x, y-.19, z, w, d), rect(x, y+.19, z, w-.43, d-.28), color)
    post(x+direction*.75, z, 1.8, height, .082, ivory, 8, .043)
    rod(at(-3.6, 2.7), at(.75, 2.7), .13, stripe, 8)
    rod(at(.75, 6, -1.22), at(.75, 6, 1.22), .04, ivory)
    flag(x+direction*.75, height-.06, z, stripe)
    for side in (-1, 1):
        rod(at(.75, height), at(4.48*side, 1.13), .021, iron, 4)
        rod(at(.75, height), at(.75, 6, side*1.22), .017, iron, 4)
        rod(at(.75, 6, side*1.22), at(.25, 1, side*1.48), .017, iron, 4)
        rod(at(side*3.86, 1.15, -direction*.67), at(side*5, 1.55, -direction*3.19), .04, oak)
        for u in (-2.5, 2.5):
            post(x+u, z+side*1.35, .44, 1.11, .13, ivory)


def export(name='marina', center=True):
    # Centre the full footprint, including the boats, without moving sea level.
    depths = [p.z for p in points]
    offset = (min(depths)+max(depths))/2 if center else 0
    for p in points:
        p.z -= offset
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    assert not mesh.validate()
    mesh.polygons.foreach_set('use_smooth', smooth)
    mesh.update()
    mesh.calc_loop_triangles()
    tree = BVHTree.FromPolygons(points, faces)
    sun = Vector((-.69, .58, .43)).normalized()
    vertices, indices = {}, []

    def shade(p, n, color):
        # Cosine-weighted hemisphere, distance fade and a small normal offset to
        # avoid self-shadow along coincident plank and window edges.
        u = n.orthogonal().normalized()
        v = n.cross(u)
        occlusion = 0
        for i in range(14):
            r = (i+.5)/14
            a = i*2.39996323
            ray = n*sqrt(1-r)+sqrt(r)*(u*cos(a)+v*sin(a))
            distance = tree.ray_cast(p+n*.018, ray, 2.25)[3]
            if distance is not None:
                occlusion += 1-distance/2.25
        factor = .91+.09*n.y+.09*n.dot(sun)-.38*occlusion/14
        tide = max(0, 1-abs(p.y+.09*sin(p.x*3+p.z*2))/.78)
        factor -= .19*tide + .046*occlusion/14
        factor += .013*sin(p.z*8+p.x*4+.67*sin(p.x*17))
        if .25 < n.y < .94 and p.y > 1.4:
            factor += .036*(1-occlusion/14)
        if color in (bytes.fromhex(light), bytes.fromhex(gold)):
            factor = max(.98, factor)
        return bytes(min(255, round(channel*factor)) for channel in color)

    for tri in mesh.loop_triangles:
        assert tri.area > 1e-8
        for corner in tri.loops:
            point = mesh.loops[corner].vertex_index
            n = mesh.corner_normals[corner].vector.copy()
            assert abs(n.length-1) < .001
            key = (point, tuple(n), paints[tri.polygon_index])
            indices.append(vertices.setdefault(key, len(vertices)))
    assert len(vertices) < 65535
    positions, normals, colors = bytearray(), bytearray(), bytearray()
    for point, normal, color in vertices:
        p = points[point]
        assert abs(p.x) <= 20 and abs(p.z) <= 11
        positions.extend(pack('<3f', *p))
        normals.extend(pack('<3f', *normal))
        colors.extend(shade(p, Vector(normal), color))
    data = pack('<II', len(vertices), len(indices))+positions+normals+colors
    data += bytes(-len(data) % 4)+pack(f'<{len(indices)}H', *indices)
    Path(__file__).with_name(name+'.bin').write_bytes(data)
    print(name, len(vertices), 'vertices,', len(indices)//3, 'triangles,', len(data), 'bytes')
    points.clear()
    faces.clear()
    paints.clear()
    smooth.clear()


if __name__ == '__main__':
    pier()
    clubhouse()
    sloop(-10, 1, teal, 12.9)
    sloop(10, -1, red, 10.8)
    export()
