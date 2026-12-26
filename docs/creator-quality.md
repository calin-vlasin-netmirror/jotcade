# Checking a Jotcade release

## Three different kinds of evidence

1. A reproducible input sequence on the actual interpreter checks game behavior. A win needs a terminal state. A pretty frame or progress counter alone cannot establish a win.
2. An independent review can flag mismatches between the request and the implemented features. Keep specific creator checks intact across repair attempts. A proposed path from the generator remains a prediction until it runs.
3. A browser test checks what players can open, see, operate, recover and share. Use real taps, keyboard input, release versions and guest sessions in addition to interpreter checks.

The release work used [OpenAI’s evaluation guide](https://developers.openai.com/api/docs/guides/evaluation-best-practices/) for task-specific cases and held-out examples, [Roblox’s onboarding guide](https://create.roblox.com/docs/production/game-design/onboarding) for early interaction, [itch.io’s creator guidelines](https://itch.io/docs/creators/quality-guidelines) for real screenshots and usable controls, and [Epic’s publishing workflow](https://dev.epicgames.com/documentation/en-us/fortnite/publishing-from-the-creator-portal-in-fortnite-creative) for separating tests from a public release.

## Try the workflow

- Visit [Northlight Keeper](https://staging.jotcade.com/try#orbit.Lagoon.90.2) or [Pearlbound](https://staging.jotcade.com/try#pearl.Strong.36.100). The URL carries only a validated selection of presets. Play, change the settings and copy a link before signing in. Signing in lets you save a private copy and edit it in Studio.
- For a new Creative game, use Prompt builder to specify a player action and an expected outcome. Put an early move that must stay blocked alongside the successful sequence. Keep other paths separate for independent evaluation.
- Select **Test game** on a supported single-player Creative program. Check the opening, locate a tap on the sampled frame or put together a sequence of controls. Use **Find a win** to look for a reachable outcome. A saved check may already supply one. [How the search works](creative-route-finder.md).
- Select **What if I skip a move?** to compare outcomes. Up to four variants replace one command with neutral input for the same duration, including synthetic releases. A shortcut can be intentional. A negative result only describes the specific route tested.
- A precise score edit can explicitly include the winning assertion. For example, “Only change the final reward from 100 to 175 points. Update the score tests.” The stored test must match the old exact score, the new value must come from the request, and the old and new runs must both win at the same tick with the same actions. Intermediate scores, inequality checks and other actions are left alone. This applies to the stored Creative checks in a supported exact numeric edit. Local pinned scenarios remain independent.
- Open **Show replay** and **Pin check**. The browser retains the pin for the game on this device. Review a later revision or preview a [Balance](creative-balance-format.md) edit on the same route. Compare the outcome, tick and score before applying. A missed reward target should remain visible.
- When a Studio build loses its response, [recover the pending proposal](studio-build-recovery.md) under the original account. Another tab that saved or generated a newer version takes precedence. Reload the latest thread before saving older work.
- Use the [visual controls](creative-visuals.md) for supported commands. A terrain surface changes appearance. Collision and game rules are defined separately. [Input patterns](creative-sequences.md) and [timers](creative-deadlines.md) can link rules across genres.
- A local [highlight](creative-highlights.md) records a short replay. A [launch poster](launch-poster.md) links to the active release. Revoking an unlisted link stops access through that link. A downloaded file remains available.

## Offline distribution

**My Games → Export game** checks the current public release, its identifier, compatibility and slug. A creator confirms distribution rights and chooses **Download ZIP** for the full hosted player or **Download HTML** for a self-contained desktop browser copy when eligible.

The HTML option targets single-player Creative programs using built-in assets. It excludes private/unlisted drafts, premium editions, shops, hosted conversations, custom Duo, separate art files and licensed Studio nodes. Its input is an allow-list of playable project fields with blank design memory, attribution when applicable and no account/session values. Script files in the gameplay format are part of the copy, including any comments written in them. Do not put secrets in games. The browser still needs WebGL 2 for 3D. The offline file runs without network services or cloud progress. Hosting a ZIP uses the separate HTTPS installation workflow. Neither option recalls downloaded copies after a release changes.

## Local gate

Run from the workspace root using the project's Node version and installed Playwright browsers. The browser suite includes desktop and emulated touch sizes. It uses local Workers, generated test identities and simulated providers.

- `npm run build:staging` checks TypeScript, builds the app, then packages both players.
- `node node_modules/vitest/vitest.mjs run --shard=1/3 --maxWorkers=3 --testTimeout=20000 --hookTimeout=25000`. Run all three shard numbers with the same file list. Treat a process exit without a complete report as inconclusive.
- `node scripts/creator-journeys.mjs` builds both Worker bundles locally and records scenario status in `local-report/journeys/results.json`. For one suite, pass the script stem, for example `node scripts/creator-journeys.mjs route-finder-local`.
- `node scripts/reef-preview.mjs` checks the full command list against Pearlbound at tick zero. After an intentional change use `--write` and verify all 27 setting combinations. Run `node scripts/try-atlas-local.mjs --hardware` to check the 3D preview.
- `node scripts/try-speed-local.mjs dist-staging --hardware` measures the first view, fallback and cleanup. `node scripts/creative-panorama-check.mjs --hardware` replays a real flight, measures CPU and GPU frame times, and checks weather/sky cleanup. Also run `node scripts/surfaces-local.mjs --hardware` and `node scripts/clip-local.mjs --hardware`. Run graphics comparisons separately from other workloads. Frame timings vary with GPU, power and background load.
- `node scripts/launch-poster-local.mjs dist-staging --decode` uses local OpenCV to verify the decoded links. No scan is sent to a third party.

## Staging checks

The following require an authorized session. Use the matching local build. Never send a real player's prompts, cookies, keys or account details to the evaluation harness.

- `node scripts/staging-smoke.mjs` checks the staging password gate, game catalog, release history and mobile gameplay without an AI request.
- `node scripts/staging-guest-check.mjs` visits the two Playground remixes in Chromium, WebKit and Firefox. It checks a short playable interaction, URL settings, switching, 3D refresh, narrow widths and the placement of the release button. Only GET requests against the staging origin are permitted. Browser engine and viewport coverage do not certify actual phones. Use `--local chromium` for a development check.
- `node scripts/experience-profile.mjs after --resources --budget` samples each route at 390 and 1440 CSS pixels. It rejects mismatched shells, page errors, overflow and budget overruns. Transferred resource bytes exclude the HTML document. Script sizes are local gzip estimates for requested assets. These are controlled samples. [Web Vitals guidance](https://web.dev/articles/vitals) uses field data at the 75th percentile across visits and device classes. Keyboard checks also consider [unobscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html).
- `node scripts/creator-eval.mjs <case> <fresh-tag> --metered-staging` makes one paid Studio request with a fresh disposable creator. Internal attempted generations, reviews and repairs may use several model calls. Never put this command in a default CI job. A receipt covers the whole request. Keep the failed results and check account deletion even on a rejection.
- The test corpus includes keyboard chords, control order, blocked gates, disappearing inventory, a deadline boundary, pointer gestures, 3D navigation and a scoped reward edit. Only the two named checks in `contract` are included in the request. The harness replays independent paths against the saved version, checks the recovery record lifecycle and captures the actual player. `remix` compares rendering commands, state and the reward formula on every tick. A matching draw list is separate from pixel-perfect identity across drivers.
- `node scripts/composition-staging.mjs --2d --edit-release` also meters a creation and an edit. It produces a temporary unlisted link, verifies a guest win and withdraws the link. Check withdrawal and account cleanup in the log.

## Reproducing this release's local evidence pack

The scripts here depend on the controlled fixture data from this sprint. Keep the generated package out of the deployment directory. All scripts run locally except the explicit staging checks.

1. Keep the original numbered receipts in `local-report/quality/`, including any failed builds. The prompts are in `scripts/creator-cases.mjs`. `node scripts/quality-ledger.mjs --summary` requires a recorded cost for every metered evaluation and account cleanup for each created user. The three retrospective scene findings are applied separately from the raw results. Update those review notes when running a new campaign.
2. Run `node scripts/quality-arcade.mjs` then `node scripts/quality-cover.mjs` to capture the hand-authored visual remix. The source is `scripts/quality-orbit.mjs`. Its game rules and controls remain those generated for the original R17 test. The original R17 score stays unchanged in the evaluation ledger. This replays the independent outcomes, tests the selected bonus edit, revalidates the sanitized projects through Studio's importer, and packages playable HTML files with their JSON counterparts. Only use controlled, redistributable projects for these fixtures.
3. When authorized, `node scripts/quality-import-check.mjs --staging` creates a disposable user, previews each of these imports, saves one private project per dimension and checks both players. It blocks unrelated browser writes including AI generation and never publishes. It then removes the disposable account.
4. Run `node scripts/quality-touch.mjs` for the two offline touch victories. Run `node scripts/quality-report.mjs 0.1.N i after` with the actual release, common Vitest report suffix and matching measurement profile. It uses the local journey manifest, baseline and final load profiles, measured GPU data, screenshots and silent replay clips from this sprint. Pass `--draft` for preview without creating an archive.
5. Use `node scripts/quality-report-check.mjs` with Playwright to check the local links, proof controls, prompt selection fallback, media and responsive layout with the network disabled. Finish with `node scripts/quality-package-check.mjs` to compare the archive to the verified games, match the embedded scripts to their exportable projects, and verify the offline and staging reports. The end product is `local-report/quality/Jotcade.zip`. Unpack it before opening `Jotcade/index.html`.

## Remaining limits

The interpreter has a bounded language, simulation work budget and supported rendering commands. A search that finds no winning route does not prove the game impossible. Creator tests, independent game-specific cases and human visual review remain useful. Do not present success on this small, deliberately difficult evaluation set as an overall generation rate, security audit, physical-device certification or production service guarantee.
