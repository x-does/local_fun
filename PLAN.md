# Local Fun — delivery plan

Deployment contract: [CLOUD_O app handoff](../cloud-o/APP-HANDOFF.md). The existing `local_fun` schema and accounts are provisioned. The repository currently contains only project branding. This is a plan, not a deployment record.

## 1. Prove the hardest part first

Build a minimal playable kart circuit with TypeScript, Vite and a Node/Fastify backend. Use a shared fixed-step simulation, independent of graphics and networking. Run it in the host browser (laptop recommended, phone supported) for parties or on the backend for online rooms. Start with one game process per game container and in-memory rooms. Deliver the standalone kart game at `https://dev.xdoes.space/games/kart/` first. Leave the external launcher to its owner.

- Serve the game, assets, health endpoint, room API, join/watch URLs and WebSocket endpoint under a configurable public base URL. Generate QR links from that URL. Document the launch contract for the separate frontend, including the game identifier for code entry. No cross-game room directory required initially.
- Local: use HTTPS/WSS for loading, expiring invitations and WebRTC signaling. Connect each phone directly to the host via DataChannels. Require host approval, host candidates only, no STUN/TURN or server gameplay fallback. Reject uncertain paths and show actionable Wi-Fi troubleshooting. Keep signaling available for reconnects. Browser-only checks cannot prove physical LAN membership, including across VPNs.
- Online: send inputs and authoritative snapshots through WSS. Keep host permissions separate from simulation ownership. Reject invalid inputs, expire inactive rooms and rate-limit room creation and join attempts.
- Gate: test a laptop and phones on actual Wi-Fi, including iOS Safari and Android Chrome. Inspect selected candidate pairs and traffic, interrupt WAN after joining, test isolated Wi-Fi and off-network attempts, and verify online play separately. A same-machine test cannot establish LAN compatibility. Validate eight racers plus a non-playing host before release.

## 2. Make one race work end to end

- Add room code, QR/link invitations, guest identity, ready/start, reconnect tokens, results and rematch. The host can race or direct the broadcast; a spectator consumes no driver slot. End local sessions on host loss, without migration. Store the last race configuration locally before countdown; offer the returning host **Restart last race** from the grid with fresh invitations, no stale credentials or duplicated results. Transfer online room controls on owner departure and queue late racers for the next round.
- Render a 2.5D chase view on each device from a shared 2D track model. Add checkpoints, laps, collisions, drifting, boosts and original items. Start with one polished track, then expand after playtesting.
- Offer auto-accelerate, manual touch and calibrated tilt with permission handling and touch fallback. Support keyboard and standard gamepads on desktop. Save preferences locally.
- Start at 60 simulation ticks/s and 20–30 snapshots/s. Predict local motion, reconcile acknowledged inputs and interpolate opponents. Use disposable updates for motion and reliable events for results. Measure frame rate, latency and bandwidth with eight racers; tune on lower-end phones.
- Offer competitive racing without items and chaos racing with items, optional difficulty-adjustable bots within the eight slots, and guest play without sign-in. Run bots on the authority. Aim for three tracks after validating the first. Use original branding, art, music and effects, independent volume controls and English UI. Make the game installable as a PWA with manifest, assets and worker scoped to `/games/kart/`; bypass room, account and live endpoints. Test updates without interrupting races.

### Visual and performance direction

