"""Bake 3DBAG heights, municipal trees and ground colours into Amsterdam districts."""

import csv, gzip, hashlib, io, json, math, re, sys
from functools import lru_cache
from pathlib import Path
import subprocess
from urllib.parse import urlencode
import shapely as geo
from PIL import Image
from pyproj import Transformer

src = Path(sys.argv[1])
root = Path("public/amsterdam")
manifest = json.loads((root / "city.json").read_text())
rd = Transformer.from_crs(28992, 4326, always_xy=True)


def fetch(name, url, **params):
    file = src / name
    if not file.exists():
        content = subprocess.check_output(
            [
                "curl",
                "-4fsSL",
                "--retry",
                "3",
                "--max-time",
                "120",
                url + "?" + urlencode(params, safe=",:"),
            ]
        )
        if name.endswith(".json"):
            data = json.loads(content)
            assert data["numberMatched"] == len(data["features"])
        elif name.endswith(".jpg"):
            Image.open(io.BytesIO(content)).verify()
        file.write_bytes(content)
    return file


def buildings():
    for x in range(108000, 138000, 5000):
        for y in range(476000, 496000, 4000):
            yield fetch(
                f"bag-{x}-{y}.json",
                "https://data.3dbag.nl/api/BAG3D/wfs",
                service="WFS",
                request="GetFeature",
                version="2.0.0",
                typeNames="BAG3D:lod12",
                bbox=f"{x},{y},{x+5000},{y+4000}",
                outputFormat="application/json",
                propertyName="geom,b3_h_70p,b3_h_maaiveld,b3_dak_type,b3_h_nok,b3_h_50p",
            )


def aerial():
    for i in range(-24, 28, 8):
        for j in range(-16, 20, 8):
            bbox = [
                4.9 + i * 512 / 68100,
                52.37 - (j + 8) * 512 / 111270,
                4.9 + (i + 8) * 512 / 68100,
                52.37 - j * 512 / 111270,
            ]
            yield i, j, fetch(
                f"ground-{i}-{j}.jpg",
                "https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0",
                service="WMS",
                request="GetMap",
                version="1.1.1",
                layers="2025_ortho25",
                styles="",
                srs="EPSG:4326",
                bbox=",".join(map(str, bbox)),
                width=2048,
                height=2048,
                format="image/jpeg",
            )


if sys.argv[2:] == ["bag"]:
    sys.exit(0 if list(buildings()) else 1)
if sys.argv[2:] == ["ground"]:
    sys.exit(0 if list(aerial()) else 1)


def project(x, y):
    lon, lat = rd.transform(x, y)
    return (lon - 4.9) * 68100, (52.37 - lat) * 111270


def key(x, z):
    return f"{math.floor(x/512)}_{math.floor(z/512)}"


# Keep the existing collision footprints and match the building that contains
# an interior sample. Discard slivers, merged blocks and questionable heights.
def survey():
    shapes, metrics, seen = [], [], set()
    for file in buildings():
        for feature in json.loads(file.read_bytes())["features"]:
            p = feature["properties"]
            if p["fid"] in seen or p["b3_h_70p"] is None or p["b3_h_maaiveld"] is None:
                continue
            seen.add(p["fid"])
            h = p["b3_h_70p"] - p["b3_h_maaiveld"]
            if not 2.2 < h < 180:
                continue
            rise = 0
            if p["b3_dak_type"] == "slanted" and p["b3_h_nok"]:
                rise = min(5, max(0, 2 * (p["b3_h_nok"] - p["b3_h_50p"])))
            shapes.append(geo.geometry.shape(feature["geometry"]))
            metrics.append((h, rise))
    return geo.STRtree(geo.transform(shapes, project, interleaved=False)), metrics


def plantings():
    trees = fetch(
        "trees.csv",
        "https://api.data.amsterdam.nl/v1/bomen/stamgegevens/",
        _format="csv",
        _fields="geometrie,boomhoogteklasseActueel",
    )
    points = {}
    with trees.open() as f:
        for pos, size in list(csv.reader(f))[1:]:
            match = re.search(r"POINT \(([\d.]+) ([\d.]+)\)", pos)
            if not match:
                continue
            x, z = project(*map(float, match.groups()))
            height = dict(a=5, b=7, c=10, d=13, e=16, f=19, g=22, h=25).get(size[:1], 9)
            points.setdefault(key(x, z), []).append([round(x, 1), round(z, 1), height])
    return points


base = Path(sys.argv[2]) if len(sys.argv) > 2 else root


@lru_cache(maxsize=32)
def original(k):
    return json.loads(gzip.decompress((base / (k + ".gz")).read_bytes()))


