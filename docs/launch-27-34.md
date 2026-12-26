# Jotcade Studio and player pilot · 27–34

## Try a complete loop

1. In Studio save a project and open **Director**. Describe the intended outcome and non-negotiable mechanics. Start the preview before opening Director for the optional frame review. Decide whether to share the visible frame. Review the plan, save it and send an individual step to chat. Generate changes, check the proposed version and apply only after testing. See the [Director guide](game-director.md) for limitations.
2. In [Art Studio](art-studio.md) import a texture or a [model](CREATIVE-MODELS.md), reuse a character across stages and export a promo image. Check animation states in play. Imported model support is bounded by the runtime format.
3. Publish a public single-player game. In **My Games → Player insights → Open playtest lab**, use **Find my players** to copy links for Discord, TikTok, YouTube or a newsletter. Compare the number of starts and verified finishes per channel. The creator shares these links. Jotcade does not send or buy traffic.
4. Start an A/B test for the opening tip. A keeps the original opening and B shows the instructions for five seconds. Press **Original** or **Use hint** to stop assigning new test players. Existing tickets keep their original group. Assignments are stable by release and player or browser session. Results accumulate on this release across restarts. Check device mix and sample size before drawing conclusions. The test changes presentation only. Compare past gameplay revisions separately in the release table.
5. The lab can suggest a Studio prompt after ten starts. Review it before generating. In Director choose **Make it better** to opt into an AI review of aggregate results. Never rely on an inferred dropout cause alone. Inspect the draft, run the suggested checks and use version history if needed.
6. Share a result using **Share score**. The challenge is valid only on the indicated release. An edit to the link changes the target, never the leaderboard. Choose **Play options** before starting to record the first 15 seconds of the canvas on supported browsers. The recording is silent and lives on this device. Save it before leaving. Video capture and input replay are separate.
7. In **Explore**, use the vertical play feed for disposable previews. For persistent saves, ratings and competition open the full game. Follow creator profiles for a list of recent releases, marked read on the current device. Favorites, verified reviews, remix settings and weekly entries are covered in the [discovery guide](studio-21-25.md). The top three eligible titles get a live weekly spotlight. There are no cash prizes. Friend boards only include players who joined the public board.
8. Use [Marketplace](marketplace-31-32.md) for test purchases, partners and channel-specific shares. Sellers can offer Stripe sandbox Checkout alongside simulated coins. The two ledgers are separate. Neither balances nor permissions move to production.

## Measurement boundaries

Open **Likes & comments** on a public game to see up to 40 recent comments. Sign in to like a game. The creator and players with a verified finish can post. Likes are separate from private favorites and star ratings. **Report & hide** sends a comment to **Super Admin → Reports → Reported**. Moderators can dismiss a flag or hide the comment and must give a reason.

- New samples are public, fresh, non-owner review round tickets on creator games. Starts on older releases, private links, resumed rounds, embeds, premium previews and multiplayer rooms can differ from the ordinary play counter. Verified ends use the existing server replay and elapsed-time checks. An unfinished round is not proof that someone quit.
- The opening test, last loss position and link totals are aggregated. Channel names are allowlisted labels, not full referral URLs. Device labels use the primary pointer type. The 10×10 grid uses normalized coordinates at loss for Runner, maze and supported 2D worlds. A missing position is counted separately. Custom scripts do not automatically expose the player location.
- The original signed-in retention table uses first verified finishes. The lab counts subsequent new starts on exactly the first and seventh UTC dates after the first observed start in its observation period. Only closed return dates count. Guest participation is opt-in separately per game. A random local token expires after 30 days. The database uses game-scoped digests. Clearing it stops further use. Account and guest records do not merge. The report uses a rolling cohort window and old rows are pruned in batches during eligible play. A long absence can create a new cohort.
- Repeated identical verified input sequences from the same browser and release raise an aggregate signal after five matches in an hourly bucket. Signatures expire after one hour and are pruned on later finishes. They do not affect money, ranking or accounts.

## Revenue scenarios

Before setting a price, open **Help me earn** in Marketplace earnings. Change visitors, conversion and the test price to compare both sales channels. Scenarios round down to whole purchases and calculate each partner split per order. They do not predict demand or alter an active listing.

## Export

**My Games → Export game** downloads a ZIP for the current public single-player release. Check your rights before distributing. Keep the full contents of web/ together on HTTPS. Use a separate origin or folder per game. The service worker caches packaged files for offline use after the first online installation. A new worker activates after the previous tabs close. Saves are local. The hosted player retains cross-device sync. SDK event subscriptions and the mobile and desktop starter steps are in the archive README. The native projects need local toolchains, app identifiers, review and signing. No store submission or custom DNS occurs.

No Arena server, AI NPC service, exchange, online rankings or payment keys are exported. Distributing the ZIP exposes playable rules and assets. Removing or refunding an item does not remotely erase existing downloads. Confirm the applicable rights again after changes. Do not put secrets in game scripts.

## Operations

**Super Admin → Overview** lists last-day AI costs, request failures, open safety reports and the latest scheduled service check. If a recovery marker is missing or older than seven hours, inspect the scheduled handler and R2 before any rollout. If reservations are stale, inspect the usage queue before reconciling. The public-text filter checks common private contact requests, certain credential patterns and reward scams on release, restoration, reviews and listings. It cannot evaluate all languages, images, context or private chat. Use [human review and sales holds](moderation-26.md).

**Family arcade** is a separate selection of built-in games with no social, login or commerce controls. It is a browser view, not age assurance or an access lock. Public launch still requires an independently verified age and consent workflow, operational moderation coverage, live payment onboarding and tax decisions, production credentials and recovery rehearsal. Keep [production isolated](production-isolation.md) until that work is complete. No ad network is connected.

## Automated checks

Run the staging build and both Worker dry runs before browser tests. Use the local environment for test purchases and publishing.

- `npm test`, `npm run test:e2e`, `npm run check:production`, `npm run test:pilot-load`
- `node scripts/director-live.mjs` then `node scripts/director-improve.mjs` for local simulations
- `npm run test:art:studio`, `npm run test:portable`, `npm run test:launch`, `node scripts/marketplace-local.mjs`
- `node scripts/launch-check.mjs --staging` reads public pages and validates the runtime archive. The separate `node scripts/director-live.mjs --staging --metered` uses real model calls on a temporary private project and removes the account. Do not include that paid run in CI.
