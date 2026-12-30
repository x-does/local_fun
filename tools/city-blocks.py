"""Add parking from Amsterdam's survey and bake a shaded plan from the game world."""

import csv, gzip, hashlib, json, math, sys
from collections import defaultdict
from pathlib import Path
import numpy as np
import shapely as geo
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from pyproj import Transformer

root = Path("public/amsterdam")
base = Path(sys.argv[2]) if len(sys.argv) > 2 else root
city = json.loads((base / "city.json").read_bytes())
rd = Transformer.from_crs(28992, 4326, always_xy=True)


def project(x, y):
    lon, lat = rd.transform(x, y)
    return (lon - 4.9) * 68100, (52.37 - lat) * 111270


def load(key):
    return json.loads(gzip.decompress((base / (key + ".gz")).read_bytes()))


def bays():
    # Keep one-car bays, reject oversize/loading polygons and leave vacancies.
    with open(sys.argv[1]) as f:
        rows = [
            row["geometry"].split(";")[-1]
            for row in csv.DictReader(f)
            if row["aantal"] == "1.0" and row["geometry"]
        ]
    rects = geo.minimum_rotated_rectangle(
        geo.transform(geo.from_wkt(rows), project, interleaved=False)
    )
    centres = geo.get_coordinates(geo.centroid(rects))
    corners = geo.get_coordinates(rects).reshape((-1, 5, 2))
    axes = np.diff(corners[:, :3], axis=1)
    lengths = np.linalg.norm(axes, axis=2)
    slots = defaultdict(list)
    starts = [e["path"][0] for e in city["events"]]
    for (x, z), vectors, sides in zip(centres, axes, lengths):
        if not (4.1 < max(sides) < 8.5 and 1.65 < min(sides) < 3.8):
            continue
        seed = abs(round(x * 73 + z * 193))
        if seed % 10 < 3 or any(math.hypot(x - u, z - v) < 58 for u, v in starts):
            continue
        x, z = round(x, 1), round(z, 1)
        key = f"{math.floor(x/512)}_{math.floor(z/512)}"
        if key not in city["tiles"]:
            continue
        dx, dz = vectors[sides.argmax()]
        angle = math.atan2(dx, dz) + (seed % 2) * math.pi
        slots[key].append([x, z, round(angle, 3)])
    return slots


