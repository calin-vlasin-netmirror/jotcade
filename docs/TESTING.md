# Jotcade test and release plan

[Implementation milestones](IMPLEMENTATION-PLAN.md#delivery-sequence) · [20 generation cases](qa/runner-prompts.json) · [20 review steps](qa/review-cases.json) · [8 revenue cases](qa/revenue-cases.json)

**Status** · [Milestone 1 test report](qa/MILESTONE-1.md) · [Run the suite](../README.md#run-the-checks). The sections below also describe later milestones. A test without a recorded result is **Not run**.

The developer shipping a feature also delivers its automated tests, fixes failures and adds a regression case for every reproduced bug. The owner gets a short release report and the evidence behind any failure. The process assumes no dedicated tester.

## Interface regression checks

The [visual identity](brand.md) includes the logo, cover artwork and typography. The browser checks for the redesigned creator and player experience live in [scripts/design.mjs](../scripts/design.mjs).

Prepare the staging web build and two local Workers, then run the interface checks against a disposable database.

```sh
npm run build:staging
npx wrangler deploy --dry-run --outdir .tmp/worker-ai --config wrangler.ai.jsonc
npx wrangler deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc
npm run test:design
npm run test:free
```

The design suite tests guest access, search and reset, a 3D starter, tab-local draft recovery, guide navigation, the prompt builder, mobile preview and the four account pages. It records screenshots under `.tmp/interface-local`. The Creative suite exercises creation, play, edits and publication using an OpenAI fixture.

After a staging deployment, `npm run test:design -- --staging` uses the existing local staging login and creates a temporary test creator. It removes the account on exit. It blocks browser writes to the API and sends only the account setup and cleanup requests outside the page. Screenshots go to `.tmp/interface-staging`. The test does not call OpenAI.

### Planning checks completed

| Scope | Result | What remains |
| --- | --- | --- |
| Revenue calculator | 8 of 8 examples matched the planning calculator's JavaScript using simulated form inputs, including zero ads, break-even and cent rounding. | Verify the application ledger and payout workflow once they exist. |
| Runner prompts | [AI editing checks](qa/AI-EDITING.md) exercise 10 creations and 10 edits on the local Workers with a simulated provider. | Record live model scores separately from simulated results. |
| Player reviews | The [automated checks](qa/GAME-REVIEWS.md) exercise all 20 examples on SQLite, guest sign-in, eligibility and moderation. | Recheck the public page after each deployment. Keep synthetic votes on the local Worker. |
| Jotcade application | Local simulation, browser tests and mock provider checks are implemented. | Verify staging and physical devices before the pilot. |

## Two separate release decisions

1. **Can we deploy this version of Jotcade?** Build, run the applicable tests below in an isolated environment, then verify the exact deployment candidate in staging. A required failure, timeout or missing result blocks promotion. Keep the previous working build available.
2. **Can a creator publish this particular game?** Check the exact game version, assets and engine build before publishing. A failure holds only that candidate. Keep the previous published version at its existing URL. Give the creator a specific reason, a way to retry the check and a way back to the last playable version.

## Automation schedule

| When | What runs | Evidence |
| --- | --- | --- |
| Every change, starting in milestone 1 | Build and type checks, game rules, data validation, tests for changed features and the guest play journey. | First failing step, expected and actual result, browser trace on failure. |
| Each generated version | Check game data, assets, reachability and a short headless playthrough in the real runtime. | Version, engine, asset manifest, seed, input sequence and failure location. |
| Each publish or update | Check the candidate in an isolated player with keyboard and touch. Verify the release manifest, public URL and previous version recovery. | Candidate ID, exact tested build, device profiles and play results. |
| Nightly once staging exists | Run the full browser and viewport matrix, repeat seeded runs, simulate offline recovery, duplicate jobs, failed payments and slow assets. | Failure history, redacted screenshots, traces and clips for failed runs. |
| Before the pilot and material input or layout changes | Repeat the [phone and tablet checks](RESPONSIVE-DESIGN.md#release-checks) on actual devices using a device service or available hardware. | Device, OS, browser and observed results. Report unavailable devices as unverified. |
| After deployment | From outside the signed-in environment, open a dedicated canary game, start, score, restart and check the admin health summary. | Build, URL status, first playable frame, action result and time. Exclude synthetic sessions from real metrics, ads and balances. |

**Proposed tools.** Use Vitest for rules and accounting, a disposable database for permissions and concurrent transactions, and Playwright for browser flows in Chromium, Firefox and WebKit. Run the suite in continuous integration. Capture a trace on failure. Keep screenshots deterministic by fixing the scene, clock and seed. A screenshot alone cannot establish that the player can jump or finish a level.

## How the automated player works

Use a fixed simulation tick and repeatable seeds. A test-only observer reads position, score, collisions, round state and elapsed game time. The player sends the same input events a visitor uses. Do not move the character by writing to its coordinates or changing physics. Compare important state changes with visible frames and the displayed score.

| Check | Required result |
| --- | --- |
| Load | Resolve every required asset. Reach a nonblank start frame. Start the clock and observe movement after input. Missing assets, frozen simulation and uncaught exceptions fail the check. |
| Movement and scoring | Hold a direction and jump together. Collect one coin. Award its configured value exactly once. Confirm a second airborne jump works only when enabled. |
| Loss and replay | Deliberately miss a landing. See the correct end state. Restart twice. Reset round state and verify that each input and coin still counts once. |
| Finite course | Find a path using the engine's actual movement limits. Replay it with ordinary inputs through the finish. An unreachable gap fails. If the search times out, report **Inconclusive** and withhold publication pending a successful run. |
| Endless mode, once supported | Check transitions between generated obstacle groups for a reachable continuation. As an initial target, survive 60 seconds on each of five recorded seeds. Sampled runs cannot prove every future sequence is playable. |
| Interruption | Pause, rotate, switch away and return. Clear held inputs, retain score and resume from the same position. In a small window verify that controls never obscure the next obstacle. |

Reuse a passing result only when the game version, engine, asset manifest and test suite version all match. A failed check must never trigger a paid repair loop. Any later model-assisted repair uses a separately budgeted action, creates a new draft and repeats the checks.

## Critical scenarios by milestone

Use prepared accounts for an owner with MFA, two unrelated creators and a guest with an empty browser profile. Use an isolated test database, fixed assets and simulated provider responses. No routine suite may call a paid AI endpoint, load live ads, pay anyone or modify production data.

| ID | Exercise | Pass condition |
| --- | --- | --- |
| M1-01 | Run Rooftop Rush with keyboard, then touch. Test a valid level, a missing sprite, a frozen clock and an impossible gap. | The valid run can win, lose and restart. The other four cases each produce a useful failure. |
| M1-02 | Test narrow and wide layouts, portrait and landscape, a software keyboard and large text. | All actions stay accessible. Page scroll works outside the touch controls. No unexpected AI calls. |
| M2-01 | Create a draft, add double jump, refresh, restore the old version and reopen it. | Only the requested mechanic changes. Recovery retains the correct draft and restoration uses no credits. |
| M2-02 | Open the same draft in two tabs and deliver the older edit last. Try to access it from the second creator's account. | A stale edit cannot overwrite newer work. The other creator cannot read or modify it. |
| M3-01 | Check admin UI and API access as guest, creator, owner without MFA and revoked owner. | All are denied. Only the verified current owner can change a limit. The audit record contains no secret. |
| M3-02 | Compete for one remaining allowance, redeliver a job, refresh and pause the queue. | At most one simulated provider call and one debit. A paused queued job never starts. Published games remain playable. |
| M4-01 | Publish an unlisted game, open the link signed out, edit privately and republish. | The guest plays with no account. The original version remains live until the same link switches to the approved update. |
| M4-02 | Break an update during upload, rotate the unlisted link, publish publicly, then withdraw. | A failed update leaves the previous game intact. Retired links and withdrawn manifests stop loading. A preview bot records zero plays. |
| M4-03 | Decline a reward, simulate no ad, then deliver one completion twice. | Free replay always works. One eligible completion grants exactly one extra life. Test impressions never create payable income. |
| M4-04 | Complete the [review checks](#review-checks) on a public game. | Anyone can play. Only eligible accounts post. Drafts survive login. Counts, averages and visibility agree on every surface. |
| M5-01 | Simulate refusal, truncated output, invalid data, an unknown asset, a rate limit and a timeout after submission. | Keep the previous playable draft. Return the failed creator allowance. Preserve known provider costs and hold unknown charges for reconciliation. No automatic paid retry. |
| M5-02 | Change the generation model or prompt template. Compare against the fixed prompt set below. | Each passing output satisfies requested fields and the runtime checks. Record regressions per prompt. |
| M6-01 | Import a $600 statement with a $60 adjustment twice. Simulate a failed payout followed by a successful retry. | One $540 settlement, $432 creator share, $108 platform share. One simulated successful payout. Real withdrawable amount remains zero. |
| M6-02 | Restore a backup into an isolated environment and redeploy the previous compatible player. | Compare draft counts, published version IDs, financial totals and one signed-out playthrough. Keep withdrawn games unavailable. |
| M6-03 | Increase simulated guest traffic on staging to the expected pilot peak, then exercise slow delivery and a failed asset request. | Record concurrent sessions, error rate and time to playable state. Agree targets from the first baseline. Report capacity only for loads actually tested. |

### Review checks

Replay [RV01–RV20](qa/review-cases.json) in order against an isolated database, starting from the supplied empty game. Check the action result and the public summary after every step. Compare the API response with Explore, the game page and My Games. A hidden summary must reveal no count, text or average.

| Additional test | Expected result |
| --- | --- |
| Finish a round as a guest, draft a review, cancel sign-in and replay. Then sign in and submit. | Replay never depends on sign-in. Restore the draft in the same browser. Post only on confirmation. A reviewer cannot enter creator-only features. |
| Use a preview, page open, unlisted round, another game's session or expired reference to post. | Reject each submission. A subsequent eligible public round allows a review. No OpenAI calls. |
| Submit two different requests for the same account and game simultaneously. Retry after a lost response. | One row and one vote. A conflicting request cannot silently replace the first review. |
| Submit 0, 6, 2.5, missing stars, blank text, 500 characters and 501 characters. | Reject invalid scores and overlong text. Accept a valid rating with blank text or 500 characters. Render user text literally. |
| Hide a reported review and attempt an edit or a release update. | The author and creator cannot undo moderation. A moderator can restore a nondeleted review with an audit record. |
| Post from a stale tab after the game becomes unlisted. Check previously loaded pages and direct data requests. | No new review is accepted. The next response exposes no prior review data. |

### Generation benchmark

Use [runner-prompts.json](qa/runner-prompts.json) as the proposed test data contract. Map its field names to the final game schema. Check every creation against the listed expectations. Start each edit independently from the same base game. Compare all base fields, preserving those outside the requested change. For double jump, also demonstrate a second airborne jump and rejection of a third.

Use recorded or simulated responses in routine tests. The separate live OpenAI benchmark runs only in staging with a dedicated budget and a recorded model and prompt version. Stop at the cap and mark unfinished cases **Not run**. A mock run cannot establish live model quality. Require at least 18 of 20 relevant, playable results in the complete benchmark before pilot rollout. Each candidate must still pass its own checks to publish.

### Money checks

Apply each [revenue case](qa/revenue-cases.json) independently to the defaults. Compare impressions, receipts, both shares and the platform contribution after costs. Round to cents and allocate the remainder to the platform so the split always reconciles. These planning examples test arithmetic. Actual payout eligibility comes from the [settlement rules](MONETIZATION.md#payment-and-reporting).

## What the owner sees

Add **Quality** to Super Admin. Show the latest build, timestamp, passed, failed and unrun checks, the last successful guest play and the affected game or feature. Keep failure evidence private, short-lived and free of credentials, personal data and private prompts. Show a clear next action, such as “Version 7 held. Jump cannot clear gap 4. Version 6 is still live.”

When a test fails, reproduce it using the recorded inputs, fix the cause and run the failed case plus the affected suite again. Keep the original failure visible if a retry passes. If a live release breaks the guest journey, stop further promotion, restore the last compatible release where safe and repeat the external check. Never undo a safety takedown as part of a rollback.

Use [player reviews](GAME-REVIEWS.md) for difficulty, enjoyment and control feel. Route **Report a game issue** to the private support queue. A bug report never counts as a star rating. Use reproducible reports to add regression tests.
