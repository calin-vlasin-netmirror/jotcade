# Email alerts

The schedule runs every hour (`17 * * * *` on staging, `47 * * * *` in production). The dependency check and the nightly copy keep their six-hour rhythm. `server/staging/alerts.ts` collects what needs a person and mails it to one address.

**Address:** Super Admin → Overview → Email alerts. The private setting `ALERT_EMAIL` fills it in the first time (`wrangler secret put ALERT_EMAIL`, so that the address stays out of this public repository). The page wins afterwards. Without either, the owner's own verified address is used. Saving sends a test. **Turn off** stops all of them. The audit log records on or off, never the address.

Each problem is mailed at most once a day until it ends. A new problem is mailed at the next run without repeating the others.

| Alert | When |
|---|---|
| Failed check | The database, the AI Worker or the site files did not answer the six-hour check |
| Database down | The database does not answer the hourly run. The mail goes to the last known address, at most every six hours |
| Failed requests | 5 or more requests ended in a server error within two hours |
| Slow database | A public page waited more than 2.5 seconds for the database in 5 different minutes within two hours. See [scale-26.md](scale-26.md) |
| AI failures | 4 or more AI requests, and at least 40%, failed in three hours |
| Open AI charges | A request has no final cost after an hour |
| AI budget | 80% and 100% of the daily or monthly budget |
| Refunds | A refund is still pending after an hour |
| Copy of the data | No copy, a copy older than 31 hours, or a failed restore rehearsal. Staging stays silent until its second bucket exists |
| Coin payments | The daily comparison with Stripe did not finish for 31 hours, a payment got no coins, coins have no payment, or a payment is disputed. See [coin-payments.md](coin-payments.md) |
| Waiting games | A game waits for approval |
| Reports | A safety or fraud report is open |

Failed requests are stored for seven days as a page type, an error type and a count. Names, addresses, ids and game names are cut out before anything is stored. The list is on the same page.

**Creators** with a verified address get an email when their game is approved or declined, with the reason. Text typed by a person is always escaped.

Tests: `server/staging/alerts.test.ts`, and `scripts/admin-local.mjs` for the page.
