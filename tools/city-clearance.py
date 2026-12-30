"""Audit the complete Amsterdam snapshot. With --fix, rebake clear placements."""

import argparse
import gzip
import hashlib
import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely as geo


def footprint(rows, width=0.924, length=1.932):
    # Match body(x,z,yaw,.924,1.932), including the corners missed by a capsule.
    x, z, a = np.asarray(rows).T
    s, c = np.sin(a), np.cos(a)
    return geo.polygons(
        np.stack(
            [
                np.stack((x + w * c + l * s, z - w * s + l * c), axis=1)
                for w, l in [
                    (-width, -length),
                    (width, -length),
                    (width, length),
                    (-width, length),
                ]
            ],
            axis=1,
        )
    )


def roads(rows, extension=None):
    # At-grade asphalt overlaps the end of each segment at junctions. Use the
    # rectangular deck visible in the game rather than a round-ended buffer.
    x, z, u, v, width, *_ = np.asarray(rows).T
    length = np.hypot(u - x, v - z)
    if extension is None:
        extension = width * 0.52
    s, c = (u - x) / length, (v - z) / length
    return geo.polygons(
        np.stack(
            [
                np.stack((x + w * c + l * s, z - w * s + l * c), axis=1)
                for w, l in [
                    (-width / 2, -extension),
                    (width / 2, -extension),
                    (width / 2, length + extension),
                    (-width / 2, length + extension),
                ]
            ],
            axis=1,
        )
    )


def old_lamps(segments):
    for x, z, u, v, w, _, bridge, tunnel, y, h, *_ in segments:
        length = math.hypot(u - x, v - z)
        if length <= 24 or bridge or tunnel or y or h:
            continue
        if (x, z) == (2541.9, -328.9) or (u, v) in [(103.6, 695.3), (114.5, 728.4)]:
            continue
        if math.hypot(x - 1204, z + 2660) < 60 or math.hypot(x + 4944, z - 410) < 60:
            continue
        if math.hypot(x - 9220, z - 6398) < 55 and math.hypot(u - 9220, v - 6398) < 55:
            continue
        s, c = (u - x) / length, (v - z) / length
        for d in np.arange(10, length - 6, 32):
            yield x + d * s + c * (w / 2 + 1.1), z + d * c - s * (w / 2 + 1.1), s, c


def clashes(label, shapes, tests):
    bad = np.zeros(len(shapes), dtype=bool)
    for name, index, gap in tests:
        rows, _ = index.query(shapes, predicate="dwithin", distance=gap)
        if len(rows):
            print(
                f"{label} vs {name}: {len(np.unique(rows)):,} (example {geo.centroid(shapes[rows[0]]).wkt})"
            )
            bad[rows] = True
    return bad


def separate(shapes, bad, gap):
    # Stable input order wins. A rejected neighbour must not block later rows.
    pairs = geo.STRtree(shapes).query(shapes, predicate="dwithin", distance=gap).T
    n = 0
    for i, j in pairs[pairs[:, 0] < pairs[:, 1]]:
        if not (bad[i] or bad[j]):
            bad[j] = True
            n += 1
    return n


def read(root, key):
    return json.loads(gzip.decompress((root / (key + ".gz")).read_bytes()))


def blocked_slots(streets, tests):
    # Run the gameplay generator itself so that the audit sees the same
    # parking adjustments and seeded placements as both multiplayer peers.
    script = """
    import { street } from './amsterdam-street.ts';
    import { readFileSync } from 'node:fs';
    const rows=[];
    JSON.parse(readFileSync(0,'utf8')).forEach((road,index)=>{
      for (const {id,x,z,a,span} of street(road)) {
        const section=parseInt(id.split(',')[4],10);
        rows.push([index,section*2+(span?0:1),x+Math.sin(a)*span/2,z+Math.cos(a)*span/2,a,span]);
      }
    });
    console.log(JSON.stringify(rows));
    """
    keys = list(streets)
    rows = np.asarray(
        json.loads(
            subprocess.check_output(
                ["node", "--input-type=module", "-e", script],
                input=json.dumps(keys).encode(),
            )
        )
    )
    span = rows[:, 5]
    shapes = footprint(rows[:, 2:5], 0.46, span / 2 + np.where(span > 0, 0.87, 0.42))
    bad = clashes("street path", shapes, tests)
    print("street path pairs:", separate(shapes, bad, 0.03))
    print("blocked street slots:", bad.sum(), "of", len(rows))
    omit = defaultdict(list)
    for i, slot in rows[bad, :2].astype(int):
        omit[keys[i]].append(int(slot))
    return omit


