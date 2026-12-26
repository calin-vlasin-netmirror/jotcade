# 3D multiplayer performance · Jotcade v0.1.68

[Open Frostveil online](https://staging.jotcade.com/play/frostveil?online=1) · [Ember Crown source](Ember-Crown-38.arena-modules.json) · [Measured samples](Performance-40.json)

These changes apply to the Arena runtime, including existing published 3D MOBAs. The generated fixture is a Studio export from a Romanian prompt. Each online test publishes an unlisted copy under a temporary account and removes the account afterwards.

### What changed

- The camera limits the terrain and prop buffers sent to the GPU, including offscreen shadow casters. Moving footmen share instanced draws. Stationary fog contours survive successive network snapshots.
- Frame pacing now considers persistent spikes as well as average FPS. Resolution adaptation leaves the HUD at its original resolution.
- The server sends compact field updates after filtering each team's vision. New and legacy clients can share a room. A reconnect gets a fresh snapshot without a duplicate broadcast to teammates.
- The renderer can use the latest server packet directly at the next animation frame. The HUD receives the same state. An attack or tree order can replace a queued walk. Damage, abilities, movement and replay still use the authoritative 10 Hz simulation.

### WebGL2 on a physical GPU

The same machine used Chrome 159, Direct3D 11 and an NVIDIA GeForce RTX 3060 Laptop GPU with 6 GB of VRAM. Each run used seed 7, a warm-up and 80 ticks of filtered online snapshots. The benchmark precomputes the simulation and excludes the network. High used a 1920 × 1080 window with a 1920 × 894 field. Medium used a 1280 × 720 window with a 1280 × 534 field. Internal scale stayed at 100%. GPU time covers WebGL work sampled using asynchronous timer queries. It excludes presentation and the separate 2D HUD.

| Arena | Preset | FPS | Frame p95 ms | WebGL GPU mean ms | Mean draw calls | Mean triangles | Fewer triangles |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Frostveil | High | 59.07 → 59.31 | 16.8 → 16.8 | 2 → 1.68 | 57.57 → 53.17 | 251719 → 113850 | 54.8% |
| Ember Crown | High | 59.95 → 59.95 | 16.8 → 16.8 | 2.28 → 2.16 | 60.97 → 55.29 | 294145 → 116340 | 60.4% |
| Frostveil | Medium | 59.95 → 59.95 | 16.8 → 16.8 | 1.41 → 1.04 | 55.09 → 51.05 | 199649 → 98795 | 50.5% |
| Ember Crown | Medium | 59.95 → 59.95 | 16.8 → 16.8 | 1.13 → 1.12 | 59.22 → 54.16 | 241678 → 102065 | 57.8% |

Values run from v0.1.67 to v0.1.68. On High the WebGL mean fell by 16% on Frostveil and about 5% on Ember Crown. Frame rates were already near the browser's 60 Hz presentation cadence. Geometry savings do not translate to a proportional increase in FPS. An earlier repeat that started at 86% internal resolution was rejected before the matched run. This check leaves the adaptive controller active.

### Browser play through the published interface

The paired test uses a desktop at 1366 × 768 and a 390 × 844 phone viewport on the same desktop GPU. Each row measures six seconds with both views active. The two players occupy opposite teams. The test checks purchases, movement, camera controls, the scoreboard, switching between 3D and 2D, joining a delayed spectator in Frostveil and leaving. Inventory time is a single sample from the purchase click to the confirmed HUD change. Receive to render measures a WebSocket message arriving in Chrome through the renderer scheduling the matching frame. Display scanout and network travel are outside this interval.

| Run | Arena | Desktop FPS | Phone viewport FPS | Receive to render p95 ms, desktop / phone | Inventory update ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Local | Frostveil | 60 | 59.6 | 17.2 / 17.2 | 52 |
| Local | Ember Crown | 60 | 60 | 17.6 / 17.4 | 36.4 |
| Staging | Frostveil | 60 | 60 | 17.8 / 17.7 | 48.5 |
| Staging | Ember Crown | 58.8 | 58.8 | 17.5 / 18.1 | 107.4 |

The second scenario puts a separate browser context in each of ten seats. All ten views render simultaneously on the same GPU. Each sends a gameplay input. The test measures six seconds per map at 960 × 600, Medium with adaptive resolution. Each player shares the same GPU and CPU with nine other renderers. An individual player's frame rate on their own computer can differ significantly. The phone-sized viewport uses a desktop GPU throughout. Physical mobile devices were outside this test.

| Run | Arena | Clients | Average FPS | Lowest internal scale | Worst client p95 receive to render ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Local | Frostveil | 10 | 49.55 | 0.55 | 39.6 |
| Local | Ember Crown | 10 | 44.23 | 0.55 | 38.4 |
| Staging | Frostveil | 10 | 51.97 | 0.55 | 25.5 |
| Staging | Ember Crown | 10 | 48.63 | 0.55 | 38.4 |

### Room load and latency

The load generator uses one Chromium page with ten independent guest WebSockets per private room. Each 20-second window covers movement, abilities and heartbeats, with half the rooms on each map. The two staging builds ran on the same domain. Each had two trials. The scale test excludes rendering.

| Deployment | Rooms / clients | KiB/s per player | Ping p50 / p95 ms | Move p50 / p95 ms | Confirmed moves | Frames | Missing ticks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Local v0.1.67 | 8 / 80 | 12.48 | 2.2 / 6.2 | 56.7 / 103.4 | 3502 / 3520 | 15600 | 0 |
| Local v0.1.68 | 8 / 80 | 7.80 | 2 / 6.2 | 56.5 / 102 | 3500 / 3520 | 15626 | 0 |
| Staging v0.1.67 A | 6 / 60 | 12.95 | 34.3 / 821.2 | 93.3 / 345.2 | 2407 / 2640 | 11987 | 0 |
| Staging v0.1.67 B | 6 / 60 | 12.95 | 27.5 / 50.3 | 81.8 / 128.4 | 2627 / 2640 | 12000 | 0 |
| Staging v0.1.68 A | 6 / 60 | 8.05 | 26.4 / 47.8 | 79.9 / 126.2 | 2626 / 2640 | 11997 | 0 |
| Staging v0.1.68 B | 6 / 60 | 8.07 | 24.7 / 36.7 | 76 / 122.3 | 2624 / 2640 | 12000 | 0 |

The first legacy staging run failed the 500 ms p95 heartbeat limit. The repeat passed. Both v0.1.68 staging runs passed, delivering 23,997 updates without a gap. The measured payload excludes transport overhead and dropped by about 38%. Relative to the stable older run, p95 move confirmation improved by 2.2 to 6.1 ms. The network variation is larger than that difference. The old outlier is insufficient evidence of a large latency improvement.

A move is confirmed when the browser decodes the exact commanded destination on the player's authoritative unit. The unit may still be travelling. During the two new runs 30 of 5,280 destinations were never observed and are excluded from latency percentiles. Orders can be superseded or completed within a tick. These counts alone cannot identify why an individual goal was absent. Ping measures WebSocket round trip. Display latency is measured separately. This is a short test from one location and does not establish sustained worldwide capacity.

### Reproduce

Run the following from the project root after installing dependencies. The local room suite uses the staging assets and both dry-run Worker bundles. The hardware scripts require installed Chrome and check the actual WebGL renderer. They fail on software renderers or an unidentifiable adapter.

```sh
npm run build:staging
npx wrangler deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc
npx wrangler deploy --dry-run --outdir .tmp/worker-ai --config wrangler.ai.jsonc
npx vitest run --maxWorkers=3
node src/arena/frostveil/onlineField-browser.mjs
node src/arena/frostveil/biomes-browser.mjs
npm run test:arena:gpu
npm run test:arena:online-gpu
npm run test:arena:online-gpu -- --full-room
npm run test:arena:online-scale
```

For an A/B run, place the previous release's source tree at `.tmp/arena40-before/src`, then run `npm run test:arena:gpu -- --before` and `npm run test:arena:gpu -- --compare` in sequence. The comparison checks GPU identity, browser, size, scale and ticks before evaluating geometry, draw calls, FPS, frame pacing and GPU time. A cold start that prevents recovery to full resolution invalidates the comparison.

The online GPU and scale commands accept `--staging` with the local staging login configured. Run them individually and leave at least 65 seconds between large admission tests. The scale suite checks all ten seats per room, commands, fog, update gaps, packet format and latency. `--legacy` requests the old wire format. Only testing against the old deployment reproduces the old server's performance.
