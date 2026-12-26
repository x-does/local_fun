<img src="assets/icon.svg" width="64" height="64" alt="">

# Tideway / local_fun

Two standalone games share a TypeScript simulation, lobby, browser controls and networking. Use Node 22.12+ and `npm ci`, `npm run build`, `npm start`. Open `http://127.0.0.1:3000/games/kart/`. Run `GAME=tanks PORT=3001 npm start` for Basin Blitz on `/games/tanks/`. Rebuild after client edits. Guests need no DB. No third-party game servers, CDN or TURN service.

### Vehicle and scenery workshop

Edit `assets/workshop.blend` in Blender 5.2. Keep the four collection names and their `origin_x` offsets. Use one material per mesh, named `paint` for player colors or six hexadecimal digits for fixed colors. From the repository root, export the saved scene and rebuild:

```sh
blender -b assets/workshop.blend --python-exit-code 1 -P assets/workshop.py -- --export-only
npm run build
```

The client uses `assets/workshop.json`. Running `blender -b --factory-startup --python-exit-code 1 -P assets/workshop.py` **regenerates both files**, replacing manual Blender edits. Music and effects are synthesized locally in `audio.ts`.

### Public races in Night Circuit

Choose **Public lobby** to see open grids. **Auto join** picks a random open grid or creates one on a random circuit. You can also select a circuit and open your own public room. Your nickname is visible to other drivers in the room. Each race runs for one lap with items. The server starts after at most 25 seconds, shortening the remaining wait to 10 seconds when another player joins. Bots fill vacant seats. Use **Race bots now** while alone to skip the countdown, or **Solo vs bots** from the home screen to play privately.

Only waiting public rooms appear in the directory. Test on an empty local server with `KART_URL=http://127.0.0.1:3000/games/kart/ npx tsx tests/public-browser.ts`.

### Invite rooms and controls

Create a room, choose LAN or online, share the QR/link and approve LAN peers. Switch the host to Spectate for the TV. Non-host drivers press Ready. Use arrows/WASD, Space for drift, E for a pickup or tank fire. Drift for half a second and release to boost. M expands the map. Phone tilt needs HTTPS and permission. In LAN mode keep the host tab foregrounded. A direct host-candidate pair is required but cannot prove physical LAN membership. Rooms expire after four hours. `WATCH=1` enables experimental remote links; leave off until tested on the deployment network.

Refresh to reconnect, or use **Rejoin** in the same browser within one minute of disconnecting. Online play continues on the server. LAN hosts save a local checkpoint every two seconds and on page exit; the host must return before LAN play can resume. **Leave room** gives up your seat. In Settings the host can restart the current race with its original grid, or end the race and Cup for everyone without changing the invite code.

## Two drivers on one screen

Host a Kart room, stay in Play mode and choose **Split screen** beside Copy invite. Name the second driver, assign controllers, and press **Add second driver**. Player 1 uses WASD, Space and E; Player 2 uses the arrows, Right Shift and Enter. A single gamepad defaults to Player 2. Choose two controllers to use one each (stick, triggers, A and X). The second driver uses a grid slot, shares the host's Cup vote and races independently. Remote players keep their full-screen cameras. Return to the lobby to remove Player 2 before switching to spectator mode.

## Party Cup

Host a race → Race format → Party Cup (3 or 5 races). Pick host decisions or 25-second driver votes. Optional lap breaks freeze the field as the leader crosses the line and resume with a two-second countdown. Between races, the next grid launches directly with the same drivers. The TV can host, call a poll or make decisions without a driver seat. Only human drivers vote. Choices are public, replaceable until the deadline, and counted separately for circuit and modifier/recipient. A tied track rotates to the next circuit. The default and tied modifier gives a 1.25-second boost to last place, or the last two in fields of four or more. A driver cannot get Heavy start twice in a row.

