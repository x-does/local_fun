# Moonlit Quay · first 140 m

| PR 10 at `704dcb0` | First Blender pass |
|---|---|
| [Drive](before.webm) | [Drive](after.webm) |
| ![Grid before](before-grid.webp) | ![Grid after](after-grid.webp) |
| ![Bend before](before-turn.webp) | ![Bend after](after-turn.webp) |
| [Portrait before](before-portrait.webp) | [Portrait after](after-portrait.webp) |

Chromium 158, 844 × 390, seven bots, same chase camera and touch script. The route and capture triggers match; traffic and steering varied (2.40 vs 0.95 m lateral position at the turn). Portrait is a rotation after the bend. These are local guest races. The videos and review images stay outside the Vite bundle.

## Rebuild

Original procedural sources, Blender 5.2.2 LTS. Run at repository root:

```sh
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/blender/coupe.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/blender/shore.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/blender/waterfront.py
npm run build
```

The first command also works interactively without `-b` for editing the canopy. The Blender subdivision and 4 mm thickness modifiers stay offline. All eight exports reproduced identical SHA-256 hashes on a second run. Keep the existing near meshes from `assets/{marina,parking,palms}.py` alongside these outputs.

* **coupe** — `assets/canopy.ts` supplies the upper profile to `sports-car.ts`. Pearl paint, seal and smoked glass use the existing panorama and live view vector. Ground center, +Z nose, 2.20 × 1.49 × 4.085 m stock, 2.54 m wheelbase. Stock 3,936/1,048 triangles. The additional index costs 6,288 bytes per stock car; both levels share attributes and one Phong draw. Preserve full detail for the focused driver and switch rivals around 40 px width. No added textures or reflection pass. The rest of the car still uses procedural geometry. Passing scenery reflections, interior and brake hardware remain open.
* **shore** — `assets/shore.ts`, seed 473. One 80-triangle fractured stone with tilted upper plane, varied rotations, clusters of taller stones and darkened bases. Same triangle count as the prior template. `harbor.ts` scales the centered template to each site on both coasts. Curb, drainage and wall modules remain open.
* **waterfront** — `assets/<id>-far.bin` uses the existing pier and plant bakers, seed 91 for scrub. Ground roots and parking centers at Y=0, vehicle nose/tow end +Z. Pier faces +Z, waterline 0, deck 1.5 m. The distant version keeps roof tiers, contrasting awnings, pilings, hull stripes and masts. Blades and broad palm ribbons replace individual leaflets. Vertex colors carry ambient occlusion; each visible level uses one instanced Lambert draw per type per pass. The moored pair belongs to the marina; free-standing sailboats remain unchanged.

| ID | Far XYZ m | Near / far triangles | Far file bytes | Far GPU attribute + index bytes | Switch diameter px |
|---|---|---:|---:|---:|---:|
| marina | 39.30 × 19 × 20.26 | 12468 / 1085 | 57578 | 63240 | 206 |
| pickup | 2.04 × 1.85 × 5 | 4948 / 400 | 18608 | 20400 | 47 |
| van | 2.04 × 2.04 × 5 | 4612 / 400 | 18608 | 20400 | 47 |
| trailer | 2.04 × 1.38 × 5.20 | 3640 / 280 | 13784 | 15120 | 47 |
| palm | 6.29 × 11 × 6.34 | 2696 / 180 | 6596 | 7200 | 92 |
| scrub | 3 × 1.30 × 1.50 | 843 / 72 | 3680 | 4032 | 29 |

The selection uses viewport height, vertical projection and eye-space depth per seat. Start loading close detail at 80% of threshold; enter at 108%, exit below 86%. A failed fetch keeps the available level. Each seat retains separate history even though the renderer shares a camera. The distant files total 118,854 bytes. Vite inlines scrub; the other five add 115,174 bytes of binary requests when all levels load. Linear RGB16 reduces total scenery GPU buffer payload from 1,676,010 to 1,556,274 bytes including both levels (30 bytes/vertex + 2/index). This excludes transforms, driver allocation, CPU copies and car geometry. Instance matrix storage can increase by 64 bytes per placement. No new texture memory.

## Replay cost

Use the [local server instructions](../../../T3.md) for each build. Use the candidate's test runner for both servers:

```sh
KART_URL=http://127.0.0.1:13724/games/kart/ TRACKS=0 SHORT=1 MESH_STATS=1 node tests/reality.mjs /tmp/quay-run
```

One run each. The opt-in WebGL counter groups indexed instanced draws by triangle count across passes, including water reflections. Sum `triangles × instances` for the table's counts and divide by animation frames. This is an estimate specific to this scene: unrelated meshes with identical counts would also be included. Both 400-triangle vehicles share a bucket.

| Grid to bend | Before | After |
|---|---:|---:|
| Animation frames | 232 | 249 |
| Estimated waterfront triangles/frame | 116,440 | 49,143 |
| Estimated waterfront draws/frame | 6.47 | 9.97 |
| Median FPS | 59.88 | 59.88 |
| p95 / worst interval ms | 16.7 / 16.8 | 16.7 / 33.3 |
| Intervals over 50 ms | 0 | 0 |
| Individual binary fetch duration ms, loopback | 23–37 | 7–21 |

All six near assets loaded during the run. The trade is fewer submitted triangles and smaller vertex buffers for extra draws and download bytes. The replay measures frame pacing; GPU time and real phone performance remain unmeasured. Check actual iOS and Android hardware, close-ups, transitions at 667 × 375, and independent visual review before finalizing these thresholds.
