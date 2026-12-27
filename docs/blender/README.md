# Blender production brief · Local Fun

**Playable implementation:** [six-circuit review, captures and costs](reviews/circuits/README.md) · [geometry inventory](reviews/geometry.csv) · [first Moonlit Quay pass](reviews/quay/README.md). The production brief below describes the original baseline and review targets.

## Start here in a new Blender thread

> Take over this PR's head in an isolated worktree. Read this brief, the [asset register](assets.csv), [project instructions](../../AGENTS.md), [playbook](../T3.md), [contribution rules](../../CONTRIBUTING.md) and [race evidence](../reality/README.md). Build original, high-resolution Blender masters and optimized in-game versions for the full asset register. Start with the Moonlit Quay scene below. Run Blender, export, integrate, drive the game and compare captures before proceeding through the remaining tracks. Keep a reproducible source for every mesh. Update the register and this PR as you go. Preserve gameplay and customization. Do not merge or deploy to production.

This handoff starts from [PR #9](https://github.com/x-does/local_fun/pull/9) at `ce03862758bedae5c08d8f1db7667c0a7f41abb2`, related to [issue #8](https://github.com/x-does/local_fun/issues/8). Check the PR head, base and outstanding changes before editing. If #9 has since merged, compare against updated `origin/main` and retarget after verifying the diff contains only this follow-up. Keep the shared checkout and #9's preview untouched.

## Visual target and first deliverable

![Baseline racing view](../reality/turn-0.png)

Use the [opening grid](../reality/grid-0.png), [portrait view](../reality/portrait-0.png), [race clip](../reality/after.mp4), [WebKit](../reality/webkit.png) and [all six circuits](../reality/README.md) as the baseline. Compare with [coastal daylight](https://pbs.twimg.com/amplify_video_thumb/2124521226182033408/img/qDGEur1aRMiz9Hiu.jpg?name=large), [night lighting](https://evannex.com/cdn/shop/articles/Tesla-Reality-View-AI-Renders_1200x1200.jpg?v=1796149766) and [V15 motion](https://www.youtube.com/watch?v=eNBqkc7V1nU). Treat these as visual references only. The original Shelter Island Drive photo is private and is not included. If available, inspect it locally. Otherwise use this description:

Elevated rear view at sunset. Silver glass-roof car centered about 68% down the landscape screen, roughly 8% of its width. High horizon, warm low sun, natural asphalt, vehicles and palms on the left, seawall and sailboats on the right. A short blue guide leaves the nose. Keep speed at upper left and charcoal controls below the driving line readable. Aim for realistic scale and light, with enough contrast to spot rivals, hazards and shortcuts at speed. No branded badges, copied meshes, extracted textures or third-party footage in game assets.

**First milestone:** deliver a playable launch through the first bend (~140 m) with a new coupe, one varied parking bay, palms, planted curb, rock wall, moored boat and clubhouse. Compare the same camera and route before/after. Show a close-up and a race-sized crop of the roof, rear lamps, wheel contact and pier supports. Verify reflections move with the camera. Fix floating geometry, repeated silhouettes, sparkling edges and material seams before scaling up. Do not substitute offline renders for in-game evidence.

## Authoring and delivery

1. Use Blender 5.2.2 LTS as the known baseline. Work in metres at unit scale 1. Blender is Z-up. Use local −Y forward for new vehicle masters; convert `(x,y,z)` to `(x,z,-y)` for Three.js, including normals. Convert once. Apply scale and rotation, preserve intentional pivot origins and verify winding. Vehicle origin is ground center, tires at Y=0, nose +Z. Architecture faces +Z; pier waterline Y=0, deck Y=1.5. Keep wheel hubs, rotating dishes, turbines and lights as named pivots where animated. Verify existing transforms before replacing anything.
2. Use stable IDs from the register. Suggested collections: `source`, `high`, `lod0`, `lod1`, `lod2`, `collision_reference`, `preview`. Keep editable bevels, curves and subdivisions in the master. Use real panel gaps, glass thickness, tire profiles, roof drainage, weathering at water level, branches and irregular leaf silhouettes. Build multiple modular variants, including end caps, for repeated scenery. Test mirrored instances for reversed normals. Keep baked shadows off moving parts.
3. Keep a deterministic `assets/blender/<id>.py` generator or an editable `.blend` with a headless export script, pinned seeds, relative dependencies and rebuild instructions. Save high-resolution work outside the web bundle. If too large for Git, commit a reproducible generator or an approved durable source link with checksum and access instructions. No machine-only paths, autosaves, caches, secrets or unapproved hosting. Record provenance and licenses for any dependencies.
4. Author physically based materials in the master. Separate paint, glass, rubber, polished metal, emitter and dirt masks. Use high-resolution bakes where useful (suggested 4K master, up to 8K for detailed atlases). Base color is sRGB; normals, AO, roughness and metallic data are linear. Inspect UV padding at reduced mip levels. Retain the game's dynamic sky and water lighting. Avoid baking a fixed sky into glass or multiplying sunlight twice.
5. Export decimated, retopologized game meshes with preserved silhouette, split normals and material boundaries. Proposed starting budgets, subject to profiling: hero 12k/5k/1.5k triangles, parked vehicle 5k/2k/500, clubhouse 15k/6k/1.5k, palm 2.7k/900/200, scrub 900/300/80. These are near/mid/far targets, not existing engine capabilities. Choose LOD by projected size with hysteresis per camera. Batch repeated parts; retain a low-cost fallback. Avoid shipping raw master textures. Report actual triangles, draws, bytes, decoded memory and load times against baseline.

### Review package for each asset

For each register ID, add a record under `docs/blender/reviews/<id>.md` with source and output paths, exact rebuild command, Blender version, seed, material slots, dimensions, pivot axes, placement sites, triangle and byte counts per LOD, screenshots and known issues. Split grouped rows into individual records as needed. Advance `status` through `modeled`, `exported`, `integrated` and `verified` only when the corresponding evidence exists. Mark unused legacy items `retained` with the reason. Search for additional mesh constructors and workshop consumers before declaring coverage complete.

For consistent offline comparisons, use a neutral gray floor, area key, fill and rim, a 50 mm camera, and front, rear, side and three-quarter views at 2048 × 2048. Add a low warm sun pass matching the driving scene. Use Cycles with denoising for the master sheet and an unlit wireframe for topology. Save lossless masters locally and commit compact review images. For vehicles also include a rear chase view with a contrasting object reflected in the glass. Show LOD transitions at race speed in the actual game.

### Existing runtime contracts

- [Scenery decoder and placement](../../waterfront.ts), [geometry tests](../../tests/waterfront.test.ts): little-endian `uint32 vertexCount, indexCount`, then contiguous XYZ float32 positions, XYZ float32 unit normals, RGB uint8 sRGB colors, zero padding to a 4-byte boundary, uint16 triangle indices. Index offset `8 + 4*ceil(27*vertexCount/4)`. Maximum 65,535 vertices per mesh. Keep valid indices, finite values, nonzero triangle area and exact byte length. One vertex-color material per batch. Existing files are loaded via Vite; keep names stable for replacements. Verify the served build actually fetches them.
- **There are no UVs, tangents, texture slots, animation tracks or LOD tables in that binary format.** Preview PBR in Blender; bake restrained AO and albedo to vertex colors for the current path. If textured runtime assets are necessary, first implement and test a separate versioned loader or GLB path with UVs, tangents, color-space rules, compressed textures, fallback, cancellation and GPU disposal. Keep existing files readable. Measure shader and bandwidth costs before expanding it.
- [Coupe](../../sports-car.ts), [model assembly](../../models.ts), [garage options](../../designs.ts), [renderer](../../view.ts): the first vehicle child is an indexed vertex-colored Phong mesh used by the reflection and follower-fade code. Keep that contract or migrate every consumer and test it. Preserve all 729 paint/wing/stripe/helmet/visor/headgear combinations and opponent colors. Use modular parts or masks, never 729 duplicate cars. Retain boost and brake cues. The legacy [workshop](../../assets/workshop.py) exports a different JSON format. Check active callers before replacing legacy models.
- [Road and terrain](../../coast.ts), [worlds](../../worlds.ts), [districts](../../districts.ts), [harbor](../../harbor.ts): keep procedural placement, lane topology and water shaders. Fit modules to `pose`, `point`, `elevation` and `besideBore`. Check full bounds against adjacent bends, elevated roads and secret paths. Keep animated parts separate from static baked batches. Maintain reflection layer 1 for appropriate scenery, static shadow invalidation and split-camera culling. Never change collision, race logic, network snapshots or track lengths to fit art.
- [Guide](../../drive-guide.ts), [effects](../../effects.ts), [Sun Run](../../sun-gates.ts), [cup lanes](../../lanes.ts) and [secret routes](../../secret-routes.ts) depend on live state. Replace solid housings, supports and trim; retain dynamic guidance, timing, masks, player visibility and readable cues. Sky, fog, wave animation, HUD and menus stay renderer/UI responsibilities.

## Rebuild and verify

Run from the isolated repo root, with Node 22.12+, Chromium and Blender on PATH. The following reproduce **existing** inputs. Save outstanding edits first; generators overwrite their outputs. Use the same command convention for new scripts. Do not regenerate the legacy workshop casually: its script can overwrite the `.blend`.

```sh
blender --version
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/marina.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/parking.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P assets/palms.py
git diff --stat -- assets
npm ci
node --import tsx --test tests/waterfront.test.ts tests/presentation.test.ts
npm test
npm run build
```

Regenerate twice and compare hashes. Extend tests for every new exporter, dimensions, unit normals, degenerate faces, anchor alignment, LOD transitions, missing assets and all design variants. Verify loading, disposal and round changes. Run `bash tests/integration.sh` only with loopback port 13100 free. Use the [local server instructions](../T3.md) on a free port, then in another terminal:

```sh
export KART_URL=http://127.0.0.1:13651/games/kart/
node tests/reality.mjs /tmp/kart-blender-candidate
node --import tsx tests/mobile-layout.ts
node --import tsx tests/sun-browser.ts
```

Match the actual server port. Measure replay separately from other suites. Repeat on the unchanged baseline under identical conditions. Report median FPS, p95 and worst frame intervals, counts above 50 ms, first-load transfer and texture memory. Target sustained 30 FPS or better on older phones and 60 where supported. Test physical Android Chrome and iPhone Safari, portrait and landscape, LAN, online, split screen, touch steering plus independent drift release. Use only a slot assigned to this PR. Mark unavailable checks explicitly.

**Completion:** attach neutral turntables, wireframes, material sheets, in-game grid, all six turns and portraits, WebKit and matched race footage. Include dimensions, pivot, source, export, LOD costs and tests per register row. Request a fresh independent V15 comparison without prior scores, targeting 9/10. Ask for concrete findings on scale, motion, materials, road readability and phone clarity. Track visual scoring separately from code approval. Require passing CI, independent review and resolved blockers before merge.
