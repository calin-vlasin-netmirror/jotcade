# Build a game from reusable systems

Open **Skyforge Station** for a working [2D example](../src/creative/free/skyforge.ts). Carry one blue and one gold crystal from opposite ends of the rail to the forge. Three forged shields win the game. Use the arrow keys or hold the track to move. Press Space or tap to repel nearby drones. In two-player mode each player can cover one side.

Try asking Studio to “Give the forge six hull points, speed up the second courier and add a two-second cooldown to each pulse. Keep the shield recipe and victory condition.” Inspect the changed files and play the preview. In the original game, `init` defines the hull and courier speed. The `couriers` module sets the cooldown. Changing the displayed HUD alone cannot change these rules.

## A tiny working project

A named **entity** groups data about one thing in your game. Each **component** contains a few related values. A **system** is a function that reads or updates matching entities. The same code works inside Creative 2D and 3D, with separate drawing calls for each.

In a Creative 2D project, add a reusable module named `salvage` under **Project files → Reusable modules**. The module contains named functions only. They run when you call them.

```js
function collectOre(pilot) {
  for (let rock of ecsQuery('position', 'ore')) {
    if (ecsNear(pilot, rock, 28)) {
      ecsGive(pilot, 'ore', ecsGet(rock, 'ore', 'amount'))
      ecsDestroy(rock)
      ecsEmit('pickup', pilot, ecsStock(pilot, 'ore'))
    }
  }
}
```

Set `init.js` to the following. Keep adjustable numbers and colors in literal records for Inspector editing.

```js
ecsSpawn('pilot', {
  position: {x: 120, y: 270},
  motion: {speed: 210},
  inventory: {},
  paint: {color: '#65ffce'}
})
ecsSpawn('west', {position: {x: 370, y: 270}, ore: {amount: 1}})
ecsSpawn('east', {position: {x: 740, y: 270}, ore: {amount: 1}})
```

Use `update.js` for input, movement, the recipe and the ending. Hold Right or hold near the right edge of the screen. Each rock can be collected once. The second pickup pays for a shield and wins 100 points.

```js
let x = ecsGet('pilot', 'position', 'x')
let dx = i.click ? clamp((i.x - x) / 7, -1, 1) : i.right - i.left
ecsDrive('pilot', dx, 0)
ecsSet('pilot', 'position', 'x', clamp(ecsGet('pilot', 'position', 'x'), 20, 940))
collectOre('pilot')
if (ecsCraft('pilot', {ore: 2}, {shield: 1})) {
  score(100)
  win()
}
```

Use `draw.js` to draw the game from current state. Drawing runs independently of the simulation.

```js
gradient('#071630', '#482d68')
line(20, 270, 940, 270, '#647fb9', 3)
for (let id of ecsQuery('ore')) {
  let p = ecsGet(id, 'position')
  sprite('gem', p.x, p.y, 38, '#ffce63')
}
let pilot = ecsGet('pilot', 'position')
sprite('robot', pilot.x, pilot.y, 44, ecsGet('pilot', 'paint', 'color'))
text('Move right and forge a shield', 480, 90, 26, '#ffffff')
text('Ore ' + ecsStock('pilot', 'ore') + ' / 2', 480, 410, 20, '#ffffff')
```

## Change the rules

- **Give the pilot an ability.** Attach `cooldown: {}` and `health: {hp: 2, max: 4}` in the spawn record. In update, use `if (i.pressA && ecsUse('pilot', 'repair', 2)) ecsHeal('pilot', 1)`. Draw a ready indicator with `ecsReady('pilot', 'repair')`.
- **Share resources.** Create a depot with an inventory. At the depot, use `ecsTransfer('pilot', 'depot', 'ore', 1)`. Change the recipe to draw from the depot.
- **Use an existing system.** The Crafting module supplies `forgeShield('pilot', 2)`. Combat supplies `strikeTarget('pilot', 'rival', 48, 2)` for a target with position and health. The attacker needs position and cooldown.
- **Move into 3D.** Include a `z` coordinate in position. Use `ecsDrive('pilot', i.right-i.left, 0, i.down-i.up)` on an XZ floor. Add a camera and draw a model at the resulting coordinates. Collision response, terrain and gravity need explicit logic or the [physics helpers](../src/creative/free/README.md).
- **Handle multiple players.** Read `i.partner` when `i.paired` is true. For a custom room opt in with `i.customDuo`. Set `emitEvent('duoP1', points1)` and `emitEvent('duoP2', points2)` for individual scores. End a competitive round with `emitEvent('duoWinner', seat)` where 1 and 2 select a player and 0 is a draw. This takes precedence over the shared `win()` and `lose()` result. Use `i.viewer` for a seat-specific camera or HUD during draw. It is 0 outside those views. Keep a playable solo route.

