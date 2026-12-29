# Private production preparation

This is a local release candidate for a closed pilot. The steps to launch it are in [production-launch.md](production-launch.md). No production route, account, bucket, credentials or subscription is provisioned by these files. Keep it private until a separate launch review.

## Verify locally

Run these commands from the repository root with the installed project dependencies.

```sh
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-production.mjs --build
```

Omit `--build` for the faster isolation check. It bundles both Worker entry points in memory, denies outbound fetches and uses local bindings. It checks origins, the Google redirect URI, private API access, the CSP WebSocket target, namespace selection, quota exhaustion, blocked commerce endpoints, open contests, builds and coins, invalid budgets and staging credentials. The full check builds the hosted UI with its export files into `.tmp/dist-production` and scans JavaScript for staging hostnames and provider credentials. A local pass does not establish deployed capacity, authentication or payment readiness.

| Resource | Production candidate | Staging |
| --- | --- | --- |
| Site | `wrangler.production.jsonc` · `jotcade-production` | `jotcade-staging` |
| AI service | `wrangler.ai.production.jsonc` · `jotcade-ai-production` | `jotcade-ai-staging` |
| Durable Objects | ProductionStudio, ProductionArena, ProductionDuo, ProductionDrill, ProductionQuota | StudioStore, ArenaRoom, DuoRoom, RecoveryDrill, StagingQuota |
| Shared object IDs | jotcade-production-v1, production-global | jotcade-staging-v1, staging-global |
| Private artwork bucket | jotcade-art-production | jotcade-art-staging |
| Private backup bucket | jotcade-backup-production | jotcade-backup-staging |
| Hosted assets | `hostedproduction` → `.tmp/dist-production` | `staging` → `dist-staging` |

## Review before provisioning

1. Confirm both production configs still have empty routes, disabled workers.dev and preview URLs, and a service binding from the site to the private production AI Worker. Check the target account independently. Never reuse the staging release scripts, environment files, bucket, data snapshots or credentials. Start with empty production namespaces. Vite's ordinary static build remains offline.
2. Confirm `JOTCADE_ENV=production` and the production build definition on both Workers. Each rejects unrecognized bindings. The site accepts only the canonical origin `https://jotcade.com`. Browser APIs are same-origin, sockets use `wss://jotcade.com` and the production Google redirect is `https://jotcade.com/api/auth/google/callback`. No temporary password fallback is available. `CREATOR_ACCESS` decides who can create games: `invite` asks for a code from the owner console, `open` lets everyone in, and without it Studio stays closed. Everyone can play in all three.
3. Obtain new credentials for independent production resources. Optional site bindings use `PRODUCTION_` followed by `ACCESS_TEAM`, `ACCESS_AUD`, `ADMIN_BOOTSTRAP`, `ADMIN_MFA_KEY`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL`, `EMAIL_FROM` or `RESEND_API_KEY`. EMAIL is a service binding. The AI Worker alone may receive `PRODUCTION_OPENAI_API_KEY` and `PRODUCTION_ANTHROPIC_API_KEY`. Without the second one Claude models are not offered and builds use OpenAI. Use the provider secret store. Binding-name checks cannot detect a copied secret under a new name.
4. AI starts paused. The checked-in limits are 1,000 shared requests per UTC day, USD 10 per day, USD 40 per month and USD 2.50 per user per day. The code refuses more than USD 40 for any of them. Keep `JOTCADE_PAUSED=true` until separate approval. Changes to the limits require review of the configuration, validation, client display and isolation checks together.
5. Commerce remains disabled (`commerceOpen` in `server/deploymentTarget.ts` and `src/deploymentTarget.ts`). No Stripe key or webhook secret is allowed. Sponsors, test shops, payouts, the marketplace and webhook routes return 404. The coin wallet answers with checkout off, so creators see their free coins and cannot buy more. Contests are open on the free plan. Before enabling commerce, implement and verify a separate live catalog, webhook verification, reconciliation and refunds. Staging test receipts have no production effect.
6. Before any public routing, independently verify Access policies, production credentials, reporting, backups and recovery, actual Worker bindings, end-to-end login and storage, usage limits and device performance. Keep a rollback build. On isolation failure, remove public ingress, pause generation, rotate any exposed credentials and inspect logs before reopening. Never redirect production traffic to staging.
