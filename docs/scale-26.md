# Jotcade public API load check

Run `node scripts/pilot-load.mjs` at the project root after installing the project dependencies. For a short sanity check, run `node scripts/pilot-load.mjs --quick`. The script accepts no host option, uses an isolated Miniflare instance on loopback, and blocks outbound calls. It bundles the current site Worker in memory and uses its real SQLite StudioStore implementation. No deploy, live accounts, provider credentials, AI or payment requests are needed.

The setup creates a temporary creator, twelve public runner releases and one unlisted runner. Each logical guest has a distinct test visitor identity and round UUID. Half browse the catalog and fetch recommendations. The rest open a game directly. Every guest fetches a release and starts a round. One in four opens the leaderboard and one in ten retries the same start. Assertions check that private prompt data and the unlisted marker stay out of guest responses, the expected release loads, guest identity stays anonymous, and each release counts every distinct start exactly once.

The full run has four consecutive stages. Within each stage, a fixed pool runs visitors back to back, with one request outstanding per visitor and no artificial think time. A visitor stops on the first unexpected status, timeout, malformed body or failed check. Any failed visitor, blocked outbound call or count mismatch fails the run. Setup and final checks are outside the measured interval.

Reports go to `.tmp/pilot-load.json` and `.tmp/pilot-load-quick.json`. Each contains observed peak in-flight requests, request and whole-session times, p50/p95/p99/max by route, throughput, failure counts, response bytes and final count reconciliation. Times use nearest-rank percentiles. They include local dispatch, response body parsing and assertions.

## Local sample

The first full local run on Node 22.11.0 completed 2,048 visitor sessions and 6,860 timed API requests, including 204 repeat start requests. All 2,048 unique starts reconciled. Zero sessions failed and there were zero outbound requests.

| Peak requests in flight | Sessions | Requests | Requests/s | Request p95 ms | Request p99 ms | Session p95 ms | Session p99 ms |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 16 | 256 | 857 | 617.1 | 34.8 | 42.2 | 127.7 | 144.9 |
| 64 | 512 | 1,715 | 686.3 | 110.9 | 124.7 | 456.1 | 492.5 |
| 128 | 512 | 1,716 | 682.6 | 839.2 | 1,132.0 | 1,510.6 | 2,345.0 |
| 256 | 768 | 2,572 | 689.9 | 650.0 | 833.1 | 1,968.2 | 2,205.1 |

Throughput plateaued around 680–690 requests per second as concurrency rose from 64 to 256. Session p95 increased from 456 ms to almost two seconds. The local harness and the shared object both contribute to queueing. This run does not isolate the bottleneck. Profile dispatch, SQLite work and serialization separately before scaling the public feed.

## Simultaneous arrivals

Run `node scripts/pilot-load.mjs --burst` to launch all 2,048 visitors at once. This writes a separate `.tmp/pilot-load-burst.json`. The post-release local run reached 2,048 in-flight requests and served 6,860 calls in 11.1 seconds with no failed sessions or duplicate starts. The median complete visit took 7.43 seconds and p95 took 10.84 seconds. The p95 API request took 9.60 seconds. The post-release gradual run was faster, with p95 visit time of 3.51 seconds at 256 concurrent clients. The variation across runs and the burst delay are important capacity limits. Time the client queue independently from Worker processing before choosing a public concurrency target.

## Scope

These numbers measure one local machine running both the test driver and the Worker, with a shared StudioStore. The workload stops at gameplay start. It excludes game rendering, gameplay completion, WebSockets, asset delivery, AI, billing, Internet latency and Cloudflare regional routing. Compare reruns with the same hardware, Node version, dataset, stage sizes and background load. Use a representative staging exercise before setting a public capacity target.
