# Super Admin and OpenAI setup

**Stage 3 on staging** · Follow the [owner activation guide](STAGING.md#activate-super-admin) and [tested functionality](qa/SUPER-ADMIN.md). This pilot uses Cloudflare Durable Objects for accounts and MFA, a fixed model and a private service binding. The longer-term design below includes planned features such as model selection and external identity services.

[Implementation plan](IMPLEMENTATION-PLAN.md) · [Desktop design](design/Jotcade-Super-Admin.png) · [Phone and tablet design](design/Jotcade-Super-Admin-Responsive.png)

**For milestone 1** · The [local adapter](../server/README.md) supports a single developer testing a private preview. It is disabled by default and excluded from static builds. The controls below apply to shared environments, including staging. Do not expose the development server on a public hostname.

**Owner decision.** Give the Jotcade owner a private operations dashboard from the first paid generation. Keep the secret in Cloudflare and manage spending policy in Jotcade. Only the private generation Worker calls OpenAI. No creator needs a provider account or API key.

![Proposed AI and Usage settings for the staging environment. All values are examples.](design/Jotcade-Super-Admin.png)

The mockup shows a paused staging environment. The values are illustrative. No key, budget, role or service is configured by this document.

## Where each setting lives

| Location | What the owner manages |
| --- | --- |
| OpenAI Platform | Billing organization, available API credit, project access, model permissions, provider spend limits and creation or revocation of API keys. |
| Cloudflare | Worker secrets, separate environments, private queue bindings, domains and admin access policy. |
| Supabase | User identities, authentication factors, private role assignments, database permissions and backups. |
| Jotcade Super Admin | Allowed model selection, budgets, usage, user allowances, pause switch, published games, moderation and audit history. |

## One-time setup when implementation reaches the live API

1. **Select the right billing organization.** In [OpenAI Platform](https://platform.openai.com/), confirm which organization holds the existing API credits and check the balance and expiry. Create separate Jotcade projects for staging and production under that organization. Start with staging only. Check model access before selecting a default.
2. **Create a project credential.** Prefer a project service account for the server. In project settings, use **Members → + Service account**, then restrict the key under **API Keys** to the permissions needed for Responses. A project-scoped restricted key is an alternative. Keep organization administration credentials out of the application. [OpenAI project setup](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
3. **Set provider limits.** In the project’s **Limits** section, configure spend alerts and enable **Enforce a hard limit** where available. Review organization limits as well. Alerts alone do not stop requests, and enforcement can lag. Keep a margin below the available balance. [OpenAI spend controls](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
4. **Save the key once in Cloudflare.** After the staging Worker exists, open [Cloudflare](https://dash.cloudflare.com/) → **Workers & Pages → jotcade-ai-staging → Settings → Variables and Secrets → Add → Secret**. Name it `OPENAI_API_KEY`, paste the value directly into Cloudflare and select **Deploy**. Use a different credential on `jotcade-ai-production`. The UI and product API Workers do not get this binding. [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
5. **Verify from Super Admin.** On **AI & Usage**, confirm the environment and model. **Test connection** submits a small fixed, metered request through the same private Worker and schema as a game generation. Show the maximum estimated charge before confirmation. Return only status, timestamp, latency and a sanitized error category. Record the usage. Enable creator generation separately after a successful test.
6. **Rotate safely.** Pause generation, drain in-flight work, create a new restricted key, reapply key-level limits, replace the Cloudflare secret, run the test, revoke the old key and resume. If exposure is suspected, revoke the compromised key immediately and review provider usage.

Local development defaults to fixtures. For an intentional live integration test, use a dedicated development key in the generation Worker's ignored `.dev.vars` file. Exclude secrets from source control, browser bundles, admin forms, database rows, screenshots, chat, error reports and logs. Use separate credentials for any privileged database operations. [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)

## The owner's interface

| Page | MVP behavior |
| --- | --- |
| Overview | Display environment, active creators, jobs in progress, failed attempts, published games, estimated spend and outstanding reservations. Link to the official OpenAI usage dashboard for reconciliation. |
| AI & Usage | Show connection health, timestamp, active model, request limits and budgets. Offer test, pause and resume. Link to Cloudflare for secret replacement. No key textbox or reveal action. |
| Quality | Show [test results and release decisions](TESTING.md#what-the-owner-sees) per build and game version. Link to redacted evidence. Separate routine tests from budgeted live model evaluations. |
| Users | Invite a creator, review activity, suspend generation and grant or revoke pilot allowances with a reason. No ability to read user passwords or impersonate creators. |
| Games | Review public and unlisted releases in isolation. Block a game across all play links or restore an approved release under its intended visibility. Keep private drafts outside moderation views. |
| Reports | Separate game issues from [review reports](GAME-REVIEWS.md). Rate-limit reports. Dismiss, hide or restore a review with an audited reason. Refresh its rating summary. A game [takedown](PUBLISH-AND-PLAY.md#updates-and-withdrawal) is a separate action. Use internal IDs in logs. |
| Audit log | Record actor, time, environment, target, action, reason and sanitized before/after values for sensitive changes. Keep the log append-only for application roles. |

**Build first.** Access checks, AI & Usage, user allowances and audit logging come before the first live call. Complete reports, release controls and usage summaries before opening the pilot. Show a persistent environment badge. Confirm allowance increases, resuming service and destructive moderation actions.

### Phone and tablet access

Future [revenue and payout controls](MONETIZATION.md#payment-and-reporting) must keep cash balances separate from generation allowances. Display the game, recipient, currency and amount before payout confirmation. The pilot uses simulated financial records only.

Follow the [responsive layout and test plan](RESPONSIVE-DESIGN.md#super-admin) for all owner screens, including sign-in and MFA. On a phone, stack fields and move navigation into a drawer. On a tablet, pair related fields where they fit. Keep the environment badge visible and keep emergency pause independent of unsaved edits.

### Who can enter

- Protect the entire admin hostname, including API routes, with [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/). Validate the Access token at the server. Close alternate public routes to the same Worker, including preview routes.
- Require the owner's verified Supabase session with [MFA](https://supabase.com/docs/guides/auth/auth-mfa) at assurance level `aal2`. Check a server-managed `super_admin` role on every admin request. Match the authenticated owner to the allowed Access identity. Reject expired sessions and cross-site mutations.
- Bootstrap the first owner through a controlled database migration using their verified user UUID. Never promote the first sign-up automatically. Keep role grants out of editable profile metadata. Document an offline account recovery procedure.
- Restrict database grants and enable [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) on every exposed table. Only server-side operations may change budgets, job accounting or roles. A creator cannot access another creator’s drafts.

## Generation contract and cost controls

This section describes the first OpenAI pilot. For the current models, prices and limits see [Coins and automatic model choice](coins-and-models.md).

**Initial model candidate.** Test [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) if enabled for the selected project. Use the [Responses API](https://developers.openai.com/api/docs/quickstart) with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and a versioned schema. Record the model, prompt version and pricing version per attempt. Allow only tested OpenAI models on the server. Never switch providers or silently fall back to a pricier model.

Send the current instruction, approved game options and relevant draft fields. Do not send account details, unrelated chats or credentials. Set `store: false` and keep project history in Jotcade. Account for separate [provider retention policies](https://developers.openai.com/api/docs/guides/your-data) when preparing the user notice.

| Proposed pilot limits | Initial setting |
| --- | --- |
| Live creator generation | Paused until explicitly enabled |
| Estimated spend per environment | $5 per UTC day and $50 per calendar month as examples only. Choose a lower combined cap if available credits require it. |
| Warning | 80% of either budget |
| Creator allowance | Five generations or edits per UTC day, one active job per creator |
| Retries | No automatic paid retry during the pilot |
| Gameplay, undo, demo and sharing | Zero OpenAI calls |

**Keep two separate records.** The owner pays for actual OpenAI usage. Creators spend Jotcade allowances on successful creations and edits. Refunding a failed edit to a creator does not reverse any provider charge. Label all local dollar figures as estimates and reconcile against OpenAI. Do not display a guessed prepaid balance.

1. Assign a unique request ID. In one database transaction check eligibility, rate limits, the pause flag, daily and monthly spend, outstanding reservations and the creator allowance. Reserve one allowance and a conservative upper cost bound based on capped input, maximum output and the active rate table. Block paid requests if pricing or limits are missing.
2. Persist the job and dispatch record atomically. Queue only a job ID. The consumer claims the job once and rechecks the pause switch and budget before contacting OpenAI. Duplicate deliveries must not start another billable request. [Queue delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
3. On a valid response, save the new version, record reported token usage and settle the reservation once. On refusal, invalid output or failure, preserve the previous draft and return the creator allowance. Count all known billable usage. Disable hidden SDK retries.
4. If a timeout leaves the charge uncertain, hold the cost reservation for review and avoid blind resubmission. Recover stuck jobs and reconcile unresolved charges. Pausing stops new and queued generations. Already submitted requests may finish and incur cost. Only an owner-confirmed, budgeted diagnostic test can run while paused.
5. Reject new paid work at either limit, including tests. Keep existing games, project history and free previews available. If a key expires or a provider limit is hit, show a clear message while retaining the user's prompt.

## Checks before opening access

- In staging on a phone and tablet, test MFA, editing both budgets, opening a confirmation and pausing generation. Rotate with the numeric keyboard open. The owner can review the environment, values and buttons and submit exactly once.
- A guest, creator, revoked owner or owner without MFA receives no admin data, even via direct API calls.
- Two simultaneous requests competing for one remaining allowance start at most one provider call. Duplicate job delivery and a page refresh do not double-charge.
- A disabled key, insufficient quota, invalid result or timeout leaves the last good game playable. Logs and responses contain no secret.
- A rejected edit preserves unrelated game settings. A published game loads while AI generation is paused.
- Rotation succeeds in staging. The previous key is revoked, the new one passes a diagnostic, and both actions are documented without storing credential values.
