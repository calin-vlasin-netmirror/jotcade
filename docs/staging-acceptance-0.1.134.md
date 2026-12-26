# Staging acceptance · v0.1.134

[Studio](https://staging.jotcade.com/studio) → **Build modes**. See the [creator and operations guide](creative-cloud-builds.md) for the supported formats, constraints and reproduction steps. This release is confined to staging. Public release, production billing and customer projects were outside this test.

## Checks

| Test | Observed | Scope |
| --- | --- | --- |
| TypeScript and packaging | Passed | Site, portable player, Pocket and AI Worker |
| Vitest | 1,790/1,790 | Three shards across 219 test files |
| Studio paths | 8/8 | Two local bundles and six browser workflows covering Studio, chat, recovery, the developer flow and resumption |
| Quality Lab | 256/256 | 128 cases per dimension, 254 distinct ordered combinations, 256 wins and 256 timeout losses |
| Negative probes | 0 false positives in 1,024 assertions | 256 invalid dependency graphs also rejected |
| CPU, p95 | 0.830 ms 2D and 0.584 ms 3D | 64 agents over 900 ticks per format, including draw commands and replay equality |
| Lab, p95 | 4.726 ms compilation, 8.893 ms for a test batch and 29.926 ms for a scenario | Synthetic local workloads, independent of OpenAI requests |
| Chromium | Offline runs passed with and without WebGL | Three sampled frames per game for Pearlbound and Northlight Keeper |
| Worker smoke | Passed | Staging login, mobile release notes, home, Explore, guest game, pause and restart |

## Metered staging checks

Each trial used a new disposable staging account. The browser tab closed during generation. The runner returned through recent builds, inspected saved versions, replayed independent inputs, checked the playable canvas and deleted the account. All samples stayed private throughout the test.

| Last successful example | Workflow | Independent replay and browser evidence | Estimated OpenAI cost |
| --- | --- | --- | --- |
| Navigare Sol-Luna · v0.1.133 | Autonomous, 3D, one saved step | 4/4 scenarios, 3 frames, 12 simulations, victory observed | $0.033627 |
| Atelierul de cristal · v0.1.134 | Professional, 2D, mobile title edit, run remaining in the cloud | 5/5 scenarios in each of two versions, 6 frames, 23 simulations, a win in each version | $0.066169 |

Both projects retained the approved title and had Romanian in-game text. Both recorded some manual review items. The local 2D sample for import improves HUD contrast by moving a light and adding solid backgrounds behind the counters. This change is specific to the export. Both exported JSON files passed reimport, four embedded checks each and 9/9 additional scenarios across the two games. The reports, original exports, screenshots and reviewed copies are in local-report/quality on the test machine.

The first iteration exposed two failures. A visual reviewer marked a one-tick sample inconclusive, and a three-step plan ignored a request for one step and stopped on a redundant patch. The subsequent iterations favored meaningful traces, separated visual evidence from behavioral checks, constrained explicit build counts, exposed the remaining manual checks and aligned export titles with the accepted design. The 2D request at v0.1.132 also prompted a change to player-facing language instructions. A later 2D run stopped during planning. Its old error message did not distinguish incomplete assignments, wrong step count or wrong dimension. The last AI Worker release reconciles duplicate or missing specialist references before validation and reports these failures separately. No model response was retained to establish which field caused the earlier rejection.

There were nine metered workflows in total across iterations, six completed and three stopped. All nine disposable accounts were removed. Estimated OpenAI usage for all attempts combined was $0.468051, of which $0.099796 was for the two final examples. Cloudflare infrastructure is separate. No platform or creator billing was switched to live mode.

## Interpretation

A successful visual review measures the sampled composition only. Browser Run uses software projection for 3D. Cloud captures do not establish final WebGL fidelity or frame rate. Issues requiring human judgment appear under each saved step. The story, art, sound, feel and fidelity of unseen states still need a creator playthrough. The synthetic test pass rate is specific to the seeded mechanics suite. The live evaluation covers two prompts and repeated attempts, too few to estimate reliability across arbitrary creator requests.
