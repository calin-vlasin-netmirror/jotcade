# AI Game Developer on staging

See [autonomous checks and the 500-prompt benchmark](ai-developer-62.md) for the verification limits, model routing, edit tests and cost definitions.

## Start from a single prompt

In Studio, leave **Auto** selected and describe a game. In staging test mode a fresh, unambiguous brief can start with **Build game**. If Studio offers **Review build**, check the combined brief and estimated reservations, then select **Start cloud build**. Reviewing the brief and switching modes are free. Questions still use chat. **Quick build** switches to a single generation in chat. **Tools → Manual steps** opens the separate editor for hand-written tests and project conversion.

Check **Build engine** before starting. For a new project, Studio can suggest MOBA, FPS maze or Runner from your brief. Change the selector for a different engine. A saved project keeps its engine, including when you return from a different device. To change engines start a new project. Search web, direct questions, local bot simulations and explicit Creative maze conversion remain separate actions.

### Continue the same game

After the first save, the Studio address changes to `/studio/<project id>` without restarting the player. Keep typing in that chat to edit the displayed draft. A cloud edit includes the project ID, its version and the conversation cursor. Refresh after a conflicting save in another tab. **New chat** starts a separate project. For older builds without a reliable link, reopen the original game through **My Games**.

For Creative games that already handle directional input, try “Schimbă doar tastele de mișcare laterală din A și D în săgețile stânga și dreapta.” Choose **Preview controls**, test the keys and select **Apply changes**. This edit changes the keyboard mapping locally without an OpenAI call. Discarding the preview leaves the saved version and memory intact. Mixed requests and new movement mechanics still use the regular build flow.

The private chat stores a request once when the cloud build first saves, even if later checks save additional revisions. The AI receives the current game and a bounded history of accepted requests (the initial brief and up to three recent changes, up to 360 characters each). Prior requests provide context. Current files and the newest request take precedence. Test evidence applies only to the version checked. **Forget design history** clears cloud jobs and design memory while keeping the private conversation and saved game.

For an explicit addition of a single HUD label or elapsed timer, the model can supply only its content, position and style. Studio appends the label to the existing display file and keeps the simulation, controls and other files. A countdown that changes the game rules needs a regular edit.

#### Correct existing Creative programs

In an existing 2D or 3D game, describe the observed behavior and the expected behavior in the same chat. For example, “Corectează direcțiile inversate. Când apăs stânga, ursul trebuie să meargă la stânga, iar la dreapta să meargă la dreapta.” A physical key remap can still use **Preview controls** locally. Correcting the behavior of a key is a code change and can use paid AI calls.

For focused corrections the AI selects exact expressions, lines or function bodies inside existing virtual files. A batch resolves against one snapshot. Ambiguous, overlapping and stale selections are rejected. The server keeps generated dispatch and tests outside the editable view. Only complete patches enter compilation and the usual replay and review pipeline. For a reproducible left/right inversion with a stable camera, Studio also compares visible displacement against idle before and after the fix.

If a metered edit reaches the output limit, Studio discards the incomplete response and requests a smaller change. It can stage several small edits privately, within the original operation's time and token allowance and a maximum of four editor calls per operation. A stopped build can still be retried under the cloud recovery policy. A refusal or unknown spend never triggers the smaller request. New features that need new files, dedicated engines, spatial changes and specialized edits keep their own generation paths.

Run `node scripts/incremental-edit-live.mjs --self-test --browser` after building the QA player to check an inverted 3D game locally. A metered `node scripts/incremental-edit-live.mjs <unique-tag> --metered-staging` run seeds that private game on a disposable account, corrects it through the Studio UI, verifies both directions, idle, defeat, victory and version history, then removes the account.

Use `node scripts/project-memory-live.mjs --self-test` for an offline check. A metered staging run with `node scripts/project-memory-live.mjs <unique-tag> --metered-staging` creates a disposable account, tests two cloud builds and one local key change, then removes the test account. Append `--course` to specify a six-second game with an obstacle on the middle lane. The test checks both successful routes and defeat on idle. Inspect the resulting private report in `local-report/quality/`.

### From prompt to private play

On open staging, signed-in creators can start an eligible autonomous build from the homepage or Studio. Only the explicit build action submits work. Studio follows the existing job on reload and loads the first private revision into Preview. You can close Studio while the queue runs. Opening a saved game in another tab and editing it takes priority over a pending build.

