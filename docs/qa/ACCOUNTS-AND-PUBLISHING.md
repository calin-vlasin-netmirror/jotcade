# Accounts and publishing verification

**21 December 2026** · [Staging](https://staging.jotcade.com/) · [Guest games](https://staging.jotcade.com/explore) · [Runbook](../STAGING.md)

The published site Worker version was `6df5b684-ec5f-47d8-bc2e-6ee2dd204184`. The staged HTML served `index-DpWkkXpz.js`. This deployment preserved the private generation Worker. The tests for this change sent zero paid generation requests.

| Check | Result |
| --- | --- |
| Build | TypeScript, standard Vite build, staging Vite build and both Worker bundles passed. |
| Vitest | 70 passed across seven files. Tests include password handling, secure sessions, authorization between two creators, version conflicts, publication, rotation, removal, history retention, game reachability and simulated generation. |
| Browser regression suite | 30 passed in desktop Chromium and Firefox, phone WebKit and tablet Chromium profiles. |
| Local staging integration | The Worker and SQLite tests passed in Miniflare, including the shared AI quota and a complete two-context browser workflow. |
| Deployed site | The mobile gameplay smoke and two full creator and anonymous guest workflows passed against the HTTPS hostname using public DNS. |

## What the hosted browser test checked

1. A disposable creator signed up, logged out and signed in again. Guest access to the creator APIs failed.
2. A manual runner preview became a private project. A tablet edit, phone autosave, reload, reopening from My Games and version restoration passed.
3. The unlisted link opened on a fresh mobile Chromium context with no credentials. The visitor shared the link, played, scored, jumped and paused. The initial view registered zero plays and the started round registered one. The data contained no private prompt or project ID.
4. Editing left the release unchanged. Republishing updated the same URL. Replacing the unlisted link invalidated the old one. Switching to Public listed the game in Explore. Unpublishing removed it and blocked new loads.
5. The test withdrew the temporary release and removed its account. A separate interrupted run left an empty test account. It was verified against the exact test time and source before removing its account and session.

## Operational notes

The local network resolver returned NXDOMAIN for the staging subdomain. Authoritative DNS and public resolvers returned the Cloudflare records. The successful runs used per-process public DNS and normal HTTPS certificate validation. No machine or router configuration changed. A Playwright request error included the temporary staging Authorization header. The staging password was replaced and verified. The test now validates connectivity before registration and suppresses request details in failure paths.

The mobile and tablet checks are browser emulations. Physical devices, production traffic, email recovery and an additional paid generation were outside this run. The current pilot uses the staging password for creator invitations and Cloudflare SQLite for creator accounts. Public players need neither an account nor that password.
