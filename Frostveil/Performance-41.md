# 20 Hz simulation and movement prediction · v0.1.69

[Play Frostveil 5v5 on staging](https://staging.jotcade.com/play/frostveil?online=1) · [Measurements](Performance-41.json) · [10 Hz reference](Performance-40.md)

## Coverage

New Arena rooms run the same authoritative simulation in the Frostveil demo and in published MOBAs generated in Studio. Existing maps need no conversion. The second test map was an unlisted copy of the original [Ember Crown Studio export](Ember-Crown-38.arena-modules.json). Each test removed its temporary creator account. Standalone HTML builds and unrelated game engines are outside this release.

The v4 engine advances all units, projectiles, combat and timers in 50 ms steps. Clock values stay in tenths of a second, with half-integer timestamps for v4. Previously saved v2/v3 matches and replays still use 100 ms steps. The network protocol keeps older unnumbered clients separate from the new per-connection acknowledgements. A player should reload the page and start a new room to use all changes.

## Measured latency

Each trial used a 20-second window with ten independent guest connections per private room, half the rooms on each map. The client sent movement commands, abilities and heartbeats. Stats below use the same metric across versions. Goal time runs from sending a movement command to decoding its exact destination in the replicated state. It excludes rendering, travel to the endpoint and commands whose destination was never visible.

| Trial | Players | Min. updates/s | Goal p50 / p95 ms | Ping p95 ms | KiB/s per player | Frames | Missed steps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Local 10 Hz | 80 | 9.74 | 56.5 / 102 | 6.2 | 7.8 | 15626 | 0 |
| Local 20 Hz | 80 | 19.05 | 31.1 / 54.5 | 6.5 | 13.8 | 30530 | 0 |
| Staging 10 Hz A | 60 | 9.95 | 79.9 / 126.2 | 47.8 | 8.05 | 11997 | 0 |
| Staging 10 Hz B | 60 | 9.99 | 76 / 122.3 | 36.7 | 8.07 | 12000 | 0 |
| Staging 20 Hz | 60 | 20 | 56.8 / 85.4 | 46.4 | 14.92 | 24000 | 0 |

In the 60-client trial the server acknowledged all 2,640 movement orders. Acknowledgement p95 was 85.2 ms overall, 73.7 ms on Frostveil and 90.2 ms on Ember Crown. Eight destinations did not appear in a snapshot, even though each command was acknowledged. A destination may be reached or superseded during a simulation step. Goal p95 fell by 30–32% compared with the previous two staging trials. The observed application payload rose by 85% per player. Counts exclude transport overhead.

The local simulator ran at about 19 Hz in the 80-connection test. Cloudflare staging sustained 20 Hz. These are short, single-location samples, with each load generator sharing one machine. They do not establish a global capacity limit or guarantee the same latency across regions.

## Reconnection on staging

A separate ten-guest Frostveil match verified shield visibility, purchases, terrain changes, the boss timer, bot takeover and seat recovery. Reconnect took 300.9 ms in this sample. The room delivered 3,200 frames in 16.02 seconds with no gaps and a minimum rate of 19.98 updates per second. All 320 movement commands received acknowledgements. The browser smoke test read v0.1.69 from staging and verified mobile controls without generating a new game.

## Local prediction and GPU tests

The client predicts only the walking path of the local character using the server's terrain, speed, weather and movement rules. The server owns visibility, damage, inventory, teleportation, respawns and victory. Each authoritative frame retires processed orders and the client reapplies newer input. A local pose can lead the server for at most 150 ms. Small corrections blend over 90 ms. Large discrepancies, death, stun and reconnect discard the old path.

The following samples measure a single movement per game from the browser's send call to the first renderer task with a displaced pre-acknowledgement pose, then the first rendered acknowledgement. These times exclude physical display scanout. The local stress case delays the first outbound movement by 150 ms inside the test browser. Staging used the actual connection with no injected delay.

| Trial | First predicted frame | Acknowledgement rendered |
| --- | ---: | ---: |
| Frostveil local +150 ms | 4.9 ms | 186.8 ms |
| Ember Crown local +150 ms | 10.9 ms | 194.5 ms |
| Frostveil staging | 16.2 ms | 83.4 ms |
| Ember Crown staging | 14.0 ms | 102.5 ms |

Two concurrent guests used Chrome with hardware WebGL2 on an NVIDIA GeForce RTX 3060 Laptop GPU. The 1366 × 768 desktop and 390 × 844 phone viewport ran on the same computer. Each six-second measurement used adaptive resolution. Receive to render measures the delay between a WebSocket message and completing the corresponding renderer callback. Inventory update time is one purchase click to the confirmed HUD change.

| Run | Arena | Desktop FPS | Phone viewport FPS | Receive to render p95 ms, desktop / phone | Inventory update ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Local +150 ms | Frostveil | 60 | 60 | 17.3 / 17.3 | 27.3 |
| Local +150 ms | Ember Crown | 60 | 60 | 17 / 17.1 | 46.2 |
| Staging | Frostveil | 60 | 59.8 | 17.4 / 17.5 | 62.3 |
| Staging | Ember Crown | 60 | 60 | 17 / 17.3 | 57.1 |

In the full-room stress test each seat ran an independent 960 × 600 browser context with Medium graphics sharing that same GPU. Internal scale can fall to 55% under this artificial load. The phone viewport in the paired test is a screen-size check. No physical phone or multi-region measurements are included.

| Run | Arena | Clients | Average FPS | Lowest internal scale | Worst client p95 receive to render ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Staging | Frostveil | 10 | 47.8 | 0.55 | 27.1 |
| Staging | Ember Crown | 10 | 46.61 | 0.55 | 29.7 |

The six-second ten-view samples logged one Frostveil and two Ember Crown updates without an individually observed render. The renderer intentionally consumes the latest state when multiple messages arrive before a paint. This count includes any in-flight update at the sample boundary. It is separate from the network sequence checks.

## Isolated GPU sample

To check the renderer at 20 updates per second independently of network traffic, the GPU test precomputed filtered snapshots and measured the live WebGL2 loop. Dynamic resolution remained active. The new simulation can change actor locations, so this is a separate rendering check and should not be used as a matched comparison with the older 10 Hz scene.

| Arena | Preset | FPS | Frame p95 ms | Lowest scale | Mean WebGL GPU ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Frostveil | High | 59.95 | 16.8 | 0.86 | 3.1 |
| Ember Crown | High | 59.45 | 16.8 | 1 | 2.06 |
| Frostveil | Medium | 59.95 | 16.8 | 1 | 1.6 |
| Ember Crown | Medium | 59.95 | 16.8 | 1 | 0.95 |

## Automated verification

The suite passed 1,154 tests across 143 files. Coverage includes 50 ms inputs and projectiles, combat and effect duration, bot handoff, old replay compatibility, half-step checkpoints, per-seat acknowledgements, stale snapshots, dropped commands, collision routing, correction, disconnection and reconnect. The old v2/v3 simulations were compared with the earlier source across 160 checkpoints in the two games. The browser tests also cover both teams, 3D to 2D fallback, the scoreboard, shop, minimap, a delayed spectator and reconnect. An additional local compatibility run with 20 clients and two observers recorded zero missed steps and two successful rejoins.

To repeat locally after [building the staging assets and Worker bundles](Performance-40.md#reproduce), run the following commands individually.

```sh
npx vitest run --maxWorkers=3
node src/arena/frostveil/onlineField-browser.mjs
npm run test:arena:online-gpu -- --delay-move
npm run test:arena:online-gpu -- --full-room
npm run test:arena:online-scale
npm run test:arena:online-load
npm run test:arena:load
```

The paired GPU, full-room, online-scale and online-load scripts accept `--staging` with the local staging login configured. Use the normal paired run without `--delay-move` for actual network timing. Keep staging admission tests apart to respect the shared IP limits. No OpenAI generation calls are required.
