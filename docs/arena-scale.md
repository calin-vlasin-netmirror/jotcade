# Arena load measurements

Jotcade staging v0.1.18, 23 December 2026. For hero changes and all three simulation samples see the [balance report](../src/arena/BALANCE.md). The [network guide](arena-network.md) describes the rating rules and protocol.

## Results

One Chromium process ran independent WebSocket clients against private 5v5 matches in a temporary unlisted release. Each room had ten players and one delayed spectator. One player per room disconnected deliberately and recovered the same seat. Each active player sent movement or ability commands twice per second. The client sampled 16 seconds at each concurrency level after the delayed spectators had received a snapshot.

| Run | Rooms | Players + watchers | Median updates/s | Update interval p95 (ms) | Heartbeat RTT p95 (ms) | Game data KiB/s per player |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local v0.1.16 | 7 | 70 + 7 | 9.7 | 105.2 | 9.6 | 20.19 |
| Local v0.1.16 | 14 | 140 + 14 | 9.7 | 105.6 | 19.3 | 20.38 |
| Local v0.1.16 | 21 | 210 + 21 | 9.4 | 117.8 | 39.3 | 19.31 |
| Local v0.1.18 | 7 | 70 + 7 | 9.7 | 103.9 | 7.7 | 15.34 |
| Local v0.1.18 | 14 | 140 + 14 | 9.7 | 104.6 | 14.1 | 15.34 |
| Local v0.1.18 | 21 | 210 + 21 | 9.7 | 110.0 | 32.1 | 15.04 |
| Cloudflare staging v0.1.18 | 6 | 60 + 6 | 10.0 | 105.7 | 53.9 | 15.51 |

- Local after tuning, 40,038 commands and 21 successful reconnections. Admission through first lobby message took 123.4 ms at p95 across 252 connections. Mean payload at 21 rooms fell by 22% compared with the earlier run. Heartbeat p99 varied from 51.4 ms before to 105.3 ms after.
- Staging, 3,717 commands and six successful reconnections. Admission p95 was 640 ms across 72 connections. Update interval p99 was 129.5 ms and heartbeat p99 was 173.9 ms.
- All three runs completed without unexpected disconnections, missing player ticks or stalls. The payload figure is the size of application messages for players. It excludes transport overhead, control messages and spectators. The heartbeat measures round trips between the page and the match server. It excludes rendering and input latency.

These are short, single-source synthetic checks with one sample per tier. They do not establish maximum capacity, performance on phones, regional coverage, sustained costs or availability. The local host runs the simulator and clients together. Compare payloads and stalls first. Do not extrapolate local timing to Cloudflare. Before a public launch, run longer multi-region sessions with human playtests and track CPU, bandwidth, storage, tail latency, reconnects and cost per match.

## Matchmaking checks

The SQLite batch test holds 1,000 synthetic reservations in a local Miniflare object. It checks repeat reservations, release separation, guest isolation, assignment of all ten seats and the authenticated rosters sent to scoring. The fixture produces 80 rated and 20 guest rooms with no leftover reservations. This test isolates the registry. The live socket counts are in the table above.

On staging and locally the end-to-end test used two player accounts and one guest. The guest stayed in a separate pool while the signed-in search widened to ±250. A normal 1v1 finished with a bot taking over one disconnected seat. The leaderboard recorded 1,016 and 984 exactly once. After reload the next search used the updated rating. The fixture uses an intentionally strong hero to finish quickly. Exclude it from hero balance measurements.

## Reproduction

Use Node 22, the installed Playwright browsers and the [local Worker build](environment-studio.md). The local services use the last compiled bundles. Rebuild after simulation or Worker changes.

```sh
npm test -- server/staging/arenaQueueScale.test.ts server/staging/arena.test.ts server/staging/arenaWire.test.ts
npm run test:arena:queue
npm run test:arena:load
npm run test:arena:scale
```

The default load test uses two local rooms. Scale adds seven rooms every 64 seconds up to 21, keeping earlier rooms active. The script checks at least eight updates per second for every player, p95 update intervals below 250 ms, p95 heartbeat below 500 ms, movement on at least 80% of seats, complete tick sequences, delayed spectator snapshots and reconnects.

Staging requires the existing local staging login file and writes disposable data on Cloudflare. Run these separately after the deployed assets have propagated. The scripts remove the temporary accounts in cleanup. They make no OpenAI calls. Active rooms may incur Cloudflare charges. Keep the admission limits in the [network guide](arena-network.md) in mind when repeating tests.

```sh
npm run test:arena:queue -- --staging
npm run test:arena:load -- --staging
```

The staging load command is fixed at six rooms. Combining scale and staging is rejected. Reports are written to `.tmp/arena-load-<target>.json` and replaced on the next run of the same type.
