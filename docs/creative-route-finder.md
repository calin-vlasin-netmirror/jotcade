# Find a win in Creative Studio

Open **Test game** on a single-player Creative 2D or 3D project and choose **Find a win**. Studio tests short sequences on this device. Choose **Show replay** to inspect a successful run, then **Pin check** to try the same controls after edits. **Stop search** cancels the current run. Searching uses no AI requests and leaves your project and play progress unchanged.

If Studio reports no win, try a manual sequence with **Custom** or record a successful run. A difficult game may need precise timing, unusual pointer positions or more than 20 seconds. FPS and custom two-player projects use other controls and are outside this search.

## What Studio tests

The finder checks startup and visibility in the Creative VM. It reads the control guide and prioritizes up to four saved checks, trying existing victory checks first. It replays those sequences, swaps or removes steps, and tries fresh paths with directions, action buttons, simultaneous presses, waits and taps. It also tries shorter holds. Every attempt starts at the game's original spawn.

The search keeps up to four distinct outcomes per layer for up to 16 layers per pass. It ranks candidates by stage, score and changes in up to 32 top-level numeric or boolean values. These hints can miss progress stored in nested objects. A score or a saved assertion alone cannot establish victory.

Each attempted path draws every simulated tick. A winning result must pass a second, independent replay through the Test game checker with the same victory tick. The returned check requires the actual terminal state to be **won**. A shorter verified path replaces the current best when found. The search cannot guarantee the shortest path or prove a game impossible. Review the replay yourself for visual quality, game balance and fidelity to your original prompt.

## Bounds and results

| Limit | Value |
| --- | --- |
| Individual sequence | 32 commands, 200 characters, 600 ticks at 30 Hz |
| Attempts | 160 by default, up to 320 via `maxTrials` |
| Search | 12,000 simulated ticks or 12 million units of work, checked between ticks |
| Individual proof | The shared Test game limit of 3 million units, including its sampled frames |
| Browser worker | 12 seconds, with manual cancellation |

The search accounts for source length and all draw and update work. Startup checks and independent proof replays have their own VM bounds. A detailed scene can use the search budget in a few attempts.

`findRoute` reports attempts, best observed score and the number of confirmed improvements including the first win. On `won`, it returns a replayable interaction and the winning tick. Otherwise `ticks` counts simulated search ticks. `limit` means a budget was reached. `exhausted` means the candidate list ran out. `unsupported` includes invalid programs, failed draw calls and incompatible games.

## Local checks

Run `node node_modules/vitest/vitest.mjs run src/creative/routeFinder.test.ts` for the finder, fresh replays and regression tests. The Pearlbound and Northlight Keeper demos exercise long paths with detailed artwork. The browser journey in `scripts/route-finder-local.mjs` uses local responses to check cancellation, replay, pinning and narrow layouts.
