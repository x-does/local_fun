# Race presentation checks

The reference is [Tesla’s driving visualization](https://www.tesla.com/ownersmanual/model3/en_us/GUID-2CB60804-9CEA-4F4B-8B04-09B991368DC5.html). The decisions here prioritize the road and nearby vehicles. A soft blue center band shows the next bend. It gives no steering assistance and does not change item lanes, road limits or shortcuts. The chase camera filters lateral swing only. Timing and physics remain on the existing simulation clock.

Following [MDN’s WebGL performance guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), the renderer reuses geometry, batches surface shading and reduces the drawing buffer under load. Auto resolution can spend spare capacity on edge quality up to 1.5× on small screens. At low scale it drops reflected light under karts while retaining contact shadows, boundaries and race cues. The manual resolution settings remain available.

## Replay the comparison

Use a disposable local guest server following [the playbook](../T3.md). Against both the build from 5854a11 and the candidate, run this revision's test from the repository root.

```sh
KART_URL=http://127.0.0.1:13651/games/kart/ node tests/reality.mjs /tmp/kart-candidate
```

The test holds acceleration on Moonlit Quay with seven bots in an online guest room, captures the grid and first bend, then samples browser animation frame intervals for three segments (140–900, 900–1800 and 1800–2670 m). It reports mean FPS, p95 and peak interval in milliseconds, and counts gaps over 50 ms. This measures callback cadence, which can differ from GPU presentation. Traffic, individual items, and host load can vary. The other five tracks get a short run in both orientations. Set TRACKS=0 for the measured circuit alone or SHORT=1 for captures only. Full local recordings include lobby details. Share only race excerpts.

## Physical checks still needed

Use a Pixel 3a with Android Chrome and an iPhone 8 with iOS Safari. Record the actual OS build, browser version, display orientation and battery state before each run. On the same device and network, start with a cool phone and repeat the above grid, corner and three laps on each build with Adaptive enabled. Turn on Show FPS, record the screen, and log sustained FPS and worst frame intervals per lap. Check the road through the pack, fast turns, touch reach, close passes, and the other five circuits in both orientations. Target steady 30 FPS or better, with 60 where supported. No hardware results have been collected yet.
