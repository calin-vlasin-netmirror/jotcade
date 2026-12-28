# Creator economy and marketplace · stages 31–32

Open **My Games → Marketplace** on staging. Each account begins with 1,000 test coins. Sellers can also offer a one-time **Stripe sandbox** card purchase. Test coins and Stripe settlements have separate ledgers. Neither has cash value or funds AI credits. Production disables the marketplace. Visitors without an account can browse the same offers in the [public market](contests-and-market.md#public-market).

## Test a Stripe Connect sale

1. Both the creator and their collaborator complete individual sandbox onboarding in **My Games → Earnings & payouts**. Use [Stripe test data](https://docs.stripe.com/connect/testing). Refresh the account status after onboarding. Marketplace requires two distinct active transfer recipients for a shared sale. A solo listing requires only its owner. The existing shared Club recipient is never a fallback.
2. In **Marketplace → List**, select a published product, set a price of 50–1,000 in steps of five, turn on **Offer Stripe test checkout**, confirm the listing and save. The numerical price also specifies USD cents for a card order. For example, 525 offers a choice between 525 test coins and a $5.25 sandbox card payment. No exchange of balances is possible. Older listings remain coin-only until opted in.
3. For a split, invite a collaborator from **Earnings**. Have them accept under **Library** before starting Checkout. A pending invitation reserves no share. The two recipients cannot buy their own shared listing. The Stripe button appears only for eligible buyers once all accepted participants are ready.
4. Use a third account to browse and click **Stripe test**. Use a [Stripe test card](https://docs.stripe.com/testing) only on Stripe's hosted page. On return Jotcade verifies the original session. The order can also be resumed or canceled in Marketplace. A cancel link alone cannot expire the session. A pending order prevents another purchase of the same listing with either method.
5. Check the buyer's **Library**, both partners' **Earnings**, and the separate Marketplace totals in **Super Admin → Finance**. With a 25% collaboration on a standard $5.25 sale, $3.15 goes to the owner and $1.05 to the collaborator. Jotcade retains $1.05 before processor fees. These amounts are USD allocations. Actual Stripe transfers use the charge balance currency with rounding down per recipient. A transfer does not certify bank payout.
6. Request a full refund from **Library** within 14 days. The seller approves in **Earnings**. Verify both transfer reversals, the refunded receipt and the end of premium access. No coins change hands. The creator's later partnership changes do not retarget a past payout.

### Confirmation and recovery

Jotcade uses [separate charges and transfers](https://docs.stripe.com/connect/separate-charges-and-transfers). The existing signed Studio webhook and the buyer's status check both wake the same order. The server reads Checkout, the PaymentIntent and charge, then verifies each transfer against its source and recipient. A successful redirect cannot create a grant. A durable reservation, retry alarm and Stripe idempotency keys protect against competing callbacks. Failed delivery after price, visibility, hold or collaborator changes triggers a full refund. An interrupted transfer can be resumed without repeating the other leg. The order stays pending until the refund and every applicable reversal are confirmed.

Use **Check status** to recover a delayed response. For **Under review**, compare the sandbox charge, refund, transfers and reversal records in Stripe before any manual action. Partial external refunds and disputes require operator review. The Marketplace offers full refunds only. Existing subscription and sponsorship refund tools use separate payment types. Never paste a card number, checkout URL, customer record or secret into a support ticket.

## Offer a premium edition

1. Publish the free game publicly. Save a newer draft with different gameplay. A title or description edit alone does not qualify.
2. In **Marketplace → List**, choose the public game and **Premium edition**. Choose 5–1,000 test coins in steps of five. Review the exact draft number, title, description and gameplay before authorizing the listing.
3. The shop displays the edition title and description. A buyer can play a fixed snapshot with its gameplay scripts. The seller's later draft changes do not change that snapshot. A different edition requires a new public base revision. The game must pass the normal simulation check. Arena and NPC chat projects are excluded.
4. Buyers open **Test shop → Play edition** from the public game, including after delisting. Creators can also use **Marketplace → Library**. The original release remains free. Premium play has no cloud saves, online play, custom asset attachments or editing rights. Withdrawing or blocking the base game suspends access. A refund ends the buyer's access.

The server returns the premium snapshot only to the owner or a buyer with an active order. It omits prompt, creative memory, chat, private custom art, support settings and project metadata. Playable scripts are visible to buyers. Never put secrets in scripts. The public text checks also run on listings, partner invitations and premium drafts. They can flag contact details, credential patterns and requests for personal information. They cannot identify every unsafe string or inspect image content.

## Invite a partner and compare proceeds

In **Earnings**, expand **Invite a collaborator** on a current listing. Choose a creator who has a public game and allocate 5–75% of creator proceeds in five-point increments. The creator must accept in **Library**. Each listing supports one partner. A partner may start an editable private copy of the free release. The seller sees a link to a proposal only after the partner publishes it publicly. The copy credits its original public release. Either creator may end future sharing in **Library**. Each party keeps their own draft.

The standard creator pool is 80% of the test price. Frames, passes and premium editions have a **Creator link** in **Earnings**. A signed-in player's first store view for that listing must come through the matching link to qualify for 90%. An earlier marketplace browse counts as a first view. Each link credits only its own item.

The ledger rounds down the pool, then rounds down the partner amount. The owner keeps the rest of the pool. For 105 coins with a 25% partner share, a standard order assigns 63 to the owner, 21 to the partner and 21 to the platform. A qualifying creator link assigns 71, 23 and 11 respectively. The seller sees both channels and a suggested next step based on price, visits, sales and repeat visits. These suggestions use fixed rules and perform no generation requests.

### Help me earn

Expand **Help me earn** on a current listing in **Earnings**. Try a test price, number of new visitors and percentage who might buy. The default example assumes 100 visitors and 5% buyers. **Use observed** copies the listing's purchase rate, rounded to one decimal place. Small samples can be misleading.

The calculator rounds expected purchases down and shows test coins per sale and in total before refunds. It uses only accepted partner splits. Eligible items show a second scenario where every buyer qualifies for the creator link. **Review price in List** copies a proposed price into the listing form. Nothing changes until you confirm the terms and save the listing. A premium listing remains tied to its original edition.

## Reuse a purchase

| Product | How to use it |
| --- | --- |
| Editable template or FPS map pack | Choose **Open copy** in Browse or Library. Edit the private game and publish a variation. The copy includes gameplay, maps and built-in art selections. Custom artwork, chat, prompts and creative memory stay with the seller. |
| Contest licence | Choose **Create a contest** in Browse or Library. The buyer runs the exact listed version under their own brand and receives no project files. See [contests](contests-and-market.md#contest-licence). |
| 2D artwork or 3D model pack | Review the included slots, then open **Art Studio** in a compatible project. Select a matching slot and apply the copied asset. Imports and other assets with local data are eligible. Remote-only files and previously purchased copies are excluded. |
| Logic modules | In a Creative program open **Project files → Reusable modules → My purchases**. Choose a file or select **Review complete pack** for dependencies. **Add functions only** installs helpers. **Install & connect** also wires any declared [SDK hooks](module-sdk.md). A name clash with different code stops installation. Identical files are skipped. The project must still pass the normal source budget and simulation checks. |
| Procedural sound, texture or animation packs | Sellers publish a helper named `audio_pack`, `texture_pack` or `animation_pack`. Each single-file listing delivers that file alone. Use a logic pack for multiple dependent files. |

**Library** includes up to 100 recent test orders. **Save receipt** downloads a dated JSON record of the buyer, seller, source release, product, price, permissions and refund state. A saved receipt is a snapshot. Current entitlement is checked on the server. A purchase permits use of the asset inside a game. Standalone resale is excluded. The system checks exact module and template fingerprints and tracks transferred artwork. It cannot identify every modified or manually reimported copy.

## Refunds and limits

Request a refund within 14 days of a paid order. The seller resolves it from **Earnings**. An open case pauses simulated settlement for the seller and affected partner. A moderation hold remains in place for both after project removal until a moderator resolves it. A coin refund restores the buyer's coins and reverses the original shares even after the partnership ends. A previous simulated settlement may leave a negative balance. A Stripe order always follows the card refund procedure above.

Refunds remove access to the edition, cosmetic, purchased module download or transferred artwork. Private projects remain. New publication of an affected template copy or attached refunded artwork is blocked. Remove a refunded attachment before saving or publishing the game again. Creators must stop using refunded content in existing releases, manual copies and exports themselves. Purchases and receipts are sandbox records and may disappear when a source game or account is permanently deleted.

## Local verification

Run `node node_modules/vitest/vitest.mjs run src/MarketTools.test.ts server/staging/games.test.ts server/staging/gameManagement.test.ts server/staging/gameIssues.test.ts`. The tests use disposable SQLite Durable Objects and fixed local identities. They cover purchase retries, premium access after delisting, hidden drafts, collaboration consent, source attribution, fee rounding, refunds after a split ends, reusable image data and dependent module imports. No live checkout, deployment or AI calls are required.

With a fresh staging build and the local site and AI worker bundles already generated, run `node scripts/marketplace-local.mjs` for the 360px, 390px and 1,280px browser workflow. It checks the calculator, pricing consent, checkout using test coins, edition playback, receipt download, refund and private copy. Screenshots go to `.tmp/marketplace-*.png`.
