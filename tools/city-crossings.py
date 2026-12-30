"""Bake canal edges and covered passages after city-blocks, before clearance."""

import argparse
import gzip
import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path

import shapely as geo


def load(root, key):
    return json.loads(gzip.decompress((root / (key + ".gz")).read_bytes()))


def parts(shape, kind):
    if shape.is_empty:
        return
    if shape.geom_type == kind:
        yield shape
    elif hasattr(shape, "geoms"):
        for piece in shape.geoms:
            yield from parts(piece, kind)


def rings(poly):
    poly = geo.orient_polygons(poly, exterior_cw=True)
    return [list(r.coords)[:-1] for r in [poly.exterior, *poly.interiors]]


def run(root, fix):
    city = json.loads((root / "city.json").read_bytes())
    footprints, owners, roads = [], [], {}
    for key in sorted(city["tiles"]):
        tile = load(root, key)
        for i, (height, ring, *holes) in enumerate(tile["b"]):
            footprints.append(geo.Polygon(ring, holes))
            owners.append((key, i, height, i in tile.get("boats", [])))
        for row in tile["r"]:
            roads[tuple(row[:11])] = None

    index = geo.STRtree(footprints)
    barriers = list(footprints)
    cuts = defaultdict(list)
    portals = []
    for x, z, u, v, w, _, bridge, tunnel, y, h, _ in roads:
        length = math.hypot(u - x, v - z)
        line = geo.LineString([(x, z), (u, v)])
        if min(y, h) < -0.08 and max(y, h) > -5.2:
            a, b = (
                (0, 1)
                if h == y
                else sorted([(-5.2 - y) / (h - y), (-0.08 - y) / (h - y)])
            )
            section = geo.LineString(
                [(x + (u - x) * t, z + (v - z) * t) for t in (max(0, a), min(1, b))]
            )
            portals.append(
                section.buffer(
                    w / 2 + (0.47 if bridge or tunnel else 2.07), cap_style="flat"
                )
            )
        # Clip only the portion close enough to intersect a bank or railing.
        if min(y, h) <= 1.65 and max(y, h) >= -2.5:
            lo, hi = 0, 1
            if h != y:
                a, b = sorted([(-2.5 - y) / (h - y), (1.65 - y) / (h - y)])
                lo, hi = max(0, a), min(1, b)
            ext = 0.52 * w / length
            a, b = lo - ext if lo == 0 else lo, hi + ext if hi == 1 else hi
            section = geo.LineString(
                [(x + (u - x) * t, z + (v - z) * t) for t in (a, b)]
            )
            barriers.append(section.buffer(w / 2, cap_style="flat"))
        if max(y, h) < -2.5:
            continue
        # Keep the original survey and roof. Carve out only the lower floors
        # where a mapped route would drive through a solid building extrusion.
        for i in index.query(
            line,
            predicate="dwithin",
            distance=2.45 if bridge or tunnel or y or h else 1.55,
        ):
            key, n, height, boat = owners[i]
            if boat or min(y, h) > height + 0.65:
                continue
            width = max(2.55, w / 2 + 0.55)
            cut = line.buffer(width, quad_segs=5)
            overlap = cut.intersection(footprints[i])
            points = geo.get_coordinates(overlap)
            if not len(points):
                continue
            f = (
                (points[:, 0] - x) * (u - x) + (points[:, 1] - z) * (v - z)
            ) / length**2
            levels = y + (h - y) * f.clip(0, 1)
            if min(levels) > height + 0.65 or max(levels) < -2.5:
                continue
            cuts[i].append((cut, float(max(levels)), bool(bridge or tunnel or y or h)))

    passages = defaultdict(dict)
    for i, rows in cuts.items():
        if not any(row[2] for row in rows):
            continue
        key, n, height, _ = owners[i]
        bottom = max(0, max(row[1] for row in rows)) + 4.8
        if height - bottom < 1.8:
            bottom = height
        base = footprints[i].difference(geo.union_all([row[0] for row in rows]))
        pieces = [
            rings(p)
            for p in parts(geo.set_precision(base, 0.01), "Polygon")
            if p.area > 0.75
        ]
        passages[key][str(n)] = [round(bottom, 2), pieces]

    obstacles = geo.STRtree(barriers)
    ramps = geo.STRtree(portals)
    before = after = 0
    for key in sorted(city["tiles"]):
        tile = load(root, key)
        original = json.dumps(tile, separators=(",", ":"))
        x, z = [int(n) * 512 for n in key.split("_")]
        square = geo.box(x, z, x + 512, z + 512)
        hits = ramps.query(square, predicate="intersects")
        if len(hits):
            land = square.difference(geo.union_all([portals[i] for i in hits]))
            tile["land"] = [
                rings(p)
                for p in parts(geo.set_precision(land, 0.01), "Polygon")
                if p.area > 0.02
            ]
        else:
            tile.pop("land", None)
        if passages[key]:
            tile["passages"] = passages[key]
        else:
            tile.pop("passages", None)
        quays = tile.get("quays", [])
        before += len(quays)
        # Adjacent polygons share an open-water boundary, not a retaining wall.
        edges = {tuple(q[:4]): q[4] for q in quays}
        clear = []
        for (x, z, u, v), rail in edges.items():
            if (u, v, x, z) in edges:
                continue
            line = geo.LineString([(x, z), (u, v)])
            hits = obstacles.query(line, predicate="dwithin", distance=0.32)
            if not len(hits):
                clear.append([x, z, u, v, rail])
                continue
            mask = geo.union_all([barriers[j].buffer(0.36, quad_segs=4) for j in hits])
            for p in parts(line.difference(mask), "LineString"):
                if p.length >= 1.2:
                    clear.append([*[round(t, 3) for pt in p.coords for t in pt], rail])
        after += len(clear)
        if quays:
            tile["quays"] = clear
        data = json.dumps(tile, separators=(",", ":"))
        if data == original:
            continue
        if not fix:
            raise SystemExit(f"{key}: stale crossings")
        blob = gzip.compress(data.encode(), compresslevel=6, mtime=0)
        (root / (key + ".gz")).write_bytes(blob)
        city["tiles"][key] = hashlib.sha256(blob).hexdigest()[:16]
    if fix:
        (root / "city.json").write_text(json.dumps(city, separators=(",", ":")))
    print("Passages:", sum(map(len, passages.values())), "quays:", before, "->", after)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("public/amsterdam"))
    parser.add_argument("--fix", action="store_true")
    args = parser.parse_args()
    run(args.root, args.fix)
