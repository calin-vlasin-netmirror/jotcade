# Marketplace and Stripe Connect · sandbox verification

All financial operations used Jotcade Staging's Stripe sandbox. No production rollout, real charge, new Connect agreement or bank withdrawal occurred. Test entries remain in Stripe. The temporary games and Jotcade accounts were removed.

## Deployed checks

| Site version | Cloudflare version | Observation |
| --- | --- | --- |
| 0.1.52 | 263abf0e-0b0c-493b-8902-4eb5ebd9a184 | A real Stripe test session used a /g/pay/ URL. The initial UI rejected that path and kept the order unpaid. |
| 0.1.53 | b03fb986-424f-4240-a28e-f75a94c2ddc6 | Resumed Checkout in Chromium. Tested a failed transfer with automatic refund and a separate successful payment, two transfers, premium play, refund and two reversals. |
| 0.1.54 | 97430885-d102-49c8-b4bb-f4670be6d782 | Removed the temporary payee mapping. Added retry delays, edition-specific sales titles and full refund reconciliation after partial review. Tested missing Connect recipients, sandbox offers, guest access, private play, denied admin operations and unsigned webhooks. |

The positive test used three disposable Jotcade identities and two distinct, previously onboarded Stripe Express test accounts. A temporary mapping was restricted to the test run. It granted no Express permissions. Both real test-mode transfers and their reversals were verified using Stripe responses. The final deployment uses only each member's active individual Connect binding. The entire paid round trip was run on 0.1.53. No additional charge was attempted after removing the mapping.

## Results

1. Published a free game and a separate collaborator game. The owner listed a $5.25 double-jump premium edition and the collaborator accepted 25% of the creator pool. Another account could not read the buyer's order. No entitlement existed before confirmation and a simultaneous coin purchase was blocked.
2. The immediate-balance test card produced a paid charge but Stripe returned `balance_insufficient` on transfer. Jotcade refunded $5.25 automatically. No transfer or premium license was recorded. The exact underlying reason for insufficient balance was not independently established.
3. A new order used the [standard test Visa](https://docs.stripe.com/testing) on the Stripe-hosted form. Stripe confirmed two separate source-linked transfers. The buyer played the double-jump edition. Both sellers' dashboards matched and the buyer's JSON license identified the payment method, currency and price.
4. The buyer requested a refund under **Library**. The seller approved it under **Earnings**. Both Stripe transfers were reversed and the charge was fully refunded. The premium endpoint denied access. All three coin balances remained at 1,000, with zero earned or paid coins.

| USD allocation before processing fees | Creator | Collaborator | Jotcade | Total |
| --- | ---: | ---: | ---: | ---: |
| Standard order | $3.15 | $1.05 | $1.05 | $5.25 |
| After full reversal | $0.00 | $0.00 | $0.00 | $0.00 |

[Creator receipt](market-stripe-paid.png) · [Refund receipt](market-stripe-refunded.png)

## Automated coverage

- 964 Vitest checks in 117 files, 35 Playwright checks and 5 Node checks in the Stripe suite passed. TypeScript and the staging Worker dry run passed. The final Worker bundle contains no temporary recipient lookup.
- Local tests covered source-linked currency conversion, signed callbacks, cancellation, duplicate delivery, interrupted second transfer, seller removal from a split, standard and direct prices, missing recipients, changed listing, solo seller, refunds and access revocation. Public-shop direct attribution and partial external refunds used local simulations.
- Run `npm test`, `npm run test:stripe` and `npm run test:e2e` for offline checks. The separate staging QA script uses Windows user-scoped encryption to resume its own sessions. The positive path requires two prearranged test recipients. With a new 12-character hex JOTCADE_MARKET_QA_TAG, `node scripts/marketplace-stripe-qa.mjs --staging --stripe-sandbox --verify-unconnected` verifies the blocked case without payment.
- See the [Marketplace guide](../marketplace-31-32.md) for the supported individual onboarding and purchase workflow. A bank payout, a partial refund in the Stripe dashboard, a chargeback and live settlement were outside this test.
