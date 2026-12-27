# Portrait steering and chase view

## Camera and control recheck

Add `FRAMING=1` to the full-lap command below for additional screenshots. These runs include readback stalls and are separate from the timing comparison at `dff4a3a`. The camera now eases below the portal lip until the trailing eye clears the roof. Check the car, road and guide at each exit: [Quay](exit-0.webp), [Ember](exit-1.webp), [Glass](exit-2.webp), [Relay](exit-3.webp), [Tidal](exit-4.webp), [Aurora](exit-5.webp). Also check the [Glass bend](bend-2.webp) and [Relay crest](crest-3.webp).

The updated replay sends neutral samples through launch, checks the outbound drift command separately from charge in race snapshots and verifies neutral on the first sample after signal loss. The following sample must steer from the new center. The touch test exercises out-of-order permission responses and a rotation without subsequent readings.

## Full-lap follow-up

Run `KART_URL=http://127.0.0.1:13726/games/kart/ TILT=1 FULL_LAP=1 node tests/reality.mjs /tmp/opencode/lap` on a disposable guest server. One 900 m lap per circuit, seven bots, Chromium 158, 390 × 844 CSS pixels. All six ended at 585 × 1266 rendering resolution. After timing, the harness rotates, checks right steering from landscape beta, waits for stale input to neutralize, then checks left steering on recovery. Physical sensor cadence and WebKit remain untested.

| Circuit | Median / p95 GPU ms | p95 / max frame ms | Frames >50 ms | Peak submitted triangles |
|---|---:|---:|---:|---:|
| Moonlit Quay | 5.56 / 9.85 | 16.8 / 16.8 | 0 | 402,412 |
| Ember Sound | 5.69 / 7.03 | 16.7 / 33.4 | 0 | 336,610 |
| Glass Islands | 5.73 / 7.88 | 16.7 / 66.6 | 1 | 376,700 |
| Relay Heights | 5.66 / 7.97 | 16.8 / 66.6 | 1 | 98,852 |
| Tidal Vault | 5.80 / 7.81 | 16.7 / 100.0 | 1 | 92,570 |
| Aurora Knot | 5.72 / 7.23 | 16.8 / 66.7 | 1 | 94,554 |

[Before](lap-before.txt) at `83a2b1a` and [after](lap-after.txt) use the same extended harness. Uploading only the active waterfront matrix and tint ranges reduced total `ARRAY_BUFFER` subdata bytes per frame from 25,167 to 16,313 on Quay and 28,422 to 17,167 on Ember. This counter includes other dynamic geometry and excludes initial allocations. Peaks count triangle submissions across passes in one animation frame. Timing varies with traffic and recording. The four stalls warrant profiling on phones; the counters do not identify their cause.

## Original short runs

Chromium 158, 390 × 844, seven bots, first 140 m. Run `KART_URL=http://127.0.0.1:13726/games/kart/ TILT=1 SHORT=1 MESH_STATS=1 node tests/reality.mjs /tmp/opencode/portrait` against a disposable guest server. The harness injects orientation events, holds the touch drift button, checks steering in server snapshots, then rotates to landscape after timing.

| Circuit | Drift | Bend | Median GPU ms (samples) | p95 / max frame ms |
|---|---|---|---:|---:|
| Moonlit Quay | [drift](portrait-drift-0.webp) | [bend](portrait-turn-0.webp) | 5.209 (30) | 16.8 / 33.4 |
| Ember Sound | [drift](portrait-drift-1.webp) | [bend](portrait-turn-1.webp) | 5.604 (28) | 16.8 / 50.0 |
| Glass Islands | [drift](portrait-drift-2.webp) | [bend](portrait-turn-2.webp) | 5.559 (27) | 16.8 / 33.3 |
| Relay Heights | [drift](portrait-drift-3.webp) | [bend](portrait-turn-3.webp) | 5.561 (26) | 16.7 / 33.4 |
| Tidal Vault | [drift](portrait-drift-4.webp) | [bend](portrait-turn-4.webp) | 5.256 (28) | 16.8 / 33.3 |
| Aurora Knot | [drift](portrait-drift-5.webp) | [bend](portrait-turn-5.webp) | 5.452 (33) | 16.8 / 16.8 |

[Timing log](portrait.txt) · [5a95840 baseline](baseline.txt) · Quay [drift](baseline-drift-0.webp) / [bend](baseline-turn-0.webp) · Relay [drift](baseline-drift-3.webp) / [bend](baseline-turn-3.webp).

All six runs had median 59.88 FPS. Quay and Relay baseline GPU medians were 5.324 and 5.524 ms. The differences are within observed run-to-run variation. Timer queries cover rendering on the development host; traffic, video capture on Quay and adaptive resolution affect timing. Physical sensor latency, WebKit and sustained phone performance still need device tests.

The [geometry inventory](../geometry.csv) measures 4,268 stock near triangles (+112, +4,092 bytes), 1,048 distant triangles and 4,728 in the showroom. Rolled exhaust lips use eight segments per outlet in races and sixteen in the showroom. The distant index skips both lips and shares the near attributes. Boost uses one additive draw per boosted car, down from four, and fades over its final nine ticks. The two tire strips share one draw with up to 56 triangles and 2,016 bytes of geometry. Reduced motion disables the marks, bend anticipation and plume oscillation.
