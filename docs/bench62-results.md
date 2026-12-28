# 62A–J staging measurements

This is the fixed [500-prompt cohort](../scripts/bench62-corpus.mjs) on site 0.1.240 and AI 0.1.239. The run started at 03:47 UTC on 28 December 2026 and finished at 04:23 UTC. All 500 jobs used the Creative engine in Auto mode. Every prompt started once. Of the 500 jobs, 498 stopped, one was waiting for a decision, and one completed. The runner checked cleanup of all 20 temporary accounts.

| Outcome | 2D | 3D | Overall |
| --- | ---: | ---: | ---: |
| Starts | 250 | 250 | 500 |
| Playable before repairs | 44 | 17 | 61 (12.2%) |
| Playable at any point | 209 | 180 | 389 (77.8%) |
| Complete on first pass | 0 | 0 | 0 |
| Complete including repairs | 0 | 1 | 1 (0.2%) |
| Complete with no unresolved checks | 0 | 0 | 0 |
| Estimated OpenAI spend in USD | 35.747440 | 36.255872 | 72.003312 |

All operations had usage receipts. Total spend divided by starts was $0.144007. Dividing by playable drafts gave $0.185098. One project completed, so its effective cost including all unsuccessful starts was $72.003312. Its own direct spend was $0.248860. Median time to a playable draft was 26.6 s among the 389 successful saves.

The only completion was Copper Sunset Sprint (studio-loop-14-3). Five repairs were recorded and four checks remained flagged across two milestones. The game passed all four hidden scenarios. In the offline Chromium player the sequence E, Up, Right, Space won with exactly 118 points.

## Independent measurements

- On the fixed 200-case subset with hidden routes, 124 passed all four simulations, 41 missed at least one and 35 had no compatible game. Of 800 planned scenarios, 660 ran and 604 passed.
- Of 179 routes selected solely for simple keypresses, Chromium launched 146 offline drafts. In 116 the game reached victory with the exact expected score. Of those, 108 also passed the four hidden simulations. This keyboard test uses release frames and software WebGL. Timing can differ from tick-exact inputs.
- The bounded explorer searched 389 drafts without access to the hidden solutions. It found 10 wins, 66 losses and 376 input responses. It reached its work limit on 133 games. Missing a route does not establish that a game is unwinnable.

The leading recorded reasons for non-completion were 179 simulation failures, 93 requirement mismatches and 66 repair budget stops. A terminal reason can obscure a previous failure. Passing four sampled scenarios does not prove every feature, visual requirement or intermediate stage is correct.

## Follow-up

The next staging release (site 0.1.242, AI 0.1.241) includes corrections for checklist coverage, inferred controls and static conditions, retained 3D environments, final replay and review truncation. The 500-run results above predate those corrections. No paid follow-up runs are included. See the [runbook](ai-developer-62.md) for reproduction, reporting and the separate edit test suite.