1. **Plan.** The planner chooses numbered passages from the original prompt. The service attaches the exact text and keeps the entire request available to the reviewer. The planner can fill in unspecified controls or pacing. Explicit conflicts, unsupported content and unsafe requests still stop. On fresh autonomous interactive Creative games, an incomplete set of independent checks can be reconstructed separately after first play. That call sees the prompt and original plan, with no access to the candidate's code or results.
2. **First play.** The game must compile inside the existing bounded interpreter. For early access the server samples the live draw and simulation, checks for runtime failures and compares real controls to idle. A responsive first version can be saved as private even with a disputed prediction or unproven win. The main player shows pending checks. A project with an inconclusive early probe stays on the full simulation path. On the first failed fresh build with multiple separable proofs, recovery tries a smaller playable action immediately. Its private preview can be saved before the cost guard stops further work. Only integration can complete the original step.
3. **Verify and repair.** A separate job lease reopens the exact private files. Where needed, the developer can inspect up to three input traces, add helper modules and patch related gameplay and drawing files together. Virtual file identifiers are local to one game. Edits must match unique source text. The server owns dispatch, tests, and access to other revisions. All proposed programs are compiled and replayed again. For a questionable test the reviewer can propose alternate inputs within the operation's token budget. A passing replay against the unchanged requirements is still mandatory. For a survival check with no specified deadline, a short reviewer estimate can be extended only if the same unattended run actually ends in defeat. Winning while idle, remaining alive through the observation window or failing at runtime cannot satisfy the prediction.
4. **Promote.** The queue checks the current owner, revision, metering and status before each commit. A private preview earns no completed step. The final evidence and the browser check must pass before the revision is marked verified. A change that passes becomes a new version. An identical reviewed preview retains its number. Studio defers switching versions during play or unsaved edits. Cancellation, expired leases, unknown usage and conflicting edits retain the existing private version.
5. **Measure.** The fixed-cohort report separately tracks playable drafts after one submission (target ≥95%), autonomous completion (≥90%), strict prompt fidelity (≥90%) and technical intervention (<2%). These are goals. First-play timing and repair counts come from the durable receipt. The report separates a clean first attempt from completion after repair. Earlier cohorts without receipts cannot establish the new rates.

The early phase is for fresh autonomous Creative games. Manual plans, updates to existing games and dedicated engines keep their own simulation gates. The first background verification shares the initial generation credit. A manual repeat after a dispatched verification uses the normal generation allowance. Provider calls still have real costs. One cloud operation can make several model calls. A budget or service failure may pause checks while the private game remains available.

### What the final Creative checkpoint verifies

For autonomous Creative 2D and 3D games, the planner classifies the goal as finite, open-ended or passive. A separate evaluator reviews the complete original request against the current implementation and measured results. It must agree on the goal, cover every source group and report no missing or uncertain requirements. This is a model judgment. A match can still miss details of the request. Earlier steps can defer work to a later step.

* **Independent mechanics** apply to new autonomous custom Creative games. The planner normally commits up to 12 atomic rules before writing code. Each records a quotation, the requested effect, the trigger and a real field or ending. A negative case such as opening a gate without the key has its own entry. A numeric condition on an ending can require, for example, fewer than four survivors when the player loses. The generator and artist receive these rules before implementing the game.
* **Counterexamples** come from the separate review of the original prompt and finished implementation. For each rule the server runs fresh, bounded input sequences, compares against an alternate action at the same time and removes the named control when needed. A blocked action must keep the field unchanged while its legal counterpart changes it. A timed cycle must change and return while still playing. Each requested defeat needs an actual losing run and a contrasting run without that defeat. The simulator reads numeric conditions at the ending tick. The reviewer checks semantic coverage, field relevance and whether the final action overrides a loss. A label alone cannot supply a replay receipt.
* **Repeatable victory** requires a finite game to reach its winning state twice from spawn with the same input, tick and score. Waiting the same time must not win. The simulator also probes for one-press shortcuts unless the request calls for one. Search is bounded to 600 ticks per route and a fixed amount of simulation work. Failure to find a solution can mean that a longer solution exists.
* **Visual response** compares live play to idle at matching times. At two separated samples, interactive gameplay must change state and visible geometry. Changing only text, score or the background does not qualify.
* **Browser response** uses the actual player to exercise a key, chord or tap, then reproduces the measured route in the isolated QA page. It compares a 480 × 270 rendering against idle at the same tick, ignoring text and outer HUD strips. It requires at least four changed pixels, with a second baseline render to filter noise. The live screenshots still go through a separate visual review. A confirmed static scene is returned for repair before paying for screenshot analysis.

