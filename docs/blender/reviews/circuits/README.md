# Six circuits · playable asset review

These counts and captures describe `5a95840`. See the [portrait follow-up](../portrait/README.md) for updated coupe geometry and tilt measurements.

This revision builds on [the first pass](../quay/README.md) at `cb3feb1`. [Register](../../assets.csv) rows describe groups, including procedural assemblies. The work combines 42 original Blender parts, Blender-baked scenery, retained workshop models and in-engine construction. A row marked integrated has a runtime consumer. Visual approval is pending.

| Circuit | Grid | First bend | Rotated | GPU median ms (samples) | p95 / max frame ms | >50 ms |
|---|---|---|---|---:|---:|---:|
| Moonlit Quay | [grid](grid-0.webp) | [bend](turn-0.webp) | [portrait](portrait-0.webp) | 5.699 (27) | 16.8 / 33.3 | 0 |
| Ember Sound | [grid](grid-1.webp) | [bend](turn-1.webp) | [portrait](portrait-1.webp) | 5.595 (25) | 16.7 / 33.3 | 0 |
| Glass Islands | [grid](grid-2.webp) | [bend](turn-2.webp) | [portrait](portrait-2.webp) | 6.343 (24) | 16.8 / 33.4 | 0 |
| Relay Heights | [grid](grid-3.webp) | [bend](turn-3.webp) | [portrait](portrait-3.webp) | 5.421 (25) | 16.8 / 66.6 | 1 |
| Tidal Vault | [grid](grid-4.webp) | [bend](turn-4.webp) | [portrait](portrait-4.webp) | 5.330 (25) | 16.8 / 50.0 | 0 |
| Aurora Knot | [grid](grid-5.webp) | [bend](turn-5.webp) | [portrait](portrait-5.webp) | 5.224 (30) | 16.8 / 33.4 | 0 |

[Quay drive](quay.webm) · [Showroom](garage.webp) · [Chromium measurements](chromium.txt) · [First-pass comparison](first-pass.txt)

[Cycles material sheet](parts.webp) · [Source wireframes](wire.webp). Parts are displayed at normalized sizes. The wireframes show the editable cages before beveling and runtime triangulation. To reproduce using Blender and Python with Pillow:

```sh
blender -b -t 8 --factory-startup --python-exit-code 1 -P assets/blender/circuit.py -P assets/blender/sheet.py -- /tmp/kart-sheet
python3 assets/blender/labels.py /tmp/kart-sheet
```

Chromium 158 on the development host, 844 × 390, seven bots, start to 140 m. Portrait is captured after timing. Median 59.88 FPS on every circuit. WebGL2 elapsed-time queries sample individual rendering callbacks asynchronously; they exclude browser composition and CPU work. Disjoint samples are discarded. Quay and Relay measured 5.591 and 5.317 ms on the first pass, respectively. Both grew by about 0.1 ms in this run. Traffic, resolution scaling, recording on track 0 and small sample counts limit conclusions. Other attempts saw spikes up to 100 ms. These measurements do not establish phone performance.

Quay rock submissions fell from 1,040 per frame to 67,128 / 250 = 269 on average (83,200 to ~21,481 triangles). Each bank is culled in groups of 16 using the active camera; shadow refreshes restore all instances. The original transforms and tints cost 79,040 additional CPU bytes on Quay. No additional draw or texture. The new non-indexed draw counter measures the candidate; the baseline count comes from the original unculled batch. Quay scenery requests took 6–12 ms each over loopback. Near and far binary meshes together use 1,556,274 bytes of GPU geometry excluding instance transforms and colors. Tint streams add 12 bytes per allocated instance per level. No new texture maps: the existing 512² asphalt tile (~1.33 MiB RGBA8 with mips) and sky panorama supply the extra samples.

## Reproduction

From the repository root with Blender 5.2.2 LTS and the project dependencies installed:

```sh
for script in blender/coupe blender/shore palms parking marina blender/waterfront blender/circuit; do
  blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/$script.py || exit 1
done
node --import tsx docs/blender/reviews/measure.mjs > docs/blender/reviews/geometry.csv
npm test
npm run build
```

Append `--python-expr "import bpy; bpy.ops.wm.save_as_mainfile(filepath='circuit-components.blend',compress=True)"` to the circuit generator for an editable library outside the shipped build. Exports use local coordinates before display spacing. All shapes and bakes are original. No new third-party content. Seeds: palm 82, scrub 91, granite 473, shore placement 193 + circuit index, asphalt 121 + index; other components use fixed profiles and deterministic placement. Repeated Blender exports matched SHA-256. With a disposable guest server as described in the [playbook](../../../T3.md), export `KART_URL` for its game URL and run:

```sh
SHORT=1 MESH_STATS=1 node tests/reality.mjs /tmp/kart-circuits
SMALL=1 SHORT=1 node tests/reality.mjs /tmp/kart-small
node --import tsx tests/mobile-layout.ts
node --import tsx tests/sun-browser.ts
```

## Assembly index

