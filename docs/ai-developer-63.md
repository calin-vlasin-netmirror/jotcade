# Diagnosing game generation failures

Keep two records for a build. The server decision explains why work stopped. The independent audit describes what players can do with the version that was actually saved. They can refer to different versions.

## Decision rules

| Studio label | Evidence and action |
| --- | --- |
| Gameplay issue reproduced | The verifier found a runtime error or a measured violation such as a binding creator check or a previously passing action that now fails. Gameplay repair is eligible under the ordinary limits. |
| Test issue | The evaluator produced a defective check, conflicting expectations or an incomplete review. Recheck the same candidate when possible. This diagnosis cannot authorize an automatic rewrite. |
| Check inconclusive | An inferred route missed, or input, victory, mechanic or visual evidence was insufficient. Preserve the latest playable save and leave the check unresolved. |
| Build issue / Visual issue | Distinguish implementation failures from visual feedback. Apply the existing bounded repair rules. |
| Service interruption / Spending limit / Decision needed | Preserve the reason for stopping and keep these cases separate from game defects. |

The verifier attaches evidence to the exception it created. Game files, model text and arbitrary error attributes cannot confer that status. The queue checks the trusted diagnosis even if a worker also requests a rebuild. Studio still accepts older records without a diagnosis.

A bounded second assessment can revisit the same files when the first reviewer omitted coverage or lacked evidence. It keeps the original experiments. Timing reconciliation only tries eligible positive estimates with the same active buttons in order. It requires a repeated win against a control run with no input. Explicit deadlines, requested scores, prescribed commands, losses and counterexamples remain binding. A missing observation does not count as a pass.

## Same-prompt comparison

Use the [62 runbook](ai-developer-62.md) for prerequisites, model usage, ticket recovery, account cleanup and metric definitions. Use a separate PowerShell session with this selection for every command in the repeat.

```powershell
$env:JOTCADE_BENCH_RUN = 'bench63'
node scripts/bench62.mjs --validate
node --experimental-strip-types --test scripts/bench62-report.test.mjs scripts/bench63-evidence.test.mjs
```

The following operation incurs OpenAI charges. Use only one process with the selected run directory and leave both staging deployments unchanged throughout data collection.

```powershell
node scripts/bench62.mjs --metered-staging
```

Run the offline audits locally with the matching Pocket runtime and Chromium installed. Use the same environment selection in each shell. The progress command only reads confirmed receipts.

```powershell
node scripts/bench62-report.mjs --progress
node scripts/bench62-replay.mjs
node scripts/bench62-explore.mjs
node scripts/bench62-browser.mjs
node scripts/bench62-report.mjs
node scripts/bench63-evidence.mjs
```

The report in `local-report/quality/bench63` pairs by frozen prompt ID, checks the digest and isolation from bench62, and counts each submitted prompt once. Compare the server's structured diagnoses with the independent results. The legacy failure grouping is based on message text and can group several reasons together. It is retained for historical continuity.

The evidence report repeats 800 prewritten scenarios across 200 prompts. It compares state, score and tick for both executions. It separates missing drafts, inconsistent outcomes, disputed expectations and exhausted budgets from reproducible route mismatches. Browser confirmation requires a matching state and score for the last eligible route. The separate baseline comparison checks whether the same error message can be reproduced by tests already in the saved game. This alone establishes neither that a test is invalid nor that an attempted edit caused a regression.

The [previous measurement](bench62-results.md) preceded the intermediate fixes in AI 0.1.241 and site 0.1.242. A paired difference includes those changes and model variation. Neither run is a random sample of customer requests.
