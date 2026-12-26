# Jotcade staging · 0.1.51

Verified on the staging hostname. No public production release or live financial operation.

| Component | Receipt | Scope |
| --- | --- | --- |
| Private AI service | 0.1.49 · 92c7492c-fa0b-44f2-b59f-bbd59558975c | Director review and brief context |
| Site | 0.1.50 · 6bd42824-b2c8-4bd5-a822-6310f6b74a2a | Director, lab, creative tools, marketplace and exports |
| Site | 0.1.51 · e7d328cb-62e1-4a6d-8c4d-d847c1a12e12 | Comments and likes, earnings calculator, adaptive quality |

## Real provider and browser checks

- Site 0.1.50 with service 0.1.49. A new private Iron Bunker Maze draft used a saved Romanian brief, an opted-in nonblank rendered JPEG and a goal in Romanian. The paid visual review returned a plan and visual observations. A step populated chat. A separate Romanian instruction activated patrols. The test checked the scene configuration, changing patrol positions, private draft v2, persisted plan, a rejected stale write and reopening at 390 px. The Director showed a successful escape with three keys and three opened doors. The project never went public. The disposable account was deleted.
- Estimated usage from Jotcade receipts was USD 0.003702 for review, 0.002515 for discussion and 0.001059 for the edit. Total USD 0.007276. No extra paid image or 3D-model generation.
- Site 0.1.50 also passed the anonymous embed, daily leaderboard and creator smoke test. The Stripe test-mode checks covered the presence of sandbox offers, isolation of admin and webhook actions and absence of any entitlement from a redirect alone. No new Stripe transaction.
- Site 0.1.51 passed the guest discussion, challenges and expiration, mobile feed, family view and export runtime checks. Separate private Art Studio UI checks passed. An unlisted 3D test loaded 29 tiles on desktop and 11 at a mobile viewport, zero fallback in both cases. Resume and physics checks passed. Temporary accounts were removed. These are browser emulations, not hardware certification.

## Local checks

- Final Vitest run passed 939 tests in 113 files. TypeScript, both Worker dry runs and private production isolation passed.
- All 35 Playwright checks passed in 2.3 minutes on the final build, covering Chromium desktop and tablet, WebKit phone emulation and Firefox desktop. The initial run exposed an outdated test that blocked a legacy fox image. After targeting the current showcase image, all four flow tests passed separately and again in the complete run.
- Ten Node tests covered deployment metadata, Stripe and Connect fixtures. Local browser fixtures exercised premium purchase and play, link attribution, partner sharing, calculator, receipts, refunds and template reuse in test coins. The 105-coin order with a 25% partner allocation credited 71 to the seller, 23 to the collaborator and 11 to the platform on the creator link.
- Hosted local fixtures verified publish safeguards, discussions, gameplay proof, A/B assignment, guest opt-in, channel totals, recorded clips, loss map, and ZIP export. Two exported games started offline after a cold reload. Native binaries and stores were not tested.
- Local gradual load ran 2,048 logical sessions and 6,860 requests with zero failed sessions. At 256 concurrent visits session p95 was 3,013.6 ms. The workload ends at gameplay start and does not certify public infrastructure capacity. No production load traffic was sent.

See [the workflow guide](../launch-27-34.md) for pilot boundaries and reproducible checks.