Reference: [Slopwater](https://games.tslop.org/slopwater/). Browser interaction covered movement, diving, sonar, hold-for-map and settings. The canvas reports Three.js; sampled frames show dark navy and blue-green tones with brighter teal on the map. Screenshot inspection was unavailable; these observations come from pixel sampling and interface text, not a full visual review.

- Prototype an original twilight coastal circuit: layered silhouettes and light fog for depth, luminous track edges and warm brake lights against cool shadows. Prioritize readable bends and racer silhouettes. Use restrained chase-camera easing, subtle speed feedback, reduced-motion mode, minimal HUD and an expanded map on demand. Keep steering immediate. Settings must not pause other players.
- Test a lightweight Three.js WebGL scene with flat track physics, low-poly scenery and sprite details before committing to the art pipeline. Use baked lighting, instancing, texture atlases, distance culling and capped render resolution. Avoid mandatory post-processing. If the mobile budget fails, simplify effects and use projected 2.5D sprites before adding content.
- Target 60 FPS on typical phones and laptops, stable 30 FPS on lower-end phones, initial transfer under 10 MB. Measure frame-time percentiles, input latency, memory and bandwidth over sustained eight-racer runs, including phone hosting, bots and TV mode. Offer adaptive/manual render scale and FPS display. Cut visual cost before simulation accuracy.

## 3. Broadcast the race

Prioritize the TV: add an automatic director following overtakes, close battles, leaders and finishes, with a map, standings and manual camera override. Keep the director independent of the player's personal camera.

Later, behind an opt-in flag, publish one state and camera feed from the local host to a read-only server relay. Online rooms publish from the server. Remote browsers render the same shots with a short buffer. Use a separate revocable watch token and drop stale updates for slow viewers. Set the viewer cap after load testing. Before enabling, verify viewers cannot submit inputs or take racer slots and relay failure does not stall the race.

## 4. Integrate CLOUD_O storage

- Start with anonymous device profiles and room standings. Add optional self-hosted accounts alongside guest play, with unique usernames, Argon2id password hashes, rate-limited login, revocable sessions in secure HttpOnly cookies and CSRF protection. Support logout and account deletion. Keep guest preferences on-device until explicitly linked.
- Persist profiles, race history, statistics, track records and achievements. Keep live inputs, snapshots, signaling and spectator feeds out of MySQL. Separate local/unverified history from server-validated online results. Only the online authority can submit global rankings, partitioned by game, track and ruleset. Never promote imported guest or LAN scores to global records.
- For persistence, use a backend-only MySQL driver supporting TLS 1.3 and `caching_sha2_password`. Explicitly require TLS, verify server identity with the matching CA/certificate when available, and fail closed on plaintext. Use `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Limit the pool to five per backend initially and budget across games. Use disposable local MySQL off-VM.
- Use versioned migrations and game-scoped tables in `local_fun`. Write once per finished race with a unique race ID; keep writes off the simulation loop. Test duplicate completion, expiry, DB outage and runtime privileges. The 50 GiB allocation is shared across apps and daily backups are retained for only one day.

## 5. Package, validate and release

1. Provide Docker Compose, a versioned release image per game, an Nginx route template and a rollback runbook. Self-host assets, audio, authentication and services. Deployment of Kart on `oracle_prod` is authorized for the implementation phase. Check DNS, certificate, VM architecture, deployment directory, existing routes and a free loopback port. Redirect `/games/kart` to `/games/kart/` and test nested paths. From HP the authorized connection is `ssh -F ~/.config/oracle-ssh/config oracle-prod` over Tailscale.
2. On `oracle_prod`, bind the game only to `127.0.0.1:<available-port>`. Publish HTTPS via Nginx with WebSocket upgrades, heartbeat-compatible timeouts and consistent path handling. Validate configuration before reload. Never expose MySQL or proxy local race packets.
3. If persistence is enabled, mount settings via Compose `env_file` under `/root/.config/cloud-o/apps/local_fun/`: `runtime.env` only for the backend and `migrate.env` only for the one-shot migration profile using the same image. Never put values in Git, logs, images or the client. Use additive migrations; run `sudo docker compose run --rm migrate` before `sudo docker compose up -d backend`. Stop on migration failure.
4. Verify health, a DB-backed request when enabled, invitations, deep links, WebSocket upgrade and reconnection both on loopback and through the public route. Test local and online races and watch-link revocation. Keep the previous image and Nginx configuration for rollback. Record real-device checks still outstanding rather than treating simulated clients as hardware validation.

## 6. Release gates and second game

- Future implementation only: direct commits and pushes to `main` are authorized after high-confidence testing. Require type checks, production builds, simulation and protocol tests, multi-client race/reconnect tests, auth and migration checks, real-device LAN and performance evidence, and a container test behind the intended proxy prefix. Record evidence and blockers; defer push/release if critical checks cannot be completed. Smoke-test after deployment and roll back on regressions.
- After Kart is polished and deployed, prove reuse with a second playable standalone game. Default: a compact top-down tank arena using the same lobby, controls, authority choices, spectator and account packages, with its own image and tests. No launcher work. Keep the second game local until a public route is assigned.
