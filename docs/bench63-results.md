# Staging measurements for gameplay and evaluator diagnoses

The [same 500 cases](../scripts/bench62-corpus.mjs) ran once each on staging AI 0.1.243 and site 0.1.244 from 06:18:28 to 06:43:06 UTC, December 28, 2026. Auto routed all 500 to Creative. The runner recorded 500 distinct jobs, 499 stops, one decision pending, zero unsubmitted prompts and cleanup of all 20 test accounts. The [reproduction guide](ai-developer-63.md) explains how to distinguish independent replay from the server diagnosis.

| Outcome | [Prior run](bench62-results.md) | Repeat |
| --- | ---: | ---: |
| Playable before repair | 61/500 (12.2%) | 70/500 (14%) |
| Playable at any point | 389/500 (77.8%) | 366/500 (73.2%) |
| Complete on first attempt | 0/500 | 0/500 |
| Complete including repairs | 1/500 (0.2%) | 0/500 |
| Complete with strict evidence | 0/500 | 0/500 |
| Passed every fixed scenario | 124/200 | 103/200 |
| Chromium win and exact score | 116/179 | 103/179 |
| Passed both independent checks | 108 | 92 |
| Known OpenAI cost in USD | 72.003312 | 40.929101 |
| Cost per start in USD | 0.144007 | 0.081858 |
| Effective cost per playable in USD | 0.185098 | 0.111828 |
| Effective cost per completed game in USD | 72.003312 | Undefined |

Five of 1,905 operations had unknown usage, all with service failures. The repeat costs are lower bounds derived from reported usage and application token rates. They exclude infrastructure charges. The paired comparison showed 310 prompts playable in both, 56 playable only on the repeat and 79 only on the earlier version. Of 250 starts in each dimension, 201 in 2D and 165 in 3D became playable. There were 367 saved drafts and 366 with evidence for the playable metric. Median time to a playable save was 26.6 seconds.

## Diagnoses and counterexamples

The recorded stop or decision reasons were insufficient evidence (280), implementation (73), evaluator (60), gameplay (40), budget (33), service (10), presentation (3) and clarification (1). The last recorded reason is not an independent assessment of all features.

Of the 200 cases with fixed inputs, 59 lacked a compatible saved game. 103 passed all four trials. 38 failed at least one, including one case where only the disputed Lantern Market expectation failed. Excluding the contested expectation in the separate evidence analysis left 37 games with repeated discrepancies. In 24 cases Chromium reproduced the same state and score mismatch on the last route. Of the 55 planned loss scenarios, 12 passed, 14 produced a different outcome and 29 lacked a playable file. Of 51 cases tagged as evaluator issues with fixed scenarios, 43 passed all four and 38 also won in Chromium. Some saved games preceded a rejected edit. These disagreements do not measure a false rejection rate.

The controls in Blue Lagoon Pilotaj (studio-loop-17-5) triggered a win with 171 points after Q, Up, E, Down. Its idle and negative cases also passed. The server stopped with a test issue. A graphic obscures part of the score on the starting screen, illustrating a separate presentation problem.

## Follow-up after the frozen run

For 38 of 40 gameplay labels the saved version itself reproduced the same failure message. That alone cannot establish whether a new edit introduced a defect. AI 0.1.245 now requires a passing baseline before treating an inherited automatic assertion as a regression. It also addresses named E and Q presses and excluded time limits in Romanian. The follow-up passed local regression tests and was deployed after data collection. No additional paid run is included.
