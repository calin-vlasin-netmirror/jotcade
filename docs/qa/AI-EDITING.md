# Edit a runner with OpenAI

Open [My Games](https://staging.jotcade.com/my-games), choose a game and select **Edit with AI**. Studio saves outstanding manual changes before it requests a proposal. A prompt can contain up to 500 characters. Submit with **Generate changes** or Ctrl/Command + Enter.

Try “Add a second jump and switch to a moonlit skyline.” After applying that edit, try “Keep the scenery and halve the duration.” The second request uses the settings in the newly saved version. The model receives only the new instruction and the supported runner settings. The original creation prompt stays private in Studio. The last ten applied or discarded prompts are available during the current Studio session.

## Review a proposal

The automated player must finish the proposed course. Studio then shows exactly which settings would change and offers **Play preview**. Return from the preview to compare again. **Apply changes** saves one new draft version. **Discard** keeps the previous version and lets you revise your request. Publication is a separate action. A newer save in another tab prevents an older proposal from overwriting it.

| Setting | Supported options |
| --- | --- |
| Speed | Slow, normal, fast |
| Jumps per landing | One or two |
| Gaps | Normal or sparse |
| Seconds | 30, 45, 60, 90, 120 |
| Points per coin | 5, 10, 15, 20 |
| Scenery | Sunset, Coast, Blossom, Moonlit, Ember |

The fox, course seed, game title and description stay unchanged. A request for a mechanic the runner cannot support returns an error. The latest published game remains playable.

## Usage

Each successful preview uses one daily creator credit, even when discarded. Playing the preview, applying changes and publishing use no additional credits. The current deployment shares a pool of 30 provider attempts per UTC day. Failed calls can use a shared attempt and incur provider charges. The UI shows a token count and estimated cost when reported. **Super Admin → AI & Usage** labels creation and edit requests separately. Requests with unknown usage keep a reservation for reconciliation.

## Automated checks

- `npm run check` checks the build, validation, generation and editing contracts, ownership, optimistic versions, duplicate requests, budget settlement, gameplay and screen layouts.
- `npm run staging:test` builds the staging app and both Workers locally. It also runs the [20-case evaluation](runner-prompts.json) with fixture responses and exercises the real Studio editor in Chromium with a simulated AI binding. Local tests never read staging credentials or contact OpenAI.
- `npm run staging:evaluate` repeats the local case evaluation against those bundles. The fixed test group consists of four independent temporary creators, each with five assigned scenarios. Each creator uses a temporary unlisted game. The test compares proposed settings, replays the course, verifies that applying an edit leaves the live snapshot unchanged, publishes an update at the same URL and deletes the account.
- A live evaluation requires explicit authorization for paid requests and both `--live` and `--max-attempts=N` after the npm argument separator. The cap is cumulative for the campaign. The script checks the deployed asset bundle and stops at an unavailable quota, unexpected charge, or provider error. It records a case before submission in `.tmp/runner-staging.json` to prevent retrying an uncertain request. Retain this file for any continuation. Simulated results are kept in a separate file. Routine CI never runs the paid mode.

Acceptance requires at least 18 relevant, playable results across the complete 20-case live evaluation. The score for each edit also checks that every unrelated field and the scenery remain unchanged.

## Staging verification on 22 December 2026 UTC

All 10 creation cases and all 10 contextual edits passed on staging with GPT-5.4 mini. Every course passed the automated player check. The [case report](ai-staging-2026-12-22.json) records the results, submitted times, token counts and estimated cost per request. The model used 7,417 tokens in total. The application estimated $0.008963 for the 20 responses. The maximum cumulative reservation was $0.10. This run used all 20 daily staging attempts. The shared allowance resets at 00:00 UTC.

The four temporary creators and their unlisted games were removed. The account ledger retains anonymized costs. A separate staging browser check opened the editor without submitting a prompt, verified player access, draft updates and withdrawal, and removed its fixtures. The Super Admin access check rejected an ordinary creator. The full local rerun passed 142 Vitest tests, 31 Playwright tests and both Worker integration suites. The phone and tablet checks used browser emulation.

| Deployment | Cloudflare version |
| --- | --- |
| Private AI Worker | `f89d6ec3-480f-4114-bb48-55c70ecc4076` |
| Site Worker | `b00f0645-219e-4cce-8a4e-e9759b741eed` |

## Local screenshots

These use temporary accounts and simulated usage.

![Studio showing the original settings and the proposed changes](ai-edit-desktop.png)

| Phone | Tablet |
| --- | --- |
| ![Edit a game on a phone](ai-edit-mobile.png) | ![Review a proposal on a tablet](ai-edit-tablet.png) |
