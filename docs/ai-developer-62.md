# Autonomous game development and measurement

The staging release uses one player-facing draft and a separate verification result. The autonomous view exposes the playable version early. **Build details** contains the individual checks, visual memory and repair history. A playable draft can still have an incomplete objective or an unresolved defect. A later failed repair must leave the last saved version accessible.

## Verification and repair

| Area | What runs | Limit |
| --- | --- | --- |
| 62A · Motion | Replay the requested action against idle at matching ticks in Canvas 2D or WebGL 2. Compare articulated movement and equipment with the body and record any uncertainty. | One recognized input sequence per animation probe. |
| 62B · Visibility | Render the opening scene with and without recognized groups of sprites or models. Measure their pixel contribution and flag a missing explicitly requested opening subject. | Four samples of the opening. Multiple objects with one role are grouped. |
| 62C · Exploration | Start each branch at spawn, probe controls, visible tap targets, idle and short combinations. Send discovered routes to independent outcome checks. | Up to 32 cached routes, 1,800 ticks and a VM work limit per search. Inconclusive searches are not losses. |
| 62D · Repairs | Prefer small anchored edits for corrections. Preserve the write scope across inspection, repair and context reduction. Run simulations again after the patch. | Shared helpers and arbitrary game semantics still require regression tests. |
| 62E · Continuity | Save a bounded visual signature with the verified project revision. Use the matching revision when editing Creative, MOBA, FPS or Runner. | A signature communicates intent. The actual game files remain authoritative. |
| 62F · Presentation | Give the visual reviewer live frames and measurable evidence about subjects and contrast. Keep intentional low-light scenes possible. | A reviewer can miss artistic issues or disagree with a creator. |
| 62G · Metering | Use GPT-5.4 nano for eligible short, explicit 2D briefs and GPT-5.4 mini for more complex planning, code and checks. Settle using the selected model and measured token mix. | A conservative reservation stays in place when usage is unknown. Model selection is server-owned. |
| 62H · Studio | Show play, progress and important warnings first. Keep technical evidence available on demand. | Professional mode still requires approval. |
| 62I · Edits | Compare previously effective controls and terminal routes on the new game. Block disappearance of a working binding after an unrelated edit. Mark ambiguous regressions as unverified. | A creator can intentionally change bindings. No finite probe proves equivalence. |
| 62J · Evaluation | Freeze 500 prompts, compare milestones and browser receipts, independently replay 800 hidden scenarios and run separate same-project edit regressions. | Only 200 prompts in the main cohort carry hidden replay scenarios. |

## Runbook

Run commands from the repository root. These commands are free of provider calls.

```sh
node scripts/bench62.mjs --validate
node scripts/bench62-edits.mjs --validate
node scripts/bench62-replay.mjs --self-test
node scripts/bench62-explore.mjs --self-test
node --test scripts/bench57-stats.test.mjs scripts/bench62-report.test.mjs
```

The following command **incurs OpenAI charges**. It uses only the authenticated staging site in open test mode. It sends the prompt through Auto and retains all automatic repair attempts in the same receipt. Each staging test account owns at most one active job. A waiting client can advance one already-scheduled phase of its own job under the usual reservation, lease, stop rules and model limits. The regular durable alarm continues in the background.

```sh
node scripts/bench62.mjs --metered-staging
```

Keep a single runner for the same folder. The fixed manifest and first observed release pair are pinned. Each start writes a ticket first. After interruption, inspect the run before restarting the same command. The runner only looks up an existing ticket and never blindly resubmits it. Preserve the ignored temporary lab login files in .tmp until cleanup. Never commit or distribute these files. The runner deletes the lab accounts and their generated drafts at the end of their assignments. Raw data stays in the ignored local-report/quality/bench62 directory.

```sh
node scripts/bench62-report.mjs --progress
# After all 500 results have been collected
node scripts/bench62-replay.mjs
node scripts/bench62-explore.mjs
# Optional offline browser test after build:staging and Playwright setup
node scripts/bench62-browser.mjs
node scripts/bench62-report.mjs
```

The final report requires 500 unique jobs, matching releases, a terminal receipt and account cleanup for every case. The offline index.html filters cases by outcome and failure reason. The CSV contains per-case results, the Markdown file summarizes them, and report.json contains the aggregates. The first-pass metric excludes additional repair and verification attempts. A prototype does not count as completion. Strict success also needs the measured mechanics, visual response, applicable victory proof, no unresolved checks and no hidden counterexample. Missing token receipts make known spend a lower bound. Divide the full spend by all starts for cost per prompt, by playable drafts for cost per prototype and by confirmed completions for effective cost per finished game.

The optional keyboard audit uses the local Pocket player with network access blocked. It selects 179 cases by input syntax alone, covering discrete keypresses and untimed waits. It attempts the hidden win route with real release frames. It requires a win with the exact score. Results depend on browser scheduling and are reported separately from the tick-exact simulations. The browser command accepts --progress to start work while waiting for the full cohort. Rerun it without the flag before generating the report. It caches each result by corpus, runtime, Chromium version, project and build identity.

The cohort contains the earlier 100 benchmark prompts, 200 Studio prompts with frozen test oracles and 200 additional variants across 25 families. The two dimensions, languages and difficulty labels are balanced across the 500. These are related variants and selected test cases. They do not estimate the distribution of customer prompts.

A separate optional paid command runs three private projects and six follow-up edits. Keep it outside the 500-start cost denominator. A unique tag prevents accidentally overwriting a previous report.

```sh
node scripts/bench62-edits.mjs my-run-tag --metered-staging
```
