# Jotcade Studio and discovery pilot

## Build a game

In Creative Studio choose **Creative 2D** or **Creative 3D**. Pin a private brief to keep high-priority instructions available during edits. Free projects support up to 32 reusable modules alongside the three core scripts and 120,000 source characters. Rounds can take up to 30 minutes within the simulation budget. Check the playtest report before applying changes. Long deterministic routes can exercise up to 120 seconds. The two repair attempts share the existing total budget and require distinct failures.

In **Project files → Visual layout**, move scenery, add collectibles, patrols, hazards or a score gate and choose a HUD position. Set the player coordinates or choose a tap interaction where available. Check the playable proposal, then apply it. The 3D contact rule tests the X/Z plane. A layout can be handed to a colleague as a file. They import the layout into their project. This does not provide live multi-user editing. Previous saves can be copied into a changed version only if replay validates an equivalent state.

All seven catalog games have **Make your own version**. A [compatible art kit](art-kits.md) keeps the look through play and release. **Art Studio → Hero** can take a horizontal sheet of 2–32 equal frames. Preview it locally and choose the four poses for the runtime. The source strip stays local.

## Share and compare

- At **My Games**, choose **Remix & weekly jam** for a public release. Each opt-in is tied to the current release. A remix is a private copy of playable logic with an attribution link to the public original. Private chat, developer memory, prompts and attached artwork are excluded. Turning off remix prevents future copies. A blocked or withdrawn source no longer has a public link.
- **Explore** shows the latest 100 community titles and the catalog. Follow an author from their handle, then use **For you** or **Following**. The first prioritizes favorites and followed creators, then recent confirmed results. **Trending** counts verified finishes of the current release over seven UTC dates. **Weekly jam** ranks opted-in releases by these rounds since Monday UTC. Includes wins and losses. No cash prizes.
- The daily pick rotates among built-in games at midnight UTC. **Leaderboard & embed** on supported games uses replay-verified finishes. Join before playing to show your handle and score. Leave to delete your scores for the game. Scores are per game release and not a fraud-proof prize system. The embed uses the public projection, runs without account controls and does not support private links or multiplayer rooms.
- **Player insights** only reports aggregated data to the owner. It uses verified rounds on public games. Guests contribute totals. Signed-in D1/D7 retention means a second finish on the respective UTC date after a first finish, after the measured date closes.

## Billing boundaries

[Coins](coins-and-models.md) replace the extra builds below on staging. The offers and prices are the same.

The [stage 26 operations guide](operations-26.md) supersedes the initial Stripe setup below. The sandbox now also requires a validated price catalog and a pinned provider account. Use the single-project provisioning workflow.

**My Games → Creator plans** shows a preview on open staging when the Stripe test configuration is absent. Simulated units never unlock paid use. Reset preview removes only the acting creator's simulations. Unlimited generation on open staging does not spend credits. Prices are pilot USD amounts.

| Offer | USD | Extra builds |
| --- | ---: | ---: |
| Creator | 12.99 per month | 20 |
| Pro | 29.99 per month | 60 |
| Studio | 79.99 per month | 160 |
| Pack | 4.99 once | 10 |

With metering on, the daily grant is spent first. Then the earliest-expiring paid credit covers a successful generation. Failures release the unit. Discussion and NPC limits, shared provider caps and global budgets remain separate. A zero admin allowance blocks builds. Check provider limits and budgets before a metered pilot. The original default USD 0.10 daily hold cannot fund a USD 0.31 Creative reservation.

The staging Worker reads **STRIPE_TEST_SECRET** and **STUDIO_TEST_SIGNING** for Studio Checkout. Use separate signing secrets from the game club. Configure a sandbox webhook for `/api/billing/studio-webhook` with checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, customer.subscription.deleted, charge.refunded, charge.dispute.created and invoice.voided. Configure a billing portal limited to cancellation and payment-method updates. Subscription credits require a full-price, single-line paid invoice. Client redirects grant nothing. Paid packs use a single payment reference. Partial refunds, tax adjustments, reversals without a matching invoice or payment, and dispute resolutions need reconciliation.

A creator can allow game sponsorships in the same discovery dialog. The server looks up **STRIPE_TEST_DESTINATIONS** by immutable game ID. Only a configured recipient and a second signed-in account can start a sponsored placement. A confirmed checkout books seven days showing the sponsor's handle, USD 25 with USD 5 platform fee. The sponsorship statement lists up to 50 non-reversed receipts. It is separate from simulated marketplace orders, sponsor cards and game memberships. No third-party ad inventory is enabled.

Staging accepts only sandbox keys. Before a commercial launch, configure separate production data, live Checkout and webhook credentials, customer and creator onboarding, refund and transfer reconciliation, chargeback handling, moderation, tax and consent flows. There is no live payout job in this pilot.

## Verification

Run the Vitest suite, staging build and both Wrangler dry runs before the local Chromium tests. `node scripts/studio-kits.mjs --sprite` exercises templates and private art. `node scripts/studio-discovery.mjs` covers creator settings, guest access, creator follows, remix, jam entry, plan preview and embedding. Set JOTCADE_CHROMIUM to override the Chromium executable for the latter script. None of these tests require live payment or model requests.
