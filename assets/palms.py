"""Regenerate roadside plants: blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/palms.py"""

from math import cos, sin, tau, sqrt
from pathlib import Path
from random import Random
from struct import pack

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

up = Vector((0, 0, 1))
sun = Vector((-0.65, -0.4, 0.8)).normalized()
golden = 2.39996323


def radial(a):
    return Vector((cos(a), sin(a), 0))


def three(v):
    return v.x, v.z, -v.y


class Plant:
    def __init__(self):
        self.positions, self.colors, self.faces = [], [], []

    def point(self, p, color, value=1):
        self.positions.append(p)
        self.colors.append(Vector(color) * value)
        return len(self.positions) - 1

    def quad(self, a, b, c, d):
        self.faces.extend(((a, b, c), (a, c, d)))

    def blade(self, root, bend, tip, width, color):
        # Tapered ribbon with a crease; separate vertices at the stem for split normals.
        a = self.point(root - width, color, .65)
        b = self.point(root + width, color, .71)
        c = self.point(bend + width * .54, color, 1.08)
        d = self.point(bend - width * .54, color, .95)
        self.quad(a, b, c, d)
        self.faces.append((d, c, self.point(tip, color, 1.18)))

    def export(self, name, height, budget, footprint=None):
        low, high = (Vector(map(f, zip(*self.positions))) for f in (min, max))
        size = high - low
        scale = Vector((1, 1, height / size.z))
        center = Vector((0, 0, low.z))
        if footprint:
            center.xy = ((low + high) / 2).xy
            scale.x, scale.y = footprint[0] / size.x, footprint[1] / size.y
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(p - center) * scale for p in self.positions], [], self.faces)
        assert not mesh.validate()
        mesh.shade_smooth()
        mesh.update()
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
        n = len(mesh.vertices)
        assert n < 65535 and len(self.faces) <= budget
        assert all(face.area > 1e-8 for face in mesh.polygons)
        data = bytearray(pack('<II', n, len(self.faces) * 3))
        for v in mesh.vertices:
            data.extend(pack('<3f', *three(v.co)))
        for v in mesh.vertices:
            assert .999 < v.normal.length < 1.001
            data.extend(pack('<3f', *three(v.normal)))

        # Fibonacci sky samples: nearby blockers contribute more than distant leaves.
        tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], self.faces, all_triangles=True)
        rays = []
        for i in range(32):
            z = (i + .5) / 32
            rays.append(radial(i * golden) * sqrt(1 - z*z) + up * z)
        reach = height * .21
        colors = mesh.color_attributes.new(name='Baked', type='BYTE_COLOR', domain='POINT')
        for v, rgb in zip(mesh.vertices, self.colors):
            occlusion = 0
            for ray in rays:
                distance = tree.ray_cast(v.co + ray * .003, ray, reach)[3]
                if distance is not None:
                    occlusion += 1 - distance / reach
            ambient = 1 - .46 * occlusion / len(rays)
            ground = .68 + .32 * min(1, v.co.z / reach)
            light = max(0, v.normal.dot(sun))
            rgb *= ambient * ground * (.94 + .18 * light)
            rgb.x *= 1 + .07 * light
            channels = [max(0, min(255, round(x))) for x in rgb]
            colors.data[v.index].color_srgb = (*[x / 255 for x in channels], 1)
            data.extend(bytes(channels))
        data.extend(bytes(-len(data) % 4))
        for face in self.faces:
            data.extend(pack('<3H', *face))
        Path(__file__).with_name(name + '.bin').write_bytes(data)
        print(name, n, 'vertices', len(self.faces), 'triangles', tuple(map(abs, three(size * scale))))


