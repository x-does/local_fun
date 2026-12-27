"""Distant silhouettes. Reuse the Y-up pier exporter and Z-up plant baker."""
import sys
from math import cos, sin, tau
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from marina import (box, export, face, glass, iron, ivory, loop, oak,
                    post, rect, red, rod, skin, solid, teal, tile)
from palms import Plant, radial, up, Vector


def quay():
    box(0, 1.26, -2.5, 39.3, .48, 16, oak)
    for z in (-10, 5):
        for x in range(-19, 20, 4):
            post(x, z, -1.6, 1.5, .25, '573c32', 4)
            box(x, 2, z, .16, 1.13, .16, ivory)
        box(0, 2.55, z, 38.2, .14, .14, ivory)
    for x, y, w, d, h, rise, color in [(0, 1.5, 28, 9.5, 4.2, 1.85, tile),
                                        (-2, 5.8, 12, 8, 3.55, 2, teal),
                                        (-2, 10.6, 3, 3, 2.35, 1.65, tile)]:
        box(x, y+h/2, -4.25, w, h, d, glass)
        box(x, y+.4, -4.25, w+.12, .8, d+.12, ivory)
        box(x, y+h, -4.25, w+1.6, .32, d+1.6, ivory)
        solid(rect(x, y+h+.16, -4.25, w+1.6, d+1.6),
              rect(x, y+h+rise, -4.25, max(.32, w-d), .24), color)
        for side in (-1, 1):
            for i in range(round(w/2)+1):
                u = x+w*(i/round(w/2)-.5)
                face(loop([(u+dx, y+dy, -4.25+side*(d/2+.1)) for dx, dy in
                           [(-.12, .8), (.12, .8), (.12, h), (-.12, h)]]), ivory)
    post(-2, -4.25, 14.5, 17.4, .085, ivory, 4)
    face(loop([(-2, 17.4, -4.25), (-2, 16.7, -4.25), (-.3, 17, -4.25)]), red)
    for x in (-10, -5, 5, 10):
        for i in range(9):
            u = x+(i-4)*.54
            face(loop([(u-.27, 4.1, 2.52), (u+.27, 4.1, 2.52),
                       (u+.27, 5.2, .6), (u-.27, 5.2, .6)]), ivory if i%2 else teal)
    for s, paint, top in [(-1, teal, 12.9), (1, red, 10.8)]:
        x = s*10
        outline = [(-4.6, 1), (-1, 1.57), (2.8, 1.1), (5, .04)]
        outline += [(u, -v) for u, v in reversed(outline)]
        def hull(y, k):
            return [(x-s*u*k, y+.009*u*u, 8.19-s*v*k) for u, v in outline]
        solid(hull(-.55, .81), hull(.8, 1), ivory, True)
        solid(hull(.8, 1), hull(1, 1), paint)
        box(x, 1.35, 8.19, 4, .75, 2, glass)
        box(x, 1.8, 8.19, 4.1, .2, 2.1, ivory)
        post(x-s*.75, 8.19, 1.9, top, .095, ivory, 4)
        rod((x-s*.75, 2.7, 8.19), (x+s*3.6, 2.7, 8.19), .14, paint, 4)
        for end in (-4, 4):
            rod((x-s*.75, top, 8.19), (x+end, 1, 8.19), .025, iron, 3)
    export('marina-far')


def parking(name):
    trailer = name == 'trailer'
    van = name == 'van'
    paint = 'e4e0d5' if van else '454b52'
    r = .313 if trailer else .34 if van else .382
    for s in (-1, 1):
        for z in ([-.72] if trailer else [-1.57, 1.55]):
            rod((s*.74, r, z), (s*1.01, r, z), r, '18191b', 8)
            rod((s*1.01, r, z), (s*1.02, r, z), r*.62, '909599', 8)
        if trailer:
            box(s*.706, .435, -.77, .12, .14, 3.54, '9da5ac')
            rod((s*.706, .435, .966), (0, .435, 2.13), .1, '9da5ac', 4)
            box(s*.48, .65, -.79, .16, .15, 3.3, iron)
            box(s*.95, .95, -2.29, .075, .86, .075, ivory)
            box(s*.73, .45, -2.55, .24, .16, .1, red)
        else:
            box(s*.72, .73, -2.46, .28, .23, .08, red)
            box(s*.69, .76, 2.46, .35, .18, .08, ivory)
    if trailer:
        box(0, .43, 2, .15, .16, 1.2, '9da5ac')
        for z in (-2.35, -.72, .69):
            box(0, .38, z, 1.54, .12, .13, '9da5ac')
    else:
        rear, top, belt = (-2.43, 2.035, 1.09) if van else (-.84, 1.85, 1.21)
        def ring(y, w, a, b):
            return loop([(x*w, y, z) for x, z in [(-.88, b), (.88, b), (1, b-.15),
                        (1, a+.15), (.88, a), (-.88, a), (-1, a+.15), (-1, b-.15)]])
        base = ring(.29, .92, -2.44, 2.44)
        for row, color in [(ring(.85, .96, -2.44, 2.44), paint),
                           (ring(.97, .92, -2.4, 2.36), paint)]:
            skin(base, row, color)
            base = row
        face(base, paint if van else iron)
        base = ring(.95, .93, rear, 1.48)
        for row, color in [(ring(belt, .93, rear, 1.36), paint),
                           (ring(top-.1, .84, rear+.1, .81), '24313b'),
                           (ring(top, .79, rear+.14, .76), paint)]:
            skin(base, row, color)
            base = row
        face(base, paint)
        box(0, .6, 2.45, .97, .37, .1, iron)
        for s in (-1, 1):
            if van:
                box(s*.905, 1.45, -1.12, .075, .96, 2.45, paint)
            else:
                box(s*.88, .98, -1.62, .14, .17, 1.59, paint)
    export(name+'-far', False)


def vegetation():
    tree = Plant()
    previous = None
    for t, r in [(0, .3), (.25, .18), (.74, .15), (1, .29)]:
        ring = [tree.point(Vector((.72*t*t, -.16*sin(t*3), 8.6*t))+radial(i*tau/6)*r,
                           (136, 99, 67)) for i in range(6)]
        if previous:
            for i in range(6):
                tree.quad(previous[i-1], previous[i], ring[i], ring[i-1])
        previous = ring
    for i in range(18):
        out = radial(i*2.39996323)
        age = i/17
        color = (106, 137, 65) if i < 7 else (68, 98, 51) if i < 16 else (147, 106, 55)
        for j in range(5):
            t = j/4
            p = (Vector((.72, 0, 8.6-age*.36))+out*(.75+2.65*sin(age*2.45))*t
                 +up*((2.55-3.95*age)*t+3.1*t*(1-t)))
            width = up.cross(out)*(.055+.39*sin(t*3.14))
            a, b = [tree.point(p+width*s, color, .77+.36*t) for s in (-1, 1)]
            if j:
                tree.quad(left, right, b, a)
            left, right = a, b
    tree.export('palm-far', 11, 200)
    bed = Plant()
    rng = Random(91)
    for i in range(24):
        p = Vector((rng.uniform(-1.2, 1.2), rng.uniform(-.45, .45), 0))
        out = radial(i*2.4)
        h = rng.uniform(.38, 1.2)
        bed.blade(p, p+up*h*.66+out*.18, p+up*h+out*.46, up.cross(out)*.25,
                  (98, 123, 61) if i%3 else (144, 146, 73))
    bed.export('scrub-far', 1.3, 80, (3, 1.5))


quay()
for model in ('pickup', 'van', 'trailer'):
    parking(model)
vegetation()