def run(root, fix):
    city = json.loads((root / "city.json").read_bytes())
    buildings = []
    water = []
    streets = {}
    paths = []
    rails = []
    trees = []
    cars = []
    lights = []
    decks = {}
    portals = {}
    for key in sorted(city["tiles"]):
        t = read(root, key)
        for _, ring, *holes in t["b"]:
            buildings.append(geo.Polygon(ring, holes))
        for ring, *holes in t["w"]:
            if len(ring) >= 3:
                water.append(geo.Polygon(ring, [h for h in holes if len(h) >= 3]))
        for road in t["r"]:
            if min(road[8:10]) < 0 and max(road[8:10]) > -2.5:
                # Only expose the shallow portion; street life above a deep
                # tunnel belongs to a different layer.
                x, z, u, v, w, _, _, _, y, h, *_ = road
                a = (-2.5 - y) / (h - y) if y < -2.5 else 0
                b = (-2.5 - y) / (h - y) if h < -2.5 else 1
                portals[tuple(road[:11])] = [
                    x + (u - x) * a,
                    z + (v - z) * a,
                    x + (u - x) * b,
                    z + (v - z) * b,
                    w + 1,
                ]
            if not (road[6] or road[7] or road[8] or road[9]):
                streets[tuple(road[:11])] = road[:11]
            elif not road[7] and max(road[8:10]) >= 0:
                decks[tuple(road)] = road
        for x, z, u, v, kind in t["paths"]:
            if kind == 1:
                paths.append([x, z, u, v, 2.84])
        for x, z, u, v, rail in t.get("quays", []):
            if rail:
                rails.append(geo.LineString([(x, z), (u, v)]))
        for field in ["t", "canopy"]:
            trees.extend((key, field, i, p) for i, p in enumerate(t[field]))
        cars.extend((key, "bays", i, p) for i, p in enumerate(t.get("bays", [])))
        lights.extend(t.get("lamps", []))
    # Cross-border checks use a single index for the entire world. Prefer
    # measured-height trees to duplicate OSM markers for the same trunk.
    trees.sort(key=lambda t: t[1])
    fixed = [
        ("building", geo.STRtree(buildings)),
        ("water", geo.STRtree(water)),
        ("road", geo.STRtree(roads(list(streets.values())))),
        ("portal", geo.STRtree(roads(list(portals.values()), 0.5))),
        ("railing", geo.STRtree(rails)),
    ]
    cycle = geo.STRtree(roads(paths, 0.32))
    sites = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                "import {parking,planted} from './amsterdam-sites.ts';console.log(JSON.stringify([parking.map(({p,a})=>[...p,a]),planted.flat()]))",
            ]
        )
    )
    site_cars = geo.STRtree(footprint(sites[0]))
    site_trees = geo.STRtree(geo.points(sites[1]))
    # Protect the road surface and parapets above and beside ramps. Cars can
    # park below high viaducts; tree crowns and lamp heads need extra height.
    raised = list(decks.values())
    shoulders = [
        [x, z, u, v, w + (1 if bridge else 4.2)]
        for x, z, u, v, w, _, bridge, _, y, h, *_ in raised
        if max(y, h) > 0.05
    ]
    spans = geo.STRtree(np.concatenate([roads(raised), roads(shoulders, 0.5)]))
    bottom = np.min(np.asarray(raised)[:, 8:10], axis=1) - 0.58
    bottom = np.concatenate(
        [bottom, bottom[np.max(np.asarray(raised)[:, 8:10], axis=1) > 0.05]]
    )

    def overhead(shapes, heights):
        i, j = spans.query(shapes, predicate="dwithin", distance=0.35)
        mask = np.zeros(len(shapes), dtype=bool)
        mask[i[bottom[j] <= np.broadcast_to(heights, len(shapes))[i]]] = True
        print("deck conflicts:", mask.sum())
        return mask

    def obstacles(radius):
        return [(name, index, radius) for name, index in fixed] + [
            ("cycleway", cycle, radius)
        ]

    trunks = geo.points([p[:2] for *_, p in trees])
    tree_bad = clashes(
        "tree",
        trunks,
        obstacles(0.32)
        + [("site car", site_cars, 0.32), ("site trunk", site_trees, 0.8)],
    )
    tree_bad |= overhead(trunks, [p[2] if len(p) > 2 else 12 for *_, p in trees])
    print("tree pairs:", separate(trunks, tree_bad, 0.8))
    tree_index = geo.STRtree(trunks[~tree_bad])
    vehicles = footprint([p for *_, p in cars])
    car_bad = clashes(
        "parked car",
        vehicles,
        obstacles(0.02)
        + [
            ("tree", tree_index, 0.32),
            ("site car", site_cars, 0.02),
            ("site trunk", site_trees, 0.32),
        ],
    )
    car_bad |= overhead(vehicles, 1.65)
    print("car pairs:", separate(vehicles, car_bad, 0.02))
    car_index = geo.STRtree(vehicles[~car_bad])
    targets = np.asarray(list(old_lamps(streets.values())))
    lamp_tests = obstacles(0.35) + [
        ("site car", site_cars, 0.25),
        ("site trunk", site_trees, 1.5),
        ("low deck", geo.STRtree(spans.geometries[bottom <= 5.42]), 0.35),
        ("tree", tree_index, 1.5),
        ("parked car", car_index, 0.25),
    ]
    points = geo.points(lights if lights else targets[:, :2])
    lamp_bad = clashes("lamp", points, lamp_tests)
    print("lamp pairs:", separate(points, lamp_bad, 6))
    for label, mask in [("trees", tree_bad), ("cars", car_bad), ("lamps", lamp_bad)]:
        print(f"{label}: {mask.sum():,} rejected of {len(mask):,}")
    if not fix and (tree_bad.any() or car_bad.any() or lamp_bad.any()):
        raise SystemExit(1)
    drops = defaultdict(set)
    for rows, bad in [(trees, tree_bad), (cars, car_bad)]:
        for i in np.flatnonzero(bad):
            key, field, n, _ = rows[i]
            drops[key, field].add(n)
    # Try nearby points along the same pavement before omitting a lamp.
    placed = defaultdict(list)
    cells = defaultdict(list)
    remaining = targets if fix else targets[:0]
    for delta in [0, -2, 2, -4, 4]:
        if not len(remaining):
            break
        xy = np.round(remaining[:, :2] + remaining[:, 2:] * delta, 1)
        points = geo.points(xy)
        blocked = np.zeros(len(xy), dtype=bool)
        for _, index, gap in lamp_tests:
            blocked[index.query(points, predicate="dwithin", distance=gap)[0]] = True
        for n in np.flatnonzero(~blocked):
            x, z = xy[n].tolist()
            key = f"{math.floor(x/512)}_{math.floor(z/512)}"
            i, j = math.floor(x / 6), math.floor(z / 6)
            if key not in city["tiles"] or any(
                math.hypot(x - u, z - v) <= 6
                for a in range(i - 1, i + 2)
                for b in range(j - 1, j + 2)
                for u, v in cells.get((a, b), ())
            ):
                blocked[n] = True
                continue
            cells[i, j].append((x, z))
            placed[key].append([x, z])
        remaining = remaining[blocked]
    if fix:
        lights = [p for tile in placed.values() for p in tile]
        print("lamps placed:", len(lights))
    omit = blocked_slots(
        streets,
        [(name, index, 0.03) for name, index in fixed if name != "road"]
        + [
            ("tree", tree_index, 0.32),
            ("parked car", car_index, 0.03),
            ("lamp", geo.STRtree(geo.points(lights)), 0.14),
            ("site car", site_cars, 0),
            ("site trunk", site_trees, 0.32),
            ("low deck", geo.STRtree(spans.geometries[bottom <= 1.9]), 0.03),
        ],
    )
    for key in city["tiles"]:
        t = read(root, key)
        changed = False
        for road in t["r"]:
            slots = omit.get(tuple(road[:11]), [])
            if road[11:] != slots:
                if not fix:
                    raise SystemExit(f"{key}: stale street clearance for {road}")
                road[11:] = slots
                changed = True
        if not fix:
            continue
        for field in ["t", "canopy", "bays"]:
            if remove := drops.get((key, field)):
                t[field] = [p for n, p in enumerate(t[field]) if n not in remove]
                changed = True
        if t.get("lamps", []) != placed[key]:
            t["lamps"] = placed[key]
            changed = True
        if not changed:
            continue
        blob = gzip.compress(
            json.dumps(t, separators=(",", ":")).encode(), compresslevel=6, mtime=0
        )
        (root / (key + ".gz")).write_bytes(blob)
        city["tiles"][key] = hashlib.sha256(blob).hexdigest()[:16]
    if fix:
        (root / "city.json").write_text(json.dumps(city, separators=(",", ":")))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fix", action="store_true")
    parser.add_argument("--root", type=Path, default=Path("public/amsterdam"))
    args = parser.parse_args()
    run(args.root, args.fix)
