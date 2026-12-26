# Composing Creative mechanics

Free 2D and 3D projects run the same 30 Hz interpreter in Play Lab, actual gameplay, replay and Pocket. Start a script with ordinary data on `s`. There is no extra simulation, provider call or server database. The same rules work with the existing pair of input seats if the game's own logic handles them. The helpers do not create multiplayer rooms or synchronize arbitrary worlds.

The module picker includes Pursuit, Driving, Trading, Building, Dialogue and Survival. Each example gives a call site and describes the initial data. In AI-generated projects the same functions can appear directly inside composition systems. Use unique system names and express same-tick order with `dependsOn`.

## Example mission

Put this in **init**.

```js
s.lines = [['Want timber?', 1, -1], ['Build a shelter!', -1]]
s.talk = {line: 0}
s.bag = {gold: 2}
s.shop = {wood: 1}
s.rows = ['...', '...', '...']
s.flags = {}
s.camper = {hp: 5, hunger: 2}
s.sky = ['sun', 'snow']
```

In **update**, A accepts the offer, B buys the material and C builds a wall. The player must finish before going hungry.

```js
if (i.pressA && s.talk.line === 0) dialogueChoice(s.talk, s.lines, 0)
if (i.pressB && s.talk.line === 1 && trade(s.bag, s.shop, {gold: 2}, {wood: 1})) score(10)
if (i.pressC && placeTile(s.rows, 1, 1, '#', s.bag, {wood: 1})) {
  if (completeQuest(s.flags, 'shelter', s.bag, {}, {food: 1})) {
    score(30)
    win()
    return
  }
}
survivalTick(s.camper, 120, weatherAt(0, 300, s.sky) === 'snow' ? 2 : 1)
if (s.camper.hp === 0) lose()
```

In **draw** use the same state. A 3D project can draw a wall with a box and keep the text as a HUD.

```js
clear('#122738')
circle(200, 280, 22, 'gold')
if (s.rows[1][1] === '#') rect(310, 250, 140, 40, 'orange')
text(dialogueText(s.talk, s.lines), 32, 44, 22, 'white')
text('A accept   B buy   C build', 32, 80, 18, 'white')
text(weatherAt(0, 300, s.sky) + '   HP ' + s.camper.hp, 32, 108, 18, 'white')
```

Check that `a;b;c` wins, `a;c` cannot build, `a;b;b` yields precisely one wood, and waiting causes a loss. For a stronger release test, record actual keyboard or touch inputs against the rendered game too.

## Behavior and limits

| Mechanic | Behavior |
| --- | --- |
| Movement, vehicles and AI | `seekPoint(actor,x,y,speed,radius,z)` advances by at most speed/30 units. Omit z for XY. Give it a reachable waypoint from `nextCell` or `followField` to avoid walking straight through a wall. For a rover use `drive` and `moveBody` instead. |
| Combat | `strike(attacker,target,damage,range,ticks)` needs living actors with matching XY or XYZ coordinates and hp. A hit sets the attacker's `attackUntil`. The caller handles factions, obstacles and feedback. |
| Inventory and crafting | `exchange` applies all costs and gains together. Use short item IDs and integer amounts. The ECS equivalent is `ecsCraft`. Records from `ecsGet` are copies, so use ECS write methods for persistent entities. |
| Economy | `trade` checks separate inventories, stock and capacity before charging either side. This concerns in-game items only. |
| Quests | `completeQuest` can take a sixth argument specifying a required earlier flag. It rewards once. A missing flag reads false with `hasFlag`. Keep flags separate from inventory. |
| Construction and terrain | `placeTile` writes only to a dot on a 1–32 by 1–32 rectangular string map. A hash blocks the built-in navigator. Rebuild cached navigation and collision data after changing tiles. For elevation use `heightAt` or `terrainHeight`. |
| Dialogue | `talk.line` starts at 0 and ends at -1. Use 1–128 rows of text and 1–8 numeric destinations each. Choices are zero-based. Only the current line and chosen destination are validated per call. |
| Survival | Call `survivalTick` every update. At each deadline it consumes one hunger or damages hp if already empty. It returns true on a due tick. The caller decides how to handle death. |
| Weather | `weatherAt` cycles 1–32 labels with a seed offset. Use the return value in game logic and drawing. Weather effects are authored by the game. |

Draw can read `weatherAt`, `dialogueText`, `hasFlag` and existing resource queries. It cannot change the simulation. All timed helpers use the replay clock. Costs, rewards, dialogue positions, map changes and deadlines survive a normal save. Names in an older project's own helper modules take precedence over these new API names.

## Local verification

Run `node src/creative/free/mechanics-performance.mjs` for the two CPU benchmarks. Each executes 900 ticks with 64 agents, draw-command construction, and independent playback of the recorded tape. It checks interpreter and draw budgets, a 30 Hz wall-clock threshold at p95 and exact snapshot equality.

Run `node scripts/quality-lab.mjs` for a reproducible synthetic sample. Each of 256 seeds goes through the production composition compiler and local Play Lab. It includes a successful game, a one-rule mutation and an invalid graph. The tests check a complete route, exact score, final phase, loss at the deadline, missing inputs, idle and mutation failures. An exception during negative play counts as a failed case.

The machine-readable report is written to `local-report/quality/quality-lab.json`. Replay one row with `node scripts/quality-lab.mjs --seed 520056 --count 1`. Each invocation replaces the report. Sequence and expectations are deterministic. Timings depend on the machine. Use static API detection for discovery and simulation to verify behavior. These tests do not evaluate images, GPU speed, network latency, multiplayer load or the quality of a live model's interpretation.