def palm():
    plant = Plant()
    rand = Random(82).uniform

    def axis(t):
        return Vector((.72*t*t, -.16*sin(t*3), 8.6*t))

    # Flared foot, alternating bark bands and swollen collar.
    rings = []
    for j in range(23):
        t = (j / 22) ** 1.25
        r = .203 - .055*t + .118*(1-t)**22 + .145*t**14
        ring = []
        for i in range(8):
            p = axis(t) + radial(i*tau/8 + .19*t) * (r * rand(.95, 1.05))
            if j:
                p.z += rand(-.035, .035)
            ring.append(plant.point(p, (155, 126, 100), rand(.83, 1.1) * (.79 if j % 2 else 1)))
        if rings:
            for i in range(8):
                plant.quad(rings[-1][i-1], rings[-1][i], ring[i], ring[i-1])
        rings.append(ring)

    for i in range(40):
        t = .84 + i * .004
        out = radial(i * golden)
        side = up.cross(out) * .14
        base = axis(t) + out * .15
        bark = (136, 95, 58)
        a = plant.point(base - side, bark, .65)
        b = plant.point(base + side, bark, .71)
        c = plant.point(base + out * rand(.18, .32) + up * .22, bark, 1.32)
        d = plant.point(base + up * .4, bark, .97)
        e = plant.point(base - up * .14, bark, .55)
        plant.faces.extend(((a, b, c), (a, c, d), (c, b, d), (b, a, e)))

    for i in range(21):
        age = i / 20
        out = radial(i * golden + rand(-.13, .13))
        side = up.cross(out)
        origin = axis(1 - age*.054)
        span = (.75 + 2.65*sin(age*2.45)) * rand(.89, 1.07)
        rise = 2.55 - 3.95*age + rand(-.25, .25)
        arch = rand(.58, 1.02)
        sweep = rand(-.45, .45)
        leaf = Vector((104, 139, 62)).lerp(Vector((57, 91, 52)), age)
        if i >= 18:
            leaf = Vector((148, 117, 61))
        leaf *= rand(.9, 1.15)

        def spine(t):
            return (origin + out * (span*t) + side * (sweep*t*t)
                    + up * (rise*t + 4*arch*t*(1-t)))

        for j in range(14):
            t = j / 13
            width = side * (.059 - .05*t)
            left = plant.point(spine(t) - width, (154, 145, 75), .62 + .39*t)
            right = plant.point(spine(t) + width, (127, 134, 55), .68 + .35*t)
            if j:
                plant.quad(prev_right, prev_left, left, right)
            prev_left, prev_right = left, right
            if j == 13:
                continue
            for sign in (-1, 1):
                u = (j + rand(.38, .62)) / 13
                base = spine(u)
                along = (spine(u+.05) - spine(u-.05)).normalized()
                length = (.18 + .52*sin(u*tau/2)**.65) * rand(.83, 1.1)
                reach = (side * sign + along * (.42 + u)) * length
                bend = base + reach*.56 + up * rand(-.035, .09)
                tip = base + reach - up * length * rand(.39, .87)
                plant.blade(base, bend, tip, along * (.155*sign), leaf * rand(.85, 1.16))
    plant.export('palm', 11, 2700)


def scrub():
    plant = Plant()
    rng = Random(91)
    rand = rng.uniform
    for x, y, h in [(-1.16, .08, .68), (-.81, -.38, .43), (-.45, .32, .94),
                    (.02, -.4, .58), (.61, -.25, .78), (.88, .3, .56), (1.2, -.1, .42)]:
        for i in range(17):
            out = radial(i * golden + x)
            root = Vector((x, y, 0)) + out * rand(0, .13)
            spread = rand(.14, .52)
            peak = h * rand(.72, 1.16) * (1.12 - spread)
            bend = root + up * peak*.82 + out * spread*.36
            tip = root + up * peak + out * spread
            color = rng.choice([(153, 154, 74), (127, 147, 80), (189, 168, 97), (95, 126, 79)])
            plant.blade(root, bend, tip, up.cross(out) * rand(.026, .056), color)

    for x, y, h, flower in [(-.72, .04, .85, (252, 173, 64)), (.13, .12, 1.24, (196, 152, 220)),
                            (.95, .02, .72, (255, 202, 105))]:
        for i in range(9):
            out = radial(i * golden)
            side = up.cross(out)
            root = Vector((x, y, 0)) + out * .09
            top = root + out * rand(.15, .41) + up * (h * rand(.63, 1))
            foliage = Vector((83, 125, 86)) * rand(.85, 1.3)
            plant.quad(*(plant.point(p, foliage, shade) for p, shade in [
                (root - side*.027, .5), (root + side*.027, .5),
                (top + side*.009, 1), (top - side*.009, 1)]))
            for j in range(12):
                t = .16 + j*.071
                base = root.lerp(top, t)
                direction = radial(i + j*golden)
                width = up.cross(direction)*(.13 - .07*t)
                tip = base + direction*(.34 - .19*t) + up*rand(.04, .19)
                plant.faces.append((plant.point(base-width, foliage, .75),
                                    plant.point(base+width, foliage, .98),
                                    plant.point(tip, foliage, rand(1.13, 1.54))))
            center = plant.point(top, flower, .75)
            for j in range(4):
                d = radial(i + j*tau/4)
                edge = top + d*rand(.046, .085) + up*rand(.027, .086)
                w = up.cross(d)*.042
                plant.faces.append((center, plant.point(edge-w, flower), plant.point(edge+w, flower, 1.2)))
    plant.export('scrub', 1.3, 900, (3, 1.5))


if __name__ == '__main__':
    palm()
    scrub()