Steer over the coral, mint or violet road lights to mark one dot per row. Complete a line horizontally, vertically or diagonally for turbo and two points. Missing a row on the shoulder briefly slows an unshielded kart. Unfinished boards carry to the next race. Linking gives both drivers five seconds of shield; winning the sprint gives turbo. Finish with a line or all three stars for an Ace shield at the next start. Finish points are 12/10/8/6/5/4/3/2 plus one per star. Cup progress lives in the room and doesn't enter ranked records or account history.

`node --import tsx tests/cup-browser.ts` runs a three-race series with a TV host and phone driver. Set `LAN=1` for WebRTC, `LAP=1` for lap break coverage, or `KART_URL` to change the fixture.

## Night Circuit courses

Each circuit has a **◆ turbo sector** marked on the map. Cross the mint arrows above 61 km/h without braking for 1.2 seconds of turbo. Each sector pays once per lap. Missing it has no penalty.

| Circuit | Where to look | Driving line |
| --- | --- | --- |
| Moonlit Quay | Lantern Market | Cross the left pad, then weave to the right pad. |
| Ember Sound | Cooling Works | Pick either outer pad between the foundries. |
| Glass Islands | Prism Garden | Hold a Ready or Gold drift across the crystal strip, then release. |
| Relay Heights | Signal Station | Take the pink relay jump and cross the center pad after landing. |
| Tidal Vault | Lock Channel | Stay between the mint lines for the full 40 metres. |
| Aurora Knot | Polar Lights | Take the left pad on odd laps and the right pad on even laps. |

Each world has two hidden routes. Look for glowing chevrons on the shoulders. Cross them above 61 km/h while holding Drift (Space, gamepad A or the touch button). A jump pad launches instantly. In a tunnel, steer to set the landing lane and release Drift to lock in the shot. Full charge takes one second; holding a little longer auto-fires. Discovered routes stay marked on your map for the rest of the race.

All six circuits have a tunnel, shoulder rifts and slingshot jumps. Moonlit Quay rewards a centered tunnel exit, Ember Sound extends landing turbo and Glass Islands doubles drift charge. The three crossover circuits take you over a bridge, then underneath on the return leg. On Relay Heights, hold drift at speed across the pink strip to launch and leave a ramp for one follower for two seconds. Tidal Vault slows drivers outside the tunnel’s red lines; take the left rift to bypass it. Aurora Knot gives five seconds of shield after either rift.

## Night Circuit party games

Open **Pit arcade** on the starting grid. One table is shared by the room. Race drivers can take seats; everyone else can watch. Close the dialog to ready up without giving up a seat. The table clears when someone leaves their seat, after 60 seconds of inactivity, or as soon as the race starts.

- **Tic-tac-toe**: make a line of three. Play another driver or the CPU.
- **Last coin**: take 1–3 from 13. Last coin wins. Human players alternate who starts each rematch.
- **Pit pairs**: two drivers share 12 attempts to uncover six matching pairs. Each driver flips two tiles, then passes the turn. The authority keeps hidden tiles off the wire.
- **Drop Four**: drop discs into six columns and connect four in any direction, against a friend or the CPU.
- **Turbo Dice**: roll to grow your pot, bank it to keep the points, or risk losing the pot on a 1. First to bank 20 wins.
- **Neon Relay**: take turns lighting all nine panels in ten moves. Each tap flips its own panel and the four adjacent directions.

Arcade wins earn a trophy beside your name for the room session. Both teammates get a trophy for a co-op win. During a race, pass through the three different **Sun Run** arches for a gold trail; the map marks missing arches and progress carries across laps.

During a race, stay close to the teal-marked kart at speed for two seconds to earn a star each. The marker turns coral for a six-second sprint: whoever gains more ground earns the next star. A gap under one metre is a draw. Unpaired racers get a clean-line challenge (108+ km/h on the road for two seconds) and a 240 m time trial. Release a drift at 75% charge for another star. Three stars add a gold antenna to your kart for the race. Stars never alter handling or standings. Signed-in online finishes bank stars in Profile; LAN and guest stars are for the race only.

