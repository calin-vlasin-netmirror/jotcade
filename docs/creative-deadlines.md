# Timers in Creative 2D and 3D

Use one timer record on the game state, or a separate record for each player, enemy or scene. The clock advances only when the simulation steps, at 30 steps per game second. Pausing, opening a help panel or drawing the same frame again cannot spend a running timer.

## A six-second launch window

Initialize a deadline once in the init file.

```js
s.timers = {}
startTimer(s.timers, 'launch', 180)
```

Test it on every update, including those with no button pressed. In this example a launch on the final allowed step wins. To give the deadline priority, put the timeout check first instead.

```js
if (i.pressA) {
  score(50)
  win()
  return
}
if (timerExpired(s.timers, 'launch')) lose()
```

Use the remaining steps for the display. Round only the display value.

```js
let seconds = ceil(ticksLeft(s.timers, 'launch') / 30)
text('Launch window ' + seconds, 480, 32, 24, '#ffffff')
```

| Moment | ticksLeft | timerExpired |
| --- | ---: | --- |
| Before arming | 0 | false |
| After init | 180 | false |
| End of step 179 | 1 | false |
| End of step 180 | 0 | true |
| After cancellation | 0 | false |

## Composing clocks

- `startTimer(store, key, ticks)` starts or refreshes a deadline and returns true. Starting on step T with duration N makes it expire on step T + N. A trigger that stays true on every step continually pushes expiry forward. Use a press, a transition or another one-time event.
- `timerExpired(store, key)` remains true after expiry until cancellation or restart. To fire a reward once, cancel the timer immediately after awarding it.
- `ticksLeft(store, key)` and `timerExpired(store, key)` are read-only, including in draw. A missing clock and a canceled clock both have zero remaining steps.
- `cancelTimer(store, key)` removes an active or expired deadline. It returns false for an unarmed clock.
- Existing `cooldown(store, key, ticks)` retains its gating behavior. A call during a cooldown returns false and leaves the deadline unchanged. `ready(store, key)` returns true both for unarmed and elapsed clocks.

Durations are integers from 1 through 54,000. The whole run is still limited to 54,000 steps. Each record supports up to 128 names. Keep timer keys separate from other numeric resources. Start, cancel and cooldown writes are limited to init and update. There are no browser timers, callbacks or background tasks.

The timer record holds absolute replay ticks. A reset builds a new record at the current simulation tick. Saved games and replays carry these values through the normal game-state snapshot, including shared and per-player records. A deadline attached to a scene keeps advancing while another scene is active. To suspend it, save the remaining steps, disarm it and restart it with that duration when returning.

## Verification

Run `node node_modules/vitest/vitest.mjs run src/creative/free/timers.test.ts src/creative/free/resources.test.ts`. The tests cover both rendering formats, expiry at the exact requested tick, input priority on the last step, paused reads, restore, replay, resets, partner controls, invalid inputs and legacy helper names.
