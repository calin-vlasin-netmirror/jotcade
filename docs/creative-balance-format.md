# Balance controls for Creative games

Authors can expose up to eight numeric settings in a Creative 2D or 3D game. Changes affect the draft, so test each proposal on a fresh run.

## Choose the range

In `init`, put each `// @tune key min max step` comment on its own line and set the matching property once at the top level. The comment can be separate from the assignment.

```js
// @tune hearts 1 5 1
// @tune swimSpeed 4 10 0.1
// @tune bonusPoints 0 250 10
// @tune boostRechargeTicks 30 150 6
s.hearts=3;
s.swimSpeed=7.6;
s.bonusPoints=50;
s.boostRechargeTicks=72;
```

Make the setting affect play. For example, the following lines in `update` let the player steer and end the run when all hearts are spent.

```js
s.x += (i.right-i.left)*s.swimSpeed;
if (s.hearts<=0) lose();
```

The key becomes a readable label. A final `Ticks` displays ticks, and `Points` displays pts. Values remain in game units. Keep each key descriptive, use ASCII letters and digits, start with a letter and use 2–40 characters. Prototype names are excluded.

- Use nonnegative decimal literals through 999999 with up to four decimal places. Choose a positive step and a maximum above the minimum. Both the initial value and the maximum must be reachable by whole steps from the minimum.
- When `init` contains tuning declarations, only explicitly listed settings are eligible. Duplicate declarations, conflicting writes in `init` and invalid ranges hide the affected setting. The first eight eligible assignments appear in source order.
- Use direct `s.key` reads in `update` or a helper called from it. A single direct copy such as `s.remaining=s.duration` in `init` works when the game reads `s.remaining`. Display-only references, strings and comments do not count. Keep adjustable values separate from array indexes, objects and array sizes. Aliasing or shadowing `s` can hide controls.

## Quick opt-in

Without declarations, a name like `s.tuneJumpSpeed=4.50;` opts into an inferred range. Its control is **Jump speed**, with a step of 0.01. The minimum is zero and the maximum is three times the current value rounded up, with a floor of 10 and a ceiling of 999999. Editing a decimal to a whole number preserves its precision. Prefer explicit declarations for a stable range, a positive minimum or a specific increment.

## Older games

If the project has no tuning declarations and no usable `tune` values, Studio can infer a few settings directly from the interpreter's API.

- A single victory sequence like `score(30); win();` offers **Victory score**. An initial `score(0)` or a call to `score()` to read the score is compatible.
- Starting a clock in `init` with `s.clock={}; startTimer(s.clock,'air',90);` offers **Air timer** when the game checks it during play, for example with `timerExpired(s.clock,'air')`.
- A condition like `if (i.pressA && cooldown(s.clock,'dash',36))` offers **Dash cooldown**. Initialize the clock with an empty record and reserve it for timer calls.

Inferred settings use positive whole numbers from half to twice the original amount, within the engine limits. Timer units are ticks (30 per second). Multiple score assignments, duplicate timer writers, hardcoded score labels and other ambiguous uses can hide a setting. Add an explicit declaration and a direct state property for finer control.

## Check an edit

The editor parses the project without executing its source to discover settings. It replaces only chosen numeric literals in `init` or the recognized gameplay calls and runs the normal project validator on the proposal. Other scripts, scenes, comments and saved play checks stay intact. If validation fails, the original project remains unchanged.

Replay a winning route after each edit. Check the objective and any on-screen text for stale numbers. Changes to reward values can affect the final score, and changes to speed or timing can invalidate the route itself. The editor never relaxes a saved check automatically.

Run `npx vitest run src/creative/free/tuning.test.ts` to exercise the format and replay both Pearlbound and Northlight Keeper with changed rewards.
