# Manual steps and programmable projects

For new games on staging, start with [AI Game Developer](creative-cloud-builds.md) to run the plan on the server and keep a tested version. This page describes the manual workflow for editing individual test expressions and converting projects.

## Build a game in steps

1. Open Studio and select **Tools → Manual steps**. Choose Creative 2D or 3D for a new project. Write the project brief in your own language. You can also start from **Creative → Skyforge Station** or **Beacon Rush**.
2. Select **Plan with AI**, or use **Add step** to write your own plan. Review each change and its test. Keep each test valid for later steps. If a later change should replace a rule, reset the old step and revise its test.
3. Select **Build next step** or **Build all & save**. Keep the tab open while building. Pause takes effect after the current step. Each build uses the normal metered Studio service and its automatic review and repair process. A rejected candidate can still incur AI usage.
4. The browser runs each acceptance test from a fresh game inside a separate worker, including earlier steps. Failure stops the queue before saving that candidate. If the test itself was wrong, correct it and choose **Recheck & save · no AI**. A passing candidate creates one new private revision with a matching plan checkpoint. A public link continues to serve its existing release.
5. Choose **Open saved game** to play. Return to Developer to review the latest test evidence and continue. If you edited the game elsewhere, recheck the plan against the latest version first.

New plans become durable on their first successful build. Existing games also have **Save plan**. The server stores one owner-only plan per project with revision checks to detect concurrent changes. Existing Game Director notes remain separate. A new plan request replaces pending steps when you select **Replan pending steps**. Up to eight steps fit in one plan. The plan is private to the account. The normal generation service receives the brief, current step, test and relevant game data. Keep secrets out of prompts.

## Recover a failed step

If the **current** step fails its local test, Developer holds that generated game in memory while this panel stays open. Check the outcome and the test. A missing numeric field such as `state.name` may simply mean the game uses a different name. The message lists up to four available numeric field names. Read the rules before changing the expectation.

- Correct only this test, then choose **Recheck & save · no AI**. Enter an explicit, valid condition. All earlier tests run again. Passing saves the current step and pauses the queue. The original AI request can still incur usage. Rechecking uses local simulation and a normal private save.
- If the implementation is wrong, revise the step and build again. A new build uses a generation. Closing Developer, starting another build or changing the plan discards the in-memory candidate. A stale save is rejected if the game or plan changed elsewhere.
- A failed **earlier** check means the new step broke a saved requirement. Revise the pending step to retain that behavior. Reset a previous step only when deliberately changing its requirement.

An AI plan with a missing test shows `?` until you replace it. A trailing colon also needs an explicit expectation. For a manual step a blank field still selects the basic drawing check. AI descriptions following `draw` become separate visual notes when they contain no additional test. Review those details in Preview. Neither a plain color nor a scenic backdrop alone satisfies the drawing check.

## Test a requirement

Each test runs at 30 ticks per second for up to 300 ticks. Commas separate input segments, + holds controls together. Available controls are left, right, up, down, a, b, c, click at the center and idle. Enter a single expectation after the colon. Without inputs it runs one idle tick.

| Test | Observation |
| --- | --- |
| `right 10: state.x > 90` | The program's numeric field `s.x` exceeds 90. |
| `a 1, idle 5, a 1: score >= 2` | Two separate action presses earn at least two points. |
| `right+up 50: stage == 2` | The active stage is 2. |
| `up 150: win` | The game wins within five seconds. Other outcomes are lose and running. |
| `visible #ff7722` | A draw call references this color in the sampled frame. |
| `duo right/idle 35, idle/idle 15: p1 >= 1` | Run Beacon Rush with separate inputs and check the first player's score. |
| `draw` | The sampled frame has a drawing command beyond camera and background. Blank tests use this check. |

A pass proves only the measured condition. Color and drawing checks inspect commands, so play the game to verify visibility, layout and feel. Test results are creator feedback. Public scoring still uses the platform's independent verification.

## Edit and convert

**Project files** in Developer lists shared state, declared functions and module dependencies extracted from the saved program. Large edits prioritize referenced modules and callers. The model may receive a subset of complete files for large projects. Omitted files are protected during editing.

The **Inspector** in the project file editor exposes editable constants, component values, colors and labels from compatible code. Preview changes before applying them. Use the source editor for calculated values.

**Convert a private copy** keeps the source project intact. An adapted view keeps the underlying simulation and changes the drawing routines to a front-facing 3D view or 2D projection. This can alter appearance and requires compatible drawing commands. Streamed terrain, 3D environment presets and placement layers may need manual work. Use a separate AI rebuild for a different game structure. The AI receives selected design facts and a sample of the rules, so review gameplay after rebuilding. Classic bunker maps also support import into Creative FPS. Copies have their own history and no inherited public link.

Maps can be changed by hand, see [Changing maps by hand](map-editor.md). Test players that find better settings are described in [Balancing](balance.md). Models made from words or a drawing are described in [3D models to order](figures.md). Custom gameplay systems are documented in [Creative systems](creative-systems.md). Independent two-player rules and seat-specific cameras are covered in [Custom Duo](creative-duo.md).

## Verify the release

Run `node node_modules/vitest/vitest.mjs run src/development` and `node scripts/developer-flow.mjs`. The Developer browser test builds a private UI bundle plus both local Workers in `.tmp` and uses a simulated provider by default. It covers the Romanian scene note, a failed test, free rechecking, earlier-step regression, two private saves and a converted copy. Use `--fast` to reuse that local UI bundle when only editing the test harness. For Duo, run the staging build and local dry runs of both Workers into `.tmp/worker` and `.tmp/worker-ai` before `node scripts/duo-custom.mjs`. The explicit `--staging --metered` flags on the Developer script select the real staging generation service. The Duo script uses `--staging` for the hosted check. Both scripts remove their temporary accounts.
