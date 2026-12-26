# Jotcade implementation plan

**Start here** · [MVP scope and first development task](MVP.md) · [Player reviews](GAME-REVIEWS.md) · [Review mockup](design/Jotcade-Game-Reviews.png)

**Local progress** · [Milestone 1](../README.md) includes the demo, four playable variants and automated checks. An [optional local OpenAI adapter](../server/README.md) allows private testing before the shared generation Worker. The deployment plan below still applies to shared environments.

**First release** · An English-language, invite-only creator pilot with public browser games. This is a proposed build order. The screens are design references. No live accounts, domains, spending limits or deployments have been configured.

[Homepage](design/Jotcade-Homepage.png) · [Studio](design/Jotcade-Studio.png) · [Super Admin](design/Jotcade-Super-Admin.png) · [OpenAI and admin setup](ADMIN-AND-OPENAI.md) · [Design prompts](design/IMAGE-PROMPTS.md)

**Phone and tablet** · [Responsive layouts and acceptance tests](RESPONSIVE-DESIGN.md) · [Homepage](design/Jotcade-Homepage-Responsive.png) · [Studio](design/Jotcade-Studio-Responsive.png) · [Super Admin](design/Jotcade-Super-Admin-Responsive.png)

**Publishing and guest play** · [Access, links and player accounts](PUBLISH-AND-PLAY.md) · [Creator and guest screens](design/Jotcade-Publish-and-Play.png)