[Geometry CSV](../geometry.csv) measures local XYZ bounds in metres and attribute + index bytes per mesh before placement, excluding instance data, driver overhead and textures. Group rows sum their mesh templates. A shared buffer counted on separate rows is resident only once. The reflection reuses its boat. The mirrored and shadow passes can submit geometry again. Road, skyline, start and cues are assembled by the renderer; the CSV covers their component templates where applicable, not full scene totals.

| IDs | Implementation and placement |
|---|---|
| coupe, garage | `blender/coupe.py` → `canopy.ts`, `blender/circuit.py` → `components.ts`, `sports-car.ts`, `garage.ts`. Ground center, +Z nose. Race 4,156 / 1,048 triangles, one draw, 6,288 extra bytes for the distant index. Focus stays detailed; rivals switch around 40 px with hysteresis. Seats, visors, wheel, dashboard and separate glass only in showroom (4,504 triangles, two draws). Workshop kart shows helmet, visor and headgear. |
| pickup, van, trailer, marina | `parking.py`, `marina.py` and `blender/waterfront.py` → near and far `.bin` pairs. Quay bays use +Z forward; pier faces +Z, deck 1.5 m, waterline 0. Tire spray, metal edge lightening and tide staining share the ambient visibility bake. Switches: 47 px vehicles, 206 px pier. |
| palm, scrub | `palms.py` and `blender/waterfront.py` → paired binaries. Ground roots, rotated and varied footprint, height and tint across both levels. 92 / 29 px respectively. Same underlying near mesh per species. |
| shore, street, boat | `harbor.ts`, `blender/shore.py` → `shore.ts`, circuit parts. Wet band, drains, stops, curb, lamps, seats and bollards follow the inner quay. Sloop and cutter hulls are 9.7 m at local waterline origin; bowsprit increases cutter extent. Each fleet has one instanced draw plus projected reflection. |
| wheel, lighthouse | `worlds.ts`, world 0. Z rotation at local Y=22, 16 upright hangers on an 18 m radius. Piles under platform; fixed lantern island is `world-0-kit`. |
| terminal, glass_port, relay, turbine, observatory | `worlds.ts`, worlds 1–5. Moving pivots Y=29/19/26/31/13 m respectively: flare scale, radar yaw, restaurant yaw, blade roll and dish yaw with fixed tilt. Static shell, rotor and repeated shed kit stay separate. |
| bridge, lab, lodge | `districts.ts`, districts 3–5. Local axes follow `pose`; bearings, cable anchors, rooftop vents, dock boxes, balcony timber and snow caps merge with their buildings. |
| skyline, road, start | `view.ts`, `coast.ts`. Skyline and rail boxes share an instance buffer. Elevated shoulder and underside follow the 3 m road samples. Gantry origin is the starting pose; timing cells share its batch. |
| terrain, signs, tunnel | `coast.ts`. Headland strata, snow and foothills use vertex color. Direction panels, marker lamps, joint lines, portal collars and low wall staining follow the original route. |
| course_props | `models.ts` and `view.ts`: crane cabs on 1, spire bearings on 2. Existing clearance and bore exclusions. No workshop beacon placement on circuit 0. |
| shortcuts, gates, race_cues | `secret-routes.ts`, `models.ts`, `effects.ts`. Saddles and collars sample `borePose`; gate feet, clamps and valves use entry/exit transforms. Pickup core 44 triangles plus 200 for its ring, two instanced batches. `sun-gates.ts` and `lanes.ts` retain live masks and timing. |
| workshop | Retained `workshop.json` and source. Kart used by driver preview, tank by arena. Workshop palm has no active consumer; beacon branch is skipped by course placement. Arena batteries join the existing static batch. Tracer and trail stay procedural for readability. |

## Material decisions and open checks

References: [Blender Principled BSDF](https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/principled.html) and [Filament material model](https://google.github.io/filament/Filament.html#materialsystem). Material values are authored estimates, without measured samples from a specific car or marina. Glass and paint use the dielectric response (about 4% normal-incidence reflection); base roughness .13 and .31. Rubber .82, cedar .66, concrete .86. Alloy .34/.86 and steel .48/.72 roughness/metalness represent mixed exposed and oxidized surfaces. Component bevel dimensions in `circuit.py` are metres, e.g. 18 mm curb and 14 mm seat plank. The editable masters keep multiple segments; runtime castings use a single chamfer. The physical batches carry two normalized bytes per vertex. Distant static objects use baked color under cheaper lighting. The passing reflection is angular darkening from a nearby installation, without its exact image. Asphalt sheen is an approximation.

Validation: 150 unit tests, production build, integration suite, two phone viewport sizes in both orientations, all six sector races, mobile layout, Sun Run, LAN and online tunnel, garage and tank touch checks passed. The tank test uses the accessible labels of the existing SVG steering controls.

Remaining review: physical Android/iPhone, WebKit, independent visual comparison, inspection of every mount, calibrated material matching and full assembly turntables. Opening captures cannot verify every distant site or establish a score. No change to simulation, lane topology or network state.
