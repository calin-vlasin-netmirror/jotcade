# Private game reports and sales holds

Players and guests can use **Report a game issue** before starting a round. Choose gameplay, safety, rights, fraud or another concern. Submit only details a moderator needs. Reports remain private and do not affect ratings, publication or earnings on their own.

## Review a report

1. Unlock Super Admin, open **Reports** and select **Game issues**. The queue shows up to 100 open reports, with safety, fraud and rights concerns first and the oldest reports first within each group. Search by game, reporter, issue category or message.
2. Check the release number and use **View game**. A report on an older release, a built-in game or a legacy report without a release number can be closed. Only a current public creator release can be acted on from the report.
3. Choose **Pause sales** for a commercial concern or **Block game** to stop public access. These are separate actions. If both are needed, pause sales first. Enter the reason for the audit log without copying private details.
4. **Resolve issue** closes the report. To restore a game, use **Games**. To remove a sales hold, use **Reports → Sales holds** and confirm **Release hold**. Both require their own reason.

## Effects on transactions

A hold follows the project through publication changes. It blocks new listings, marketplace purchases, ad rewards, membership checkout and sponsorship bookings. Existing buyers can use their current pass, check in or request a refund. Club subscribers can still open the portal on a public game with its pass listed. The creator can remove listings, turn off sponsorships and resolve refund requests.

The test wallet combines earnings across the creator’s games. Simulated settlement is unavailable until the last hold and all open refund cases are cleared. A hold survives deletion of its project, so an administrator can still review and release it. A hold does not reverse earlier payments, cancel a subscription or invalidate an already issued Stripe Checkout session. Existing paid placements continue to expiry. It does not freeze external Stripe balances or payouts.

Duplicate reports from the same reporter are grouped while open, by game, release, category and normalized message. Guests share an anonymous group. Existing throttles still apply. Payment delivery retries for an already recorded sponsorship are idempotent. Conflicting references are rejected.

## Local verification

Run `node node_modules/vitest/vitest.mjs run server/staging/gameIssues.test.ts` to exercise the local SQLite Durable Object. The fixture uses simulated identities and synthetic payment confirmations only.
