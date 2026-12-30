"""Match streets to the same named OSM extract as amsterdam.py, after clearance."""

import argparse
import gzip
import hashlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import osmium
import shapely as geo


def xy(ring):
    return [
        (round((n.lon - 4.9) * 68100, 1), round((52.37 - n.lat) * 111270, 1))
        for n in ring
    ]


class Streets(osmium.SimpleHandler):
    def __init__(self, keys):
        super().__init__()
        self.keys = keys
        self.features = {}
        self.sidewalk = []
        self.land = []

    def way(self, w):
        t = w.tags
        k = t.get("highway", "").removesuffix("_link")
        walk = k == "footway" and t.get("footway") == "sidewalk"
        if len(w.nodes) < 2 or not (
            walk
            or k
            in (
                "motorway",
                "primary",
                "secondary",
                "tertiary",
                "trunk",
                "residential",
                "living_street",
                "unclassified",
                "service",
            )
        ):
            return
        if not (4.69 < w.nodes[0].lon < 5.15 and 52.24 < w.nodes[0].lat < 52.47):
            return
        points = xy(w.nodes)
        if walk:
            if (
                all(
                    t.get(h, "no") == "no"
                    for h in ("bridge", "tunnel", "indoor", "area", "covered")
                )
                and t.get("layer", "0") == "0"
            ):
                self.sidewalk.append(list(geo.LineString(points).simplify(0.4).coords))
            return
        for a, b in zip(points, points[1:]):
            key = (*a, *b) if (*a, *b) in self.keys else (*b, *a)
            if key not in self.keys:
                continue
            self.features[key] = [
                k,
                t.get("surface", ""),
                t.get("sidewalk", ""),
                t.get("cycleway", ""),
                t.get("cycleway:left", ""),
                t.get("cycleway:right", ""),
                t.get("cycleway:both", ""),
                a != key[:2],
            ]

    def area(self, a):
        t = a.tags
        if (
            t.get("landuse")
            not in (
                "grass",
                "meadow",
                "forest",
                "farmland",
                "village_green",
                "allotments",
            )
            and t.get("natural") not in ("grassland", "wood", "scrub")
            and t.get("leisure") not in ("garden", "park")
        ):
            return
        for o in a.outer_rings():
            if 4.69 < o[0].lon < 5.15 and 52.24 < o[0].lat < 52.47:
                self.land.append([xy(o), *[xy(r) for r in a.inner_rings(o)]])


def load(root, k):
    return json.loads(gzip.decompress((root / (k + ".gz")).read_bytes()))


def obstacles(root, keys):
    # Use the actual aerial cutouts. A road may descend under another road,
    # so a buffer around the entire tunnel would erase valid paths overhead.
    masks = []
    for key in keys:
        tile = load(root, key)
        masks.extend(geo.Polygon(o, h).buffer(0) for o, *h in tile["w"])
        if "land" in tile:
            x, z = (int(n) * 512 for n in key.split("_"))
            land = geo.union_all([geo.Polygon(o, h) for o, *h in tile["land"]])
            masks.append(geo.box(x, z, x + 512, z + 512).difference(land))
    return geo.STRtree(masks)


def path_cuts(tile, walks, masks):
    cuts = {}
    # Keep untouched links compact; only ship replacement polygons for the
    # paths that actually reach water or a portal, even across a tile edge.
    for i, (x, z, u, v, kind) in enumerate(tile["paths"] + [[*r, 0] for r in walks]):
        width = (0.85, 1.42, 2.4)[kind]
        line = geo.LineString([(x, z), (u, v)])
        hits = masks.query(line, predicate="dwithin", distance=width + 0.4)
        if not len(hits):
            continue
        dx, dz = 0.32 * (u - x) / line.length, 0.32 * (v - z) / line.length
        strip = geo.LineString([(x - dx, z - dz), (u + dx, v + dz)]).buffer(
            width, cap_style="flat"
        )
        mask = geo.union_all(masks.geometries.take(sorted(hits)))
        if not strip.intersects(mask):
            continue
        clipped = geo.set_precision(
            strip.difference(mask.buffer(0.025, quad_segs=2)), 0.01
        )
        cuts[str(i)] = [
            [list(r.coords)[:-1] for r in (p.exterior, *p.interiors)]
            for p in geo.get_parts(clipped)
            if p.geom_type == "Polygon" and p.area > 0.08
        ]
    return cuts