def clear_trees(k):
    i, j = map(int, k.split("_"))
    blocked = []

    def nearby(x, z, margin=15):
        return (
            i * 512 - margin < x < (i + 1) * 512 + margin
            and j * 512 - margin < z < (j + 1) * 512 + margin
        )

    for a in range(i - 1, i + 2):
        for b in range(j - 1, j + 2):
            other = f"{a}_{b}"
            if other not in manifest["tiles"]:
                continue
            data = original(other)
            for x, z, X, Z, kind in paths.get(other, []):
                if not nearby(
                    (x + X) / 2, (z + Z) / 2, math.dist((x, z), (X, Z)) / 2 + 5
                ):
                    continue
                blocked.append(
                    geo.LineString([(x, z), (X, Z)]).buffer(
                        [1, 1.5, 2.4][kind], quad_segs=2
                    )
                )
            blocked.extend(geo.Point(p).buffer(3) for p in data["t"] if nearby(*p))
            blocked.extend(
                geo.Polygon(ring)
                for _, ring, *_ in data["b"]
                if other == k or any(nearby(*p, 50) for p in ring)
            )
            if other == k:
                blocked.extend(geo.Polygon(ring, holes) for ring, *holes in data["w"])
            for x, z, X, Z, w, *_ in data["r"]:
                if other != k and not nearby(
                    (x + X) / 2, (z + Z) / 2, math.dist((x, z), (X, Z)) / 2 + w + 5
                ):
                    continue
                blocked.append(
                    geo.LineString([(x, z), (X, Z)]).buffer(
                        max(4, w / 2 + 1.5), quad_segs=3
                    )
                )
    index = geo.STRtree(blocked)
    result = []
    for x, z, h in sorted(trees[k], key=lambda t: -t[2]):
        if any(math.hypot(x - a, z - b) < 65 for a, b in starts):
            continue
        if len(index.query(geo.Point(x, z), predicate="dwithin", distance=0.5)):
            continue
        if any((x - a) ** 2 + (z - b) ** 2 < 12 for a, b, _ in result):
            continue
        result.append([x, z, h])
    return result


starts = [e["path"][0] for e in manifest["events"]]
paths = json.loads((src / "paths.json").read_bytes())
trees = plantings()
surveyed, metrics = survey()
counts = [0, 0, 0, 0]
for i, j, file in aerial():
    image = Image.open(file).convert("RGB")
    for a in range(8):
        for b in range(8):
            k = f"{i+a}_{j+b}"
            if k not in manifest["tiles"]:
                continue
            data = dict(original(k))
            data["paths"] = [
                p
                for p in paths.get(k, [])
                if all(
                    math.hypot((p[0] + p[2]) / 2 - x, (p[1] + p[3]) / 2 - z) > 55
                    for x, z in starts
                )
            ]
            data["b"] = [row.copy() for row in data["b"]]
            data["canopy"] = clear_trees(k) if k in trees else []
            data["roofs"] = {}
            counts[0] += len(data["canopy"])
            for n, row in enumerate(data["b"]):
                counts[1] += 1
                _, ring, *holes = row
                poly = geo.Polygon(ring, holes)
                if not poly.is_valid:
                    continue
                sample = poly.representative_point()
                if any(math.hypot(sample.x - x, sample.y - z) < 70 for x, z in starts):
                    continue
                for idx in surveyed.query(sample, predicate="within"):
                    match = surveyed.geometries[idx]
                    if not 0.65 < match.area / poly.area < 1.55:
                        continue
                    h, rise = metrics[idx]
                    counts[2] += 1
                    row[0] = round(h, 1)
                    if rise >= 1 and h > 4 and not holes and poly.area < 550:
                        rect = poly.minimum_rotated_rectangle
                        if poly.area / rect.area > 0.88:
                            corners = list(rect.exterior.coords)[:4]
                            if math.dist(*corners[:2]) > math.dist(*corners[1:3]):
                                corners.append(corners.pop(0))
                            rise = min(rise, math.dist(*corners[:2]) * 0.65, h * 0.5)
                            row[0] = round(h - rise * 0.6, 1)
                            data["roofs"][n] = [
                                round(rise, 1),
                                *[[round(x, 1), round(z, 1)] for x, z in corners],
                            ]
                            counts[3] += 1
                    break
            ground = image.crop((a * 256, b * 256, a * 256 + 256, b * 256 + 256))
            buf = io.BytesIO()
            ground.save(buf, "WEBP", quality=62)
            (root / (k + ".webp")).write_bytes(buf.getvalue())
            data["ground"] = hashlib.sha256(buf.getvalue()).hexdigest()[:12]
            blob = gzip.compress(
                json.dumps(data, separators=(",", ":")).encode(),
                compresslevel=6,
                mtime=0,
            )
            (root / (k + ".gz")).write_bytes(blob)
            manifest["tiles"][k] = hashlib.sha256(blob).hexdigest()[:16]
(root / "city.json").write_text(json.dumps(manifest, separators=(",", ":")))
print("Added trees, total buildings, survey matches, pitched roofs:", counts)
