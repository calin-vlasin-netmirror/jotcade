# Building a hybrid game in Jotcade Studio

Open [Studio on staging](https://staging.jotcade.com/studio) with a creator account. Under **Start from a game**, choose **Duskline Outpost**. Studio saves a private, editable copy without a generation charge. **Play preview** starts a run. The game is an example of several mechanics sharing state in a single 3D program.

1. Press **E** to board the rover. Drive north with **W** to cross the line between the lamps.
2. Stop near the relay, get out with **E** and hold **Space** to harvest three crystals.
3. Build the beacon with **Q**. Stay close and hold **Space** to defend it against two waves. On touch screens use **B**, **A** and **C** respectively for E, Space and Q.
4. Stop the preview. Type “Schimbă doar iluminarea în neon.” Select **Preview lighting** to see the same game under new lighting for free. Use **Apply changes** to save a new draft version or **Discard** to keep the original.

## From idea to playable draft

| Stage | Creator experience | Scope |
| --- | --- | --- |
| 57 | Describe a game in a single chat. Studio highlights discussion, generation or review. | Use an explicit button to override the suggested action. On desktop Enter submits a clear instruction, Shift+Enter adds a line. Bare Enter in an empty field does nothing. |
| 58 | Mix movement on foot, vehicles, harvesting, crafting, defense, turns and weather with custom rules. | [Mechanics and example controls](module-sdk.md) explain the coordinate systems, cooldowns and simulation limits. |
| 59 | Keep rules in separate functions and edit the relevant parts of a module. | Function patches preserve unchanged declarations and require compatible signatures. Test the integrated program before publishing. |
| 60 | Review earlier requirements in the brief. Studio can recall project decisions during later edits. | The current version and explicit creator notes take precedence. Omitted context is flagged for review. Private design history can be forgotten. |
| 61 | Use **Review build** for a complex brief, then choose a plan to review or a background build. | [Cloud builds](creative-cloud-builds.md) accept up to 6,000 characters and eight steps per plan. Each passing step saves a version. Close the tab once the job is running. |
| 62 | Change lighting, shadows, rim color and framing. Try six lighting presets. | [Visual tools](creative-visuals.md) use the game's own draw commands. Only recognized lighting edits use the free, local shortcut. AI requests and generating new artwork can cost credits. |
| 63 | Confirm that a control changes the result. Test earlier requirements on later versions. | Compare a recorded sequence with the same sequence missing one control. A score automatically earned on a timer cannot prove that a key earned it. Check subjective goals yourself. |
| 64 | Recover a private preview, retry a failed save, review a failed build or start from a working example. | **Fix & retry** uses another generation. Choosing a starter is free. Failed steps preserve the last passing version. Publishing remains a separate action. |
| 65 | Open **Project files → Reusable modules**. Review hooks, import or export a module package and share compatible logic through Marketplace. | [Module SDK](module-sdk.md) runs in the Creative interpreter. Packages have no direct network or DOM access. Review imported logic before saving. |

Use **Build modes** or **My builds** to return to recent cloud work. A cloud plan builds programmable Creative 2D or 3D games. Dedicated arena, scene-based FPS, Runner and imported scenes keep their own editing tools. Custom scripts are bounded by the interpreter, supported inputs and device performance. No workflow guarantees arbitrary game complexity or exact prompt fidelity.

## Verification

Run from the repository root in a checkout with the bundled Playwright browsers.

```sh
npm run build:staging
npm test
node scripts/creator-journeys.mjs studio-journey studio-chat-local studio-resume-local studio-recovery developer-flow free-controls-local
npm run test:studio-sdk
npm run test:studio-direction
npm run test:mechanics-perf
node scripts/quality-lab.mjs --seed 570065 --count 1024
npm run test:quality-causal
npm run test:studio-matrix
```

The last command prepares 100 different prompts locally, split evenly between 2D and 3D. It checks routing and request assembly. Synthetic simulations and local timing cannot estimate the success rate of a model or the frame rate on players' hardware.

`npm run staging:studio-starter` needs staging credentials. It creates a disposable creator, checks v1 and v2, blocks generation and deletes its own test account. For metered browser trials follow the [cloud evaluation instructions](creative-cloud-builds.md). `node scripts/studio-samples.mjs orbitTag smithTag` builds private, offline Pocket previews from successful synthetic cloud evaluations. The script checks startup and replays the two generated games through victory with a disconnected browser. Reports stay under `local-report`. The offline examples use proofread menu copy. Generated simulations and draw scripts stay intact.

## Staging trial notes

The trial uses two fixed Romanian prompts. One test builds a 3D cargo puzzle in a single step. The second builds a crafting game in two steps, adding a spark effect to a working forge. Each run starts with a new disposable creator. All four accounts were removed after the test. The game code and results remain local. No games were published.

| Case | Saved versions | Independent checks | Recorded cost in USD | Observations |
| --- | ---: | --- | ---: | --- |
| 3D orbit | 1 | 4/4 | 0.042669 | One correction. Energy depletion, wrong order and delivery tested. |
| 2D forge | 2 | 10/10 | 0.089769 | One outstanding manual check. The HUD mixed languages. |
| 2D forge rerun | 0 | No saved game to test | 0.045793 | Input verification failed. The build stopped before saving. |
| 2D forge after recovery changes | 2 | 10/10 | 0.061228 | No outstanding manual checks reported. A separate inspection found a clipped menu objective, corrected in the offline copy. |

Total tracked cost was 0.239459 USD across the four jobs. The last revision tightened the objective copy and reviewer instructions. Its regression test uses the clipped text from the last game. These changes have local coverage only until the next metered run. The two independent scenarios and repeated attempts are too small to establish model reliability across genres.

The local seeded mechanics run passed 1,024 simulated scenarios, evenly split between 2D and 3D. The comparison suite accepted 1,024 working cases and rejected 1,024 deliberately ineffective controls. A separate local 64-agent benchmark took 0.759 ms per 2D tick and 0.565 ms per 3D tick at p95 across 900 ticks per format, including CPU draw command preparation. These figures exclude hardware GPU presentation and network latency.