def run(root, source, fix):
    city = json.loads((root / "city.json").read_bytes())
    rows = {
        tuple(r[:4]): r[:11] for k in sorted(city["tiles"]) for r in load(root, k)["r"]
    }
    data = Streets(rows)
    data.apply_file(str(source), locations=True, idx="sparse_file_array")
    if rows.keys() != data.features.keys():
        raise ValueError("Road snapshot mismatch")
    starts = [e["path"][0] for e in city["events"]]
    walks = defaultdict(list)
    for line in data.sidewalk:
        for (x, z), (u, v) in zip(line, line[1:]):
            a, b = (x + u) / 2, (z + v) / 2
            k = f"{math.floor(a/512)}_{math.floor(b/512)}"
            if (
                k in city["tiles"]
                and math.hypot(u - x, v - z) > 1
                and all(math.hypot(a - i, b - j) > 55 for i, j in starts)
            ):
                walks[k].append([x, z, u, v])
    # Sample both verges against actual green parcels, including across tile seams.
    grass = geo.STRtree([geo.Polygon(o, h) for o, *h in data.land])
    samples = []
    for x, z, u, v, w, *_ in rows.values():
        scale = (w / 2 + 1.25) / math.hypot(u - x, v - z)
        for s in (scale, -scale):
            samples.append(((x + u) / 2 + s * (v - z), (z + v) / 2 - s * (u - x)))
    green = set(grass.query(geo.points(samples), predicate="within")[0])
    codes = {}
    count = Counter()
    for n, (key, row) in enumerate(rows.items()):
        kind, surface, walk, cycle, left, right, both, reverse = data.features[key]
        w, major, bridge, tunnel, y, h, one = row[4:]
        motorway = kind in ("motorway", "trunk")
        brick = surface in (
            "paving_stones",
            "sett",
            "cobblestone",
            "bricks",
            "grass_paver",
        ) or (not surface and not major and w <= 5)
        code = int(brick) | (32 if motorway else 0)
        # Positive local lateral offset is left in the game's south-positive frame.
        for side in range(2):
            name = "right" if bool(side) != reverse else "left"
            lane = (
                (right if name == "right" else left)
                or both
                or (cycle if not one or name == "right" else "")
            )
            if lane == "lane" and w >= 4.5:
                code |= 8 << side
            natural = 2 * n + side in green
            if natural:
                count["green"] += 1
            if not motorway and (
                walk in (name, "both", "yes")
                or (not walk and not natural and kind not in ("primary", "service"))
            ):
                code |= 2 << side
        codes[key] = code
        count["brick"] += bool(code & 1)
        count["bike"] += bool(code & 24)
    masks = obstacles(root, sorted(city["tiles"]))
    for key in sorted(city["tiles"]):
        tile = load(root, key)
        cuts = path_cuts(tile, walks[key], masks)
        count["clipped"] += len(cuts)
        styles = "".join(
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[
                codes[tuple(r[:4])]
            ]
            for r in tile["r"]
        )
        if (
            tile.get("styles") == styles
            and tile.get("walks", []) == walks[key]
            and tile.get("pathCuts", {}) == json.loads(json.dumps(cuts))
        ):
            continue
        if not fix:
            raise ValueError(f"{key}: stale street materials")
        tile["styles"] = styles
        if cuts:
            tile["pathCuts"] = cuts
        else:
            tile.pop("pathCuts", None)
        if walks[key]:
            tile["walks"] = walks[key]
        else:
            tile.pop("walks", None)
        blob = gzip.compress(
            json.dumps(tile, separators=(",", ":")).encode(), compresslevel=6, mtime=0
        )
        (root / (key + ".gz")).write_bytes(blob)
        city["tiles"][key] = hashlib.sha256(blob).hexdigest()[:16]
    if fix:
        (root / "city.json").write_text(json.dumps(city, separators=(",", ":")))
    print(len(codes), "roads", sum(map(len, walks.values())), "sidewalks", count)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--root", type=Path, default=Path("public/amsterdam"))
    parser.add_argument("--fix", action="store_true")
    args = parser.parse_args()
    run(args.root, args.source, args.fix)