## API reference

| Calls | Behavior |
| --- | --- |
| `ecsSpawn(id, components)`, `ecsDestroy(id)` | Create a unique ID or remove it and its components. A removed name can be reused. |
| `ecsAttach(id, name, data)`, `ecsDetach(id, name)` | Add or replace a complete component, or remove it. |
| `ecsHas(id, name)`, `ecsQuery('position', 'ore')` | Check for a component or take a snapshot of all IDs with every listed component in spawn order. Omit the component names to check existence or list all IDs. |
| `ecsGet(id, name, field)`, `ecsSet(id, name, field, value)` | Read one field or change it. Omit the field when reading to obtain a copy of a component. Missing reads return `null`. |
| `ecsDrive(id, dx, dy, dz)`, `ecsStep()` | Drive moves immediately by speed × direction × 1/30 second, capping direction length at one. Omit dz for 2D. Step integrates all velocities once per update. Using both adds the two movements. |
| `ecsNear(a, b, radius)`, `ecsDamage(id, n)`, `ecsHeal(id, n)` | Test distance between positions. Adjust health within bounds and return remaining hp. Decide what happens at zero in your own system. |
| `ecsStock(id, item)`, `ecsGive(id, item, delta)` | Read a quantity or add a signed integer. Removing more than the amount held returns false. |
| `ecsCraft(id, cost, output)`, `ecsTransfer(from, to, item, count)` | Exchange whole quantities or move an item between inventories. Insufficient stock returns false and leaves both sides unchanged. These are game items within a run. |
| `ecsReady(id, ability)`, `ecsUse(id, ability, seconds)` | Check readiness or start a cooldown when ready. Seconds round up to a whole number of ticks. |
| `ecsEmit(topic, id, value)`, `ecsEvents(topic)` | Append a scalar event and read matching `{topic, id, value}` records in order. Omit the topic to read all events. Multiple events can share a topic. Read them later in the same update or during draw. They clear at the next update. |

## Component rules and limits

- Position needs numeric `x` and `y`, with optional `z`. Motion accepts `vx`, `vy`, `vz` in units per second and nonnegative `speed` for driving.
- Health requires `hp` between zero and a positive `max`. Inventory and cooldown hold nonnegative integers. The runtime stores cooldown deadlines in ticks.
- Custom components support numbers within ±1,000,000, strings up to 160 characters, booleans and null. Use empty records for tags. Use `s` for nested records or arrays.
- Names must begin with an ASCII letter and use up to 32 letters, digits, underscores or hyphens. The names `constructor` and `prototype` are reserved.
- A run allows up to 256 active entities, 12 components per entity, 24 fields per component and 32 entity events per tick. Saves share limits across entities, `s` and scene data of 8,000 entries, 48,000 characters for keys and strings and 96,000 serialized characters. Large component sets can reach the shared budget before reaching the entity cap.
- At 30 simulation ticks per second, the interpreter allows 100,000 operations for startup, 40,000 per update and 65,000 per draw. Queries and native loops count. Reuse a query within a tick and avoid scanning all entities for every actor. Draw up to 600 commands per frame.
- Entity writes are available during init and update. Reset rebuilds entities, clears events and reruns init. Resuming restores named entities and cooldown deadlines. New mechanics stay inside the interpreter with no arbitrary browser or network access.
