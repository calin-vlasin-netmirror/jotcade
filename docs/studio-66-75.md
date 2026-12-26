# Jotcade Studio · 66–75

## Start in Studio

Choose **Try Tide Foundry** for a private, editable example. Mine twice, trade with Sol and build a relay. Repeat three times before the air runs out. The ship changes supply and the market price. You can use the on-screen controls or Space, E and Q.

On a programmable Creative draft, open **Preview** on mobile. Select **Edit scene**, **Audio** or **Performance**. The **Improve** action appears on published games. In chat, type `/` to open the same tools. You can also use a standalone command such as “Verifică FPS” or “Deschide editorul vizual”. Use the secondary chat action to ask a question. The primary action previews recognized local edits without contacting a provider. A private preview needs confirmation to create a version. Publishing is a separate action.

## What changes during a build

| Stage | Capability | Limits |
|---|---|---|
| 66 | Cloud plans map actors, environments, progression, economy and system inputs to outputs. Contradictory requirements pause a build until the creator revises the design. | Estimates describe reservations before repairs. A saved architecture records approved intent. Replay results describe actual behavior. |
| 67 | The programmable runtime supports conditional transactions, event scheduling, inventory, markets and reputation. Use them together in generated rules or install a module with explicit hooks. | Execution uses the existing bounded interpreter. A game supplies its own affordability conditions and interactions. |
| 68–69 | Art direction can sample colors locally. Select visible objects, describe an edit, compare, undo, redo or send the selection to chat. | The editor samples the opening frame. Visual offsets keep collision rules unchanged. Reference images guide colors. |
| 70 | Cloud review uses captured frames to propose a new control route. A fresh simulation compares it with idle and requests repair on a runtime fault. Performance runs a short render on the current device and reports FPS, frame time, text-size warnings and replay observations. | At most 160 ticks per visual probe. A visible difference is evidence of response. It cannot prove intent. Some cloud 3D frames use software projection. Test the published game on real target devices too. |
| 71 | Solo progress and opt-in two-seat shared worlds retain game state including records and queued events. | Compatible published releases only for shared play. The signed-in host has one world per release and up to ten active worlds. Both seats are required. The seven-day retention window and 30 minutes of active round time apply. |
| 72 | Audio Studio offers stage mixes, adaptive music, ambience, positional cues and local speech. | Synthesized playback. Speech depends on installed voices. A default mix and up to 16 stage overrides are supported. |
| 73 | Chat prioritizes the recommended action. Local tools are also available from the preview. Controls on the poster reflect the program. | Specialized games keep their dedicated editors. |
| 74 | Verified release statistics guide a proposed experiment. Studio can preview a small change to an explicit player-health, round-time, hazard or enemy setting and compare the same stored checks. | Requires the live draft, at least ten verified finishes, sufficient verified coverage and no concurrent A/B test for tuning. The comparison blocks failed checks. Games with no saved tests get an opening check only. The creator decides what to save. |
| 75 | A bilingual suite measures observed controls, rejected builds, estimated usage, time to rendered gameplay and ten serialized edits. Screenshot contrast flags blank frames. | Twenty game loops with five variations each. Four independent gameplay assertions per trial. Lighting and audio edits run locally on copies. Human review is needed for art quality. |

See [creative rules and shared worlds](../src/creative/free/README.md), [scene editing](68-69-canvas-direction.md) and [Audio Studio](audio-studio.md).

## Reproducible checks

- `node scripts/studio-matrix.mjs offline sample75` checks 100 requests, routing and independent action syntax. It also runs ten consecutive edits on each of three bundled games without a provider.
- `node scripts/quality-lab.mjs --seed 660075 --count 1024` exercises synthetic projects. Use `npm run test:quality-causal` and `npm run test:mechanics-perf` for paired comparisons and simulation timings.
- `node scripts/workbench-local.mjs` exercises the Studio controls with mocked release statistics and blocked network calls. `node scripts/creator-journeys.mjs workbench-local studio-journey creator-insights-local` additionally bundles Workers from a staging build.
- The metered matrix takes an explicit staging flag, a fresh tag and a count from 1 to 100. Every trial uses a disposable private account. Read the local trials ledger for incomplete results and missing costs. A routing pass alone gives no generation success rate.
- The local report excludes private user projects. The two cloud checks use disposable test accounts. Local HTML copies can be regenerated from successful reports with `node scripts/studio-samples.mjs --studio75`.

## Staging release v0.1.148

The final local suite passed 1,908 tests in 231 files. All 13 targeted journey checks passed. A staging browser verified account access, release history, the mobile player and the demo catalog. Duskline and Tide Foundry ran under a disposable account. Ten consecutive lighting and audio edits on Tide Foundry produced v2 through v11, preserving the simulation files. The first attempt stopped on “Add ambient waves”. We corrected the parser and removed the unrelated fallback from the benchmark before the successful rerun.

The synthetic lab passed 1,024 projects across 957 ordered mechanic sequences. A separate causal test checked 1,024 positive and 1,024 negative cases. For 64 agents over 900 ticks, p95 simulation and display-list generation took 0.497 ms in 2D and 0.364 ms in 3D. The measurements exclude rendering on a physical GPU.

We ran two distinct Romanian briefs on staging, three cloud builds in total. See `local-report/quality/acceptance-75.json` and `node scripts/studio-acceptance.mjs` for the repeatable offline audit. Total estimated OpenAI spend was $0.131983. All three temporary cloud creators were removed.

| Build | Finding | Decision |
|---|---|---|
| Orbit, first attempt | Four gameplay checks passed. The model changed color and left its ship stationary. | Excluded from the gallery. Added per-tick movement evidence on short winning routes for unambiguous model or sprite identities. |
| Orbit, second attempt | The ship traveled and all four checks passed. The generated zero-degree camera cropped the destinations. | Applied the new camera recovery to the saved evaluation copy. The corrected view shows both platforms. The updated AI Worker applies this recovery to new builds. |
| Forge, two steps | Five independent gameplay checks passed on both versions. The AI requested manual confirmation of the spark effect. | Verified ten particles immediately after crafting a key, none on a failed attempt or after expiry. They blended into the lantern. The offline gallery uses brighter gold and a larger radius for clarity. The raw AI evaluation stays unchanged. |

The final camera repair was verified on the captured real project and in the offline browser. The last deployment check used no OpenAI calls. The 100-prompt matrix ran offline only. Generated games still require visual inspection and testing on target devices.
