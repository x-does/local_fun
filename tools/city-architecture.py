"""Join building tags, ground-floor businesses and orthophoto roof colours to city tiles."""

import argparse, collections, hashlib, gzip, json
from pathlib import Path
import osmium
import shapely as g
from PIL import Image


class Inventory(osmium.SimpleHandler):
    def __init__(self, plots):
        super().__init__()
        self.plots = plots
        self.shops = []
        self.matched = {}

    def node(self, n):
        if n.tags.get("shop") not in (None, "no", "vacant") or n.tags.get(
            "amenity"
        ) in (
            "restaurant",
            "cafe",
            "bar",
            "fast_food",
            "pharmacy",
            "pub",
        ):
            self.shops.append(
                [round((n.lon - 4.9) * 68100, 1), round((52.37 - n.lat) * 111270, 1)]
            )

    def area(self, a):
        t = a.tags
        if "building" not in t:
            return

        def xy(r):
            return [
                (round((n.lon - 4.9) * 68100, 1), round((52.37 - n.lat) * 111270, 1))
                for n in r
            ]

        for o in a.outer_rings():
            if not (4.69 < o[0].lon < 5.15 and 52.24 < o[0].lat < 52.47):
                continue
            for p in g.get_parts(
                g.Polygon(xy(o), [xy(r) for r in a.inner_rings(o)])
                .buffer(0)
                .simplify(0.35)
            ):
                if p.geom_type != "Polygon" or p.area < 5:
                    continue
                key = tuple(p.exterior.coords)[:-1]
                if key not in self.plots:
                    continue
                k, i = self.plots[key]
                tags = [
                    t.get(s, "")
                    for s in (
                        "building",
                        "building:levels",
                        "roof:shape",
                        "roof:colour",
                        "shop",
                        "amenity",
                        "office",
                        "start_date",
                    )
                ]
                self.matched.setdefault(k, {})[i] = tags


def encode(tile, records, points, image, key, counts):
    # Three bits for use, four for storeys, three for finish, two for era.
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    u, v = (int(part) * 512 for part in key.split("_"))
    result = []
    for i, (h, ring, *holes) in enumerate(tile["b"]):
        kind, levels, shape, colour, shop, amenity, office, date = records.get(
            i, [""] * 8
        )
        poly = g.Polygon(ring, holes)
        store = (
            shop not in ("", "no", "vacant")
            or amenity in ("restaurant", "cafe", "bar", "fast_food", "pharmacy", "pub")
            or kind in ("retail", "supermarket", "kiosk")
        )
        if not store and h >= 3 and poly.area >= 20:
            store = len(points.query(poly, predicate="contains")) > 0
        use = 0
        if kind in (
            "industrial",
            "warehouse",
            "hangar",
            "manufacture",
            "farm_auxiliary",
            "barn",
        ):
            use = 4
        elif kind in (
            "garage",
            "garages",
            "shed",
            "storage_tank",
            "hut",
            "carport",
            "roof",
        ):
            use = 5
        elif store:
            use = 3
        elif kind == "office" or office or kind == "commercial":
            use = 6
        elif kind in (
            "house",
            "terrace",
            "detached",
            "semidetached_house",
            "bungalow",
            "farm",
        ):
            use = 1
        elif kind in ("apartments", "residential", "dormitory"):
            use = 2
        elif kind in (
            "school",
            "university",
            "college",
            "hospital",
            "public",
            "civic",
            "kindergarten",
        ):
            use = 7
        try:
            floors = int(levels)
        except ValueError:
            floors = 0
        if not (0 < floors <= 15 and 2.55 <= h / floors <= 4.05):
            floors = 0
        # Sample the 2025 orthophoto inside the plot. A single 2m pixel is
        # unreliable on thin plots or along overhanging trees and eaves.
        centre = poly.representative_point()
        x, z = centre.x, centre.y
        samples = []
        for dx, dz in ((0, 0), (2, 0), (-2, 0), (0, 2), (0, -2)):
            a, b = int((x + dx - u) // 2), int((z + dz - v) // 2)
            if (
                0 <= a < 256
                and 0 <= b < 256
                and g.contains_xy(poly, u + 2 * a + 1, v + 2 * b + 1)
            ):
                red, green, blue = image.getpixel((a, b))
                if green <= red + 15 and green <= blue + 20:
                    samples.append((red, green, blue))
        tone = 0
        if len(samples) >= 3:
            red, green, blue = [
                sorted(channel)[len(samples) // 2] for channel in zip(*samples)
            ]
            tone = (
                1
                if red > green + 19 and red > blue + 20
                else 2 if green < 85 else 3 if green < 131 else 4 if green < 174 else 5
            )
        if colour in ("red", "brown", "orange"):
            tone = 1
        elif colour in ("black", "darkgrey", "anthracite"):
            tone = 2
        elif colour in ("white", "lightgrey"):
            tone = 5
        if shape in ("hipped", "half-hipped", "pyramidal"):
            tone = 6
        elif shape in ("double_saltbox", "quadruple_saltbox", "saltbox"):
            tone = 7
        year = int(date[:4]) if date[:4].isdigit() else 0
        era = (
            0
            if not 1000 <= year <= 2026
            else 1 if year < 1945 else 2 if year < 1990 else 3
        )
        code = use | (floors << 3) | (tone << 7) | (era << 10)
        result.extend((alphabet[code & 63], alphabet[code >> 6]))
        counts["use", use & 7] += 1
        counts["roof", tone] += 1
        counts["levels"] += bool(floors)
        counts["era", era] += 1
    return "".join(result)


def bake(root, matched, shops, fix):
    city = json.loads((root / "city.json").read_bytes())
    points = g.STRtree(g.points(shops))
    counts = collections.Counter()
    for k in sorted(city["tiles"]):
        p = root / (k + ".gz")
        tile = json.load(gzip.open(p))
        image = Image.open(root / (k + ".webp")).convert("RGB")
        codes = encode(tile, matched.get(k, {}), points, image, k, counts)
        if tile.get("architecture", "") == codes:
            continue
        if not fix:
            raise ValueError(f"{k}: stale building finishes")
        tile["architecture"] = codes
        blob = gzip.compress(
            json.dumps(tile, separators=(",", ":")).encode(), compresslevel=6, mtime=0
        )
        p.write_bytes(blob)
        city["tiles"][k] = hashlib.sha256(blob).hexdigest()[:16]
    if fix:
        (root / "city.json").write_text(json.dumps(city, separators=(",", ":")))
    print(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--root", type=Path, default=Path("public/amsterdam"))
    parser.add_argument("--fix", action="store_true")
    args = parser.parse_args()
    city = json.loads((args.root / "city.json").read_bytes())
    plots = {
        tuple(map(tuple, r)): (k, i)
        for k in sorted(city["tiles"])
        for i, (_, r, *_) in enumerate(
            json.load(gzip.open(args.root / (k + ".gz")))["b"]
        )
    }
    data = Inventory(plots)
    data.apply_file(str(args.source), locations=True, idx="sparse_file_array")
    if sum(map(len, data.matched.values())) < 0.98 * len(plots):
        raise ValueError("Wrong OSM snapshot")
    bake(args.root, data.matched, data.shops, args.fix)
