# Pearlbound

An original, single-screen 2D diving game. A copy in Studio contains the entire project. Its modules use the same constrained interpreter, composition graph, art tools, tests and tape format as an AI-authored Creative game.

## How to play

Tap a pearl, or use the arrow keys or WASD to swim. Watch the current arrows across the middle of the reef. Reach the boat to deliver up to three pearls. Return all five before the air gauge runs out. A quick tap on the boat snaps the destination beneath its hull. Keyboard steering cancels the previous tap target.

The 30-second air supply starts on movement. A sting costs four seconds. Press Space or tap Boost to move faster and cross a jellyfish safely for 0.8 seconds. Boost recharges every 2.4 seconds. Each delivered pearl replenishes three seconds, up to the original capacity.

## Editing

| Module | Mechanics |
| --- | --- |
| `course` | Arrow steering, touch hit regions and target snapping |
| `boost` | Activation, cooldown and invulnerability |
| `tide` | Acceleration, swimming limits, current strength and air consumption |
| `bloom` | Jellyfish motion, damage, short immunity and protected passes |
| `strand` | Collection distance, chain storage and 50 points per pearl |
| `landing` | Dock radius, replenishment and chain rewards of 150, 400 or 750 points |
| `surfacing` | Victory, loss and the remaining air and dive speed bonus |

The stage uses `backdrop('reef')`, native diver, fish, rock and coral sprites, and scripted art for the trawler, shells and jellyfish. No remote assets are required. Sound effects use the normal game mixer. There is no music track. Art direction edits the visible palette and backdrop.

For a first chat edit try “Change only the points earned for passing a jellyfish during boost from 60 to 90. Keep the rest unchanged.” Recheck the game from spawn and test the changed pass with `left+a 18`. The original awards 60 points, and `left 18` costs 120 air ticks.

## Verification

Run from the repository root.

```powershell
node node_modules/vitest/vitest.mjs run src/creative/free/pearlbound.test.ts
$env:PLAYWRIGHT_BROWSERS_PATH='0'
node scripts/pearlbound-local.mjs
node scripts/pearlbound-local.mjs --hardware
```

Use `--write-cover` to regenerate `src/creative/free/pearlbound-cover.webp` at 640 × 360 directly from the renderer’s opening frame. The browser check saves additional captures and measurements in `local-report/pearlbound/`. No staging access or provider credentials are required.

The four in-project checks cover idle air, boost cooldown, one pearl collected by keyboard and a full seven-tap victory. The additional Vitest checks cover damage, a protected pass, chain capacity, refills, timer expiry, touch-to-keyboard handoff, uninterrupted and restored replays, and the 600-command budget.

| Reference route | Outcome |
| --- | --- |
| Arrow keys, no boosts | Won on tick 302 with 1,779 points |
| Touch, no boosts | Won on tick 326 with 1,771 points |
| Swim down, then stay at the seabed | Lost on tick 900 |

The local hardware run used Chrome on Windows with an NVIDIA RTX 3060 Laptop adapter. The benchmark replayed the stored route, excluding 20 warmup frames. Over 306 frames, p95 CPU time for simulation, command generation and Canvas 2D submission was 2.2 ms at 1,280 CSS pixels and 2.3 ms at 320 CSS pixels with 2× scale. The route peaked at 480 commands. These are local CPU measurements on one machine. They exclude browser compositing and GPU completion, and the narrow view is an emulated phone viewport.
