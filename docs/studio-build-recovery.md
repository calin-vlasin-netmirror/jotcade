# Recovering an interrupted Studio build on staging

A creator who loses a paid build response can reopen the same conversation to retrieve the preview. A fresh Studio tab can offer the newest recoverable **unsaved** game. The creator chooses whether to restore it. A restored preview still goes through the usual game checks and save or apply action. Reading or dismissing it does not call the generator or spend another credit.

## What is retained

For a successful metered chat build, the site passes the validated game from the private generator to StudioStore in the same request as the usage receipt. The store writes the transcript, preview and charge in one SQLite transaction. The recovery row contains the configuration, optional sanitized playtest and Runner artwork selection when applicable. The existing session digest links the row to the initiating session. No raw cookie, provider response, billing receipt or additional prompt copy is stored in the preview.

The staging buffer holds up to three previews per creator, one per thread, for two hours from settlement. The 160 KiB limit uses UTF-8 bytes after JSON serialization. The optional playtest is dropped first if necessary. If the game alone exceeds the limit or the buffer is unavailable, the original preview and accounting still work, without a recovery offer.

The server rechecks the authenticated creator, active originating session, successful request, latest build turn, cursor, project ownership, base version and trash status on every lookup. A saved game's pending edit is visible only in that game's conversation. Dismissal, starting another turn, first save, a new draft version, trash, logout of the initiating session and account deletion remove the preview. Expired previews become inaccessible immediately and the existing storage alarm removes them. A restored game from Trash cannot resurrect a discarded preview.

## Endpoint behavior

| Request | Result |
| --- | --- |
| `POST /api/preview` | A successful backed-up build includes `recoverable: true` alongside the usual messages. |
| `GET /api/studio-chat/:uuid` | A matching chat can include `recovery` with `config`, `position` after the build, `expires` in Unix milliseconds, optional base `version`, optional `playtest` and optional Runner `art` as 0–3 or null. |
| Same GET for an empty new conversation | Can include only the other thread's UUID in `resumeThread`. Follow its authenticated chat endpoint to inspect the preview. |
| `POST /api/studio-chat/:uuid` | Send exactly `{"dismiss":2}`, replacing 2 with the preview's position. Success returns `{"discarded":true}`. A stale position returns 409 without changing the newer preview. |

The private staging gate, creator session, same-origin POST checks, JSON size limits and no-store headers apply. The production bundle keeps the original chat API without the buffer or dismissal route.

## Limits and verification

The Worker asks to finish an already reserved chat build if its tab closes. A disconnect that interrupts the Worker before settlement can still leave no result. Recovery does not restart or retry the provider request. Failed generations, discussions, plans, standalone calls and unmetered local edits are excluded.

**AI Developer steps need a separate checkpoint.** A successful generator response can still fail an earlier step or a creator's test in the browser. The normal preview buffer excludes these steps, including old requests that match the Developer build format. Keep AI Developer open until it saves each passing step. When only the current test needs correcting, use **Recheck & save · no AI**. **Fix & retry** requests a new generation for just the failed step and reruns the earlier checks. A changed conversation cursor, version or request stops that retry before generation.

Run `node node_modules/vitest/vitest.mjs run server/staging/buildRecovery.test.ts` for the site and SQLite isolation suite. It uses disposable Miniflare stores and a simulated AI binding, with no paid requests. The local browser flow in `scripts/studio-resume-local.mjs` drops a response after settlement and checks recovery through Studio.

Run `node scripts/developer-flow.mjs --isolated` to exercise the separate Developer workflow locally, including long prompts, same-request retries, stale chats, regression checks and private checkpoints.