A game with no finish does not need a victory. Passive scenes and presentation-only edits do not require player movement. Manual plans keep their chosen gates. Native engines use their own checks below. A saved preview may still be awaiting browser review. The final revision and evidence are recorded together.

The current simulation accepts up to 32 commands, 200 characters and 600 ticks per input sequence. The verifier shares a work budget across all rules. Long scenarios can be inconclusive. Reviewers can miss a condition, choose a poor route or misinterpret a field. These checks provide evidence on sampled paths. They do not prove correctness for every input. Legacy plans, existing project edits, compiled pursuit levels and dedicated engines retain their own verification paths.

If only a new builder's guessed winning inputs fail, the reviewer can propose a winning experiment. The simulator must reproduce it, pass the idle comparison and all remaining gates. The original outcome and any creator or inherited routes stay fixed. When needed, the independent contract pass uses a separate reservation. A disputed test can use one additional judgment within the verification reservation. The number of output tokens and actual costs can vary.

### Reproduce the fixed-cohort comparison

Set `JOTCADE_BENCHMARK=60` in the shell for all commands. The launcher checks the digest and exact ordered list against run 59. Results go to `local-report/quality/bench60`. The metered command runs real OpenAI calls against staging and uses disposable accounts. Omit that command to work entirely offline with existing results.

```sh
node scripts/bench57.mjs --validate
node --test scripts/bench57-stats.test.mjs
node scripts/bench57.mjs --metered-staging
node scripts/bench57-objectives.mjs
node scripts/bench57-report.mjs --final
node scripts/bench57-verify.mjs
```

The historical completion metric checks saved revisions and browser receipts. The report counts the prompt, win and visual proofs separately on the final revision. For games with a mechanic plan, it also counts required and verified mechanics and losses. A missing or duplicate receipt prevents a full pass. Missing historical data stays unknown. Its independent offline replay searches for solutions using saved tests and generic inputs. That search may miss routes found by the cloud reviewer.

To characterize the historic samples without provider calls, run `node scripts/bench59-regression.mjs` with the local bench59 results and saved game JSONs available. It replays the 16 existing wins and 26 targeted scenarios, including four known discrepancies. The test expects those four rejections on the original files. This checks the verifier against selected examples. Measuring generation rates requires a new cohort run.

### Dedicated engine checks

| Engine | What a checkpoint verifies | What to try in the preview |
| --- | --- | --- |
| MOBA | Player movement against idle, team spawns, cores, towers and waves across the selected lanes. Custom heroes and shop items receive extra checks. | Play a full match to judge late-game balance, map readability and pacing. |
| FPS maze | Movement and firing, keycards, locked doors and a surviving input replay to the exit. | Aim with the mouse, check lighting and see how patrols react. |
| Runner | Jump and pace controls, coin scoring, a loss with no input and a winning replay. | Try the new jump timing and check the chosen scenery. |

A MOBA checkpoint requires a measured control response. Runner and FPS also require a simulated victory. After simulation, all cloud engines run a short [browser playtest](studio-vision.md) in the actual Jotcade player. OpenAI checks two or three gameplay screenshots, including the rendered artwork, lighting and overlays. A simulation win and a successful browser check are separate results.

Open **My builds**, choose a job and expand a saved step. **Browser playtest** shows the renderer, viewport, input, sampled ticks, capture time and review summary. The report stores observations and measurements. Screenshots are transient. **Layout review only** identifies older dedicated checks that assessed schematic maps. Check audio, motion, other screen sizes and late gameplay in Preview before publishing.

### Automatic MOBA balance

New arenas are eligible by default. When editing an existing arena, explicitly ask for a rebalance. For example, try “Echilibrează automat meciurile.” To keep your settings, ask for “Fără echilibrare.” Repairs and ordinary edits leave earlier settings alone. The automatic trial can change only unspecified tower and core health, equally for both sides. It respects custom values and requests to preserve durability.

Bots play the same matchup twice with sides swapped. Studio tests one adjustment of 20% against the original, then repeats both versions with fresh lineups if the first comparison improves. Each comparison must improve at least one measure without worsening any other. The measures are the gap in side wins, pairs won twice by one side, matches decided by the clock and finishes before one third of the time limit. A full comparison uses up to 16 bot matches, separate from the browser session.

