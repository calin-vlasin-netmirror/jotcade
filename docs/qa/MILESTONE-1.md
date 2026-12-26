# Jotcade · Milestone 1 verification

[Run locally](../../README.md) · [Testing roadmap](../TESTING.md) · [OpenAI setup](../../server/README.md)

**Passed locally on 2026-12-21** · TypeScript, the production build, 58 Vitest cases and 30 Playwright cases passed. Guest gameplay made zero AI requests. The local release files were `index-DYzKo8Yx.js`, `index-Dvv-goX7.css` and `scene-Dd27WYHV.js`.

**Local build** · Windows, Node 22.11.0, React, TypeScript, Phaser 3.90.0. The game runs in the browser. These results apply to the local release bundle and the development adapter in test mode. They do not qualify a Cloudflare deployment or a physical device.

## Recorded results

[Homepage at 1440 px](m1/desktop-home-1440x900.png) · [768 px](m1/desktop-home-768x1024.png) · [390 px](m1/desktop-home-390x844.png) · [Input timings and round events](m1/runs.json)

| Browser and profile | Controls | Jumps | Score | Evidence |
| --- | --- | --- | --- | --- |
| Chromium 161 · 1440×900 | Keyboard | 23 | 1,780 | [Jump](m1/desktop-first-jump.png) · [Win](m1/desktop-finish.png) |
| Firefox 162 · 1280×800 | Keyboard | 23 | 1,780 | [Jump](m1/firefox-first-jump.png) · [Win](m1/firefox-finish.png) |
| WebKit 27.2 · 390×844 | Emulated touch | 23 | 1,780 | [Jump](m1/phone-first-jump.png) · [Win](m1/phone-finish.png) |
| Chromium 161 · 820×1180 | Emulated touch | 23 | 1,780 | [Jump](m1/tablet-first-jump.png) · [Win](m1/tablet-finish.png) |

## What was checked

| Area | Coverage |
| --- | --- |
| Simulation | 15 tests for movement, buffered and late jumps, speed controls, landing, pause, seed, scoring, result events, restart, settings and route validation. |
| Catalog | 7 tests for all five playable courses, every prompt preset and the required local artwork. |
| Local API | 26 tests for HTTP restrictions, disabled mode, request caps, simultaneous requests, server errors and prepared model output for all 20 prompt fixtures. These are simulations of provider output. |
| Responsive UI | 10 browser tests including 320, 390, 430, 768 and 820 px portraits and their landscape sizes, desktop at 1440×900, split windows, large text, a reduced-height keyboard viewport and menu focus. |
| Browser journeys | 12 tests across four profiles. Each profile completes the entire course, loses three consecutive runs, shares a score, resumes after rotation and restarts. Unexpected AI calls, external requests or JavaScript errors fail these guest checks. |
| Other browser checks | 5 tests for missing assets and recovery, a frozen animation frame, manual double jump, loading all gallery games and the local AI confirmation flow with intercepted responses. |

## Deterministic playthrough

The seed 42 fixture finishes at tick 3,600 using 23 jumps. All 178 coins are worth 10 points each. The [recorded input](../../src/game/engine.test.ts) scores 1,780. The idle path misses the first roof and loses at tick 215 with 70 points. Removing two roofs creates an impossible second gap and the validator reports the failed jump. Stalled simulation, timeout and asset failures each have separate cases.

Browser runs allow for input latency. They read progress and send keyboard presses or taps. They never set the fox's position or change the simulation clock. A win requires a real finish event at tick 3,600 and a visible matching score above 1,500. The event source must be test. Sessions are local only.

## Findings

- The first layout pass measured a 43.375 px prompt on small screens and horizontal overflow at 200% text. The prompt now has a 44 px minimum height. Navigation wraps when necessary. Regression checks cover both.
- Windows denied a registry operation to Firefox in the isolated sandbox. The local desktop run used standard headless Firefox outside that sandbox.
- Vite flags the Phaser chunk at approximately 1.49 MB minified and 342 kB gzip. It is fetched after choosing **Play now**. The homepage loads without Phaser.

## Private staging · 2026-12-21

The [Cloudflare test procedure](../STAGING.md) includes ten Worker unit tests, three browser cases for staging preview behavior and a separate Miniflare integration check. The simulator initially failed before reaching the provider because workerd rejected the Fetch redirect mode. After switching to manual handling, a simulated 307 was rejected without forwarding credentials. Concurrent and repeated requests respected the shared 20-attempt limit.

The HTTPS smoke test passed on [staging.jotcade.com](https://staging.jotcade.com/) with bundle `index-cianRWnF.js`. During propagation the site returned 403. Once the login was active, anonymous page, asset, game and API requests returned 401. A valid login opened the game and an attempt to fetch the private credentials file returned 404. Chromium with a 390×844 touch viewport scored, jumped, paused, resumed and restarted a round. The private generation service had no public hostname. The availability check reported disabled and the test sent zero OpenAI requests.

## Live OpenAI verification · 2026-12-21

Cloudflare reported an encrypted `OPENAI_API_KEY` binding on the private generation Worker only. The authenticated staging check then reported 20 available attempts. A separate `npm run staging:smoke -- --live` run submitted one prompt through the mobile UI.

> Make a slow 30-second fox runner with double jump and sparse gaps.

The generation returned HTTP 200 in 3.295 seconds measured from the button action through reading the response. All four requested settings matched. The browser opened the generated private preview, started a round and observed the jump counter advance from one to two in the air. The script counted one generation POST, no uncaught page errors and 19 remaining attempts. The limit applies across staging and resets at midnight UTC.

This test covers configuration of the existing rooftop runner. The preview is temporary and has no public play link. The script saves the preview and jump screenshots in the ignored `local-report/` directory on the test machine.

## Still unverified

- Physical iPhone, iPad, Android hardware and native software keyboards. The test profiles emulate viewport size and input type.
- Relevance across a broader prompt set and exact billing. The 20-prompt live benchmark is deferred. The local adapter is off by default.
- Hosted CI, public game publishing, production traffic and all later milestones.