**Monetization** · [Implementation recommendation](#implementation-recommendation) · [Creator earnings, the platform share and payout checks](MONETIZATION.md)

**Quality** · [Test and release plan](TESTING.md) · [20 game creation and edit cases](qa/runner-prompts.json) · [8 revenue examples](qa/revenue-cases.json)

## What the first release must prove

A creator types “A fox racing across rooftops at sunset,” plays the result, asks for a double jump and sends a working public link to a friend. The friend plays on a phone without creating an account. They can then sign in to review the game. The creator reads the comment and improves the next version at the same address. The owner can see the cost of both AI requests and pause new generations while the link keeps working.

**Release requirement** · Invitations apply to creators only. A friend outside Jotcade can open a published game in a fresh browser, start a round, replay and share it without an account, installation, API key or creator credits. Verify this path with a prepared game before enabling paid AI generation.

The agreed direction is a responsive English interface for phones, tablets and desktops, the Jotcade visual identity, Cloudflare hosting and **OpenAI as the only AI provider**. The scope, model, quotas, hostnames and test targets below are proposals.

### How a game is created

1. The homepage pairs a sample prompt with a matching playable demo. **Surprise me** cycles through prepared examples. Browsing, playing and trying the demo use no OpenAI calls.
2. **Create game** preserves the prompt through sign-in. An invited creator sees their remaining allowance. The server validates the request and reserves budget before scheduling work.
3. OpenAI produces a structured game description. Jotcade validates it and renders it with a tested 2D engine. Studio shows the playable result and its controls.
4. An edit such as “Give the fox a double jump” targets the current version. A valid edit creates a new draft. Undo restores a previous version without another AI call.
5. **Publish** lets the creator review the title, cover and attribution, then choose **Public** or **Unlisted**. **Keep as draft** leaves the current release untouched. After a successful publish, **Copy link**, **Share** and **View game** point to the playable release. Edits stay private until the next explicit publish.
6. A friend opens the shared link and taps **Play now**. The game starts directly on the play page. After a round, **Play again** and **Share score** are available to guests.
7. For public releases, **Rate this game** opens an optional form. Each signed-in player can leave one editable rating per game after playing. The creator sees feedback in **My Games**.

### The main product tradeoff

Start with a side-scrolling runner and a small library of original or licensed sprites, scenery, music and effects. Let the model choose the theme, player, speed, jump count, obstacle patterns, collectibles, scoring and level length. A constrained runtime lets us test reachability, control cost and avoid executing arbitrary generated scripts.

The first build will not support every game idea. Show supported examples before the user spends a generation. If someone requests a 3D racer, explain the limit and offer a supported alternative that they can accept or decline. Keep unrelated game covers out of the live gallery until those games exist. Expand first to a second mechanic such as catch-and-avoid once the runner works consistently.

## Implementation recommendation

### Automated testing from the first build

Ship each feature with repeatable tests and a short pass, fail or missing-evidence report. The developer owns failures and regression tests. Use the [test and release plan](TESTING.md) to check the platform and each generated game independently.

- **Before deploying Jotcade**, run the applicable tests for the exact build. Block promotion on a missing or failed critical check. After deployment, verify the guest journey from outside the signed-in environment.
- **Before publishing a game**, replay the candidate with normal inputs and check loading, movement, scoring, reachability and restart. Hold a broken draft and keep the previous release playable. Show the cause and the affected version in Studio.
- **In Super Admin**, show the test report under **Quality**. Distinguish test data, staging checks and real device results. Use simulated AI, ads and payouts for routine runs.

### Game reviews

Follow the [review rules](GAME-REVIEWS.md). Let guests read feedback and draft a rating after playing. Require sign-in to post. Keep reviews off unlisted releases. Add moderation to the existing **Reports** queue. Ratings never trigger payments, consume AI credits or unlock creator permissions.

### Monetization

Include **Jotcade Monetization** in the architecture from the first playable build. During the pilot, simulate the full path from a game event to a creator statement and a payout. Keep live ad delivery, purchases and transfers disabled. A player can always decline an ad and replay for free without signing in.

Use **80% for the creator and 20% for Jotcade** as the configurable starting split for eligible, settled game receipts. Record the terms for each earning period so a later change cannot alter past earnings. Track Studio subscriptions, AI credits and platform operating costs separately. No payment accrues from a play count alone.

| Component | What to build and test in the pilot | What to activate later |
| --- | --- | --- |
| Ad Manager | In the first game, simulate an optional extra life and a break between rounds. Test completion, refusal, timeout and no ad. | Enable an approved ad partner per eligible release. |
| Creator Earnings | Show a clearly labeled sample statement by game, with adjustments and a zero withdrawable balance. | Display confirmed earnings and payout history from reconciled reports. |
| Revenue Distribution | Apply the split to sample statements. Re-import the same statement to verify the creator is credited only once. | Reconcile actual partner receipts by game, currency and earning period. |
| Payout Management | Simulate monthly payouts, a $50 minimum, balance carryover and failed transfer retries. | Verify recipients and enable transfers through a supported provider. |
| Fraud Detection | Exclude test traffic and duplicate events. Flag unmatched records for review. | Review partner adjustments and suspicious activity before releasing funds. |
| In-game Store | Reserve a place for optional items in the game format. Test a cosmetic unlock with a simulated purchase. | Add checkout, purchase recovery and refunds. |
| Super Admin Revenue Dashboard | Compare sample receipts, creator balances, Jotcade’s share and costs. Test pausing monetization independently of gameplay. | Audit actual statements, exceptions and payout approvals. |

**Pilot acceptance test.** Simulate $600 in estimated receipts and a $60 adjustment. Both dashboards must agree on $540 eligible, $432 for the creator and $108 for Jotcade before its costs. Repeating the import or payout must leave the totals unchanged. No real money moves.

**Before going live**, confirm written permission to share ad revenue, reliable reporting per game, creator terms, payout support and costs. Follow the [commercial rollout checks](MONETIZATION.md#route-to-a-live-ad-pilot) before enabling a limited live test.

## Delivery sequence

Each milestone ends with the [critical scenarios for that milestone](TESTING.md#critical-scenarios-by-milestone) and a demonstration on phone, tablet and desktop. Apply the [responsive acceptance tests](RESPONSIVE-DESIGN.md#release-checks) to each feature as it ships. The first four milestones use prepared content and need no OpenAI key.

| Order | Deliverable | Acceptance test |
| --- | --- | --- |
| 1 · Playable demo | Build the responsive homepage and Rooftop Rush in Phaser with TypeScript. Support touch, keyboard, pause, scoring, game over and restart. | A guest finishes and restarts a run using touch on a phone and tablet and a keyboard on desktop. The browser makes zero AI requests. |
| 2 · Studio and persistence | Add Supabase Auth, open player sign-in, creator invitations, My Games, private drafts, autosave, version history, responsive Studio and a simulated edit. | Rotate a phone and resize a tablet window while editing. The prompt survives. A creator restores an earlier draft. A player cannot access someone else’s project or generate without an invitation. |
| 3 · Owner controls | Protect the admin UI and API, bootstrap one owner, enforce MFA, add budgets, quotas, pause, basic usage reporting and audit records. Exercise them with a simulated provider. | A direct request from a creator fails. Simultaneous jobs cannot use the same remaining budget. Pausing prevents a queued job from starting. |
| 4 · Publishing, play and reviews | Ship the [publish and play flow](PUBLISH-AND-PLAY.md) with a prepared game, isolated delivery, sharing, Explore, play counts, ratings and moderation. | A friend plays signed out and signs in to post. An edit changes the average once. Updates preserve links and reviews. Unlisted games stay out of Explore. Withdrawal blocks new loads. |
| 5 · OpenAI generation | Connect only the staging generation Worker. Add structured output, validation, job status and cost accounting. Calibrate against a fixed prompt set. | Publish the generated fox game and double-jump edit through the same flow. Refusals, invalid results and timeouts preserve the last good version. A repeated click does not trigger another paid call. |
| 6 · Private pilot | Deploy production separately with its own key and limits. Invite ten creators, observe actual sessions and compare estimates with provider usage. | Review the pilot targets below before expanding access. Test emergency pause, restoration and key rotation in staging first. |

**Parallel work.** Build a guest-only play route for the fixed demo in milestone 1. Reuse it for published versions in milestone 4. Studio and owner controls can proceed alongside the runtime.

**Monetization work.** Test game events and simulated rewards in milestones 1–2. Add the owner and creator views, stable game IDs and sample statements in milestones 3–4. In milestones 5–6, compare measured AI and delivery costs with the simulated platform share and run the payout tests.

## Proposed architecture

| Component | Responsibility |
| --- | --- |
| Public app and Studio | React and TypeScript on Cloudflare Workers with static assets. Start with `jotcade.com` and `jotcade.com/studio` for one sign-in flow. |
| Product API | Same-origin `/api` routes validate identity, project ownership, active invitations, quotas and requested versions. They never receive the OpenAI key. |
| Private generation Worker | A Cloudflare Queue delivers job IDs to `jotcade-ai`. This is the only component with the OpenAI credential. Studio can reconnect to a job after a refresh. |
| Super Admin | `admin.jotcade.com` serves its own protected UI and API. The owner manages policy, access, releases and safety controls. |
| Jotcade Monetization | One server-side module owns the [seven monetization components](#implementation-recommendation). The player requests placements and reports game events. Only the server calculates earnings. Keep simulated records separate from future live balances. |
| Data | Supabase Auth and PostgreSQL in [Frankfurt](https://supabase.com/docs/guides/platform/regions) for identities, permissions, project metadata, draft versions and transactional usage records. |
| Game delivery | Store versioned game manifests and art in Cloudflare R2. Keep drafts private. A read-only player endpoint checks the release status and serves approved assets. [R2 delivery options](https://developers.cloudflare.com/r2/buckets/public-buckets/) |

### Runtime and data boundaries

- Define a versioned `GameSpec` with a template ID, allowlisted asset IDs, bounded mechanics, level seed and win or loss conditions. Reject unknown keys, scripts, HTML, arbitrary URLs and impossible layouts. Use the same engine for preview and release.
- Load the player in a restricted sandboxed iframe on an isolated origin with no account cookies or API credentials. Validate messages against the expected frame and schema. Allow only required resources and controls. [MDN iframe guidance](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe)
- Save private drafts in `projects` and immutable `game_versions`. Check the base version before accepting an edit. A stale response must never overwrite newer work.
- A `release` pins the version, engine build and asset manifest. Change the public pointer only after all files are available. Revocation blocks new loads and clears cached public metadata. Previously downloaded files cannot be recalled.
- Store play starts and completions separately from AI usage. Treat browser scores as unverified. Keep email addresses and private prompts out of public manifests and analytics.
- Preserve project, draft and job state independently of the layout. Switching panels, opening the keyboard, rotating the device or using split view must never trigger another paid generation.

## Pilot scorecard

| Metric | Suggested decision point |
| --- | --- |
| Responsive access | Verify the complete create, edit, publish, play and admin flows on phones and tablets in both orientations. Record browser and device results before inviting testers. |
| External play | A recipient on a second device opens a message link and starts the correct version with one tap, without signing in. Count a play only once the game starts. Confirm zero AI requests during play. |
| Generation quality | At least 18 of 20 supported prompts and edits produce a playable, relevant draft without manual repair. All unsafe or invalid specs stay out of the player. |
| Creator activation | At least 7 of 10 invited creators publish and share a link without help. |
| Feedback | Aim for three different games with an independent review. Track review submissions separately from edits and ask which feedback led to an update. |
| Repeat use | At least 3 create a second project within a week. Ask the others what blocked them. |
| Cost and speed | Record median and slow-case time to playable preview, cost per successful draft, and total generation cost divided by unique games first published during the pilot. Include failed and abandoned work. |
| Monetization readiness | Test ad-free replay, simulated rewarded ads and per-game statement reconciliation with no real payouts. Measure repeat play and the observed cost to serve each game. |
| Safety | No cross-account draft access, secret exposure or new unreserved paid calls in the release test suite. Fix any failure before expansion. |

## After the pilot

Validate paid creation credits and a direct sponsor challenge. Follow the [monetization plan](MONETIZATION.md) before testing live ads or creator payouts. Add remix permissions, richer assets and discovery as the library grows. Defer free-form code execution, multiplayer and 3D until there is evidence to justify each one.

**First implementation task.** Build one complete round of Rooftop Rush with a repeatable automated player. Prove it can finish, lose and restart on desktop and mobile. Change one field to enable double jump, then deliberately break one gap and verify the test detects it. Use a prepared game description before connecting a paid API.
