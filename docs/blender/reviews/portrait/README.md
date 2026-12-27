# Portrait steering and chase view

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
