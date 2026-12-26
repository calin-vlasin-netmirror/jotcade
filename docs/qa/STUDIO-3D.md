# 3D release checks

The [Studio guide](../STUDIO-3D.md) covers creator and player controls.

| Check | Coverage |
| --- | --- |
| `npm test` | Mode selection and discussion context, scene and artwork validation, coordinate bounds, all endings, conversion without changing the previous revision, compatibility, movement, combat, achievements and deterministic replay |
| `npm run test:e2e` | Existing desktop, tablet, phone and Firefox regression tests |
| `npm run staging:test` | Compiled Workers, authentication and account lifecycle, AI metering, target selection, publishing and guest access with fixtures |
| `npm run test:3d` | Real Chromium WebGL renderer on a local site with two compiled Workers, simulated creation and editing in Romanian, preview before saving, two versions, public guest play from an unlisted link, cloud save isolation and restoration |
| `npm run test:chains` | AI guide memory and branching quest chains with local simulated responses |
| `npm run test:performance:3d` | All stages, three bosses, 15 optional quests, purchases, input packing, full save replay and verified gate reuse |

## Reference run

The Giovanni example finished with 7,190 points on a fully scripted route. Its 8,051-byte game specification produced up to 68 active objects and a peak 9,062-byte frame. A CPU sample under concurrent test load measured 35,570 ticks per second, 0.040 ms p95 per simulation step including snapshot, a 74.75 ms median full replay and 7.55 ms median replay from the last verified gate. The latter needed only 983 ticks. These numbers are observations on the development machine.

The Chromium test records draw calls and triangle counts. It uses SwiftShader to test WebGL even without a hardware GPU. Browser viewport and multi-touch emulation cover layout and interaction. Performance on physical phones, GPU drivers and thermal limits still require device testing.

## Before a public rollout

Check a low-end Android device and Safari on iOS with touch, backgrounding, WebGL context loss and recovery. Inspect the longest possible sessions with multiple art edits. Keep real OpenAI tests separate from CI and review staging costs and limits before opening access beyond the test group.

## Staging verification

Site version `44b5fcd3-058f-4a98-9ca2-bd5285d08e15` and private generator `022252f0-bcc5-438c-982d-5107e69d0596` were verified with a temporary creator. Twelve deployed assets matched the build in four consecutive checks. Existing public 2D games and the mobile Runner smoke test passed.

The initial real generation returned a valid three-stage campaign but omitted double jump on at least one stage. A regression test now covers applying explicit global abilities across every level and retaining gameplay on a requested visual-only edit. The second real run built a three-stage game with a final boss and double jump throughout. The next Romanian prompt switched to first person and sunset and generated a blue crystal collectible. After saving v2 and reloading the page, the 3D preview ran with the requested changes. The temporary accounts were removed. The three provider receipts together estimated USD 0.006221.

The final unit and integration suite reported 326 passing tests in 31 files. The browser suite reported 35 passing checks. Cloud save restoration across cosmetic, gameplay-changing and reverted releases, along with anonymous mobile play, was exercised on the locally compiled Workers.
