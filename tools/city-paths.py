"""Extract ground-level cycleways and pedestrian links from the same OSM snapshot."""

import json, math, sys
from collections import defaultdict
from pathlib import Path
import osmium
import shapely as geo
from PIL import Image, ImageEnhance

root = Path("public/amsterdam")
city = json.loads((root / "city.json").read_text())
paths = defaultdict(list)


class Links(osmium.SimpleHandler):
    def way(self, way):
        tags = way.tags
        kind = tags.get("highway")
        if kind not in ("footway", "cycleway", "pedestrian") or len(way.nodes) < 2:
            return
        if any(
            tags.get(k, "no") != "no"
            for k in ("bridge", "tunnel", "indoor", "area", "covered")
        ):
            return
        if tags.get("layer", "0") != "0" or tags.get("footway") == "sidewalk":
            return
        if not (4.71 < way.nodes[0].lon < 5.13 and 52.27 < way.nodes[0].lat < 52.44):
            return
        points = [((n.lon - 4.9) * 68100, (52.37 - n.lat) * 111270) for n in way.nodes]
        line = geo.LineString(points).simplify(0.55)
        coords = list(line.coords)
        for a, b in zip(coords, coords[1:]):
            if math.dist(a, b) < 1:
                continue
            key = "_".join(str(math.floor((u + v) / 1024)) for u, v in zip(a, b))
            if key in city["tiles"]:
                paths[key].append(
                    [
                        *[round(v, 1) for v in (*a, *b)],
                        {"cycleway": 1, "footway": 0, "pedestrian": 2}[kind],
                    ]
                )


Links().apply_file(sys.argv[1], locations=True, idx="sparse_file_array")
Path(sys.argv[2]).write_text(json.dumps(paths, separators=(",", ":")))

# Reuse rectified municipal wall samples as a small kit of generic frontages.
# Crop out sky, cars and the adjoining roofs. See docs/AMSTERDAM.md for sources.
atlas = Image.new("RGB", (1024, 512))
for row, (name, boxes) in enumerate(
    [
        (
            "streets",
            [
                (0, 36, 77, 152),
                (93, 26, 158, 150),
                (169, 3, 238, 154),
                (244, 28, 315, 154),
                (325, 53, 396, 154),
                (402, 29, 475, 154),
                (483, 31, 555, 154),
                (481, 168, 559, 314),
            ],
        ),
        (
            "docklands",
            [
                (83, 3, 157, 150),
                (192, 2, 239, 149),
                (244, 2, 312, 147),
                (329, 3, 393, 146),
                (412, 4, 475, 144),
                (562, 5, 638, 146),
                (5, 167, 76, 306),
                (249, 169, 318, 300),
            ],
        ),
    ]
):
    source = Image.open(root / (name + ".webp")).convert("RGB")
    for col, box in enumerate(boxes):
        patch = source.crop(tuple(round(v * source.width / 640) for v in box))
        patch = ImageEnhance.Brightness(patch).enhance(0.76 if not row else 0.93)
        atlas.paste(patch.resize((128, 256)), (128 * col, 256 * row))
atlas.save(root / "fronts.webp", quality=88)
