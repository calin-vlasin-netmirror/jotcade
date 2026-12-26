# Staging acceptance · Jotcade v0.1.25

## Reproduce the real 3D example without a new generation

Download [Solar Harbor](examples/solar-harbor.json), open [Creative Studio](https://staging.jotcade.com/studio?mode=creative&format=3d) and import the JSON as a private copy. The example is the successful output of the final OpenAI run with punctuation adjusted in the instructions. Start the preview and keep Up pressed, or keep a finger on the canvas.

| Input from the first tick | Observed outcome |
| --- | --- |
| Up | Win at tick 300, with 100, 200 and 300 points after the three gates |
| Held touch | Same score progression and win at tick 300 |
| No input | Still running at tick 331 with zero points |
| Up and left, Up and right | Missed the first gate on opposite sides and ended at tick 140 |

One second equals 30 simulation ticks. The introduction takes 60 ticks. The keyboard and touch trials each produced four music intensity levels. The rear camera moved with the ship. The game was rendered on staging in Chromium and its input paths were reproduced in the interpreter. The AI playtest report was partial. It did not independently verify every visual and audio detail. Run `node scripts/solar-check.mjs docs/examples/solar-harbor.json` to reproduce the input checks.

## Test record

- 703 tests passed across 82 files. TypeScript, the staging build, both Worker bundles and the private staging deployment passed. All 38 sampled frontend resources matched locally built files.
- Temporary staging accounts exercised unlisted publishing, private drafts, imports, account badge persistence, share links, reconnection, mobile controls, co-op, versus, FPS duel and the strategy skirmish. No test accounts were retained. The marketplace tests ran on an isolated local database. No paid transaction took place.
- Local FPS tests ran six cups with 24 players, 12 simultaneous semifinals, six finals and six champions. First-frame p95 was 24 ms and inter-frame p95 was 71 ms on the synthetic map. These are local measurements, not a public capacity estimate. Voice signaling and consent were tested without recording a real microphone.
- The live parallel review ran an art director with a consented gameplay frame and a QA reviewer without it. A metered edit changed Orbit Patrol's planet in a preview. The draft stayed at version 1. The live review and edit cost an estimated USD 0.018586.
- The first run of Solar Harbor reached the score with a stationary camera and a persistent opaque overlay. The new checks caught both issues and an obstructing wall. Two subsequent generations were rejected by validation. The final run generated the course from OpenAI design parameters and editable scripts with the expected inputs and timing. Those four builds together cost an estimated USD 0.063765. Total estimated OpenAI usage for this acceptance run was USD 0.082351.

[Production features and limits](production-studio.md) · [Model pipeline](CREATIVE-MODELS.md) · [Online play](creative-duo.md)
