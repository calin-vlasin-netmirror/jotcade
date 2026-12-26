# How a Jotcade game earns money

For the current [Studio plans and sponsorship checkout](studio-21-25.md#billing-boundaries), use the staging pilot notes. The prices, advertising examples and payout scenarios below are planning assumptions.

Staging includes a [test coin marketplace](production-studio.md#marketplace-and-store) with simulated sales and settlements. The live business model below remains a proposal.

[Implementation recommendation](IMPLEMENTATION-PLAN.md#implementation-recommendation) · [Publishing and guest access](PUBLISH-AND-PLAY.md) · [Owner controls](ADMIN-AND-OPENAI.md)

**Proposed business model** · Players can play free without an account. A creator can opt an eligible game into monetization. Jotcade proposes paying the creator 80% of the distributable receipts for their game and retaining 20% to operate the platform. Both percentages are pilot assumptions, subject to partner permission, creator terms and measured costs. There is no guaranteed rate per player. No advertising or payout account has been enabled.

## One game with 100,000 players

Assume 100,000 distinct people over 30 days, three rounds each and one credited ad impression per round on average. This gives 300,000 ad impressions. The game could serve no ad during a round or multiple ads over a longer session. Never require a fixed ad count to finish a game.

For planning, multiply **credited impressions ÷ 1,000** by the **net revenue per 1,000 credited impressions**. Use the payout to Jotcade after the ad partner’s share and adjustments. These rates are hypothetical sensitivity tests, not market benchmarks.

| Net USD per 1,000 | Distributable ad receipts | Creator at 80% | Jotcade at 20% | Jotcade after $50 of example costs |
| ---: | ---: | ---: | ---: | ---: |
| No paid impressions | $0 | $0 | $0 | −$50 |
| $0.50 | $150 | $120 | $30 | −$20 |
| $2.00 | $600 | $480 | $120 | $70 |
| $5.00 | $1,500 | $1,200 | $300 | $250 |

The $50 is an illustrative cost allocation for this game and period. Replace it with actual delivery, payout, moderation, support, customer acquisition and unrecovered AI costs. The residual is contribution before remaining overhead and taxes. At a $2 net rate, the platform retains $0.40 per thousand impressions. It would need 125,000 credited impressions to cover $50. If Jotcade owns the game itself, the same business keeps the $600 once, before costs. Keep internal titles separate from money owed to external creators.

## What could generate receipts

- **Rewarded ads.** At game over, leave **Play again** available and offer **Watch an ad for one extra life** when an ad is eligible. Grant one in-game reward on verified completion. Skip gracefully on decline, timeout or no ad. Never reward ad clicks or pay cash for viewing.
- **Interstitials.** Test only during natural breaks, with a frequency cap shared across rapid replays. Keep the first play, active gameplay, editor and previews ad-free. Compare repeat play and exits with a group that sees no ads. [H5 placement examples](https://support.google.com/adsense/answer/9959170?hl=en) · [Reward policy](https://support.google.com/adsense/answer/9121589?hl=en)
- **Direct sponsorship.** A first commercial test can be a sponsor purchasing a branded challenge for a fixed fee. Agree the deliverables, ownership, sponsorship label, payment terms and creator fee in writing. For $1,000 of distributable sponsorship receipts at the proposed split, the creator gets $800 and Jotcade $200. Keep this deal independent of any ad network.
- **Optional purchases later.** If 0.5% of the same players bought a cosmetic pack yielding $4 each after applicable direct deductions, 500 sales would produce $2,000. At 80/20, that is $1,600 to the creator and $400 to Jotcade. This is an independent what-if. If an item removes ads, update future impression counts. Confirm entitlement recovery, refunds and payment eligibility before launch.
- **Studio revenue.** Test paid creation credits or a creator subscription against actual generation costs. These purchases fund the editor. They do not enter the game earnings pool. Players need no AI credits and a creator’s purchased credits cannot be cashed out.

## Route to a live ad pilot

1. **Instrument the free pilot.** Track plays, repeat sessions, completion and safe breaks by game and release. Use simulated ads only. Mark all simulated earnings as examples and keep withdrawable balances at zero. Confirm that the isolated player still works without an ad SDK.
2. **Qualify a partner.** [Playgama Ad](https://playgama.com/adv/) describes support for web game portals with active traffic and game-level reporting depending on account setup. Verify in writing that the contract permits AI-assisted user games, Jotcade hosting, the actual player origin, payouts to creators and final revenue attribution by game. Ask for supported markets, exclusions, fees, adjustments, reporting granularity and settlement timing. No acceptance or commercial rate is assumed.
3. **Check Google separately.** [AdSense H5 Games Ads](https://support.google.com/adsense/answer/1705831?hl=en) requires application and approval. The [H5 payment guide](https://developers.google.com/ad-placement/docs/payments) assigns payment settings to the host. Google’s [third-party distribution rules](https://support.google.com/adsense/answer/1348725?hl=en) require prior written permission to share AdSense earnings and say that permission is rarely granted. Keep this route disabled for creator revenue sharing without that permission.
4. **Limit eligibility.** Start with approved public releases and verified rights to art and audio. Creator opt-in, audience suitability, required consent, invalid traffic controls, eligible payout countries and written creator terms must be reviewed before going live. Keep unapproved, unlisted and test releases ad-free. Check the ad provider’s rules for younger audiences and regional consent, including [Google’s CMP requirements](https://support.google.com/adsense/answer/13554116?hl=en) where applicable.
5. **Run one settlement cycle.** First reconcile a small sample of approved games, confirm payment to Jotcade, complete a verified creator payout and measure the platform contribution. Expand only after the numbers and player experience hold up. A failed ad or payout integration must never take a game offline.

## Payment and reporting

**Flow.** In the proposed host-paid model, the partner pays Jotcade. Jotcade reconciles the statement by game, period and currency, credits each eligible creator and retains the remainder. Keep payout identity separate from player accounts. Verify the payout provider for the business country and the creator’s location. [Stripe Connect](https://docs.stripe.com/connect/marketplace) is a candidate for marketplace purchases. Independently validate a route for externally funded ad receipts. [Stripe Global Payouts](https://docs.stripe.com/global-payouts) has country and funding requirements.

**Split basis.** Use final publisher receipts after network fees and invalid-traffic adjustments, or sales excluding indirect taxes, refunds, chargebacks and agreed payment processing fees. Never deduct a fee twice. General Jotcade costs come out of Jotcade’s share. Use the agreed rate effective for the earning period. Do not allocate money by raw leaderboard scores, browser callbacks, page views or a guessed share of total plays. Hold unexplained discrepancies for review. [Example of provider adjustments](https://support.google.com/adsense/answer/2808531?hl=en)

**Creator dashboard.** Show per-game plays, credited impressions, revenue source, estimated earnings, adjustments, confirmed earnings, available balance, next payout and paid history. Start with a proposed $50 minimum per verified creator across eligible games in USD. Carry smaller balances forward. Pay monthly after receipt and settlement checks, subject to stated hold and dispute terms. Separate creator income taxes from the displayed revenue share.

**Super Admin.** Keep estimated and final statement lines, creator liabilities, Jotcade receipts, operating costs and contribution separate. Add per-game approval and suspension, dated split terms, reconciliation exceptions and auditable payout approval. Every import and payment needs a unique reference. A retry must never credit or pay twice. Preserve earned balances if a creator edits or withdraws a game.

### Acceptance checks

- 100,000 players with no monetized events generate zero payable revenue. Duplicate messages, test ads and preview bots do not create balances.
- If the estimate is $600 and the network removes $60 before payment, settle only $540. Credit $432 to the creator and $108 to Jotcade. A second import changes nothing.
- A missing game ID goes to review. A failed transfer keeps the amount owed and prevents duplicate payouts. External creator shares and Jotcade’s share sum to the settled amount in the same currency.
- A guest can decline an ad and play again. When advertising is unavailable or disabled, the shared link and the game still work.
