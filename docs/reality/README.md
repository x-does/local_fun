# Race presentation checks

## Visual references and scope

The Shelter Island Drive photo supplied for this review shows the vehicle about 8% of the screen width, with a high view over the roof, a short blue path, speed at the top left and dark controls below the driving line. See also [Tesla’s V15 demo](https://www.youtube.com/watch?v=eNBqkc7V1nU), [marina and parking footage](https://www.notateslaapp.com/news/5073/most-impressive-fsd-v15-visualizations-garage-parking-lot-weather-more-videos) and [the city drive](https://evannex.com/blogs/news/watch-fsd-v15s-mind-bending-tesla-reality-view-in-action).

Moonlit Quay is the closest comparison. Look for parking bays, a rock seawall, moored boats, sun reflections, lane paint and the position of the car against the horizon. The remaining courses keep their race-specific landmarks, palettes and shortcuts. The road follows the existing simulation. The blue strip projects the current lane around the bend and eases back inside the road from the shoulder. It gives no steering assistance. Close followers fade directly behind the player at speed and stay opaque at launch. Cars alongside keep their full contrast.

Blender scripts in `assets/` generate the yacht club, parked pickup, van, trailer, palm and scrub meshes. The renderer builds the coupe, road, rocks, lamps, sailboats and waves. The home illustration and sky texture are original generated images. The game uses a stylized 3D world; it has no live camera feed or vehicle automation. Touch controls, race position, minimap and drift gauge occupy the space used for other functions on the vehicle display.

Following [MDN’s WebGL performance guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), the renderer reuses geometry, batches surface shading and reduces the drawing buffer under load. Auto resolution can spend spare capacity on edge quality up to 1.5× on small screens. The 320 × 192 water reflection pass skips split screen and reduced resolution. Static shadows refresh when scenery loads. The manual resolution settings remain available.

## Test PR #9 on a phone

1. Open the [protected test dashboard](https://dev.xdoes.space/games/kart-dev/) using a tester login. Choose **Play** only on the row for PR #9 matching the latest PR commit. Check the first eight characters in Settings. If they differ, the old build is still running.
2. Select Moonlit Quay, seven bots and Adaptive resolution. Enable Show FPS. Check launch, the first bend and three laps in landscape and portrait. Hold steer and drift together, release drift first and verify steering continues. Check the blue path, car visibility, boost, pickups and shortcuts.
3. Check all remaining circuits, especially the crest and guardrails on Relay Heights, Tidal Vault and Aurora Knot. Try local split screen and join an online room from a second device on the same slot.
4. Record phone, OS, browser, orientation, build ID, sustained FPS and any stutter, clipping or missed input. Exclude login details and room codes from footage. Close all test tabs when done so the slot can update.

## Replay the comparison

Use a disposable local guest server following [the playbook](../T3.md). Against both the build from 5854a11 and the candidate, run this revision's test from the repository root.

```sh
KART_URL=http://127.0.0.1:13651/games/kart/ node tests/reality.mjs /tmp/kart-candidate
```

The test uses the touch pad with seven bots in an online guest room. It captures the grid, steers while drifting from 58 to 95 m on each lap and corrects toward the center using server snapshots. It checks drift charge and item activation. Animation frame intervals are sampled from countdown through 140 m, then to 900, 1800 and 2670 m. It reports mean FPS, p95 and peak interval in milliseconds, and counts gaps over 50 ms. This measures callback cadence, which can differ from GPU presentation. Traffic, individual items, and host load can vary. The other five tracks get a short run in both orientations. Set TRACKS=0 for the measured circuit alone or SHORT=1 for captures only. Full local recordings include lobby details. Share only race excerpts.

## Physical checks still needed

Use a Pixel 3a with Android Chrome and an iPhone 8 with iOS Safari. Record the actual OS build, browser version, display orientation and battery state before each run. On the same device and network, start with a cool phone and repeat the above grid, corner and three laps on each build with Adaptive enabled. Turn on Show FPS, record the screen, and log sustained FPS and worst frame intervals per lap. Check the road through the pack, fast turns, touch reach, close passes, and the other five circuits in both orientations. Target steady 30 FPS or better, with 60 where supported. No hardware results have been collected yet.

## Desktop evidence

Chromium 158.0.8127.107, 844 × 390 touch viewport, Linux HP ProDesk. The measured candidate is 3e6aad5. At 140 m the original and updated vehicles were 0.29 m and 0.66 m from the centerline respectively. Screen capture was enabled on both runs. The candidate ran separately from other browser suites. These results establish desktop behavior only.

| Segment | Original FPS | Updated FPS | Original peak ms | Updated peak ms |
| --- | ---: | ---: | ---: | ---: |
| Countdown–140 m | 60.0 | 59.9 | 16.8 | 33.3 |
| 140–900 m | 60.0 | 59.9 | 16.8 | 33.4 |
| 900–1800 m | 60.0 | 60.0 | 16.8 | 33.3 |
| 1800–2670 m | 60.0 | 59.6 | 33.4 | 83.3 |

P95 was 16.7–16.8 ms on both builds. The candidate had two intervals over 50 ms. The [original clip](before.mp4) and [updated clip](after.mp4) show the opening pass and first turn. Video encoding has its own cadence.

During countdown, the candidate also checks that a synthetic pointerup for drift leaves steering captured and active after two emulated touches. This covers the event handler; physical independent thumb release still needs a device check.

[Home](home.png) · [Circuit selection](setup.png) · [Settings](settings.png) · [Starting grid](grid-0.png) · [Phone portrait](portrait.png)

| Circuit | Landscape | Portrait |
| --- | --- | --- |
| Moonlit Quay | [Bend](turn-0.png) | [Approach](portrait-0.png) |
| Ember Sound | [Bend](turn-1.png) | [Approach](portrait-1.png) |
| Glass Islands | [Bend](turn-2.png) | [Approach](portrait-2.png) |
| Relay Heights | [Bend](turn-3.png) | [Approach](portrait-3.png) |
| Tidal Vault | [Bend](turn-4.png) | [Approach](portrait-4.png) |
| Aurora Knot | [Bend](turn-5.png) | [Approach](portrait-5.png) |

[Desktop WebKit 27.2, Aurora Knot](webkit.png) was also exercised with touch emulation and a landscape rotation. This is separate from the physical Safari check.