Expand **Compare results** for side wins, average duration and outcomes. **Balance adjusted** shows applied values. **Settings kept** explains why the original won or was protected. **Limited sample** keeps the original when the simulation budget runs out. A balance-only edit with no verified change saves no new version. Test with human players before drawing conclusions about competitive play.

## Stop, continue and restore

- **Continue in background** closes the dialog. You can close the whole tab. The browser keeps a build identifier for convenience. Only a signed-in owner can retrieve the job. Open **Developer** or **My builds** to find recent work on another device.
- **Pause after step** finishes the current playable checkpoint before stopping. During planning it pauses after the design. If a new step has yet to start, the pause takes effect before the next paid call. **Run remaining** resumes automation. **Build step** runs a single step and waits.
- **Stop build** cancels remaining work and blocks late saves. Requests already dispatched may still incur costs.
- A confirmed validation failure can trigger a focused correction, a smaller playable change followed by integration, or an alternative implementation. The service uses at most three rebuild strategies per step. Each may include its own checks and corrections. A lost receipt, interruption, account limit, unsupported request or concurrent edit stops unattended work. Check usage before manually retrying. A stopped implementation step accepts an optional hint of up to 600 characters.
- When no check confirms a step but its game runs, Studio saves it as an unverified draft and asks for a decision: **Keep draft**, **Go back to v3** or **Retry**. See [Unverified drafts](coins-and-models.md#unverified-drafts).
- **Versions** places the last cloud-tested draft at the top. Restore creates another private version without changing a live release. The tested marker moves only when a new candidate passes simulation and visual review. It stays on the actual tested version after manual edits and restores. Versions remain subject to project or account deletion.

## What a passing step means

Each step must pass the current and prior machine checks. The service compares input against idle play, replays previous control requirements and includes failures in the repair loop. A title or note alone cannot establish a playable change. A win gate requires a recorded victory. A review needs at least two captured frames. The job reports requirements left for human inspection separately. Passing these samples cannot prove complete prompt fidelity, balance or every possible input sequence.

A transaction stores the private revision, its tested version number, job progress and memory together. Only that owner's private history exposes the tested marker. It is independent of job expiry and of the most recent 50 revisions. Saving a new tested version permits a superseded checkpoint outside that window to expire, subject to release retention. Older projects recover the marker only when their stored cloud memory points to a retained revision.


## Creator guide

Sign in with a creator account and open [Studio](https://staging.jotcade.com/studio). Describe your game and review the cloud brief before starting. The cloud accepts up to 6,000 characters. For an existing game the planner also sees the private Director brief, project inventory and latest design memory. The builder receives the Creative program, approved plan and active checks. There is no need to write a test expression.

| Mode | Workflow |
| --- | --- |
| Quick Build | Return to the chat composer. Generate a preview or ask for ideas using the existing tools. |
| Professional Build | Choose **Create design**, inspect the controls, goal, visuals, team briefs and steps. Edit the design yourself or ask for a revision. Build one step at a time or select **Run remaining**. |
| Autonomous Build | Choose **Start cloud build**. Planning, implementation and checks continue on the server. Review the result before publication. |

A single plan has 1–8 playable build steps. A build step is a change to the game. Playable levels live inside the game. Use another plan on the same game to extend it. The cloud modes support Creative 2D and 3D programs, MOBA, native FPS mazes and Runner. Imported Studio scenes, scripted FPS projects and other older templates keep their existing editors.

Try this example in Romanian.

> Fă un puzzle 3D în spațiu. Pe două platforme, Sol și Luna, controlez o navă. Dreapta mă duce pe Luna, stânga mă întoarce pe Sol. Am două unități de energie, iar fiecare deplasare consumă una. Cu Spațiu iau o mostră pe Luna, cu E o livrez pe Sol. Câștig doar când livrez mostra și primesc 150 de puncte. Construiește jocul într-un singur pas verificabil.

You may close the tab once the design or build is running. Reopen **Build modes** or **My builds** and select a job in **Recent builds**. **Open draft** opens the latest saved draft. When the tested version is older, choose **View tested** to access it in Versions. Use Studio's version history to restore earlier work. Publishing is always a separate creator action. Stop keeps completed versions and blocks late writes. Requests already sent can still cost money.

**Quality Lab** summarizes the latest 12 cloud jobs for your account. Saved steps with a winning run, outstanding checks, successful repairs, simulations, reviewed frames and estimated OpenAI cost are separate counts. The 95th percentile step duration includes queueing after dispatch, generation, review and repair. It excludes planning and time before starting the step. The counts are descriptive. A small sample has no predictive guarantee.

## How the workflow is bounded

| Stage | Implementation |
| --- | --- |
| 50 | Game Director produces an editable, schema-checked plan and discrete play, control or win gates. Creator checks remain independent. |
| 51 | Nine possible roles hand off briefs and specific checks. Only relevant roles participate. The planner, Creative builder, independent review and visual reviewer share evidence. Roles are responsibilities within those passes, not nine separate paid sessions. |
| 52 | [Thirteen groups of reusable mechanics](modular-mechanics.md) can be combined with custom programs. The interpreter still enforces validation, execution and drawing budgets. |
| 53 | [Browser review](studio-vision.md) checks the running player with keyboard input and a visual assessment of its viewport. A private playable revision can appear after simulation. Verification requires advancing ticks, the expected renderer and a passing review. |
| 54 | A leased SQLite job advances on Durable Object alarms. Failed work cannot replace a good draft. Creative can repair simulation failures, and a concrete visual defect permits one automatic repair and recheck per step. A repeat defect pauses the build. An uncertain response with real frames permits one alternate sampling pass. |
| 55 | Saved decisions, observed mechanics and verified evidence are private to each project. Changes in other editors invalidate old evidence. **Forget design history** removes the project's cloud jobs and memory while preserving drafts, releases and usage records. |
| 56 | Quality Lab combines a private creator report with a separate offline regression suite. AI success, browser speed and synthetic rule coverage are distinct measurements. |
| 57A–B | The planner fills in unspecified controls and progression and evaluates engine fit in the original language. A compatible short road chase uses a single course with a shared collision and movement clock. An explicit choice or a saved engine takes precedence. A fresh pursuit uses the original request and a defined gameplay contract for review. Speculative planner details like an extra soundtrack are not creator requirements. Incompatible requests use the programmable path. |
| 57C–D | A bounded diagnostic identifies the affected behavior, module or simulation tick when available. A targeted syntax repair merges only the affected file or system. Raw code and private diagnostics stay out of public errors and project history. |
| 57E–G | A compound Creative step can be split around an independently testable action. The intermediate version receives simulation and browser checks. Integration replays the entire original step and previous requirements. A smaller check cannot complete the parent. A different implementation is available for unresolved failures. |
| 57H | Generated routes are checked for impossible input windows and contradictory outcomes. A corrected route must demonstrate its original goal. Explicit creator checks remain binding. On a fresh compiled course, a layout correction can replace engine-generated inputs only when all assertions retain the same field, comparison and value in the same order. |
| 57I–J | Additional automatic recovery costs are included in the total, with a separate subtotal for extra operations. Internal corrections inside a single call remain part of that call. Automatic follow-ups to a playable version share the step’s creator generation credit. Editing the plan after pausing an intermediate review starts a new step budget and retains the verified base. OpenAI charges and account budgets still apply. The progress panel links to playable versions and shows the active strategy. |
| 58 | The server selects compatible engines, separates unattended plan suggestions from creator requirements, generates rules and drawing separately, scopes repairs, checks control effects against counterexamples and stops repetitive recovery. |

### Incremental generation and evidence

The creator's request, exclusions and explicit tests take priority. Accepted plans remain binding. Unattended planning can fill gaps, but a suggested sound, score or deadline does not create a new creator requirement. An engine suggestion cannot override an incompatible format, view or setting.

A regular cloud Creative program with enough room for both contexts generates a rules patch first. A second structured call receives those fields and can write only the drawing and any selected environment recipe. Compiler paths, precision edits, art-only requests and large focused contexts keep their dedicated schemas. The server validates and plays the assembly before saving. It never saves truncated JSON. A metered output limit can trigger one compact rewrite of just the interrupted component. File, system, metadata and gameplay corrections use restricted schemas when the fault is localized. Within a Creative build or verification operation, the component passes share 320 KiB, 13,000 output tokens and 115 seconds. A cloud operation may contain multiple provider calls.

The simulator compares physically equivalent input sequences including automatic releases. A suggested timing correction must satisfy the same target under replay and reviewer checks. Explicit creator routes and inherited assertions retain their original constraints. Optional recovery pauses when its settled cost since the checkpoint exceeds twice the initial step build cost. This is a check before more work, not a cap on the price of the last request. Required verification, manual retry and verified integration remain available.

An alarm claims at most three eligible jobs with one running job per creator. Each phase has a unique request identifier, a metered reservation and a deadline. A lost acknowledgment stops the job for manual review. Ownership, account eligibility, revision and suspension are checked before commit. Trashing a game drops its jobs. Deleting a project permanently removes its design memory. Job details expire 30 days after the last update. Project memory survives job expiration. Changing a project while it is being built invalidates the pending write.

## Requirements and replays

The planner can assign two checks per step before code generation. Each specifies an input and an outcome, or marks a detail for manual review. The tester runs a fresh copy with the input sequence and a second copy with the chosen control removed. When the check allows any binding, the control run stays idle. A ticking clock or a random automatic reward shared by both copies cannot prove that pressing a key had an effect.

Checks can measure a change in game state, higher score, entry to a new stage, a victory or a loss. A specified score threshold uses the total points. A stage threshold counts distinct stage IDs reached during a replay, including the starting stage. The test cannot tell whether those levels look different or are fun to play. A state change alone cannot prove that an entire feature works. Review those details in the preview.

The queue keeps input sequences private. It runs earlier requirements again on each new candidate, including repairs. It can try another route to the same outcome. Explicit creator checks remain fixed. Each sequence covers at most 20 seconds, and the tester shares a bounded simulation budget across checks. A failed requirement enters the existing metered correction cycle. A repeated failure blocks promotion. Earlier private and verified versions remain available.

An open-ended builder can use `emitEvent("sandbox",s.builtCount)` in update with a real scalar state property. Use a play or control gate and test a construction or movement action. There is no need to add points or a victory. The 30-minute technical replay limit still applies.

To check attribution locally, run `node scripts/quality-causal.mjs`. It evaluates 1,024 pairs of 2D and 3D simulations with matching inputs, missing causal links and incorrect thresholds. The report is saved to `local-report/quality/causal.json`. This synthetic test does not contact a model or measure browser rendering.

## Matched staging benchmark

Use the same fixed prompt files for both runs. The matched run requires the original local manifest and uses a separate output directory. Validation and reporting are offline. The metered option starts real paid builds on staging and removes the test accounts when finished. A case with an ambiguous receipt is never submitted again automatically.

```powershell
$env:JOTCADE_BENCHMARK = '58'
node scripts/bench57.mjs --validate
node --test scripts/bench57-stats.test.mjs
node scripts/bench57.mjs --metered-staging
node scripts/bench57-objectives.mjs
node scripts/bench57-report.mjs --final
node scripts/bench57-verify.mjs
node scripts/bench57-games.mjs
```

The report compares identical IDs and prompt text in order against the previous results. A pass requires completed milestones, format, browser evidence and saved revision history. A first pass also requires only planned cloud operations, no reported corrections and fully measured usage. Divide total estimated OpenAI spend by all attempts for cost per prompt or by completed games for effective cost per game. Automatic follow-ups are already included.

## Repeatable checks

Run from the project root with the bundled Playwright browsers available.

```sh
npm run build:staging
npm run test:vision
npm run test:quality-lab
npm run test:mechanics-perf
node scripts/qa-player-local.mjs
node node_modules/vitest/vitest.mjs run server/director server/staging/cloudBuilds.test.ts src/director/CloudStudio.test.ts
node scripts/creator-journeys.mjs studio-journey studio-chat-local developer-flow studio-recovery studio-resume-local
```

Live evaluations require the existing host-scoped staging credentials. Each command signs up a disposable account, sends real billable requests, closes the creator tab, reopens the saved game, checks version history, replays independent scenarios and deletes the disposable account. Reports and private generated samples go to the ignored local-report/quality directory.

```sh
node scripts/early-draft-eval.mjs chase57 --metered-staging --short
node scripts/rabbit-replay.mjs chase57 --require-fresh
node scripts/cloud-eval.mjs orbit release --metered-staging
node scripts/cloud-eval.mjs smith release --metered-staging
node scripts/cloud-eval.mjs smith auto-release --metered-staging --autonomous
node scripts/native-cloud-eval.mjs fps my-run --metered-staging
node scripts/native-cloud-eval.mjs balance balance-run --metered-staging
```

Use a distinct tag for each run. The dedicated scenarios `fps`, `runner` and `arena` request two steps. The `balance` scenario requests a single MOBA step. See [staging deployment requirements](studio-vision.md#staging-deployment) for the private player bundle and Worker bindings. The cloud route is disabled in the production entry point.
