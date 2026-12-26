# Ordered events and button presses in Creative games

## Items, places and other events

`advancePattern(index, symbol, pattern)` consumes **one event per call** and returns the new number of matched symbols. Call it when a player picks up an item, enters a room or triggers a sensor. If nothing happens, skip the call. Several events can arrive in the same tick.

For example, initialize `s.n = 0` and add this helper in a module. Call `collect(item.id)` once for each pickup.

```javascript
function collect(id) {
  s.n = advancePattern(s.n, id, '0 jade 2 jade')
  if (s.n === 4) win()
}
```

- Each call matches the next symbol exactly. The example takes item 0, jade, item 2 and jade again. A mismatch resets unfinished progress to zero. Completed progress stays at the pattern length until you reset it explicitly.
- Use 1–32 whitespace-separated tokens in a string of up to 192 characters. Names are case-sensitive and start with an ASCII letter or digit. Up to 31 more letters, digits, underscores or hyphens may follow. Avoid the reserved names `constructor` and `prototype`. Negative integer IDs use a minus sign followed by 1–16 digits.
- A symbol may be one token or a safe integer. Numeric `0` matches `'0'`, while `'00'` is a distinct token. Initialize the index to zero and keep it an integer through the pattern length. Use separate indices for independent patterns and reset them when changing patterns.
- The helper has no side effects. It works in any script phase and reads no controls or clock. Store progress in game state for saving and replay. Update still requires player input and a goal. A literal pattern compiles once. Each call costs eight operations plus argument evaluation and, for a dynamic pattern, one operation per pattern character.

Run `node node_modules/vitest/vitest.mjs run src/creative/free/advancePattern.test.ts` to check event ordering, replay, budgets and validation.

## Ordered button presses

`pressSequence(index, notes)` checks fresh button presses in the current simulation tick. It returns the new number of matched notes. Store the result in game state, once per tick for each sequence. The interpreter keeps no private history for this helper.

For example, set up a lock in the init script.

```js
s.matched = 0
s.open = false
```

Then check for Up, Right and Down in order in the update script.

```js
s.matched = pressSequence(s.matched, 'up right down')
if (s.matched === 3 && !s.open) {
  s.open = true
  score(100)
  sound('power')
}
if (s.open && i.pressB) win()
```

The lock stays open after completion. The next E key press or touch on B wins. Use `s.matched = 0` and `s.open = false` to reset this lock for a new stage. For a separately released final E, make the win check before advancing the lock.

## Input rules

- Notes are space-separated names drawn from `left right up down a b c`. The action buttons correspond to Space or F, E and Q. Each pattern accepts 1–32 notes in at most 192 characters. Letter case and extra spaces are ignored.
- Initialize the index to zero. It must remain an integer from zero through the number of notes. The final value stays latched until the game resets it. An incorrect note resets an unfinished sequence to zero.
- A button counts on its first tick after release. Holding, waiting and releasing cannot advance progress. For repeated directions in **Test game**, add **Wait** between taps to release the key.
- Direction-only patterns ignore action buttons. Action-only patterns ignore directions. Mixed patterns watch both. Two or more new presses in the watched groups on one tick reset unfinished progress. Pointer movement and clicks are ignored.
- Use the helper in update or in a function called from update. A literal pattern compiles once and lets the player show the relevant touch controls. For a dynamic pattern, the VM charges for parsing on each call and the control guide keeps the complete pad available. Reset the cursor when switching patterns.
- Progress and the preceding button mask survive normal Creative checkpoint and input replay. Earlier games that already define a function named `pressSequence` continue to use their own function.

## Verify the lock

Use [Test game](creative-controls.md) to enter a sequence. These examples show the action strings used by the simulator.

| Inputs | Expected result |
| --- | --- |
| `up;right;down;b` | Win at tick 4 |
| `up 15;right;down;b` | Win at tick 18 |
| `up;left;right;down;b` | Still locked |
| `up+right;down;b` | Still locked |
| `up;a;right;down;b` | Win at tick 5 |

Run `node node_modules/vitest/vitest.mjs run src/creative/free/pressSequence.test.ts` for 2D and 3D regression checks, including repeated notes, invalid patterns, operation budgets and restoring mid-press.