def parking(slots):
    # Round-ended clearance envelope around each vehicle. Check neighbours
    # across district edges, including cycle tracks, building walls and trees.
    barriers = []
    water = []
    streets = []
    lanes = [geo.LineString(e["path"]).buffer(5) for e in city["events"]]
    for key in city["tiles"]:
        t = load(key)
        barriers.extend(geo.Polygon(ring) for _, ring, *_ in t["b"])
        water.extend(
            geo.Polygon(ring, [h for h in holes if len(h) >= 3])
            for ring, *holes in t["w"]
            if len(ring) >= 3
        )
        streets.extend(
            geo.LineString([(x, z), (u, v)])
            for x, z, u, v, w, major, bridge, tunnel, *_ in t["r"]
            if not (bridge or tunnel)
        )
        lanes.extend(
            # Keep the landing area clear on both sides of elevated approaches.
            geo.LineString([(x, z), (u, v)]).buffer(
                w / 2 + (6 if max(y, h) > 0 else 0.24), quad_segs=2
            )
            for x, z, u, v, w, _, _, _, y, h, *_ in t["r"]
        )
        barriers.extend(
            geo.LineString([(x, z), (u, v)]).buffer(1.2, quad_segs=2)
            for x, z, u, v, k in t["paths"]
            if k == 1
        )
        barriers.extend(
            geo.Point(x, z).buffer(0.35, quad_segs=2)
            for x, z, *_ in t["t"] + t["canopy"]
        )
    lane_index = geo.STRtree(lanes)
    barriers.extend(lanes)
    barriers.extend(water)
    index = geo.STRtree(barriers)
    waterways = geo.STRtree(water)
    roads = geo.STRtree(streets)
    taken = defaultdict(list)
    for key in sorted(city["tiles"]):
        t = load(key)
        boats = []
        quays = []
        for i, (h, ring, *_) in enumerate(t["b"]):
            if h > 10:
                continue
            poly = geo.Polygon(ring)
            if (
                poly.area < 220
                and len(waterways.query(poly.centroid, predicate="within"))
                and len(
                    waterways.query(poly.representative_point(), predicate="within")
                )
            ):
                boats.append(i)
        for rings in t["w"]:
            for ring in rings:
                for a, b in zip(ring, ring[1:] + ring[:1]):
                    if any(a[i] == b[i] and a[i] % 512 == 0 for i in range(2)):
                        continue
                    length = math.dist(a, b)
                    if 3 < length < 150 and len(
                        roads.query(
                            geo.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2),
                            predicate="dwithin",
                            distance=13,
                        )
                    ):
                        rail = (
                            length > 5
                            and math.hypot(*a) < 3500
                            and not len(
                                lane_index.query(
                                    geo.LineString([a, b]),
                                    predicate="dwithin",
                                    distance=1.5,
                                )
                            )
                        )
                        quays.append([*a, *b, int(rail)])
        if boats:
            t["boats"] = boats
        if quays:
            t["quays"] = quays
        if not (boats or quays or slots[key]):
            continue
        t["bays"] = []
        for x, z, a in slots[key]:
            dx, dz = math.sin(a) * 1.24, math.cos(a) * 1.24
            line = geo.LineString([(x - dx, z - dz), (x + dx, z + dz)])
            if len(index.query(line, predicate="dwithin", distance=1.18)):
                continue
            cell = math.floor(x / 6), math.floor(z / 6)
            if any(
                line.distance(p) < 2.05
                for i in range(cell[0] - 1, cell[0] + 2)
                for j in range(cell[1] - 1, cell[1] + 2)
                for p in taken.get((i, j), [])
            ):
                continue
            taken[cell].append(line)
            t["bays"].append([x, z, a])
        blob = gzip.compress(
            json.dumps(t, separators=(",", ":")).encode(), compresslevel=6, mtime=0
        )
        (root / (key + ".gz")).write_bytes(blob)
        city["tiles"][key] = hashlib.sha256(blob).hexdigest()[:16]
    (root / "city.json").write_text(json.dumps(city, separators=(",", ":")))
    print("Occupied bays:", sum(map(len, taken.values())))


def overview():
    # Same north-up, 64 pixels/km projection as the pin picker, at 2x for antialiasing.
    im = Image.new("RGB", (3600, 2400), "#132a39")

    def pos(x, z):
        return round(1800 + (x - 1100) * 0.128), round(1200 + (z - 1600) * 0.128)

    mask = Image.new("L", im.size)
    blocks = []
    roads = []
    water = []
    for key in city["tiles"]:
        i, j = map(int, key.split("_"))
        x, y = pos(i * 512, j * 512)
        u, v = pos(i * 512 + 512, j * 512 + 512)
        aerial = (
            Image.open(base / (key + ".webp")).convert("RGB").resize((u - x, v - y))
        )
        im.paste(aerial, (x, y))
        mask.paste(255, (x, y, u, v))
        t = load(key)
        blocks.extend(t["b"])
        roads.extend(t["r"])
        water.extend(t["w"])
    im = Image.blend(
        ImageEnhance.Color(im).enhance(1.7), Image.new("RGB", im.size, "#142d40"), 0.37
    )
    draw = ImageDraw.Draw(im, "RGBA")
    for ring, *holes in water:
        if len(ring) < 3:
            continue
        draw.polygon([pos(*p) for p in ring], "#124260")
        for hole in holes:
            if len(hole) > 2:
                draw.polygon([pos(*p) for p in hole], "#455d56")
    for h, ring, *_ in blocks:
        pts = [pos(*p) for p in ring]
        d = max(1, round(h * 0.105))
        draw.polygon([(x - d, y + d) for x, y in pts], "#061427af")
        draw.polygon(pts, "#c6c2b6cc" if h > 16 else "#ada898a0")
    for x, z, u, v, w, major, *_ in roads:
        draw.line(
            [pos(x, z), pos(u, v)],
            "#f5e7c2cf" if major else "#ecebd674",
            3 if major else 1,
        )
    mask = mask.filter(ImageFilter.GaussianBlur(57))
    im = Image.composite(im, Image.new("RGB", im.size, "#102234"), mask)
    im.resize((1800, 1200), Image.Resampling.LANCZOS).save(
        root / "relief.webp", quality=90
    )


if sys.argv[1] == "map":
    overview()
else:
    parking(bays())