## Checks

- `SHOTS=/tmp node --import tsx tests/scenery.ts` captures the start grid, all six circuits, sections of the first lap, setup and touch layouts on the guest fixture at port 13200. Set `KART_URL` to check a different guest instance. Use a dedicated existing output directory; captures replace files of the same name.
- `npm test` runs deterministic simulation and room checks. `npm run build` includes strict TypeScript checks.
- `node --import tsx tests/pit-browser.ts` and `node --import tsx tests/extra-pit.ts` exercise the six games. Set `PIT_LAN=1` for the extra suite over WebRTC. Defaults to the Nginx fixture below; override `KART_URL` for guest-only testing.
- Run a guest Kart instance on `127.0.0.1:13200` and use `node --import tsx tests/touch.ts` to check mobile-sized touch targets. This emulates touch in Chromium; it does not measure phone GPU performance.
- Integration fixtures: disposable MySQL 8.4 with a dedicated database and test credentials, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. Use `npm run migrate` before starting. The driver requires TLS, verifies identity by default and supports `DB_CA` as a PEM path. `DB_TLS_REQUIRED_ONLY=1` explicitly requests encrypted transport without identity verification for a self-signed disposable DB or the CLOUD_O REQUIRED configuration when verification is unavailable.
- Build `docker build -t lf:check .`. Serve Kart on loopback 3100 with that test DB and `WATCH=1`. For Linux Docker host networking use `BIND=127.0.0.1 PORT=3100`. Serve another instance with `GAME=tanks` on loopback 13101. Run Nginx with `tests/nginx.conf` as its default server and `deploy/kart.conf` mounted at `/etc/nginx/kart.conf`, host networking. Run `npm run test:browser` (Chromium, override `CHROMIUM` if needed) and `node --import tsx tests/online.ts`. Use disposable data only. Browser tests register and delete a user.
- For an isolated physical LAN test, `LAN_URL=<test-game-url> node --import tsx tests/lan-host.ts` launches a temporary TV harness with automatic approvals for 15 minutes. Only use it on a trusted test network. Compare selected WebRTC host pairs and byte counts, pause WAN, verify steering continues, try isolated Wi-Fi and off-network rejection. Record sustained FPS/frame times, input response and memory on iOS Safari and Android Chrome with eight players plus laptop TV. Exercise phone host, touch/tilt, controller, audio, PWA update, QR, host loss, invite revocation and rematch.

## Release runbook

Only after the release gates in PLAN.md pass, publish Kart. Keep Tanks local. Use a single backend instance; sessions are in memory except for account data. Check for active rooms before replacing the process.

1. On HP, use `bash deploy/release.sh` from clean, pushed `main` with dependencies installed. This targets the existing `oracle-prod` installation with both Nginx route files under `/opt/local-fun/deploy`. Keep only TLS settings in `/opt/local-fun/.env`. Schema changes require a separate reviewed migration before activation using the migration profile and a matching `KART_IMAGE`; never drop shared data during rollback.
2. The script tests and builds the committed tree, verifies the Docker image IDs, checks account isolation, records, assets, all six track names, room creation and matchmaking, then reloads Nginx and checks both HTTPS routes. `/games/kart/version` and `/games/kart-preview/version` should show the same SHA. Preview uses separate guest-only rooms without DB credentials. Ports 3120–3125 hold up to three pairs during rollout. Live connections block replacement.
3. If checks fail during activation the script restores the previous routing. For manual rollback use the **most recent successful release** backup path printed by the script: verify the two previous upstreams are still healthy and current sessions have drained, restore both `.conf` files to `/opt/local-fun/deploy/`, run `sudo nginx -t && sudo systemctl reload nginx`, then verify both public routes. Keep only the active and previous pairs running.
