# Paying for coins

Test mode only. Nothing here can take real money: the code refuses live keys, and production builds leave out checkout.

## Who sells

Coins are sold through [Stripe Managed Payments](https://docs.stripe.com/payments/managed-payments). Stripe is the seller for the buyer. It adds and files VAT or sales tax, sends the receipt, answers disputes and handles refund requests. The price on the page already includes tax, and buyers can pay in their own currency.

- **Cost:** 3.5% of each payment on top of Stripe's normal processing fee, read on 2026-12-29. Plans also have the Billing fee. Check [the current price](https://stripe.com/pricing) before going live.
- **Where the company must be:** Stripe accepts businesses in the US, Canada, the UK, Switzerland, Norway, Liechtenstein, Australia, Hong Kong, Japan, Singapore and the EU countries on [its list](https://docs.stripe.com/payments/managed-payments/eligibility), Romania included. NETMIRROR LLC is registered in the State of Georgia, United States, so the country is on the list. Stripe still decides after its own checks. Moldova, Ukraine, the country of Georgia and the UAE are not on it.
- **A separate Stripe account:** Stripe does not offer this to accounts that use Connect or sell for others. The creators' market uses Connect, so it keeps its own account. It can open later without changing anything about coins.
- **Countries Stripe does not cover:** Admin → Finance marks them with "You". An accountant has to say what to do about tax there. The list is in [src/coinTax.ts](../src/coinTax.ts) and matches [Stripe's page](https://docs.stripe.com/payments/managed-payments/tax-compliance) of 2026-12-29.

## Connect the test account

1. In the Stripe Dashboard, create a new sandbox for coins. Do not use the sandbox of the market.
2. In that sandbox, open Settings, Managed Payments, and turn it on. Stripe asks you to accept its terms.
3. Copy the secret key that starts with `sk_test_` and run `./scripts/stripe-coins.ps1` in PowerShell. Type the key in the hidden prompt. It names the sandbox behind the key and asks again if it is the wrong one. Add `-Account acct_...` to accept only that sandbox.

The script checks the account and its country, opens and closes one trial checkout to prove that Managed Payments works, creates the portal and the webhook, saves three secrets on staging and sends a signed test message. The key is never shown or saved on the computer. The window stays open until you press Enter. The outcome, without the key, is also in `.tmp/stripe-coins-result.txt`.

Then buy a pack on staging with the card `4242 4242 4242 4242`. An email address such as `test+location_FR@example.com` shows the page as a buyer in France sees it.

Until these secrets exist, staging uses the earlier test checkout ([planCheckout.ts](../server/staging/planCheckout.ts)).

## How it works

| File in `server/staging` | Job |
| --- | --- |
| `coinShop.ts` | Everything that talks to Stripe: checkout, portal, messages, reading a payment |
| `coinLedger.ts` | What Stripe did with each payment, and what that means for the coins |
| `coinCheck.ts` | The daily comparison |

- A message from Stripe only says where to look. Coins move after the payment is read again from Stripe and the order, price, currency and seller match.
- The same payment never adds coins twice.
- A full refund removes the coins. A partial refund removes its share, but never coins that already paid for a game. Stripe may refund a buyer without asking.
- An open dispute puts the coins on hold. They return if it is won.
- Once a day every payment, refund, dispute and ended plan is compared with Stripe. A lost message is repaired. A payment without coins, or coins without a payment, sends an [alert](alerts.md).
- Only the buyer's country is kept, for the tax table. Names, addresses and cards stay at Stripe.

Admin → Finance shows sales, tax, refunds, disputes and Stripe's fees, per country, and saves them as CSV.

### When an alert says that a payment got no coins

Find the payment in the Stripe Dashboard. The order number is in its metadata as `studio_order`. If the order exists in Jotcade, open the event in Stripe and send it again. If not, refund the payment in Stripe.

## Changing the seller

Set `COIN_SELLER` in [wrangler.staging.jsonc](../wrangler.staging.jsonc) to anything but `managed` and deploy. New purchases use the earlier checkout, where Jotcade is the seller and has to file tax itself. Bought coins stay. Keep the three `COINS_TEST_` secrets out only after open plans have ended, because their renewals still arrive through this webhook.

Another provider needs its own version of `coinShop.ts`: start a checkout, open a portal, and turn a message into a sale or a payment state. The ledger, the comparison and the pages stay.

To connect another sandbox, delete the three secrets with `npx wrangler secret delete`, then run the script again.

## Before real money

None of this is done or switched on. Each step needs Calin's own yes.

1. Confirm the company's country and registration data, and fill in [the legal pages](legal-pages.md).
2. Ask a lawyer about the 14-day right of withdrawal for digital content in the EU. Stripe says that it applies the cooling-off periods a region requires, so a buyer may get the money back after using coins. Confirm whether our page also has to say something.
3. Ask an accountant about the product tax codes in [coinShop.json](../server/staging/coinShop.json), income tax on Stripe's payouts, and the countries marked "You".
4. Decide who may buy. Players can be 16, and a contract with a minor may need a parent.
5. Activate the live Stripe account and Managed Payments in it. Only the company can do this.
6. Add live keys as a separate, reviewed change. Today the code accepts only `sk_test_`.
7. Make one small real purchase and one refund, and compare both with Admin → Finance.

## Tests

`server/staging/coinShop.test.ts` runs purchases, renewals, refunds, disputes, lost messages and the comparison against a stand-in for Stripe. `npm run test:stripe` tests the setup script. `node scripts/coin-shop-local.mjs` buys and refunds a pack in the real page, after a staging build. None of them contacts Stripe, so the first purchase in the real sandbox is still a test of its own.
