# Studio edits and visible controls (64A–64J)

An autonomous Creative edit starts from the owner's current private revision. A correction such as “Ai inversat săgețile. Corectează-le.” can use a deterministic edit and real browser evidence. The same project retains its chat, earlier versions, artwork and public release.

| Area | Behavior |
| --- | --- |
| 64A | Compare inferred directional assertions against the requested correction. Retain explicit author checks and unrelated assertions. |
| 64B | Replay idle, left and right at simulation ticks 3 and 9. Compute horizontal motion relative to the playfield using the active camera. Compensate for a translating chase camera. Abstain on changes to orientation or zoom. |
| 64C | Send both arrow keys through the QA player. Compare both versions with the same input masks and timing. Require changed playfield pixels for both keys and distinct left and right frames. |
| 64D | Revise a failing inferred inequality only when its old version passed and independent idle and opposite inputs confirm the threshold and both signs. Keep the action, duration, field and value. |
| 64E | Parse the saved program and exchange a single matching pair of horizontal input reads in one gameplay file. Leave strings, comments, drawing, camera, timing and other controls intact. Check both mirrored motions before saving. |
| 64F | A runnable, scoped private change can become playable while checks are pending. Keep the previous verified version available. Do not promote a pending preview to a verified release. |
| 64G | Verify the exact checkpoint in the queue. A confirmed browser interruption before model work may be retried once. A correction needs both arrow comparisons to pass. An inconclusive review can be resumed against the same files. |
| 64H | Keep up to 16 owner-facing diagnostic entries with step, attempt, phase, version and category. Keep raw model responses and repair instructions out of the history. |
| 64I | Exercise saved controls, camera direction, fixture revisions, failure cases and a private export regression. The private game and browser captures stay outside Git. |
| 64J | Show the request, private preview, verification progress and final revision in the same Studio chat. Retain confirmation for metered workflows. Keep build details available on demand. |

## Scope and cost

The queue tries the deterministic correction before model planning on a new autonomous edit of an eligible saved Creative game. It requires an unambiguous horizontal correction, reproducible reversed movement and a single matching input pair. Both the game and the revised tests must pass local checks. A successful match goes straight to the browser service with zero model tokens. The browser still uses infrastructure. Existing account, quota and ownership rules apply.

A request with additional mechanics, remapping, ambiguous input code or unmeasurable movement follows the ordinary edit workflow, which can use paid requests. The deterministic path never falls back to model regeneration after it has checkpointed a correction. Pending checks do not guarantee gameplay correctness.

## Local regression

Use an exported v6 snapshot of the skating game with the original inverted arrows. The optional queue test seeds a local project with the same snapshot through revision six, applies one chat prompt and replays the Chromium evidence. It checks the actual queued files against the corrected export, the original revision, one project, one chat, zero model usage and verified revision seven. It does not import the owner's account history.

```powershell
$env:JOTCADE_DIRECTION_EXPORT = 'D:\exports\bear-v6.jotcade.json'
npm.cmd run build:staging
node scripts/direction-offline.mjs $env:JOTCADE_DIRECTION_EXPORT
node scripts/qa-player-local.mjs --integration --direction $env:JOTCADE_DIRECTION_EXPORT
npm.cmd test -- server/staging/cloudBuilds.test.ts server/director/directionPatch.test.ts server/vision/browser.test.ts
node scripts/studio-journey.mjs
```

The local simulation compares the corrected game to the original with mirrored steering tick by tick. It checks boost, pursuit, the winning route and three loss controls. The browser test saves before and after measurements, screenshots and the corrected project under `local-report/qa-player/`. The Studio journey uses a simulated service. None of these commands starts a live OpenAI build.
